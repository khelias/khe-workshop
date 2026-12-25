import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { board, joined, meets, setOf } from '../src/khe-calendar-rules.js';

const read = (id, name) => readFileSync(join(import.meta.dirname, '..', '..', 'parts', id, name), 'utf8');
const version = (id) => {
  const layout = Object.fromEntries([...read(id, 'layout.scad').matchAll(/^(\w+) = (.*);$/gm)].map(([, name, list]) => [name, JSON.parse(list)]));
  return { layout, counts: JSON.parse(read(id, 'counts.json')), rules: board(layout) };
};
const { layout, counts, rules } = version('khe-calendar');
const first = version('khe-calendar-v1');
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

test('the first version has no weekday to leave open, and as many solutions as its counts say', () => {
  assert.deepEqual(first.rules.openOn(thursday), [first.layout.days[23], first.layout.months[11]]);
  for (let day = 1; day <= 365; day += 7) {
    const date = new Date(2027, 0, day);
    assert.equal(first.rules.count(first.rules.openOn(date)), first.counts[date.getMonth()][date.getDate() - 1], String(date));
  }
});

test('each piece lies as the source draws it before it is turned or flipped', () => {
  for (const one of [{ layout, rules }, first]) {
    for (const [k, cells] of one.layout.pieces.entries()) {
      const way = one.rules.ways[k].find(({ flip, turn, cells: under }) => !flip && !turn && String(under) === String(setOf(cells)));
      assert.ok(Math.hypot(way.x - one.rules.homes[k][0], way.y - one.rules.homes[k][1]) < 1e-9);
    }
  }
});

test('hints alone solve a day, one piece at a time', () => {
  for (const one of [{ layout, rules }, first]) {
    const open = one.rules.openOn(thursday);
    const laid = [];
    while (laid.length < one.layout.pieces.length) laid.push(one.rules.hint(open, laid).lay);
    assert.deepEqual(covers(open, laid), setOf(one.layout.cells.keys()));
    assert.equal(new Set(laid.map(({ piece }) => piece)).size, laid.length);
  }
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
