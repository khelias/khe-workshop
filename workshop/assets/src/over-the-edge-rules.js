// Whether a tower of Over the Edge stands. Its planks go from the bottom up, each `long` cm with its outer end `end` cm over
// the edge. A plank weighs as much as it is long, the lighthouse as much as 2 cm, on the top plank's outermost centimetre.
const LIGHTHOUSE = 2;
// A tower stands when the weight on every edge it rests on is this far inside it, in cm, as in parts/over-the-edge/tasks.py.
const SAFE = 0.2;
const HAIR = 1e-9;
// How far a plank may go on the page, inland and out to sea.
export const LEFT = -9;
export const RIGHT = 8;

// What rests on plank `i`'s underside: where its weight is, between which two ends it is held, and how far inside them.
export function joint(planks, i) {
  const top = planks.at(-1);
  let mass = LIGHTHOUSE;
  let moment = LIGHTHOUSE * (top.end - 0.5);
  for (const { long, end } of planks.slice(i)) { mass += long; moment += long * (end - long / 2); }
  const at = moment / mass;
  const own = planks[i];
  const under = i ? planks[i - 1] : { long: Infinity, end: 0 };
  const [from, to] = [Math.max(own.end - own.long, under.end - under.long), Math.min(own.end, under.end)];
  return { i, at, from, to, spare: Math.min(at - from, to - at) };
}

export const holds = ({ spare }) => spare >= SAFE - HAIR;

// What a tower that stands still lacks of its task, if anything: with another plank on top than the one named, it may reach past the aim.
export function lacks(planks, reached, { reach, on }) {
  if (reached < reach) return reached > 0 ? 'short' : 'dry';
  return on && planks.at(-1).long !== on ? 'top' : null;
}

// The tower's reach over the edge, and where it fails when it does not stand.
export function judge(planks) {
  const joints = planks.map((_, i) => joint(planks, i));
  const worst = joints.reduce((least, one) => (one.spare < least.spare ? one : least));
  return { stands: holds(worst), reach: planks.at(-1).end, worst };
}

// What it turned over: outward or not, where, and the plank whose end that is, or null for the edge of the cliff.
export function pivotOf(planks, { i, at, from, to }) {
  const outward = to - at < at - from;
  const x = outward ? to : from;
  const under = i ? planks[i - 1] : { long: null, end: 0 };
  const underEnd = outward ? under.end : i ? under.end - under.long : -Infinity;
  return { outward, x, plank: underEnd === x ? under.long : planks[i].long };
}
