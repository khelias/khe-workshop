import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

// The private room, built from made-up projects in fixtures/data. One of them names a part that is not
// published, so the build renders it with OpenSCAD.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = mkdtempSync(join(tmpdir(), 'workshop-private-'));
const copy = mkdtempSync(join(tmpdir(), 'workshop-repo-'));
const data = mkdtempSync(join(tmpdir(), 'workshop-data-'));
after(() => [out, copy, data].forEach((folder) => rmSync(folder, { recursive: true, force: true })));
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
// The plates of made-up slices, written as plate_data.py writes a real one's: 2 min and 1.5 g each, in the
// slicer's default colour when `grey`, without a weight when `weightless`.
const PLATES = `
import json, sys, tempfile, zipfile
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import plate_data
GCODE = """; total layer number: 2
;LAYER_CHANGE
;Z:0.2
G1 X10 Y10
;TYPE:Outer wall
G1 X20 Y10 E1
;LAYER_CHANGE
;Z:0.4
G1 X20 Y20 E1
; filament_colour = %s
; estimated printing time (normal mode) = 2m 0s
"""
for project, name, *kind in json.loads(sys.argv[3]):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"{name}.gcode.3mf"
        with zipfile.ZipFile(path, "w") as archive:
            gcode = GCODE % ("#F2754E" if kind == ["grey"] else "#1f5fe0")
            archive.writestr("Metadata/plate_1.gcode", gcode + ("" if kind == ["weightless"] else "; filament used [g] = 1.50\\n"))
            archive.writestr("Metadata/plate_1.png", b"made up")
        plate_data.write(path, Path(sys.argv[2]) / "projects" / project)
`;
const writePlates = (folder, plates) => execFileSync('python3', ['-c', PLATES, join(copy, 'scripts'), folder, JSON.stringify(plates)], { stdio: 'pipe' });
cpSync(join(here, 'fixtures', 'data'), data, { recursive: true });
writePlates(data, [
  ['made-up-egg', 'egg_second'], ['made-up-egg', 'egg_third'], ['made-up-egg', 'egg_fourth'], ['made-up-egg', 'egg_first', 'grey'],
  ['made-up-cup', 'cup'], ['made-up-hook', 'hook'], ['made-up-lid', 'lid'], ['made-up-peg', 'peg'], ['made-up-toy', 'toy_kept'],
]);
// In UTC, as on the deploy's runner: the days and times are Tallinn's all the same.
execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), out, '--projects', data],
  { stdio: 'pipe', env: { ...process.env, TZ: 'UTC' } });

const read = (...path) => readFileSync(join(out, ...path), 'utf8');
const filesIn = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => relative(folder, join(entry.parentPath, entry.name))).sort();
const sameFiles = (one, other) => {
  assert.deepEqual(filesIn(one), filesIn(other));
  for (const name of filesIn(one)) assert.ok(readFileSync(join(one, name)).equals(readFileSync(join(other, name))), name);
};
const tileOf = (index, id) => index.slice(index.indexOf(`href="${id}/"`), index.indexOf('</li>', index.indexOf(`href="${id}/"`)));
const rowsOf = (page) => [...page.matchAll(/<button type="button" class="plate" data-pick="(\d*)" aria-pressed="(true|false)" disabled>(.*?)<\/button>/g)]
  .map(([, pick, pressed, html]) => ({ pick, pressed, html, text: html.replace(/<[^>]+>/g, '|').split('|').filter(Boolean) }));
const config = (page) => JSON.parse(page.match(/<script type="application\/json" data-stage-config>(.*?)<\/script>/s)[1]);

