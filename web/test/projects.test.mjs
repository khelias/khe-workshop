import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The private room, built from made-up projects in fixtures/data. One of them names a part that is not
// published, so the build renders it with OpenSCAD.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = mkdtempSync(join(tmpdir(), 'workshop-private-'));
const copy = mkdtempSync(join(tmpdir(), 'workshop-repo-'));
after(() => [out, copy].forEach((folder) => rmSync(folder, { recursive: true, force: true })));
// The build runs on a copy of the repo that adds that part, made from the draft fixture, so no real
// part has to stay unpublished.
for (const folder of ['scripts', 'web', 'parts', 'fonts']) cpSync(join(root, folder), join(copy, folder), { recursive: true });
const unpublished = join(copy, 'parts', 'fixture-draft');
cpSync(join(here, 'fixtures', 'draft-part'), unpublished, { recursive: true });
rmSync(join(unpublished, 'published'), { recursive: true });
const { draft, stage_colour: colour, ...part } = JSON.parse(readFileSync(join(unpublished, 'part.json'), 'utf8'));
writeFileSync(join(unpublished, 'part.json'), JSON.stringify({ ...part, published: false }));
execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), out, '--projects', join(here, 'fixtures', 'data')], { stdio: 'pipe' });

const read = (...path) => readFileSync(join(out, ...path), 'utf8');
const config = (page) => JSON.parse(page.match(/<script type="application\/json" data-stage-config>(.*?)<\/script>/s)[1]);

test('the index groups projects by state, what waits first and what was dropped last', () => {
  const index = read('index.html');
  const headings = [...index.matchAll(/<h2>(.*?)<\/h2>/g)].map((match) => match[1]);
  assert.deepEqual(headings, ['Ootab printimist', 'Kavandid ja ideed', 'Valmis', 'Loobutud']);
  const order = ['made-up-egg/', 'made-up-box/', 'made-up-vase/', 'made-up-toy/'].map((link) => index.indexOf(`href="${link}"`));
  assert.ok(order.every((at, number) => at > (order[number - 1] ?? 0)), `rows follow their groups: ${order}`);
  assert.match(read('en', 'index.html'), /<h2>Waiting to print<\/h2>/);
});

test('a row says its state only where the group heading does not', () => {
  const index = read('index.html');
  const row = (id) => index.slice(index.indexOf(`href="${id}/"`), index.indexOf('</li>', index.indexOf(`href="${id}/"`)));
  assert.match(row('made-up-egg'), /<span class="fact row__fact">1 fail ootel · 1 printimine<\/span>/);
  assert.match(row('made-up-box'), /<span class="fact row__fact">Kavand<\/span>/);
});

test('a project with a public part shows its model, its waiting slice, its prints and its latest decisions', () => {
  const page = read('made-up-egg', 'index.html');
  assert.match(config(page).stl, /data\/soma-egg\/soma-egg\.stl$/);
  assert.ok(page.includes('data-view="print"') && page.includes('data-view="parts"'));
  assert.match(page, /Teine muna<\/span> <span class="fact">1 h 16 min · 31 g<\/span><br><code>egg_second\.gcode\.3mf<\/code> <span class="fact">elsewhere<\/span>/);
  assert.match(page, /<th scope="row">2\.1\.2026<\/th><td class="fact">1 h 30 min<\/td><td class="fact">30 g<\/td><td class="prints__file">egg_first<\/td>/);
  assert.match(page, /egg_failed <span class="fact">katkestatud<\/span>/);
  assert.ok(page.indexOf('egg_failed') < page.indexOf('egg_first'), 'the newest print comes first');
  const decisions = page.slice(page.indexOf('class="decisions"'), page.indexOf('</ul>', page.indexOf('class="decisions"')));
  assert.ok(decisions.indexOf('newest') < decisions.indexOf('blue'), 'the newest decision comes first');
  assert.doesNotMatch(decisions, /oldest|not a decision/);
  assert.match(decisions, /<code>blue<\/code>/);
  assert.match(decisions, /<a href="https:\/\/example\.com\/notes">the notes<\/a>/);
  assert.match(decisions, /a local file, and &lt;b&gt;nothing&lt;\/b&gt; else\./);
});

