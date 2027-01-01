import * as THREE from '../engine/index.js';

export function buildTowerChamber({ stoneMat, rockMat, woodMat, iron, flame }) {
  const hall = new THREE.Group();
  hall.name = 'Thornwatch High Seat';
  const brass = new THREE.MeshStandardMaterial({ color: 0xbb8642, metalness: 0.56, roughness: 0.4 });
  const crimson = new THREE.MeshStandardMaterial({ color: 0x480613, roughness: 0.95 });
  const cube = new THREE.BoxGeometry(1, 1, 1);
  function put(parent, geo, mat, x, y, z) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function block(parent, mat, x, y, z, w, h, d) {
    const mesh = put(parent, cube, mat, x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  }

  put(hall, new THREE.CylinderGeometry(7.1, 7.1, 0.16, 24), rockMat, 0, -0.035, 0);
  put(hall, new THREE.CylinderGeometry(7.1, 7.1, 0.3, 24), stoneMat, 0, 8.6, 0);
  block(hall, crimson, 0, 0.06, -1.65, 2.45, 0.03, 9.5);
  for (const side of [-1, 1]) {
    block(hall, brass, side * 1.11, 0.08, -1.65, 0.045, 0.01, 9.5);
    block(hall, crimson, side * 2.4, 4.7, 5.68, 0.86, 4.8, 0.06);
    block(hall, brass, side * 2.4, 4.9, 5.61, 0.07, 2.6, 0.05);
    block(hall, brass, side * 2.4, 5.45, 5.61, 0.55, 0.07, 0.05);
  }
  for (let i = 0; i < 3; i++) {
    block(hall, stoneMat, 0, 0.125 + i * 0.16, 4.2 + i * 0.12, 3.6 - i * 0.32, 0.16, 3.7 - i * 0.3);
  }

  const shaft = new THREE.CylinderGeometry(0.19, 0.24, 6.7, 10);
  const bowl = new THREE.CylinderGeometry(0.28, 0.13, 0.3, 10);
  const spark = new THREE.OctahedronGeometry(0.21);
  const bays = [];
  for (let i = 0; i < 12; i++) {
    const bay = new THREE.Group();
    bay.rotation.y = i * Math.PI / 6;
    hall.add(bay);
    block(bay, stoneMat, 0, 4.2, 6.95, 3.85, 8.5, 0.4);
    block(bay, iron, 0, 0.23, 6.58, 3.72, 0.45, 0.65);
    block(bay, stoneMat, 0, 6.84, 6.48, 3.64, 0.4, 0.64);
    put(bay, shaft, stoneMat, 1.68, 3.35, 6.26);
    block(bay, iron, 0, 7.62, 3.3, 0.24, 0.32, 6.95).rotation.x = 0.21;
    if (i !== 6) bays.push(bay);
    if ([1, 4, 8, 11].includes(i)) {
      block(bay, iron, 0, 1.85, 6.26, 0.1, 0.1, 0.7);
      block(bay, brass, 0, 1.86, 6.17, 0.19, 0.66, 0.12);
      put(bay, bowl, brass, 0, 2.05, 5.96);
      put(bay, spark, flame, 0, 2.45, 5.96).scale.y = 1.85;
      const torch = new THREE.PointLight(0xff9b4b, 3.3, 8, 1.6);
      torch.position.set(0, 2.65, 5.4);
      bay.add(torch);
    }
  }

  // Exit faces the road, opposite the throne.
  block(hall, woodMat, 0, 1.86, -6.5, 2.74, 3.72, 0.38);
  for (const x of [-1.4, 0, 1.4]) block(hall, iron, x, 1.9, -6.27, 0.1, 3.8, 0.12);
  for (const y of [0.5, 2.9, 3.7]) block(hall, iron, 0, y, -6.25, 2.9, 0.12, 0.15);
  for (const x of [-0.26, 0.26]) put(hall, new THREE.TorusGeometry(0.115, 0.03, 6, 16), brass, x, 1.36, -6.15);
  const glow = new THREE.PointLight(0xb8ccff, 3.2, 10, 1.55);
  glow.position.set(0, 4, 1.5);
  hall.add(glow);
  // The Regent plants both boots here before descending the steps.
  block(hall, woodMat, 0, 0.62, 2.92, 1.53, 0.46, 0.8);
  block(hall, brass, 0, 0.82, 2.92, 1.57, 0.06, 0.84);
  block(hall, crimson, 0, 0.865, 2.92, 1.52, 0.03, 0.8);
  const throne = new THREE.Group();
  throne.position.set(0, 0.53, 4.12);
  hall.add(throne);
  return { hall, bays, throne };
}
