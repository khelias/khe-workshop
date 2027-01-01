// The KHE calendar on its table (laying-scene.js): how each version stands and looks, and its open cells.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { BLUE, GOLD, INK, SOOT, WHITE, layingScene } from '/workshop/assets/src/laying-scene.js?v=fc8ac430b5';

const DEEP = '#0f3a96';
// Where the pieces wait: at both sides of the calendar, or in front of it where the picture is narrow.
const BESIDE = [[-94, -22], [-94, 42], [94, -22], [94, 42], [-146, 10], [146, 10], [-94, 106], [94, 106], [-146, 74]];
// There they lie close, in an order in which none touches another however they are turned.
const BEFORE = [[-76, -38], [38, -38], [-69, -82], [-38, -38], [-23, -82], [76, -38], [0, -38], [23, -82], [69, -82]];
// What differs. `side` is how far the board reaches past its cells. A held piece's longest side reaches 33 mm down when it leans.
// The day's cells are framed, or filled where the floor is white.
const VERSIONS = {
  'khe-calendar': { lean: 60, lift: 4, side: 8, floor: 1.6, clear: 36, solid: { blue: BLUE, edges: { color: WHITE } }, flush: { labels: '#ffffff' }, grooves: true,
    tones: () => [WHITE, '#3a2a00'], ghost: ['#ffffff', 0.38], frame: 1.7, tilt: [48, 46], beside: BESIDE, before: BEFORE },
  'khe-calendar-v1': { lean: 0, lift: 0, side: 7, floor: 1.2, clear: 0, solid: { floor: { color: WHITE }, rim: BLUE }, flush: { lines: INK, mark: WHITE, days: INK, months: INK },
    tones: () => [SOOT, '#0b2a78'], ghost: [INK, 0.45], tilt: [64, 60],
    beside: [[-88, -6], [88, -6], [-88, 42], [88, 42], [-88, 90], [88, 90], [-88, 138], [88, 138]],
    before: [[-74, -38], [-25, -38], [74, -84], [25, -38], [74, -38], [25, -84], [-25, -84], [-74, -84]] },
};

export function makeBoard(canvas, data, { id, lang, homes, turns, middles }) {
  const version = VERSIONS[id], rise = 60 + version.side / (Math.sqrt(3) / 2);
  const look = { ...version, rise, low: 0, thick: 4, small: 0.72, space: 21, reach: [150, 200, 90],
    flush: Object.fromEntries(Object.entries(version.flush).map(([name, colour]) => [data[name] ? name : `${name}-${lang}`, colour])),
    edge: [[0, rise], ...[-60, 60].flatMap((x) => [[x, 35], [x, -35]])] };
  const scene = layingScene(canvas, data, { look, homes, turns }), { shapes, board, mesh, plastic, motion } = scene;
  if (shapes.stand) mesh(shapes.stand, plastic(WHITE), scene.root);
  if (look.grooves) {
    // The grid is a groove in the print; here its bottom is a deeper blue, to be seen on a small screen.
    const deep = mesh(new THREE.CircleGeometry(60, 6, Math.PI / 6), plastic(DEEP), board, false); deep.position.z = look.floor - 0.3;
  }

  // The cells that stay open are gold.
  const triangle = (half, inset) => { const tip = (half ? -1 : 1) * (20 / Math.sqrt(3) - 2 * inset); return [0, 1, 2].map((i) => new THREE.Vector2(tip * Math.cos(i * 2 * Math.PI / 3), tip * Math.sin(i * 2 * Math.PI / 3))); };
  const frames = [0, 1].map((half) => { const shape = new THREE.Shape(triangle(half, 0.5)); if (look.frame) shape.holes.push(new THREE.Path(triangle(half, look.frame).reverse())); return new THREE.ShapeGeometry(shape); });
  const gold = new THREE.MeshBasicMaterial({ color: GOLD, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); // over the floor and under the letters
  const open = [0, 1, 2].map(() => { const frame = new THREE.Mesh(frames[0], gold); frame.visible = false; board.add(frame); return frame; });

  scene.open = (cells, layout) => {
    for (const [i, cell] of cells.entries()) {
      open[i].geometry = frames[layout[cell][2]]; open[i].position.set(...middles[cell], look.floor); open[i].visible = true;
    }
    motion.wake();
  };
  return scene;
}
