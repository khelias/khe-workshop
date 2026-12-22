// Starts the index's cabinets, or every stage on the page. Without WebGL the index keeps its cards, a part's page its text and photo.

function hasWebGL() {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}

const configOf = (root) => JSON.parse(root.querySelector('[data-stage-config]').textContent);

function showStatus(root, message) {
  const status = root.querySelector('[data-stage-status]');
  status.textContent = message;
  status.hidden = false;
}

const roots = document.querySelectorAll('[data-stage]');
if (roots.length && hasWebGL()) {
  // Said here, before three.js is fetched; the stage clears it when its first view shows.
  for (const root of roots) {
    const { stl, text } = configOf(root);
    if (stl) showStatus(root, text.loading_model);
  }
  try {
    const { startStage } = await import('./stage.js');
    roots.forEach((root) => startStage(root));
  } catch {
    roots.forEach((root) => showStatus(root, configOf(root).text.error));
  }
} else {
  roots.forEach((root) => { root.dataset.nowebgl = 'true'; });
}

const [first, ...later] = document.querySelectorAll('[data-shelf]');
const showsShelf = () => document.documentElement.dataset.view === 'shelf';
// The page shows its cabinets or its cards, never some of each.
function showCards() {
  for (const hand of document.querySelectorAll('[data-shelf-hand][open]')) hand.close();
  delete document.documentElement.dataset.view;
}
async function openShelf(root, still = false) {
  if (!showsShelf()) return;
  try {
    const config = JSON.parse(root.querySelector('[data-shelf-config]').textContent);
    // The parts load beside the drawing, not after it.
    const parts = import('./shelf-layout.js').then(({ loadParts }) => loadParts(config.parts));
    const [{ startShelf }, loaded] = await Promise.all([import('./shelf.js'), parts]);
    // first.js may have given up on it meanwhile.
    if (showsShelf()) await startShelf(root, config, loaded, { showCards, still });
  } catch {
    showCards();
  }
}
if (first && showsShelf()) {
  if (hasWebGL()) await openShelf(first); else showCards();
  // The ones below open when the page comes near them, or at once for a keyboard, which would find no names in them.
  const waiting = new Set(later);
  const near = new IntersectionObserver((seen) => { for (const { target, isIntersecting } of seen) if (isIntersecting) open(target); }, { rootMargin: '100% 0px' });
  const open = (root) => {
    if (!waiting.delete(root)) return;
    near.unobserve(root);
    openShelf(root, true);
    setTimeout(() => { if (root.dataset.ready === undefined) showCards(); }, 10000);
  };
  for (const root of later) near.observe(root);
  addEventListener('keydown', () => [...waiting].forEach(open), { once: true });
}
