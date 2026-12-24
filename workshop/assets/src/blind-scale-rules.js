// The rules of Blind Scale and a player, the owl, who reasons from what the scale has said. No drawing here.
export const STONES = [3, 4, 5, 6, 7, 8, 9], WIN = 3, CUP = 4;

export function newGame(start) {
  return { hand: [[...STONES], [...STONES]], cup: [[], []], won: [0, 0], turn: start, said: [], round: 1, over: -1,
    order: [[], []], from: [0, 0] };
}
export const sum = (a) => a.reduce((t, x) => t + x, 0);
export const tilt = (g) => Math.sign(sum(g.cup[0]) - sum(g.cup[1]));   // 1: player 0's cup is down
export const isOpen = (g) => !g.cup[0].length && !g.cup[1].length;   // nothing is on the scale
export const canAdd = (g, p) => g.hand[p].length > 0 && g.cup[p].length < CUP;

// Add a stone. The turn passes when the cup lands.
export function add(g, stone) {
  const p = g.turn;
  g.hand[p] = g.hand[p].filter((x) => x !== stone);
  g.cup[p].push(stone); g.order[p].push(stone);
  const t = tilt(g);
  g.said.push({ cups: [[g.from[0], g.order[0].length], [g.from[1], g.order[1].length]], tilt: t });
  if (t === (p ? -1 : 1)) g.turn = 1 - p;
}
// The one whose turn it is loses the round and starts the next. `held` is how many stones each had when the round began.
export function giveUp(g) {
  const p = g.turn, w = 1 - p, last = { winner: w, cups: g.cup, held: g.hand.map((hand, q) => hand.length + g.cup[q].length) };
  g.won[w]++; g.cup = [[], []]; g.from = [g.order[0].length, g.order[1].length]; g.turn = p; g.round++;
  if (g.won[w] === WIN) g.over = w;
  else if (!g.hand[0].length && !g.hand[1].length) g.over = g.won[0] === g.won[1] ? w : g.won[0] > g.won[1] ? 0 : 1;
  return last;
}

// Every order in which `p` may have laid their stones, as far as the scale has told the other side, who knows their own.
const ORDERS = (function perm(a) { return a.length < 2 ? [a] : a.flatMap((x) => perm(a.filter((y) => y !== x)).map((r) => [x, ...r])); })(STONES);
export function possible(g, p) {
  const mine = g.order[1 - p], sign = p ? -1 : 1;
  const facts = g.said.map((s) => ({ a: s.cups[p], m: sum(mine.slice(...s.cups[1 - p])), t: s.tilt * sign }));
  return ORDERS.filter((o) => facts.every(({ a, m, t }) => { let x = 0; for (let i = a[0]; i < a[1]; i++) x += o[i]; return Math.sign(x - m) === t; }));
}
// The least and the most that p's cup can hold, as the other side can work it out.
export function range(g, p) {
  let lo = Infinity, hi = 0;
  for (const o of possible(g, p)) { const s = sum(o.slice(g.from[p], g.order[p].length)); lo = Math.min(lo, s); hi = Math.max(hi, s); }
  return [lo, hi];
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const copy = (g) => ({ hand: [[...g.hand[0]], [...g.hand[1]]], cup: [[...g.cup[0]], [...g.cup[1]]], won: [...g.won], turn: g.turn, said: [], round: 0, over: g.over, order: [[], []], from: [0, 0] });
function settle(g) { while (g.over < 0 && !canAdd(g, g.turn)) giveUp(g); }
function playOut(g) {
  settle(g);
  while (g.over < 0) {
    const p = g.turn, open = isOpen(g);
    if (!open && Math.random() < (g.cup[p].length ? 0.4 : 0.3)) giveUp(g); else add(g, pick(g.hand[p]));
    settle(g);
  }
  return g.over;
}
// What player `me` does: a stone, or null to give up. `reads` false forgets everything but who is ahead now.
export function choose(g, me = g.turn, games = 260, reads = true) {
  const him = 1 - me, open = isOpen(g);
  let pool = reads ? possible(g, him) : ORDERS.filter((o) => { const x = sum(o.slice(g.from[him], g.order[him].length)); return !g.cup[him].length || x >= sum(g.cup[me]); });
  if (!pool.length) pool = ORDERS;
  const worlds = Array.from({ length: games }, () => pick(pool));
  let best = -1, move = null;
  for (const a of open ? g.hand[me] : [null, ...g.hand[me]]) {
    let v = 0;
    for (const o of worlds) {
      const t = copy(g); t.hand[him] = o.slice(g.order[him].length); t.cup[him] = o.slice(g.from[him], g.order[him].length);
      if (a === null) giveUp(t); else add(t, a);
      v += playOut(t) === me;
    }
    if (v > best) { best = v; move = a; }
  }
  return move;
}