test('a part that is not published is rendered, with a colour for its stage and no print view', () => {
  const page = read('made-up-vase', 'index.html');
  const stage = config(page);
  assert.match(stage.stl, /data\/fixture-draft\//);
  assert.ok(existsSync(join(out, 'data', 'fixture-draft', 'fixture-draft.stl')));
  // The colour of the first part of its assembly.
  assert.equal(stage.colour, '#c42d26');
  assert.ok(!page.includes('data-view="print"'));
  assert.match(page, /vase_plate_1 <span class="fact">G-kood alles<\/span>/);
});

test('a project without a part shows its own STL, else its picture and source', () => {
  assert.match(config(read('made-up-box', 'index.html')).stl, /data\/own-made-up-box\/model\.stl$/);
  const toy = read('made-up-toy', 'index.html');
  assert.ok(!toy.includes('data-stage-config'));
  assert.match(toy, /<img src="\.\.\/pictures\/made-up-toy\.png" alt="Pilt projektist">/);
  assert.match(toy, /<a href="https:\/\/example\.com\/model">/);
  assert.match(toy, /Litsents: Example licence/);
});

test('a project with its own model shows it in its colours, and its parts move apart', () => {
  const page = read('made-up-chip', 'index.html');
  const stage = config(page);
  assert.deepEqual(stage.assembly.items.map((item) => item.colour), ['#1a1a1a', '#c9a65a']);
  assert.deepEqual(stage.assembly.items[1].path, [[0, 0, 0, 0], [1, 0, 0, 12]]);
  assert.deepEqual(stage.stageItems, [0, 1]);
  assert.equal(stage.colour, '#1a1a1a');
  assert.match(page, /data-view="parts"[^>]*>Osad</);
  const file = (url) => join(out, 'made-up-chip', url.split('?')[0]);
  for (const url of [stage.stl, ...stage.assembly.items.map((item) => item.stl)]) assert.ok(existsSync(file(url)), url);
  const facets = (url) => readFileSync(file(url)).readUInt32LE(80);
  assert.equal(facets(stage.stl), stage.assembly.items.reduce((sum, item) => sum + facets(item.stl), 0));
});

test('a model that names a missing file, an ASCII STL, a bad colour or a file outside the project fails the build, naming the project', () => {
  const cases = {
    missing: { file: 'model/none.stl', colour: '#000000' },
    ascii: { file: 'model/ascii.stl', colour: '#000000' },
    colour: { file: 'model/lower.stl', colour: 'black' },
    outside: { file: '../outside.stl', colour: '#000000' },
  };
  for (const [name, item] of Object.entries(cases)) {
    const data = mkdtempSync(join(tmpdir(), 'workshop-bad-model-'));
    try {
      const folder = join(data, 'projects', `bad-${name}`);
      cpSync(join(here, 'fixtures', 'data', 'projects', 'made-up-chip'), folder, { recursive: true });
      if (name === 'outside') cpSync(join(folder, 'model', 'lower.stl'), join(data, 'projects', 'outside.stl'));
      if (name === 'ascii') writeFileSync(join(folder, 'model', 'ascii.stl'), 'solid x\nendsolid x\n');
      const project = JSON.parse(readFileSync(join(folder, 'project.json'), 'utf8'));
      project.model.items = [item];
      writeFileSync(join(folder, 'project.json'), JSON.stringify(project));
      assert.throws(() => execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), join(data, 'out'), '--projects', data], { stdio: 'pipe' }),
        (error) => String(error.stderr).includes(`FAIL bad-${name}`), name);
    } finally {
      rmSync(data, { recursive: true, force: true });
    }
  }
});

test('every page asks not to be indexed and links only files the build wrote', () => {
  const pages = readdirSync(out, { recursive: true }).map(String).filter((file) => file.endsWith('.html'));
  assert.equal(pages.length, 12);
  for (const name of pages) {
    const page = read(name);
    assert.ok(page.includes('<meta name="robots" content="noindex">'), name);
    for (const [, url] of page.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      if (/^(?:https:|#)/.test(url)) continue;
      const path = join(out, dirname(name), url.split('?')[0]);
      assert.ok(existsSync(url.endsWith('/') ? join(path, 'index.html') : path), `${name} links ${url}`);
    }
  }
});

test('the public build is the same with and without the private room in the repo', () => {
  const [published, without, bare] = ['public', 'bare-out', 'bare-repo'].map((name) => mkdtempSync(join(tmpdir(), `workshop-${name}-`)));
  try {
    for (const folder of ['scripts', 'web', 'parts', 'fonts']) cpSync(join(root, folder), join(bare, folder), { recursive: true });
    rmSync(join(bare, 'scripts', 'projects_site.py'));
    rmSync(join(bare, 'web', 'private'), { recursive: true });
    execFileSync('python3', [join(root, 'scripts', 'site_build.py'), published], { stdio: 'pipe' });
    execFileSync('python3', [join(bare, 'scripts', 'site_build.py'), without], { stdio: 'pipe' });
    const files = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile()).map((entry) => relative(folder, join(entry.parentPath, entry.name))).sort();
    assert.deepEqual(files(published), files(without));
    for (const name of files(published)) assert.ok(readFileSync(join(published, name)).equals(readFileSync(join(without, name))), name);
    assert.doesNotMatch(readFileSync(join(published, 'index.html'), 'utf8'), /noindex|Loobutud|class="group"/);
  } finally {
    [published, without, bare].forEach((folder) => rmSync(folder, { recursive: true, force: true }));
  }
});
