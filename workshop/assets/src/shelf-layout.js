// The cabinet's numbers, without the drawing: its places, how a part stands in one, and a part's mesh data.
import { reach } from '/workshop/assets/src/assembly.js?v=a4e235d0db';
import { inflate, loadBytes } from '/workshop/assets/src/replay.js?v=7fca1a9f12';
import { bounds } from '/workshop/assets/src/stl.js?v=642d7ff19c';

const MAGIC = 'KHESHLF1';
// A corner's normal joins the faces around it that turn less than this (a cosine), so edges stay sharp.
const CREASE = 0.82;
export const DEEP = 0.62;
export const BOARD = 0.2;
export const EDGE = 0.075;
// How deep a thing may be: a little over the shelf, whose edge has the names.
const REACH = 0.95;

// The names' size in px for a place this wide: two lines fit the board's edge.
export const nameSize = (place) => Math.min(15, (place * BOARD) / 2 / 1.1);

// Each part's place, a cell one unit wide and high around the cabinet's middle; a short last shelf is centred.
export function cells(count, columns) {
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, count - row * columns);
    return { x: (i % columns) - (inRow - 1) / 2, top: rows / 2 - row, floor: rows / 2 - row - 1 + BOARD };
  });
}

// What a part measures, together and pulled apart, and how it is drawn: `scale` makes its longest side `size`
// of a cell, or less when it is too deep for the shelf at its `turn`, `shrink` keeps it in view when its items spread.
export function measure(items, { size, lean, turn = 0 }) {
  const boxAt = (t) => {
    const { min, max } = reach(items.map(({ box, path }) => ({ ...box, path: path && [path.at(t ? -1 : 0)] })));
    return { size: max.map((value, axis) => value - min[axis]), middle: max.map((value, axis) => (value + min[axis]) / 2) };
  };
  const whole = boxAt(0);
  const apart = boxAt(1);
  const [x, y, z] = whole.size;
  const up = lean ? y : z;
  const deep = lean ? 0 : x * Math.abs(Math.sin(turn)) + y * Math.abs(Math.cos(turn));
  const scale = Math.min(size / Math.max(x, up), REACH / deep);
  const longest = Math.max(x, y, z);
  return {
    scale, middle: whole.middle, apartMiddle: apart.middle, longest: longest * scale, wide: x * scale, high: up * scale, thick: z * scale,
    shrink: Math.min(1, (1.1 * longest) / Math.max(apart.size[0] * 0.6, apart.size[1], apart.size[2])),
  };
}

// Every part's meshes, in the order the page names the parts. One shown as a picture has that instead, on its way and not waited for.
export const loadParts = (parts) => Promise.all(parts.map(async ({ data, items, picture }) => {
  if (picture) return Object.assign(new Image(), { src: picture });
  const meshes = parseShelf(await inflate(await loadBytes(data)));
  if (meshes.length !== items.length) throw new Error(`${data} holds ${meshes.length} items, the page names ${items.length}`);
  return meshes;
}));

// The items of a part as scripts/shelf.py wrote them, each a flat triangle array with its normals.
export function parseShelf(bytes) {
  if (new TextDecoder().decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('This file is not cabinet data.');
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(MAGIC.length, true);
  let at = MAGIC.length + 4 + size;
  const { step, items } = JSON.parse(new TextDecoder().decode(bytes.subarray(MAGIC.length + 4, at)));
  const read = (count, width) => { const from = at; at += count * width; return bytes.slice(from, at).buffer; };
  return items.map(({ vertices, triangles }) => {
    // Each axis apart, as differences that wrap in 16 bits, as adding them up here does.
    const steps = new Int16Array(read(vertices * 3, 2));
    for (let i = 0; i < steps.length; i += 1) if (i % vertices) steps[i] += steps[i - 1];
    const index = new Int32Array(read(triangles * 3, 4));
    for (let i = 1; i < index.length; i += 1) index[i] += index[i - 1];
    const positions = new Float32Array(index.length * 3);
    for (let i = 0; i < index.length; i += 1) for (let axis = 0; axis < 3; axis += 1) positions[i * 3 + axis] = steps[axis * vertices + index[i]] * step;
    return { positions, normals: creased(positions, index, vertices), box: bounds(positions) };
  });
}

function creased(positions, index, vertices) {
  const faces = index.length / 3;
  const area = new Float32Array(faces * 3); // each face's normal, as long as its area
  const unit = new Float32Array(faces * 3);
  // Plain numbers here and below: an array per triangle takes a phone twice as long.
  for (let f = 0; f < faces; f += 1) {
    const at = f * 9;
    const ax = positions[at]; const ay = positions[at + 1]; const az = positions[at + 2];
    const ux = positions[at + 3] - ax; const uy = positions[at + 4] - ay; const uz = positions[at + 5] - az;
    const vx = positions[at + 6] - ax; const vy = positions[at + 7] - ay; const vz = positions[at + 8] - az;
    const x = uy * vz - uz * vy; const y = uz * vx - ux * vz; const z = ux * vy - uy * vx;
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    area[f * 3] = x; area[f * 3 + 1] = y; area[f * 3 + 2] = z;
    unit[f * 3] = x / length; unit[f * 3 + 1] = y / length; unit[f * 3 + 2] = z / length;
  }
  // The faces around each vertex, in one array.
  const first = new Uint32Array(vertices + 1);
  for (const vertex of index) first[vertex + 1] += 1;
  for (let i = 0; i < vertices; i += 1) first[i + 1] += first[i];
  const next = first.slice();
  const around = new Uint32Array(index.length);
  index.forEach((vertex, corner) => { around[next[vertex]] = Math.floor(corner / 3); next[vertex] += 1; });
  const normals = new Float32Array(index.length * 3);
  for (let corner = 0; corner < index.length; corner += 1) {
    const own = Math.floor(corner / 3) * 3;
    let x = 0; let y = 0; let z = 0;
    for (let k = first[index[corner]]; k < first[index[corner] + 1]; k += 1) {
      const f = around[k] * 3;
      if (unit[f] * unit[own] + unit[f + 1] * unit[own + 1] + unit[f + 2] * unit[own + 2] < CREASE) continue;
      x += area[f]; y += area[f + 1]; z += area[f + 2];
    }
    // A triangle the rounding flattened has no direction, and nobody sees it.
    if (!x && !y && !z) z = 1;
    const length = Math.sqrt(x * x + y * y + z * z);
    normals[corner * 3] = x / length; normals[corner * 3 + 1] = y / length; normals[corner * 3 + 2] = z / length;
  }
  return normals;
}
