// A cabinet of the index: the landing's workshop box from the inside, a part in each place, any of them to take in hand.
import * as THREE from '../vendor/three/three.module.js';
import { pathAt } from './assembly.js';
import { BOARD, DEEP, EDGE, cells, measure, nameSize } from './shelf-layout.js';
import { geometryOf, hexToRgb, isDark, studioLight } from './studio.js';

const VEIL = 0.74;
// How far to the side and how far off the cabinet stands when the page opens, as the landing's box does.
const TURNED = 0.62;
const AWAY = 1.7;
// A flat part leans on the wall.
const LEAN = -0.2;
// How many px of the cabinet a part in hand needs above its words.
const ROOM = 300;
// Darker than the stage's, since the cabinet's light is brighter.
const DARK_FILAMENT = '#15171b';
// A part without a model stands as its picture in a frame, in mm as the models are; a clear picture gets the cards' ground.
const FRAME = { side: 100, thick: 4, picture: 90, pixels: 512, colour: '#f4f1ea', ground: '#e9e1d5' };

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const turned = (value, home) => home + Math.round((value - home) / (2 * Math.PI)) * 2 * Math.PI;

function plastic(hex) {
  const dark = isDark(hexToRgb(hex));
  return new THREE.MeshPhysicalMaterial({ color: dark ? DARK_FILAMENT : hex, roughness: dark ? 0.55 : 0.5, specularIntensity: dark ? 0.7 : 0.35 });
}

