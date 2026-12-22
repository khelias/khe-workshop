// Starts every stage on the page. Without WebGL the page keeps its text and photo.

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
