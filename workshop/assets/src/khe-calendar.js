// The KHE calendar's page, of either version: the pieces cover all but the day's own cells.
import { failed, fill, openBoard, play } from '/workshop/assets/src/game.js?v=339767be11';
import { board as makeRules, setOf } from '/workshop/assets/src/khe-calendar-rules.js?v=ead6d34b64';
import { layingTable } from '/workshop/assets/src/laying.js?v=a69a0cf277';

const KEPT = 10; // days whose pieces are remembered
const NEAR = 13; // mm, how far a dropped piece slides to a place it fits
const nameOf = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const today = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); };

async function startGame(root) {
  // `id` is the version's: how it looks, and where the browser keeps its days.
  const { id, text, lang, shapes, layout } = JSON.parse(root.querySelector('[data-game-config]').textContent);
  const find = (name) => root.querySelector(`[data-game-${name}]`);
  const [canvas, over, title, status, flipIt, hintIt, clear, now] = ['board', 'over', 'date', 'status', 'flip', 'hint', 'clear', 'today'].map(find);
  const load = () => { try { return JSON.parse(localStorage.getItem(id)) ?? {}; } catch { return {}; } };
  // With nothing to say it tells how to play.
  const say = (message, kind = '') => { status.textContent = message || text.how; status.dataset.kind = message ? kind : 'quiet'; };
  function fail() { failed(root); say(text.failed); }

  // The rules are worked out while the scene and the shapes load.
  const opening = openBoard(canvas, { shapes, fail, load: () => import('/workshop/assets/src/khe-calendar-scene.js?v=3309c16e9c'),
    open: ({ makeBoard }, data) => makeBoard(canvas, data, { id, lang, homes: rules.homes, turns: rules.turns, middles: rules.middles }) });
  const rules = makeRules(layout);
  const scene = await opening;
  if (!scene) return;

  let date = today();
  let current = nameOf(date); // the day that `today` was when last looked at
  let open = []; // the day's own cells

  const table = layingTable({ canvas, over, scene, rules, text, near: NEAR, closed: () => setOf(open), say, changed, save, full: finish });

  function changed() {
    hintIt.disabled = table.whole();
    flipIt.disabled = table.chosen < 0;
    clear.disabled = !table.laid.length;
    now.disabled = nameOf(date) === nameOf(today());
  }
  function save() {
    const kept = load();
    const name = nameOf(date);
    delete kept[name];
    if (table.laid.length) kept[name] = table.kept();
    const last = Object.entries(kept).slice(-KEPT);
    try { if (last.length) localStorage.setItem(id, JSON.stringify(Object.fromEntries(last))); else localStorage.removeItem(id); } catch { /* private window */ }
  }

  async function finish(moved) {
    const mine = date;
    await moved; // counting may take a slow phone a moment, so the piece lands first
    if (mine !== date || !table.whole()) return;
    const n = rules.count(open);
    say(n === 1 ? text.solved_one : fill(text.solved, { n }), 'lit');
    scene.cheer();
  }

  function openDay(day) {
    date = day;
    open = rules.openOn(date);
    // They wait turned some other way each day.
    const seed = date.getDate() + date.getMonth() * 3;
    table.set(rules.homes.map((_, k) => ({ flip: (seed >> (k % 3)) + k & 1, turn: (seed + k * 5) % 6, way: null })), load()[nameOf(date)]);
    title.textContent = fill(text.date, { weekday: text.weekdays[(date.getDay() + 6) % 7], day: date.getDate(), month: text.months[date.getMonth()] });
    scene.open(open, layout.cells);
    for (const [k, piece] of table.pieces.entries()) scene.put(k, piece, root.dataset.ready === undefined ? 0 : 320);
    say('');
    table.draw();
  }
  const other = (by) => () => openDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + by, 12));

  flipIt.addEventListener('click', () => { if (table.chosen >= 0) table.twist(table.chosen, { flip: 1 }); });
  clear.addEventListener('click', () => { for (const k of [...table.laid]) table.lay(k, null); });
  hintIt.addEventListener('click', () => table.hint(rules.hint(open, table.laid.map((piece) => ({ piece, way: table.pieces[piece].way })))));
  find('back').addEventListener('click', other(-1));
  find('next').addEventListener('click', other(1));
  now.addEventListener('click', () => openDay(today()));

  // A page left open overnight goes on to the new day.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const late = today(), left = nameOf(date) === current;
    if (nameOf(late) === current) return;
    current = nameOf(late);
    if (left) openDay(late); else table.draw();
  });

  openDay(date);
  root.dataset.ready = '';
}

play(startGame);
