// Starts the index's cabinet, or every stage on the page. Without WebGL the index keeps its cards, a part's page its text and photo.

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

const shelf = document.querySelector('[data-shelf]');
const showsShelf = () => document.documentElement.dataset.view === 'shelf';
if (shelf && showsShelf()) {
  const showCards = () => { delete document.documentElement.dataset.view; };
  try {
    if (!hasWebGL()) throw new Error('no WebGL 2');
    const config = JSON.parse(shelf.querySelector('[data-shelf-config]').textContent);
    // The parts load beside the drawing, not after it.
    const parts = import('./shelf-layout.js').then(({ loadParts }) => loadParts(config.parts));
    const [{ startShelf }, loaded] = await Promise.all([import('./shelf.js'), parts]);
    // first.js may have given up on it meanwhile.
    if (showsShelf()) await startShelf(shelf, config, loaded, showCards);
  } catch {
    showCards();
  }
}
