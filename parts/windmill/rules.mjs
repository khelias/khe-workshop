#!/usr/bin/env node
// The rules' pictures and the two PDFs, from the words in rules.json and the page's own shapes. By hand, after a change to either:
//   PLAYWRIGHT_PATH=<khe-retk>/node_modules/playwright node parts/windmill/rules.mjs
// with what scripts/printed_rules.mjs needs. Only once both sheets have passed their checks it writes windmill-rules-<lang>.pdf,
// one page each, into published/ and the steps' pictures into web/game/.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUBE, openRules, printThenWrite, root } from '../../scripts/printed_rules.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const rules = JSON.parse(readFileSync(join(here, 'rules.json'), 'utf8'));
const { page, pdf, close } = await openRules('parts/windmill/rules.html', { width: 1100, height: 400 });
const pictures = {};
const staged = [];
for (const name of ['board', ...rules.steps.map((step) => step.picture)]) {
  await page.evaluate((one) => window.show(one), name);
  const taken = await page.locator('canvas').screenshot({ type: 'jpeg', quality: name === 'board' ? 84 : 76 });
  pictures[name] = `data:image/jpeg;base64,${taken.toString('base64')}`;
  if (name !== 'board') staged.push([join(root, 'web', 'game', `windmill-${name}.jpg`), taken]);
}

const styles = `body { font: 500 10.5pt/1.38 'Familjen Grotesk'; color: #15151c; -webkit-print-color-adjust: exact }
section { width: 210mm; height: 296.5mm; padding: 10mm 16mm 7mm; overflow: hidden } header { display: flex; align-items: center; gap: 2.5mm; margin-bottom: 4mm } header div { flex: 1 }
h1 { font-size: 27pt; font-weight: 700; line-height: 1 } header p { margin-top: 1.5mm; font-size: 11.5pt; font-weight: 600 } .cube { width: 11mm; height: 11mm } .name { font-size: 15pt; font-weight: 700 }
img { display: block; width: 100%; border-radius: 2mm } h2 { margin: 4.6mm 0 1.4mm; font-size: 13pt; font-weight: 700; line-height: 1.1 } ol { padding-left: 5.5mm } li { margin-bottom: 1mm; padding-left: 1mm }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin-top: 4mm } .three p { margin-top: 1.6mm; font-size: 9.6pt; line-height: 1.3 }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm } footer { margin-top: 4.5mm; padding-top: 2.6mm; border-top: .25mm solid #8a93a5; font-size: 9.6pt; line-height: 1.32 }`;
try {
  await printThenWrite(async (lang) => {
  const list = ({ title, [lang]: lines }) => `<h2>${title[lang]}</h2><ol>${lines.map((line) => `<li>${line}</li>`).join('')}</ol>`;
  const said = ({ title, [lang]: words }) => `<div><h2>${title[lang]}</h2><p>${words}</p></div>`;
  return pdf(join(here, 'published', `windmill-rules-${lang}.pdf`), { lang, title: rules.title[lang], styles, body: `<section>
<header><div><h1>${rules.title[lang]}</h1><p>${rules.goal[lang]}</p></div>${CUBE}<span class="name">KHE.ee</span></header>
<img src="${pictures.board}">${list(rules.start)}${list(rules.turn)}
<div class="three">${rules.steps.map((step) => `<div><img src="${pictures[step.picture]}"><p>${step[lang]}</p></div>`).join('')}</div>
<div class="two">${said(rules.win)}${said(rules.harder)}</div><footer><b>${rules.warning[lang]}</b> ${rules.box[lang]}</footer></section>` });
}, ['et', 'en'], staged);
} finally { await close(); }
