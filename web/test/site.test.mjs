import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bounds, moveBy, parseStl, placeOnBed } from '../src/stl.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = '/workshop/';
const SPECIFIER = /\b(?:from|import)\s*\(?\s*(['"])([^'"\s]+)\1/g;
const PAGE_URL = /\b(?:src|href)="([^"]+)"/g;
const STAGE_CONFIG = /<script type="application\/json" data-stage-config>(.*?)<\/script>/gs;

const out = mkdtempSync(join(tmpdir(), 'workshop-site-'));
// The build runs on a copy of the repo that adds a made-up draft part, since a real one stops being a draft once it has printed.
const copy = mkdtempSync(join(tmpdir(), 'workshop-repo-'));
after(() => [out, copy].forEach((folder) => rmSync(folder, { recursive: true, force: true })));
for (const folder of ['scripts', 'web', 'parts', 'fonts']) cpSync(join(root, folder), join(copy, folder), { recursive: true });
cpSync(join(root, 'web', 'test', 'fixtures', 'draft-part'), join(copy, 'parts', 'fixture-draft'), { recursive: true });
execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), out, '--base', BASE], { stdio: 'pipe' });
const files = readdirSync(out, { recursive: true }).map(String);

function pathOf(url) {
  return url.slice(BASE.length).split('?')[0];
}

function resolves(url) {
  const path = pathOf(url);
  return url.startsWith(BASE) && existsSync(join(out, path.endsWith('/') || path === '' ? `${path}index.html` : path));
}

test('a --base build imports every module root-relative, and three.js under one URL', () => {
  const three = new Set();
  let count = 0;
  for (const name of files.filter((file) => file.endsWith('.js'))) {
    for (const [, , specifier] of readFileSync(join(out, name), 'utf8').matchAll(SPECIFIER)) {
      assert.ok(!specifier.startsWith('.'), `${name} still imports ${specifier}`);
      // A bare name only appears in three.js' comments; the page has no import map.
      if (!specifier.startsWith('/')) continue;
      assert.ok(resolves(specifier), `${name} imports ${specifier}, which the build did not write`);
      if (specifier.endsWith('/three.module.js')) three.add(specifier);
      count += 1;
    }
  }
  assert.ok(count >= 8, `only ${count} imports found`);
  assert.deepEqual([...three], [`${BASE}assets/vendor/three/three.module.js`]);
});

