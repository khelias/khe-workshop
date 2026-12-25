// What the games on a part's page share.
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
export const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

// Without WebGL or the shapes the rules are what is left to show, and `why`.
export function showRules(root, why) {
  root.dataset.failed = '';
  root.querySelector('[data-game-panel]').hidden = true;
  root.querySelector('[data-game-rules]').open = true;
  root.querySelector('[data-game-status]').textContent = why;
}

// "Play" brings the reader to #game, and then khe.ee's statistics question makes room for itself over it and pushes it down.
export function stayAtGame(root) {
  if (location.hash !== '#game') return;
  const back = () => {
    if (!document.querySelector('.khe-analytics-consent')) return false;
    const pushed = root.getBoundingClientRect().top - parseFloat(getComputedStyle(root).scrollMarginBlockStart);
    if (pushed > 1 && pushed <= parseFloat(getComputedStyle(root.closest('main')).paddingBlockStart) + 1) root.scrollIntoView({ behavior: 'instant' });
    return true;
  };
  if (!back()) new MutationObserver((_, seen) => { if (back()) seen.disconnect(); }).observe(document.body, { childList: true });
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

// Calls `frame` with the seconds since the last one and the time now, only while the canvas is on the screen. A device that cannot
// keep up is told once, by `slow`, to draw fewer pixels.
export function whileSeen(canvas, renderer, frame, slow) {
  let before = 0, frames = 0, spent = 0;
  function tick(now) {
    const t = now / 1000, dt = Math.min(0.2, t - before);
    before = t;
    if (frames < 90 && dt < 0.2 && ++frames > 30) { spent += dt; if (frames === 90 && spent > 60 / 35) slow(); }
    frame(dt, t);
  }
  new IntersectionObserver((seen) => renderer.setAnimationLoop(seen.at(-1).isIntersecting ? tick : null)).observe(canvas);
}
