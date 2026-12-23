#!/usr/bin/env node
// The rules' pictures and the two PDFs, from the words in rules.json and the page's own board. By hand, after a change to either:
//   PLAYWRIGHT_PATH=<khe-trips>/node_modules/playwright node parts/blind-scale/rules.mjs
// with node_modules/@khelias/ui installed (its typeface) and Chrome. It writes the steps' pictures into web/game/ and
// blind-scale-rules-<lang>.pdf into published/: page 1 is the rules twice, to cut across, a half for each player, and page 2
// how to put the scale together, whose pictures only the PDF has.
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..', '..');
const { chromium } = createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_PATH));
const rules = JSON.parse(readFileSync(join(here, 'rules.json'), 'utf8'));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = createServer((request, response) => {
  const file = join(root, normalize(new URL(request.url, 'http://x').pathname));
  if (!existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const site = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 600, height: 360 }, deviceScaleFactor: 1.6 });
const fail = (why) => { console.error(`FAIL: ${why}`); process.exitCode = 1; };
page.on('pageerror', fail);
await page.goto(`${site}/parts/blind-scale/rules.html`);
await page.waitForFunction(() => window.show);
const pictures = {};
for (const step of [...rules.steps, ...rules.build.steps]) {
  await page.evaluate((one) => window.show(one), step.picture);
  const taken = await page.screenshot({ type: 'jpeg', quality: 86 });
  pictures[step.picture] = `data:image/jpeg;base64,${taken.toString('base64')}`;
  if (rules.steps.includes(step)) writeFileSync(join(root, 'web', 'game', `blind-scale-${step.picture}.jpg`), taken);
}

const cube = `<svg class="cube" viewBox="9 9 142 142"><path d="M78 145.5L22.6 113.5V50L78 82z M82 82L137.4 50V113.5L82 145.5z M80 78.2L25 46.4L80 14.6L135 46.4z" fill="#15151c" stroke="#15151c" stroke-width="2" stroke-linejoin="round"/><g fill="none" stroke="#fff" stroke-width=".18" stroke-linecap="round" stroke-linejoin="round"><path d="M.3 .24V.76M.7 .24L.33 .5L.7 .76" transform="matrix(57.16 -33 57.16 33 22.84 47)"/><path d="M.3 .24V.76M.7 .24V.76M.3 .5H.7" transform="matrix(57.16 33 0 66 22.84 47)"/><path d="M.32 .24V.76M.32 .24H.7M.32 .5H.62M.32 .76H.7" transform="matrix(57.16 -33 0 66 80 80)"/></g></svg>`;
for (const lang of ['et', 'en']) {
  const steps = (all) => all.map((step, i) => `<li><img src="${pictures[step.picture]}"><p><b>${i + 1}</b><span>${step[lang]}</span></p></li>`).join('');
  const notes = (all) => all[lang].map((note) => `<p>${note}</p>`).join('');
  const half = `<section class="half"><header><h1>${rules.title[lang]}</h1><p>${rules.goal[lang]}</p>${cube}</header><ol>${steps(rules.steps)}</ol><footer>${notes(rules.notes)}</footer></section>`;
  await page.setContent(`<!DOCTYPE html><html lang="${lang}"><meta charset="utf-8"><title>${rules.title[lang]}</title><link rel="stylesheet" href="${site}/node_modules/@khelias/ui/dist/font.css"><style>
@page { size: A4; margin: 0 } * { box-sizing: border-box; margin: 0; padding: 0 } body { font: 500 8.9pt/1.27 'Familjen Grotesk'; color: #15151c; -webkit-print-color-adjust: exact }
.half { height: 148.4mm; padding: 8mm 12mm 5mm; overflow: hidden } .half + .half { border-top: .2mm dashed #8a93a5 }
header { display: flex; align-items: baseline; gap: 6mm; margin-bottom: 4mm } header p { flex: 1; font-size: 10.5pt; font-weight: 600 } h1 { font-size: 21pt; font-weight: 700; line-height: 1 } .cube { width: 9mm; height: 9mm; align-self: center }
ol { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2.8mm 5mm } img { display: block; width: 100%; aspect-ratio: 5/3; border-radius: 2.5mm } li p { display: flex; gap: 2mm; margin-top: 1.6mm } b { font-size: 13.5pt; line-height: .95; font-weight: 700; color: #2a3fd0 }
footer { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin-top: 3mm; font-size: 8.2pt; line-height: 1.25; color: #3c4252 }
.build { break-before: page; height: 296mm; padding: 16mm 15mm } .build header { display: block } .build header p { margin-top: 3mm } .build ol { grid-template-columns: 1fr 1fr; gap: 9mm 8mm; margin-top: 8mm } .build li p { font-size: 11pt; margin-top: 3mm } .build footer { grid-template-columns: 1fr 1fr; gap: 8mm; font-size: 11pt; margin-top: 10mm }
</style><body>${half}${half}<section class="build"><header><h1>${rules.build.title[lang]}</h1><p>${rules.build.lead[lang]}</p></header><ol>${steps(rules.build.steps)}</ol><footer>${notes(rules.build.notes)}</footer></section></body></html>`, { waitUntil: 'networkidle' });
  if (!await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((one) => one.status === 'loaded'); })) fail('the typeface did not load');
  const over = await page.evaluate(() => [...document.querySelectorAll('section')].filter((one) => one.scrollHeight > one.clientHeight + 1).length);
  if (over) fail(`${lang}: ${over} pages overflow`);
  await page.pdf({ path: join(here, 'published', `blind-scale-rules-${lang}.pdf`), preferCSSPageSize: true, printBackground: true });
}
await browser.close();
server.close();
