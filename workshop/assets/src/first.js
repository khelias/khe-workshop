// Before the first paint: the private index shows its cabinet where 3D can run and the connection is not slow, else its cards.
// The cards come back when the cabinet does not stand in 6 seconds, whatever kept it, or at once when main.js sees it fail.
if ('WebGL2RenderingContext' in window && 'DecompressionStream' in window && !navigator.connection?.saveData && !/2g|3g/.test(navigator.connection?.effectiveType)) {
  document.documentElement.dataset.view = 'shelf';
  setTimeout(() => { if (!document.querySelector('[data-shelf][data-ready]')) delete document.documentElement.dataset.view; }, 6000);
}
