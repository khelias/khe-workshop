#!/usr/bin/env node
// Fills the four khe: markers of every page of a private room build (`site_build.py --projects`)
// with the family shell from @khelias/ui: the header with the rooms menu, theme toggle and language
// buttons, and the footer. The room's CSP allows no inline script, so the theme script and the
// header's behaviour load as files from assets/private/, where this copies the package's font, CSS,
// menu pictures and theme module (estate ADR-043 point 6).
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { ui: { type: 'string' } } });
const [out] = positionals;
if (!out || !values.ui) throw new Error('usage: scripts/private_shell.mjs <out> --ui <path to @khelias/ui>');
const dist = join(values.ui, 'dist');
const load = (name) => import(pathToFileURL(join(dist, name)).href);
const { renderSiteHeader } = await load('site-header.js');
const { renderSiteFooter } = await load('site-footer.js');

const COPY = {
  et: { home: 'KHE.ee avaleht', theme: 'Tume teema', language: 'Keel', title: 'Töökoda', links: 'Lehe lingid',
        privacy: 'Privaatsus', footer: 'Töötab koduserveris Eestis' },
  en: { home: 'KHE.ee home', theme: 'Dark theme', language: 'Language', title: 'Workshop', links: 'Page links',
        privacy: 'Privacy', footer: 'Runs on a home server in Estonia' },
};
const KHE_EE = { et: 'https://khe.ee/', en: 'https://khe.ee/en/' };

for (const name of ['font.css', 'fonts', 'menu', 'site-header.css', 'site-footer.css', 'theme.js']) cpSync(join(dist, name), join(out, 'assets', 'private', name), { recursive: true });

function shell(lang, root) {
  const copy = COPY[lang];
  const assets = `${root}assets/private/`;
  return {
    'khe:head': [
      '<meta name="theme-color" content="#f6f6f2" media="(prefers-color-scheme: light)">',
      '<meta name="theme-color" content="#0c0e0f" media="(prefers-color-scheme: dark)">',
      `<script src="${assets}theme-init.js"></script>`,
      `<link rel="stylesheet" href="${assets}font.css">`,
      `<link rel="stylesheet" href="${assets}site-header.css">`,
      `<link rel="stylesheet" href="${assets}site-footer.css">`,
      `<link rel="stylesheet" href="${assets}shell.css">`,
      `<script type="module" src="${assets}shell.js"></script>`,
    ].join('\n'),
    'khe:header': renderSiteHeader({
      brand: { href: `${KHE_EE[lang]}?lang=${lang}`, label: copy.home },
      rooms: { current: 'workshop', locale: lang },
      // The room's own name, but this room's index, not the public workshop.
      context: { title: copy.title, href: lang === 'en' ? `${root}en/` : root || './' },
      themeToggle: { label: copy.theme },
      locales: [{ code: 'et', label: 'ET' }, { code: 'en', label: 'EN' }],
      activeLocale: lang,
      languageLabel: copy.language,
    }).trimEnd(),
    'khe:footer': renderSiteFooter({
      label: copy.links,
      links: [
        { label: 'GitHub', href: 'https://github.com/khelias', icon: 'github' },
        { label: 'LinkedIn', href: 'https://www.linkedin.com/in/kaido-henrik-elias/', icon: 'linkedin' },
        { label: copy.privacy, href: `${KHE_EE[lang]}privacy/?lang=${lang}` },
      ],
      lines: [{ text: copy.footer }],
    }).trimEnd(),
    // The private room counts no visits.
    'khe:consent': '',
  };
}

const pages = readdirSync(out, { recursive: true }).map(String).filter((name) => name.endsWith('index.html'));
for (const name of pages) {
  const file = join(out, name);
  let html = readFileSync(file, 'utf8');
  const lang = html.match(/<html\b[^>]*\slang="(et|en)"/)?.[1];
  if (!lang) throw new Error(`${name} has no <html lang="et|en">`);
  const root = '../'.repeat(relative(out, file).split(sep).length - 1);
  for (const [marker, content] of Object.entries(shell(lang, root))) {
    const comment = `<!-- ${marker} -->`;
    if (html.split(comment).length !== 2) throw new Error(`${name} has no single ${comment}`);
    html = html.replace(comment, () => content);
  }
  writeFileSync(file, html);
}
console.log(`filled the shell of ${pages.length} page(s)`);
