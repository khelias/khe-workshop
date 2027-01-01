// Windmill's board on its page: the printed shapes (web/game/windmill.json) on a cloth in a summer meadow. Millimetres, z up inside
// `root` and 0 where the gears lie, as in the part's source.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { fitPoints } from '/workshop/assets/src/frame.js?v=e8e4f30714';
import { keepClear, whileSeen } from '/workshop/assets/src/game.js?v=339767be11';
import { calm as calmly } from '/workshop/assets/src/motion.js?v=93e2a34bd2';
import { unpack } from '/workshop/assets/src/shapes.js?v=84fe9841c1';
import { CRANK, NEAR, PEGS } from '/workshop/assets/src/windmill-rules.js?v=36010ad194';

const FULL = Math.PI * 2;
const KINDS = { gear: ['gear'], crank: ['stone', 'handle'], mill: ['wheel', 'tower', 'sails', 'cloth'], roof: ['roof'] };
// The colour of each shape is that of its item in part.json's assembly.
const ITEMS = { board: 'board', peg: 'board', 'crank-peg': 'board', road: 'road', daisy: 'daisies', gear: 'gears', stone: 'stone', handle: 'handle', wheel: 'wheels', tower: 'towers', sails: 'sails', cloth: 'cloths' };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const shaped = (list) => { const made = new THREE.BufferGeometry(); made.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); made.computeVertexNormals(); return made; };
function instances(geometry, material, count, place) {
  const all = new THREE.InstancedMesh(geometry, material, count), one = new THREE.Object3D();
  for (let i = 0; i < count; i += 1) { place(one, i); one.updateMatrix(); all.setMatrixAt(i, one.matrix); }
  all.receiveShadow = true;
  return all;
}

// The printed things as meshes, from their shapes and `model`: the numbers of layout.scad, the `daisies` ([x, y, size, turn] each) and
// the `colours` of the assembly.
export function printed(data, model) {
  const { step, thick, tower, roof_foot: foot, daisies, colours } = model, shapes = unpack(data), materials = {};
  const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...more }), flat = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const of = (name) => colours[ITEMS[name]], height = { sails: tower, cloth: tower, roof: foot };
  const xy = PEGS.map(([q, s]) => [step * (q + s / 2), step * s * Math.sqrt(3) / 2]), sides = [colours['blue-roof'], colours['red-roofs']];
  // Two arrows round a gear's middle say which way it turns: the screen's help and the rules', not printed.
  const arrow = shaped([0, Math.PI].flatMap((from) => {
    const point = (r, turn) => [r * Math.cos(from + turn), r * Math.sin(from + turn), 0], made = [];
    for (let k = 0; k < 10; k += 1) { const [a, b, c, d] = [point(8, k * 0.17), point(10.4, k * 0.17), point(10.4, k * 0.17 + 0.17), point(8, k * 0.17 + 0.17)]; made.push(a, b, c, a, c, d); }
    return [...made, point(6.7, 1.7), point(11.7, 1.7), point(9.2, 2.2)].flat();
  }));
  const inks = sides.map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false, side: THREE.DoubleSide }));
  return {
    shapes, xy, sides, colour: of,
    board() {
      const board = new THREE.Group(), ground = new THREE.Mesh(shapes.board, plastic(of('board'))), road = new THREE.Mesh(shapes.road, plastic(of('road'), flat));
      const thin = xy.filter((_, i) => i !== CRANK), pegs = instances(shapes.peg, ground.material, thin.length, (one, i) => one.position.set(...thin[i], 0));
      const middle = new THREE.Mesh(shapes['crank-peg'], ground.material);
      ground.castShadow = pegs.castShadow = middle.castShadow = ground.receiveShadow = road.receiveShadow = true;
      board.add(ground, road, pegs, middle, instances(shapes.daisy, plastic(of('daisy'), flat), daisies.length, (one, i) => {
        const [x, y, size, turn] = daisies[i];
        one.position.set(x, y, 0); one.scale.set(size, size, 1); one.rotation.z = THREE.MathUtils.degToRad(turn);
      }));
      return board;
    },
    // A `gear`, the `crank`, a `mill` or the `roof` of a side, at the height where it stands on its peg.
    add(kind, side) {
      const group = new THREE.Group();
      for (const name of KINDS[kind]) {
        const colour = kind === 'roof' ? sides[side] : of(name), mesh = new THREE.Mesh(shapes[name], materials[colour] ??= plastic(colour));
        mesh.castShadow = mesh.receiveShadow = true; mesh.position.z = height[name] ?? 0;
        group.add(mesh);
      }
      return group;
    },
    // The arrows on top of a gear, and which way they point.
    mark() { const mark = new THREE.Mesh(arrow, inks[0]); mark.position.z = thick + 0.3; return mark; },
    point(mark, side) { mark.material = inks[side]; mark.scale.y = side ? 1 : -1; },
  };
}

