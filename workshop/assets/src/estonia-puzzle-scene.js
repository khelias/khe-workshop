// The Estonia puzzle on its table (laying-scene.js): the tray lies flat, and its heart beats.
import { Color } from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { HEART } from '/workshop/assets/src/estonia-puzzle-rules.js?v=9cdd535890';
import { BLUE, INK, SOOT, WHITE, layingScene } from '/workshop/assets/src/laying-scene.js?v=658c25d71c';

const BLUSH = '#d8344a';
const FAINT = '#d3cfc6'; // the cube on the tray's floor, so that a hole reads as one
// Where the loose pieces wait, by how many they are: at both sides of the tray and before it.
const BESIDE = { 3: [[-88, 24], [0, -30], [88, 24]], 4: [[-88, 40], [88, 40], [-88, -10], [88, -10]] };
BESIDE[5] = [...BESIDE[4], [0, -30]];
BESIDE[6] = [...BESIDE[4], [-34, -30], [34, -30]];
BESIDE[9] = [[-88, 40], [88, 40], [-88, -6], [88, -6], [-88, -52], [88, -52], [-44, -36], [0, -36], [44, -36]];
// Or in rows before it, where the picture is narrow.
function inRows(count) {
  const wide = count === 4 ? 2 : 3;
  return Array.from({ length: count }, (_, i) => { const row = Math.floor(i / wide), here = Math.min(wide, count - row * wide); return [(i % wide - (here - 1) / 2) * 43, -28 - row * 39]; });
}

export function makeBoard(canvas, data, { homes, turns }) {
  let whole = false, beating = false;
  const look = { lean: 0, lift: 0, rise: 45, floor: 1, low: 1, thick: 4, small: 0.76, clear: 0, space: 18, reach: [130, 180, 60], tilt: [66, 60],
    solid: { base: { color: WHITE }, sea: BLUE, cube: { color: FAINT } }, flush: {}, ghost: [INK, 0.45],
    tones: (k, piece) => [k === HEART ? WHITE : whole || piece?.fixed ? INK : SOOT, '#3a2a00'],
    beside: [], before: [], edge: [-62, 62].flatMap((x) => [[x, 45], [x, -45]]) };
  const scene = layingScene(canvas, data, { look, homes, turns }), { motion } = scene, { group, material } = scene.pieces[HEART];

  // The table for these loose pieces.
  scene.round = (loose) => {
    const seats = (places) => { const own = []; for (const [i, k] of loose.entries()) own[k] = places[i]; return own; };
    scene.seat({ beside: seats(BESIDE[loose.length]), before: seats(inRows(loose.length)) });
  };
  // Estonia is whole, and of one colour.
  scene.whole = (is) => { whole = is; if (!is) { motion.stop('beat'); beating = false; } };
  // Two thumps at a time, and a blush with each.
  scene.beat = async () => {
    if (beating) return;
    beating = true;
    const foot = look.floor + look.thick / 2, first = new Color(WHITE), blush = new Color(BLUSH);
    for (let i = 0; i < 12 && whole; i++) {
      const strong = i % 2 ? 0.7 : 1;
      await motion.move('beat', 420, (t) => {
        const swell = Math.sin(Math.PI * t) * strong;
        group.scale.setScalar(1 + 0.13 * swell); group.position.z = foot + 2 * swell; material.color.lerpColors(first, blush, swell * 0.8);
      }, i % 2 ? 0 : 320);
    }
    beating = false;
  };
  return scene;
}
