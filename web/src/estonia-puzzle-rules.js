// The Estonia puzzle's rules, without a picture: every way each piece lies on the land, which pieces are loose in each round, and
// what is wrong. The cut fills the land in one way only (scripts/test_estonia_puzzle.py), so a piece is right on its own cells alone.
const CELL = 6.5; // mm, as in the part's source
// The pieces as they stand in the part's layout.scad, the heart last.
const [NORTH_EAST, WEST, NORTH, SOUTH, SOUTH_EAST, MIDDLE, SAAREMAA, HIIUMAA] = [0, 1, 2, 3, 4, 5, 6, 7];
export const HEART = 8;
// Each round's sets of loose pieces, from the ones with the fewest false places to the most; a game begun again has the next set.
export const ROUNDS = [
  [[HEART, SAAREMAA, HIIUMAA], [HEART, SOUTH_EAST, HIIUMAA], [HEART, NORTH_EAST, SAAREMAA]],
  [[HEART, WEST, SOUTH], [HEART, NORTH_EAST, NORTH], [HEART, WEST, MIDDLE]],
  [[HEART, NORTH_EAST, WEST, SOUTH], [HEART, NORTH, SOUTH, SOUTH_EAST], [HEART, NORTH_EAST, SOUTH_EAST, MIDDLE]],
  [[HEART, WEST, SOUTH, MIDDLE], [HEART, NORTH, SOUTH, MIDDLE], [HEART, NORTH_EAST, NORTH, MIDDLE]],
  [[HEART, NORTH_EAST, NORTH, SOUTH, MIDDLE], [HEART, WEST, SOUTH, SOUTH_EAST, MIDDLE], [HEART, WEST, NORTH, SOUTH, MIDDLE]],
  [[HEART, NORTH_EAST, NORTH, SOUTH, SOUTH_EAST, MIDDLE], [HEART, NORTH_EAST, WEST, NORTH, SOUTH, MIDDLE], [HEART, WEST, NORTH, SOUTH, SOUTH_EAST, MIDDLE]],
  [[HEART, WEST, NORTH, MIDDLE, SOUTH, NORTH_EAST, SOUTH_EAST, SAAREMAA, HIIUMAA]],
];
export const TURNED = 1; // from this round on the pieces wait turned, and from FLIPPED on some of them the wrong way up
export const FLIPPED = 3;
const TURNS = 4;
// The loose pieces of a round, the heart first.
export const looseIn = (round, game) => ROUNDS[round][game % ROUNDS[round].length];

const meets = (a, b) => (a & b) !== 0n;
const joined = (a, b) => a | b;
const ends = (cells, axis) => { const all = cells.map((cell) => cell[axis]); return [Math.min(...all), Math.max(...all) + 1]; };

// `layout` holds the lists of layout.scad. `ways[k]` are the ways piece k lies: its `turn` (0 to 3) after its `flip` (0 or 1), the `x`
// and `y` of its middle in mm from the land's middle, and its `cells`, a set as a whole number. `home[k]` is its own.
export function board({ pieces, heart }) {
  const all = [...pieces, heart], land = all.flat(), index = new Map(land.map((cell, i) => [String(cell), BigInt(i)]));
  const [[left, right], [foot, top]] = [0, 1].map((axis) => ends(land, axis));
  const ways = all.map((list) => {
    const found = [];
    for (const flip of [0, 1]) {
      let shape = list.map(([x, y]) => (flip ? [-x, y] : [x, y]));
      for (let turn = 0; turn < TURNS; turn++) {
        const [[x0, x1], [y0, y1]] = [0, 1].map((axis) => ends(shape, axis));
        for (let dx = left - x0; dx <= right - x1; dx++) {
          for (let dy = foot - y0; dy <= top - y1; dy++) {
            const under = shape.map(([x, y]) => index.get(String([x + dx, y + dy])));
            if (under.includes(undefined)) continue;
            const [x, y] = [(x0 + x1 + 2 * dx - left - right) / 2, (y0 + y1 + 2 * dy - foot - top) / 2];
            found.push({ flip, turn, x: x * CELL, y: y * CELL, cells: under.reduce((set, i) => set | 1n << i, 0n) });
          }
        }
        shape = shape.map(([x, y]) => [-y, x]);
      }
    }
    return found;
  });
  const home = all.map((list, k) => {
    const own = list.reduce((set, cell) => set | 1n << index.get(String(cell)), 0n);
    return ways[k].find((way) => !way.flip && !way.turn && way.cells === own);
  });

  // A round's pieces: the loose ones as they wait, the others fixed at home.
  function deal(round, game) {
    const loose = looseIn(round, game);
    return all.map((_, k) => (loose.includes(k)
      ? { flip: round < FLIPPED ? 0 : (k + game) % 2, turn: round < TURNED ? 0 : 1 + (k + game + round) % 3, way: null }
      : { flip: 0, turn: 0, way: home[k], fixed: true }));
  }
  // What to do next: the pieces to lift, or one to lay, the heart last.
  function hint(pieces) {
    const wrong = all.map((_, k) => k).filter((k) => pieces[k].way && pieces[k].way.cells !== home[k].cells);
    if (wrong.length) return { lift: wrong };
    const piece = pieces.findIndex(({ way }) => !way);
    return { lay: { piece, way: home[piece] } };
  }
  // Whether none of the pieces that wait fits anywhere, whichever way round.
  function stuck(pieces) {
    const covered = pieces.reduce((set, { way }) => (way ? set | way.cells : set), 0n), left = pieces.flatMap(({ way }, k) => (way ? [] : [k]));
    return left.length > 0 && left.every((k) => ways[k].every((way) => meets(way.cells, covered)));
  }
  return { ways, home, turns: TURNS, meets, joined, deal, hint, stuck };
}
