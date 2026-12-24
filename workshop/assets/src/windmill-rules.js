// Windmill's rules and the miller who plays against you. Pegs in a hexagon, a crank in the middle; a gear may go on any free peg
// unless it closes an odd ring, which would jam. A mill that joins the crank's machine is player 0's when it turns with the crank,
// else player 1's.
export const GEARS = 32;
const RADIUS = 4, AROUND = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
export const PEGS = [];
for (let q = -RADIUS; q <= RADIUS; q += 1) for (let s = -RADIUS; s <= RADIUS; s += 1) if (Math.abs(q + s) <= RADIUS) PEGS.push([q, s]);
export const at = (q, s) => PEGS.findIndex((peg) => peg[0] === q && peg[1] === s);
export const CRANK = at(0, 0);
export const NEAR = PEGS.map(([q, s]) => AROUND.map(([a, b]) => at(q + a, s + b)).filter((i) => i >= 0));

// Gears that touch form one group; `odd` says whether a gear turns against its group's root. Groups never split, so a peg that
// would jam stays barred for the rest of the game.
export class Board {
  constructor(mills, first = 0) {
    this.on = new Uint8Array(PEGS.length);
    this.up = new Int8Array(PEGS.length).map((_, i) => i);
    this.odd = new Uint8Array(PEGS.length);
    this.mills = mills;
    this.turn = first;
    this.left = GEARS;
    this.need = (mills.length >> 1) + 1;
    for (const i of [CRANK, ...mills]) this.on[i] = 1;
  }

  copy() {
    const { on, up, odd } = this;
    return Object.assign(Object.create(Board.prototype), this, { on: on.slice(), up: up.slice(), odd: odd.slice() });
  }

  // The root of a gear's group, and whether it turns against that.
  root(i) { while (this.up[i] !== i) i = this.up[i]; return i; }
  way(i) { let way = 0; while (this.up[i] !== i) { way ^= this.odd[i]; i = this.up[i]; } return way; }

  fits(i) {
    if (this.on[i] || !this.left) return false;
    const near = NEAR[i];
    for (let a = 1; a < near.length; a += 1) {
      if (!this.on[near[a]]) continue;
      const root = this.root(near[a]), way = this.way(near[a]);
      for (let b = 0; b < a; b += 1) if (this.on[near[b]] && this.root(near[b]) === root && this.way(near[b]) !== way) return false;
    }
    return true;
  }

  moves() { return PEGS.map((_, i) => i).filter((i) => this.fits(i)); }

  put(i) {
    this.on[i] = 1;
    this.left -= 1;
    this.turn ^= 1;
    for (const j of NEAR[i]) {
      if (!this.on[j]) continue;
      const a = this.root(i), b = this.root(j);
      if (a !== b) { const against = this.way(i) ^ this.way(j) ^ 1; this.up[b] = a; this.odd[b] = against; }
    }
    return this;
  }

  // Which way a gear turns: 0 with the crank, 1 against it, -1 when it stands.
  spin(i) { return this.on[i] && this.root(i) === this.root(CRANK) ? this.way(i) ^ this.way(CRANK) : -1; }

  score() {
    const score = [0, 0];
    for (const mill of this.mills) { const way = this.spin(mill); if (way >= 0) score[way] += 1; }
    return score;
  }

  // The winner, or -1 while the game goes on; `stuck` when no gear can go anywhere: then more mills win, or with as many the last to move.
  winner(stuck = false) {
    const [a, b] = this.score();
    if (a >= this.need) return 0;
    if (b >= this.need) return 1;
    if (!stuck) return -1;
    return a === b ? 1 - this.turn : Number(b > a);
  }
}

const shuffle = (list) => {
  for (let k = list.length - 1; k > 0; k -= 1) { const j = Math.floor(Math.random() * (k + 1)); [list[k], list[j]] = [list[j], list[k]]; }
  return list;
};
const order = PEGS.map((_, i) => i);
function playOut(board) {
  for (const i of shuffle(order)) if (board.fits(i)) { const winner = board.put(i).winner(); if (winner >= 0) return winner; }
  return board.winner(true);
}
function branch(board) {
  const winner = board.winner(), moves = winner < 0 ? shuffle(board.moves()) : [];
  return { board, moves, winner: winner < 0 && !moves.length ? board.winner(true) : winner, won: 0, seen: 0, next: [] };
}

// The miller plays games on from here in his head (Monte Carlo tree search) and takes the move he came back to most. `look` plays some
// more of them, so that the page can keep drawing in between.
export class Miller {
  constructor(board) { this.top = branch(board.copy()); }

  look(times) {
    for (let k = 0; k < times; k += 1) {
      let here = this.top;
      const path = [here];
      while (here.winner < 0 && here.next.length === here.moves.length) {
        const log = Math.log(here.seen), worth = (to) => to.won / to.seen + 0.8 * Math.sqrt(log / to.seen);
        let best = here.next[0], most = worth(best);
        for (const to of here.next) { const w = worth(to); if (w > most) { most = w; best = to; } }
        here = best;
        path.push(here);
      }
      if (here.winner < 0) {
        const to = branch(here.board.copy().put(here.moves[here.next.length]));
        here.next.push(to);
        here = to;
        path.push(here);
      }
      const winner = here.winner >= 0 ? here.winner : playOut(here.board.copy());
      for (const passed of path) { passed.seen += 1; if (winner !== passed.board.turn) passed.won += 1; }
    }
    return this;
  }

  get move() {
    const { next, moves } = this.top;
    return moves[next.reduce((best, to, i) => (to.seen > next[best].seen ? i : best), 0)];
  }
}

// Even starting places (parts/windmill/layouts.json), turned and mirrored at random.
export function deal(places) {
  const turns = Math.floor(Math.random() * 6), mirrored = Math.random() < 0.5;
  return places[Math.floor(Math.random() * places.length)].map(([q, s]) => {
    if (mirrored) [q, s] = [s, q];
    for (let k = 0; k < turns; k += 1) [q, s] = [-s, q + s];
    return at(q, s);
  });
}
