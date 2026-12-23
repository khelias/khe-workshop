import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { BOARD, cells, measure, nameSize, parseShelf } from '../src/shelf-layout.js';
import { bounds, parseStl } from '../src/stl.js';

const parts = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'parts');
const published = (id, name) => readFileSync(join(parts, id, 'published', name));
const box = (min, max) => ({ min, max });

test('every part has a place of its own, and a short last shelf is centred', () => {
  const places = cells(7, 5);
  assert.deepEqual(places.slice(0, 5).map(({ x }) => x), [-2, -1, 0, 1, 2]);
  assert.deepEqual(places.slice(5).map(({ x }) => x), [-0.5, 0.5]);
  assert.deepEqual([places[0].top, places[5].top], [1, 0]);
  assert.ok(Math.abs(places[0].floor - BOARD) < 1e-9);
  for (const columns of [2, 3, 5]) {
    for (let count = 1; count < 24; count += 1) assert.equal(new Set(cells(count, columns).map(({ x, top }) => `${x} ${top}`)).size, count);
  }
});

test('two lines of a name fit the board, and a wide place does not blow them up', () => {
  for (const place of [128, 145, 167, 200]) assert.ok(nameSize(place) * 1.1 * 2 <= place * BOARD + 1e-9);
  assert.equal(nameSize(400), 15);
});

test('a standing part is as high as its size, a flat one as wide, and one pulled apart shrinks to stay in view', () => {
  const egg = measure([{ box: box([-20, -20, 0], [20, 20, 25]) }, { box: box([-20, -20, 25], [20, 20, 50]), path: [[0, 0, 0, 0], [1, 0, 0, 150]] }], { size: 0.5 });
  assert.equal(egg.high, 0.5);
  assert.deepEqual(egg.middle, [0, 0, 25]);
  assert.deepEqual(egg.apartMiddle, [0, 0, 100]);
  assert.ok(egg.shrink < 0.5);
  const map = measure([{ box: box([0, 0, 0], [200, 100, 5]) }], { size: 0.8, lean: true });
  assert.deepEqual([map.longest, map.high, map.thick, map.shrink], [0.8, 0.4, 0.02, 1]);
});

test('a thing deeper than its shelf is drawn smaller, so it leaves its name in sight', () => {
  const game = [{ box: box([0, 0, 0], [200, 300, 100]) }];
  const deep = measure(game, { size: 0.9 });
  assert.ok(Math.abs(deep.wide * 1.5 - 0.95) < 1e-9);
  assert.ok(measure(game, { size: 0.9, turn: 0.3 }).wide < deep.wide);
  assert.equal(measure(game, { size: 0.6 }).wide, 0.6);
});

test('the cabinet data keeps the box of the STL it came from, with a unit normal at each corner', () => {
  const [bowl] = parseShelf(new Uint8Array(gunzipSync(published('yarn-bowl', 'shelf.bin.gz'))));
  const source = bounds(parseStl(new Uint8Array(published('yarn-bowl', 'yarn-bowl.stl'))).positions);
  for (const side of ['min', 'max']) for (let axis = 0; axis < 3; axis += 1) assert.ok(Math.abs(bowl.box[side][axis] - source[side][axis]) < 2.1, `${side} ${axis}`);
  for (let i = 0; i < bowl.normals.length; i += 3) assert.ok(Math.abs(Math.hypot(...bowl.normals.subarray(i, i + 3)) - 1) < 1e-4);
  assert.throws(() => parseShelf(new Uint8Array(200)), /not cabinet data/);
});
