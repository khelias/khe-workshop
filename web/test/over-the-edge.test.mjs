import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LEFT, RIGHT, holds, joint, judge, lacks, pivotOf } from '../src/over-the-edge-rules.js';

const tasks = JSON.parse(readFileSync(new URL('../../parts/over-the-edge/tasks.json', import.meta.url), 'utf8'));
const tower = (pairs) => pairs.map(([long, end]) => ({ long, end }));

test('the answer of every task stands, uses its planks and reaches as far as it asks', () => {
  for (const { number, planks, on, reach, answer } of tasks) {
    const built = tower(answer);
    const { stands, reach: reached } = judge(built);
    assert.ok(stands, `task ${number} falls`);
    assert.equal(reached, reach, `task ${number}`);
    assert.deepEqual(built.map(({ long }) => long).sort(), [...planks].sort(), `task ${number}`);
    assert.ok(on === null || built.at(-1).long === on, `task ${number}`);
    for (const { long, end } of built) assert.ok(end - long >= LEFT && end <= RIGHT, `task ${number}: plank ${long} is out of the page's reach`);
  }
});

test('the page finds as many right towers as tasks.py', () => {
  // From the top down: what rests on a joint does not change with the planks below it.
  function count(planks, left) {
    let found = 0;
    const settles = (one, i) => holds(joint(one, i));
    if (!left.length) return settles(planks, 0) ? 1 : 0;
    for (const long of left) {
      const above = planks[0];
      for (let end = above.end - above.long + 1; end < above.end + long; end += 1) {
        const lower = [{ long, end }, ...planks];
        if (settles(lower, 1)) found += count(lower, left.filter((one) => one !== long));
      }
    }
    return found;
  }
  for (const { number, planks, on, reach, towers } of tasks) {
    const tops = on ? [on] : planks;
    const found = tops.reduce((sum, long) => sum + count([{ long, end: reach }], planks.filter((one) => one !== long)), 0);
    assert.equal(found, towers, `task ${number}`);
  }
});

test('a tower that stands with the wrong plank on top is told so, though it reaches past the aim', () => {
  const task = tasks.find(({ number }) => number === 7);
  const others = task.planks.filter((long) => long !== task.on);
  const wrong = tower([...others, task.on].reverse().map((long) => [long, task.reach + 1]));
  assert.equal(lacks(wrong, task.reach + 1, task), 'top');
  assert.equal(lacks(wrong, task.reach - 1, task), 'short');
  assert.equal(lacks(wrong, 0, task), 'dry');
  assert.equal(lacks(tower(task.answer), task.reach, task), null);
});

test('a tower that fails turns over the end where its weight is past what holds it', () => {
  const fails = (pairs) => { const planks = tower(pairs); const { stands, worst } = judge(planks); assert.ok(!stands); return pivotOf(planks, worst); };
  assert.deepEqual(fails([[5, 4], [4, 5]]), { outward: true, x: 0, plank: null }, 'over the edge of the cliff');
  assert.deepEqual(fails([[9, 0], [4, 4]]), { outward: true, x: 0, plank: 9 }, 'over the end of the plank under it');
  assert.deepEqual(fails([[4, 0], [9, -3]]), { outward: false, x: -4, plank: 4 }, 'backwards');
  assert.ok(judge(tower([[9, 0], [5, 0], [4, 0]])).stands, 'as a task begins');
});
