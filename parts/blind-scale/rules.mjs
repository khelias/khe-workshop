#!/usr/bin/env node
// The rules' pictures and the two PDFs, from the words in rules.json and the page's own board. By hand, after a change to either:
//   PLAYWRIGHT_PATH=<khe-retk>/node_modules/playwright node parts/blind-scale/rules.mjs
// with what scripts/printed_rules.mjs needs. Only once both sheets have passed their checks it writes the steps' pictures into
// web/game/ and blind-scale-rules-<lang>.pdf into published/: one page, the rules and under them how to put the scale together,
// whose pictures only the PDF has.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUBE, openRules, printThenWrite, root } from '../../scripts/printed_rules.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const rules = JSON.parse(readFileSync(join(here, 'rules.json'), 'utf8'));
const { page, pdf, close } = await openRules('parts/blind-scale/rules.html', { width: 600, height: 360 });
const pictures = {};
const staged = [];
for (const step of [...rules.steps, ...rules.build.steps]) {
  await page.evaluate((one) => window.show(one), step.picture);
  const taken = await page.screenshot({ type: 'jpeg', quality: 86 });
  pictures[step.picture] = `data:image/jpeg;base64,${taken.toString('base64')}`;
  if (rules.steps.includes(step)) staged.push([join(root, 'web', 'game', `blind-scale-${step.picture}.jpg`), taken]);
}

const styles = `body { font: 500 10.8pt/1.3 'Familjen Grotesk'; color: #15151c; -webkit-print-color-adjust: exact }
section { width: 210mm; height: 296mm; padding: 12mm 13mm 8mm; overflow: hidden }
header { display: flex; align-items: center; gap: 6mm; margin-bottom: 5mm } header p { flex: 1; font-size: 11.5pt; font-weight: 600 } h1 { font-size: 24pt; font-weight: 700; line-height: 1 } .cube { width: 10mm; height: 10mm } .name { margin-left: -3.5mm; font-size: 15pt; font-weight: 700 }
ol { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm 5mm } img { display: block; width: 100%; aspect-ratio: 5/3; border-radius: 2.5mm } li p { display: flex; gap: 2mm; margin-top: 1.8mm } b { font-size: 14pt; line-height: .95; font-weight: 700; color: #2a3fd0 }
footer { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin-top: 4mm; font-size: 9.8pt; line-height: 1.28; color: #3c4252 }
h2 { margin-top: 6mm; padding-top: 5mm; border-top: .25mm solid #8a93a5; font-size: 16pt; font-weight: 700; line-height: 1 } h2 + p { margin: 1.8mm 0 4mm }
.build { grid-template-columns: 1fr 1fr; gap: 4mm 6mm } .build li { display: grid; grid-template-columns: 42mm 1fr; gap: 3mm; align-items: start } .build li p { margin: 0 } .build + footer { grid-template-columns: 1fr 1fr; gap: 6mm }
`;
try {
  await printThenWrite(async (lang) => {
  const steps = (all) => all.map((step, i) => `<li><img src="${pictures[step.picture]}"><p><b>${i + 1}</b><span>${step[lang]}</span></p></li>`).join('');
  const notes = (all) => `<footer>${all[lang].map((note) => `<p>${note}</p>`).join('')}</footer>`;
  return pdf(join(here, 'published', `blind-scale-rules-${lang}.pdf`), { lang, title: rules.title[lang], styles, body: `<section>
<header><h1>${rules.title[lang]}</h1><p>${rules.goal[lang]}</p>${CUBE}<span class="name">KHE.ee</span></header><ol>${steps(rules.steps)}</ol>${notes(rules.notes)}
<h2>${rules.build.title[lang]}</h2><p>${rules.build.lead[lang]}</p><ol class="build">${steps(rules.build.steps)}</ol>${notes(rules.build.notes)}</section>` });
}, ['et', 'en'], staged);
} finally { await close(); }