test('the index lists what waits for the printer, what is in progress, what is done, and what was dropped folded last', () => {
  const index = read('index.html');
  assert.match(index, /<h1 class="visually-hidden">Projektid<\/h1>/);
  const headings = [...index.matchAll(/<h2>(.*?) <span class="fact">(\d+)<\/span><\/h2>/g)].map((match) => `${match[1]} ${match[2]}`);
  assert.deepEqual(headings, ['Ootab printerit 5', 'Pooleli ja ideed 2', 'Valmis 1', 'Loobutud 1']);
  const order = ['egg', 'cup', 'hook', 'lid', 'peg', 'box', 'chip', 'vase', 'toy'].map((id) => index.indexOf(`href="made-up-${id}/"`));
  assert.ok(order[0] > 0, 'the first is there');
  assert.deepEqual(order, order.toSorted((a, b) => a - b), 'the newest print first, then by name');
  for (const id of ['cup', 'egg', 'chip', 'toy']) assert.equal(index.split(`href="made-up-${id}/"`).length, 2, `${id} is there once`);
  assert.match(index, /<details class="group group--dropped">\n<summary><h2>Loobutud <span class="fact">1<\/span><\/h2><\/summary>\n<ul class="tiles">[\s\S]*made-up-toy\//);
  assert.match(read('en', 'index.html'), /<h2>Waiting for the printer /);
});

test('the head of the list says how many plates wait and how long they take', () => {
  assert.match(read('index.html'), /<div class="block__head group__head"><h2>Ootab printerit <span class="fact">5<\/span><\/h2><p class="fact">7 plaati ootel, 3 h 23 min<\/p><\/div>/);
  assert.match(read('en', 'index.html'), /<p class="fact">7 plates waiting, 3 h 23 min<\/p>/);
});

test('a project with waiting plates says how many on its picture and what they take, another its state and its prints', () => {
  const index = read('index.html');
  assert.match(tileOf(index, 'made-up-egg'), /<span class="tile__waiting">3 plaati<\/span>.*<span class="fact">1 h 38 min, 37 g<\/span>/s);
  assert.match(tileOf(index, 'made-up-hook'), /<span class="tile__waiting">1 plaat<\/span>/);
  assert.match(read('en', 'index.html'), /<span class="tile__waiting">3 plates<\/span>/);
  assert.match(tileOf(index, 'made-up-box'), /<span class="fact">Kavand<\/span>/);
  assert.match(tileOf(index, 'made-up-vase'), /<span class="fact">Prinditud, 1 printimine, 5\.1\.<\/span>/);
  for (const id of ['made-up-toy', 'made-up-vase', 'made-up-box']) assert.doesNotMatch(tileOf(index, id), /tile__waiting/, id);
});

test('a tile shows the card, else the first plate; a project with neither is a plain row under the tiles', () => {
  const index = read('index.html');
  assert.match(tileOf(index, 'made-up-egg'), /<img src="cards\/made-up-egg\.jpg" alt="" loading="lazy">/, 'a card wins over a plate');
  assert.match(tileOf(index, 'made-up-hook'), /<img src="data\/plates\/made-up-hook\/hook\.png" alt="" loading="lazy">/);
  assert.ok(existsSync(join(out, 'cards', 'made-up-toy.jpg')));
  assert.match(index, /<a class="row__link" href="made-up-vase\/"><span class="row__title">Näidisvaas<\/span>/, 'no picture, no tile');
});

// What stands in each cabinet of an index, by project.
const cabinets = (index) => [...index.matchAll(/<script type="application\/json" data-shelf-config>(.*?)<\/script>/gs)]
  .map(([, json]) => Object.fromEntries(JSON.parse(json).parts.map((part) => [part.id.replace('made-up-', ''), part])));

test('each group with pictures stands in a cabinet of its own, its tiles after it for where 3D cannot run', () => {
  const index = read('index.html');
  const boxes = cabinets(index);
  assert.deepEqual(boxes.map((box) => Object.keys(box)), [['egg', 'cup', 'hook', 'lid', 'peg']], 'no cabinet for rows, nor for what was dropped');
  assert.match(index, /<section class="shelf" data-shelf aria-label="Ootab printerit">[\s\S]*<\/section>\n<ul class="tiles">/);
  assert.match(index, /<script src="assets\/src\/first\.js"><\/script>/);
  const { egg, hook } = boxes[0];
  // The egg's published part, drawn from its own data; the hook has no model, so its plate is framed.
  assert.deepEqual([egg.data, egg.picture, egg.size, egg.items.length], ['data/shelf/made-up-egg.bin.gz', undefined, 0.62, 9]);
  assert.deepEqual(readFileSync(join(out, egg.data)), readFileSync(join(copy, 'parts', 'soma-egg', 'published', 'shelf.bin.gz')));
  assert.deepEqual([hook.data, hook.picture, hook.lean], [undefined, 'data/plates/made-up-hook/hook.png', true]);
  assert.deepEqual([egg.badge, egg.about], ['3 plaati', 'Ootab printimist, 3 plaati, 1 h 38 min, 37 g']);
  assert.deepEqual(egg.rows, [['Teine muna', '1 h 16 min'], ['Kolmas muna', '2 min'], ['Neljas muna', '20 min']], 'no price without costs.json');
  const english = cabinets(read('en', 'index.html'))[0].egg;
  assert.deepEqual([english.badge, english.rows[0], english.data], ['3 plates', ['A second egg', '1 h 16 min'], '../data/shelf/made-up-egg.bin.gz']);
  for (const { id } of Object.values(boxes[0])) assert.match(index, new RegExp(`<a class="tile__link" data-part="${id}"`), 'the link a thing in hand opens');
});

test("a project stands as its own model or its unpublished part only while its data is made from them, else as its picture", () => {
  const python = (code) => JSON.parse(execFileSync('python3', ['-c', `import json, sys\nfrom pathlib import Path\nsys.path.insert(0, sys.argv[1])\nimport workshop as ws\n${code}`,
    join(copy, 'scripts'), data], { encoding: 'utf8' }));
  const project = (id) => `Path(sys.argv[2]) / "projects" / "${id}"`;
  const chip = python(`folder = ${project('made-up-chip')}\nprint(json.dumps({"items": ws.file_origins(folder, ["model/lower.stl", "model/upper.stl"])}))`);
  const vase = python('print(json.dumps(ws.project_origins(None, {}, {part["id"]: part for part in ws.load_parts()}["fixture-draft"])))');
  const build = (heads, extra = { shelf: { size: 0.5 } }) => {
    const folder = mkdtempSync(join(tmpdir(), 'workshop-shelf-'));
    try {
      cpSync(data, folder, { recursive: true });
      for (const [id, head] of Object.entries(heads)) {
        const home = join(folder, 'projects', id);
        cpSync(join(folder, 'projects', 'made-up-egg', 'card.jpg'), join(home, 'card.jpg'));
        if (!head) continue;
        writeFileSync(join(home, 'project.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(home, 'project.json'), 'utf8')), ...extra }));
        mkdirSync(join(home, 'model'), { recursive: true });
        const text = Buffer.from(JSON.stringify({ step: 1, ...head, items: head.items.map((item) => ({ ...item, vertices: 0, triangles: 0 })) }));
        const size = Buffer.alloc(4);
        size.writeUInt32LE(text.length);
        writeFileSync(join(home, 'model', 'shelf.bin.gz'), gzipSync(Buffer.concat([Buffer.from('KHESHLF1'), size, text])));
      }
      const said = execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), join(folder, 'out'), '--projects', folder], { encoding: 'utf8' });
      const all = Object.assign({}, ...cabinets(readFileSync(join(folder, 'out', 'index.html'), 'utf8')));
      return { chip: all.chip, vase: all.vase, said };
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };
  const good = build({ 'made-up-chip': chip, 'made-up-vase': vase }, { shelf: { size: 0.5 }, builds: 'https://claude.ai/artifact/Abc' });
  assert.deepEqual([good.chip.data, good.chip.size, good.chip.items.map(({ colour }) => colour), good.chip.links],
    ['data/shelf/made-up-chip.bin.gz', 0.5, ['#1a1a1a', '#c9a65a'], [{ text: '3D Builds', href: 'https://claude.ai/artifact/Abc' }]]);
  assert.deepEqual([good.vase.data, good.vase.items.length], ['data/shelf/made-up-vase.bin.gz', 2]);
  assert.doesNotMatch(good.said, /note/);
  const none = build({ 'made-up-chip': null, 'made-up-vase': null });
  assert.deepEqual([none.chip.data, none.chip.picture], [undefined, 'cards/made-up-chip.jpg'], 'its own model is not the part it was made from');
  assert.deepEqual([none.vase.data, none.vase.picture], [undefined, 'cards/made-up-vase.jpg']);
  const stale = build({ 'made-up-chip': { items: chip.items.slice(1) }, 'made-up-vase': { ...vase, source: 'another' } });
  assert.deepEqual([stale.chip.data, stale.vase.data], [undefined, undefined]);
  assert.match(stale.said, /note: made-up-chip has cabinet data made from something else/);
  assert.match(stale.said, /note: made-up-vase has/);
  const cut = { ...vase, items: vase.items.map((item) => ({ ...item, defines: { ...item.defines, wall: 9 } })) };
  assert.equal(build({ 'made-up-vase': cut }).vase.data, undefined, 'rendered with other defines');
  assert.equal(build({ 'made-up-chip': chip }, { shelf: { size: 5 } }).chip.data, undefined, 'a place it cannot stand in');
});

test('a project page has a row for the whole and each waiting plate, and folds the plates kept from before', () => {
  const page = read('made-up-egg', 'index.html');
  assert.match(page, /<h2>Plaadid<\/h2><p class="fact">3 plaati, 1 h 38 min, 37 g<\/p>/);
  const rows = rowsOf(page);
  assert.deepEqual(rows.map((row) => [row.pick, row.pressed, ...row.text]), [
    ['', 'true', 'Tervik'],
    ['0', 'false', 'Teine muna', '1 h 16 min, 31 g'],
    // What the entry does not say comes from the slice.
    ['1', 'false', 'Kolmas muna', '2 min, 5 g'],
    ['2', 'false', 'Neljas muna', '20 min, 2 g'],
    ['3', 'false', 'egg_first', '2 min, 2 g'],
  ]);
  const folded = page.slice(page.indexOf('<details><summary>Varasemad plaadid (1)</summary>'));
  assert.equal(rowsOf(folded.slice(0, folded.indexOf('</details>'))).length, 1);
  assert.deepEqual(config(page).slices.map(({ replay }) => replay), ['egg_second', 'egg_third', 'egg_fourth', 'egg_first'].map((name) => `../data/plates/made-up-egg/${name}.bin.gz`));
  assert.match(rows[1].html, /<img src="\.\.\/data\/plates\/made-up-egg\/egg_second\.png"/);
  assert.match(rows[4].html, /<img class="is-grey" src/, 'a plate sliced without its colours is grey');
  assert.doesNotMatch(page, /gcode\.3mf|elsewhere/, 'no file paths');
  assert.deepEqual(rowsOf(read('en', 'made-up-egg', 'index.html'))[0].text, ['Assembled']);
});

test("the public part's plates stay under its Print tab, and a project without slices has no rows", () => {
  const egg = read('made-up-egg', 'index.html');
  assert.equal(config(egg).plates.length, 3);
  assert.ok(egg.includes('data-view="print"'));
  const chip = read('made-up-chip', 'index.html');
  assert.equal(rowsOf(chip).length, 0);
  assert.equal(config(chip).slices, undefined);
  assert.doesNotMatch(chip, /stage--beside|<h2>Plaadid/);
});

test("a draft's plates are not shown a second time under a Print tab while its own slices wait", () => {
  const folder = mkdtempSync(join(tmpdir(), 'workshop-draft-plates-'));
  try {
    cpSync(data, folder, { recursive: true });
    const file = join(folder, 'projects', 'made-up-hook', 'project.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), public_part: 'blind-scale' }));
    execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), join(folder, 'out'), '--projects', folder], { stdio: 'pipe' });
    const page = readFileSync(join(folder, 'out', 'made-up-hook', 'index.html'), 'utf8');
    assert.deepEqual(config(page).plates, []);
    assert.equal(config(page).slices.length, 1);
    assert.match(config(page).colour, /^#[0-9a-f]{6}$/, 'the model still has a colour');
    assert.ok(!page.includes('data-view="print"'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a project without a model opens on its picture, with no view but its plates', () => {
  const toy = read('made-up-toy', 'index.html');
  assert.equal(config(toy).stl, undefined);
  assert.deepEqual(config(toy).plates, []);
  assert.doesNotMatch(toy, /data-view=/);
  assert.match(toy, /<div class="stage__cover"><img src="\.\.\/cards\/made-up-toy\.jpg"/);
  assert.deepEqual(rowsOf(toy).map((row) => row.text[0]), ['Tervik', 'toy_kept']);
  assert.match(toy, /<h2>Plaadid<\/h2><\/div>/, 'nothing waits, so there is no sum');
  assert.match(read('made-up-hook', 'index.html'), /<div class="stage__cover"><img src="\.\.\/data\/plates\/made-up-hook\/hook\.png"/, 'without a card, its first plate');
  assert.doesNotMatch(read('made-up-egg', 'index.html'), /stage__cover/);
});

test('a waiting slice without its plate data, or a plate without its picture, fails the build, naming the project', () => {
  for (const file of ['hook.bin.gz', 'hook.png']) {
    const folder = mkdtempSync(join(tmpdir(), 'workshop-no-plate-'));
    try {
      cpSync(data, folder, { recursive: true });
      rmSync(join(folder, 'projects', 'made-up-hook', 'plates', file));
      assert.throws(() => execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), join(folder, 'out'), '--projects', folder], { stdio: 'pipe' }),
        (error) => String(error.stderr).includes('FAIL made-up-hook: plates/hook'), file);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
});

test('a project with a public part shows its model, the part, its prints by day and its dated decisions', () => {
  const page = read('made-up-egg', 'index.html');
  assert.match(config(page).stl.join(), /data\/soma-egg\/soma-egg\.stl\.gz$/);
  assert.ok(page.includes('data-view="print"') && page.includes('data-view="parts"'));
  assert.match(page, /<p class="project__public">Avalikul Riiulil: <a href="https:\/\/khe\.ee\/workshop\/soma-egg\/">Soma muna<\/a><\/p>/);
  assert.match(read('en', 'made-up-egg', 'index.html'), /href="https:\/\/khe\.ee\/workshop\/en\/soma-egg\/"/);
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
  assert.match(stage.stl.join(), /data\/fixture-draft\/fixture-draft\.stl\.gz$/);
  assert.ok(existsSync(join(out, 'data', 'fixture-draft', 'fixture-draft.stl.gz')));
  // The colour of the first part of its assembly.
  assert.equal(stage.colour, '#c42d26');
  assert.ok(!page.includes('data-view="print"'));
  assert.match(page, /<span>vase_plate_1<span class="print__status">, G-kood alles<\/span><\/span>/);
  assert.match(page, /<p class="project__public">Avalikul Riiulil: Näidiskarp <span class="room__draft">kavand<\/span><\/p>/, 'no link to a part the public room does not have');
});

test('a project without a part shows the biggest STL in its model folder, and its source', () => {
  assert.match(config(read('made-up-box', 'index.html')).stl.join(), /data\/own-made-up-box\/model\.stl\.gz$/);
  const toy = read('made-up-toy', 'index.html');
  assert.match(toy, /<a href="https:\/\/example\.com\/model">/);
  assert.match(toy, /Litsents: Example licence/);
});

test('a project with its own model shows it in its colours, in place of its public part, and its parts move apart', () => {
  const page = read('made-up-chip', 'index.html');
  assert.match(page, /<p class="project__public">Avalikul Riiulil: <a href="https:\/\/khe\.ee\/workshop\/soma-egg\/">Soma muna<\/a><\/p>/);
  const stage = config(page);
  assert.deepEqual(stage.assembly.items.map((item) => item.colour), ['#1a1a1a', '#c9a65a']);
  assert.deepEqual(stage.assembly.items[1].path, [[0, 0, 0, 0], [1, 0, 0, 12]]);
  assert.deepEqual(stage.stageItems, [0, 1]);
  assert.equal(stage.colour, '#1a1a1a');
  assert.match(page, /data-view="parts"[^>]*>Osad</);
  const file = (url) => join(out, 'made-up-chip', url.split('?')[0]);
  // Its items together are the whole, so nothing is fetched twice.
  assert.deepEqual(stage.stl, stage.assembly.items.map((item) => item.stl));
  for (const url of stage.stl) assert.ok(gunzipSync(readFileSync(file(url))).readUInt32LE(80) > 0, url);
});

test('without costs.json the room shows no euro figure, no expected cost and no overview', () => {
  for (const page of [read('made-up-egg', 'index.html'), read('en', 'made-up-egg', 'index.html'), read('index.html'), read('en', 'index.html')]) {
    assert.doesNotMatch(page, /€|eeldatav|expected|Kuidas arvutatud|How it is worked out|id="kulu"/);
  }
});

// Made-up prices, so this public repo holds none of the household's. A job's filament and electricity are
// each rounded to whole cents once: g = mm x PI x 0.875^2 x 1.24 / 1000, filament = g / 1000 x price,
// electricity = h x 0.3 kW x 0.40.
const prices = { filament_eur_per_kg: 12, printer_watts: 300, eur_per_kwh: 0.4 };
const extraJobs = [
  // No project, at the default price: 1193 g and 10 h, 14,32 + 1,20.
  { filament_mm: 400000, file: 'loose.gcode', id: '000006', project: null, seconds: 36000, start: 1767700000, status: 'completed' },
  // The vase in four earlier months with none in November; the last starts 00:30 on 1 February in Tallinn,
  // still January in UTC.
  { filament_mm: 1000, file: 'vase_oct.gcode', id: '000007', project: 'made-up-vase', seconds: 1200, start: 1760529600, status: 'completed' },
  { filament_mm: 3000, file: 'vase_sep.gcode', id: '000008', project: 'made-up-vase', seconds: 600, start: 1757937600, status: 'completed' },
  { filament_mm: 6000, file: 'vase_dec.gcode', id: '000009', project: 'made-up-vase', seconds: 3600, start: 1765800000, status: 'completed' },
  { filament_mm: 2000, file: 'vase_feb.gcode', id: '000010', project: 'made-up-vase', seconds: 600, start: 1769898600, status: 'completed' },
  // A cancelled job the printer counts below zero and one that never ran: 0 cents, no euro on their rows.
  { filament_mm: -6, file: 'egg_jam.gcode', id: '000011', project: 'made-up-egg', seconds: 30, start: 1767445200, status: 'cancelled' },
  { filament_mm: 0, file: 'egg_none.gcode', id: '000012', project: 'made-up-egg', seconds: 0, start: 1767446000, status: 'in_progress' },
  // The dropped toy, so a tile shows its euros: 4 + 2 cents.
  { filament_mm: 1000, file: 'toy.gcode', id: '000013', project: 'made-up-toy', seconds: 600, start: 1767600000, status: 'completed' },
];

function costRoom(costs, change = () => {}) {
  const folder = mkdtempSync(join(tmpdir(), 'workshop-costs-'));
  cpSync(data, folder, { recursive: true });
  writeFileSync(join(folder, 'costs.json'), JSON.stringify(costs));
  const project = (id, extra) => {
    const file = join(folder, 'projects', id, 'project.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...extra }));
  };
  project('made-up-egg', { filament_eur_per_kg: 20, filament_name: { et: 'siid', en: 'silk' } });
  project('made-up-vase', { filament_eur_per_kg: 15 });
  const record = join(folder, 'record', 'prints.jsonl');
  writeFileSync(record, readFileSync(record, 'utf8') + extraJobs.map((job) => `${JSON.stringify(job)}\n`).join(''));
  change(folder);
  const built = join(folder, 'out');
  try {
    execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), built, '--projects', folder], { stdio: 'pipe', env: { ...process.env, TZ: 'UTC' } });
  } catch (error) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
  return { data: folder, page: (...path) => readFileSync(join(built, ...path), 'utf8') };
}

