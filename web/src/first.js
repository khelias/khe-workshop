// Before the first paint: the index shows its cabinet where 3D can run, else its cards. The cards come back when the
// cabinet does not stand in 10 seconds, whatever kept it, or at once when main.js sees it fail.
if ('WebGL2RenderingContext' in window && 'DecompressionStream' in window && !navigator.connection?.saveData) {
  document.documentElement.dataset.view = 'shelf';
  setTimeout(() => { if (!document.querySelector('[data-shelf][data-ready]')) delete document.documentElement.dataset.view; }, 10000);
}
