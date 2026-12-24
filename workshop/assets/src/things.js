// The parts as the index draws them, on the live cabinet or in hand over the public one's picture.
import * as THREE from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';
import { pathAt } from '/workshop/assets/src/assembly.js?v=a4e235d0db';
import { measure } from '/workshop/assets/src/shelf-layout.js?v=9983965320';
import { geometryOf, hexToRgb, isDark } from '/workshop/assets/src/studio.js?v=46aa5dad69';

// Darker than the stage's, since the light here is brighter.
const DARK_FILAMENT = '#15171b';
// A part without a model stands as its picture in a frame, in mm as the models are; a clear picture gets the cards' ground.
const FRAME = { side: 100, thick: 4, picture: 90, pixels: 512, colour: '#f4f1ea', ground: '#e9e1d5' };

// How a thing stands where it belongs: a flat one leans on the wall, any other a little aside unless it says how.
export const LEAN = -0.2;
export const standing = ({ lean, turn }) => ({ tilt: lean ? LEAN : 0, turn: turn ?? (lean ? 0 : 0.35) });

export const mix = (a, b, t) => a + (b - a) * t;
export const element = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

function plastic(hex) {
  const dark = isDark(hexToRgb(hex));
  return new THREE.MeshPhysicalMaterial({ color: dark ? DARK_FILAMENT : hex, roughness: dark ? 0.55 : 0.5, specularIntensity: dark ? 0.7 : 0.35 });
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

// A part as groups in `things`: `stand` places and tilts it, `swing` turns it, `body` centres its items' meshes.
export function makeThing(part, source, things, drawn) {
  const items = part.picture ? [{}] : part.items;
  const shapes = part.picture ? [framed(source, part.grey, drawn)] : source.map((shape, i) => modelled(shape, items[i].colour));
  const meshes = shapes.map(({ mesh }) => mesh);
  for (const mesh of meshes) mesh.castShadow = mesh.receiveShadow = true;
  const [stand, swing, scaled, body] = Array.from({ length: 4 }, () => new THREE.Group());
  const is = measure(shapes.map(({ box }, i) => ({ box, path: items[i].path })), { ...part, turn: standing(part).turn });
  body.add(...meshes);
  scaled.scale.setScalar(is.scale);
  // The printer's Z is up; a flat part shows its top.
  scaled.rotation.x = part.lean ? 0 : -Math.PI / 2;
  scaled.add(body);
  swing.add(scaled);
  stand.add(swing);
  things.add(stand);
  const thing = { ...part, items, stand, swing, body, meshes, is, open: 0, loose: items.some(({ path }) => path) };
  loosen(thing, 0);
  return thing;
}

// A thing's pose: where it is, its tilt, its turn and its scale. This puts it at t between two of them.
export function pose(thing, from, to = from, t = 1) {
  thing.stand.position.lerpVectors(from.at, to.at, t);
  thing.stand.rotation.x = mix(from.tilt, to.tilt, t);
  thing.swing.rotation.y = mix(from.turn, to.turn, t);
  thing.stand.scale.setScalar(mix(from.scale, to.scale, t));
}
export const poseOf = (thing) => ({ at: thing.stand.position.clone(), tilt: thing.stand.rotation.x, turn: thing.swing.rotation.y, scale: thing.stand.scale.x });

// Its items t of the way along their paths, small enough to stay in view.
export function loosen(thing, t) {
  thing.open = t;
  for (const [i, mesh] of thing.meshes.entries()) mesh.position.set(...pathAt(thing.items[i].path, t));
  thing.body.position.set(...thing.is.middle.map((value, axis) => -mix(value, thing.is.apartMiddle[axis], t)));
  thing.swing.scale.setScalar(mix(1, thing.is.shrink, t));
}
