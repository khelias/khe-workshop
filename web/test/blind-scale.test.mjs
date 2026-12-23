import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CUP, STONES, WIN, add, canAdd, choose, giveUp, newGame, possible, range, sum, tilt } from '../src/blind-scale-rules.js';

const lay = (game, ...stones) => { for (const stone of stones) add(game, stone); return game; };

test('the turn passes when the cup goes down, and stays while it is up or the scale is level', () => {
  const game = lay(newGame(0), 5);
  assert.deepEqual([game.turn, tilt(game)], [1, 1]);
  add(game, 3);
  assert.equal(game.turn, 1, 'the cup is still up');
  add(game, 4);
  assert.deepEqual([game.turn, tilt(game)], [0, -1]);
  assert.deepEqual([lay(newGame(0), 5, 5).turn, tilt(lay(newGame(0), 5, 5))], [1, 0], 'level is no win yet');
});

test('a round given away takes its stones out, and its loser starts the next', () => {
  const game = lay(newGame(0), 5, 9);
  giveUp(game);
  assert.deepEqual([game.won, game.turn, game.cup, game.hand[0].includes(5), game.hand[1].includes(9)], [[0, 1], 0, [[], []], false, false]);
});

test('three rounds win, and out of stones the more rounds or else the last one', () => {
  const three = newGame(0);
  for (let i = 0; i < WIN; i += 1) giveUp(three);
  assert.equal(three.over, 1);
  const tie = { ...newGame(0), hand: [[], []], won: [1, 0], turn: 0 };
  giveUp(tie);
  assert.deepEqual([tie.won, tie.over], [[1, 1], 1]);
  const more = { ...newGame(0), hand: [[], []], won: [2, 0], turn: 0 };
  giveUp(more);
  assert.deepEqual([more.won, more.over], [[2, 1], 0]);
});

test('a round given away says how many stones each had when it began', () => {
  const game = newGame(0);
  const rounds = [[7, 8, 6, 7, 5, 9, 3], [9], [3, 8, 6, 4], [4], []].map((stones) => giveUp(lay(game, ...stones)));
  assert.deepEqual([game.won, game.over], [[2, 3], 1]);
  assert.deepEqual(rounds.map(({ held }) => held), [[7, 7], [3, 4], [2, 4], [0, 2], [0, 1]]);
});

test('a full cup takes no more, nor does a hand without stones', () => {
  assert.ok(!canAdd({ ...newGame(0), cup: [Array(CUP).fill(3), []] }, 0));
  assert.ok(!canAdd({ ...newGame(0), hand: [[], STONES] }, 0));
});

test('the hint never leaves out what the owl holds, and the one who reads the scale wins more', () => {
  let wins = 0;
  const games = 120;
  for (let i = 0; i < games; i += 1) {
    const game = newGame(i & 1);
    const reader = (i >> 1) & 1;
    while (game.over < 0) {
      const p = game.turn;
      const stone = canAdd(game, p) ? choose(game, p, 60, p === reader) : null;
      if (stone === null) giveUp(game); else { assert.ok(game.hand[p].includes(stone)); add(game, stone); }
      for (const q of [0, 1]) {
        const [least, most] = range(game, q);
        const held = sum(game.cup[q]);
        assert.ok(least <= held && held <= most, `${held} g is outside ${least} to ${most}`);
        assert.ok(possible(game, q).some((order) => order.slice(0, game.order[q].length).join() === game.order[q].join()));
        assert.deepEqual([...game.hand[q], ...game.order[q]].sort(), STONES);
      }
    }
    wins += game.over === reader;
  }
  // About 60 % of the games; fewer than 40 % would come once in some hundred thousand runs.
  assert.ok(wins > games * 0.4, `${wins} of ${games}`);
});
