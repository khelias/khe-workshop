// The KHE calendar on its page: the printed shapes (web/game/<version>.json) on a table. Millimetres, z up inside `root`, as in
// the part's source. A piece lies on the table or on the board, or is held just above the board; nothing here knows the rules.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { fitPoints } from '/workshop/assets/src/frame.js?v=e8e4f30714';
import { keepClear } from '/workshop/assets/src/game.js?v=b764991390';
import { motions } from '/workshop/assets/src/motion.js?v=f8792ab88b';
import { unpack } from '/workshop/assets/src/shapes.js?v=84fe9841c1';

const BLUE = '#1f5fe0', DEEP = '#0f3a96', WHITE = '#f4f3f0', INK = '#2b2b2b', SOOT = '#3f4043', GOLD = '#ffc93c';
const THICK = 4, HELD = 12, SMALL = 0.72;
const TOUCH = 15; // how far above a finger a piece is held, mm
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = new THREE.Quaternion();
// Where the pieces wait: at both sides of the calendar, or in front of it where the picture is narrow.
const BESIDE = [[-94, -22], [-94, 42], [94, -22], [94, 42], [-146, 10], [146, 10], [-94, 106], [94, 106], [-146, 74]];
// There they lie close, in an order in which none touches another however they are turned.
const BEFORE = [[-76, -38], [38, -38], [-69, -82], [-38, -38], [-23, -82], [76, -38], [0, -38], [23, -82], [69, -82]];
// How each version stands and looks. `lean` turns the board's own plane up from the table, in degrees, `lift` holds it off the table
// and `edge` is how far it reaches past its cells; `floor` is the height of the cells' floor. `clear` is the least height of a held piece's
// middle over the table: the longest reaches 33 mm down when it leans. `solid` shapes have thickness, `flush` ones lie on them.
// `tilt` is how steeply the camera looks down, narrow and wide. The day's cells are framed, or filled where the floor is white.
const VERSIONS = {
  'khe-calendar': { lean: 60, lift: 4, edge: 8, floor: 1.6, clear: 36, solid: { blue: BLUE, edges: WHITE }, flush: { labels: '#ffffff' }, grooves: true,
    piece: WHITE, ghost: ['#ffffff', 0.38], chosen: '#3a2a00', frame: 1.7, tilt: [48, 46], beside: BESIDE, before: BEFORE },
  'khe-calendar-v1': { lean: 0, lift: 0, edge: 7, floor: 1.2, clear: 0, solid: { floor: WHITE, rim: BLUE }, flush: { lines: INK, mark: WHITE, days: INK, months: INK },
    piece: SOOT, ghost: [INK, 0.45], chosen: '#0b2a78', tilt: [64, 60],
    beside: [[-88, -6], [88, -6], [-88, 42], [88, 42], [-88, 90], [88, 90], [-88, 138], [88, 138]],
    before: [[-74, -38], [-25, -38], [74, -84], [25, -38], [74, -38], [25, -84], [-25, -84], [-74, -84]] },
};

// A table top of oak: boards from side to side with their grain, a little different each.
function wood() {
  const canvas = document.createElement('canvas'), wide = canvas.width = 1024, high = canvas.height = 1024, pen = canvas.getContext('2d');
  let seed = 11; const dice = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let row = 0; row < 4; row++) {
    const top = row * high / 4, tall = high / 4, tone = dice() * 8;
    pen.save(); pen.beginPath(); pen.rect(0, top, wide, tall); pen.clip();
    pen.fillStyle = `hsl(${27 + tone / 3} 34% ${43 + tone}%)`; pen.fillRect(0, top, wide, tall);
    for (let i = 0; i < 90; i++) {
      const y = top + dice() * tall, bend = (dice() - 0.5) * 26, dark = dice();
      pen.strokeStyle = `hsl(24 38% ${dark > 0.45 ? 30 : 60}% / ${0.05 + dice() * 0.13})`; pen.lineWidth = 0.6 + dice() * 3;
      pen.beginPath(); pen.moveTo(0, y); pen.bezierCurveTo(wide * 0.3, y + bend, wide * 0.7, y - bend, wide, y); pen.stroke();
    }
    pen.fillStyle = 'hsl(22 40% 18% / 0.7)'; pen.fillRect(0, top, wide, 2.5);
    pen.restore();
  }
  const picture = new THREE.CanvasTexture(canvas); picture.colorSpace = THREE.SRGBColorSpace; picture.wrapS = picture.wrapT = THREE.RepeatWrapping; picture.anisotropy = 8;
  return picture;
}

