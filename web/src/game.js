// What the games on a part's page share.
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);

// The board of a game played live: `load` imports its scene, `shapes` is the URL of its shapes and `make` puts the two together.
// Without WebGL or the shapes, or when the graphics memory is gone for good, it calls `fail`.
export async function openBoard(canvas, { load, shapes, make, fail }) {
  let board;
  try {
    const [scene, data] = await Promise.all([load(), fetch(shapes).then((response) => response.json())]);
    board = make(scene, data.shapes);
  } catch {
    fail();
    return null;
  }
  // A phone may take the graphics memory of a page behind another; it mostly comes back with the page.
  let lost;
  canvas.addEventListener('webglcontextlost', () => { lost = setTimeout(fail, 5000); });
  canvas.addEventListener('webglcontextrestored', () => clearTimeout(lost));
  return board;
}
