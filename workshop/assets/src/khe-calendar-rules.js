// The KHE calendar's rules, without a picture: every way each piece lies on the board, and which ways still lead to the day.
// Lattice points and cells are as in the part's layout.scad. A set of cells is two whole numbers of 27 bits.
const HALF = 27;
const SIDE = 20; // mm, of one triangle
const H = Math.sqrt(3) / 2;
const at = ([a, b]) => [SIDE * b * H, SIDE * (-a - b / 2)];
const corners = ([a, b, t]) => (t ? [[a + 1, b], [a + 1, b + 1], [a, b + 1]] : [[a, b], [a + 1, b], [a, b + 1]]);
const turned = ([a, b]) => [-b, a + b]; // 60 degrees counterclockwise
const flipped = ([a, b]) => [a + b, -b]; // left and right change places
const middle = (points) => [0, 1].map((k) => points.reduce((sum, point) => sum + point[k], 0) / points.length);
const lowest = (cells) => { for (let i = 0; ; i++) if (!(cells[i < HALF ? 0 : 1] >> (i % HALF) & 1)) return i; };

export const meets = (a, b) => (a[0] & b[0]) !== 0 || (a[1] & b[1]) !== 0;
export const joined = (a, b) => [a[0] | b[0], a[1] | b[1]];

export function setOf(list) {
  const set = [0, 0];
  for (const i of list) set[i < HALF ? 0 : 1] |= 1 << (i % HALF);
  return set;
}

// `layout` holds the lists of layout.scad. `ways[k]` are the ways piece k lies: its `turn` (0 to 5) after its `flip` (0 or 1), the
// `x` and `y` of its middle in mm, and its `cells`. `homes[k]` is its middle as the source draws it.
export function board(layout) {
  const { cells, pieces, months, days, weekdays } = layout;
  const full = setOf(cells.keys());
  const key = (a, b, t) => ((a + 32) * 64 + b + 32) * 2 + t;
  const index = new Map(cells.map(([a, b, t], i) => [key(a, b, t), i]));
  const cellOf = (points) => {
    const [a, b] = [0, 1].map((k) => Math.min(...points.map((point) => point[k])));
    return [a, b, points.some((point) => point[0] === a && point[1] === b) ? 0 : 1];
  };
  const homes = pieces.map((list) => middle(list.flatMap((i) => corners(cells[i])).map(at)));
  const ways = pieces.map((list) => {
    const found = [];
    for (const flip of [0, 1]) {
      let shape = list.map((i) => corners(cells[i]).map((point) => (flip ? flipped(point) : point)));
      for (let turn = 0; turn < 6; turn++) {
        const own = shape.map(cellOf);
        const [x, y] = middle(shape.flat().map(at));
        for (let da = -6; da <= 6; da++) {
          for (let db = -6; db <= 6; db++) {
            const under = own.map(([a, b, t]) => index.get(key(a + da, b + db, t)));
            if (under.includes(undefined)) continue;
            const [dx, dy] = at([da, db]);
            found.push({ flip, turn, x: x + dx, y: y + dy, cells: setOf(under) });
          }
        }
        shape = shape.map((points) => points.map(turned));
      }
    }
    return found;
  });
  // For the search a way counts once, however the piece got there, under the first cell it covers.
  const byCell = ways.map((list) => {
    const under = cells.map(() => []);
    const seen = new Set();
    for (const way of list) {
      const name = String(way.cells);
      if (!seen.has(name)) under[cells.findIndex((_, i) => meets(way.cells, setOf([i])))].push(way);
      seen.add(name);
    }
    return under;
  });
  const middles = cells.map((cell) => middle(corners(cell).map(at)));

  // The cells that stay open on a day; the first version has no weekdays.
  const openOn = (date) => [...(weekdays ? [weekdays[(date.getDay() + 6) % 7]] : []), days[date.getDate() - 1], months[date.getMonth()]];

  // Calls `found` with each way to lay the pieces of `left` on what `covered` leaves, until it returns true.
  function search(covered, left, found, laid = []) {
    if (covered[0] === full[0] && covered[1] === full[1]) return found(laid);
    const cell = lowest(covered);
    for (const k of left) {
      for (const way of byCell[k][cell]) {
        if (!meets(way.cells, covered) && search(joined(covered, way.cells), left.filter((other) => other !== k), found, [...laid, { piece: k, way }])) return true;
      }
    }
    return false;
  }
  // `laid` is a list of { piece, way }, in the order they were laid.
  const start = (open, laid) => [laid.reduce((set, { way }) => joined(set, way.cells), setOf(open)), pieces.map((_, k) => k).filter((k) => !laid.some(({ piece }) => piece === k))];
  function solve(open, laid) {
    let answer = null;
    search(...start(open, laid), (rest) => { answer = [...rest]; return true; });
    return answer;
  }
  function count(open) {
    let n = 0;
    search(...start(open, []), () => { n += 1; return false; });
    return n;
  }
  // What to do next: the pieces to lift, from the last laid back to where the day can be solved, or one to lay.
  function hint(open, laid) {
    for (let keep = laid.length; keep >= 0; keep--) {
      const rest = solve(open, laid.slice(0, keep));
      if (rest && keep < laid.length) return { lift: laid.slice(keep).map(({ piece }) => piece) };
      if (rest) return { lay: rest[0] };
    }
    return null;
  }
  return { ways, homes, middles, turns: 6, meets, joined, openOn, solve, count, hint };
}
