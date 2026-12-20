import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
// The header comes from the repo's own @khelias/ui.
symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'));
const unpublished = join(copy, 'parts', 'fixture-draft');
cpSync(join(here, 'fixtures', 'draft-part'), unpublished, { recursive: true });
rmSync(join(unpublished, 'published'), { recursive: true });
const { draft, stage_colour: colour, ...part } = JSON.parse(readFileSync(join(unpublished, 'part.json'), 'utf8'));
writeFileSync(join(unpublished, 'part.json'), JSON.stringify({ ...part, published: false }));
// In UTC, as on the deploy's runner: the days and times are Tallinn's all the same.
execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), out, '--projects', join(here, 'fixtures', 'data')],
  { stdio: 'pipe', env: { ...process.env, TZ: 'UTC' } });

const read = (...path) => readFileSync(join(out, ...path), 'utf8');
const config = (page) => JSON.parse(page.match(/<script type="application\/json" data-stage-config>(.*?)<\/script>/s)[1]);

test('the index groups projects by state, what waits first and what was dropped folded last', () => {
  const index = read('index.html');
  assert.match(index, /<h1 class="visually-hidden">Projektid<\/h1>/);
  const headings = [...index.matchAll(/<h2>(.*?) <span class="fact">(\d+)<\/span><\/h2>/g)].map((match) => `${match[1]} ${match[2]}`);
  assert.deepEqual(headings, ['Ootab printimist 5', 'Kavandid ja ideed 2', 'Valmis 1', 'Loobutud 1']);
  const order = ['made-up-egg/', 'made-up-cup/', 'made-up-peg/', 'made-up-box/', 'made-up-vase/', 'made-up-toy/'].map((link) => index.lastIndexOf(` href="${link}">`));
  assert.ok(order.every((at, number) => at > (order[number - 1] ?? 0)), `projects follow their groups: ${order}`);
  assert.match(index, /<details class="group group--dropped">\n<summary><h2>Loobutud <span class="fact">1<\/span><\/h2><\/summary>\n<ul class="tiles">[\s\S]*made-up-toy\//);
  assert.match(read('en', 'index.html'), /<h2>Waiting to print <span class="fact">5<\/span><\/h2>/);
});

test('a project says its state only where the group heading does not, and its slices or its prints', () => {
  const index = read('index.html');
  const tile = (id) => index.slice(index.lastIndexOf(`href="${id}/"`), index.indexOf('</li>', index.lastIndexOf(`href="${id}/"`)));
  assert.match(tile('made-up-egg'), /<span class="fact">3 faili ootel<\/span>/);
  assert.match(tile('made-up-box'), /<span class="fact">Kavand<\/span>/);
  assert.match(tile('made-up-vase'), /<span class="fact">Prinditud, 1 printimine, 5\.1\.<\/span>/);
});

test('a project with a card is a tile with that picture; one without is a plain row under the tiles', () => {
  const index = read('index.html');
  const tile = (id) => index.slice(index.lastIndexOf(`href="${id}/"`), index.indexOf('</li>', index.lastIndexOf(`href="${id}/"`)));
  assert.match(index, /<a class="tile__link" href="made-up-egg\/">\n<span class="tile__picture"><img src="cards\/made-up-egg\.jpg" alt="" loading="lazy"><\/span>/);
  assert.ok(existsSync(join(out, 'cards', 'made-up-egg.jpg')));
  assert.match(index, /<a class="tile__link" href="made-up-toy\/">/);
  assert.match(index, /<a class="row__link" href="made-up-vase\/"><span class="row__title">Näidisvaas<\/span>/, 'no card, no tile');
  assert.doesNotMatch(index, /Pilt puudub|pictures\//);
  const done = index.slice(index.indexOf('<h2>Valmis'), index.indexOf('</section>', index.indexOf('<h2>Valmis')));
  assert.match(done, /<ul class="rows">/);
  assert.match(tile('made-up-vase'), /<span class="fact">Prinditud, 1 printimine, 5\.1\.<\/span>/);
});

test('the queue counts every waiting slice, leaves a missing time or weight out of its sum and shows the first four projects', () => {
  const index = read('index.html');
  const queue = index.slice(index.indexOf('<section class="queue">'), index.indexOf('</section>', index.indexOf('<section class="queue">')));
  assert.match(queue, /<h2>Printerile järgmiseks<\/h2><p class="fact">7 faili, 3 h 21 min, 55 g<\/p>/);
  const shown = queue.slice(0, queue.indexOf('<details'));
  assert.deepEqual([...shown.matchAll(/class="queue__row" href="([\w-]+)\/"/g)].map((match) => match[1]),
    ['made-up-egg', 'made-up-cup', 'made-up-hook', 'made-up-lid']);
  assert.match(shown, /<span class="queue__note">Teine muna<\/span><span>Näidismuna, veel 2 faili<\/span><span class="fact">1 h 16 min, 31 g<\/span>/);
  const every = queue.slice(queue.indexOf('<details'));
  assert.match(every, /<summary>Kõik ootel failid \(7\)<\/summary>/);
  assert.match(every, /<h3>Näidisnael<\/h3>/);
  assert.match(every, /Kolmas muna<\/span><span class="fact">5 g<\/span>/);
  assert.match(every, /Neljas muna<\/span><span class="fact">20 min<\/span>/);
});

test('a project with a public part shows its model, the part, its waiting slices, its prints by day and its dated decisions', () => {
  const page = read('made-up-egg', 'index.html');
  assert.match(config(page).stl, /data\/soma-egg\/soma-egg\.stl$/);
  assert.ok(page.includes('data-view="print"') && page.includes('data-view="parts"'));
  assert.match(page, /<p class="project__public">Avalikus Töökojas: <a href="https:\/\/khe\.ee\/workshop\/soma-egg\/">Soma muna<\/a><\/p>/);
  assert.match(read('en', 'made-up-egg', 'index.html'), /href="https:\/\/khe\.ee\/workshop\/en\/soma-egg\/"/);
  assert.match(page, /<h2>Ootel failid<\/h2><p class="fact">3 faili, 1 h 36 min, 36 g<\/p>/);
  assert.match(page, /Teine muna<\/span><span class="fact">1 h 16 min, 31 g<\/span><\/span><code>egg_second\.gcode\.3mf<\/code> <span class="fact">elsewhere<\/span>/);
  assert.match(page, /<h2>Printimised<\/h2><p class="fact">3, kokku 2 h 1 min, 36 g<\/p>/);
  const days = [...page.matchAll(/<h3>(.*?)<\/h3>/g)].map((match) => match[1]);
  assert.deepEqual(days, ['Pühapäev, 4.1.', 'Laupäev, 3.1.', 'Reede, 2.1.'], 'Tallinn days, newest first, under UTC');
  assert.match(page, /<span class="fact print__time">01:30<\/span><span class="print__name"><span>egg_late<\/span><span class="print__bar" style="--share: 0\.333"><\/span>/);
  assert.match(page, /<span class="fact print__time">12:00<\/span><span class="print__name"><span>egg_first<\/span><span class="print__bar" style="--share: 1\.000"><\/span><\/span><span class="fact print__facts">1 h 30 min<br>30 g<\/span>/);
  assert.match(page, /<span>egg_failed<span class="print__status">, katkestatud<\/span><\/span><span class="print__bar print__bar--stopped"/);
  assert.match(read('en', 'made-up-egg', 'index.html'), /<h3>Sunday, 4 January<\/h3>/);
  const decisions = page.slice(page.indexOf('class="decisions"'), page.indexOf('</ul>', page.indexOf('class="decisions"')));
  assert.match(decisions, /^class="decisions" lang="en"><li><span class="fact decision__date">4\.1\.2026<\/span>the newest decision\.<\/li>/);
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
  assert.match(page, /<span>vase_plate_1<span class="print__status">, G-kood alles<\/span><\/span>/);
  assert.match(page, /<p class="project__public">Avalikus Töökojas: Näidiskarp <span class="room__draft">kavand<\/span><\/p>/, 'no link to a part the public room does not have');
});

test('a project without a part shows the biggest STL in its model folder, else its card and source', () => {
  assert.match(config(read('made-up-box', 'index.html')).stl, /data\/own-made-up-box\/model\.stl$/);
  const toy = read('made-up-toy', 'index.html');
  assert.ok(!toy.includes('data-stage-config'));
  assert.match(toy, /<img src="\.\.\/cards\/made-up-toy\.jpg" alt="Pilt projektist">/);
  assert.match(toy, /<a href="https:\/\/example\.com\/model">/);
  assert.match(toy, /Litsents: Example licence/);
});

test('a project with its own model shows it in its colours, in place of its public part, and its parts move apart', () => {
  const page = read('made-up-chip', 'index.html');
  assert.match(page, /<p class="project__public">Avalikus Töökojas: <a href="https:\/\/khe\.ee\/workshop\/soma-egg\/">Soma muna<\/a><\/p>/);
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

test('without costs.json the room shows no euro figure and no total line', () => {
  for (const page of [read('made-up-egg', 'index.html'), read('en', 'made-up-egg', 'index.html'), read('index.html'), read('en', 'index.html')]) {
    assert.doesNotMatch(page, /€|class="fact total"/);
  }
});

test('with costs.json each project and the index show what the prints cost, the filament price of a project overriding the default', () => {
  const data = mkdtempSync(join(tmpdir(), 'workshop-costs-'));
  try {
    cpSync(join(here, 'fixtures', 'data'), data, { recursive: true });
    writeFileSync(join(data, 'costs.json'), JSON.stringify({ filament_eur_per_kg: 10, printer_watts: 200, eur_per_kwh: 0.23 }));
    const egg = join(data, 'projects', 'made-up-egg', 'project.json');
    writeFileSync(egg, JSON.stringify({ ...JSON.parse(readFileSync(egg, 'utf8')), filament_eur_per_kg: 20 }));
    // A job of no project: 400 m of filament and 10 h, at the default price.
    const record = join(data, 'record', 'prints.jsonl');
    writeFileSync(record, readFileSync(record, 'utf8')
      + '{"filament_mm": 400000, "file": "loose.gcode", "id": "000006", "project": null, "seconds": 36000, "start": 1767700000, "status": "completed"}\n');
    const built = join(data, 'out');
    execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), built, '--projects', data], { stdio: 'pipe', env: { ...process.env, TZ: 'UTC' } });
    const page = (...path) => readFileSync(join(built, ...path), 'utf8');
    // Hand sums: filament g = mm x PI x 0.875^2 x 1.24 / 1000, euros = g / 1000 x price + h x 0.2 kW x 0.23.
    // The egg's three jobs at 20 EUR/kg come to 0.81, the vase's one at 10 to 0.02, all five jobs to 13.23.
    assert.match(page('made-up-egg', 'index.html'), /<p class="fact">3, kokku 2 h 1 min, 36 g, umbes 0,81 €<\/p>/);
    assert.match(page('en', 'made-up-egg', 'index.html'), /<p class="fact">3, 2 h 1 min, 36 g, about €0\.81 in all<\/p>/);
    assert.match(page('made-up-vase', 'index.html'), /umbes 0,02 €/);
    assert.match(page('index.html'), /<p class="fact total">Kõik printimised: 5, kokku 12 h 11 min, 1,2 kg, umbes 13,23 €<\/p>/);
    assert.match(page('en', 'index.html'), /<p class="fact total">Every print: 5, 12 h 11 min, 1\.2 kg, about €13\.23 in all<\/p>/);
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

test('a project price that is not a positive number fails the build, naming the project', () => {
  const data = mkdtempSync(join(tmpdir(), 'workshop-bad-price-'));
  try {
    cpSync(join(here, 'fixtures', 'data'), data, { recursive: true });
    const egg = join(data, 'projects', 'made-up-egg', 'project.json');
    writeFileSync(egg, JSON.stringify({ ...JSON.parse(readFileSync(egg, 'utf8')), filament_eur_per_kg: '13' }));
    assert.throws(() => execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), join(data, 'out'), '--projects', data], { stdio: 'pipe' }),
      (error) => String(error.stderr).includes('FAIL made-up-egg: filament_eur_per_kg'));
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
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
  assert.equal(pages.length, 20);
  for (const name of pages) {
    const page = read(name);
    assert.ok(page.includes('<meta name="robots" content="noindex">'), name);
    assert.equal((page.match(/<header class="site-header/g) ?? []).length, 1, `${name} has one header`);
    assert.match(page, name.startsWith('en') ? /site-header__title[^>]*>Projects</ : /site-header__title[^>]*>Projektid</, name);
    assert.ok(!/<!-- khe:/.test(page) && !page.includes('room__lang'), `${name} has its markers filled and no language link of its own`);
    // The room's CSP is script-src 'self': an inline script runs only as data.
    for (const [tag] of page.matchAll(/<script\b[^>]*>/g)) assert.ok(/\bsrc="|type="application\/json"/.test(tag), `${name}: inline ${tag}`);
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

test('the theme script the room loads as a file is the one the package makes', async () => {
  const { themeInitScript } = await import('@khelias/ui/theme');
  assert.equal(readFileSync(join(root, 'web', 'private', 'theme-init.js'), 'utf8'), `${themeInitScript('khe-theme')}\n`);
});
