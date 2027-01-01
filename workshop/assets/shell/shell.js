// The header's behaviour: the theme toggle, the phone's "Back" that closes the rooms menu, and the language buttons, which keep the choice for every
// page of the site and go to this page in the other language.
import { wireRoomsMenu } from '/workshop/assets/shell/back.js?v=efdaaf93f6';
import { wireThemeToggle } from '/workshop/assets/shell/theme.js?v=e7b4c5a03a';

const lang = document.documentElement.lang;
const room = new URL('../../', import.meta.url).pathname;

wireThemeToggle({ storageKey: 'khe-theme' });
wireRoomsMenu();
// iOS Safari applies :active only once the page listens for touchstart.
document.addEventListener('touchstart', () => {}, { passive: true });

document.querySelectorAll('[data-lang-option]').forEach((button) => {
  button.addEventListener('click', () => {
    const code = button.getAttribute('data-lang-option');
    const page = document.querySelector(`link[rel="alternate"][hreflang="${code}"]`);
    try {
      localStorage.setItem('app_locale', code);
    } catch {
      // Blocked storage: ?lang still opens the page asked for.
    }
    if (page && code !== lang) location.assign(`${page.href}?lang=${code}${location.hash}`);
  });
});

// The public room's links to its pages carry the language, so one asked for and not stored holds.
document.querySelectorAll(`a[href^="${room}"]`).forEach((anchor) => {
  const url = new URL(anchor.href);
  if (!url.pathname.endsWith('/')) return;
  url.searchParams.set('lang', lang);
  anchor.setAttribute('href', `${url.pathname}${url.search}${url.hash}`);
});
