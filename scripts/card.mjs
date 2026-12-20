#!/usr/bin/env node
// Writes parts/<id>/published/card.jpg, the index's picture of a part: its stage at 1120 x 700, in the
// Model view unless --view names another (with --at, the slider's value out of 1000). Run by hand after
// a change to the part's stage export or colours, never in the check or CI. Playwright comes from
// PLAYWRIGHT_PATH, e.g. khe-trips' node_modules/playwright.
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const WIDTH = 1120;
const HEIGHT = 700;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
// The stage fills the window, with nothing drawn over the part.
const FULL = `.stage__view { position: fixed; inset: 0; width: ${WIDTH}px; height: ${HEIGHT}px; min-height: 0; border: 0; border-radius: 0; z-index: 9; }
.stage__home, .stage__hint, .stage__status { display: none !important; }`;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { view: { type: 'string', default: 'model' }, at: { type: 'string' } } });
const [id] = positionals;
if (!id) throw new Error('usage: scripts/card.mjs <part id> [--view parts --at 1000]');
if (!process.env.PLAYWRIGHT_PATH) throw new Error('PLAYWRIGHT_PATH names a Playwright package, e.g. ../khe-trips/node_modules/playwright');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = mkdtempSync(join(tmpdir(), 'workshop-card-'));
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
  execFileSync('python3', [join(root, 'scripts', 'site_build.py'), out, '--preview'], { stdio: 'inherit' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.goto(`http://127.0.0.1:${server.address().port}/${id}/`);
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
  // The model and its shadow settle after the first frames.
  await page.waitForTimeout(3000);
  const target = join(root, 'parts', id, 'published', 'card.jpg');
  await page.locator('.stage__view').screenshot({ path: target, type: 'jpeg', quality: 82 });
  await browser.close();
  const { size } = await stat(target);
  // The check holds it under its budget (CARD_BUDGET in workshop.py).
  console.log(`wrote ${target}, ${size} bytes`);
} finally {
  server.close();
  rmSync(out, { recursive: true, force: true });
}
