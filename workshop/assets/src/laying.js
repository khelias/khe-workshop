// Laying pieces on a board, as a game on a part's page plays it: they are dragged with a finger or the mouse and turned by a tap, and
// each is a button too, for the keyboard. Which pieces and places there are, and what it means, is the game's.
import { fill } from '/workshop/assets/src/game.js?v=95d1b35475';

const STILL = 7; // px, how far a tap may move

// `rules` has the `ways` each piece lies, with `meets` and `joined` for their sets of cells, and `turns`, how many ways round there are;
// `closed()` is the set no piece may cover and `near` how far, in mm, a dropped piece slides to a place it fits. While the board is
// `locked()` a tap only calls `poked`. `changed` runs whenever the table is drawn anew, `save` after a piece was laid or taken off, and
// `full` once every piece lies, with the last one's way there.
export function layingTable({ canvas, over, scene, rules, text, near, closed, say, changed, save, full, locked = () => false, poked = () => {} }) {
  const table = { pieces: [], laid: [], chosen: -1, lift: [], set, kept, whole, lay, twist, hint, draw };
  let drag = null;

  const taken = (but) => table.pieces.reduce((set, { way }, k) => (way && k !== but ? rules.joined(set, way.cells) : set), closed());
  // The free places for piece k as it is turned, and the nearest of them within reach.
  function free(k) {
    const { flip, turn } = table.pieces[k], covered = taken(k);
    return rules.ways[k].filter((way) => way.flip === flip && way.turn === turn && !rules.meets(way.cells, covered));
  }
  function nearest(k, x, y) {
    let best = null, least = near;
    for (const way of free(k)) {
      const far = Math.hypot(way.x - x, way.y - y);
      if (far < least) { best = way; least = far; }
    }
    return best;
  }

  const buttons = rules.ways.map((_, k) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'game__piece' });
    button.addEventListener('focus', () => { table.chosen = k; draw(); });
    button.addEventListener('click', () => { if (drag) return; if (locked()) poked(); else if (table.pieces[k].way) lay(k, null); else step(k, 1, 0); });
    button.addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || locked()) return;
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [];
      const key = event.key.toLowerCase();
      if (dx !== undefined && !drag) step(k, dx, dy); else if (key === 'r') twist(k, { turn: rules.turns - 1 }); else if (key === 'f') twist(k, { flip: 1 }); else return;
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
    for (const [k, button] of buttons.entries()) {
      button.setAttribute('aria-label', fill(table.pieces[k].way ? text.piece_laid : text.piece, { n: k + 1 }));
      button.hidden = Boolean(table.pieces[k].fixed);
    }
    scene.tint(table.lift, table.chosen);
    changed();
  }
  function whole() { return table.pieces.every((piece) => piece.way); }
  // Lays the table anew: each piece its `flip` and `turn`, and its `way` if it is `fixed` to the board. `laid` is what `kept` gave
  // earlier; what no longer fits stays off.
  function set(pieces, laid = []) {
    scene.drop();
    drag = null;
    Object.assign(table, { pieces, laid: [], chosen: -1, lift: [] });
    for (const one of laid) {
      const [k, i] = Array.isArray(one) ? one : [], way = Number.isInteger(k) && rules.ways[k]?.[i];
      if (!way || pieces[k].way || rules.meets(way.cells, taken())) continue;
      pieces[k] = laidOn(way);
      table.laid.push(k);
    }
  }
  function kept() { return table.laid.map((k) => [k, rules.ways[k].indexOf(table.pieces[k].way)]); }
  const laidOn = (way) => ({ flip: way.flip, turn: way.turn, way });

  // Lays piece k on `way`, or puts it back on the table.
  function lay(k, way) {
    table.laid = table.laid.filter((other) => other !== k);
    table.pieces[k] = way ? laidOn(way) : { ...table.pieces[k], way: null };
    if (way) table.laid.push(k);
    table.lift = table.lift.filter((other) => other !== k);
    const moved = scene.put(k, table.pieces[k]);
    say('');
    save();
    draw();
    if (whole()) full(moved);
  }
  // Does what a hint says: shows the pieces to `lift`, or lays one.
  function hint({ lift, lay: next }) {
    if (drag) return; // the piece may be in the hand
    if (lift) {
      table.lift = lift;
      say(lift.length === 1 ? text.lift_one : text.lift);
      draw();
    } else {
      table.chosen = next.piece;
      lay(next.piece, next.way);
    }
  }
  // Turned or flipped where it is; if it no longer fits there, it goes back to the table.
  function twist(k, { turn = 0, flip = 0 }) {
    const piece = table.pieces[k], { way } = piece;
    // Seen from above, a flipped piece turns the same way round as another.
    table.pieces[k] = { ...piece, turn: (flip ? rules.turns - piece.turn : piece.turn + turn) % rules.turns, flip: piece.flip ^ flip };
    if (drag?.k === k && drag.moved) { scene.twist(table.pieces[k]); return; }
    lay(k, way ? nearest(k, way.x, way.y) : null);
  }
  // By the keyboard a piece goes from one free place to the next: along its row and then to the next one, or a row up or down.
  function step(k, dx, dy) {
    const { way } = table.pieces[k];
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

  // Pointers. A touch that starts on a piece holds it, and any other scrolls the page.
  const point = ({ clientX, clientY }) => { const box = canvas.getBoundingClientRect(); return [clientX - box.left, clientY - box.top]; };
  canvas.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1 && !locked() && scene.pieceAt(...point(event.touches[0]), 14) >= 0) event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('click', () => { if (locked()) poked(); });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button || drag || locked()) return;
    const finger = event.pointerType !== 'mouse';
    const k = scene.pieceAt(...point(event), finger ? 14 : 5);
    if (k < 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    over.dataset.pointer = ''; // no focus frame for a finger or the mouse
    buttons[k].focus({ preventScroll: true });
    table.chosen = k; // the button may have had the focus already
    draw();
    drag = { k, id: event.pointerId, start: point(event), finger, moved: false, before: table.pieces[k] };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) { if (event.pointerType === 'mouse') canvas.style.cursor = locked() || scene.pieceAt(...point(event), 5) < 0 ? '' : 'grab'; return; }
    if (drag.id !== event.pointerId) return;
    const { k, start, finger } = drag, [x, y] = point(event);
    if (!drag.moved) {
      if (Math.hypot(x - start[0], y - start[1]) < STILL) return;
      drag.moved = true;
      canvas.style.cursor = 'grabbing';
      say('');
      scene.take(k, table.pieces[k], ...start, finger);
    }
    drag.at = scene.carry(x, y);
    scene.show(k, drag.at && nearest(k, ...drag.at));
  });
  function letGo(event) {
    if (drag?.id !== event.pointerId) return;
    const { k, moved, at, before } = drag;
    drag = null;
    canvas.style.cursor = '';
    if (!moved) { if (event.type === 'pointerup') twist(k, { turn: rules.turns - 1 }); return; }
    scene.drop();
    if (event.type === 'pointerup') { lay(k, at && nearest(k, ...at)); return; }
    // Taken from the finger, by a pinch or the system: the piece goes back to where it was.
    table.pieces[k] = before;
    scene.put(k, before);
  }
  for (const kind of ['pointerup', 'pointercancel']) canvas.addEventListener(kind, letGo);

  return table;
}