// Birch with its grain, drawn once.
function birch() {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 1024;
  const height = canvas.height = 128;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#d9b98a';
  pen.fillRect(0, 0, width, height);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i += 1) {
    const y = random() * height;
    const wave = 2 + random() * 5;
    pen.strokeStyle = `rgba(${random() > 0.5 ? '150, 105, 60' : '245, 222, 184'}, ${0.08 + random() * 0.16})`;
    pen.lineWidth = 0.6 + random() * 2;
    pen.beginPath();
    for (let x = 0; x <= width; x += 32) pen.lineTo(x, y + Math.sin(x / (90 + wave * 30) + i) * wave);
    pen.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

// The frame with its picture, drawn when it has loaded; until then, or without it, the frame holds its ground.
function framed(image, grey, drawn) {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = FRAME.pixels;
  const pen = canvas.getContext('2d');
  pen.fillStyle = FRAME.ground;
  pen.fillRect(0, 0, size, size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const show = () => {
    const scale = size / Math.min(image.width, image.height);
    const [width, height] = [image.width * scale, image.height * scale];
    pen.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    // The slicer's own colours, which nobody printed.
    if (grey) { pen.globalCompositeOperation = 'saturation'; pen.fillStyle = '#808080'; pen.fillRect(0, 0, size, size); }
    map.needsUpdate = true;
    drawn();
  };
  if (image.complete && image.naturalWidth) show(); else image.addEventListener('load', show, { once: true });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(FRAME.side, FRAME.side, FRAME.thick), plastic(FRAME.colour));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(FRAME.picture, FRAME.picture), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
  face.position.z = FRAME.thick / 2 + 0.1;
  face.receiveShadow = true;
  frame.add(face);
  const max = [FRAME.side / 2, FRAME.side / 2, FRAME.thick / 2];
  return { mesh: frame, box: { min: max.map((value) => -value), max } };
}

function modelled(source, colour) {
  const shape = geometryOf(source);
  // The graphics card keeps them; the page needs no copy of its own.
  shape.computeBoundingSphere();
  for (const attribute of Object.values(shape.attributes)) attribute.onUpload(function drop() { this.array = null; });
  return { mesh: new THREE.Mesh(shape, plastic(colour)), box: source.box };
}

const element = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

// `loaded` is each part's meshes or its picture, in the order of the config's parts. `showCards` gives the page back its cards;
// a `still` cabinet just stands there, without the opening.
export async function startShelf(root, { parts: listed, text }, loaded, { showCards, still = false }) {
  const find = (name) => root.querySelector(`[data-shelf-${name}]`);
  const [view, canvas, names, hand] = ['view', 'canvas', 'names', 'hand'].map(find);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  canvas.addEventListener('webglcontextlost', showCards);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.environment = studioLight(renderer);
  scene.environmentIntensity = 0.62;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const slope = Math.tan((camera.fov * Math.PI) / 360);
  const key = new THREE.DirectionalLight('#fff8ef', 2.1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  const cabinet = new THREE.Group();
  const things = new THREE.Group();
  // Darkens what is drawn behind the part in hand, and leaves the page around the cabinet as it is.
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    color: '#121416', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.DstAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  veil.visible = false;
  scene.add(key, key.target, cabinet, things, veil);
  const wood = new THREE.MeshStandardMaterial({ map: birch(), roughness: 0.62 });
  const red = new THREE.MeshPhysicalMaterial({ color: '#b3202e', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const wall = new THREE.MeshStandardMaterial({ color: '#efe9de', roughness: 0.95 });

  // Motions: each is a function of 0 to 1 over some milliseconds; frames are drawn only while one runs.
  const moving = new Map();
  let last = 0;
  let asked = false;
  let held = null;
  let drag = null;
  let spin = 0;
  // Drawn only once everything is on the graphics card, and while the page is near.
  let ready = false;
  let far = false;
  let away = false;
  const wake = () => { if (!asked && ready && !away) { asked = true; requestAnimationFrame(frame); } };
  function move(name, ms, step, late = 0) {
    moving.get(name)?.done();
    if (calm.matches) { moving.delete(name); step(1); wake(); return Promise.resolve(); }
    return new Promise((done) => { moving.set(name, { ms, step, spent: -late, done }); wake(); });
  }
  function frame(now) {
    asked = false;
    if (away) return;
    const spent = Math.min(now - last, 40);
    last = now;
    for (const [name, motion] of [...moving]) {
      if (moving.get(name) !== motion) continue;
      motion.spent += spent;
      const t = Math.max(0, Math.min(1, motion.spent / motion.ms));
      motion.step(1 - (1 - t) ** 3);
      if (t === 1) { moving.delete(name); motion.done(); }
    }
    if (held && !drag && Math.abs(spin) > 0.0004) { held.swing.rotation.y += spin * spent; spin *= 0.94; wake(); }
    renderer.render(scene, camera);
    if (moving.size) wake();
  }

  function slab(size, at, material, grain = 0) {
    const shape = new THREE.BoxGeometry(...size);
    if (material === wood) {
      const { uv } = shape.attributes;
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * size[0] * 0.35 + grain * 0.37, uv.getY(i) * 0.6 + grain * 0.21);
    }
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    cabinet.add(mesh);
  }

  let columns = 0;
  let rows = 0;
  let eye = 0;
  let above = 0;
  const all = [];
  function build() {
    for (const mesh of [...cabinet.children]) { mesh.geometry.dispose(); cabinet.remove(mesh); }
    slab([columns + 2 * EDGE, rows + 2 * EDGE, 0.04], [0, 0, -DEEP - 0.02], wall);
    for (const side of [-1, 1]) {
      slab([EDGE, rows + 2 * EDGE, DEEP + 0.06], [(side * (columns + EDGE)) / 2, 0, 0.03 - DEEP / 2], red);
      slab([columns, EDGE, DEEP + 0.06], [0, (side * (rows + EDGE)) / 2, 0.03 - DEEP / 2], red);
    }
    for (let row = 0; row < rows; row += 1) slab([columns, BOARD, DEEP], [0, rows / 2 - row - 1 + BOARD / 2, -DEEP / 2], wood, row + 1);
    const reach = Math.max(columns, rows) / 2 + 0.6;
    key.position.set(-columns * 0.2 - 0.8, rows * 0.5 + 1.1, 6.4);
    key.target.position.set(0, -rows * 0.06, -DEEP / 2);
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 18 });
    key.shadow.camera.updateProjectionMatrix();
    cells(all.length, columns).forEach((cell, i) => {
      const item = all[i];
      const { high, thick } = item.is;
      item.cell = cell;
      item.home = item.lean
        ? { at: new THREE.Vector3(cell.x, cell.floor + (high / 2) * Math.cos(LEAN) + (thick / 2) * Math.sin(-LEAN) + 0.004, 0.17 - DEEP + (high / 2) * Math.sin(-LEAN)), tilt: LEAN, turn: item.turn ?? 0, scale: 1 }
        : { at: new THREE.Vector3(cell.x, cell.floor + high / 2, -DEEP / 2 - 0.02), tilt: 0, turn: item.turn ?? 0.35, scale: 1 };
      if (item !== held) place(item);
    });
  }
  // A part's pose: where it is, its tilt, its turn and its scale. This puts it at t between two of them.
  function pose(item, from, to = from, t = 1) {
    item.stand.position.lerpVectors(from.at, to.at, t);
    item.stand.rotation.x = mix(from.tilt, to.tilt, t);
    item.swing.rotation.y = mix(from.turn, to.turn, t);
    item.stand.scale.setScalar(mix(from.scale, to.scale, t));
  }
  const now = (item) => ({ at: item.stand.position.clone(), tilt: item.stand.rotation.x, turn: item.swing.rotation.y, scale: item.stand.scale.x });
  function place(item, near = 0) {
    pose(item, item.home);
    item.stand.position.y += 0.03 * near;
    item.stand.position.z += 0.16 * near;
    item.swing.rotation.y += 0.35 * near;
  }

  // At t = 1 straight at the front from above its middle: the frame stays square and every shelf shows its top.
  function look(t) {
    const far = eye * mix(AWAY, 1, t);
    const side = TURNED * (1 - t);
    const high = mix(0.3 * eye, above, t);
    camera.position.set(-Math.sin(side) * far, high, Math.cos(side) * far);
    camera.lookAt(0, high * t, (-DEEP / 2) * (1 - t));
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] -= (t * above) / eye / slope;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }
  let opened = 0;
  let fitted = {};
  function fit() {
    const { clientWidth: width, clientHeight: height } = view;
    if (away || !width || !height || (width === fitted.width && height === fitted.height)) return;
    fitted = { width, height };
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const wanted = Number(getComputedStyle(view).getPropertyValue('--columns'));
    if (wanted !== columns) {
      columns = wanted;
      rows = Math.ceil(all.length / columns);
      build();
    }
    eye = Math.max((columns + 2 * EDGE + 0.06) / 2 / (slope * camera.aspect), (rows + 2 * EDGE + 0.06) / 2 / slope) + 0.06;
    above = rows * 0.52 + 0.1;
    look(opened);
    if (opened === 1) placeNames();
    veil.position.set(0, above * 0.2, eye * 0.2);
    veil.scale.set(columns + 1, rows + 1, 1);
    follow();
    wake();
  }

  // Far from the page a cabinet gives its picture and shadow back, unless a part of it is in hand: three of them at once
  // are more than a phone may allow.
  function rest() {
    if (away === (far && !held)) return;
    away = !away;
    if (!away) { fit(); return; }
    renderer.setSize(1, 1, false);
    key.shadow.map?.dispose();
    key.shadow.map = null;
    fitted = {};
  }

  // The names are buttons over the places, their words on the shelf's front edge.
  function placeNames() {
    const { clientWidth: width, clientHeight: height } = view;
    const spot = (x, y) => { const at = new THREE.Vector3(x, y, 0).project(camera); return [((at.x + 1) / 2) * width, ((1 - at.y) / 2) * height]; };
    names.style.fontSize = `${nameSize(spot(1, 0)[0] - spot(0, 0)[0])}px`;
    for (const { button, cell } of all) {
      const [left, top] = spot(cell.x - 0.5, cell.top);
      const [right, bottom] = spot(cell.x + 0.5, cell.top - 1);
      const [, edge] = spot(0, cell.floor);
      Object.assign(button.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
      button.firstChild.style.height = `${bottom - edge}px`;
    }
  }
  function nudge(item, on) {
    if (held || item.returning) return;
    const from = item.near;
    move(`near-${item.id}`, 260, (t) => { item.near = mix(from, on, t); if (item !== held) place(item, item.near); });
  }

  // ---- in hand
  // The middle of what the window shows of the cabinet, above the words, and how big the part gets there.
  function grip(item) {
    const box = view.getBoundingClientRect();
    const z = eye * 0.45;
    const tall = 2 * slope * (eye - z);
    const top = Math.max(0, -box.top);
    const end = Math.min(box.height, innerHeight - box.top) - Math.max(0, Math.min(box.bottom, innerHeight) - find('words').getBoundingClientRect().top);
    const seen = Math.max(end - top, 160);
    const y = (0.5 - (top + seen / 2) / box.height) * tall + (above * z) / eye;
    const size = Math.min(tall * camera.aspect * 0.7, ((tall * seen) / box.height) * 0.86);
    return { at: new THREE.Vector3(0, y, z), scale: (size / item.is.longest) * (item.loose ? 0.86 : 1) };
  }
  function hold(item) {
    const { at, scale } = grip(item);
    item.stand.position.copy(at);
    item.stand.scale.setScalar(scale);
  }
  function loosen(item, t) {
    item.open = t;
    for (const [i, mesh] of item.meshes.entries()) mesh.position.set(...pathAt(item.items[i].path, t));
    item.body.position.set(...item.is.middle.map((value, axis) => -mix(value, item.is.apartMiddle[axis], t)));
    item.swing.scale.setScalar(mix(1, item.is.shrink, t));
  }
  // The card's own link, since khe-sites adds the page's language to the links it finds there.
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
    rest();
    moving.delete(`near-${item.id}`);
    find('title').textContent = item.name;
    find('about').textContent = item.about;
    find('draft').hidden = !item.draft;
    find('apart').hidden = !item.loose;
    find('apart').textContent = text.apart;
    find('more').href = pageOf(item);
    showMore(item);
    names.style.visibility = 'hidden';
    hand.showModal();
    placeWords();
    makeRoom();
    veil.visible = true;
    const from = now(item);
    move('hand', 620, (t) => {
      pose(item, from, { ...grip(item), ...(item.lean ? { tilt: -0.35, turn: -0.4 } : { tilt: 0.32, turn: 0.6 }) }, t);
      item.stand.position.y += Math.sin(t * Math.PI) * 0.12;
      veil.material.opacity = VEIL * t;
    });
  }
  // The words stand under the cabinet where the window has room, else on its foot; on a phone on the window's.
  function placeWords() {
    const box = view.getBoundingClientRect();
    const words = find('words');
    const under = Math.min(innerHeight, box.bottom + words.offsetHeight);
    Object.assign(words.style, columns > 2 ? { left: `${box.left}px`, width: `${box.width}px`, bottom: `${innerHeight - under}px` } : { left: '', width: '', bottom: '' });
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
    const from = now(item);
    const { open } = item;
    held = null;
    item.returning = true;
    spin = 0;
    drag = null;
    moving.delete('apart');
    names.style.visibility = '';
    item.button.focus({ preventScroll: true });
    await move('hand', 520, (t) => {
      if (open) loosen(item, open * (1 - Math.min(1, t * 1.6)));
      pose(item, from, { ...item.home, turn: turned(from.turn, item.home.turn) }, t);
      veil.material.opacity = VEIL * (1 - t);
    });
    item.returning = false;
    // This part may have been taken again while it was on its way.
    if (held === item) return;
    loosen(item, 0);
    item.near = 0;
    place(item);
    if (!held) veil.visible = false;
    wake();
    rest();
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
  hand.addEventListener('close', () => { if (held) held.apart = false; putBack(); });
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
  // The window moved or changed around the part in hand.
  function follow() { if (held) { placeWords(); hold(held); wake(); } }
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', follow);

  // ---- the parts
  function stock(part, source) {
    const items = part.picture ? [{}] : part.items;
    const drawn = part.picture ? [framed(source, part.grey, wake)] : source.map((shape, i) => modelled(shape, items[i].colour));
    const meshes = drawn.map(({ mesh }) => mesh);
    for (const mesh of meshes) mesh.castShadow = mesh.receiveShadow = true;
    const [stand, swing, scaled, body] = Array.from({ length: 4 }, () => new THREE.Group());
    const is = measure(drawn.map(({ box }, i) => ({ box, path: items[i].path })), part);
    body.add(...meshes);
    scaled.scale.setScalar(is.scale);
    // The printer's Z is up; a flat part shows its top.
    scaled.rotation.x = part.lean ? 0 : -Math.PI / 2;
    scaled.add(body);
    swing.add(scaled);
    stand.add(swing);
    things.add(stand);
    const row = document.createElement('li');
    const button = document.createElement('button');
    const name = document.createElement('span');
    button.type = 'button';
    name.textContent = part.name;
    button.append(name);
    if (part.badge) button.append(element('b', 'shelf__badge', part.badge));
    row.append(button);
    names.append(row);
    const item = { ...part, items, stand, swing, body, meshes, is, button, open: 0, near: 0, loose: items.some(({ path }) => path) };
    button.addEventListener('click', () => take(item));
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') nudge(item, 1); });
    button.addEventListener('pointerleave', () => nudge(item, 0));
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) nudge(item, 1); });
    button.addEventListener('blur', () => nudge(item, 0));
    loosen(item, 0);
    all.push(item);
  }

  names.hidden = true;
  listed.forEach((part, i) => stock(part, loaded[i]));
  // The graphics card gets the meshes; held here, they would stay in memory twice.
  loaded.length = 0;

  // The page opens as the landing's box does; coming back to it, or without motion, it just stands there.
  const stands = still || calm.matches || performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  if (stands) opened = 1;
  fit();
  if (!columns) throw new Error('the cabinet has no room on the page');
  new ResizeObserver(fit).observe(view);
  // Everything goes to the graphics card behind the picture, so the opening does not start with a halt.
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);
  if (!stands) {
    for (const item of all) item.stand.visible = false;
    renderer.render(scene, camera);
  }
  ready = true;
  root.dataset.ready = `${columns}x${rows}`;
  // scripts/card.mjs --box photographs the box as it opens.
  if (root.dataset.hold !== undefined) return;
  if (!stands) {
    all.forEach((item, i) => move(`in-${item.id}`, 500, (t) => {
      item.stand.visible = t > 0;
      place(item);
      item.stand.position.y += 0.22 * (1 - t);
      item.stand.scale.setScalar(mix(0.6, 1, t));
      item.swing.rotation.y += 1.2 * (1 - t);
    }, 200 + i * 40));
    await move('look', 1000, (t) => { opened = t; look(t); });
  }
  placeNames();
  names.hidden = false;
  wake();
  new IntersectionObserver((seen) => { far = !seen.at(-1).isIntersecting; rest(); }, { rootMargin: '100% 0px' }).observe(view);
}