test('with costs.json every row shows its euros, waiting plates what they are expected to cost, and the index ends with the overview', () => {
  const { data: folder, page } = costRoom({ ...prices, estimated: ['printer_watts'] });
  try {
    const index = page('index.html');
    const en = page('en', 'index.html');
    // Expected at 20 EUR/kg: the egg's plates are 30.7 g and 1 h 16 min, 61 + 15 cents, 5 g and 2 min, 10, and 1.5 g
    // and 20 min, 3 + 4. The cup, hook, lid and peg at 12 EUR/kg are 6 + 18 + 18 + 2 cents.
    assert.match(index, /<p class="fact">7 plaati ootel, 3 h 23 min, 1,37 €<\/p>/);
    assert.match(en, /<p class="fact">7 plates waiting, 3 h 23 min, €1\.37<\/p>/);
    assert.deepEqual(cabinets(index)[0].egg.rows, [['Teine muna', '1 h 16 min, 0,76 €'], ['Kolmas muna', '2 min, 0,10 €'], ['Neljas muna', '20 min, 0,07 €']]);
    assert.match(cabinets(index)[0].egg.about, /eeldatavalt 0,93 €$/);
    assert.match(tileOf(index, 'made-up-egg'), /<span class="fact money">0,93 €<\/span> <span class="fact">eeldatav<\/span>/);
    assert.match(en, /<span class="fact money">€0\.93<\/span> <span class="fact">expected<\/span>/);
    const expected = [...index.matchAll(/<span class="fact money">(\d+),(\d\d) €<\/span> <span class="fact">eeldatav/g)].map((match) => Number(match[1] + match[2]));
    assert.equal(expected.reduce((sum, value) => sum + value, 0), 137, 'the head is the sum of the tiles');
    assert.match(en, /class="row__link" href="[^"]*made-up-vase\/">.*?, <span class="money">€0\.77<\/span><\/span><\/a>/s);
    assert.match(en, /href="[^"]*made-up-toy\/">.*?<span class="fact money">€0\.06<\/span>/s);
    // Spent: the vase's row (4 + 8 + 15 + 39 + 11 cents at 15 EUR/kg) and the dropped toy's tile.
    assert.match(index, /class="row__link" href="made-up-vase\/">.*?, <span class="money">0,77 €<\/span><\/span><\/a>/s);
    assert.match(index, /href="made-up-toy\/">.*?<span class="fact money">0,06 €<\/span>/s);
    // The overview: every job not ignored, its parts adding up to the total, the months newest first, three shown.
    const overview = index.slice(index.indexOf('<section class="overview" id="kulu">'));
    assert.match(overview, /<h2>Kulu<\/h2>\n<p class="overview__total">umbes 17,32 €<\/p>\n<p class="fact">12 printimist alates 15\.9\.2025, 14 h 1 min, 1,3 kg<\/p>/);
    assert.match(overview, /<span class="spend__name">Filament<\/span><span class="fact money">15,64 €<\/span><span class="spend__basis">12 €\/kg, siid 20 €\/kg, 15 €\/kg<\/span>/);
    assert.match(overview, /<span class="spend__name">Elekter<\/span><span class="fact money">1,68 €<\/span><span class="spend__basis">300 W × 0,4 €\/kWh\. Võimsus on hinnanguline\.<\/span>/);
    const months = [...overview.matchAll(/<span class="month__name">(.*?)<\/span>.*?<span class="fact money">(.*?)<\/span>/g)].map((match) => `${match[1]} ${match[2]}`);
    assert.deepEqual(months, ['Veebruar 0,11 €', 'Jaanuar 16,59 €', 'Detsember 2025 0,39 €', 'November 2025 0,00 €', 'Oktoober 2025 0,08 €', 'September 2025 0,15 €']);
    assert.match(overview, /<summary>Varasemad kuud \(3\)<\/summary>/);
    assert.match(en, /<p class="overview__total">about €17\.32<\/p>\n<p class="fact">12 prints since 15 September 2025, 14 h 1 min, 1\.3 kg<\/p>/);
    assert.match(en, /€12\/kg, silk €20\/kg, €15\/kg/);
    assert.match(en, /300 W × €0\.4\/kWh\. The wattage is an estimate\./);
    // A project page: the head's sum, its own price and the way to the overview, each print's euros.
    const egg = page('made-up-egg', 'index.html');
    assert.match(egg, /<p class="fact">5, kokku 2 h 1 min, 36 g, umbes 0,97 €<\/p><\/div>\n<p class="block__note">Siid 20 €\/kg\. <a href="\.\.\/#kulu">Kuidas arvutatud<\/a><\/p>/);
    assert.match(page('en', 'made-up-egg', 'index.html'), /<p class="block__note">Silk €20\/kg\. <a href="[^"]*#kulu">How it is worked out<\/a><\/p>/);
    assert.match(page('made-up-vase', 'index.html'), /<p class="block__note">Filament 15 €\/kg\. <a/);
    assert.match(egg, /egg_first<\/span>.*?<br>30 g<br><span class="money">0,78 €<\/span><\/span><\/li>/s);
    assert.match(page('en', 'made-up-egg', 'index.html'), /egg_first<\/span>.*?<br>30 g<br><span class="money">€0\.78<\/span><\/span><\/li>/s);
    for (const name of ['egg_jam', 'egg_none']) {
      const row = egg.slice(egg.indexOf(`>${name}<`), egg.indexOf('</li>', egg.indexOf(`>${name}<`)));
      assert.doesNotMatch(row, /€/, name);
    }
    assert.match(egg, /<h2>Plaadid<\/h2><p class="fact">3 plaati, 1 h 38 min, 37 g, eeldatavalt 0,93 €<\/p>/);
    assert.match(page('en', 'made-up-hook', 'index.html'), /<p class="fact">1 plate, 1 h 0 min, 5 g, expected €0\.18<\/p>/);
    assert.deepEqual(rowsOf(egg).map((row) => row.text[2]), [undefined, '0,76 €', '0,10 €', '0,07 €', undefined], 'a plate kept from before has no price');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('without estimated the wattage is no estimate, and a plate without a weight leaves its sums without a price', () => {
  const { data: folder, page } = costRoom(prices, (room) => {
    writePlates(room, [['made-up-egg', 'egg_fourth', 'weightless']]);
  });
  try {
    const index = page('index.html');
    assert.match(index, /<p class="fact">7 plaati ootel, 3 h 23 min<\/p>/);
    assert.doesNotMatch(tileOf(index, 'made-up-egg'), /€/);
    const [weighed, , weightless] = cabinets(index)[0].egg.rows.map(([, facts]) => facts);
    assert.match(weighed, /^1 h 16 min, \d,\d\d €$/);
    assert.equal(weightless, '20 min');
    assert.doesNotMatch(cabinets(index)[0].egg.about, /€/);
    assert.match(tileOf(index, 'made-up-hook'), /0,18 €/);
    assert.match(page('made-up-egg', 'index.html'), /<p class="fact">3 plaati, 1 h 38 min, 36 g<\/p>/);
    assert.match(index, /300 W × 0,4 €\/kWh\.<\/span>/);
    assert.doesNotMatch(index, /Võimsus on hinnang/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a project with only a public part on several plates keeps its Print tab and has no rows', () => {
  const { data: folder, page } = costRoom(prices, (room) => {
    const egg = join(room, 'projects', 'made-up-egg');
    const { waiting, ...project } = JSON.parse(readFileSync(join(egg, 'project.json'), 'utf8'));
    writeFileSync(join(egg, 'project.json'), JSON.stringify({ ...project, state: 'in_use' }));
    rmSync(join(egg, 'plates'), { recursive: true });
  });
  try {
    const egg = page('made-up-egg', 'index.html');
    assert.equal(config(egg).plates.length, 3);
    assert.ok(egg.includes('data-view="print"'));
    assert.equal(rowsOf(egg).length, 0);
    assert.equal(config(egg).slices, undefined);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a malformed project price, filament_name or estimated fails the build, naming the project or the file', () => {
  const egg = (data, extra) => {
    const file = join(data, 'projects', 'made-up-egg', 'project.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...extra }));
  };
  const cases = [
    [(data) => egg(data, { filament_eur_per_kg: '13' }), 'FAIL made-up-egg: filament_eur_per_kg'],
    [(data) => egg(data, { filament_eur_per_kg: 20, filament_name: 'siid' }), 'FAIL made-up-egg: filament_name'],
    [(data) => egg(data, { filament_name: { et: 'siid', en: 'silk' } }), 'FAIL made-up-egg: filament_name'],
    [(data) => writeFileSync(join(data, 'costs.json'), JSON.stringify({ ...prices, estimated: ['eur_per_kwh'] })), 'FAIL costs.json: estimated'],
  ];
  for (const [spoil, message] of cases) {
    const room = mkdtempSync(join(tmpdir(), 'workshop-bad-cost-key-'));
    try {
      cpSync(data, room, { recursive: true });
      writeFileSync(join(room, 'costs.json'), JSON.stringify(prices));
      spoil(room);
      assert.throws(() => execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), join(room, 'out'), '--projects', room], { stdio: 'pipe' }),
        (error) => String(error.stderr).includes(message), message);
    } finally {
      rmSync(room, { recursive: true, force: true });
    }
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
    assert.ok(!/site-(?:header|footer)__(?:menu-)?code/.test(page), `${name} is private and links no code`);
    assert.match(page, name.startsWith('en') ? /site-header__title-text">Shelf</ : /site-header__title-text">Riiul</, name);
    assert.ok(!/<!-- khe:/.test(page) && !page.includes('room__lang'), `${name} has its markers filled and no language link of its own`);
    // The room's CSP is script-src 'self': an inline script runs only as data.
    for (const [tag] of page.matchAll(/<script\b[^>]*>/g)) assert.ok(/\bsrc="|type="application\/json"/.test(tag), `${name}: inline ${tag}`);
    for (const [, url] of page.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      if (/^(?:https:|#)/.test(url)) continue;
      const path = join(out, dirname(name), url.split('?')[0]);
      assert.ok(existsSync(url.endsWith('/') ? join(path, 'index.html') : path), `${name} links ${url}`);
    }
  }
  // The header's logos and the menu's boxes, from the package's own CSS.
  const urls = [...read('assets/shell/shell.css').matchAll(/url\('([^']+)'\)/g)].map(([, url]) => url);
  assert.ok(urls.length > 10);
  for (const url of urls) assert.ok(existsSync(join(out, 'assets', 'shell', url)), url);
});

test('from a ready kit the room is the same, built where there is neither Node nor OpenSCAD', () => {
  const folder = mkdtempSync(join(tmpdir(), 'workshop-kit-'));
  try {
    const [kit, room, bin] = ['kit', 'room', 'bin'].map((name) => join(folder, name));
    const build = (...args) => execFileSync('python3', [join(copy, 'scripts', 'site_build.py'), ...args], { stdio: 'pipe' });
    // Only the made-up draft is needed, and the real ones take seconds to render.
    for (const id of readdirSync(join(copy, 'parts'))) {
      const file = join(copy, 'parts', id, 'part.json');
      if (id !== 'fixture-draft' && existsSync(file) && !JSON.parse(readFileSync(file, 'utf8')).published) rmSync(join(copy, 'parts', id), { recursive: true });
    }
    build(kit, '--make-kit');
    mkdirSync(bin);
    const python = execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim();
    execFileSync(python, [join(copy, 'scripts', 'site_build.py'), room, '--projects', data, '--kit', kit], { stdio: 'pipe', env: { PATH: bin, TZ: 'UTC' } });
    sameFiles(room, out);
    rmSync(join(kit, 'parts', 'fixture-draft'), { recursive: true });
    assert.throws(() => build(join(folder, 'short'), '--projects', data, '--kit', kit), /fixture-draft: the kit has no/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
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
    sameFiles(published, without);
    assert.doesNotMatch(readFileSync(join(published, 'index.html'), 'utf8'), /noindex|Loobutud|class="group"/);
  } finally {
    [published, without, bare].forEach((folder) => rmSync(folder, { recursive: true, force: true }));
  }
});
