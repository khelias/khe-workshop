#!/usr/bin/env node
// Fills the four khe: markers of every page of a built room with the family shell from
// @khelias/ui: the header with the rooms menu, theme toggle and language buttons, and the footer
// (estate ADR-056). Its font, styles and behaviour go into assets/shell/.
//
// With --base it is the public room: a page opens in the language asked for or stored, carries
// khe.ee's consent banner, and every file it links has its hash in the URL, since the server caches
// them for 30 days. With --kit it fills no page: it writes assets/shell/ and shell.json, the
// markers' contents by language with {root} for the way up to the room's own folder, from which
// projects_site.py fills the private room without Node. That room's CSP allows no inline script, so its theme script is a file.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { renderSiteFooter } from '@khelias/ui/site-footer';
import { renderSiteHeader } from '@khelias/ui/site-header';
import { themeInitScript } from '@khelias/ui/theme';

const { values: { base, kit }, positionals: [out] } = parseArgs({ allowPositionals: true, options: { base: { type: 'string' }, kit: { type: 'boolean' } } });
if (!out || Boolean(base) === Boolean(kit)) throw new Error('usage: scripts/shell.mjs <out> --base /workshop/ | --kit');
const dist = dirname(fileURLToPath(import.meta.resolve('@khelias/ui/site-header')));

const COPY = {
  et: { home: 'KHE.ee avaleht', theme: 'Tume teema', language: 'Keel', title: 'Riiul', links: 'Lehe lingid',
        privacy: 'Privaatsus', code: 'Kood GitHubis', footer: 'Töötab koduserveris Eestis' },
  en: { home: 'KHE.ee home', theme: 'Dark theme', language: 'Language', title: 'Shelf', links: 'Page links',
        privacy: 'Privacy', code: 'Code on GitHub', footer: 'Runs on a home server in Estonia' },
};
const PREFIX = { et: '', en: 'en/' };
// The public room links its own code (estate ADR-035 point 6); the private one, whose code is private, the profile.
const PROFILE = 'https://github.com/khelias';
const CODE = base && `${PROFILE}/khe-workshop`;
// khe.ee's pages in a language; the public room is on the same host.
const kheEe = (lang) => `${base ? '' : 'https://khe.ee'}/${PREFIX[lang]}`;
const themeInit = themeInitScript('khe-theme');
// khe.ee's Cloudflare Web Analytics token, public in each of its pages.
const ANALYTICS_TOKEN = '58734ed4ae1e4b4e8a8f8f7d50ff74f2';
// Opens the page in the language asked for, else the stored one, before it loads anything: the first
// script in <head>, after the alternates it reads. By pathname, so a local preview stays local.
const REDIRECT = `<script>try{const q=new URLSearchParams(location.search);const l=[q.get('lang'),q.get('locale'),localStorage.getItem('app_locale')].find((v)=>v==='et'||v==='en');const a=l&&l!==document.documentElement.lang&&document.querySelector('link[rel="alternate"][hreflang="'+l+'"]');if(a){q.delete('locale');q.set('lang',l);location.replace(new URL(a.getAttribute('href'),location.href).pathname+'?'+q+location.hash)}}catch(e){}</script>`;

const read = (...path) => readFileSync(join(...path), 'utf8');
// As site_build.py's version().
const hash = (content) => createHash('sha256').update(content).digest('hex').slice(0, 10);

