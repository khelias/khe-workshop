// The header's behaviour in the private room: the theme toggle, and the language buttons going to
// the page in the other language.
import { wireThemeToggle } from './theme.js';

wireThemeToggle({ storageKey: 'khe-theme' });
document.querySelectorAll('[data-lang-option]').forEach((button) => {
  button.addEventListener('click', () => {
    const code = button.getAttribute('data-lang-option');
    const page = document.querySelector(`link[rel="alternate"][hreflang="${code}"]`);
    if (page && code !== document.documentElement.lang) window.location.assign(page.href);
  });
});
