// The thing in hand: a dialog with its words over the shelf, the thing itself drawn on the shelf's canvas behind it.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { closed, opened } from '/workshop/assets/src/hand-history.js?v=a5acbf379b';
import { calm } from '/workshop/assets/src/motion.js?v=f8792ab88b';
import { element, loosen, mix, pose, poseOf } from '/workshop/assets/src/things.js?v=38ce74ab92';

// How many px of the shelf a thing in hand needs above its words.
const ROOM = 300;
const smooth = (t) => t * t * (3 - 2 * t);
const turned = (value, home) => home + Math.round((value - home) / (2 * Math.PI)) * 2 * Math.PI;

// `scene` is what the shelf gives it: its `motions`, `camera`, `slope`, `eye` and `above` (how far the camera stands and how
// high), `narrow` when the words stand on the window's foot, and what happens on the way: `took`, `shade` and `returned`.
export function makeHand(root, text, scene) {
  const find = (name) => root.querySelector(`[data-shelf-${name}]`);
  const [view, names, hand] = ['view', 'names', 'hand'].map(find);
  const { motions, camera, slope } = scene;
  const { wake, move } = motions;
  let held = null;
  let drag = null;
  let spin = 0;

  // The middle of what the window shows of the cabinet, above the words, and how big the part gets there.
  function grip(item) {
    const box = view.getBoundingClientRect();
    const z = scene.eye * 0.45;
    const tall = 2 * slope * (scene.eye - z);
    const top = Math.max(0, -box.top);
    const end = Math.min(box.height, innerHeight - box.top) - Math.max(0, Math.min(box.bottom, innerHeight) - find('words').getBoundingClientRect().top);
    const seen = Math.max(end - top, 160);
    const y = (0.5 - (top + seen / 2) / box.height) * tall + (scene.above * z) / scene.eye;
    const size = Math.min(tall * camera.aspect * 0.7, ((tall * seen) / box.height) * 0.86);
    return { at: new THREE.Vector3(0, y, z), scale: (size / item.is.longest) * (item.loose ? 0.86 : 1) };
  }
  function hold(item) {
    const { at, scale } = grip(item);
    item.stand.position.copy(at);
    item.stand.scale.setScalar(scale);
  }
  // The card's own link, since the shell adds the page's language to the links it finds there.
  const pageOf = ({ id }) => document.querySelector(`a[data-part="${id}"]`).href;
  // What only some things have: rows of two facts under the words, and links of their own beside the page's.
  function showMore({ rows, links = [] }) {
    for (const old of hand.querySelectorAll('[data-shelf-extra]')) old.remove();
    const extras = links.map(({ text: words, href }) => Object.assign(element('a', 'shelf__action', words), { href, target: '_blank', rel: 'noopener' }));
    find('back').before(...extras);
    if (rows) {
      const list = element('ul', 'shelf__rows');
      for (const words of rows) { const row = element('li'); row.append(...words.map((word) => element('span', '', word))); list.append(row); }
      find('about').after(list);
      extras.push(list);
    }
    for (const extra of extras) extra.dataset.shelfExtra = '';
  }
  function take(item) {
    if (held) return;
    held = item;
    scene.took(item);
    find('title').textContent = item.name;
    find('about').textContent = item.about;
    find('draft').hidden = !item.draft;
    find('apart').hidden = !item.loose;
    find('apart').textContent = text.apart;
    find('more').href = pageOf(item);
    // A game is played first of all, and its page is where that is.
    find('play').href = `${pageOf(item)}#game`;
    find('play').hidden = !item.game;
    find('more').hidden = Boolean(item.game);
    find('apart').classList.toggle('shelf__action--main', !item.game);
    showMore(item);
    names.style.visibility = 'hidden';
    hand.showModal();
    opened(hand);
    placeWords();
    makeRoom();
    const from = poseOf(item);
    move('hand', 620, (t) => {
      pose(item, from, { ...grip(item), ...(item.lean ? { tilt: -0.35, turn: -0.4 } : { tilt: 0.32, turn: 0.6 }) }, t);
      item.stand.position.y += Math.sin(t * Math.PI) * 0.12;
      scene.shade(t, item);
    });
  }
  // The words stand under the cabinet where the window has room, else on its foot; on a phone on the window's.
  function placeWords() {
    const box = view.getBoundingClientRect();
    const words = find('words');
    const under = Math.min(innerHeight, box.bottom + words.offsetHeight);
    Object.assign(words.style, !scene.narrow ? { left: `${box.left}px`, width: `${box.width}px`, bottom: `${innerHeight - under}px` } : { left: '', width: '', bottom: '' });
  }
  // The page moves when the window shows too little of the cabinet above the words, as when it has only just come in.
  function makeRoom() {
    const box = view.getBoundingClientRect();
    const seen = Math.min(box.bottom, find('words').getBoundingClientRect().top) - Math.max(0, box.top);
    const lack = Math.min(ROOM, box.height) - seen;
    if (lack > 0) scrollBy({ top: box.top > 0 ? Math.min(box.top, lack) : -lack, behavior: calm.matches ? 'instant' : 'smooth' });
  }
  async function putBack() {
    if (!held) return;
    const item = held;
    const from = poseOf(item);
    const { open } = item;
    held = null;
    item.returning = true;
    spin = 0;
    drag = null;
    motions.stop('apart');
    names.style.visibility = '';
    item.button.focus({ preventScroll: true });
    await move('hand', 520, (t) => {
      if (open) loosen(item, open * (1 - Math.min(1, t * 1.6)));
      pose(item, from, { ...item.home, turn: turned(from.turn, item.home.turn) }, t);
      scene.shade(1 - t, item);
    });
    item.returning = false;
    // This thing may have been taken again while it was on its way.
    if (held === item) return;
    loosen(item, 0);
    scene.returned(item, !held);
    wake();
  }
  find('apart').addEventListener('click', () => {
    const item = held;
    if (!item) return;
    const from = item.open;
    const to = item.apart ? 0 : 1;
    item.apart = Boolean(to);
    find('apart').textContent = to ? text.together : text.apart;
    move('apart', 1100, (t) => { if (held === item) loosen(item, mix(from, to, smooth(t))); });
  });
  find('back').addEventListener('click', () => hand.close());
  hand.addEventListener('close', () => {
    closed();
    if (held) held.apart = false;
    putBack();
  });
  hand.addEventListener('pointerdown', (event) => {
    if (event.target !== hand || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, far: 0 };
    hand.setPointerCapture(event.pointerId);
  });
  hand.addEventListener('pointermove', (event) => {
    if (!held || drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    Object.assign(drag, { x: event.clientX, y: event.clientY, far: drag.far + Math.abs(dx) + Math.abs(dy) });
    held.swing.rotation.y += dx * 0.011;
    held.stand.rotation.x = Math.max(-1.5, Math.min(1.5, held.stand.rotation.x + dy * 0.009));
    spin = calm.matches ? 0 : dx * 0.0007;
    wake();
  });
  hand.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    const tapped = drag.far < 6;
    drag = null;
    if (tapped) hand.close(); else wake();
  });
  hand.addEventListener('pointercancel', () => { drag = null; });
  hand.addEventListener('wheel', (event) => { if (!event.target.closest('.shelf__rows')) event.preventDefault(); }, { passive: false });
  // The window moved or changed around the thing in hand.
  function follow() { if (held) { placeWords(); hold(held); wake(); } }
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', follow);

  return {
    take, follow, get held() { return held; },
    // What a flick leaves of the turning, one frame on; true while there is some.
    turnOn(spent) {
      if (!held || drag || Math.abs(spin) <= 0.0004) return false;
      held.swing.rotation.y += spin * spent;
      spin *= 0.94;
      return true;
    },
  };
}
