// The printed shapes of a part played live, web/game/<id>.json, as scripts/game_shapes.py packs them.
import { BufferAttribute, BufferGeometry } from '/workshop/assets/vendor/three/three.module.js?v=ed61d57035';

export function unpack(data) {
  const bytes = (text) => {
    const letters = atob(text), found = new Uint8Array(letters.length);
    for (let i = 0; i < letters.length; i += 1) found[i] = letters.charCodeAt(i);
    return found.buffer;
  };
  return Object.fromEntries(Object.entries(data).map(([name, shape]) => {
    const steps = new Uint16Array(bytes(shape.points));
    const points = new Float32Array(steps.length);
    for (let i = 0; i < steps.length; i += 1) points[i] = shape.low[i % 3] + steps[i] / 65535 * shape.size[i % 3];
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(points, 3));
    geometry.setAttribute('normal', new BufferAttribute(new Int8Array(bytes(shape.normals)), 3, true));
    geometry.setIndex(new BufferAttribute(new Uint16Array(bytes(shape.index)), 1));
    return [name, geometry];
  }));
}
