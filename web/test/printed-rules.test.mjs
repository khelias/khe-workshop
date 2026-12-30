import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { printSheet, printThenWrite } from '../../scripts/printed_rules.mjs';

// A page that answers the font and overflow questions in turn and prints a new PDF where it is asked to.
const stub = (fontLoaded, overflowing) => {
  const answers = [fontLoaded, overflowing];
  return { async setContent() {}, async evaluate() { return answers.shift(); }, async pdf({ path }) { writeFileSync(path, 'new'); } };
};
// A folder with an old published PDF for each language and an old step picture.
const folders = [];
after(() => { for (const dir of folders) rmSync(dir, { recursive: true, force: true }); });
const published = () => {
  const dir = mkdtempSync(join(tmpdir(), 'rules-'));
  folders.push(dir);
  const files = { et: join(dir, 'rules-et.pdf'), en: join(dir, 'rules-en.pdf'), picture: join(dir, 'step.jpg') };
  for (const file of Object.values(files)) writeFileSync(file, 'old');
  return files;
};
const read = (file) => readFileSync(file, 'utf8');

test('a sheet that passes is printed beside the published one', async () => {
  const { et } = published();
  await printSheet(stub(true, 0), et, 'et', '<section></section>');
  assert.equal(read(`${et}.part`), 'new');
  assert.equal(read(et), 'old');
});

for (const [what, page, errors, said] of [
  ['the typeface did not load', stub(false, 0), [], /typeface did not load/],
  ['a page overflows', stub(true, 2), [], /et: 2 pages overflow/],
  ['the page threw', stub(true, 0), ['Error: boom'], /boom/],
]) {
  test(`a sheet is not printed when ${what}`, async () => {
    const { et } = published();
    await assert.rejects(printSheet(page, et, 'et', '<section></section>', errors), said);
    assert.ok(!existsSync(`${et}.part`));
  });
}

test('a sheet that crashes mid-print leaves no half a PDF', async () => {
  const { et } = published();
  const page = { ...stub(true, 0), async pdf({ path }) { writeFileSync(path, 'ha'); throw new Error('crash'); } };
  await assert.rejects(printSheet(page, et, 'et', '<section></section>'), /crash/);
  assert.ok(!existsSync(`${et}.part`));
});

// Prints each language's sheet, `failing` the one that overflows.
const printer = (files, failing) => async (lang) => {
  await printSheet(stub(true, lang === failing ? 1 : 0), files[lang], lang, '<section></section>');
  return files[lang];
};

test('both sheets and the step pictures go in place once both have passed', async () => {
  const files = published();
  await printThenWrite(printer(files), ['et', 'en'], [[files.picture, 'new']]);
  for (const file of Object.values(files)) {
    assert.equal(read(file), 'new');
    assert.ok(!existsSync(`${file}.part`));
  }
});

test('a sheet that fails its checks leaves both PDFs and the step pictures as they were', async () => {
  const files = published();
  await assert.rejects(printThenWrite(printer(files, 'en'), ['et', 'en'], [[files.picture, 'new']]), /en: 1 pages overflow/);
  for (const file of Object.values(files)) {
    assert.equal(read(file), 'old');
    assert.ok(!existsSync(`${file}.part`));
  }
});
