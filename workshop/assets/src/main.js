// Starts the index's shelf or cabinets, or every stage on the page. Without WebGL the public index keeps its links, the private one
// its tiles, a part's page its text and photo.
import '/workshop/assets/src/hand-history.js?v=a5acbf379b';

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
  // One below a game waits until the page comes near it.
  const near = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      import('/workshop/assets/src/stage.js?v=a121715440').then(({ startStage }) => startStage(target)).catch(() => showStatus(target, configOf(target).text.error));
    }
  }, { rootMargin: '25% 0px' });
  roots.forEach((root) => near.observe(root));
} else {
  roots.forEach((root) => { root.dataset.nowebgl = 'true'; });
}

// With a data saver or a slow connection the public index stays a page of links, as first.js keeps the private one's tiles.
const { saveData, effectiveType } = navigator.connection ?? {};
const picture = document.querySelector('[data-shelf-picture]');
if (picture && !saveData && !/2g|3g/.test(effectiveType) && hasWebGL()) import('/workshop/assets/src/picture.js?v=019bfddc0a').then(({ startPicture }) => startPicture(picture));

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
    const parts = import('/workshop/assets/src/shelf-layout.js?v=9983965320').then(({ loadParts }) => loadParts(config.parts));
    const [{ startShelf }, loaded] = await Promise.all([import('/workshop/assets/src/shelf.js?v=98f7b46b40'), parts]);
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