test('a --base build links pages and data root-relative, data with a version', () => {
  const pages = files.filter((file) => file.endsWith('.html'));
  assert.ok(pages.length >= 4);
  for (const name of pages) {
    const page = readFileSync(join(out, name), 'utf8');
    const urls = [...page.matchAll(PAGE_URL)].map((match) => match[1].replaceAll('&amp;', '&'));
    for (const [, config] of page.matchAll(STAGE_CONFIG)) {
      const { stl, plates, closeUp, text } = JSON.parse(config);
      assert.equal(closeUp, undefined, `${name}: the room's wheel scrolls past its stage`);
      assert.match(text.zoom_hint, /\{key\}/, `${name}: the hint names the key to zoom with`);
      urls.push(stl, ...plates.flatMap((plate) => [plate.replay, ...(plate.inlay ? [plate.inlay.stl] : [])]));
    }
    for (const url of urls.filter((item) => !/^(?:https:|#)/.test(item))) {
      assert.ok(resolves(url), `${name} links ${url}, which the build did not write`);
      if (/\.(?:stl|gz)(?:\?|$)/.test(url)) assert.match(url, /\?v=[0-9a-f]{10}$/, `${name}: ${url} has no version`);
    }
    if (page.includes('data-stage-config')) assert.ok(page.includes('data-stage-hint') && page.includes('data-stage-home'), `${name}: the stage has its zoom hint and way back`);
    assert.equal((page.match(/<link rel="alternate" hreflang="(?:et|en)"/g) ?? []).length, 2, name);
    assert.ok(!page.includes('room__lang'), `${name} has its own language link`);
  }
});

function stageConfig(name) {
  const [[, config]] = readFileSync(join(out, name), 'utf8').matchAll(STAGE_CONFIG);
  return JSON.parse(config);
}

function stagePlate(name) {
  const { plates } = stageConfig(name);
  const stage = plates.filter((plate) => plate.stage);
  assert.equal(stage.length, 1, `${name} has one stage plate`);
  return stage[0];
}

test('a replay from above layer 1 says so, and its inlay sits in the stage mesh', () => {
  const config = { ...stageConfig(join('yarn-bowl', 'index.html')), ...stagePlate(join('yarn-bowl', 'index.html')) };
  assert.equal(config.first, 4);
  assert.deepEqual(config.below, { z: 0.68, label: 'valge tempel' });
  assert.match(config.inlay.stl, /^\/workshop\/data\/yarn-bowl\/yarn-bowl-stamp\.stl\?v=[0-9a-f]{10}$/);
  assert.equal(config.inlay.colour, '#FFFFFF');
  const file = (url) => new Uint8Array(readFileSync(join(out, pathOf(url))));
  const bowl = parseStl(file(config.stl));
  const placed = placeOnBed(bowl, null);
  const stamp = parseStl(file(config.inlay.stl));
  moveBy(stamp, placed.shift);
  const { min: low, max: high } = bounds(stamp.positions);
  for (const axis of [0, 1]) {
    const half = placed.size[axis] / 2;
    assert.ok(low[axis] >= -half && high[axis] <= half, `the stamp is inside the bowl on axis ${axis}`);
  }
  assert.ok(Math.abs(low[2]) < 0.001 && Math.abs(high[2] - 0.68) < 0.001, 'the stamp fills the bottom 0.68 mm');
  assert.equal(stagePlate(join('capsule-tower', 'index.html')).first, 1);
});

test('a part printed on one plate keeps its replay, colour, first layer and labels on one stage plate', () => {
  const bowl = stageConfig(join('yarn-bowl', 'index.html'));
  assert.equal(bowl.plates.length, 1);
  assert.match(bowl.plates[0].replay, /^\/workshop\/data\/yarn-bowl\/replay\.bin\.gz\?v=/);
  assert.equal(bowl.plates[0].colour, '#C0201C');
  assert.equal(bowl.plates[0].top, undefined);
  for (const gone of ['replay', 'colour', 'first', 'top', 'below', 'inlay']) assert.ok(!(gone in bowl), `no top-level ${gone}`);
  const mount = stageConfig(join('u6lr-schuko-mount', 'index.html'));
  assert.equal(mount.plates.length, 1);
  assert.deepEqual({ ...mount.plates[0], replay: pathOf(mount.plates[0].replay) },
    { replay: 'data/u6lr-schuko-mount/replay.bin.gz', colour: '#F2754E', rotate: 0, first: 1, title: 'U6-LR hoidik pistikupessa', stage: true });
});

test('a part printed on several plates links a versioned replay for each, in print order', () => {
  const egg = stageConfig(join('soma-egg', 'index.html'));
  assert.deepEqual(egg.plates.map((plate) => pathOf(plate.replay)), ['blue', 'red', 'white'].map((id) => `data/soma-egg/replay-${id}.bin.gz`));
  for (const plate of egg.plates) assert.match(plate.replay, /\?v=[0-9a-f]{10}$/);
  assert.deepEqual(egg.plates.map((plate) => plate.colour), ['#4b8fe0', '#e23a2e', '#f5f3ee']);
  assert.deepEqual(egg.plates.map((plate) => plate.title), ['Muna ja kork', 'Neli punast tükki', 'Kolm valget tükki']);
  assert.ok(egg.plates.every((plate) => !plate.stage), 'the egg has no stage plate');
  const tower = stageConfig(join('capsule-tower', 'index.html'));
  assert.deepEqual(tower.plates.map((plate) => [plate.title, plate.stage]), [['Torn', true], ['Alus', false]]);
  assert.equal(tower.plates[0].top.label, 'valge tempel');
  assert.equal(tower.plates[1].top, undefined);
});

function facts(name) {
  const page = readFileSync(join(out, name), 'utf8');
  return page.slice(page.indexOf('<h2>Prinditöö</h2>') >= 0 ? page.indexOf('<h2>Prinditöö</h2>') : page.indexOf('<h2>The print</h2>'));
}

test('the facts of a part on several plates have a row per plate and the total, summed before rounding', () => {
  const egg = facts(join('soma-egg', 'index.html'));
  assert.match(egg, /<th scope="row">Kokku<\/th><td><\/td><td class="fact">2 h 18 min<\/td><td class="fact">58 g<\/td>/);
  assert.match(egg, /Muna ja kork<\/th><td class="fact">228<\/td><td class="fact">1 h 33 min<\/td><td class="fact">43 g/);
  assert.match(egg, /Neli punast tükki<\/th><td class="fact">99<\/td><td class="fact">24 min<\/td>/);
  assert.match(egg, /Kolm valget tükki<\/th><td class="fact">99<\/td><td class="fact">20 min<\/td>/);
  assert.match(facts(join('en', 'soma-egg', 'index.html')), /<th scope="row">Total<\/th><td><\/td><td class="fact">2 h 18 min<\/td><td class="fact">58 g<\/td>/);
  const tower = facts(join('capsule-tower', 'index.html'));
  assert.match(tower, /Kokku<\/th><td><\/td><td class="fact">15 h 47 min<\/td><td class="fact">603 g<\/td>/);
  assert.match(tower, /<dt>Täide<\/dt><dd class="fact">10%, 15%<\/dd>/, 'settings that differ list each value');
  assert.match(egg, /<dt>Täide<\/dt><dd class="fact">15%<\/dd>/, 'a shared setting is listed once');
  assert.match(tower, /<dt>Mõõdud<\/dt><dd class="fact">[\d,]+\u00a0x [\d,]+\u00a0x [\d,]+\u00a0mm<\/dd>/, 'the size wraps only after an x');
  const bowl = facts(join('yarn-bowl', 'index.html'));
  assert.doesNotMatch(bowl, /Kokku|class="swatch"/, 'a part on one plate has no plate table');
  assert.match(bowl, /<dt>Kihte<\/dt>/);
});

function section(page, heading) {
  const start = page.indexOf(`<h2>${heading}</h2>`);
  assert.ok(start >= 0, `the page has ${heading}`);
  return page.slice(start, page.indexOf('</section>', start));
}

test('the downloads come first: the 3MF project when there is one, else each STL, then sources, fit tests and terms', () => {
  const chip = readFileSync(join(out, 'poker-chip', 'index.html'), 'utf8');
  assert.ok(chip.indexOf('<h2>Laadi alla</h2>') < chip.indexOf('<h2>Asjast</h2>'), 'the downloads come before the story');
  const chipFiles = section(chip, 'Laadi alla');
  assert.match(chipFiles, /<a class="download__project" href="\/workshop\/data\/poker-chip\/poker-chip\.3mf\?v=[0-9a-f]{10}" download><span><strong>3MF meie K2 seadetega<\/strong>/);
  assert.match(chipFiles, /<li>STL: <a href="[^"]+poker-chip-black-half\.stl\?v=[0-9a-f]{10}" download>/);
  assert.match(chipFiles, /Allika mudel: .*SOURCE\.md/);
  assert.doesNotMatch(chipFiles, /class="download__files"/);
  const egg = section(readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8'), 'Laadi alla');
  const plates = [...egg.matchAll(/<a class="download__project" href="[^"]+soma-egg-(\w+)\.3mf\?v=[0-9a-f]{10}" download><span><strong>([^<]+)<\/strong>/g)];
  assert.deepEqual(plates.map((match) => match[1]), ['blue', 'red', 'white'], 'a 3MF per plate, in the plates\' order');
  assert.equal(plates[0][2], 'Muna ja kork');
  assert.equal((egg.match(/avab ainult kuju/g) ?? []).length, 1, 'the note once for all the plates');
  assert.match(egg, /<li>STL: .*soma-egg-pieces-red\.stl/);
  const bowl = section(readFileSync(join(out, 'yarn-bowl', 'index.html'), 'utf8'), 'Laadi alla');
  assert.doesNotMatch(bowl, /3MF/);
  const rows = bowl.slice(bowl.indexOf('class="download__files"'), bowl.indexOf('</ul>', bowl.indexOf('class="download__files"')));
  assert.equal((rows.match(/ download><span>/g) ?? []).length, 2, 'without a 3MF, each STL is a row');
  assert.doesNotMatch(rows, /test/, 'no fit test among the rows');
  for (const [name, heading, tests] of [[join('soma-egg', 'index.html'), 'Laadi alla', 'Sobivusproovid'], [join('en', 'u6lr-schuko-mount', 'index.html'), 'Download', 'Fit tests']]) {
    const files = section(readFileSync(join(out, name), 'utf8'), heading);
    const line = files.slice(files.indexOf(`<li class="download__tests">${tests}: `));
    assert.match(line.slice(0, line.indexOf('</li>')), /test[^"]*\.stl\?v=[0-9a-f]{10}" download>/, `${name} lists its fit tests on their line`);
    assert.match(files, /<p class="download__terms">/);
  }
  const page = readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8');
  assert.match(page, /<li>9 terviklikku mudelit, kõik mahuvad printeri 260 mm prindialusele\.<\/li>/);
  assert.equal((page.match(/terviklik mudel, mahub/g) ?? []).length, 0);
  assert.match(section(page, 'Kontroll'), /<details class="proof" open>\n<summary>15 kontrolli läbitud<\/summary>/);
  assert.ok(!page.includes('href="#files"'), 'no button to the files');
});

test('the band says whose model a remix is and under which licence, and ours as ours', () => {
  const band = (name) => {
    const page = readFileSync(join(out, name), 'utf8');
    return page.slice(page.indexOf('<p class="part__origin">'), page.indexOf('</p>', page.indexOf('<p class="part__origin">')));
  };
  const chip = band(join('poker-chip', 'index.html'));
  assert.match(chip, /^<p class="part__origin">Pooled ja nende klõpsuga kinnitus on OptimalObjectsi mudelist/);
  assert.match(chip, /<a href="https:\/\/www\.thingiverse\.com\/thing:6946415">OptimalObjects, Thingiverse 6946415<\/a>, litsents <a href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/">CC BY-SA 4\.0<\/a>\.$/);
  assert.match(band(join('u6lr-schuko-mount', 'index.html')), /Peter H, Printables 789473<\/a>, <a [^>]+>magu, Printables 323661<\/a>, litsents <a [^>]+>CC BY-NC 4\.0<\/a>\.$/);
  assert.equal(band(join('en', 'soma-egg', 'index.html')), '<p class="part__origin">Our design, licence <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.');
});

test('a part with parameters shows their defaults and where to change them, and no other part does', () => {
  const chip = section(readFileSync(join(out, 'poker-chip', 'index.html'), 'utf8'), 'Tee oma versioon');
  assert.match(chip, /<code>name = &quot;ÄSS&quot;;  \/\/ Nimi kuldsel poolel\ntitle = &quot;ALL IN&quot;;  \/\/ Kiri mustal poolel<\/code>/);
  assert.match(chip, /<a href="https:\/\/github\.com\/khelias\/khe-workshop\/archive\/refs\/heads\/main\.zip">kogu hoidla zip-failina<\/a>, ava selles <code>parts\/poker-chip\/poker-chip\.scad<\/code>/);
  assert.ok(!readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8').includes('Tee oma versioon'));
});

test('a parameter the source does not assign its default at top level, a remix without its credit, or a published part without its card, with one over 300 KB or without its kind, fails the build', () => {
  const cases = {
    parameter: (part) => ({ ...part, parameters: [{ name: 'colour', default: 'red', label: { et: 'Värv', en: 'Colour' } }] }),
    card: ({ card, ...part }) => part,
    kind: (part) => ({ ...part, kind: 'download' }),
    credit: (part) => ({ ...part, kind: 'remix', credit: null }),
    'big card': (part) => part,
    default: (part) => ({ ...part, parameters: [{ name: 'mode', default: 'lid', label: { et: 'Osa', en: 'Part' } }] }),
  };
  for (const [name, change] of Object.entries(cases)) {
    const repo = mkdtempSync(join(tmpdir(), 'workshop-bad-part-'));
    try {
      for (const folder of ['scripts', 'web', 'fonts']) cpSync(join(copy, folder), join(repo, folder), { recursive: true });
      cpSync(join(copy, 'parts', 'fixture-draft'), join(repo, 'parts', 'fixture-draft'), { recursive: true });
      const file = join(repo, 'parts', 'fixture-draft', 'part.json');
      writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8')))));
      // Over the card picture's 300 KB.
      if (name === 'big card') writeFileSync(join(repo, 'parts', 'fixture-draft', 'published', 'card.jpg'), Buffer.alloc(300 * 1024 + 1));
      assert.throws(() => execFileSync('python3', [join(repo, 'scripts', 'site_build.py'), join(repo, 'out')], { stdio: 'pipe' }),
        (error) => String(error.stderr).includes('FAIL fixture-draft'), name);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  }
});

test('a 3MF list without a different known plate per entry, a layer change it does not declare or lacks, or a layer_tools that is no boolean, fails the build', () => {
  // On the capsule tower, whose first 3MF has a layer colour change and whose second has none.
  const tower = (change) => (part) => ({ ...part, project_3mf: change(part.project_3mf) });
  const cases = {
    'no plate': [tower(([first, second]) => [first, { exports: second.exports }]), 'a different plate'],
    'same plate': [tower(([first, second]) => [first, { ...second, plate: first.plate }]), 'a different plate'],
    'unknown plate': [tower(([first, second]) => [first, { ...second, plate: 'lid' }]), 'a plate the part does not list'],
    'not a boolean': [tower(([first, second]) => [{ ...first, layer_tools: 'yes' }, second]), 'layer_tools is true or false'],
    undeclared: [tower(([{ layer_tools, ...first }, second]) => [first, second]), 'what an unsliced project does not'],
    missing: [(part) => part, 'has no layer colour change'],
  };
  for (const [name, [change, message]] of Object.entries(cases)) {
    const repo = mkdtempSync(join(tmpdir(), 'workshop-bad-3mf-'));
    try {
      for (const folder of ['scripts', 'web', 'fonts']) cpSync(join(copy, folder), join(repo, folder), { recursive: true });
      cpSync(join(copy, 'parts', 'capsule-tower'), join(repo, 'parts', 'capsule-tower'), { recursive: true });
      const file = join(repo, 'parts', 'capsule-tower', 'part.json');
      writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8')))));
      if (name === 'missing') {
        const project = join(repo, 'parts', 'capsule-tower', 'published', 'capsule-tower-tower.3mf');
        execFileSync('python3', ['-c', `import sys, zipfile
layers = 'Metadata/custom_gcode_per_layer.xml'
with zipfile.ZipFile(sys.argv[1]) as src:
    assert layers in src.namelist(), 'the tower 3MF has no layer change to take out'
    items = [(i, src.read(i)) for i in src.infolist() if i.filename != layers]
with zipfile.ZipFile(sys.argv[1], 'w') as dst:
    for i, data in items:
        dst.writestr(i, data)`, project]);
      }
      assert.throws(() => execFileSync('python3', [join(repo, 'scripts', 'site_build.py'), join(repo, 'out')], { stdio: 'pipe' }),
        (error) => String(error.stderr).includes('FAIL capsule-tower') && String(error.stderr).includes(message), name);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  }
});

test('the index is a card per part, newest print first and drafts last, with no stage', () => {
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  assert.equal([...index.matchAll(STAGE_CONFIG)].length, 0, 'no stage on the index');
  assert.match(index, /<h1 class="visually-hidden">Töökoda<\/h1>/);
  const order = [...index.matchAll(/<a class="card__link" href="\/workshop\/([\w-]+)\/">/g)].map((match) => match[1]);
  assert.deepEqual(order, ['estonia-relief', 'poker-chip', 'relief-egg', 'soma-egg', 'capsule-tower', 'yarn-bowl', 'u6lr-schuko-mount', 'fixture-draft', 'khe-calendar']);
  const card = (page, id) => page.slice(page.indexOf(`/${id}/"`), page.indexOf('</li>', page.indexOf(`/${id}/"`)));
  assert.match(card(index, 'poker-chip'), /<img src="\/workshop\/data\/poker-chip\/card\.jpg\?v=[0-9a-f]{10}" alt="" width="1120" height="700">/);
  assert.match(card(index, 'poker-chip'), /<span class="label card__kicker">Kohandus, CC BY-SA<\/span>/);
  assert.match(card(index, 'u6lr-schuko-mount'), /card__kicker">Kohandus, CC BY-NC</);
  assert.match(card(index, 'yarn-bowl'), /card__kicker">Oma kavand</);
  assert.match(card(index, 'yarn-bowl'), /loading="lazy"/);
  assert.match(card(index, 'soma-egg'), /(?:<span class="swatch"[^>]*><\/span>){3}3 plaati, 2 h 18 min</);
  assert.match(card(index, 'capsule-tower'), />2 plaati, 15 h 47 min</);
  assert.match(card(index, 'yarn-bowl'), /aria-hidden="true"><\/span>6 h 47 min</);
  assert.match(card(index, 'fixture-draft'), /<span class="swatch" style="--swatch: #c42d26" aria-hidden="true"><\/span><span class="swatch" style="--swatch: #f2efe8" aria-hidden="true"><\/span>Kavand</);
  const en = readFileSync(join(out, 'en', 'index.html'), 'utf8');
  assert.match(card(en, 'poker-chip'), /card__kicker">Remix, CC BY-SA</);
  assert.match(card(en, 'soma-egg'), />3 plates, 2 h 18 min</);
});

test('a part has the model and cut views, print with a replay, parts with an assembly and plate with a batch', () => {
  for (const name of files.filter((file) => /^(?:en\/)?[\w-]+\/index\.html$/.test(file) && file !== join('en', 'index.html'))) {
    const page = readFileSync(join(out, name), 'utf8');
    const views = [...page.matchAll(/data-view="(\w+)"/g)].map((match) => match[1]);
    const { assembly, plates, batch } = stageConfig(name);
    const expected = ['model', 'cut', ...(plates.length ? ['print'] : []), ...(assembly ? ['parts'] : []), ...(batch ? ['plate'] : [])];
    assert.deepEqual(views, expected, name);
    for (const item of assembly?.items ?? []) assert.ok(resolves(item.stl), `${name} links ${item.stl}, which the build did not write`);
  }
  assert.ok(stageConfig(join('soma-egg', 'index.html')).assembly, 'the Soma egg has its parts view');
  assert.equal(stageConfig(join('yarn-bowl', 'index.html')).assembly, undefined);
});

test('a draft is labelled beside its title and on its index row, with no print view or print facts', () => {
  const name = join('fixture-draft', 'index.html');
  const page = readFileSync(join(out, name), 'utf8');
  assert.match(page, /<h1>Näidiskarp <span class="room__draft">Kavand, veel printimata<\/span><\/h1>/);
  assert.match(readFileSync(join(out, 'en', name), 'utf8'), /<span class="room__draft">Draft, not printed yet<\/span>/);
  const config = stageConfig(name);
  assert.deepEqual(config.plates, []);
  assert.deepEqual(config.stageItems.map((index) => config.assembly.items[index].colour), ['#c42d26', '#f2efe8'],
    'the model view draws both halves in their colours');
  assert.equal(config.colour, '#c42d26');
  assert.ok(!page.includes('data-view="print"'));
  assert.doesNotMatch(facts(name), /<dt>(?:Kihte|Printimise aeg|Materjal)<\/dt>/);
  assert.doesNotMatch(page, /Prinditud \d/, 'no print date');
  for (const source of ['fixture-draft/fixture-draft.scad', 'fixture-draft/shapes.scad']) {
    assert.ok(page.includes(`href="https://github.com/khelias/khe-workshop/blob/main/parts/${source}"`), `the page links ${source}`);
  }
});

test('the plate view lays out the copies plate.py prints, for each batch plate', () => {
  const { batch, assembly } = stageConfig(join('fixture-draft', 'index.html'));
  assert.deepEqual(batch.map((plate) => plate.title), ['Alused', 'Kaaned']);
  for (const [index, id] of ['bases', 'caps'].entries()) {
    const layout = JSON.parse(execFileSync('python3', [join(copy, 'scripts', 'plate.py'), 'fixture-draft', id, '--json'], { encoding: 'utf8' }));
    assert.deepEqual(batch[index].positions, layout.positions, id);
    assert.equal(layout.positions.length, 25, `${id} fills the bed with a 5 x 5 grid`);
    for (const item of batch[index].items) assert.ok(assembly.items[item], `${id} names assembly item ${item}`);
  }
  const page = readFileSync(join(out, 'en', 'fixture-draft', 'index.html'), 'utf8');
  assert.match(page, /data-view="plate"[^>]*>Plate</);
  assert.equal(stageConfig(join('en', 'fixture-draft', 'index.html')).text.slider.plate, 'Eggs on the plate');
});
