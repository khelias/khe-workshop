import assert from 'node:assert/strict';
import { test } from 'node:test';
import { printSheet } from '../../scripts/printed_rules.mjs';

// A page that answers the font and overflow questions in turn and records whether it printed.
const stub = (fontLoaded, overflowing) => {
  const answers = [fontLoaded, overflowing];
  return { printed: false, async setContent() {}, async evaluate() { return answers.shift(); }, async pdf() { this.printed = true; } };
};

test('a sheet that passes is printed', async () => {
  const page = stub(true, 0);
  await printSheet(page, 'rules-et.pdf', 'et', '<section></section>');
  assert.ok(page.printed);
});

for (const [what, page, errors, said] of [
  ['the typeface did not load', stub(false, 0), [], /typeface did not load/],
  ['a page overflows', stub(true, 2), [], /et: 2 pages overflow/],
  ['the page threw', stub(true, 0), ['Error: boom'], /boom/],
]) {
  test(`a sheet is not printed when ${what}`, async () => {
    await assert.rejects(printSheet(page, 'rules-et.pdf', 'et', '<section></section>', errors), said);
    assert.equal(page.printed, false);
  });
}
