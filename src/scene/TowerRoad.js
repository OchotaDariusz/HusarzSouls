import { buildTowerChamber } from './TowerChamber.js';
import * as THREE from '../engine/index.js';

export const TOWER_Z = 80;

// Start and finish on the sanctuary axis. The floor shader uses the same curve.
export function roadX(z) {
  return 6 * Math.sin(Math.max(0, Math.min(52, z - 10)) * Math.PI / 26);
}

function loadProp(name, fallback) {
  return new Promise(resolve => {
    new THREE.GLTFLoader().load('./assets/models/' + name + '.glb',
      ({ scene }) => resolve({ scene, loaded: true }), undefined, error => {
        console.warn('Using fallback for ' + name, error);
        resolve({ scene: fallback(), loaded: false });
      });
  });
}

export function buildTowerRoad(radius, iron, flame, materials) {
  const root = new THREE.Group();
  root.name = 'Thornwatch Road';
  const obstacles = [];
  const stone = new THREE.MeshStandardMaterial({ color: 0x726b60 });
  const foliage = new THREE.MeshStandardMaterial({ color: 0x254338 });
  const walls = [];
  const trees = [];
  let seed = 7241;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  function wall(x, z, width, yaw) {
    walls.push({ x, z, yaw, width, height: width * 0.8, depth: 2 });
    const segments = Math.ceil(width / 1.5);
    for (let i = 0; i < segments; i++) {
      const along = width * ((i + 0.5) / segments - 0.5);
      obstacles.push({ x: x + along * Math.cos(yaw), z: z - along * Math.sin(yaw), radius: 1.1, kind: 'pillar' });
    }
  }

  for (const side of [-1, 1]) {
    wall(side * 13, 1, 10, side * Math.PI / 2);
    wall(side * 11, -11, 9, -side * 0.6);
    wall(roadX(14) + side * 9, 14, 9, side * 0.23);
    wall(side * 13, 79, 14, side * 0.18);
    wall(side * 22, 74, 9, side * 1.1);
  }
  obstacles.push({ x: 0, z: TOWER_Z, radius: 7, kind: 'tower' });

  function tree(x, z) {
    if (Math.hypot(x, z) < 17 || Math.hypot(x, z) > radius - 1 ||
        Math.hypot(x, z - 72) < 13 || (z > 0 && Math.abs(x - roadX(z)) < 5) ||
        obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + 3.5)) return;
    const height = 10 + random() * 8;
    trees.push({ x, z, height, width: height * 0.4, depth: height * 0.4, yaw: random() * 6.28 });
    obstacles.push({ x, z, radius: height * 0.04, kind: 'tree' });
  }
  for (let z = 20; z < 64; z += 2) {
    for (const side of [-1, 1]) tree(roadX(z) + side * (5 + random() * 10), z);
  }
  for (let i = 0; i < 215; i++) tree((random() - 0.5) * radius * 2, (random() - 0.5) * radius * 2);

  const lights = [];
  const post = new THREE.CylinderGeometry(0.09, 0.18, 1.65, 8);
  const bowl = new THREE.CylinderGeometry(0.3, 0.1, 0.32, 8);
  const fire = new THREE.ConeGeometry(0.22, 0.65, 8);
  for (const [z, side] of [[13, -1], [24, 1], [36, -1], [48, 1], [60, -1], [71, 1], [71, -1]]) {
    const x = roadX(z) + side * 3.2;
    for (const [geo, mat, y] of [[post, iron, 0.8], [bowl, iron, 1.72], [fire, flame, 2.15]]) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      root.add(mesh);
    }
    const light = new THREE.PointLight(0xff913c, 4, 9, 1.6);
    light.position.set(x, 2.25, z);
    root.add(light);
    lights.push({ light, baseIntensity: 4, phase: z + side });
    obstacles.push({ x, z, radius: 0.27, kind: 'brazier' });
  }

  // The exported props share centred, unit-size bounds. Clones reuse mesh and texture buffers.
  async function place(name, locations, fallback, parent = exterior) {
    const { scene, loaded } = await loadProp(name, fallback);
    scene.traverse(node => {
      if (node.isMesh) node.receiveShadow = node.castShadow = true;
    });
    for (const { x, z, width, height, depth, yaw } of locations) {
      const prop = scene.clone();
      prop.scale.set(width, height, depth);
      prop.position.set(x, height / 2 - 0.12, z);
      prop.rotation.y = yaw;
      parent.add(prop);
    }
    return loaded;
  }

  const exterior = new THREE.Group();
  const { hall: chamber, bays, throne } = buildTowerChamber({ ...materials, iron, flame });
  chamber.position.z = TOWER_Z;
  chamber.visible = false;
  root.add(exterior, chamber);

  async function furnish() {
    const { scene, loaded } = await loadProp('vault', () => new THREE.Mesh(new THREE.BoxGeometry(), materials.stoneMat));
    for (const bay of bays) {
      const relief = scene.clone();
      relief.scale.set(0.53, 6.27, 3.14);
      relief.rotation.y = Math.PI / 2;
      relief.position.set(0, 3.52, 6.48);
      bay.add(relief);
    }
    return loaded;
  }

  const readyPromise = Promise.all([
    furnish(),
    place('throne', [{ x: 0, z: 0, width: 1.95, height: 4.15, depth: 2.36, yaw: Math.PI / 2 }],
      () => new THREE.Mesh(new THREE.BoxGeometry(), materials.woodMat), throne),
    place('abbey', walls, () => new THREE.Mesh(new THREE.BoxGeometry(), stone)),
    place('fir', trees, () => new THREE.Mesh(new THREE.ConeGeometry(0.5, 1, 8), foliage)),
    place('keep', [{ x: 0, z: TOWER_Z, width: 14, height: 34, depth: 14, yaw: Math.PI / 2 }],
      () => new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), stone)),
  ]).then(results => results.every(Boolean));
  return { root, obstacles, lights, readyPromise, exterior, chamber };
}