function painted(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

export async function makeBoard(canvas, data, model) {
  const calm = calmly.matches;
  let seed = 5;
  const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  const scene = new THREE.Scene(), root = new THREE.Group(), kit = printed(data, model);
  const { base: FLOOR, thick: GEAR, peg_top: PEG, tower: SAILS } = model, TOOTH = FULL / model.teeth, XY = kit.xy;
  root.rotation.x = -Math.PI / 2; scene.add(root);
  scene.background = new THREE.Color('#5f9c3f');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.02;
  const camera = new THREE.PerspectiveCamera(26, 1, 60, 6000);
  const mesh = (geometry, material, parent = root) => { const made = new THREE.Mesh(geometry, material); parent.add(made); return made; };
  const lit = (color, more) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...more });

  // A clear day: the sky's own light from above, the grass's from below, and the sun.
  const day = new THREE.Scene(), sky = new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; void main(){ float h = normalize(d).y; vec3 c = mix(vec3(.82, .9, .96), vec3(.3, .55, .92), smoothstep(0., .8, h));
      gl_FragColor = vec4(h < 0. ? vec3(.2, .34, .1) : c, 1.); }` });
  mesh(new THREE.SphereGeometry(50, 32, 24), sky, day);
  mesh(new THREE.SphereGeometry(7), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2d8').multiplyScalar(9) }), day).position.set(-24, 32, -16);
  const light = () => { const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromScene(day, 0.03).texture; maker.dispose(); };
  light(); scene.environmentIntensity = 0.62;
  canvas.addEventListener('webglcontextrestored', light); // three.js brings back the rest itself
  const sun = new THREE.DirectionalLight('#fff0d2', 3); sun.position.set(-270, 420, 130); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.5;
  Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 80, far: 1000 }); scene.add(sun);

  // The meadow, mown grass by the square.
  const GROUND = FLOOR - 3;
  const mown = painted(1024, (pen, size) => {
    pen.fillStyle = '#5e9a3c'; pen.fillRect(0, 0, size, size);
    for (let i = 0; i < 70; i += 1) {
      const x = random() * size, y = random() * size, r = 60 + random() * 190, colour = random() < 0.5 ? '122,176,70' : '58,112,44';
      for (const [dx, dy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) { // over the edges too, so that the squares join
        const patch = pen.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        patch.addColorStop(0, `rgba(${colour},.34)`); patch.addColorStop(1, `rgba(${colour},0)`);
        pen.fillStyle = patch; pen.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
      }
    }
    pen.lineCap = 'round';
    for (let i = 0; i < 15000; i += 1) {
      const x = random() * size, y = random() * size, turn = random() * FULL, long = 7 + random() * 13;
      pen.strokeStyle = ['#79b64a', '#4b8433', '#8fc657', '#3f7430', '#67a541'][i % 5];
      pen.globalAlpha = 0.5 + random() * 0.4; pen.lineWidth = 1.2 + random() * 1.3;
      pen.beginPath(); pen.moveTo(x, y);
      pen.quadraticCurveTo(x + Math.cos(turn) * long * 0.6, y + Math.sin(turn) * long * 0.6, x + Math.cos(turn + 0.5) * long, y + Math.sin(turn + 0.5) * long);
      pen.stroke();
    }
  });
  mown.wrapS = mown.wrapT = THREE.RepeatWrapping; mown.repeat.set(9, 9);
  const meadow = mesh(new THREE.PlaneGeometry(3200, 3200), new THREE.MeshStandardMaterial({ map: mown, roughness: 1 }));
  meadow.position.z = GROUND; meadow.receiveShadow = true;

  // A linen cloth under the board, so that its green stands out; it lies flat under the board and in folds round it.
  const CLOTH = 356, ASKEW = 0.2;
  const linen = painted(1024, (pen, size) => {
    pen.fillStyle = '#efe7d3'; pen.fillRect(0, 0, size, size);
    for (const [from, wide, strength] of [[44, 26, 0.78], [84, 8, 0.78], [104, 4, 0.6]]) {
      pen.fillStyle = `rgba(47,111,190,${strength})`;
      for (const at of [from, size - from - wide]) { pen.fillRect(at, 0, wide, size); pen.fillRect(0, at, size, wide); }
    }
    for (let i = 0; i < size; i += 3) {
      pen.fillStyle = `rgba(110,90,50,${0.03 + random() * 0.07})`; pen.fillRect(i, 0, 1, size);
      pen.fillStyle = `rgba(255,255,255,${0.05 + random() * 0.12})`; pen.fillRect(0, i, size, 1);
    }
  });
  const weave = new THREE.PlaneGeometry(CLOTH, CLOTH, 60, 60), points = weave.attributes.position;
  for (let i = 0; i < points.count; i += 1) {
    const x = points.getX(i), y = points.getY(i), out = Math.max(0, (Math.hypot(x, y) - 128) / 90);
    points.setXYZ(i, x + 2.4 * Math.sin(y * 0.03) * out, y + 2.4 * Math.sin(x * 0.026 + 2) * out,
      out * (1.9 * Math.sin(x * 0.045 + 1.3) * Math.cos(y * 0.038) + 1.2 * Math.sin(y * 0.07 + x * 0.02) + 1.6));
  }
  weave.computeVertexNormals();
  const cloth = mesh(weave, new THREE.MeshStandardMaterial({ map: linen, roughness: 0.95, side: THREE.DoubleSide }));
  cloth.position.z = FLOOR; cloth.rotation.z = ASKEW; cloth.receiveShadow = cloth.castShadow = true;
  const beside = (least, most) => { // somewhere in the grass, not on the cloth
    for (;;) {
      const turn = random() * FULL, r = least + (most - least) * Math.sqrt(random()), x = Math.cos(turn) * r, y = Math.sin(turn) * r;
      const c = Math.cos(ASKEW), s = Math.sin(ASKEW);
      if (Math.max(Math.abs(x * c + y * s), Math.abs(y * c - x * s)) > CLOTH / 2 + 5) return [x, y, turn];
    }
  };

  // Blades of grass and flowers, which sway in the wind.
  const wind = { value: 0 }, tint = new THREE.Color();
  const swaying = (color, count, geometry, place) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wind = wind;
      shader.vertexShader = `uniform float wind;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 foot = vec3(instanceMatrix[3]); float bend = position.z * position.z * .012;
        transformed.x += bend * (sin(wind * 1.6 + foot.x * .02 + foot.y * .013) + .6); transformed.y += bend * .5 * cos(wind * 1.3 + foot.y * .02);`);
    };
    const all = instances(geometry, material, count, place);
    root.add(all);
    return all;
  };
  const blade = shaped([-1.2, 0, 0, 1.2, 0, 0, 0.9, 0.6, 7, -1.2, 0, 0, 0.9, 0.6, 7, -0.9, 0.6, 7, -0.9, 0.6, 7, 0.9, 0.6, 7, 0, 2.6, 13]);
  for (let i = 0; i < 9; i += 1) blade.attributes.normal.setXYZ(i, 0, 0.25, 0.97); // lit as the ground is
  const BLADES = 5200, blades = swaying('#ffffff', BLADES, blade, (one) => {
    const [x, y] = beside(125, 540);
    one.position.set(x, y, GROUND); one.rotation.set(0, 0, random() * FULL); one.scale.set(1, 1, 0.6 + random() * 0.9);
  });
  for (let i = 0; i < BLADES; i += 1) blades.setColorAt(i, tint.set(['#6fae43', '#588f38', '#86bf52', '#4c8232'][i % 4]));
  const petals = (count, long, wide) => shaped(Array.from({ length: count }, (_, k) => {
    const c = Math.cos(k / count * FULL), s = Math.sin(k / count * FULL), point = (x, y, z) => [x * c - y * s, x * s + y * c, z + 9];
    const [foot, right, end, left] = [point(0.6, 0, 0), point(long * 0.6, -wide, 0.5), point(long, 0, 0.2), point(long * 0.6, wide, 0.5)];
    return [foot, right, end, foot, end, left];
  }).flat(2));
  const flowers = Array.from({ length: 150 }, () => [...beside(134, 480), 0.75 + random() * 0.6]);
  const heart = new THREE.SphereGeometry(1.7, 10, 8); heart.scale(1, 1, 0.6); heart.translate(0, 0, 9.6);
  for (const [list, head, colour, middle] of [[flowers.slice(0, 95), petals(11, 6, 1.1), '#fdfdf6', '#f4b51e'], [flowers.slice(95), petals(5, 4.6, 1.9), '#ffd21f', '#e39a10']]) {
    for (const [geometry, paint] of [[head, colour], [heart, middle]]) swaying(paint, list.length, geometry, (one, i) => {
      const [x, y, turn, size] = list[i];
      one.position.set(x, y, GROUND); one.rotation.set(0, 0, turn); one.scale.setScalar(size);
    });
  }

  // The shadow of a cloud drifts over it all.
  const cloud = painted(256, (pen, size) => {
    pen.fillStyle = '#fff'; pen.fillRect(0, 0, size, size);
    for (let i = 0; i < 26; i += 1) {
      const x = 60 + random() * 136, y = 90 + random() * 76, r = 24 + random() * 34, puff = pen.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, 'rgba(130,150,175,.055)'); puff.addColorStop(1, 'rgba(120,140,170,0)');
      pen.fillStyle = puff; pen.fillRect(0, 0, size, size);
    }
  });
  const shade = mesh(new THREE.PlaneGeometry(1000, 800), new THREE.MeshBasicMaterial({ map: cloud, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, depthWrite: false, toneMapped: false }));
  shade.position.z = SAILS + 26; shade.renderOrder = 9; shade.visible = !calm;

  root.add(kit.board());

  // What stands on the pegs. All of it turns by one `drive`, half against the other half; `slip` is how far a gear still is from where
  // its teeth fit its neighbours'.
  const things = new Map(), leaving = [];
  let drive = 0, speed = 0.55, clock = 0, pace = 0.6;
  const near = (turn) => turn - TOOTH * Math.round(turn / TOOTH);
  const goal = (thing) => thing.base + (thing.way < 0 ? 0 : thing.way ? drive : -drive);
  const angle = (thing) => goal(thing) + thing.slip;

  // Where a gear would go, one that would jam, the free pegs and the last gear laid.
  const ghost = new THREE.Group(), ghostMark = kit.mark(), cross = new THREE.Group();
  mesh(kit.shapes.gear, new THREE.MeshStandardMaterial({ color: kit.colour('gear'), transparent: true, opacity: 0.6, roughness: 0.6 }), ghost);
  ghost.add(ghostMark);
  for (const turn of [Math.PI / 4, -Math.PI / 4]) mesh(new THREE.BoxGeometry(15, 3, 1.2), lit('#fff7e6'), cross).rotation.z = turn;
  root.add(ghost, cross);
  const spots = instances(new THREE.CircleGeometry(4.2, 28), lit('#ffd21f'), PEGS.length, () => {}), spot = new THREE.Matrix4();
  spots.frustumCulled = false; root.add(spots);
  const halo = mesh(new THREE.TorusGeometry(16.6, 0.7, 8, 60), lit('#fff3bf', { transparent: true }));
  for (const hidden of [ghost, cross, halo, spots]) hidden.visible = false;
  let refusal = 0, rest = 0;
  const settled = () => { refusal = 0; cross.visible = ghost.visible = false; };
  const meshed = (i, among) => { const by = NEAR[i].map((j) => things.get(j)).find((thing) => thing && among(thing)); return by ? TOOTH / 2 - by.body.rotation.z : 0; }; // a turn that fits a neighbour's teeth

  // Petals in the winner's colour, which the wind brings when a mill starts.
  const FLYING = 90, petal = new THREE.Object3D(), bits = Array.from({ length: FLYING }, () => ({ life: 0 }));
  const flying = new THREE.InstancedMesh(new THREE.CircleGeometry(2.1, 7), new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.7 }), FLYING);
  flying.frustumCulled = false; root.add(flying);
  for (let i = 0; i < FLYING; i += 1) flying.setColorAt(i, tint.set('#ffffff'));
  let nextBit = 0;
  function fly(dt) {
    flying.visible = bits.some((bit) => bit.life > 0);
    if (!flying.visible) return;
    for (const [k, bit] of bits.entries()) {
      bit.life -= dt;
      if (bit.life > 0) {
        bit.vz -= 34 * dt; bit.vx += 18 * dt; bit.x += bit.vx * dt; bit.y += bit.vy * dt; bit.z += bit.vz * dt;
        if (bit.z < FLOOR + 1) { bit.z = FLOOR + 1; bit.vx = bit.vy = 0; }
        petal.position.set(bit.x, bit.y, bit.z); petal.rotation.set(clock * 5 + bit.turn, clock * 4 + bit.turn, 0);
      }
      petal.scale.setScalar(Math.max(0.001, Math.min(1, bit.life * 2)));
      petal.updateMatrix(); flying.setMatrixAt(k, petal.matrix);
    }
    flying.instanceMatrix.needsUpdate = true;
  }

  // The camera: the whole board in the picture under the players' names, turned by a drag.
  const view = { turn: 0.12, up: 1, size: [1, 1], under: 0 }, NAMES = 54, ROOM = 10, rim = [], p = V();
  for (let k = 0; k < 16; k += 1) for (const z of [FLOOR, GEAR + 8]) rim.push([130 * Math.cos(k * FULL / 16), z, 130 * Math.sin(k * FULL / 16)]);
  function aim() {
    const [w, h] = view.size, low = h - NAMES - view.under;
    const { distance, lift, back, up } = fitPoints(rim, view.turn, view.up, camera.fov, w / low, 1 - 2 * ROOM / Math.min(w, low));
    const middle = V(...up).multiplyScalar(lift);
    camera.position.set(...back).multiplyScalar(distance).add(middle); camera.lookAt(middle);
    camera.setViewOffset(w, low, 0, -NAMES, w, h); camera.updateMatrixWorld();
  }
  let sharp = 2, narrow = null, ready = false;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    view.size = [w, h]; [, view.under] = keepClear(canvas);
    if (narrow !== w < h * 1.2) { narrow = w < h * 1.2; view.up = narrow ? 1.12 : 0.9; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, sharp)); renderer.setSize(w, h, false);
    aim();
    if (ready) draw();
  }

  const waits = new Set();
  function step(dt) {
    clock += dt; wind.value = calm ? 0 : clock;
    speed += (pace - speed) * Math.min(1, dt * 2.4); drive = (drive + speed * dt * (calm ? 0.35 : 1)) % FULL;
    for (const wait of [...waits]) { wait.left -= dt; if (wait.left <= 0) { waits.delete(wait); wait.done(); } }
    for (const thing of things.values()) {
      if (thing.late > 0) { thing.late -= dt; continue; }
      thing.group.visible = true;
      thing.fall = Math.max(0, thing.fall - dt * 3.6); thing.slip *= Math.exp(-dt * 14);
      thing.group.position.z = thing.fall ** 2 * 70; thing.body.rotation.z = angle(thing) + thing.fall ** 2 * 1.6;
      if (thing.roof) { thing.lid = Math.max(0, thing.lid - dt * 2.4); thing.roof.position.z = thing.lid ** 2 * 46; }
    }
    for (const thing of [...leaving]) {
      thing.out += dt * (calm ? 9 : 2.6);
      thing.group.position.z = (1 - (1 - Math.min(1, thing.out)) ** 3) * 60; thing.group.scale.setScalar(Math.max(0.001, 1 - thing.out));
      if (thing.out >= 1) { root.remove(thing.group); leaving.splice(leaving.indexOf(thing), 1); }
    }
    if (refusal) {
      refusal = Math.max(0, refusal - dt * 1.3);
      ghost.position.z = 7 + 5 * refusal; ghost.rotation.z = rest + (calm ? 0 : Math.sin(refusal * 34) * 0.07 * refusal);
      if (!refusal) settled();
    }
    halo.material.opacity = calm ? 1 : 0.75 + 0.25 * Math.sin(clock * 4);
    shade.position.x = (clock * 26 + 300) % 1900 - 950; shade.position.y = 60 * Math.sin(clock * 0.07);
    fly(dt);
  }
  let odd = false;
  function draw() { odd = !odd; renderer.shadowMap.needsUpdate = odd; renderer.render(scene, camera); } // the shadow every other frame is enough

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), plane = new THREE.Plane(V(0, 1, 0), -4);
  // The programs first, off the main thread where the browser can, so that the page does not stop at the first picture.
  resize();
  await Promise.race([renderer.compileAsync(scene, camera), new Promise((lost) => { canvas.addEventListener('webglcontextlost', lost, { once: true }); })]);
  ready = true;
  draw();
  new ResizeObserver(resize).observe(canvas);
  whileSeen(canvas, renderer, (dt) => { step(Math.min(0.05, dt)); draw(); }, () => { sharp = 1; resize(); });

  return {
    // By the time that is drawn, so a game waits while nobody sees it.
    wait: (seconds) => new Promise((done) => { waits.add({ left: seconds, done }); }),
    set pace(turns) { pace = turns; },
    clear() { for (const i of [...things.keys()]) this.drop(i); this.last(-1); this.ghost(-1); },
    // A `crank`, a `mill` or a `gear` onto peg i, `late` seconds from now.
    add(i, kind, late = 0) {
      if (refusal) settled();
      const group = new THREE.Group(), body = kit.add(kind), thing = { group, body, way: -1, base: 0, slip: 0, fall: calm ? 0 : 1, late: calm ? 0 : late };
      if (kind === 'gear') { thing.mark = kit.mark(); thing.mark.visible = false; body.add(thing.mark); }
      group.add(body); group.position.set(...XY[i], 0); group.visible = false; root.add(group); things.set(i, thing);
    },
    drop(i) { const thing = things.get(i); things.delete(i); thing.out = 0; leaving.push(thing); },
    // The angle of every gear: a tooth on +x for one way and half a tooth further for the other, and from there as many whole teeth as
    // bring it closest to where it stood, or a mill's sails would jump.
    settle(board) {
      const seen = new Set();
      const go = (first, live) => {
        const open = [[first, 0]]; seen.add(first);
        while (open.length) {
          const [i, way] = open.pop(), thing = things.get(i), was = angle(thing);
          thing.way = live ? way : -1; thing.base = way ? TOOTH / 2 : 0;
          const off = was - goal(thing); thing.slip = near(off); thing.base += off - thing.slip;
          if (thing.mark) { thing.mark.visible = live; kit.point(thing.mark, way); }
          for (const j of NEAR[i]) if (board.on[j] && !seen.has(j)) { seen.add(j); open.push([j, 1 - way]); }
        }
      };
      go(CRANK, true);
      for (const i of things.keys()) if (!seen.has(i)) go(i, false);
    },
    // The roof of the one whose way mill i turns, or none.
    crown(i, side) {
      const thing = things.get(i);
      if (thing.roof) thing.body.remove(thing.roof);
      thing.roof = side < 0 ? null : kit.add('roof', side);
      if (thing.roof) { thing.lid = calm ? 0 : 1; thing.body.add(thing.roof); }
    },
    petals(i, side, count) {
      if (calm) return;
      const [x, y] = XY[i];
      for (let k = 0; k < count; k += 1) {
        const turn = random() * FULL, push = 24 + random() * 46;
        nextBit = (nextBit + 1) % FLYING;
        bits[nextBit] = { life: 1.6 + random() * 1.4, x, y, z: SAILS + 4, vx: Math.cos(turn) * push + 26, vy: Math.sin(turn) * push, vz: 26 + random() * 40, turn: random() * FULL };
        flying.setColorAt(nextBit, tint.set(k % 3 ? kit.sides[side] : '#fff8e2'));
      }
      flying.instanceColor.needsUpdate = true;
    },
    free(list) {
      for (const [k, i] of list.entries()) spots.setMatrixAt(k, spot.makeTranslation(...XY[i], PEG + 0.15));
      spots.count = list.length; spots.visible = list.length > 0; spots.instanceMatrix.needsUpdate = true;
    },
    last(i) { halo.visible = i >= 0; if (i >= 0) halo.position.set(...XY[i], GEAR); },
    // Where the next gear would go and `side`, the way it would turn there, -1 for one that would stand; i -1 for nowhere.
    ghost(i, side = -1) {
      if (refusal && i < 0) return;
      settled();
      if (i < 0) return;
      ghost.visible = true; ghost.position.set(...XY[i], 1.5); ghost.rotation.z = meshed(i, (thing) => side < 0 || thing.way >= 0);
      ghostMark.visible = side >= 0; if (side >= 0) kit.point(ghostMark, side);
    },
    // A gear that would jam shakes over its peg.
    refuse(i) {
      refusal = 1; rest = meshed(i, () => true);
      ghost.visible = cross.visible = true; ghostMark.visible = false;
      ghost.position.set(...XY[i], 7); cross.position.set(...XY[i], GEAR + 14);
    },
    turn(dx, dy) { view.turn -= dx * 0.006; view.up = Math.min(1.5, Math.max(0.5, view.up + dy * 0.005)); aim(); },
    // The peg under a point of the picture, or -1, and where on the picture a peg is.
    pick(x, y) {
      const [w, h] = view.size;
      ray.setFromCamera(pointer.set(x / w * 2 - 1, 1 - y / h * 2), camera);
      if (!ray.ray.intersectPlane(plane, p)) return -1;
      const far = XY.map(([a, b]) => Math.hypot(a - p.x, b + p.z)), i = far.indexOf(Math.min(...far));
      return far[i] < 15.6 ? i : -1;
    },
    where(i) { p.set(XY[i][0], 4, -XY[i][1]).project(camera); return [(p.x + 1) / 2 * view.size[0], (1 - p.y) / 2 * view.size[1]]; },
  };
}
