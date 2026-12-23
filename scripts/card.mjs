#!/usr/bin/env node
// Writes parts/<id>/published/card.jpg, the part's own picture: its stage at 1120 x 700, in the
// Model view unless --view names another (with --at, the slider's value out of 1000). With --projects
// <khe-workshop-data> it writes that project's card.jpg instead, the private room's tile: its stage at
// 800 x 800, from that one project alone, or from --stl <file>[:#rrggbb] meshes in their colours when the
// project has nothing for the stage to draw (k2_import_3mf.py extract makes them from a 3MF). Run by hand,
// never in the check or CI. With --plates it writes the pictures of a part's plates instead,
// published/plate-<id>.jpg, each plate alone on the stage at 320 x 320. Playwright comes from
// PLAYWRIGHT_PATH, e.g. khe-trips' node_modules/playwright.
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  view: { type: 'string', default: 'model' }, at: { type: 'string' },
  projects: { type: 'string' }, stl: { type: 'string', multiple: true, default: [] }, drag: { type: 'string' },
  plates: { type: 'boolean', default: false },
} });
const WIDTH = values.plates ? 320 : values.projects ? 800 : 1120;
const HEIGHT = values.plates ? 320 : values.projects ? 800 : 700;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
// The stage fills the window, with nothing drawn over the part, and no head that pushes it out of the window: it draws only while in view.
const FULL = `.stage__view { position: fixed; inset: 0; width: ${WIDTH}px !important; height: ${HEIGHT}px !important; min-height: 0; aspect-ratio: auto !important; border: 0; border-radius: 0; z-index: 9; }
.stage__home, .stage__hint, .stage__status, .site-header, .room__head, .game, .band__next { display: none !important; }`;

const [id] = positionals;
if (values.stl.length && !values.projects) throw new Error('--stl draws a project card, so it needs --projects');
if (values.plates && values.projects) throw new Error('--plates draws a public part, so it goes without --projects');
if (!id) throw new Error('usage: scripts/card.mjs <part id> [--view parts --at 1000] | <part id> --plates | --projects <data> <project id> [--stl <file>[:#rrggbb] ...] [--drag dx,dy]');
if (!process.env.PLAYWRIGHT_PATH) throw new Error('PLAYWRIGHT_PATH names a Playwright package, e.g. ../khe-trips/node_modules/playwright');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = mkdtempSync(join(tmpdir(), 'workshop-card-'));
const data = values.projects ? mkdtempSync(join(tmpdir(), 'workshop-card-data-')) : null;
let target = join(root, 'parts', id, 'published', 'card.jpg');
if (data) {
  // The room built from this one project, so the build renders nothing else.
  const source = join(values.projects, 'projects', id);
  if (!existsSync(join(source, 'project.json'))) throw new Error(`no project ${id} in ${values.projects}`);
  const folder = join(data, 'projects', id);
  mkdirSync(join(data, 'record'), { recursive: true });
  // Only what the room reads; a project drawn from --stl leaves its own model out.
  mkdirSync(folder, { recursive: true });
  // Its plates stay out: the card is of the model, and a waiting slice without its plate data fails the build.
  const project = JSON.parse(readFileSync(join(source, 'project.json'), 'utf8'));
  delete project.waiting;
  if (!values.stl.length && existsSync(join(source, 'model'))) cpSync(join(source, 'model'), join(folder, 'model'), { recursive: true });
  const record = join(values.projects, 'record', 'prints.jsonl');
  if (existsSync(record)) copyFileSync(record, join(data, 'record', 'prints.jsonl'));
  if (values.stl.length) {
    mkdirSync(join(folder, 'model'), { recursive: true });
    const items = values.stl.map((spec, index) => {
      // Without a colour, the room's grey (STL_COLOUR in workshop.py).
      const [file, colour = '#9aa3a8'] = spec.split(/:(?=#)/);
      copyFileSync(file, join(folder, 'model', `card-${index}.stl`));
      return { file: `model/card-${index}.stl`, colour };
    });
    project.model = { label: { et: 'Osad', en: 'Parts' }, start: 0, items };
  }
  writeFileSync(join(folder, 'project.json'), JSON.stringify(project));
  target = join(source, 'card.jpg');
}
const server = createServer(async (request, response) => {
  try {
    const path = normalize(join(out, decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    if (!path.startsWith(out + sep)) throw new Error('outside the build');
    const file = (await stat(path)).isDirectory() ? join(path, 'index.html') : path;
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    response.end(extname(file) === '.css' ? `${body}\n${FULL}` : body);
  } catch {
    response.writeHead(404).end();
  }
});
try {
  execFileSync('python3', [join(root, 'scripts', 'site_build.py'), out, ...(data ? ['--projects', data] : ['--preview'])], { stdio: 'inherit' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader'] });
  await photographStage(browser);
  await browser.close();
} finally {
  server.close();
  for (const folder of [out, data]) if (folder) rmSync(folder, { recursive: true, force: true });
}

async function photographStage(browser) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.goto(`http://127.0.0.1:${server.address().port}/${id}/`);
  if (!(await page.$('[data-stage]'))) throw new Error(`${id} has no stage: give it --stl meshes or a model`);
  await page.waitForSelector('[data-stage][data-ready]', { timeout: 60000 });
  if (values.view !== 'model') {
    // The stage covers its own tabs here.
    await page.$eval(`.stage__tab[data-view="${values.view}"]`, (tab) => tab.click());
    await page.waitForTimeout(2500);
  }
  if (values.at !== undefined) {
    await page.evaluate((value) => {
      const slider = document.querySelector('[data-stage-slider]');
      slider.value = value;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    }, values.at);
  }
  if (values.drag) {
    // A drag across the stage turns the camera, e.g. --drag 0,250 to look down on a flat map.
    const [dx, dy] = values.drag.split(',').map(Number);
    await page.mouse.move(WIDTH / 2, HEIGHT / 2);
    await page.mouse.down();
    await page.mouse.move(WIDTH / 2 + dx, HEIGHT / 2 + dy, { steps: 20 });
    await page.mouse.up();
  }
  const shoot = async (path) => {
    // The model and its shadow settle after the first frames.
    await page.waitForTimeout(3000);
    await page.locator('.stage__view').screenshot({ path, type: 'jpeg', quality: 82 });
    // The check holds it under its budget (CARD_BUDGET and PLATE_BUDGET in workshop.py).
    console.log(`wrote ${path}, ${(await stat(path)).size} bytes`);
  };
  if (values.plates) {
    const { plates } = JSON.parse(readFileSync(join(root, 'parts', id, 'part.json'), 'utf8'));
    if (!(plates?.length > 1)) throw new Error(`${id} is not printed on several plates`);
    for (const [index, plate] of plates.entries()) {
      await page.$eval(`[data-pick="${index}"]`, (row) => row.click());
      await page.waitForFunction(() => document.querySelector('[data-stage-status]').hidden, null, { timeout: 60000 });
      await shoot(join(root, 'parts', id, 'published', `plate-${plate.id}.jpg`));
    }
  } else {
    await shoot(target);
  }
}
