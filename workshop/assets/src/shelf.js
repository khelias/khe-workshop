// A cabinet of the index: the landing's workshop box from the inside, a part in each place, any of them to take in hand.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { makeHand } from '/workshop/assets/src/hand.js?v=9b387b45de';
import { calm, motions } from '/workshop/assets/src/motion.js?v=f8792ab88b';
import { BOARD, DEEP, EDGE, cells, nameSize } from '/workshop/assets/src/shelf-layout.js?v=9983965320';
import { thingView } from '/workshop/assets/src/studio.js?v=46aa5dad69';
import { LEAN, element, makeThing, mix, pose, standing } from '/workshop/assets/src/things.js?v=38ce74ab92';

const VEIL = 0.74;
// How far to the side and how far off the cabinet stands when the page opens, as the landing's box does.
const TURNED = 0.62;
const AWAY = 1.7;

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

// `loaded` is each part's meshes or its picture, in the order of the config's parts. `showCards` gives the page back its cards;
// a `still` cabinet just stands there, without the opening.
export async function startShelf(root, { parts: listed, text }, loaded, { showCards, still = false }) {
  const find = (name) => root.querySelector(`[data-shelf-${name}]`);
  const [view, canvas, names] = ['view', 'canvas', 'names'].map(find);

  const { renderer, scene, camera, slope, key } = thingView(canvas, 0.62, 2.1);
  canvas.addEventListener('webglcontextlost', showCards);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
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

  // Drawn only once everything is on the graphics card, and while the page is near.
  let far = false;
  let columns = 0;
  let rows = 0;
  let eye = 0;
  let above = 0;
  const all = [];
  const run = motions(() => renderer.render(scene, camera), (spent) => hand.turnOn(spent));
  const { move, wake } = run;
  const hand = makeHand(root, text, {
    motions: run, camera, slope,
    get eye() { return eye; }, get above() { return above; }, get narrow() { return columns <= 2; },
    took(item) { rest(); run.stop(`near-${item.id}`); veil.visible = true; },
    shade(t) { veil.material.opacity = VEIL * t; },
    returned(item, alone) { item.near = 0; place(item); if (alone) veil.visible = false; rest(); },
  });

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
      const at = item.lean
        ? new THREE.Vector3(cell.x, cell.floor + (high / 2) * Math.cos(LEAN) + (thick / 2) * Math.sin(-LEAN) + 0.004, 0.17 - DEEP + (high / 2) * Math.sin(-LEAN))
        : new THREE.Vector3(cell.x, cell.floor + high / 2, -DEEP / 2 - 0.02);
      item.home = { at, ...standing(item), scale: 1 };
      if (item !== hand.held) place(item);
    });
  }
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
    if (run.away || !width || !height || (width === fitted.width && height === fitted.height)) return;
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
    hand.follow();
    wake();
  }

  // Far from the page a cabinet gives its picture and shadow back, unless a part of it is in hand: three of them at once
  // are more than a phone may allow.
  function rest() {
    if (run.away === (far && !hand.held)) return;
    run.away = !run.away;
    if (!run.away) { fit(); return; }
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
    if (hand.held || item.returning) return;
    const from = item.near;
    move(`near-${item.id}`, 260, (t) => { item.near = mix(from, on, t); if (item !== hand.held) place(item, item.near); });
  }

  // ---- the parts
  function stock(part, source) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    const name = document.createElement('span');
    button.type = 'button';
    name.textContent = part.name;
    button.append(name);
    if (part.badge) button.append(element('b', 'shelf__badge', part.badge));
    row.append(button);
    names.append(row);
    const item = Object.assign(makeThing(part, source, things, wake), { button, near: 0 });
    button.addEventListener('click', () => hand.take(item));
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') nudge(item, 1); });
    button.addEventListener('pointerleave', () => nudge(item, 0));
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) nudge(item, 1); });
    button.addEventListener('blur', () => nudge(item, 0));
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
  run.ready = true;
  root.dataset.ready = '';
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
