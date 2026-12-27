import assert from 'node:assert/strict';
import test from 'node:test';
import { FLIPPED, HEART, ROUNDS, board } from '../src/estonia-puzzle-rules.js';
import { read, scadLists } from './scad-lists.mjs';

const layout = scadLists('estonia-puzzle'), rules = board(layout);
const deals = ROUNDS.flatMap((sets, round) => sets.map((_, game) => ({ round, game, pieces: rules.deal(round, game) })));

test('each piece lies at home as the source draws it', () => {
  const { cell } = read('estonia-puzzle', 'estonia-puzzle.scad').match(/^cell = (?<cell>[\d.]+);/m).groups;
  const all = [...layout.pieces, layout.heart].flat(), middle = (list, axis) => { const line = list.map((one) => one[axis]); return (Math.min(...line) + Math.max(...line) + 1) / 2; };
  for (const [k, list] of [...layout.pieces, layout.heart].entries()) {
    const { x, y } = rules.home[k];
    assert.ok(Math.hypot(x - (middle(list, 0) - middle(all, 0)) * cell, y - (middle(list, 1) - middle(all, 1)) * cell) < 1e-9, String(k));
  }
});

test('the rounds loosen more and more, the heart always, until every piece is loose', () => {
  assert.deepEqual(ROUNDS.map((sets) => new Set(sets.map((set) => set.length)).size), ROUNDS.map(() => 1));
  assert.deepEqual(ROUNDS.map(([set]) => set.length), [3, 3, 4, 4, 5, 6, 9]);
  for (const set of ROUNDS.flat()) assert.ok(set.includes(HEART) && new Set(set).size === set.length, String(set));
});

test('the first round is only dragged, the next ones turned too, and the later ones flipped', () => {
  for (const { round, pieces } of deals) {
    const loose = pieces.filter(({ fixed }) => !fixed);
    assert.ok(loose.every(({ way }) => way === null) && pieces.every(({ fixed, way }, k) => !fixed || way === rules.home[k]));
    assert.equal(loose.some(({ turn }) => turn), round > 0, `round ${round}`);
    // Not the heart or an island, which look the same flipped.
    assert.equal(pieces.slice(0, 6).some(({ flip }) => flip), round >= FLIPPED, `round ${round}`);
  }
});

test('hints alone solve every round, and the heart goes last', () => {
  for (const { pieces } of deals) {
    let last;
    while (pieces.some(({ way }) => !way)) {
      const { lay } = rules.hint(pieces);
      assert.ok(pieces.every(({ way }) => !way || !rules.meets(way.cells, lay.way.cells)));
      pieces[last = lay.piece] = { way: lay.way };
    }
    assert.equal(last, HEART);
  }
});

test('a piece is right on its own cells however it is turned, and wrong anywhere else', () => {
  const pieces = rules.deal(0, 0), other = rules.ways[HEART].filter(({ cells }) => cells === rules.home[HEART].cells);
  assert.equal(other.length, 2, 'the heart flipped looks the same');
  for (const way of other) assert.notEqual(rules.hint(pieces.with(HEART, { way })).lay?.piece, HEART);
  const wrong = rules.ways[HEART].find(({ cells }) => cells !== rules.home[HEART].cells);
  assert.deepEqual(rules.hint(pieces.with(HEART, { way: wrong })), { lift: [HEART] });
});

test('the board is stuck once no piece that waits fits any more', () => {
  const pieces = rules.deal(6, 0);
  assert.equal(rules.stuck(pieces), false);
  assert.equal(rules.stuck(pieces.map((_, k) => ({ way: rules.home[k] }))), false, 'nothing waits');
  // The heart loose with Hiiumaa's place taken is not stuck, but with a cell of its own covered it is.
  const one = rules.deal(0, 0).map((piece, k) => (k === HEART ? piece : { way: rules.home[k] }));
  assert.equal(rules.stuck(one), false);
  assert.equal(rules.stuck(one.with(0, { way: { cells: rules.home[0].cells | rules.home[HEART].cells } })), true);
});
