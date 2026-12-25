// Windmill's page: a game against the miller or for two at one screen. Player 0's mills turn with the crank; against the miller that is
// the reader.
import { fill, make, openBoard, showRules, stayAtGame } from '/workshop/assets/src/game.js?v=98f96c6ed6';
import { calm } from '/workshop/assets/src/motion.js?v=f8792ab88b';
import { Board, CRANK, Miller, deal } from '/workshop/assets/src/windmill-rules.js?v=36010ad194';

const LOOKS = [40, 220, 6000]; // how many games the miller plays on in his head, by his strength

async function startGame(root) {
  const { text, shapes, model, places } = JSON.parse(root.querySelector('[data-game-config]').textContent);
  const [canvas, panel, words, status, back, anew] = ['board', 'panel', 'words', 'status', 'undo', 'new'].map((name) => root.querySelector(`[data-game-${name}]`));
  const starts = [...root.querySelectorAll('[data-game-start]')], sides = [...root.querySelectorAll('[data-game-side]')];
  const say = (message) => { status.textContent = message; };
  const picked = (name) => Number(root.querySelector(`[data-game-${name}]:checked`).value);

  const scene = await openBoard(canvas, { shapes, fail: () => showRules(root, text.failed), load: () => import('/workshop/assets/src/windmill-scene.js?v=bc3a223b83'), open: ({ makeBoard }, data) => makeBoard(canvas, data, model) });
  if (!scene) return;

  let board;
  let alone = true; // against the miller
  let first = 0; // who starts: the one who lost the game before
  let played = []; // the pegs, in turn
  let open = false; // the player whose turn it is may lay a gear
  let game = 0; // counts games and moves taken back, so that what waited for an older one stops
  let aimed = -1; // the peg under the mouse, the finger or the keyboard's choice

  const said = () => (alone ? text.alone : text.pair);
  const mine = () => !alone || board.turn === 0;
  const running = () => root.dataset.state === 'play';

  function draw() {
    const score = board.score(), goes = running() && board.winner() < 0 && board.moves().length > 0;
    for (const [side, badge] of sides.entries()) {
      const [name, dots] = badge.querySelectorAll('span');
      name.textContent = said().names[side];
      dots.replaceChildren(...Array.from({ length: board.need }, (_, k) => make('i', k < score[side] ? 'game__won' : '')));
      badge.toggleAttribute('data-turn', goes && board.turn === side);
      badge.setAttribute('aria-label', fill(text.side, { name: name.textContent, way: text.ways[side], n: score[side] }));
    }
    back.disabled = !(open && played.length > (alone ? first : 0));
    scene.free(open ? board.moves() : []);
    if (!open) aim(-1);
  }
  function aim(i) {
    aimed = open && i >= 0 && board.fits(i) ? i : -1;
    canvas.toggleAttribute('data-free', aimed >= 0);
    scene.ghost(aimed, aimed < 0 ? -1 : board.copy().put(aimed).spin(aimed));
  }

  function set(mills) {
    scene.clear();
    board = new Board(mills, first);
    played = [];
    scene.add(CRANK, 'crank');
    for (const [k, mill] of mills.entries()) scene.add(mill, 'mill', 0.12 + k * 0.13);
    scene.settle(board);
  }

  // Behind the first words a finished machine turns.
  function show() {
    set(deal([[[4, -1], [1, 2], [-3, 0], [0, -3], [-2, 4]]]));
    for (let k = 0; board.winner() < 0 && board.moves().length; k += 1) {
      const i = new Miller(board).look(60).move;
      board.put(i);
      scene.add(i, 'gear', 0.5 + k * 0.05);
    }
    scene.settle(board);
    for (const mill of board.mills) scene.crown(mill, board.spin(mill));
    draw();
  }

  function begin() {
    game += 1;
    root.dataset.state = 'play';
    panel.hidden = true;
    scene.pace = 0.6;
    set(deal(places[picked('mills')]));
    turn(!mine() ? '' : alone ? text.first : fill(text.first_pair, { name: said().names[first] }));
  }
  // `news` is what the last move did, which the next words must not hide.
  async function turn(news) {
    const now = game;
    open = mine();
    draw();
    say(news || (alone ? (open ? text.yours : text.thinks) : fill(text.turn, { name: said().names[board.turn] })));
    if (open) return;
    const miller = new Miller(board), pause = scene.wait(news ? 1.6 : 0.8);
    for (let looks = LOOKS[picked('level')]; looks > 0; looks -= 40) { // a few at a time, so that the gears keep turning
      miller.look(Math.min(looks, 40));
      await new Promise((done) => { setTimeout(done); });
      if (now !== game) return;
    }
    await pause;
    if (now === game) put(miller.move);
  }
  async function put(i) {
    const now = game, before = board.mills.map((mill) => board.spin(mill));
    open = false;
    aim(-1);
    board.put(i);
    played.push(i);
    scene.add(i, 'gear');
    scene.settle(board);
    scene.last(i);
    const joined = board.mills.filter((mill, k) => before[k] < 0 && board.spin(mill) >= 0);
    const stuck = board.winner() < 0 && !board.moves().length, winner = board.winner(stuck);
    crown(joined, now);
    if (winner >= 0) finish(winner, stuck);
    else if (joined.length) { const side = board.spin(joined[0]); turn(joined.length > 1 ? text.several : fill(text.joined, { way: text.ways[side], whose: said().whose[side] })); } else turn('');
  }
  async function crown(mills, now) {
    if (!mills.length) return;
    await scene.wait(0.42);
    if (now !== game) return;
    for (const mill of mills) { scene.crown(mill, board.spin(mill)); scene.petals(mill, board.spin(mill), 26); }
  }
  async function finish(winner, stuck) {
    const now = game, score = board.score(), won = said().won[winner];
    draw();
    say(won);
    await scene.wait(1);
    if (now !== game) return;
    scene.pace = 1.9;
    for (const mill of board.mills) if (board.spin(mill) === winner) scene.petals(mill, winner, 14);
    await scene.wait(1.2);
    if (now !== game) return;
    first = 1 - winner;
    const lines = stuck ? [board.left ? text.stuck : text.no_gears, score[0] === score[1] ? fill(text.tie, { name: said().names[winner] }) : text.more] : [];
    words.replaceChildren(make('h3', 'game__title', fill(text.result, { won, a: Math.max(...score), b: Math.min(...score) })), ...lines.map((line) => make('p', '', line)));
    stop();
  }
  // The panel again, to choose and start from.
  function stop() {
    game += 1;
    open = false;
    root.dataset.state = 'choose';
    panel.hidden = false;
    say('');
    draw();
    if (root.contains(document.activeElement) && document.activeElement !== document.body) starts[alone ? 0 : 1].focus({ preventScroll: true });
  }
  function undo() {
    const gone = played.splice(alone ? -2 : -1); // against the miller his answer goes too
    game += 1;
    board = new Board(board.mills, first);
    for (const i of played) board.put(i);
    for (const i of gone) scene.drop(i);
    for (const mill of board.mills) if (board.spin(mill) < 0) scene.crown(mill, -1);
    scene.settle(board);
    scene.last(played.at(-1) ?? -1);
    turn('');
  }

  function choose(i) {
    if (!open || i < 0 || board.on[i]) return;
    if (board.fits(i)) { put(i); return; }
    aim(-1);
    scene.refuse(i);
    say(text.jams);
  }
  // A press lays a gear, a drag turns the board, and a finger that moves up or down scrolls the page past it (touch-action).
  const spot = (event) => { const box = canvas.getBoundingClientRect(); return scene.pick(event.clientX - box.left, event.clientY - box.top); };
  let held = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (held || event.button) return;
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, turns: false };
    canvas.setPointerCapture(event.pointerId);
    if (event.pointerType !== 'mouse') aim(spot(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (held?.id !== event.pointerId) { if (!held && event.pointerType === 'mouse') { const i = spot(event); if (i !== aimed) aim(i); } return; }
    const dx = event.clientX - held.x, dy = event.clientY - held.y;
    if (!held.turns && Math.hypot(dx, dy) < 9) return;
    if (!held.turns) aim(-1);
    scene.turn(dx, event.pointerType === 'mouse' ? dy : 0);
    Object.assign(held, { x: event.clientX, y: event.clientY, turns: true });
  });
  canvas.addEventListener('pointerup', (event) => {
    if (held?.id !== event.pointerId) return;
    const pressed = !held.turns;
    held = null;
    if (pressed) choose(spot(event));
  });
  canvas.addEventListener('pointercancel', () => { held = null; aim(-1); });
  canvas.addEventListener('pointerleave', () => { if (!held) aim(-1); });
  canvas.addEventListener('blur', () => aim(-1));
  canvas.addEventListener('keydown', (event) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key], lays = event.key === 'Enter' || event.key === ' ';
    if (!running() || !(way || lays) || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault(); // while the miller thinks too, or the page would scroll away under the board
    if (!open) return;
    if (lays) { choose(aimed); return; }
    // The nearest free peg that way on the picture, one straight ahead before one aside.
    const from = scene.where(aimed < 0 ? CRANK : aimed);
    const ahead = board.moves().map((i) => {
      const [x, y] = scene.where(i), [dx, dy] = [x - from[0], y - from[1]], along = dx * way[0] + dy * way[1];
      return [along > 4 ? along + 2 * Math.abs(dx * way[1] + dy * way[0]) : Infinity, i];
    }).sort((a, b) => a[0] - b[0]);
    if (ahead[0][0] < Infinity) aim(ahead[0][1]);
  });

  for (const [k, button] of starts.entries()) button.addEventListener('click', () => {
    const keyboard = button.matches(':focus-visible');
    if (alone !== (k === 0)) first = 0; // another game, so nobody has lost it yet
    alone = k === 0;
    begin();
    if (keyboard) canvas.focus({ preventScroll: true });
    status.parentElement.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  });
  back.addEventListener('click', undo);
  anew.addEventListener('click', () => { words.replaceChildren(make('h3', 'game__title', text.new)); stop(); });

  root.dataset.state = 'choose';
  show();
  root.dataset.ready = '';
}

for (const root of document.querySelectorAll('[data-game]')) { stayAtGame(root); startGame(root); }
