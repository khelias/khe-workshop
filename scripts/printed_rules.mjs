// What the games' printed rules share (parts/<game>/rules.mjs): the repo served to Chrome, the KHE cube and an A4 PDF whose pages fit.
// Needs PLAYWRIGHT_PATH, node_modules/@khelias/ui (its typeface) and Chrome.
import { createReadStream, existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };

export const CUBE = `<svg class="cube" viewBox="9 9 142 142"><path d="M78 145.5L22.6 113.5V50L78 82z M82 82L137.4 50V113.5L82 145.5z M80 78.2L25 46.4L80 14.6L135 46.4z" fill="#15151c" stroke="#15151c" stroke-width="2" stroke-linejoin="round"/><g fill="none" stroke="#fff" stroke-width=".18" stroke-linecap="round" stroke-linejoin="round"><path d="M.3 .24V.76M.7 .24L.33 .5L.7 .76" transform="matrix(57.16 -33 57.16 33 22.84 47)"/><path d="M.3 .24V.76M.7 .24V.76M.3 .5H.7" transform="matrix(57.16 33 0 66 22.84 47)"/><path d="M.32 .24V.76M.32 .24H.7M.32 .5H.62M.32 .76H.7" transform="matrix(57.16 -33 0 66 80 80)"/></g></svg>`;

// Prints `html` into `<file>.part` only when the typeface loaded, no page overflows and the page has thrown nothing (`errors`,
// from staging the pictures on too, since those go into the sheet); otherwise throws. printThenWrite puts the file in place.
export async function printSheet(page, file, lang, html, errors = []) {
  await page.setContent(html, { waitUntil: 'networkidle' });
  const wrong = [];
  if (!await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((one) => one.status === 'loaded'); })) wrong.push('the typeface did not load');
  const over = await page.evaluate(() => [...document.querySelectorAll('section')].filter((one) => one.scrollHeight > one.clientHeight + 1).length);
  if (over) wrong.push(`${lang}: ${over} pages overflow`);
  wrong.push(...errors);
  if (wrong.length) throw new Error(`${file} not written: ${wrong.join('; ')}`);
  try {
    await page.pdf({ path: `${file}.part`, preferCSSPageSize: true, printBackground: true });
  } catch (error) { rmSync(`${file}.part`, { force: true }); throw error; }
}

// Prints each of `sheets` with `print`, which gives the file it printed, and only once all have passed puts those files and
// `pictures` ([file, data] pairs, the pictures the page shows beside them) in place, each through a `.part` file: a sheet
// that fails its checks or a crash leaves every published file as it was.
export async function printThenWrite(print, sheets, pictures) {
  const printed = [];
  try {
    for (const sheet of sheets) printed.push(await print(sheet));
    for (const [file, data] of pictures) { printed.push(file); writeFileSync(`${file}.part`, data); }
  } catch (error) {
    for (const file of printed) rmSync(`${file}.part`, { force: true });
    throw error;
  }
  for (const file of printed) renameSync(`${file}.part`, file);
}

// The repo's page at `path`, once it has a `show` to stage its pictures with, and `pdf`, which prints a sheet of `styles` and `body`.
export async function openRules(path, viewport) {
  const { chromium } = createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_PATH));
  const server = createServer((request, response) => {
    const file = join(root, normalize(new URL(request.url, 'http://x').pathname));
    if (!existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const site = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1.6 });
  const errors = [];
  page.on('pageerror', (error) => { errors.push(String(error)); });
  await page.goto(`${site}/${path}`);
  await page.waitForFunction(() => window.show);
  return {
    page,
    // Every page is a <section> as tall as it may be. It prints `<file>.part` and gives `file` back: only printThenWrite publishes it.
    async pdf(file, { lang, title, styles, body }) {
      await printSheet(page, file, lang, `<!DOCTYPE html><html lang="${lang}"><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="${site}/node_modules/@khelias/ui/dist/font.css"><style>
@page { size: A4; margin: 0 } * { box-sizing: border-box; margin: 0; padding: 0 } ${styles}</style><body>${body}</body></html>`, errors);
      return file;
    },
    async close() { await browser.close(); server.close(); },
  };
}
