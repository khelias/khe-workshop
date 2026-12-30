// Over the Edge's page: its tasks played with pictures of the printed pieces. Planks are dragged, or moved by the arrow
// keys, by the centimetre; let go, the tower stands and the lighthouse is lit, or it falls where it fails.
import { fill, play } from '/workshop/assets/src/game.js?v=95d1b35475';
import { calm, wait } from '/workshop/assets/src/motion.js?v=93e2a34bd2';
import { LEFT, RIGHT, judge, lacks, pivotOf } from '/workshop/assets/src/over-the-edge-rules.js?v=7223f4af4f';

const KEY = 'khe-over-the-edge';
// Two planks are played by day, three in the evening, four at night and five under northern lights, as on the cards.
const TIMES = { 2: 'day', 3: 'evening', 4: 'night', 5: 'aurora' };
const lightOf = (time) => (time === 'aurora' ? 'night' : time);

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function load() {
  try {
    const { solved = [], last = 1 } = JSON.parse(localStorage.getItem(KEY)) ?? {};
    return { solved: new Set(solved), last };
  } catch { return { solved: new Set(), last: 1 }; }
}

function startGame(root) {
  const { tasks, text, pictures, pieces, steps } = JSON.parse(root.querySelector('[data-game-config]').textContent);
  const find = (name) => root.querySelector(`[data-game-${name}]`);
  const [view, scene, tower, light, goal, status, go, answer, list] = ['view', 'scene', 'tower', 'light', 'goal', 'status', 'go', 'answer', 'list'].map(find);
  const { solved, last } = load();
  // With what another tab has solved meanwhile.
  const save = () => { for (const number of load().solved) solved.add(number); try { localStorage.setItem(KEY, JSON.stringify({ solved: [...solved], last: tasks[at].number })); } catch { /* private window */ } };

  let at = 0; // the task that is open
  let planks = []; // from the bottom up, each with its button
  let state = 'build'; // or 'busy' while it stands or falls, or 'solved'
  let shown = false; // the answer was, so this one does not count
  let turn = 0; // a new task leaves the old one's movements behind

  // Each once per load: the server's log of these files is how who plays is counted.
  const counted = new Set();
  function count(name) {
    if (!steps || counted.has(name)) return;
    counted.add(name);
    fetch(`${steps}${name}.txt`, { cache: 'no-store' }).catch(() => {});
  }

  // How high a level and the cliff's top are on the picture, which draws heights `rise` times as long.
  const step = pieces.plank * pieces.rise;
  const ground = pieces.ground * pieces.rise;
  const cut = (element, piece, sheet) => {
    const [left, top, width, height] = pieces.at[piece];
    for (const [name, value] of Object.entries({ left, top, width, height })) element.style.setProperty(`--${name}`, value);
    element.style.backgroundImage = `url("${sheet}")`;
  };
  // How many pixels a centimetre is now, by the mark's height.
  const pixels = () => find('aim').parentElement.getBoundingClientRect().height / pieces.mark;
  const reachText = ({ end }) => fill(end > 0 ? text.over : end ? text.behind : text.edge, { cm: Math.abs(end) });

  function draw() {
    for (const [row, plank] of planks.entries()) {
      plank.button.style.setProperty('--x', plank.end - plank.long);
      plank.button.style.setProperty('--row', row);
      plank.button.style.zIndex = row + 1;
      plank.button.toggleAttribute('data-lowest', !row);
      plank.button.toggleAttribute('data-top', row === planks.length - 1);
      plank.button.setAttribute('aria-label', fill(text.plank, { long: plank.long, level: row + 1, reach: reachText(plank) }));
    }
    light.style.setProperty('--x', planks.at(-1).end - 0.5);
    light.style.setProperty('--row', planks.length);
    light.style.zIndex = planks.length + 1;
  }
  function say(message, kind = '') {
    status.textContent = message;
    status.dataset.kind = kind;
  }
  // Back to building, as when a plank of a finished tower is moved.
  function build() {
    if (state === 'solved') say('');
    state = 'build';
    delete view.dataset.lit;
    go.textContent = text.go;
  }

  function open(index) {
    at = index;
    const task = tasks[at];
    turn += 1;
    shown = false;
    for (const { button } of planks) button.remove();
    const time = TIMES[task.planks.length];
    view.dataset.time = time;
    const { scene: picture, pieces: sheet } = pictures[lightOf(time)];
    if (scene.getAttribute('src') !== picture) scene.src = picture;
    cut(light, 'lighthouse', sheet);
    planks = [...task.planks].sort((a, b) => b - a).map((long) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'game__plank';
      cut(button, String(long), sheet);
      tower.append(button);
      const plank = { long, end: 0, button };
      control(plank);
      return plank;
    });
    view.style.setProperty('--aim', task.reach);
    find('aim').textContent = `${task.reach} cm`;
    goal.textContent = fill(task.on ? text.goal_on : text.goal, { cm: task.reach, on: task.on });
    find('number').textContent = fill(text.number, { n: task.number, all: tasks.length });
    find('back').disabled = at === 0;
    find('next').disabled = at === tasks.length - 1;
    build();
    say(text.start ?? '');
    draw();
    save();
    mark();
  }
  function mark() {
    find('solved').textContent = fill(text.solved, { n: solved.size, all: tasks.length });
    for (const [i, button] of [...list.children].entries()) {
      const { number } = tasks[i];
      button.toggleAttribute('data-solved', solved.has(number));
      button.setAttribute('aria-label', fill(solved.has(number) ? text.task_solved : text.task, { n: number }));
      if (i === at) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
    }
  }

  // Puts a plank `end` cm over the edge and on level `row`; the ones between move over.
  function put(plank, end, row) {
    const from = planks.indexOf(plank);
    const [x, level] = [clamp(end, LEFT + plank.long, RIGHT), clamp(row, 0, planks.length - 1)];
    if (x === plank.end && level === from) return false;
    build();
    count('start');
    plank.end = x;
    planks.splice(level, 0, ...planks.splice(from, 1));
    draw();
    return true;
  }
  function control(plank) {
    const { button } = plank;
    let drag = null;
    button.addEventListener('pointerdown', (event) => {
      if (state === 'busy' || event.button || drag) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, end: plank.end, row: planks.indexOf(plank), cm: pixels() };
      button.setPointerCapture(event.pointerId);
      button.dataset.held = '';
    });
    button.addEventListener('pointermove', (event) => {
      if (state === 'busy' || drag?.id !== event.pointerId) return;
      put(plank, drag.end + Math.round((event.clientX - drag.x) / drag.cm), drag.row + Math.round((drag.y - event.clientY) / (step * drag.cm)));
    });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(kind, (event) => {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      delete button.dataset.held;
    });
    button.addEventListener('keydown', (event) => {
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [];
      if (dx === undefined || state === 'busy') return;
      event.preventDefault();
      if (put(plank, plank.end + dx, planks.indexOf(plank) + dy)) say(button.getAttribute('aria-label'), 'quiet');
    });
  }

  // The tower from plank `i` up turns over the end it failed on, then drops.
  async function fall(from, pivot) {
    const cm = pixels();
    const way = pivot.outward ? 1 : -1;
    const about = { x: pivot.x, y: ground + from * step };
    const loose = [...planks.slice(from).map(({ button, long, end }, i) => ({ element: button, x: end - long / 2, y: about.y + (i + 0.5) * step })),
      { element: light, x: planks.at(-1).end - 0.5, y: about.y + (planks.length - from) * step + 2.5 }]
      .map((piece, i) => ({ ...piece, dx: piece.x - about.x, dy: piece.y - about.y, away: way * (6 + i * 3), nowX: 0, nowY: 0 }));
    const mine = turn;
    let angle = 0;
    let speed = 0.25;
    let sinks = 0;
    let spin = 0;
    let before = performance.now();
    await new Promise((done) => {
      function frame(now) {
        const spent = Math.min(now - before, 40) / 1000;
        before = now;
        if (mine !== turn) { done(); return; }
        const together = angle < 0.95;
        if (together) { speed += (3 + 9 * Math.sin(angle)) * spent; angle += speed * spent; } else { sinks += 60 * spent; spin += way * speed * 0.6 * spent; }
        const [c, s] = [Math.cos(angle), Math.sin(angle) * way];
        let left = 0;
        for (const piece of loose) {
          if (together) {
            piece.nowX = about.x + piece.dx * c + piece.dy * s;
            piece.nowY = about.y - piece.dx * s + piece.dy * c;
          } else {
            piece.nowX += piece.away * spent;
            piece.nowY -= sinks * spent;
          }
          const seen = together ? 1 : clamp((piece.nowY + 1.4) / 1.6, 0, 1);
          left += seen;
          Object.assign(piece.element.style, { translate: `${(piece.nowX - piece.x) * cm}px ${(piece.y - piece.nowY) * cm}px`, rotate: `${way * angle + spin}rad`, opacity: seen });
        }
        if (left > 0) requestAnimationFrame(frame); else done();
      }
      requestAnimationFrame(frame);
    });
    await wait(350);
    for (const { element } of loose) Object.assign(element.style, { translate: '', rotate: '', opacity: '' });
  }

  async function letGo() {
    if (state === 'busy') return;
    if (state === 'solved') { open((at + 1) % tasks.length); return; }
    state = 'busy';
    const task = tasks[at];
    say('');
    const mine = turn;
    const { stands, reach, worst } = judge(planks);
    // It trembles before it says which.
    if (!calm.matches) await tower.animate([0, 0.5, -0.4, 0.25, 0].map((deg) => ({ rotate: `${deg}deg` })), { duration: 600, easing: 'ease-in-out' }).finished;
    if (mine !== turn) return;
    if (!stands) {
      const pivot = pivotOf(planks, worst);
      if (calm.matches) await wait(200); else await fall(worst.i, pivot);
      if (mine !== turn) return;
      state = 'build';
      say(fill(pivot.plank ? (pivot.outward ? text.fell : text.fell_back) : text.fell_edge, { long: pivot.plank }), 'fell');
      return;
    }
    // Not the stack as it was dealt, which stands untouched.
    if (!shown && counted.has('start')) count('first');
    const lack = lacks(planks, reach, task);
    if (!lack) {
      state = 'solved';
      view.dataset.lit = '';
      if (!shown) solved.add(task.number);
      say(text.lit, 'lit');
      go.textContent = text.again;
      save();
      mark();
      return;
    }
    state = 'build';
    say(fill(text[lack], { cm: reach, on: task.on }));
  }

  go.addEventListener('click', letGo);
  answer.addEventListener('click', () => {
    if (state === 'busy') return;
    build();
    shown = true;
    planks = tasks[at].answer.map(([long, end]) => Object.assign(planks.find((plank) => plank.long === long), { end }));
    draw();
    say(text.answer_shown);
  });
  find('back').addEventListener('click', () => open(at - 1));
  find('next').addEventListener('click', () => open(at + 1));
  list.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (!button) return;
    open([...list.children].indexOf(button));
    list.closest('details').open = false;
    root.scrollIntoView({ block: 'nearest' });
  });
  for (const { number } of tasks) list.append(Object.assign(document.createElement('button'), { type: 'button', textContent: number }));

  open(Math.max(0, tasks.findIndex(({ number }) => number === last)));
  root.dataset.ready = '';
}

play(startGame);
