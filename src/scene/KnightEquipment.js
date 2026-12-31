import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3 } from '../engine/index.js';

function facets(vertices) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

// Diamond section along the sword's local +Z, matching the original blade length.
export function knightBlade() {
  const section = [[0.016, 0], [0, 0.043], [-0.016, 0], [0, -0.043]];
  const base = section.map(([x, y]) => [x, y, -0.58]);
  const end = section.map(([x, y]) => [x * 0.58, y * 0.62, 0.37]);
  const vertices = [];
  for (let i = 0; i < section.length; i++) {
    const j = (i + 1) % section.length;
    vertices.push(...base[i], ...base[j], ...end[i], ...end[i], ...base[j], ...end[j],
      ...end[i], ...end[j], 0, 0, 0.575);
  }
  return facets(vertices);
}

export function knightShield() {
  const outline = [[0.36, 0], [0.31, 0.24], [0.09, 0.25], [-0.12, 0.20],
    [-0.28, 0.12], [-0.4, 0], [-0.28, -0.12], [-0.12, -0.20], [0.09, -0.25], [0.31, -0.24]];
  function plate(shape, front, back, material) {
    const vertices = [];
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i], b = shape[(i + 1) % shape.length];
      vertices.push(front, 0, 0, front, ...b, front, ...a, back, 0, 0, back, ...a, back, ...b,
        front, ...a, front, ...b, back, ...a, back, ...a, front, ...b, back, ...b);
    }
    const mesh = new Mesh(facets(vertices), material);
    mesh.castShadow = true;
    return mesh;
  }
  const gold = new MeshStandardMaterial({ color: 0xc59e59, metalness: 0.48, roughness: 0.36 });
  const enamel = new MeshStandardMaterial({ color: 0x254887, metalness: 0.29, roughness: 0.38 });
  const rim = plate(outline, -0.022, 0.022, gold);
  rim.add(plate(outline.map(([y, z]) => [y * 0.93, z * 0.91]), -0.032, 0.024, enamel));
  rim.add(plate([[0.29, 0], [0.09, 0.04], [0.05, 0.19], [0.01, 0.04],
    [-0.32, 0], [0.01, -0.04], [0.05, -0.19], [0.09, -0.04]], -0.038, -0.032, gold));
  const handle = new Mesh(new BoxGeometry(0.032, 0.26, 0.032), gold);
  handle.position.x = 0.115;
  rim.add(handle);
  for (const height of [-0.12, 0.12]) {
    const bracket = new Mesh(new BoxGeometry(0.095, 0.028, 0.036), gold);
    bracket.position.set(0.069, height, 0);
    rim.add(bracket);
  }
  return rim;
}

// Sample the outer blade in player space. Taper the oldest edge to a point.
export function knightTrail() {
  const geometry = new BufferGeometry();
  const positions = new Float32BufferAttribute(new Float32Array(7 * 6), 3);
  const indices = [];
  for (let i = 0; i < 12; i += 2) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  geometry.setAttribute('position', positions);
  geometry.setIndex(indices);
  const samples = Array.from({ length: 7 }, () => ({
    tip: new Vector3(), axis: new Vector3(), age: Infinity,
  }));
  function update(sword, blade, dt, opacity) {
    if (opacity <= 0) {
      for (const sample of samples) sample.age = Infinity;
      return;
    }
    const newest = samples.pop();
    samples.unshift(newest);
    newest.age = 0;
    newest.axis.set(0, 0, 1).applyQuaternion(sword.quaternion);
    newest.tip.copy(sword.position).addScaledVector(newest.axis, blade.position.z + 0.575 * blade.scale.z);
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      if (i) sample.age += dt;
      // Collapse expired triangles onto the last valid point.
      if (sample.age > 0.1) sample.tip.copy(samples[i - 1].tip);
      const { tip, axis } = sample;
      const width = 0.18 * Math.max(0, 1 - sample.age / 0.1) * (1 - i / 6);
      positions.setXYZ(i * 2, tip.x, tip.y, tip.z);
      positions.setXYZ(i * 2 + 1, tip.x - axis.x * width, tip.y - axis.y * width, tip.z - axis.z * width);
    }
    positions.needsUpdate = true;
  }
  return { geometry, update };
}
