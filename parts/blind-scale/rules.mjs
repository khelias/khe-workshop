#!/usr/bin/env node
// The rules' pictures and the two PDFs, from the words in rules.json and the page's own board. By hand, after a change to either:
//   PLAYWRIGHT_PATH=<khe-trips>/node_modules/playwright node parts/blind-scale/rules.mjs
// with what scripts/printed_rules.mjs needs. It writes the steps' pictures into web/game/ and
// blind-scale-rules-<lang>.pdf into published/: page 1 is the rules twice, to cut across, a half for each player, and page 2
// how to put the scale together, whose pictures only the PDF has.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUBE, openRules, root } from '../../scripts/printed_rules.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const rules = JSON.parse(readFileSync(join(here, 'rules.json'), 'utf8'));
const { page, pdf, close } = await openRules('parts/blind-scale/rules.html', { width: 600, height: 360 });
const pictures = {};
for (const step of [...rules.steps, ...rules.build.steps]) {
  await page.evaluate((one) => window.show(one), step.picture);
  const taken = await page.screenshot({ type: 'jpeg', quality: 86 });
  pictures[step.picture] = `data:image/jpeg;base64,${taken.toString('base64')}`;
  if (rules.steps.includes(step)) writeFileSync(join(root, 'web', 'game', `blind-scale-${step.picture}.jpg`), taken);
}

const styles = `body { font: 500 8.9pt/1.27 'Familjen Grotesk'; color: #15151c; -webkit-print-color-adjust: exact }
.half { height: 148.4mm; padding: 8mm 12mm 5mm; overflow: hidden } .half + .half { border-top: .2mm dashed #8a93a5 }
header { display: flex; align-items: baseline; gap: 6mm; margin-bottom: 4mm } header p { flex: 1; font-size: 10.5pt; font-weight: 600 } h1 { font-size: 21pt; font-weight: 700; line-height: 1 } .cube { width: 9mm; height: 9mm; align-self: center }
ol { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2.8mm 5mm } img { display: block; width: 100%; aspect-ratio: 5/3; border-radius: 2.5mm } li p { display: flex; gap: 2mm; margin-top: 1.6mm } b { font-size: 13.5pt; line-height: .95; font-weight: 700; color: #2a3fd0 }
footer { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin-top: 3mm; font-size: 8.2pt; line-height: 1.25; color: #3c4252 }
.build { break-before: page; height: 296mm; padding: 16mm 15mm } .build header { display: block } .build header p { margin-top: 3mm } .build ol { grid-template-columns: 1fr 1fr; gap: 9mm 8mm; margin-top: 8mm } .build li p { font-size: 11pt; margin-top: 3mm } .build footer { grid-template-columns: 1fr 1fr; gap: 8mm; font-size: 11pt; margin-top: 10mm }
`;
for (const lang of ['et', 'en']) {
  const steps = (all) => all.map((step, i) => `<li><img src="${pictures[step.picture]}"><p><b>${i + 1}</b><span>${step[lang]}</span></p></li>`).join('');
  const notes = (all) => all[lang].map((note) => `<p>${note}</p>`).join('');
  const half = `<section class="half"><header><h1>${rules.title[lang]}</h1><p>${rules.goal[lang]}</p>${CUBE}</header><ol>${steps(rules.steps)}</ol><footer>${notes(rules.notes)}</footer></section>`;
  await pdf(join(here, 'published', `blind-scale-rules-${lang}.pdf`), { lang, title: rules.title[lang], styles, body: `${half}${half}<section class="build"><header><h1>${rules.build.title[lang]}</h1><p>${rules.build.lead[lang]}</p></header><ol>${steps(rules.build.steps)}</ol><footer>${notes(rules.build.notes)}</footer></section>` });
}
await close();