export function makeBoard(canvas, data, { id, lang, homes, middles }) {
  const look = VERSIONS[id], FLOOR = look.floor, OUTER = 60 + look.edge / (Math.sqrt(3) / 2);
  const leaning = new THREE.Quaternion().setFromAxisAngle(X, THREE.MathUtils.degToRad(look.lean));
  const onBoard = (x, y, z) => V(x, y + OUTER, z).applyQuaternion(leaning).add(V(0, 0, look.lift));
  const shapes = unpack(data), scene = new THREE.Scene(), root = new THREE.Group();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  scene.background = new THREE.Color('#7d5a3c');
  root.rotation.x = -Math.PI / 2; scene.add(root);
  const camera = new THREE.PerspectiveCamera(24, 1, 50, 4000);

  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(50), new THREE.MeshBasicMaterial({ color: '#8b8b90', side: THREE.BackSide })));
  for (const [x, y, z, size, power] of [[-22, 30, 14, 14, 6], [30, 20, 12, 8, 2.5]]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(size), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fffaf2').multiplyScalar(power) }));
    lamp.position.set(x, y, z); room.add(lamp);
  }
  const light = () => { const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromScene(room, 0.05).texture; maker.dispose(); };
  light(); scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight('#fff8ec', 2.3); sun.position.set(-150, 380, 230); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 50, far: 900 });
  scene.add(sun);

  const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...more });
  const mesh = (geometry, material, parent, casts = true) => {
    const thing = new THREE.Mesh(geometry, material); thing.castShadow = casts; thing.receiveShadow = true; parent.add(thing); return thing;
  };
  const over = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const oak = wood(); oak.repeat.set(5, 5);
  const table = mesh(new THREE.PlaneGeometry(2400, 2400), plastic('#ffffff', { map: oak, roughness: 0.7 }), root, false); table.position.set(0, 40, -0.05);
  if (shapes.stand) mesh(shapes.stand, plastic(WHITE), root);
  const board = new THREE.Group(); board.quaternion.copy(leaning); board.position.copy(onBoard(0, 0, 0)); root.add(board);
  for (const [name, colour] of Object.entries(look.solid)) mesh(shapes[name], plastic(colour, colour === BLUE ? { roughness: 0.42 } : {}), board);
  if (look.grooves) {
    // The grid is a groove in the print; here its bottom is a deeper blue, to be seen on a small screen.
    const deep = mesh(new THREE.CircleGeometry(60, 6, Math.PI / 6), plastic(DEEP), board, false); deep.position.z = FLOOR - 0.3;
  }
  for (const [name, colour] of Object.entries(look.flush)) mesh(shapes[name] ?? shapes[`${name}-${lang}`], plastic(colour, over), board, false);

  // The cells that stay open are gold.
  const triangle = (half, inset) => { const tip = (half ? -1 : 1) * (20 / Math.sqrt(3) - 2 * inset); return [0, 1, 2].map((i) => new THREE.Vector2(tip * Math.cos(i * 2 * Math.PI / 3), tip * Math.sin(i * 2 * Math.PI / 3))); };
  const frames = [0, 1].map((half) => { const shape = new THREE.Shape(triangle(half, 0.5)); if (look.frame) shape.holes.push(new THREE.Path(triangle(half, look.frame).reverse())); return new THREE.ShapeGeometry(shape); });
  const gold = new THREE.MeshBasicMaterial({ color: GOLD, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); // over the floor and under the letters
  const open = [0, 1, 2].map(() => { const frame = new THREE.Mesh(frames[0], gold); frame.visible = false; board.add(frame); return frame; });

  // Each piece turns round its middle, and its shape is drawn where it lies on 24 December. Its shadow of light says where it would fall.
  const pieces = homes.map(([x, y], k) => {
    const group = new THREE.Group(), material = plastic(look.piece), body = mesh(shapes[`piece-${k + 1}`], material, group);
    body.position.set(-x, -y, -THICK / 2); body.userData.piece = k; root.add(group);
    return { group, body, material };
  });
  const ghost = new THREE.Mesh(shapes['piece-1'], new THREE.MeshBasicMaterial({ color: look.ghost[0], transparent: true, opacity: look.ghost[1], depthWrite: false }));
  const ghostly = new THREE.Group(); ghostly.add(ghost); ghostly.visible = false; root.add(ghostly);

  const turned = (base, { flip, turn }) => {
    const all = base.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Z, turn * Math.PI / 3));
    return flip ? all.multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)) : all;
  };
  let slots = look.beside;
  // Where a piece belongs: `way` on the board, or its own place on the table.
  const spot = (k, piece) => (piece.way ? { at: onBoard(piece.way.x, piece.way.y, FLOOR + THICK / 2), turn: turned(leaning, piece), size: 1 }
    : { at: V(...slots[k], THICK / 2 * SMALL), turn: turned(flat, piece), size: SMALL });

  let size = [1, 1], onLayout = () => {}, where = [];
  const motion = motions(() => { renderer.render(scene, camera); }, () => false);
  function put(k, piece, ms = 260, hop = 14, late = 0) {
    where[k] = piece;
    const { group } = pieces[k], from = { at: group.position.clone(), turn: group.quaternion.clone(), size: group.scale.x }, to = spot(k, piece);
    const step = (t) => {
      group.position.lerpVectors(from.at, to.at, t); group.position.z += Math.sin(Math.PI * t) * hop;
      group.quaternion.slerpQuaternions(from.turn, to.turn, t); group.scale.setScalar(from.size + (to.size - from.size) * t);
      if (t === 1) onLayout(k);
    };
    if (!ms) { motion.stop(k); step(1); motion.wake(); return Promise.resolve(); }
    return motion.move(k, ms, step, late);
  }

  const rays = new THREE.Raycaster(), held = new THREE.Plane(Z, -FLOOR - HELD), toBoard = new THREE.Matrix4();
  const ray = (x, y) => { rays.setFromCamera(new THREE.Vector2(x / size[0] * 2 - 1, 1 - y / size[1] * 2), camera); return rays; };
  // The point of the board's plane, `HELD` above its floor, that lies under a point of the picture.
  function under(x, y) {
    const hit = ray(x, y).ray.applyMatrix4(toBoard.copy(board.matrixWorld).invert()).intersectPlane(held, V(0, 0, 0));
    return hit && [hit.x, hit.y];
  }
  const project = (world) => { const p = world.clone().project(camera); return [(p.x + 1) / 2 * size[0], (1 - p.y) / 2 * size[1]]; };

  let hand = null;
  function follow() {
    const { k, piece, x, y, off, up } = hand, spotted = under(x, y), { group } = pieces[k];
    if (!spotted) return null;
    const middle = [Math.max(-150, Math.min(150, spotted[0] + off[0])), Math.max(-200, Math.min(90, spotted[1] + off[1] + up * hand.rise))];
    group.position.copy(onBoard(...middle, FLOOR + HELD));
    // In front of the stand the board's plane runs under the table, so there the piece comes towards the eye, and looks the same.
    const eye = root.worldToLocal(camera.position.clone()), near = Math.min(1, (eye.z - look.clear) / (eye.z - group.position.z));
    group.position.sub(eye).multiplyScalar(near).add(eye);
    group.quaternion.slerpQuaternions(hand.from.turn, turned(leaning, piece), hand.rise); group.scale.setScalar(hand.from.size + (near - hand.from.size) * hand.rise);
    motion.wake();
    return [spotted[0] + off[0], spotted[1] + off[1] + up];
  }

  // Lifts the piece from how it lies into the hand, or turns it there.
  function raise(next) {
    const { group } = pieces[next.k], mine = hand = { ...next, from: { turn: group.quaternion.clone(), size: group.scale.x }, rise: 0 };
    motion.move('hand', 160, (t) => { if (hand === mine) { mine.rise = t; follow(); } });
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    size = [w, h]; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
    const [clear, under] = keepClear(canvas), free = w - clear, low = h - under;
    const narrow = free / low < 1.15, was = slots; slots = narrow ? look.before : look.beside;
    camera.setViewOffset(free, low, -clear, 0, w, h);
    const aim = V(0, 30, 0), reach = 21;
    const points = [onBoard(0, OUTER, 5), ...[-60, 60].flatMap((x) => [onBoard(x, 35, 5), onBoard(x, -35, 5)]), ...slots.flatMap(([x, y]) => [-reach, reach].flatMap((dx) => [-reach, reach].map((dy) => V(x + dx, y + dy, 0))))].map((point) => root.localToWorld(point).sub(aim).toArray());
    const { distance, lift, back, up } = fitPoints(points, 0, THREE.MathUtils.degToRad(look.tilt[narrow ? 0 : 1]), camera.fov, free / low, Math.min(1 - 20 / free, 1 - 28 / low));
    aim.addScaledVector(V(...up), lift);
    camera.position.copy(aim).addScaledVector(V(...back), distance); camera.lookAt(aim); camera.updateMatrixWorld();
    if (was !== slots) for (const [k, piece] of where.entries()) put(k, piece, 0);
    for (const k of pieces.keys()) onLayout(k);
    motion.wake();
  }
  root.updateWorldMatrix(true, true);
  new ResizeObserver(resize).observe(canvas);
  canvas.addEventListener('webglcontextrestored', () => { light(); motion.wake(); }); // three.js brings back the rest itself
  // Frames are drawn only while something moves, and none off the screen.
  new IntersectionObserver((seen) => { motion.away = !seen.at(-1).isIntersecting; motion.wake(); }).observe(canvas);
  motion.ready = true;
  resize();

  return {
    set onLayout(f) { onLayout = f; for (const k of pieces.keys()) f(k); },
    put,
    // Which piece is at a point of the picture. A finger may miss it by a little.
    pieceAt(x, y, slack = 0) {
      const tries = [[0, 0], ...(slack ? [0.5, 1].flatMap((part) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [Math.cos(i * Math.PI / 4) * slack * part, Math.sin(i * Math.PI / 4) * slack * part])) : [])];
      for (const [dx, dy] of tries) {
        const hit = ray(x + dx, y + dy).intersectObjects(pieces.map(({ body }) => body))[0];
        if (hit) return hit.object.userData.piece;
      }
      return -1;
    },
    // Takes a piece off the table or the board and holds it at the pointer; `carry` says where its middle is over the board.
    take(k, piece, x, y, finger) {
      motion.stop(k);
      const { group } = pieces[k], grabbed = under(x, y), own = under(...project(root.localToWorld(group.position.clone())));
      raise({ k, piece, x, y, up: finger ? TOUCH : 0, off: grabbed && own ? [own[0] - grabbed[0], own[1] - grabbed[1]] : [0, 0] });
    },
    carry(x, y) { if (!hand) return null; hand.x = x; hand.y = y; return follow(); },
    // The held piece turned or flipped, about its own middle.
    twist(piece) {
      if (hand) raise({ ...hand, piece, off: [hand.off[0], hand.off[1] + hand.up], up: 0 });
    },
    drop() { hand = null; ghostly.visible = false; motion.stop('hand'); motion.wake(); },
    // Where the held piece would fall, or nowhere.
    show(k, way) {
      ghostly.visible = Boolean(way);
      if (way) {
        ghost.geometry = shapes[`piece-${k + 1}`]; ghost.position.copy(pieces[k].body.position);
        ghostly.position.copy(onBoard(way.x, way.y, FLOOR + THICK / 2)); ghostly.quaternion.copy(turned(leaning, way));
      }
      motion.wake();
    },
    open(cells, layout) {
      for (const [i, cell] of cells.entries()) {
        open[i].geometry = frames[layout[cell][2]]; open[i].position.set(...middles[cell], FLOOR); open[i].visible = true;
      }
      motion.wake();
    },
    // The pieces to lift are gold, and the chosen one a little.
    tint(lift, chosen) {
      for (const [k, { material }] of pieces.entries()) {
        material.color.set(lift.includes(k) ? GOLD : look.piece); material.emissive.set(k === chosen && !lift.includes(k) ? look.chosen : '#000000');
      }
      motion.wake();
    },
    // Every piece hops in turn, from the top down.
    async cheer() {
      const order = where.map((piece, k) => [piece.way?.y ?? 0, k]).sort((a, b) => b[0] - a[0]);
      await Promise.all(order.map(([, k], i) => put(k, where[k], 420, 12, i * 70)));
    },
    box(k) {
      const { group, body } = pieces[k]; group.updateWorldMatrix(true, true);
      const { min, max } = body.geometry.boundingBox ?? (body.geometry.computeBoundingBox(), body.geometry.boundingBox);
      const spots = [min.x, max.x].flatMap((x) => [min.y, max.y].map((y) => project(body.localToWorld(V(x, y, THICK / 2)))));
      const [xs, ys] = [0, 1].map((axis) => spots.map((point) => point[axis]));
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    },
  };
}
