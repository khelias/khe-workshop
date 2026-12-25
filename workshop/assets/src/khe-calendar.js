// The KHE calendar's page: nine pieces cover all but the day's weekday, date and month. Pieces are dragged with a finger or the
// mouse and turned by a tap; each is a button too, for the keyboard.
import { fill, openBoard, stayAtGame } from '/workshop/assets/src/game.js?v=98f96c6ed6';
import { board as makeRules, joined, meets, setOf } from '/workshop/assets/src/khe-calendar-rules.js?v=ace3ff7d0f';

const KEY = 'khe-calendar';
const KEPT = 10; // days whose pieces are remembered
const NEAR = 13; // mm, how far a dropped piece slides to a place it fits
const STILL = 7; // px, how far a tap may move
const nameOf = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const today = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); };

function load() { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } }

async function startGame(root) {
  const { text, lang, shapes, layout } = JSON.parse(root.querySelector('[data-game-config]').textContent);
  const find = (name) => root.querySelector(`[data-game-${name}]`);
  const [canvas, over, title, status, flipIt, hintIt, clear, now] = ['board', 'over', 'date', 'status', 'flip', 'hint', 'clear', 'today'].map(find);
  // With nothing to say it tells how to play.
  const say = (message, kind = '') => { status.textContent = message || text.how; status.dataset.kind = message ? kind : 'quiet'; };
  function fail() { root.dataset.failed = ''; say(text.failed); }

  // The rules are worked out while the scene and the shapes load.
  const opening = openBoard(canvas, { shapes, fail, load: () => import('/workshop/assets/src/khe-calendar-scene.js?v=f3602cfee9'),
    open: ({ makeBoard }, data) => makeBoard(canvas, data, { lang, homes: rules.homes, middles: rules.middles }) });
  const rules = makeRules(layout);
  const scene = await opening;
  if (!scene) return;

  let date = today();
  let current = nameOf(date); // the day that `today` was when last looked at
  let open = []; // the day's three cells
  let pieces = []; // each its flip and turn, and its `way` when it lies on the board
  let laid = []; // the pieces on the board, in the order they were laid
  let chosen = -1;
  let lift = []; // what the hint asked to take off
  let drag = null;

  const onBoard = () => laid.map((piece) => ({ piece, way: pieces[piece].way }));
  const taken = (but) => laid.reduce((set, k) => (k === but ? set : joined(set, pieces[k].way.cells)), setOf(open));
  // The free places for piece k as it is turned, and the nearest of them within reach.
  function free(k) {
    const { flip, turn } = pieces[k], covered = taken(k);
    return rules.ways[k].filter((way) => way.flip === flip && way.turn === turn && !meets(way.cells, covered));
  }
  function nearest(k, x, y) {
    let best = null, least = NEAR;
    for (const way of free(k)) {
      const far = Math.hypot(way.x - x, way.y - y);
      if (far < least) { best = way; least = far; }
    }
    return best;
  }
  const laidOn = (way) => ({ flip: way.flip, turn: way.turn, way });

  const buttons = rules.homes.map((_, k) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'game__piece' });
    button.addEventListener('focus', () => { chosen = k; draw(); });
    button.addEventListener('click', () => { if (pieces[k].way) lay(k, null); else step(k, 1, 0); });
    button.addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [];
      const key = event.key.toLowerCase();
      if (dx !== undefined && !drag) step(k, dx, dy); else if (key === 'r') twist(k, { turn: 5 }); else if (key === 'f') twist(k, { flip: 1 }); else return;
      event.preventDefault();
    });
    over.append(button);
    return button;
  });
  document.addEventListener('keydown', () => { delete over.dataset.pointer; });
  scene.onLayout = (k) => {
    const [left, top, right, bottom] = scene.box(k);
    Object.assign(buttons[k].style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
  };

  function draw() {
    hintIt.disabled = laid.length === pieces.length;
    for (const [k, button] of buttons.entries()) button.setAttribute('aria-label', fill(pieces[k].way ? text.piece_laid : text.piece, { n: k + 1 }));
    flipIt.disabled = chosen < 0;
    clear.disabled = !laid.length;
    now.disabled = nameOf(date) === nameOf(today());
    scene.tint(lift, chosen);
  }
  function save() {
    const kept = load();
    const name = nameOf(date);
    delete kept[name];
    if (laid.length) kept[name] = laid.map((k) => [k, rules.ways[k].indexOf(pieces[k].way)]);
    const last = Object.entries(kept).slice(-KEPT);
    try { if (last.length) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(last))); else localStorage.removeItem(KEY); } catch { /* private window */ }
  }

  // Lays piece k on `way`, or puts it back on the table.
  function lay(k, way) {
    laid = laid.filter((other) => other !== k);
    pieces[k] = way ? laidOn(way) : { ...pieces[k], way: null };
    if (way) laid.push(k);
    lift = lift.filter((other) => other !== k);
    const moved = scene.put(k, pieces[k]);
    say('');
    save();
    draw();
    if (laid.length === pieces.length) finish(moved);
  }
  async function finish(moved) {
    const mine = date;
    await moved; // counting may take a slow phone a moment, so the piece lands first
    if (mine !== date || laid.length < pieces.length) return;
    const n = rules.count(open);
    say(n === 1 ? text.solved_one : fill(text.solved, { n }), 'lit');
    scene.cheer();
  }
  // Turned or flipped where it is; if it no longer fits there, it goes back to the table.
  function twist(k, { turn = 0, flip = 0 }) {
    const { way } = pieces[k];
    // Seen from above, a flipped piece turns the same way round as another.
    pieces[k] = { ...pieces[k], turn: flip ? (6 - pieces[k].turn) % 6 : (pieces[k].turn + turn) % 6, flip: pieces[k].flip ^ flip };
    if (drag?.k === k && drag.moved) { scene.twist(pieces[k]); return; }
    lay(k, way ? nearest(k, way.x, way.y) : null);
  }
  // By the keyboard a piece goes from one free place to the next: along its row and then to the next one, or a row up or down.
  function step(k, dx, dy) {
    const { way } = pieces[k];
    const places = free(k).sort((a, b) => (Math.abs(a.y - b.y) > 1 ? b.y - a.y : a.x - b.x));
    if (!places.length) { say(text.no_room); return; }
    if (!way) { lay(k, places[0]); return; }
    let next = places[(places.indexOf(way) + dx + places.length) % places.length];
    if (dy) {
      const rows = places.filter((other) => (other.y - way.y) * dy > 1);
      next = rows.sort((a, b) => Math.hypot(a.x - way.x, (a.y - way.y) * 3) - Math.hypot(b.x - way.x, (b.y - way.y) * 3))[0];
    }
    if (next && next !== way) lay(k, next);
  }

  function openDay(day) {
    date = day;
    open = rules.openOn(date);
    chosen = -1;
    lift = [];
    laid = [];
    // They wait turned some other way each day.
    const seed = date.getDate() + date.getMonth() * 3;
    pieces = rules.homes.map((_, k) => ({ flip: (seed >> (k % 3)) + k & 1, turn: (seed + k * 5) % 6, way: null }));
    for (const [k, i] of load()[nameOf(date)] ?? []) {
      const way = rules.ways[k]?.[i];
      if (!way || laid.includes(k) || meets(way.cells, taken())) continue;
      pieces[k] = laidOn(way);
      laid.push(k);
    }
    title.textContent = fill(text.date, { weekday: text.weekdays[(date.getDay() + 6) % 7], day: date.getDate(), month: text.months[date.getMonth()] });
    scene.open(open, layout.cells);
    for (const [k, piece] of pieces.entries()) scene.put(k, piece, root.dataset.ready === undefined ? 0 : 320);
    say('');
    draw();
  }
  const other = (by) => () => openDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + by, 12));

  // Pointers. A touch that starts on a piece holds it, and any other scrolls the page.
  const point = ({ clientX, clientY }) => { const box = canvas.getBoundingClientRect(); return [clientX - box.left, clientY - box.top]; };
  canvas.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1 && scene.pieceAt(...point(event.touches[0]), 14) >= 0) event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button || drag) return;
    const finger = event.pointerType !== 'mouse';
    const k = scene.pieceAt(...point(event), finger ? 14 : 5);
    if (k < 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    over.dataset.pointer = ''; // no focus frame for a finger or the mouse
    buttons[k].focus({ preventScroll: true });
    chosen = k; // the button may have had the focus already
    draw();
    drag = { k, id: event.pointerId, start: point(event), finger, moved: false, before: pieces[k] };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) { if (event.pointerType === 'mouse') canvas.style.cursor = scene.pieceAt(...point(event), 5) < 0 ? '' : 'grab'; return; }
    if (drag.id !== event.pointerId) return;
    const { k, start, finger } = drag, [x, y] = point(event);
    if (!drag.moved) {
      if (Math.hypot(x - start[0], y - start[1]) < STILL) return;
      drag.moved = true;
      canvas.style.cursor = 'grabbing';
      say('');
      scene.take(k, pieces[k], ...start, finger);
    }
    drag.at = scene.carry(x, y);
    scene.show(k, drag.at && nearest(k, ...drag.at));
  });
  function letGo(event) {
    if (drag?.id !== event.pointerId) return;
    const { k, moved, at, before } = drag;
    drag = null;
    canvas.style.cursor = '';
    if (!moved) { if (event.type === 'pointerup') twist(k, { turn: 5 }); return; }
    scene.drop();
    if (event.type === 'pointerup') { lay(k, at && nearest(k, ...at)); return; }
    // Taken from the finger, by a pinch or the system: the piece goes back to where it was.
    pieces[k] = before;
    scene.put(k, before);
  }
  for (const kind of ['pointerup', 'pointercancel']) canvas.addEventListener(kind, letGo);

  flipIt.addEventListener('click', () => { if (chosen >= 0) twist(chosen, { flip: 1 }); });
  clear.addEventListener('click', () => { for (const k of [...laid]) lay(k, null); });
  hintIt.addEventListener('click', () => {
    const next = rules.hint(open, onBoard());
    if (next.lift) {
      lift = next.lift;
      say(lift.length === 1 ? text.lift_one : text.lift);
      draw();
    } else {
      chosen = next.lay.piece;
      lay(next.lay.piece, next.lay.way);
    }
  });
  find('back').addEventListener('click', other(-1));
  find('next').addEventListener('click', other(1));
  now.addEventListener('click', () => openDay(today()));

  // A page left open overnight goes on to the new day.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const late = today(), left = nameOf(date) === current;
    if (nameOf(late) === current) return;
    current = nameOf(late);
    if (left) openDay(late); else draw();
  });

  openDay(date);
  root.dataset.ready = '';
}

for (const root of document.querySelectorAll('[data-game]')) { stayAtGame(root); startGame(root); }
