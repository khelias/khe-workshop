import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { isFlat } from '../src/frame.js';
import { parseShelf } from '../src/shelf-layout.js';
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
// The draft has no place on the shelf's picture, so this build has the cards; `shelved` is the room as it is published.
execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), out, '--base', BASE], { stdio: 'pipe' });
const shelved = mkdtempSync(join(tmpdir(), 'workshop-shelf-'));
after(() => rmSync(shelved, { recursive: true, force: true }));
rmSync(join(copy, 'parts', 'fixture-draft'), { recursive: true });
execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), shelved, '--base', BASE], { stdio: 'pipe' });
cpSync(join(root, 'web', 'test', 'fixtures', 'draft-part'), join(copy, 'parts', 'fixture-draft'), { recursive: true });
const files = readdirSync(out, { recursive: true }).map(String);

function publishedIds(also = () => true) {
  const ids = readdirSync(join(root, 'parts')).filter((id) => {
    if (!existsSync(join(root, 'parts', id, 'part.json'))) return false;
    const part = JSON.parse(readFileSync(join(root, 'parts', id, 'part.json'), 'utf8'));
    return part.published && also(part);
  });
  assert.ok(ids.length > 0);
  return ids;
}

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
      urls.push(...stl, ...plates.flatMap((plate) => [plate.replay, ...(plate.inlay ? [plate.inlay.stl] : [])]));
    }
    for (const url of urls.filter((item) => !/^(?:https:|#)/.test(item))) {
      assert.ok(resolves(url), `${name} links ${url}, which the build did not write`);
      if (/\.(?:stl|gz|zip|3mf)(?:\?|$)/.test(url)) assert.match(url, /\?v=[0-9a-f]{10}$/, `${name}: ${url} has no version`);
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
  assert.match(config.inlay.stl, /^\/workshop\/data\/yarn-bowl\/yarn-bowl-stamp\.stl\.gz\?v=[0-9a-f]{10}$/);
  assert.equal(config.inlay.colour, '#FFFFFF');
  const file = (url) => new Uint8Array(gunzipSync(readFileSync(join(out, pathOf(url)))));
  const bowl = parseStl(file(config.stl[0]));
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
  assert.equal(bowl.plates[0].colour, '#e8302a');
  assert.equal(bowl.plates[0].top, undefined);
  for (const gone of ['replay', 'colour', 'first', 'top', 'below', 'inlay']) assert.ok(!(gone in bowl), `no top-level ${gone}`);
  const mount = stageConfig(join('u6lr-schuko-mount', 'index.html'));
  assert.equal(mount.plates.length, 1);
  assert.deepEqual({ ...mount.plates[0], replay: pathOf(mount.plates[0].replay) },
    { replay: 'data/u6lr-schuko-mount/replay.bin.gz', colour: '#ff7a1a', rotate: 0, first: 1, title: 'U6-LR hoidik pistikupessa', stage: true });
});

test('a part printed on several plates links a versioned replay for each, in print order', () => {
  const egg = stageConfig(join('soma-egg', 'index.html'));
  assert.deepEqual(egg.plates.map((plate) => pathOf(plate.replay)), ['blue', 'red', 'white'].map((id) => `data/soma-egg/replay-${id}.bin.gz`));
  for (const plate of egg.plates) assert.match(plate.replay, /\?v=[0-9a-f]{10}$/);
  assert.deepEqual(egg.plates.map((plate) => plate.colour), ['#8a78c8', '#e23a2e', '#f5f3ee']);
  assert.deepEqual(egg.plates.map((plate) => plate.title), ['Muna ja kork', 'Neli punast tükki', 'Kolm valget tükki']);
  assert.ok(egg.plates.every((plate) => !plate.stage), 'the egg has no stage plate');
  const tower = stageConfig(join('capsule-tower', 'index.html'));
  assert.deepEqual(tower.plates.map((plate) => [plate.title, plate.stage]), [['Torn', true], ['Alus', false]]);
  assert.equal(tower.plates[0].top.label, 'valge tempel');
  assert.equal(tower.plates[1].top, undefined);
});

test('a part printed on several plates has a row for the whole and each of them, beside its Print tab; one on a single plate has none', () => {
  const rows = (name) => [...readFileSync(join(out, name), 'utf8').matchAll(/<button type="button" class="plate" data-pick="(\d*)" aria-pressed="(\w+)" disabled>(.*?)<\/button>/g)];
  const text = ([, pick, pressed, html]) => [pick, pressed, ...html.replace(/<[^>]+>/g, '|').split('|').filter(Boolean)];
  assert.deepEqual(rows(join('soma-egg', 'index.html')).map(text), [['', 'true', 'Tervik'], ['0', 'false', 'Muna ja kork', '1 h 33 min, 43 g'],
    ['1', 'false', 'Neli punast tükki', '24 min, 8 g'], ['2', 'false', 'Kolm valget tükki', '20 min, 7 g']]);
  assert.match(rows(join('soma-egg', 'index.html'))[2][3], /<img src="\/workshop\/data\/soma-egg\/plate-red\.jpg\?v=[0-9a-f]{10}"/);
  assert.match(readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8'), /<h2>Plaadid<\/h2><p class="fact">3 plaati, 2 h 18 min, 58 g<\/p>/);
  for (const name of files.filter((file) => /^(?:en\/)?[\w-]+\/index\.html$/.test(file) && file !== join('en', 'index.html'))) {
    const { plates, slices } = stageConfig(name);
    assert.equal(rows(name).length, plates.length > 1 ? plates.length + 1 : 0, name);
    assert.equal(slices, undefined, `${name} has no slices of its own`);
  }
  assert.deepEqual(rows(join('en', 'poker-chip', 'index.html')).map((row) => text(row)[2]), ['Assembled', 'Black half', 'Gold half']);
});

// The print's one line under the story, its no-break spaces made plain.
function facts(name) {
  const page = readFileSync(join(out, name), 'utf8');
  return page.match(/<p class="fact part__facts">([^<]*)<\/p>/)[1].replaceAll(' ', ' ');
}

test('the print is one line: time, filament, size and date', () => {
  assert.equal(facts(join('estonia-relief', 'index.html')), '2 h 43 min, 66 g PLA, 244 x 163 x 8,2 mm, prinditud 20.12.2026', 'as high as its colour parts together');
  assert.equal(facts(join('soma-egg', 'index.html')), 'PLA, 59 x 59 x 73 mm, prinditud 24.11.2026', 'the heading over the plates has their time and weight');
  assert.equal(facts(join('en', 'capsule-tower', 'index.html')), 'PLA, 163 x 144 x 248 mm, printed 19 November 2026');
  assert.match(readFileSync(join(out, 'yarn-bowl', 'index.html'), 'utf8'), /201 x 206 x 113 mm/, 'the size does not wrap');
});

function section(page, heading) {
  const start = page.indexOf(`<h2>${heading}</h2>`);
  assert.ok(start >= 0, `the page has ${heading}`);
  return page.slice(start, page.indexOf('</section>', start));
}

const partPages = files.filter((file) => /^(?:en\/)?[\w-]+\/index\.html$/.test(file) && file !== join('en', 'index.html'));
const downloadRows = (block) => [...block.matchAll(/<li><a href="([^"]+)" download><span>([^<]+)<\/span><span class="fact">(\w+)<\/span>/g)].map(([, url, title, kind]) => [pathOf(url).split('/').at(-1), title, kind]);
const downloadsOf = (...name) => section(readFileSync(join(out, ...name, 'index.html'), 'utf8'), name[0] === 'en' ? 'Download' : 'Laadi alla');

test('a page says what the part is, then offers it, then tells about it, and ends with the licence', () => {
  for (const name of partPages) {
    const page = readFileSync(join(out, name), 'utf8');
    const part = JSON.parse(readFileSync(join(copy, 'parts', name.split('/').at(-2), 'part.json'), 'utf8'));
    const lang = name.startsWith('en/') ? 'en' : 'et';
    const band = page.slice(page.indexOf('<section class="band">'), page.indexOf('data-stage'));
    assert.ok(band.includes(`<p class="part__summary">${part.summary[lang].replaceAll("'", '&#x27;')}</p>`), `${name}: the summary is under the title`);
    assert.doesNotMatch(band, /creativecommons|part__origin/, `${name}: no licence above the model`);
    const headings = [...page.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => match[1]);
    const own = part.parameters ? [lang === 'et' ? 'Tee oma versioon' : 'Make your own version'] : [];
    const rights = lang === 'et' ? ['Litsents', ' ja allikad'] : ['Licence', ' and sources'];
    const plates = stageConfig(name).plates.length > 1 ? [lang === 'et' ? 'Plaadid' : 'Plates'] : [];
    assert.deepEqual(headings, [...plates, ...(lang === 'et' ? ['Laadi alla', ...own, 'Lähemalt'] : ['Download', ...own, 'About']), rights[0] + (part.credit ? rights[1] : '')], name);
    // A game's list of tasks and its rules are no table of settings.
    assert.doesNotMatch(page.replace(/<details class="game__(?:all|rules)"/, ''), /<table|<details/, `${name}: no table of checks or settings`);
  }
});

test('the downloads are each 3MF project, a lone model as its STL, and every STL in one zip', () => {
  const chip = downloadsOf('poker-chip');
  assert.match(chip, /<a class="download__project" href="\/workshop\/data\/poker-chip\/poker-chip\.3mf\?v=[0-9a-f]{10}" download><span><strong>3MF meie K2 seadetega<\/strong>/);
  assert.match(chip, /Algmudel: .*SOURCE\.md/);
  assert.match(downloadsOf('estonia-relief'), /estonia-relief\.3mf\?v=[0-9a-f]{10}" download>/);
  assert.deepEqual(downloadRows(downloadsOf('estonia-relief')), [['estonia-relief-stl.zip', 'Kõik STL-id', 'ZIP']]);
  const egg = downloadsOf('soma-egg');
  const plates = [...egg.matchAll(/<a class="download__project" href="[^"]+soma-egg-(\w+)\.3mf\?v=[0-9a-f]{10}" download><span><strong>([^<]+)<\/strong>/g)];
  assert.deepEqual(plates.map((match) => match[1]), ['blue', 'red', 'white'], 'a 3MF per plate, in the plates\' order');
  assert.equal(plates[0][2], 'Muna ja kork');
  assert.equal((egg.match(/avab ainult kuju/g) ?? []).length, 1, 'the note once for all the plates');
  assert.deepEqual(downloadRows(egg), [['soma-egg-stl.zip', 'Kõik STL-id ja sobivusproovid', 'ZIP']]);
  assert.deepEqual(downloadRows(downloadsOf('relief-egg')).at(-1), ['relief-egg-pieces-hard.stl', 'Rasked tükid, veel printimata', 'STL'], 'an export with link has a row of its own');
  assert.doesNotMatch(downloadsOf('yarn-bowl'), /3MF/);
  assert.deepEqual(downloadRows(downloadsOf('en', 'u6lr-schuko-mount')).map(([name, , kind]) => [name, kind]), [['u6lr-schuko-mount.stl', 'STL'], ['u6lr-schuko-mount-stl.zip', 'ZIP']]);
});

test('a zip holds exactly the exports the part offers, its fit tests apart, and is the same file every build', () => {
  const again = mkdtempSync(join(tmpdir(), 'workshop-again-'));
  try {
    execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), again, '--base', BASE], { stdio: 'pipe' });
    for (const zip of files.filter((file) => file.endsWith('.zip'))) {
      const id = zip.split('/').at(-2);
      const offered = JSON.parse(readFileSync(join(copy, 'parts', id, 'part.json'), 'utf8')).exports.filter((item) => !item.check_only);
      const held = JSON.parse(execFileSync('python3', ['-c', 'import json, sys, zipfile; print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))', join(out, zip)], { encoding: 'utf8' }));
      assert.deepEqual(held, offered.map((item) => (item.test ? `test/${item.file}` : item.file)), id);
      assert.ok(readFileSync(join(out, zip)).equals(readFileSync(join(again, zip))), `${zip} changes from build to build`);
    }
  } finally {
    rmSync(again, { recursive: true, force: true });
  }
});

test('the page ends with the licence, what it allows, and whose model or data the part builds on', () => {
  const rights = (...name) => {
    const page = readFileSync(join(out, ...name, 'index.html'), 'utf8');
    return page.slice(page.indexOf('<section class="block part__rights">'));
  };
  const chip = rights('poker-chip');
  assert.match(chip, /<p>Kohandus, litsents <a href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/">CC BY-SA 4\.0<\/a>\. Võid seda kasutada/);
  assert.match(chip, /<p>Pooled ja nende klõpsuga kinnitus on OptimalObjectsi mudelist/);
  assert.match(chip, /<a href="https:\/\/www\.thingiverse\.com\/thing:6946415">OptimalObjects, Thingiverse 6946415<\/a>/);
  assert.match(rights('u6lr-schuko-mount'), /CC BY-NC 4\.0<\/a>\.[^]*Peter H, Printables 789473<\/a>, <a [^>]+>magu, Printables 323661<\/a>/);
  assert.match(rights('estonia-relief'), /Maa- ja Ruumiamet, väljavõte 21\.11\.2026[^]*geoportaal\.maaruum\.ee/);
  assert.match(rights('en', 'soma-egg'), /<p>Our design, licence <a href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/">CC BY 4\.0<\/a>\. You may use[^<]*<\/p>/);
});

test('a card shows each colour a part is printed in', () => {
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  const swatches = (title) => index.split('<li class="card">').find((card) => card.includes(`>${title}<`)).match(/--swatch: #\w+/g).length;
  assert.equal(swatches('Eesti reljeefkaart'), 3, 'one plate in three colours');
  assert.equal(swatches('Reljeefmuna'), 1, 'two plates in one colour');
  assert.equal(swatches('KHE kalender'), 3, 'a tray in three colours and black pieces');
});

test('the page marks a flat part by the same limit as the camera', () => {
  const marked = files.filter((name) => name.endsWith('index.html')).filter((name) => {
    const html = readFileSync(join(out, name), 'utf8');
    if (!html.includes('data-stage-config')) return false;
    const flat = html.includes('data-stage data-flat ');
    assert.equal(flat, isFlat(stageConfig(name).size), name);
    return flat;
  });
  assert.ok(marked.includes(join('estonia-relief', 'index.html')) && !marked.includes(join('soma-egg', 'index.html')));
});

test('the stage knows the size of its colour parts together, and carries the notes for the print view', () => {
  assert.deepEqual(stageConfig(join('estonia-relief', 'index.html')).size, [243.571, 163.293, 8.22]);
  const chip = readFileSync(join(out, 'poker-chip', 'index.html'), 'utf8');
  assert.match(chip, /<div class="stage__notes" data-stage-notes hidden><p data-plate="0">Must pool: [^<]+<\/p><p data-plate="1">Kuldne pool: [^<]+<\/p><\/div>/);
  assert.ok(!readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8').includes('data-stage-notes'), 'no notes, no block');
});

test('a part with parameters shows their defaults and where to change them, and no other part does', () => {
  const chip = section(readFileSync(join(out, 'poker-chip', 'index.html'), 'utf8'), 'Tee oma versioon');
  assert.match(chip, /<code>name = &quot;ÄSS&quot;;  \/\/ Nimi kuldsel poolel\ntitle = &quot;ALL IN&quot;;  \/\/ Kiri mustal poolel<\/code>/);
  assert.match(chip, /<a href="https:\/\/github\.com\/khelias\/khe-workshop\/archive\/refs\/heads\/main\.zip">kogu hoidla zip-failina<\/a>, ava selles <code>parts\/poker-chip\/poker-chip\.scad<\/code>/);
  assert.ok(!readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8').includes('Tee oma versioon'));
});

// The build of a repo with only this part, broken by `change` to its part.json and `tamper` to its published
// files, fails naming the part and saying `message`.
function failsToBuild(id, { change = (part) => part, tamper = () => {} }, message, name) {
  const repo = mkdtempSync(join(tmpdir(), 'workshop-bad-part-'));
  try {
    for (const folder of ['scripts', 'web', 'fonts']) cpSync(join(copy, folder), join(repo, folder), { recursive: true });
    cpSync(join(copy, 'parts', id), join(repo, 'parts', id), { recursive: true });
    const file = join(repo, 'parts', id, 'part.json');
    writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8')))));
    tamper(join(repo, 'parts', id, 'published'));
    assert.throws(() => execFileSync('python3', [join(repo, 'scripts', 'site_build.py'), join(repo, 'out')], { stdio: 'pipe' }),
      (error) => String(error.stderr).includes(`FAIL ${id}`) && String(error.stderr).includes(message), name);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

test('a parameter the source does not assign its default at top level, a remix without its credit, or a published part without its card, with one over 300 KB or without its kind, fails the build', () => {
  const cases = {
    parameter: [{ change: (part) => ({ ...part, parameters: [{ name: 'colour', default: 'red', label: { et: 'Värv', en: 'Colour' } }] }) }, 'parameter colour'],
    card: [{ change: ({ card, ...part }) => part }, 'the card picture is missing'],
    kind: [{ change: (part) => ({ ...part, kind: 'download' }) }, 'kind is own or remix'],
    credit: [{ change: (part) => ({ ...part, kind: 'remix', credit: null }) }, 'a remix credits'],
    'big card': [{ tamper: (published) => writeFileSync(join(published, 'card.jpg'), Buffer.alloc(300 * 1024 + 1)) }, 'card.jpg is over'],
    default: [{ change: (part) => ({ ...part, parameters: [{ name: 'mode', default: 'lid', label: { et: 'Osa', en: 'Part' } }] }) }, 'parameter mode'],
  };
  for (const [name, [broken, message]] of Object.entries(cases)) failsToBuild('fixture-draft', broken, message, name);
});

test('a draft may have plates but no proof, and without plates it names a colour', () => {
  const problems = (part) => JSON.parse(execFileSync('python3', ['-c', 'import json, sys; sys.path.insert(0, "scripts"); import workshop; print(json.dumps(workshop.draft_problems(json.loads(sys.argv[1]))))',
    JSON.stringify({ published: true, draft: true, ...part })], { cwd: copy, encoding: 'utf8' }));
  assert.deepEqual(problems({ plates: [{}] }), []);
  assert.deepEqual(problems({ stage_colour: '#c42d26' }), []);
  assert.match(problems({ plates: [{}], proof: {} })[0], /no longer a draft/);
  assert.match(problems({})[0], /needs stage_colour/);
});

test('a plate without its replay or picture, or with colours named twice, wrongly or unlike its replay, fails the build', () => {
  const first = (change) => (part) => ({ ...part, plates: part.plates.map((plate, index) => (index ? plate : { ...plate, ...change })) });
  const cases = {
    replay: [{ tamper: (published) => rmSync(join(published, 'replay-board.bin.gz')) }, 'replay-board.bin.gz is missing'],
    picture: [{ tamper: (published) => rmSync(join(published, 'plate-board.jpg')) }, 'plate-board.jpg is missing'],
    twice: [{ change: first({ colour: '#2b2b2b' }) }, 'not both'],
    shape: [{ change: first({ colours: '#2b2b2b' }) }, 'colours is a list'],
    stale: [{ change: first({ colours: ['#ffffff', '#2b2b2b', '#1f5fe0'] }) }, 'made with other colours'],
  };
  for (const [name, [broken, message]] of Object.entries(cases)) failsToBuild('khe-calendar', broken, message, name);
});

test('a 3MF list without a different known plate per entry, a layer change it does not declare or lacks, or a layer_tools that is no boolean, fails the build', () => {
  // On the capsule tower, whose first 3MF has a layer colour change and whose second has none.
  const tower = (change) => ({ change: (part) => ({ ...part, project_3mf: change(part.project_3mf) }) });
  const dropLayers = (published) => execFileSync('python3', ['-c', `import sys, zipfile
layers = 'Metadata/custom_gcode_per_layer.xml'
with zipfile.ZipFile(sys.argv[1]) as src:
    assert layers in src.namelist(), 'the tower 3MF has no layer change to take out'
    items = [(i, src.read(i)) for i in src.infolist() if i.filename != layers]
with zipfile.ZipFile(sys.argv[1], 'w') as dst:
    for i, data in items:
        dst.writestr(i, data)`, join(published, 'capsule-tower-tower.3mf')]);
  const cases = {
    'no plate': [tower(([first, second]) => [first, { exports: second.exports }]), 'a different plate'],
    'same plate': [tower(([first, second]) => [first, { ...second, plate: first.plate }]), 'a different plate'],
    'unknown plate': [tower(([first, second]) => [first, { ...second, plate: 'lid' }]), 'a plate the part does not list'],
    'not a boolean': [tower(([first, second]) => [{ ...first, layer_tools: 'yes' }, second]), 'layer_tools is true or false'],
    undeclared: [tower(([{ layer_tools, ...first }, second]) => [first, second]), 'what an unsliced project does not'],
    missing: [{ tamper: dropLayers }, 'has no layer colour change'],
  };
  for (const [name, [broken, message]] of Object.entries(cases)) failsToBuild('capsule-tower', broken, message, name);
});

test('an index whose parts are not those of the shelf\'s picture is a card per part, newest print first and drafts last, with no stage', () => {
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  assert.equal([...index.matchAll(STAGE_CONFIG)].length, 0, 'no stage on the index');
  assert.match(index, /<h1 class="visually-hidden">Riiul<\/h1>/);
  const order = [...index.matchAll(/<a class="card__link" href="\/workshop\/([\w-]+)\/">/g)].map((match) => match[1]);
  assert.deepEqual(order, ['khe-calendar', 'over-the-edge', 'estonia-puzzle', 'estonia-relief', 'poker-chip', 'relief-egg', 'soma-egg', 'capsule-tower', 'yarn-bowl', 'u6lr-schuko-mount', 'blind-scale', 'blocky-ornaments', 'fixture-draft', 'windmill']);
  const card = (page, id) => {
    const at = page.indexOf(`/${id}/"`, page.indexOf('<ul class="cards">'));
    return page.slice(at, page.indexOf('</li>', at));
  };
  assert.match(card(index, 'poker-chip'), /<img src="\/workshop\/data\/poker-chip\/card\.jpg\?v=[0-9a-f]{10}" alt="" width="1120" height="700" loading="lazy">/);
  assert.match(card(index, 'poker-chip'), /<span class="label card__kicker">Kohandus, CC BY-SA<\/span>/);
  assert.match(card(index, 'u6lr-schuko-mount'), /card__kicker">Kohandus, CC BY-NC</);
  assert.match(card(index, 'yarn-bowl'), /card__kicker">Oma kavand</);
  assert.equal(index.match(/<img src="[^"]*card\.jpg[^"]*"[^>]* loading="lazy">/g).length, order.length - 2, 'the first two cards load at once');
  assert.doesNotMatch(index, /data-shelf|first\.js/);
  assert.match(card(index, 'soma-egg'), /(?:<span class="swatch"[^>]*><\/span>){3}3 plaati, 2 h 18 min</);
  assert.match(card(index, 'capsule-tower'), />2 plaati, 15 h 47 min</);
  assert.match(card(index, 'yarn-bowl'), /aria-hidden="true"><\/span>6 h 47 min</);
  assert.match(card(index, 'fixture-draft'), /<span class="swatch" style="--swatch: #c42d26" aria-hidden="true"><\/span><span class="swatch" style="--swatch: #f2efe8" aria-hidden="true"><\/span>Kavand</);
  const en = readFileSync(join(out, 'en', 'index.html'), 'utf8');
  assert.match(card(en, 'poker-chip'), /card__kicker">Remix, CC BY-SA</);
  assert.match(card(en, 'soma-egg'), />3 plates, 2 h 18 min</);
});

const shelfOf = (name) => {
  const page = readFileSync(join(shelved, name), 'utf8');
  return { page, config: JSON.parse(page.match(/<script type="application\/json" data-shelf-config>(.*?)<\/script>/s)[1]) };
};

test('the index is a picture of the shelf with a link over every published part, by day and by night, wide and narrow', () => {
  const { page, config } = shelfOf('index.html');
  const manifest = JSON.parse(readFileSync(join(root, 'web', 'shelf', 'shelf.json'), 'utf8'));
  const links = [...page.matchAll(/<li style="([^"]+)"><a data-part="([\w-]+)" href="([^"]+)"><span>([^<]+)</g)].map(([all, style, ...rest]) => [all, ...rest.slice(0, 2), style, rest[2]]);
  const ids = publishedIds((part) => !part.version_of);
  assert.deepEqual(links.map(([, id]) => id).sort(), ids.sort());
  assert.equal(links[0][1], 'over-the-edge', 'the newest first');
  for (const [, id, href, style] of links) {
    assert.equal(href, `/workshop/${id}/`);
    for (const [side, value] of [...style.matchAll(/--([nw][xywhn]): ([\d.]+)%/g)].map(([, name, percent]) => [name, Number(percent)])) assert.ok(value >= 0 && value <= 100, `${id} ${side}`);
    assert.equal(style.split(';').length, 10, id);
  }
  const played = [...page.matchAll(/<a class="shelf__play" href="\/workshop\/([\w-]+)\/#game"/g)].map(([, id]) => id);
  assert.deepEqual(played.sort(), ['blind-scale', 'estonia-puzzle', 'khe-calendar', 'over-the-edge', 'windmill'], 'every game is played from the shelf');
  for (const id of played) assert.match(readFileSync(join(shelved, id, 'index.html'), 'utf8'), /<section class="game[^>]* id="game"/, id);
  // Every picture, those of the config too, is there and versioned.
  const pictures = [...page.matchAll(/\/workshop\/assets\/shelf\/([\w-]+\.webp)\?v=[0-9a-f]{10}/g)].map(([, name]) => name);
  assert.deepEqual([...new Set(pictures)].sort(), Object.keys(manifest.shapes).flatMap((shape) => ['day', 'day-empty', 'night', 'night-empty'].map((what) => `${shape}-${what}.webp`)).sort());
  for (const name of pictures) assert.ok(existsSync(join(shelved, 'assets', 'shelf', name)), name);
  const css = readFileSync(join(root, 'web', 'src', 'room.css'), 'utf8');
  assert.ok(css.includes(`@media ${config.narrow}`), 'the styles turn narrow where the picture does');
  assert.equal([...page.matchAll(/class="card"|first\.js/g)].length, 0);
  assert.match(page, /data-part="blind-scale"[^>]*><span>Pime kaal<span class="visually-hidden">, Kavand</, 'a draft says so in its link');
  assert.match(shelfOf(join('en', 'index.html')).page, /data-part="estonia-puzzle" href="\/workshop\/en\/estonia-puzzle\/"/, 'where its link in hand goes');
});

test('what a pressed thing needs in hand is in the page: its data, colours, words and place', () => {
  const { config: { parts, text } } = shelfOf('index.html');
  assert.deepEqual(text, { apart: 'Võta lahti', together: 'Pane kokku' });
  for (const part of parts) {
    assert.match(part.data, new RegExp(`^/workshop/data/${part.id}/shelf\\.bin\\.gz\\?v=[0-9a-f]{10}$`));
    const items = parseShelf(new Uint8Array(gunzipSync(readFileSync(join(shelved, pathOf(part.data))))));
    assert.equal(items.length, part.items.length, part.id);
    for (const { colour } of part.items) assert.match(colour, /^#[0-9a-f]{6}$/i);
    for (const shape of ['wide', 'narrow']) assert.equal(part.places[shape].thing.length, 4, part.id);
  }
  assert.deepEqual(parts.filter((part) => part.draft).map((part) => part.id).sort(), ['blind-scale', 'blocky-ornaments', 'windmill']);
  const bowl = parts.find((part) => part.id === 'yarn-bowl');
  assert.deepEqual(bowl.items.map((item) => item.colour), ['#e8302a', '#FFFFFF'], 'the bowl in its plate\'s colour, its stamp in the one below the replay');
  assert.equal(shelfOf(join('en', 'index.html')).config.parts.find((part) => part.id === 'estonia-puzzle').name, 'Estonia puzzle');
});

test('the game is first on its part\'s page, with its tasks, its pieces and its cards to print', () => {
  const page = readFileSync(join(out, 'over-the-edge', 'index.html'), 'utf8');
  assert.ok(page.indexOf('data-game ') > 0 && page.indexOf('data-game ') < page.indexOf('data-stage '));
  const { tasks, pictures, pieces } = JSON.parse(page.match(/data-game-config>(.*?)<\/script>/s)[1]);
  assert.equal(tasks.length, 44);
  for (const url of Object.values(pictures).flatMap((light) => Object.values(light))) assert.ok(/\?v=[0-9a-f]{10}$/.test(url) && resolves(url), url);
  for (const plank of tasks.flatMap((task) => task.planks)) assert.ok(pieces.at[plank], `plank ${plank} is on the sheet`);
  const english = readFileSync(join(out, 'en', 'over-the-edge', 'index.html'), 'utf8');
  assert.match(page, /<h2>Laadi alla<\/h2>\s*<ul class="download__files download__files--first"><li><a href="[^"]*over-the-edge-cards-et\.pdf\?v=[0-9a-f]{10}" download>/);
  assert.match(english, /over-the-edge-cards-en\.pdf\?v=[0-9a-f]{10}" download>/);
  assert.deepEqual(files.filter((name) => name.endsWith('index.html') && readFileSync(join(out, name), 'utf8').includes('data-game')).sort(), ['blind-scale/index.html', 'en/blind-scale/index.html', 'en/estonia-puzzle/index.html', 'en/khe-calendar-v1/index.html', 'en/khe-calendar/index.html', 'en/over-the-edge/index.html', 'en/windmill/index.html', 'estonia-puzzle/index.html', 'khe-calendar-v1/index.html', 'khe-calendar/index.html', 'over-the-edge/index.html', 'windmill/index.html']);
});

// What a game's script says, and those it shares, is there in both languages.
function sameWords(id, [estonian, english], ...shared) {
  for (const name of [id, ...shared]) for (const [, key] of readFileSync(join(root, 'web', 'src', `${name}.js`), 'utf8').matchAll(/\btext\.(\w+)/g)) assert.ok(estonian[key], key);
  const keys = (said) => (typeof said === 'object' ? Object.entries(said).map(([key, value]) => [key, keys(value)]) : typeof said);
  assert.deepEqual(keys(estonian), keys(english));
}

test('a game played live has its shapes, its rules in pictures and the same words to say in both languages', () => {
  for (const [id, steps] of [['blind-scale', 6], ['windmill', 3]]) sameWords(id, ['', 'en/'].map((lang) => {
    const page = readFileSync(join(out, lang, id, 'index.html'), 'utf8');
    const { shapes, text } = JSON.parse(page.match(/data-game-config>(.*?)<\/script>/s)[1]);
    assert.ok(resolves(shapes), shapes);
    const pictures = [...page.matchAll(/<li><img src="([^"]*\/assets\/game\/[^"]+)"/g)].map(([, url]) => url);
    assert.equal(pictures.length, steps);
    for (const url of pictures) assert.ok(/\?v=[0-9a-f]{10}$/.test(url) && resolves(url), url);
    assert.match(page, new RegExp(`${id}-rules-(?:et|en)\\.pdf\\?v=[0-9a-f]{10}" download>`));
    return text;
  }));
  assert.match(readFileSync(join(out, 'blind-scale', 'index.html'), 'utf8'), /<h2 class="band__next">Prinditav mäng</, 'a draft is not called printed');
});

test('the windmills start from even places, and the page says who the game is not for', () => {
  for (const [lang, warning] of [['', 'Ei sobi alla 3-aastasele: väikesed osad, lämbumisoht.'], ['en', 'Not for children under three: small parts, choking hazard.']]) {
    const page = readFileSync(join(out, lang, 'windmill', 'index.html'), 'utf8');
    const { places, model } = JSON.parse(page.match(/data-game-config>(.*?)<\/script>/s)[1]);
    assert.deepEqual(Object.keys(places), ['3', '5']);
    assert.ok(model.daisies.every((daisy) => daisy.length === 4));
    assert.deepEqual(['step', 'teeth', 'base', 'thick', 'peg_top', 'tower', 'roof_foot'].filter((name) => typeof model[name] !== 'number'), []);
    for (const item of ['board', 'gears', 'cloths', 'blue-roof', 'red-roofs']) assert.match(model.colours[item], /^#[0-9a-f]{6}$/);
    assert.ok(page.includes(`<p class="game__warning">${warning}</p>`));
  }
});

test('the calendar is played in the page\'s language, on the board its model has', () => {
  for (const [name, sizes] of [['khe-calendar', [54, 9, 12, 31, 7]], ['khe-calendar-v1', [48, 8, 12, 31, undefined]]]) {
    const said = ['et', 'en'].map((lang) => {
      const page = readFileSync(join(out, lang === 'en' ? 'en' : '', name, 'index.html'), 'utf8');
      const { id, shapes, text, layout, lang: spoken } = JSON.parse(page.match(/data-game-config>(.*?)<\/script>/s)[1]);
      assert.ok(resolves(shapes) && shapes.includes(`/${name}.json`), shapes);
      assert.deepEqual([id, spoken], [name, lang]);
      assert.deepEqual([layout.cells, layout.pieces, layout.months, layout.days, layout.weekdays].map((list) => list?.length), sizes);
      assert.deepEqual([text.months.length, text.weekdays.length], [12, 7]);
      assert.match(page, /<script type="module" src="[^"]*\/assets\/src\/khe-calendar\.js/);
      assert.doesNotMatch(page, /Kavand|Draft/);
      return text;
    });
    sameWords('khe-calendar', said, 'laying');
  }
});

test('the puzzle is played with the pieces its model has', () => {
  sameWords('estonia-puzzle', ['', 'en'].map((lang) => {
    const page = readFileSync(join(out, lang, 'estonia-puzzle', 'index.html'), 'utf8');
    const { shapes, text, layout } = JSON.parse(page.match(/data-game-config>(.*?)<\/script>/s)[1]);
    assert.ok(resolves(shapes) && shapes.includes('/estonia-puzzle.json'), shapes);
    assert.deepEqual([layout.pieces.length, layout.heart.length], [8, 11]);
    return text;
  }), 'laying');
});

test('an earlier version is off the index, and it and the newest one lead to each other', () => {
  for (const [lang, folder, names, title] of [['et', '', ['Versioon 2', 'Versioon 1'], 'KHE kalender'], ['en', 'en/', ['Version 2', 'Version 1'], 'KHE calendar']]) {
    for (const room of [out, shelved]) assert.doesNotMatch(readFileSync(join(room, folder, 'index.html'), 'utf8'), /khe-calendar-v1/);
    for (const here of [0, 1]) {
      const page = readFileSync(join(shelved, folder, ['khe-calendar', 'khe-calendar-v1'][here], 'index.html'), 'utf8');
      const links = [...page.match(/<nav class="part__versions"[^>]*>(.*?)<\/nav>/s)[1].matchAll(/<a href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)];
      assert.deepEqual(links.map(([, href, , name]) => [href, name]), [[`/workshop/${folder}khe-calendar/`, names[0]], [`/workshop/${folder}khe-calendar-v1/`, names[1]]], lang);
      assert.deepEqual(links.map(([, , current]) => Boolean(current)), [here === 0, here === 1]);
      assert.ok(page.includes(`<h1>${title}</h1>`));
    }
  }
  assert.doesNotMatch(readFileSync(join(out, 'soma-egg', 'index.html'), 'utf8'), /part__versions/);
  failsToBuild('khe-calendar-v1', { change: (part) => ({ ...part, version_of: 'no-such-part' }) }, 'names no published part that is the newest');
});

test('a published part without its place on the shelf or its data, or with data from another STL or over its budget, fails the build', () => {
  const file = (published) => join(published, 'shelf.bin.gz');
  const cases = {
    place: [{ change: ({ shelf, ...part }) => part }, 'shelf needs a size'],
    size: [{ change: (part) => ({ ...part, shelf: { size: 2 } }) }, 'shelf needs a size'],
    data: [{ tamper: (published) => rmSync(file(published)) }, 'shelf.bin.gz is missing'],
    broken: [{ tamper: (published) => writeFileSync(file(published), 'nothing') }, 'shelf.bin.gz cannot be read'],
    budget: [{ tamper: (published) => writeFileSync(file(published), Buffer.alloc(300 * 1024 + 1)) }, 'shelf.bin.gz is over'],
    stale: [{ change: (part) => ({ ...part, assembly: { ...part.assembly, items: part.assembly.items.toReversed() } }) }, 'was made from other files'],
  };
  for (const [name, [broken, message]] of Object.entries(cases)) failsToBuild('fixture-draft', broken, message, name);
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
  assert.match(facts(name), /^[\d,]+ x [\d,]+ x [\d,]+ mm$/, 'only its size: no time, filament or date');
  for (const source of ['fixture-draft/fixture-draft.scad', 'fixture-draft/shapes.scad']) {
    assert.ok(page.includes(`href="https://github.com/khelias/khe-workshop/blob/main/parts/${source}"`), `the page links ${source}`);
  }
});

test('a draft shows its plates and its Print view beside its label, with the time and filament but no date', () => {
  const page = readFileSync(join(out, 'blind-scale', 'index.html'), 'utf8');
  assert.match(page, /Kavand, veel printimata/);
  assert.match(page, /<h2>Plaadid<\/h2><p class="fact">4 plaati, 7 h 56 min, 270 g<\/p>/);
  assert.ok(page.includes('data-view="print"'));
  assert.equal(stageConfig(join('blind-scale', 'index.html')).plates.length, 4);
  assert.match(facts(join('blind-scale', 'index.html')), /^PLA, [\d,]+ x [\d,]+ x [\d,]+ mm$/);
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), />Kavand, 4 plaati, 7 h 56 min</);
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

test('the room as khe.ee serves it: every page in both languages with its header, share card and sitemap entries, and every file it links under its hash', () => {
  const site = mkdtempSync(join(tmpdir(), 'workshop-khe-ee-'));
  try {
    execFileSync('python3', [join(root, 'scripts', 'site_build.py'), site, '--base', BASE, '--shell'], { stdio: 'pipe' });
    assert.throws(() => execFileSync('python3', [join(root, 'scripts', 'site_build.py'), site, '--base', BASE, '--shell'], { stdio: 'pipe' }),
      (error) => String(error.stderr).includes('needs an empty folder'), 'an earlier build stays out of a new one');
    const ids = publishedIds();
    const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);
    const sitemap = readFileSync(join(site, 'sitemap.xml'), 'utf8');
    const paths = ['', 'en/'].flatMap((lang) => ['', ...ids.map((id) => `${id}/`)].map((path) => `${lang}${path}`));
    assert.deepEqual([...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url).sort(), paths.map((path) => `https://khe.ee${BASE}${path}`).sort());
    const pages = readdirSync(site, { recursive: true }).map(String).filter((name) => name.endsWith('.html'));
    assert.equal(pages.length, paths.length);

    for (const path of paths) {
      const page = readFileSync(join(site, path, 'index.html'), 'utf8');
      assert.ok(!/<!-- khe:|noindex/.test(page), `${path} has its markers filled and may be indexed`);
      assert.match(page, path.startsWith('en/') ? /site-header__title-text">Shelf</ : /site-header__title-text">Riiul</, path);
      assert.match(page, path.startsWith('en/') ? /rel="manifest" href="[^"]*manifest-en\.json/ : /rel="manifest" href="[^"]*manifest-et\.json/, `${path} opens from a home screen`);
      assert.ok(!/analytics-consent|cloudflareinsights/.test(page), `${path} loads no third-party statistics (estate ADR-061)`);
      assert.deepEqual([...page.matchAll(/<a class="site-(?:header__(?:menu-)?|footer__)code" href="([^"]*)"/g)].map(([, href]) => href), Array(3).fill('https://github.com/khelias/khe-workshop'), `${path} links its code in the header, the menu and the footer`);
      const part = path.replace(/^en\//, '');
      const card = part && `${BASE}data/${part}card.jpg?v=${hash(join(site, 'data', part, 'card.jpg'))}`;
      for (const name of ['property="og:image"', 'name="twitter:image"']) assert.ok(page.includes(`<meta ${name} content="https://khe.ee${card || '/share/workshop.jpg'}">`), `${path} ${name}`);
      assert.ok(page.includes(`<meta property="og:url" content="https://khe.ee${BASE}${path}">`), path);
      assert.deepEqual(page.match(/<link rel="canonical"[^>]*>/g), [`<link rel="canonical" href="https://khe.ee${BASE}${path}">`], path);
    }

    const three = new Set();
    const linked = pages.concat(readdirSync(site, { recursive: true }).map(String).filter((name) => /\.(?:js|css)$|manifest-\w+\.json$/.test(name) && !name.includes('vendor')));
    for (const name of linked) {
      const text = readFileSync(join(site, name), 'utf8').replaceAll('&amp;', '&');
      // Anywhere in the text, srcset and the pages' JSON too: the server caches both folders for 30 days.
      for (const [, url, given] of text.matchAll(/(\/workshop\/(?:assets|data)\/[\w./-]+\.\w+)(?:\?v=(\w+))?/g)) {
        const file = join(site, url.slice(BASE.length));
        assert.ok(existsSync(file), `${name} links ${url}`);
        assert.equal(given, hash(file), `${name} links ${url} under its hash`);
      }
      for (const [url] of text.matchAll(/[\w./-]*three\.module\.js(?:\?v=\w+)?/g)) three.add(url);
    }
    assert.equal(three.size, 1, `one three.js for the whole room, not ${[...three].join(', ')}`);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});
