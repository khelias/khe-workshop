// Blind Scale's board on its page: the printed shapes (web/game/blind-scale.json) at night, lit by the moon. Millimetres, z up inside
// `root`, as in the part's source.
import * as THREE from '../vendor/three/three.module.js';
import { calm as calmly } from './motion.js';
import { STONES, isOpen } from './blind-scale-rules.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), rad = THREE.MathUtils.degToRad;
const TILT = rad(7.2), STONE = 21, HIGH = 18.2, LANE = [11.75, -11.75, 35.25, -35.25];
const BLUE = '#2a3fd0', WHITE = '#f6f3ea', BLACK = '#15151c';
const calm = calmly.matches;
const ease = (t) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

function shapes(data) {
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer, out = {};
  for (const [name, m] of Object.entries(data)) {
    const q = new Uint16Array(bytes(m.points)), p = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) p[i] = m.low[i % 3] + q[i] / 65535 * m.size[i % 3];
    const g = out[name] = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(m.normals)), 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(m.index)), 1));
  }
  return out;
}
function rounded(w, h, r) {
  const s = new THREE.Shape(), a = w / 2, b = h / 2;
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2);
  s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, 1.5 * Math.PI);
  return s;
}
function glowPicture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const fade = x.createLinearGradient(0, 128, 0, 180); fade.addColorStop(0, '#000'); fade.addColorStop(1, 'transparent');   // gone before it meets the floor
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = fade; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeBoard(canvas, data) {
  const G = shapes(data), scene = new THREE.Scene(), root = new THREE.Group(), tweens = new Set();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  root.rotation.x = -Math.PI / 2; scene.add(root);
  const camera = new THREE.PerspectiveCamera(26, 1, 50, 5000);

  // Night: a sky that brightens to the horizon, which is also the colour the far forest fades into.
  const HAZE = '#2c3fc4';
  scene.fog = new THREE.Fog(HAZE, 560, 1700);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying float h; void main(){ vec3 low = vec3(.025,.05,.55), high = vec3(.002,.0025,.03); gl_FragColor = vec4(mix(low, high, smoothstep(0., .3, h)), 1.);
      #include <colorspace_fragment>
    }` }));
  scene.add(sky);
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50), new THREE.MeshBasicMaterial({ color: '#26348f', side: THREE.BackSide })));
  for (const [x, y, z, s, k] of [[-20, 30, 20, 16, 5], [28, 18, 10, 9, 2], [0, 12, -30, 14, 1.5]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(s), new THREE.MeshBasicMaterial({ color: new THREE.Color('#dfe6ff').multiplyScalar(k) })); m.position.set(x, y, z); env.add(m);
  }
  const light = () => { scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.05).texture; };
  light(); scene.environmentIntensity = 0.42;
  canvas.addEventListener('webglcontextrestored', light);   // three.js brings back the rest itself

  const key = new THREE.DirectionalLight('#cfd8ff', 1.25); key.position.set(-150, 330, 210); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.5;
  Object.assign(key.shadow.camera, { left: -330, right: 330, top: 330, bottom: -330, near: 50, far: 900 });
  scene.add(key);
  const fill = new THREE.DirectionalLight('#fff1dc', 1.15); fill.position.set(60, 90, 330); scene.add(fill);
  const lamp = (power, y, z) => { const l = new THREE.PointLight('#ffd68a', power, 420, 1.7); l.position.set(0, y, z); root.add(l); };
  lamp(3300, 0, 84); lamp(420, -38, 16);

  const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.52, ...more });
  const blue = plastic(BLUE), white = plastic(WHITE), black = plastic(BLACK, { roughness: 0.42 });
  const ink = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, inks = [plastic(BLACK, ink), plastic(BLUE, ink)];
  const mesh = (geometry, material, parent = root, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material); m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); parent.add(m); return m;
  };

  const floor = mesh(new THREE.CircleGeometry(2600, 64), plastic('#1a2590', { roughness: 0.95 })); floor.castShadow = false; floor.position.z = -0.1;
  mesh(G.ground, blue);
  const moon = mesh(G.moon, plastic('#ffe2a0', { emissive: '#ffcf6b', emissiveIntensity: 0.78 })); moon.castShadow = false;
  mesh(G.bar, blue, root, 0, 0, 50);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowPicture([[0, 'rgba(255,220,140,.75)'], [0.3, 'rgba(255,205,120,.3)'], [0.6, 'rgba(150,160,255,.1)'], [1, 'rgba(90,110,255,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.scale.setScalar(250); halo.position.set(0, 14, 52); root.add(halo);

  // The bats and the cups rock together.
  const swing = new THREE.Group(); swing.position.z = 50; root.add(swing);
  for (const s of [-1, 1]) mesh(G.bat, black, swing, 0, 8.8 * s, 0).rotation.z = s > 0 ? 0 : Math.PI;   // the pads face the moon
  const cups = [1, -1].map((s) => { const c = new THREE.Group(); c.position.set(76 * s, 0, -12); swing.add(c); mesh(G.cup, black, c); return c; });

  // My rack in front, the owl's behind.
  const racks = [0, Math.PI].map((turn) => { const r = new THREE.Group(); r.rotation.z = turn; r.position.y = turn ? 122 : -122; root.add(r); mesh(G.rack, blue, r); return r; });

  // Forest: the same spruces as the scale's own, larger with distance.
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tree = new THREE.LatheGeometry([[7.5, 0], [2.2, 26.6], [1.5, 28], [0, 28.4]].map(([r, h]) => new THREE.Vector2(r, h)), 24); tree.rotateX(Math.PI / 2);
  const forest = new THREE.InstancedMesh(tree, plastic('#2233b8', { roughness: 0.8 }), 150), m4 = new THREE.Matrix4();
  for (let i = 0; i < 150; i++) {
    const far = i / 150, y = 250 + far * 1100, x = (rnd() - 0.5) * (900 + far * 1500), s = 2 + rnd() * 2.6 + far * 2.4;
    m4.compose(V(Math.abs(x) < 95 && far < 0.25 ? x + 190 * Math.sign(x || 1) : x, y, 0), new THREE.Quaternion(), V(s, s, s * (1 + rnd() * 0.5))); forest.setMatrixAt(i, m4);
  }
  root.add(forest);
  const dots = new Float32Array(3 * 130);
  for (let i = 0; i < 130; i++) { const a = rnd() * Math.PI - Math.PI / 2, h = 0.1 + rnd() * 0.75; dots.set([Math.sin(a) * 2400 * Math.cos(h), Math.sin(h) * 2400, -Math.cos(a) * 2400 * Math.cos(h)], 3 * i); }
  const starry = new THREE.BufferGeometry(); starry.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  const stars = new THREE.Points(starry, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false })); scene.add(stars);

  // The owl who plays against you.
  const owl = new THREE.Group(); owl.position.set(0, 156, 0); root.add(owl);
  const body = new THREE.Shape(); body.moveTo(0, 0); body.lineTo(30, 0); body.bezierCurveTo(50, 22, 49, 62, 38, 84); body.quadraticCurveTo(37, 96, 42, 112); body.quadraticCurveTo(26, 104, 16, 99); body.quadraticCurveTo(0, 95, -16, 99); body.quadraticCurveTo(-26, 104, -42, 112); body.quadraticCurveTo(-37, 96, -38, 84); body.bezierCurveTo(-49, 62, -50, 22, -30, 0); body.lineTo(0, 0);
  const cut = (shape, depth) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 1.4, bevelThickness: 1.4, bevelSegments: 4, curveSegments: 32 }); g.rotateX(Math.PI / 2); return g; };
  mesh(cut(body, 12), plastic('#0c1258'), owl);
  const disc = (r, y, material, parent) => { const g = new THREE.CylinderGeometry(r, r, 2.4, 48); return mesh(g, material, parent, 0, y, 0); };
  const eyes = [-17, 17].map((x) => {
    const eye = new THREE.Group(); eye.position.set(x, -15, 76); owl.add(eye);
    disc(15, 0, plastic('#fff4d6', { emissive: '#ffe3a0', emissiveIntensity: 0.35 }), eye);
    return { eye, pupil: disc(7.2, -2, black, eye) };
  });
  const beak = new THREE.Shape(); beak.moveTo(-5, 4); beak.lineTo(5, 4); beak.lineTo(0, -9); mesh(cut(beak, 4), plastic('#ffb52e'), owl, 0, -14, 62);
  const look = { x: 0, z: -3, tx: 0, tz: -3, shut: 0, next: 2.5 };
  const lookAt = (x, z) => { look.tx = x; look.tz = z; };

  // Stones: the same body for all, a number under it and a sign on it.
  const block = new THREE.ExtrudeGeometry(rounded(STONE - 1.6, STONE - 1.6, 3.4), { depth: HIGH - 1.6, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 4, curveSegments: 8 }); block.translate(0, 0, 0.8);
  const seat = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, -0.2588, -0.9659), V(0, 0.9659, -0.2588)), leaning = new THREE.Quaternion().setFromRotationMatrix(seat), flat = new THREE.Quaternion();
  const stones = [0, 1].map((p) => Object.fromEntries(STONES.map((n) => {
    const s = new THREE.Group(); mesh(block, white, s); if (p === 0) mesh(G[`number-${n}`], inks[p], s).castShadow = false; mesh(G[p ? 'star-sign' : 'moon-sign'], inks[p], s).castShadow = false; return [n, s];
  })));
  // The owl's stones stand in an order that tells nothing.
  let places = [];
  const inRack = (p, n) => V(((p ? places.indexOf(n) : n - 3) - 3) * 21.6, 24.959, 17.478);
  const aside = [0, 0];

  // Moths: those not yet played for circle the moon.
  const moths = Array.from({ length: 5 }, (_, i) => {
    const m = new THREE.Group(); mesh(G.moth, white, m); mesh(G.spots, plastic(BLUE, ink), m); root.add(m); return { m, i, free: true };
  });
  const hover = (i, t) => { const a = i * 1.26 + (calm ? 0 : t * (0.34 + i * 0.03)); return V(Math.cos(a) * (52 + i * 3), 17 + Math.sin(a * 1.7) * 5, 70 + Math.sin(a) * 20 + Math.sin(t * 2.1 + i) * (calm ? 0 : 3)); };

  const tween = (seconds, step) => new Promise((done) => { tweens.add({ t: 0, d: calm ? seconds * 0.4 : seconds, step, done }); });
  const wait = (seconds) => tween(calm ? seconds * 2 : seconds, () => {});   // a pause is for reading, so calm hardly shortens it
  function fly(thing, parent, to, turn, seconds = 0.75, lift = 46) {
    parent.updateWorldMatrix(true, false); parent.attach(thing);
    const a = thing.position.clone(), q = thing.quaternion.clone(), top = Math.max(a.z, to.z) + lift;
    const path = new THREE.CatmullRomCurve3([a, V(a.x + (to.x - a.x) * 0.2, a.y + (to.y - a.y) * 0.2, top), V(to.x, to.y, top * 0.62 + to.z * 0.38), to], false, 'centripetal');
    return tween(seconds, (t) => { const e = ease(t); path.getPoint(e, thing.position); thing.quaternion.slerpQuaternions(q, turn, Math.min(1, e * 1.5)); });
  }

  // The scale: it falls with the heavier cup and knocks on the spruces, or hangs level.
  const beam = { a: 0, v: 0, side: 0, still: null };
  function stepBeam(dt) {
    if (beam.side) { beam.v += beam.side * 3.2 * dt; beam.v *= 1 - 0.6 * dt; } else beam.v += (-beam.a * 26 - beam.v * 2.6) * dt;
    beam.a += beam.v * dt;
    if (Math.abs(beam.a) > TILT) { beam.a = Math.sign(beam.a) * TILT; beam.v *= Math.abs(beam.v) > 0.06 ? -0.28 : 0; }
    swing.rotation.y = beam.a;
    const rests = beam.side ? beam.a === beam.side * TILT && beam.v === 0 : Math.abs(beam.a) < 0.006 && Math.abs(beam.v) < 0.02;
    if (rests && beam.still) { beam.still(); beam.still = null; }
  }
  const tip = (side) => { beam.side = side; return Promise.race([new Promise((r) => { beam.still = r; }), wait(2.6)]); };

  let size = [1, 1], inset = [48, 8], sharp = 2, dirty = true, onLayout = () => {};
  function project(v, parent) { const p = parent.localToWorld(v.clone()).project(camera); return [(p.x + 1) / 2 * size[0], (1 - p.y) / 2 * size[1]]; }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    size = [w, h]; renderer.setPixelRatio(Math.min(devicePixelRatio, sharp)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(0.25 / camera.aspect)), 26, 56); camera.clearViewOffset();
    const tall = THREE.MathUtils.clamp((1.15 - w / h) / 0.6, 0, 1), up = rad(28), aim = V(0, 30, 0);
    const pts = [[80, -124, 0], [80, -76, 40], [91, -50, 34], [91, 50, 62], [44, 0, 78], [48, 156, 112]].flatMap(([x, y, z]) => [V(x, z, -y), V(-x, z, -y)]);
    const [top, bottom] = inset, room = [w - 16, h - top - bottom]; let lo = 200, hi = 3000, box;
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2; camera.position.set(0, aim.y + Math.sin(up) * d, Math.cos(up) * d); camera.lookAt(aim); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      const q = pts.map((p) => p.clone().project(camera)); box = [0, 1].map((k) => [Math.min(...q.map((p) => p.getComponent(k))), Math.max(...q.map((p) => p.getComponent(k)))]);
      ((box[0][1] - box[0][0]) / 2 * w > room[0] || (box[1][1] - box[1][0]) / 2 * h > room[1]) ? lo = d : hi = d;
    }
    const foot = (1 - box[1][0]) / 2 * h, head = (1 - box[1][1]) / 2 * h, spare = Math.max(0, room[1] - (foot - head));
    camera.setViewOffset(w, h, 0, foot + spare * 0.2 - (h - bottom), w, h); dirty = true;
  }
  new ResizeObserver(resize).observe(canvas);

  // Drawn only while it is on the screen. A device that cannot keep up gets fewer pixels, once.
  let before = 0, frames = 0, spent = 0;
  function frame(now) {
    const t = now / 1000, dt = Math.min(0.2, t - before); before = t;
    if (frames < 90 && dt < 0.2 && ++frames > 30) { spent += dt; if (frames === 90 && spent > 60 / 35) { sharp = 1; resize(); } }
    for (const w of [...tweens]) { w.t += dt; const k = Math.min(1, w.t / w.d); w.step(k); if (k === 1) { tweens.delete(w); w.done(); } }
    for (let i = 0; i < 8; i++) stepBeam(dt / 8);
    for (const { m, i, free } of moths) if (free) { m.position.copy(hover(i, t)); m.rotation.set(1.15, 0, Math.sin(t * 0.7 + i) * (calm ? 0 : 0.5)); m.children.forEach((c) => { c.scale.x = calm ? 1 : 0.72 + 0.28 * Math.sin(t * 13 + i * 2); }); }
    look.x += (look.tx - look.x) * Math.min(1, dt * 7); look.z += (look.tz - look.z) * Math.min(1, dt * 7);
    if (t > look.next && !calm) { look.shut = 0.16; look.next = t + 2.5 + Math.random() * 3; } look.shut -= dt;
    for (const { eye, pupil } of eyes) { pupil.position.x = look.x; pupil.position.z = look.z; eye.scale.z = look.shut > 0 ? 0.08 : 1; }
    if (dirty) { dirty = false; root.updateWorldMatrix(true, true); onLayout(); }
    renderer.render(scene, camera);
  }
  new IntersectionObserver((seen) => renderer.setAnimationLoop(seen.at(-1).isIntersecting ? frame : null)).observe(canvas);
  resize();

  return {
    // For parts/blind-scale/rules.html, which stages the same things for the rules' pictures.
    inside: { THREE, scene, root, camera, renderer, cups, swing, stones, moths, hide: [sky, forest, halo, owl, stars, floor], key, mesh, G, flat, moon, blue, TILT },
    set onLayout(f) { onLayout = f; dirty = true; },
    // Everything where game `g` says, at once.
    set(g) {
      places = STONES.map((n) => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      aside[0] = aside[1] = 0;
      for (const p of [0, 1]) for (const [n, s] of Object.entries(stones[p])) {
        const k = g.cup[p].indexOf(+n);
        if (g.hand[p].includes(+n)) { racks[p].add(s); s.position.copy(inRack(p, +n)); s.quaternion.copy(leaning); }
        else if (k >= 0) { cups[p].add(s); s.position.set(0, LANE[k], 2.4); s.quaternion.copy(flat); }
        else { root.add(s); s.position.copy(this.side(p)); s.quaternion.copy(flat); }
      }
      moths.forEach((x) => { root.add(x.m); x.free = true; });
      let i = 0; for (const p of [0, 1]) for (let k = 0; k < g.won[p]; k++) { const x = moths[i++]; x.free = false; racks[p].add(x.m); x.m.position.set(44 * (k - 1), 10, 2); this.rest(x); }
      this.at = i;
      if (g.over < 0 && !isOpen(g)) { const x = moths[i]; x.free = false; x.m.position.set(0, -22.6, 2.2); this.rest(x); }
      beam.side = 0; beam.a = beam.v = 0; dirty = true;
    },
    rest(x) { x.m.quaternion.copy(flat); x.m.children.forEach((c) => { c.scale.x = 1; }); },
    side(p) { const k = aside[p]++, s = p ? -1 : 1; return V(s * (120 + 25 * (k % 2)), s * (-64 + 25 * Math.floor(k / 2)), 0); },
    async land(x, parent, to) { x.free = false; await fly(x.m, parent, to, flat, 0.9, 22); this.rest(x); },
    nextMoth() { return this.land(moths[this.at], root, V(0, -22.6, 2.2)); },
    async take(p, k) { await this.land(moths[this.at++], racks[p], V(44 * (k - 1), 10, 2)); },
    async lay(p, n, k) { const s = stones[p][n]; if (p) lookAt(-5, -5); await fly(s, cups[p], V(0, LANE[k], 2.4), flat, 0.72, 40); },
    async tip(side) { lookAt(side > 0 ? 5 : side < 0 ? -5 : 0, -4); await tip(side); },
    async clear(cupsWere) { const all = []; for (const p of [0, 1]) for (const n of cupsWere[p]) all.push(fly(stones[p][n], root, this.side(p), flat, 0.8, 40)); await Promise.all(all); },
    lift(n, up) { const s = stones[0][n]; if (s.parent !== racks[0]) return; const at = inRack(0, n), from = s.position.clone(), to = up ? at.clone().add(V(0, 1.6, 6)) : at; tween(0.12, (t) => { if (s.parent === racks[0]) s.position.lerpVectors(from, to, t); }); },
    think(on) { lookAt(on ? (Math.random() < 0.5 ? -4 : 4) : 0, on ? 5 : -3); },
    wait,
    stoneBox(n) { const c = inRack(0, n), q = [-10.8, 10.8].flatMap((x) => [-10.5, 10.5].map((z) => project(V(c.x + x, c.y - z * 0.2588, c.z - z * 0.9659), racks[0]))); const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; },
    cupSpot(p) { return project(V(p ? -76 : 76, -50, 24), root); },
  };
}
