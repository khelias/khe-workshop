// The 3D side of the public index's picture: the thing in hand on a clear canvas, and its place emptied behind it.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { makeHand } from '/workshop/assets/src/hand.js?v=4f9c0ce780';
import { motions } from '/workshop/assets/src/motion.js?v=f8792ab88b';
import { loadParts } from '/workshop/assets/src/shelf-layout.js?v=9983965320';
import { thingView } from '/workshop/assets/src/studio.js?v=46aa5dad69';
import { makeThing, pose, standing } from '/workshop/assets/src/things.js?v=38ce74ab92';

// How much of the picture around a thing goes with it, in percent: its shadow.
const ROUND = 3;
// How far behind the picture's front a thing stands, in shelf places, the camera's units.
const INSIDE = -0.4;

export function startHand(root, { text, empty, across, narrow }) {
  const find = (name) => root.querySelector(`[data-shelf-${name}]`);
  const [view, canvas, emptied] = ['view', 'canvas', 'emptied'].map(find);
  const isNarrow = matchMedia(narrow);
  const shape = () => (isNarrow.matches ? 'narrow' : 'wide');

  const { renderer, scene, camera, slope, key } = thingView(canvas, 0.7, 2);
  key.position.set(-1.6, 2.4, 6);
  const things = new THREE.Group();
  scene.add(key, things);

  let eye = 0;
  let fitted = '';
  const run = motions(() => renderer.render(scene, camera), (spent) => hand.turnOn(spent));
  const hand = makeHand(root, text, {
    motions: run, camera, slope, above: 0,
    get eye() { return eye; }, get narrow() { return isNarrow.matches; },
    took(item) { view.dataset.held = ''; emptyPlace(item); },
    shade() {},
    returned(item, alone) {
      if (!alone) return;
      delete view.dataset.empty;
      canvas.hidden = true;
      renderer.setSize(1, 1, false);
      fitted = '';
    },
  });

  // Shows the shelf without the thing where it stood.
  function emptyPlace(item) {
    const { box, thing: [left, top, width, height] } = item.places[shape()];
    // Not into a neighbour's place, unless the thing itself reaches there.
    const from = Math.min(left, Math.max(left - ROUND, box[0]));
    const to = Math.max(left + width, Math.min(left + width + ROUND, box[0] + box[2]));
    emptied.style.clipPath = `inset(${top - ROUND}% ${100 - to}% ${100 - top - height - ROUND / 2}% ${from}%)`;
    view.dataset.empty = '';
  }
  // The empty shelf by day and by night; only the one that shows is laid out and loaded.
  async function loadEmpty() {
    const pictures = [...emptied.children];
    const { day, night } = empty[shape()];
    for (const [at, source] of [day, night].entries()) if (pictures[at].getAttribute('src') !== source) pictures[at].src = source;
    await pictures.find((picture) => picture.getClientRects().length)?.decode();
  }

  // Where the thing stands on the picture, about as big as it is there.
  function homeOf(item) {
    const [left, top, width, height] = item.places[shape()].thing.map((value) => value / 100);
    const near = (eye - INSIDE) / eye;
    const wide = across[shape()] * near;
    const tall = wide / camera.aspect;
    return {
      at: new THREE.Vector3((left + width / 2 - 0.5) * wide, (0.5 - top - height / 2) * tall, INSIDE),
      ...standing(item),
      scale: Math.min((width * wide) / item.is.wide, (height * tall) / item.is.high),
    };
  }
  function fit() {
    const { clientWidth: width, clientHeight: height } = view;
    if (canvas.hidden || !width || fitted === `${width}x${height}`) return;
    fitted = `${width}x${height}`;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    eye = across[shape()] / 2 / (slope * camera.aspect);
    camera.position.set(0, 0, eye);
    camera.updateProjectionMatrix();
    if (hand.held) {
      // The other picture, when the window has turned.
      hand.held.home = homeOf(hand.held);
      emptyPlace(hand.held);
      loadEmpty().catch(() => {});
    }
    hand.follow();
    run.wake();
  }
  new ResizeObserver(fit).observe(view);

  let lost = false; // the graphics memory, with the things in it
  const kept = new Map();
  // What a part needs in hand: the thing made of its meshes, fetched once, and the shelf as it is now without it.
  function fetch(part) {
    if (!kept.has(part.id)) {
      const made = loadParts([part]).then(([source]) => {
        const thing = makeThing(part, source, things, run.wake);
        thing.stand.visible = false;
        return thing;
      });
      made.catch(() => kept.delete(part.id));
      kept.set(part.id, made);
    }
    return Promise.all([kept.get(part.id), loadEmpty()]);
  }
  // Takes the part in hand once it has loaded, unless `wanted` says that the press has been given up.
  async function bring(part, link, wanted) {
    const [item] = await fetch(part);
    if (!lost) await renderer.compileAsync(scene, camera);
    if (lost) throw new Error('lost');
    if (!wanted() || hand.held) return;
    for (const other of things.children) other.visible = other === item.stand;
    item.button = link;
    canvas.hidden = false;
    fit();
    item.home = homeOf(item);
    pose(item, item.home);
    run.ready = true;
    hand.take(item);
  }
  // The picture gets its light back while the thing flies home.
  find('hand').addEventListener('close', () => { delete view.dataset.held; });
  canvas.addEventListener('webglcontextlost', () => { lost = true; if (hand.held) location.assign(find('more').href); });
  return { fetch, bring };
}
