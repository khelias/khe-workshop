// What the stage and the index's cabinet draw alike: the light, dark filament and a mesh's geometry.
import * as THREE from '../vendor/three/three.module.js';

export function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

// Black has no shades to show a shape by, so very dark filament is drawn a little lighter.
export function isDark([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 60;
}

export function geometryOf(part) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  if (part.normals) geometry.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
  return geometry;
}

// Soft boxes in a warm room, turned into the light the plastic reflects.
export function studioLight(renderer) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: '#8a847c', side: THREE.BackSide })));
  const softBox = (colour, [width, height], position) => {
    const box = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }));
    box.position.set(...position);
    box.lookAt(0, 0, 0);
    room.add(box);
  };
  softBox('#ffffff', [30, 20], [-25, 30, 20]);
  softBox('#fff2e0', [20, 40], [35, 10, 10]);
  softBox('#dfe8ff', [30, 10], [0, -10, -40]);
  softBox('#ffffff', [40, 40], [0, 45, 0]);
  const generator = new THREE.PMREMGenerator(renderer);
  const texture = generator.fromScene(room, 0.02).texture;
  generator.dispose();
  room.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
  return texture;
}
