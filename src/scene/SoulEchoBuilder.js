import * as THREE from '../engine/index.js';

export function buildSoulEcho(scene) {
  const root = new THREE.Group();
  root.name = 'SoulEcho';
  root.visible = false;

  const spectralMat = new THREE.MeshStandardMaterial({
    color: 0x6ef0ff,
    emissive: new THREE.Color(0x28c8ff),
    emissiveIntensity: 1.55,
    transparent: true,
    opacity: 0.62,
    roughness: 0.2,
    metalness: 0.1,
    depthWrite: false,
  });

  const wingMat = new THREE.MeshBasicMaterial({
    color: 0x98f7ff,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Kneeling spectral knight silhouette
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.64, 10), spectralMat);
  torso.position.y = 0.62;
  torso.rotation.x = 0.22;
  bodyGroup.add(torso);

  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), spectralMat);
  helm.position.set(0, 1.04, 0.1);
  bodyGroup.add(helm);

  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 8), wingMat);
  plume.position.set(0, 1.24, 0.02);
  plume.rotation.x = -0.35;
  bodyGroup.add(plume);

  // Twin spectral Husar wings arcing behind the remnant
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 1.08), wingMat);
    wing.position.set(side * 0.22, 1.05, -0.22);
    wing.rotation.set(-0.28, side * 0.22, side * 0.3);
    bodyGroup.add(wing);
  }

  // Grounded spectral saber planted upright in front
  const saber = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 0.07), wingMat);
  saber.position.set(0.16, 0.52, 0.28);
  saber.rotation.x = -0.1;
  bodyGroup.add(saber);

  // Glowing ground rune ring & vertical soul beacon
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x58e8ff,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const runeRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.86, 32), ringMat);
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 0.035;
  root.add(runeRing);

  const innerDiscMat = new THREE.MeshBasicMaterial({
    color: 0x2299cc,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const innerDisc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), innerDiscMat);
  innerDisc.rotation.x = -Math.PI / 2;
  innerDisc.position.y = 0.025;
  root.add(innerDisc);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x62ecff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.42, 4.4, 16, 1, true), beamMat);
  beam.position.y = 2.2;
  root.add(beam);

  const light = new THREE.PointLight(0x4ee6ff, 2.2, 8.5, 1.6);
  light.position.y = 1.25;
  root.add(light);

  scene.add(root);

  function showAt(pos, yaw = 0) {
    root.position.set(pos.x, 0, pos.z);
    root.rotation.y = yaw;
    root.visible = true;
  }

  function hide() {
    root.visible = false;
  }

  function update(elapsed, dt) {
    if (!root.visible) return;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);
    bodyGroup.position.y = Math.sin(elapsed * 2.5) * 0.09 + 0.06;
    spectralMat.opacity = 0.48 + pulse * 0.24;
    spectralMat.emissiveIntensity = 1.25 + pulse * 0.65;
    wingMat.opacity = 0.36 + pulse * 0.24;
    runeRing.rotation.z += dt * 1.4;
    runeRing.scale.setScalar(1.0 + pulse * 0.1);
    ringMat.opacity = 0.55 + pulse * 0.35;
    beamMat.opacity = 0.11 + pulse * 0.1;
    light.intensity = 1.8 + pulse * 1.1;
  }

  return {
    root,
    showAt,
    hide,
    update,
  };
}
