import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { FULL, board, joined, meets, setOf } from '../src/khe-calendar-rules.js';

const part = join(import.meta.dirname, '..', '..', 'parts', 'khe-calendar');
const layout = Object.fromEntries([...readFileSync(join(part, 'layout.scad'), 'utf8').matchAll(/^(\w+) = (.*);$/gm)].map(([, name, list]) => [name, JSON.parse(list)]));
const counts = JSON.parse(readFileSync(join(part, 'counts.json'), 'utf8'));
const rules = board(layout);
const thursday = new Date(2026, 11, 24);
const covers = (open, laid) => laid.reduce((set, { way }) => { assert.ok(!meets(set, way.cells)); return joined(set, way.cells); }, setOf(open));

test('the open cells of a day are its weekday, date and month', () => {
  assert.deepEqual(rules.openOn(thursday), [layout.weekdays[3], layout.days[23], layout.months[11]]);
  assert.deepEqual(rules.openOn(new Date(2028, 1, 29)), [layout.weekdays[1], layout.days[28], layout.months[1]]);
});

test('25 days of a year have as many solutions as the model\'s own counts say', () => {
  for (let day = 1; day <= 365; day += 15) {
    const date = new Date(2027, 0, day);
    assert.equal(rules.count(rules.openOn(date)), counts[date.getMonth()][date.getDate() - 1][(date.getDay() + 6) % 7], String(date));
  }
});

test('each piece lies as the source draws it before it is turned or flipped', () => {
  for (const [k, cells] of layout.pieces.entries()) {
    const way = rules.ways[k].find((one) => !one.flip && !one.turn && String(one.cells) === String(setOf(cells)));
    assert.ok(Math.hypot(way.x - rules.homes[k][0], way.y - rules.homes[k][1]) < 1e-9);
  }
});

test('hints alone solve a day, one piece at a time', () => {
  const open = rules.openOn(thursday);
  const laid = [];
  while (laid.length < 9) laid.push(rules.hint(open, laid).lay);
  assert.deepEqual(covers(open, laid), [FULL, FULL]);
  assert.equal(new Set(laid.map(({ piece }) => piece)).size, 9);
});

test('a hint lifts the pieces from the last laid back to where the day can be solved', () => {
  const open = rules.openOn(thursday);
  const right = rules.solve(open, []);
  const wrong = [];
  for (const piece of [right[3].piece, right[5].piece]) {
    const covered = covers(open, [right[0], ...wrong]);
    wrong.push({ piece, way: rules.ways[piece].find((way) => !meets(way.cells, covered) && !right.some((one) => String(one.way.cells) === String(way.cells))) });
  }
  assert.deepEqual(rules.hint(open, [right[0], ...wrong]), { lift: wrong.map(({ piece }) => piece) });
});
