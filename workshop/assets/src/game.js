// What the games on a part's page share.
import { closed, opened } from '/workshop/assets/src/hand-history.js?v=a5acbf379b';

export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
export const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

let leaveWindow = () => {}; // the page's game back into the page

// Every page of a game starts it with this.
export function play(startGame) {
  for (const root of document.querySelectorAll('[data-game]')) { stayAtGame(root); fullWindow(root); startGame(root); }
}

export function failed(root) {
  root.dataset.failed = '';
  leaveWindow();
}
// Without WebGL or the shapes the rules are what is left to show, and `why`.
export function showRules(root, why) {
  failed(root);
  root.querySelector('[data-game-panel]').hidden = true;
  root.querySelector('[data-game-rules]').open = true;
  root.querySelector('[data-game-status]').textContent = why;
}

// "Play" brings the reader to #game, and then khe.ee's statistics question makes room for itself over it and pushes it down.
function stayAtGame(root) {
  if (location.hash !== '#game') return;
  const back = () => {
    if (!document.querySelector('.khe-analytics-consent')) return false;
    const pushed = root.getBoundingClientRect().top - parseFloat(getComputedStyle(root).scrollMarginBlockStart);
    if (pushed > 1 && pushed <= parseFloat(getComputedStyle(root.closest('main')).paddingBlockStart) + 1) root.scrollIntoView({ behavior: 'instant' });
    return true;
  };
  if (!back()) new MutationObserver((_, seen) => { if (back()) seen.disconnect(); }).observe(document.body, { childList: true });
}

// The game's button gives it the whole window, and the whole screen where the browser lets a page have it. The button, Back and
// Escape end it. Safari has no full screen for a page on an iPhone, and on an iPad a finger's drag down would end it, so there
// it stays a window; only Apple's browsers know `standalone`.
function fullWindow(root) {
  const button = root.querySelector('[data-game-big]');
  if (!button) return; // a portal's frame has its own (scripts/portal_build.py)
  let whole = false; // the browser gave this game the whole screen; the end of an earlier one may come late
  const isBig = () => root.hasAttribute('data-big');
  const set = (big) => { root.toggleAttribute('data-big', big); button.setAttribute('aria-pressed', big); };
  function close() {
    if (!isBig()) return;
    set(false);
    whole = false;
    closed();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    root.scrollIntoView({ behavior: 'instant' });
  }
  leaveWindow = close;
  button.addEventListener('click', () => {
    if (isBig()) { close(); return; }
    set(true);
    opened({ close });
    if (document.fullscreenEnabled && !('standalone' in navigator)) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { whole = isBig(); return whole || document.exitFullscreen(); }).catch(() => {});
  });
  // Some of an iPhone's browsers keep the page clear of the camera themselves and still report the room it needs, which would be left twice.
  // A page zoomed in is narrower than the screen too.
  const measure = () => root.toggleAttribute('data-kept', outerWidth / innerWidth < 1.09 && document.documentElement.clientWidth + 1 < Math.max(screen.width, screen.height));
  measure();
  addEventListener('resize', measure);
  document.addEventListener('fullscreenchange', () => { if (whole && !document.fullscreenElement) close(); });
  document.addEventListener('keydown', ({ key }) => { if (key === 'Escape') close(); });
}

// The board of a game played live: `load` imports its scene, `shapes` is the URL of its shapes and `open` puts the two together.
// Without WebGL or the shapes, or when the graphics memory is gone for good, it calls `fail`.
export async function openBoard(canvas, { load, shapes, open, fail }) {
  // A phone may take the graphics memory of a page behind another; it mostly comes back with the page.
  let lost;
  canvas.addEventListener('webglcontextlost', () => { lost = setTimeout(fail, 5000); });
  canvas.addEventListener('webglcontextrestored', () => clearTimeout(lost));
  try {
    const [scene, data] = await Promise.all([load(), fetch(shapes).then((response) => response.json())]);
    return await open(scene, data.shapes);
  } catch {
    fail();
    return null;
  }
}

// How much of a board's start and foot, in pixels, lies under a phone's camera and the bar at its screen's foot.
export function keepClear(canvas) {
  const { paddingInlineStart, paddingBlockEnd } = getComputedStyle(canvas.parentElement);
  return [parseFloat(paddingInlineStart) || 0, parseFloat(paddingBlockEnd) || 0];
}

// Calls `frame` with the seconds since the last one and the time now, only while the canvas is on the screen. A device that cannot
// keep up is told once, by `slow`, to draw fewer pixels.
export function whileSeen(canvas, renderer, frame, slow) {
  let before = 0, frames = 0, spent = 0, told = false;
  function tick(now) {
    const t = now / 1000, dt = Math.min(0.2, t - before);
    before = t;
    if (frames < 90 && dt < 0.2 && ++frames > 30) { spent += dt; if (frames === 90 && spent > 60 / 35 && !told) { told = true; slow(); } }
    frame(dt, t);
  }
  // A larger board is measured anew.
  new ResizeObserver(() => { frames = 0; spent = 0; }).observe(canvas);
  new IntersectionObserver((seen) => renderer.setAnimationLoop(seen.at(-1).isIntersecting ? tick : null)).observe(canvas);
}
