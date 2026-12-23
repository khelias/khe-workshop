// Blind Scale's page: a game against the owl. Whose turn it is, the buttons over the stones and what is said; player 0 is the reader.
import { calm } from './motion.js';
import { CUP, STONES, WIN, add, canAdd, choose, giveUp, isOpen, newGame, range, sum, tilt } from './blind-scale-rules.js';

const KEY = 'khe-blind-scale';
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
const learned = () => { try { return Boolean(localStorage.getItem(KEY)); } catch { return false; } };
const learn = () => { try { localStorage.setItem(KEY, '1'); } catch { /* private window */ } };
const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

async function startGame(root) {
  const { text, shapes } = JSON.parse(root.querySelector('[data-game-config]').textContent);
  const [over, panel, words, action, yields, hints, status, score] = ['over', 'panel', 'words', 'start', 'yield', 'hint', 'status', 'score'].map((name) => root.querySelector(`[data-game-${name}]`));
  const say = (message) => { status.textContent = message; };

  // Without WebGL or the shapes the rules are what is left to show.
  function fail() {
    root.dataset.failed = '';
    panel.hidden = true;
    root.querySelector('[data-game-rules]').open = true;
    say(text.failed);
  }

  const canvas = root.querySelector('[data-game-board]');
  let board;
  try {
    const [{ makeBoard }, data] = await Promise.all([import('./blind-scale-scene.js'), fetch(shapes).then((response) => response.json())]);
    board = makeBoard(canvas, data.shapes);
  } catch {
    fail();
    return;
  }
  // A phone may take the graphics memory of a page behind another; it mostly comes back with the page.
  let lost;
  canvas.addEventListener('webglcontextlost', () => { lost = setTimeout(fail, 5000); });
  canvas.addEventListener('webglcontextrestored', () => clearTimeout(lost));

  let game = newGame(0);
  let rounds = []; // as they ended, for the table
  let hinted = false;
  let mine = false; // the reader may lay a stone
  let lesson = !learned(); // the first game explains itself as it goes, each thing once
  let keyboard = false; // a stone was laid by it, so the next turn starts on a stone
  const told = new Set();
  const once = (what) => lesson && !told.has(what) && Boolean(told.add(what));

  const tags = ['game__tag', 'game__tag game__tag--owl'].map((name) => { const tag = make('span', name); tag.hidden = true; over.append(tag); return tag; });
  const stones = STONES.map((stone) => {
    const button = Object.assign(make('button', 'game__stone'), { type: 'button', disabled: true });
    button.setAttribute('aria-label', fill(text.stone, { n: stone }));
    button.addEventListener('click', () => play(stone));
    const lift = (up) => () => { if (!up || mine) board.lift(stone, up); };
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') lift(true)(); });
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) lift(true)(); });
    for (const kind of ['pointerleave', 'blur']) button.addEventListener(kind, lift(false));
    over.append(button);
    return button;
  });
  root.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || !game.hand[0].includes(Number(event.key))) return;
    play(Number(event.key));
  });

  board.onLayout = () => {
    for (const [i, stone] of STONES.entries()) {
      const [left, top, right, bottom] = board.stoneBox(stone);
      Object.assign(stones[i].style, { left: `${left}px`, top: `${top - 6}px`, width: `${right - left}px`, height: `${bottom - top + 12}px` });
    }
    for (const [p, tag] of tags.entries()) {
      const [x, y] = board.cupSpot(p);
      Object.assign(tag.style, { left: `${Math.min(over.clientWidth - 44, Math.max(44, x))}px`, top: `${y}px` });
    }
  };

  function draw() {
    for (const [i, stone] of STONES.entries()) stones[i].disabled = !mine || !game.hand[0].includes(stone);
    score.textContent = fill(text.score, { mine: game.won[0], owls: game.won[1] });
    yields.disabled = !mine || isOpen(game);
    hints.disabled = !mine || !game.cup[1].length || hinted;
    tags[0].hidden = !game.cup[0].length;
    tags[0].textContent = `${sum(game.cup[0])} g`;
    tags[1].hidden = !hinted || !game.cup[1].length;
    if (!tags[1].hidden) { const [least, most] = range(game, 1); tags[1].textContent = least === most ? `${least} g` : `${least}–${most} g`; }
  }

  async function lay(p, stone) {
    const place = game.cup[p].length;
    mine = hinted = false;
    add(game, stone);
    draw();
    await board.lay(p, stone, place);
    await board.tip(tilt(game));
  }
  async function lose(message) {
    const loser = game.turn;
    const round = giveUp(game);
    mine = hinted = false;
    rounds.push(round);
    say(message);
    draw();
    board.tip(0);
    await Promise.all([board.take(1 - loser, game.won[1 - loser] - 1), board.clear(round.cups), board.wait(2.1)]);
    if (game.over < 0 && once('gone')) { say(text.gone); await board.wait(4); }
  }
  async function play(stone) {
    if (!mine) return;
    keyboard = root.querySelector(':focus-visible') !== null;
    await lay(0, stone);
    turn();
  }

  async function turn() {
    while (game.over < 0) {
      const p = game.turn;
      const open = isOpen(game);
      if (open) {
        if (canAdd(game, p)) say(p ? text.owl_starts : lesson && game.round === 1 ? text.first : text.you_start);
        await board.nextMoth();
      }
      if (!canAdd(game, p)) {
        await lose(text[`${p ? 'owl' : 'you'}_${game.cup[p].length === CUP ? 'full' : 'empty'}`]);
        continue;
      }
      if (!p) {
        if (!open) say(tilt(game) ? text.owl_heavier : text.level);
        mine = true;
        draw();
        if (keyboard) stones.find((stone) => !stone.disabled).focus({ preventScroll: true });
        if (open && once('stones')) for (const stone of game.hand[0]) { board.lift(stone, true); await board.wait(0.09); board.lift(stone, false); }
        return;
      }
      const slowly = !open && once('owl');
      if (!open) say(!tilt(game) ? text.level_owl : slowly ? text.owl_must : text.owl_thinks);
      board.think(true);
      await board.wait(slowly ? 3 : 0.9 + Math.random() * 0.7);
      board.think(false);
      const stone = choose(game, 1);
      if (stone === null) await lose(once('prize') ? text.owl_yields_prize : text.owl_yields); else await lay(1, stone);
    }
    finish();
  }

  function finish() {
    const won = game.over === 0;
    const values = { mine: game.won[0], owls: game.won[1] };
    lesson = false;
    learn();
    draw();
    say('');
    const lines = [];
    // Three wins need no reason, unless the last came without a fight; a game that ended because the stones did does.
    const had = rounds.at(-1).held, spare = had[game.over];
    if (game.won[game.over] < WIN) lines.push(make('p', '', game.won[0] === game.won[1] ? (won ? text.tie_won : text.tie_lost) : text.out_of_stones));
    else if (!had[1 - game.over]) lines.push(make('p', '', fill(text[`${won ? 'owl' : 'you'}_out${spare === 1 ? '_one' : ''}`], { n: spare })));
    const table = make('table', 'game__rounds');
    const row = (tag, cells) => { const line = document.createElement('tr'); line.append(...cells.map((cell) => make(tag, '', cell))); return line; };
    table.append(row('th', text.columns), ...rounds.map(({ cups, held, winner }) => row('td', [...cups.map((cup, p) => cup.join(' + ') || (held[p] ? '-' : text.none)), text.winners[winner]])));
    words.replaceChildren(make('h3', 'game__title', fill(won ? text.won : text.lost, values)), ...lines, table);
    action.textContent = text.again;
    panel.hidden = false;
    if (keyboard) action.focus({ preventScroll: true });
  }

  yields.addEventListener('click', async () => {
    if (!mine) return;
    keyboard = yields.matches(':focus-visible');
    await lose(text.you_yield);
    turn();
  });
  hints.addEventListener('click', () => { if (mine) { hinted = true; draw(); } });
  action.addEventListener('click', () => {
    keyboard = action.matches(':focus-visible');
    panel.hidden = true;
    // The winner starts the next game: against the owl the one who starts wins less often.
    if (rounds.length) { game = newGame(game.over); rounds = []; board.set(game); }
    draw();
    status.parentElement.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    turn();
  });

  board.set(game);
  draw();
  root.dataset.ready = '';
}

for (const root of document.querySelectorAll('[data-game]')) startGame(root);
