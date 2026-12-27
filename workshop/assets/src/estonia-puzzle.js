// The Estonia puzzle's page: Estonia comes apart and is put together again, with more loose pieces each round.
import { failed, fill, openBoard, play } from '/workshop/assets/src/game.js?v=95d1b35475';
import { FLIPPED, ROUNDS, TURNED, board as makeRules, looseIn } from '/workshop/assets/src/estonia-puzzle-rules.js?v=9cdd535890';
import { layingTable } from '/workshop/assets/src/laying.js?v=3f2bd6a102';
import { calm, wait } from '/workshop/assets/src/motion.js?v=93e2a34bd2';

const KEY = 'khe-estonia-puzzle';
const NEAR = 11; // mm, how far a dropped piece slides to a place it fits
const WHOLE = 1100; // ms that Estonia stands whole before a round

async function startGame(root) {
  const { text, shapes, layout } = JSON.parse(root.querySelector('[data-game-config]').textContent);
  const find = (name) => root.querySelector(`[data-game-${name}]`);
  const [canvas, over, number, status, back, next, again, flipIt, hintIt, go] = ['board', 'over', 'number', 'status', 'back', 'next', 'again', 'flip', 'hint', 'go'].map(find);
  // With nothing else to say it tells how to play, and once a piece lies how many are left.
  const say = (message, kind = '') => { status.textContent = message || quiet(); status.dataset.kind = message ? kind : 'quiet'; };
  function fail() { failed(root); say(text.failed); }

  // The rules are worked out while the scene and the shapes load, and the table both games share is asked for at once.
  const load = () => Promise.all([import('/workshop/assets/src/estonia-puzzle-scene.js?v=ebdc93fc6e'), import('/workshop/assets/src/laying-scene.js?v=658c25d71c')]).then(([own]) => own);
  const opening = openBoard(canvas, { shapes, fail, load, open: ({ makeBoard }, data) => makeBoard(canvas, data, { homes: rules.home.map(({ x, y }) => [x, y]), turns: rules.turns }) });
  const rules = makeRules(layout);
  let round = 0, game = 0; // a game begun again has other loose pieces
  let watching = false; // while Estonia stands whole before a round
  const scene = await opening;
  if (!scene) return;

  const table = layingTable({ canvas, over, scene, rules, text, near: NEAR, closed: () => 0n,
    say, changed, save, full, locked: () => watching || table.whole(), poked: scene.beat });

  function quiet() {
    const left = table.pieces.filter(({ way }) => !way).length;
    if (watching) return text.watch;
    if (!left) return '';
    if (table.laid.length) return left === 1 ? text.left_one : fill(text.left, { n: left });
    if (round < TURNED) return text.how;
    return round < FLIPPED ? text.how_turn : text.how_flip;
  }
  function changed() {
    const whole = !watching && table.whole();
    for (const button of [again, hintIt]) { button.hidden = whole; button.disabled = watching; }
    flipIt.hidden = whole || round < FLIPPED;
    flipIt.disabled = watching || table.chosen < 0;
    go.hidden = !whole;
    go.textContent = round + 1 < ROUNDS.length ? text.go : text.go_first;
    [back.disabled, next.disabled] = [round === 0, round === ROUNDS.length - 1];
    if (!whole && !watching && table.laid.length && !table.lift.length && rules.stuck(table.pieces)) say(text.stuck);
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ round, game, laid: table.kept() })); } catch { /* private window */ }
  }
  async function full(moved) {
    const pieces = table.pieces;
    await moved;
    if (pieces !== table.pieces || !table.whole()) return;
    done();
    await scene.cheer();
    scene.beat();
  }
  function done() {
    scene.whole(true);
    table.draw();
    say(round + 1 < ROUNDS.length ? text.solved : text.solved_all, 'lit');
  }

  // Lays the table for a round. Unless some pieces of it lie already, Estonia is seen whole first, and then the loose ones hop out.
  async function open(to, laid = []) {
    round = to;
    const pieces = rules.deal(round, game), loose = looseIn(round, game);
    number.textContent = fill(text.number, { n: round + 1, all: ROUNDS.length });
    scene.whole(false);
    table.set(pieces, laid);
    scene.round(loose);
    watching = !table.laid.length;
    for (const k of pieces.keys()) scene.put(k, watching ? { ...pieces[k], flip: 0, turn: 0, way: rules.home[k] } : pieces[k], 0);
    if (table.whole()) { done(); return; }
    say('');
    table.draw();
    if (!watching) return;
    save();
    // Motions stand still while the board is off the screen; without them it is looked at again and again.
    if (calm.matches) do await wait(WHOLE); while (scene.motion.away && pieces === table.pieces);
    else await scene.motion.move('watch', WHOLE, () => {});
    if (pieces !== table.pieces) return;
    watching = false;
    for (const [i, k] of loose.entries()) scene.put(k, pieces[k], 620, 38, i * 130);
    say('');
    table.draw();
  }

  back.addEventListener('click', () => open(round - 1));
  next.addEventListener('click', () => open(round + 1));
  again.addEventListener('click', () => open(round));
  flipIt.addEventListener('click', () => { if (table.chosen >= 0) table.twist(table.chosen, { flip: 1 }); });
  hintIt.addEventListener('click', () => table.hint(rules.hint(table.pieces)));
  go.addEventListener('click', () => {
    const last = round + 1 === ROUNDS.length;
    if (last) game += 1;
    open(last ? 0 : round + 1);
  });

  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private window */ }
  game = Number.isInteger(kept.game) && kept.game > 0 ? kept.game : 0;
  open(Number.isInteger(kept.round) && ROUNDS[kept.round] ? kept.round : 0, Array.isArray(kept.laid) ? kept.laid : []);
  root.dataset.ready = '';
}

play(startGame);