const assets = join(out, 'assets', 'shell');
const own = join(dirname(dirname(fileURLToPath(import.meta.url))), 'web', 'shell');
// Relative URLs become root-relative under the base, where the hashes below reach them.
const rooted = (text) => (base ? text.replace(/(['"])\.\//g, `$1${base}assets/shell/`) : text);
mkdirSync(assets, { recursive: true });
for (const name of ['fonts', 'menu', 'mark.svg', 'theme.js']) cpSync(join(dist, name), join(assets, name), { recursive: true });
writeFileSync(join(assets, 'shell.css'), rooted([...['font.css', 'site-header.css', 'site-footer.css'].map((name) => read(dist, name)), read(own, 'shell.css')].join('\n')));
writeFileSync(join(assets, 'shell.js'), rooted(read(own, 'shell.js')));
// The room on a phone's home screen: a page opened from there has no browser's bars around it, which an iPhone allows no other way.
// It works online only, so it has no worker (estate ADR-041).
if (base) {
  const icons = [180, 192, 512].map((size) => {
    const name = `icon-${size}.png`;
    cpSync(join(own, name), join(assets, name));
    return { src: `${base}assets/shell/${name}?v=${hash(readFileSync(join(own, name)))}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' };
  });
  for (const lang of Object.keys(PREFIX)) {
    writeFileSync(join(assets, `manifest-${lang}.json`), `${JSON.stringify({
      id: base, name: COPY[lang].title, short_name: COPY[lang].title, lang, start_url: `${base}${PREFIX[lang]}?lang=${lang}`, scope: base,
      display: 'standalone', background_color: '#f6f6f2', theme_color: '#f6f6f2',
      icons,
    })}\n`);
  }
}
if (!base) writeFileSync(join(assets, 'theme-init.js'), `${themeInit}\n`);

function shell(lang, root) {
  const copy = COPY[lang];
  const folder = `${root}assets/shell/`;
  return {
    'khe:head': [
      ...(base ? [REDIRECT] : []),
      `<link rel="icon" href="${folder}mark.svg" type="image/svg+xml" sizes="any">`,
      ...(base ? [
        `<link rel="manifest" href="${folder}manifest-${lang}.json">`,
        `<link rel="apple-touch-icon" href="${folder}icon-180.png">`,
        '<meta name="apple-mobile-web-app-capable" content="yes">',
        `<meta name="apple-mobile-web-app-title" content="${copy.title}">`,
      ] : []),
      '<meta name="theme-color" content="#f6f6f2" media="(prefers-color-scheme: light)">',
      '<meta name="theme-color" content="#0c0e0f" media="(prefers-color-scheme: dark)">',
      base ? `<script>${themeInit}</script>` : `<script src="${folder}theme-init.js"></script>`,
      `<link rel="preload" href="${folder}fonts/familjen-grotesk-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>`,
      `<link rel="modulepreload" href="${folder}theme.js">`,
      `<link rel="stylesheet" href="${folder}shell.css">`,
      `<script type="module" src="${folder}shell.js"></script>`,
    ].join('\n'),
    'khe:header': renderSiteHeader({
      brand: { href: `${kheEe(lang)}?lang=${lang}`, label: copy.home },
      rooms: { current: 'workshop', locale: lang },
      // The private room's name leads to its own index, not to the public workshop.
      ...(!base && { context: { title: copy.title, href: `${root}${PREFIX[lang]}` } }),
      code: CODE ? { href: CODE } : undefined,
      themeToggle: { label: copy.theme },
      locales: [{ code: 'et', label: 'ET' }, { code: 'en', label: 'EN' }],
      activeLocale: lang,
      languageLabel: copy.language,
    }).trimEnd(),
    'khe:footer': renderSiteFooter({
      label: copy.links,
      code: CODE ? { label: copy.code, href: CODE } : undefined,
      links: [
        ...(CODE ? [] : [{ label: 'GitHub', href: PROFILE, icon: 'github' }]),
        { label: 'LinkedIn', href: 'https://www.linkedin.com/in/kaido-henrik-elias/', icon: 'linkedin' },
        { label: copy.privacy, href: `${kheEe(lang)}privacy/?lang=${lang}` },
      ],
      lines: [{ text: copy.footer }],
    }).trimEnd(),
    // khe.ee's own banner and file (estate ADR-019 point 5). The private room counts no visits.
    'khe:consent': base ? `<script defer src="/assets/analytics-consent.js" data-analytics-token="${ANALYTICS_TOKEN}" data-analytics-privacy-url="${kheEe(lang)}privacy/"></script>` : '',
  };
}

// Gives every file under the base that a page, a stylesheet or a module links ?v=<its hash>, unless
// site_build.py gave it one. A file that links others is filled first, so its hash covers theirs; a
// module graph with a cycle has no such order.
const LINKED = /(?<=["'(])\/[\w./-]+\.(?:css|js|json|webp|png|jpg|svg|woff2)(?=["')])/g;
const versions = new Map();
function version(path, from) {
  if (versions.has(path)) {
    if (!versions.get(path)) throw new Error(`${from} links ${path}, which links back to it`);
    return versions.get(path);
  }
  const file = join(out, path.slice(base.length));
  if (!existsSync(file)) throw new Error(`${from} links ${path}, which the build did not write`);
  versions.set(path, null);
  if (/\.(?:css|js)$/.test(path)) writeFileSync(file, versioned(read(file), path));
  versions.set(path, hash(readFileSync(file)));
  return versions.get(path);
}
const versioned = (text, from) => text.replace(LINKED, (path) => (path.startsWith(base) ? `${path}?v=${version(path, from)}` : path));

if (kit) {
  const contents = Object.fromEntries(Object.keys(PREFIX).map((lang) => [lang, shell(lang, '{root}')]));
  writeFileSync(join(out, 'shell.json'), `${JSON.stringify(contents, null, 1)}\n`);
  console.log('wrote the private room\'s shell');
  process.exit();
}

const paths = readdirSync(out, { recursive: true }).map((name) => String(name).split(sep).join('/')).filter((name) => /(?:^|\/)index\.html$/.test(name)).map((name) => name.slice(0, -'index.html'.length));
for (const path of paths) {
  const file = join(out, path, 'index.html');
  let html = read(file);
  const lang = html.match(/<html\b[^>]*\slang="(et|en)"/)?.[1];
  if (!lang) throw new Error(`${path}index.html has no <html lang="et|en">`);
  for (const [marker, content] of Object.entries(shell(lang, base))) {
    const comment = `<!-- ${marker} -->`;
    if (html.split(comment).length !== 2) throw new Error(`${path}index.html has no single ${comment}`);
    html = html.replace(comment, () => content);
  }
  writeFileSync(file, versioned(html, `${path}index.html`));
}

console.log(`filled the shell of ${paths.length} page(s)`);
