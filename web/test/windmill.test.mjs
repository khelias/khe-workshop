import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Board, CRANK, Miller, NEAR, PEGS, at, deal } from '../src/windmill-rules.js';

const places = JSON.parse(readFileSync(new URL('../../parts/windmill/layouts.json', import.meta.url), 'utf8'));
const pegs = PEGS.map((_, i) => i);
const any = (list) => list[Math.floor(Math.random() * list.length)];
const apart = ([a, b], [c, d]) => Math.max(Math.abs(a - c), Math.abs(b - d), Math.abs(a + b - c - d));

// The slow truth: the ways of all gears that hang together with `from`, or null when two that touch would have to turn the same way.
function ways(on, from) {
  const way = new Map([[from, 0]]), open = [from];
  while (open.length) {
    const i = open.pop();
    for (const j of NEAR[i]) {
      if (!on.has(j)) continue;
      if (!way.has(j)) { way.set(j, 1 - way.get(i)); open.push(j); } else if (way.get(j) === way.get(i)) return null;
    }
  }
  return way;
}

test('which pegs are free, which way each gear turns and who wins agree with a slow look at the whole machine', () => {
  for (let game = 0; game < 120; game += 1) {
    const board = new Board(deal(places[game % 2 ? 3 : 5]), game % 3 % 2), on = new Set([CRANK, ...board.mills]);
    let last = -1;
    for (;;) {
      const free = board.left ? pegs.filter((i) => !on.has(i) && ways(new Set([...on, i]), i)) : [];
      assert.deepEqual(board.moves(), free);
      const machine = ways(on, CRANK);
      for (const i of pegs) assert.equal(board.spin(i), machine.get(i) ?? -1);
      const mills = [0, 1].map((way) => board.mills.filter((mill) => machine.get(mill) === way).length);
      assert.deepEqual(board.score(), mills);
      const most = mills.findIndex((count) => count > board.mills.length / 2);
      assert.equal(board.winner(), most);
      if (most >= 0) break;
      if (!free.length) { assert.equal(board.winner(true), mills[0] === mills[1] ? last : Number(mills[1] > mills[0])); break; }
      last = board.turn;
      const i = any(free);
      on.add(i);
      board.put(i);
      assert.equal(board.turn, 1 - last);
    }
  }
});

test('three gears that all touch would jam', () => {
  const board = new Board([at(3, 0), at(0, -3), at(-3, 2)]).put(at(1, 0));
  assert.equal(board.fits(at(0, 1)), false);
  assert.equal(board.fits(at(2, 0)), true);
  assert.equal(board.put(at(2, 0)).spin(at(3, 0)), 1, 'two gears between, so the mill turns against the crank');
});

test('the mills start where rule 1 lets them, turned and mirrored too', () => {
  assert.deepEqual(Object.keys(places), ['3', '5']);
  for (const [count, boards] of Object.entries(places)) {
    assert.ok(boards.length > 30);
    for (const board of boards) for (let turn = 0; turn < 4; turn += 1) {
      const mills = deal([board]).map((i) => PEGS[i]);
      assert.equal(mills.length, Number(count));
      mills.forEach((mill, i) => {
        assert.ok(mill && apart(mill, [0, 0]) > 2, 'out of the crank\'s reach');
        for (const other of mills.slice(0, i)) assert.ok(apart(mill, other) > 1, 'not side by side');
      });
    }
  }
});

test('the miller takes a mill that wins, on a board of his own, and beats one who plays anywhere', () => {
  const board = new Board([at(4, 0), at(-4, 0), at(0, 4)], 1);
  for (const [q, s] of [[1, 0], [2, 0], [3, 0], [-1, 0], [-2, 0]]) board.put(at(q, s));
  assert.deepEqual([board.turn, ...board.score()], [0, 1, 0]);
  const free = board.moves();
  assert.equal(board.copy().put(new Miller(board).look(400).move).winner(), 0);
  assert.deepEqual(board.moves(), free);

  let won = 0;
  for (let game = 0; game < 24; game += 1) {
    const played = new Board(deal(places[3]), game % 2);
    while (played.winner() < 0 && played.moves().length) played.put(played.turn ? any(played.moves()) : new Miller(played).look(150).move);
    won += played.winner(true) === 0;
  }
  assert.ok(won >= 18, `${won} of 24`);
});
