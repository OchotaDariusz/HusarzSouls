import * as THREE from '../engine/index.js';
import { knightBlade, knightShield, knightTrail } from './KnightEquipment.js';
import { createKnightAnimation } from './KnightAnimation.js';
import { SkeletonUtils } from '../engine/index.js';
import { ensureSkeletonForModel, inspectModelSkeleton } from '../assets/AutoRigBuilder.js';
import { syncVertexBlendShadersOnHierarchy } from '../assets/VertexPainterEngine.js';

function createSwordSoulSpriteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(145, 244, 255, 0.92)');
    grad.addColorStop(0.62, 'rgba(56, 200, 255, 0.38)');
    grad.addColorStop(1, 'rgba(56, 200, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const COMBO_STRIKES = [
  {
    step: 1,
    name: 'DIAGONAL SLASH',
    damage: 14,
    duration: 0.36,
    hitStart: 0.25,
    hitEnd: 0.65,
    range: 2.65,
    arcDot: 0.15,
    lungeSpeed: 3.4,
    stagger: 0.24,
    slashRot: { x: 0.25, y: 0.0, z: -0.42 },
    slashColor: 0xffd27a,
  },
  {
    step: 2,
    name: 'BACKHAND CLEAVE',
    damage: 18,
    duration: 0.38,
    hitStart: 0.25,
    hitEnd: 0.68,
    range: 2.75,
    arcDot: 0.1,
    lungeSpeed: 3.8,
    stagger: 0.28,
    slashRot: { x: -0.22, y: 0.0, z: 0.36 },
    slashColor: 0xffb84d,
  },
  {
    step: 3,
    name: 'RISING CRESCENT',
    damage: 24,
    duration: 0.42,
    hitStart: 0.28,
    hitEnd: 0.7,
    range: 2.85,
    arcDot: 0.25,
    lungeSpeed: 4.5,
    stagger: 0.45,
    slashRot: { x: 0.0, y: 0.0, z: 1.48 },
    slashColor: 0xff9333,
  },
  {
    step: 4,
    name: 'WHIRLWIND SPIN',
    damage: 32,
    duration: 0.48,
    hitStart: 0.22,
    hitEnd: 0.78,
    range: 3.25,
    arcDot: -1.0, // Full 360 degree sweep!
    lungeSpeed: 4.0,
    stagger: 0.55,
    slashRot: { x: 0.04, y: 0.0, z: 0.0 },
    slashColor: 0xff6b2b,
  },
  {
    step: 5,
    name: 'HUSAR EXECUTION SLAM',
    damage: 44,
    duration: 0.62,
    hitStart: 0.42,
    hitEnd: 0.78,
    range: 3.45,
    arcDot: -0.35,
    lungeSpeed: 6.0,
    stagger: 0.95,
    slashRot: { x: 0.0, y: 0.0, z: 1.57 },
    slashColor: 0xff4229,
  },
];

export const SPECIAL_STRIKES = {
  dash: {
    step: 1,
    name: 'HUSAR LUNGE THRUST',
    damage: 25,
    duration: 0.4,
    hitStart: 0.22,
    hitEnd: 0.72,
    range: 3.35,
    arcDot: 0.3,
    lungeSpeed: 9.2,
    stagger: 0.5,
    staminaCost: 14,
    slashColor: 0xffe082,
    isHeavy: false,
  },
  heavyCleave: {
    step: 4,
    name: 'HEAVY SUNDER CLEAVE',
    damage: 36,
    duration: 0.48,
    hitStart: 0.26,
    hitEnd: 0.74,
    range: 3.4,
    arcDot: -0.15,
    lungeSpeed: 5.4,
    stagger: 0.68,
    stunGain: 28,
    staminaCost: 18,
    slashColor: 0xff9f38,
    isHeavy: true,
  },
  heavySunder: {
    step: 5,
    name: 'CHARGED SUNDER SLAM',
    damage: 56,
    duration: 0.56,
    hitStart: 0.24,
    hitEnd: 0.76,
    range: 3.85,
    arcDot: -0.45,
    lungeSpeed: 6.6,
    stagger: 1.15,
    stunGain: 52,
    staminaCost: 24,
    slashColor: 0xff5a28,
    isHeavy: true,
  },
};

export function buildHusarKnight(scene) {
  const root = new THREE.Group();
  root.name = 'HusarKnight';

  // Ground contact shadow
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  root.add(shadowMesh);

  // Body pivot (rolls & spins around center of mass ~0.95m up)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.92;
  root.add(bodyPivot);

  // Pivot for externally attached custom character model (sits at ground y=0)
  const customModelPivot = new THREE.Group();
  customModelPivot.visible = false;
  root.add(customModelPivot);
  let customModelState = null;

  // Shared shader uniforms for dodge-roll i-frame ghosting / shimmer effect
  const ghostUniforms = {
    uIFrameActive: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  function applyIFrameGhostShader(mat) {
    mat.pcShaderKey = () => 'pc-husar-iframe-ghost-v1';
    mat.pcShaderHook = (pcMat, chunks) => {
      chunks.set(
        'emissivePS',
        /* glsl */ `
#ifndef MESH_COLOR
  uniform vec3 material_emissive;
#endif
uniform float material_emissiveIntensity;
uniform float uIFrameActive;
uniform float uTime;
void getEmission() {
  #ifdef MESH_COLOR
    dEmission = mesh_color.rgb * material_emissiveIntensity;
  #else
    dEmission = material_emissive * material_emissiveIntensity;
  #endif
  #ifdef STD_EMISSIVE_TEXTURE
    dEmission *= {STD_EMISSIVE_TEXTURE_DECODE}(texture2DBias({STD_EMISSIVE_TEXTURE_NAME}, {STD_EMISSIVE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_EMISSIVE_TEXTURE_CHANNEL};
  #endif
  if (uIFrameActive > 0.005) {
    float shimmerWave = 0.5 + 0.5 * sin(vPositionW.y * 20.0 - uTime * 28.0);
    vec3 spectralCol = mix(vec3(0.32, 0.78, 1.0), vec3(0.86, 0.96, 1.0), shimmerWave);
    dEmission += spectralCol * (uIFrameActive * (0.45 + 0.55 * shimmerWave));
  }
}`
      );
      void pcMat;
    };
    mat.pcShaderUpdate = (pcMat) => {
      pcMat.setParameter('uIFrameActive', ghostUniforms.uIFrameActive.value);
      pcMat.setParameter('uTime', ghostUniforms.uTime.value);
    };
    return mat;
  }

  // Materials
  const steelMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({
      color: 0x525866,
      metalness: 0.82,
      roughness: 0.34,
    })
  );
  const darkIronMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({
      color: 0x252730,
      metalness: 0.75,
      roughness: 0.48,
    })
  );
  const brassMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({
      color: 0xc99a45,
      metalness: 0.85,
      roughness: 0.28,
    })
  );
  const crimsonClothMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({
      color: 0x7b1822,
      metalness: 0.08,
      roughness: 0.82,
      side: THREE.DoubleSide,
    })
  );
  const featherMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const bladeMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({
      color: 0xd8e0ec,
      metalness: 0.94,
      roughness: 0.16,
      emissive: 0x1a2230,
      emissiveIntensity: 0.25,
    })
  );
  const helmMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({ color: 0x565c6a, metalness: 0.82, roughness: 0.32 })
  );
  const crestMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({ color: 0x7b1822, metalness: 0.1, roughness: 0.78 })
  );
  const shieldBodyMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({ color: 0x3b2f26, metalness: 0.55, roughness: 0.45 })
  );
  const shieldRimMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({ color: 0xb88f48, metalness: 0.85, roughness: 0.28 })
  );
  const gauntletMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({ color: 0x525866, metalness: 0.82, roughness: 0.34 })
  );
  const greaveMat = applyIFrameGhostShader(
    new THREE.MeshStandardMaterial({ color: 0x4e5462, metalness: 0.8, roughness: 0.36 })
  );
  const knightMaterials = [
    steelMat,
    darkIronMat,
    brassMat,
    crimsonClothMat,
    featherMat,
    bladeMat,
    helmMat,
    crestMat,
    shieldBodyMat,
    shieldRimMat,
    gauntletMat,
    greaveMat,
  ];
  let lastGhostTransparent = false;

  // Pelvis & Torso
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.26), darkIronMat);
  pelvis.position.y = -0.05;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.05;
  bodyPivot.add(torsoGroup);

  const cuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.54, 10), steelMat);
  cuirass.position.y = 0.28;
  cuirass.scale.set(1.12, 1.0, 0.78);
  cuirass.castShadow = true;
  torsoGroup.add(cuirass);

  const brassBelt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.3), brassMat);
  brassBelt.position.y = 0.02;
  torsoGroup.add(brassBelt);

  // Tassets / armored skirt plates
  for (const side of [-1, 1]) {
    const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.24), steelMat);
    tasset.position.set(side * 0.16, -0.1, 0);
    tasset.rotation.z = side * -0.14;
    torsoGroup.add(tasset);
  }

  // Crimson Cloak (draped from shoulders)
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.52, -0.16);
  torsoGroup.add(capePivot);

  const capeGeo = new THREE.PlaneGeometry(0.56, 1.08, 4, 6);
  capeGeo.translate(0, -0.54, 0);
  const capeMesh = new THREE.Mesh(capeGeo, crimsonClothMat);
  capeMesh.rotation.x = 0.12;
  capeMesh.castShadow = true;
  capePivot.add(capeMesh);

  // Iconic Winged Hussar Back Wings (curving above shoulders)
  const wingsGroup = new THREE.Group();
  wingsGroup.position.set(0, 0.42, -0.18);
  torsoGroup.add(wingsGroup);

  for (const side of [-1, 1]) {
    const wingArc = new THREE.Group();
    wingArc.position.set(side * 0.15, 0, 0);
    wingArc.rotation.y = side * -0.18;
    wingArc.rotation.z = side * -0.12;

    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.12, 0),
      new THREE.Vector3(side * 0.05, 0.35, -0.06),
      new THREE.Vector3(side * 0.09, 0.78, 0.08),
      new THREE.Vector3(side * 0.06, 1.06, 0.28),
    ]);
    const spineGeo = new THREE.TubeGeometry(spineCurve, 12, 0.024, 6, false);
    const spineMesh = new THREE.Mesh(spineGeo, darkIronMat);
    spineMesh.castShadow = true;
    wingArc.add(spineMesh);

    // Feathers fanning backwards along spine
    const featherCount = 11;
    for (let f = 0; f < featherCount; f++) {
      const t = 0.14 + (f / (featherCount - 1)) * 0.84;
      const pt = spineCurve.getPoint(t);
      const tan = spineCurve.getTangent(t);
      const featherLen = 0.26 + Math.sin(t * Math.PI) * 0.16;
      const feather = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.045, featherLen),
        featherMat
      );
      feather.position.copy(pt).add(new THREE.Vector3(0, 0, -featherLen * 0.48));
      feather.rotation.x = -0.22 + tan.z * 0.4;
      feather.castShadow = true;
      wingArc.add(feather);
    }

    wingsGroup.add(wingArc);
  }

  // Head & Crested Szyszak Helmet
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, 0.02);
  torsoGroup.add(headGroup);

  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), helmMat);
  helm.scale.set(0.95, 1.08, 1.05);
  helm.castShadow = true;
  headGroup.add(helm);

  const helmBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.05, 12), brassMat);
  helmBrim.position.y = -0.04;
  headGroup.add(helmBrim);

  const nasalGuard = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.16, 0.04), brassMat);
  nasalGuard.position.set(0, -0.02, 0.17);
  headGroup.add(nasalGuard);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.26), crestMat);
  crest.position.set(0, 0.16, -0.04);
  crest.rotation.x = -0.2;
  headGroup.add(crest);

  // Right Arm + Sword (Main Attack Hand)
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.31, 0.48, 0.02);
  torsoGroup.add(rightShoulder);

  const rPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 10), steelMat);
  rPauldron.scale.set(1.1, 0.9, 1.0);
  rightShoulder.add(rPauldron);

  const rightUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.32, 8), darkIronMat);
  rightUpperArm.position.y = -0.16;
  rightUpperArm.castShadow = true;
  rightShoulder.add(rightUpperArm);

  const rightForearm = new THREE.Group();
  rightForearm.position.set(0, -0.32, 0);
  rightShoulder.add(rightForearm);

  const rVambrace = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.28, 8), gauntletMat);
  rVambrace.position.y = -0.13;
  rVambrace.castShadow = true;
  rightForearm.add(rVambrace);

  const swordPivot = new THREE.Group();
  swordPivot.position.set(0, -0.27, 0.04);
  rightForearm.add(swordPivot);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8), darkIronMat);
  grip.rotation.x = Math.PI / 2;
  swordPivot.add(grip);

  const crossGuard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.04), brassMat);
  crossGuard.position.set(0, 0, 0.12);
  swordPivot.add(crossGuard);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.068, 1.15), bladeMat);
  blade.position.set(0, 0.01, 0.72);
  blade.castShadow = true;
  swordPivot.add(blade);

  // Astral blade sheath glow for Soul Consumption / Soul Cleave
  const bladeAuraMat = new THREE.MeshBasicMaterial({
    color: 0x62ebff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const bladeAuraMesh = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.116, 1.2), bladeAuraMat);
  bladeAuraMesh.visible = false;
  blade.add(bladeAuraMesh);

  // 3D Particle Emitter attached directly to the player's sword for Soul Consumption
  const SWORD_SOUL_COUNT = 64;
  const swordSoulPositions = new Float32Array(SWORD_SOUL_COUNT * 3);
  const swordSoulColors = new Float32Array(SWORD_SOUL_COUNT * 3);
  const swordSoulData = [];
  for (let i = 0; i < SWORD_SOUL_COUNT; i++) {
    swordSoulPositions[i * 3 + 1] = -999;
    swordSoulData.push({
      active: false,
      mode: 0, // 0 = spiral inward into blade, 1 = cleave burst/trail off blade
      age: 0,
      life: 0.4,
      delay: 0,
      angle: 0,
      startRadius: 0.8,
      startZ: 0.5,
      targetZ: 0.7,
      spinRate: 6,
      vx: 0,
      vy: 0,
      vz: 0,
      baseR: 0.35,
      baseG: 0.9,
      baseB: 1.0,
    });
  }
  const swordSoulGeo = new THREE.BufferGeometry();
  swordSoulGeo.setAttribute('position', new THREE.BufferAttribute(swordSoulPositions, 3));
  swordSoulGeo.setAttribute('color', new THREE.BufferAttribute(swordSoulColors, 3));
  const swordSoulTex = createSwordSoulSpriteTexture();
  const swordSoulMat = new THREE.PointsMaterial({
    size: 0.19,
    map: swordSoulTex,
    transparent: true,
    opacity: 0.96,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const swordSoulPoints = new THREE.Points(swordSoulGeo, swordSoulMat);
  swordSoulPoints.frustumCulled = false;
  swordSoulPoints.visible = false;
  swordPivot.add(swordSoulPoints);

  let currentBladeScale = 1.0;
  let baseBladeEmissiveHex = 0x1a2230;
  let baseBladeEmissiveIntensity = 0.25;
  let soulConsumeTimer = 0;
  let soulConsumeDuration = 0.55;
  let soulConsumeBurstDone = false;
  const _consumeTargetColor = new THREE.Color(0x52e8ff);
  const _baseBladeColorTmp = new THREE.Color();
  const _swordWorldFallbackOffset = new THREE.Vector3();

  // Left Arm + Kite Shield (Off-hand Block)
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.31, 0.48, 0.02);
  torsoGroup.add(leftShoulder);

  const lPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 10), steelMat);
  lPauldron.scale.set(1.1, 0.9, 1.0);
  leftShoulder.add(lPauldron);

  const leftUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.32, 8), darkIronMat);
  leftUpperArm.position.y = -0.16;
  leftUpperArm.castShadow = true;
  leftShoulder.add(leftUpperArm);

  const leftForearm = new THREE.Group();
  leftForearm.position.set(0, -0.32, 0);
  leftShoulder.add(leftForearm);

  const lVambrace = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.28, 8), gauntletMat);
  lVambrace.position.y = -0.13;
  lVambrace.castShadow = true;
  leftForearm.add(lVambrace);

  // Off-hand Kite Shield
  const shieldPivot = new THREE.Group();
  shieldPivot.position.set(-0.08, -0.16, 0.08);
  leftForearm.add(shieldPivot);

  const shieldBody = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.72, 0.48), shieldBodyMat);
  shieldBody.castShadow = true;
  shieldPivot.add(shieldBody);

  const shieldRim = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.76, 0.52), shieldRimMat);
  shieldRim.scale.set(0.7, 1.0, 1.0);
  shieldRim.position.x = 0.005;
  shieldPivot.add(shieldRim);

  const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), shieldRimMat);
  shieldBoss.position.set(-0.04, 0.05, 0);
  shieldBoss.scale.set(0.6, 1.0, 1.0);
  shieldPivot.add(shieldBoss);

  // Subtle glowing guard ward ring when holding block
  const blockWardMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.42, 24),
    new THREE.MeshBasicMaterial({
      color: 0x6cd4ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  blockWardMesh.position.set(-0.06, 0, 0);
  blockWardMesh.rotation.y = Math.PI / 2;
  blockWardMesh.visible = false;
  shieldPivot.add(blockWardMesh);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, -0.12, 0);
  bodyPivot.add(leftLeg);
  const lThigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.42, 8), darkIronMat);
  lThigh.position.y = -0.21;
  lThigh.castShadow = true;
  leftLeg.add(lThigh);
  const lGreave = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.42, 8), greaveMat);
  lGreave.position.y = -0.58;
  lGreave.castShadow = true;
  leftLeg.add(lGreave);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, -0.12, 0);
  bodyPivot.add(rightLeg);
  const rThigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.42, 8), darkIronMat);
  rThigh.position.y = -0.21;
  rThigh.castShadow = true;
  rightLeg.add(rThigh);
  const rGreave = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.42, 8), greaveMat);
  rGreave.position.y = -0.58;
  rGreave.castShadow = true;
  rightLeg.add(rGreave);

  // Dynamic 3D Sword Slash Arc Mesh (attached to root so it stays crisp around the player)
  const slashArcGeo = new THREE.RingGeometry(0.85, 2.25, 28, 1, -Math.PI * 0.45, Math.PI * 1.1);
  slashArcGeo.rotateX(-Math.PI / 2);
  const slashArcMat = new THREE.MeshBasicMaterial({
    color: 0xffc864,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const slashArcMesh = new THREE.Mesh(slashArcGeo, slashArcMat);
  slashArcMesh.position.y = 1.15;
  slashArcMesh.visible = false;
  root.add(slashArcMesh);

  const flask = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), new THREE.MeshStandardMaterial({
    color: 0xffb332, emissive: 0xff6409, emissiveIntensity: 1.4, roughness: 0.2,
  }));
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.06, 10), brassMat);
  neck.position.y = 0.075;
  flask.add(neck);
  const heaterShield = knightShield();
  shieldPivot.add(heaterShield);
  const swordGeometry = knightBlade();
  const defaultBlade = blade.geometry;
  const trail = knightTrail();
  function useKnightEquipment(enabled) {
    shieldBody.visible = shieldRim.visible = !enabled;
    heaterShield.visible = enabled;
    blade.geometry = enabled ? swordGeometry : defaultBlade;
    bladeMat.metalness = enabled ? 0.53 : 0.94;
    bladeMat.needsUpdate = true;
    slashArcMesh.geometry = enabled ? trail.geometry : slashArcGeo;
    slashArcMesh.position.set(0, 1.15, 0);
  }
  useKnightEquipment(false);

  // Expanding Ground Shockwave Ring (for Combo Strike 5 Slam & Soul Cleave)
  const shockwaveGeo = new THREE.RingGeometry(0.4, 0.78, 36);
  shockwaveGeo.rotateX(-Math.PI / 2);
  const shockwaveMat = new THREE.MeshBasicMaterial({
    color: 0x5ce0ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shockwaveMesh = new THREE.Mesh(shockwaveGeo, shockwaveMat);
  shockwaveMesh.position.y = 0.06;
  shockwaveMesh.visible = false;
  root.add(shockwaveMesh);

  // Elevated Astral Blade-Wave Ring + Glowing Soul Aura Dome for 'Soul Cleave' [E]
  const soulWaveGeo = new THREE.RingGeometry(0.55, 1.15, 40);
  soulWaveGeo.rotateX(-Math.PI / 2);
  const soulWaveMat = new THREE.MeshBasicMaterial({
    color: 0x8ef2ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const soulWaveMesh = new THREE.Mesh(soulWaveGeo, soulWaveMat);
  soulWaveMesh.position.y = 1.05;
  soulWaveMesh.visible = false;
  root.add(soulWaveMesh);

  const soulAuraGeo = new THREE.SphereGeometry(0.95, 20, 16);
  const soulAuraMat = new THREE.MeshBasicMaterial({
    color: 0x4ad4ff,
    transparent: true,
    opacity: 0,
    wireframe: false,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const soulAuraMesh = new THREE.Mesh(soulAuraGeo, soulAuraMat);
  soulAuraMesh.position.y = 1.12;
  soulAuraMesh.visible = false;
  root.add(soulAuraMesh);

  // Active Skill Buff Auras (Speedup Rush Ring & Defense Bastion Ward)
  const speedAuraGeo = new THREE.RingGeometry(0.68, 0.88, 32);
  speedAuraGeo.rotateX(-Math.PI / 2);
  const speedAuraMat = new THREE.MeshBasicMaterial({
    color: 0x5ef7b8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const speedAuraMesh = new THREE.Mesh(speedAuraGeo, speedAuraMat);
  speedAuraMesh.position.y = 0.14;
  speedAuraMesh.visible = false;
  root.add(speedAuraMesh);

  const defenseWardGeo = new THREE.TorusGeometry(0.86, 0.036, 10, 36);
  defenseWardGeo.rotateX(Math.PI / 2);
  const defenseWardMat = new THREE.MeshBasicMaterial({
    color: 0xffd25a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const defenseWardMesh = new THREE.Mesh(defenseWardGeo, defenseWardMat);
  defenseWardMesh.position.y = 1.05;
  defenseWardMesh.visible = false;
  root.add(defenseWardMesh);

  let shockwaveTimer = 0;
  let shockwaveDuration = 0.45;
  let soulWaveTimer = 0;
  let soulWaveDuration = 0.55;

  function triggerShockwave(colorHex = 0x5ce0ff, duration = 0.45, withSoulWave = false) {
    shockwaveMat.color.setHex(colorHex);
    shockwaveTimer = duration;
    shockwaveDuration = duration;
    if (withSoulWave) {
      soulWaveTimer = duration + 0.08;
      soulWaveDuration = duration + 0.08;
    }
  }

  scene.add(root);

  let walkPhase = 0;

  function findClipByKeywords(clips, keywords) {
    if (!clips || clips.length === 0) return null;
    for (const kw of keywords) {
      const found = clips.find((c) => c.name.toLowerCase().includes(kw));
      if (found) return found;
    }
    return null;
  }

  function setCustomModel({ scene: modelScene, animations = [], textures = {} }) {
    clearCustomModel();
    if (!modelScene) return;

    const rigInfo = inspectModelSkeleton(modelScene).hasSkeleton
      ? { animations: animations || [] }
      : ensureSkeletonForModel(modelScene, { target: 'player', animations: animations || [] });
    const resolvedAnimations = rigInfo.animations || animations || [];

    modelScene.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            if (textures.color) mat.map = textures.color;
            if (textures.normal) mat.normalMap = textures.normal;
            if (textures.roughness) mat.roughnessMap = textures.roughness;
            if (textures.metalness) mat.metalnessMap = textures.metalness;
            mat.needsUpdate = true;
          }
        }
      }
    });
    syncVertexBlendShadersOnHierarchy(modelScene);

    customModelPivot.add(modelScene);
    customModelPivot.visible = true;
    bodyPivot.visible = false;
    const knightAnimation = createKnightAnimation(modelScene, resolvedAnimations, swordPivot, shieldPivot, flask);
    if (knightAnimation) {
      useKnightEquipment(true);
      modelScene.traverse(child => {
        if (child.isMesh && child.material && !child.material.pcShaderHook) applyIFrameGhostShader(child.material);
      });
      customModelPivot.add(swordPivot, shieldPivot, flask);
      customModelState = { modelScene, animations: resolvedAnimations, knightAnimation, mixer: knightAnimation.mixer };
      knightAnimation.update(1 / 60, {});
      return;
    }
    swordSoulPoints.position.set(0.32, 1.06, 0.45);
    customModelPivot.add(swordSoulPoints);

    let mixer = null;
    let actions = null;
    let activeAction = null;
    if (resolvedAnimations.length > 0) {
      mixer = new THREE.AnimationMixer(modelScene);
      const idleClip =
        findClipByKeywords(resolvedAnimations, ['idle', 'stand', 'breath']) || resolvedAnimations[0];
      const runClip = findClipByKeywords(resolvedAnimations, ['run', 'walk', 'move', 'loco']);
      const attackClip = findClipByKeywords(resolvedAnimations, [
        'attack',
        'slash',
        'swing',
        'hit',
        'strike',
      ]);
      const rollClip = findClipByKeywords(resolvedAnimations, ['roll', 'dodge', 'dash', 'evade']);
      const blockClip = findClipByKeywords(resolvedAnimations, ['block', 'guard', 'shield', 'defend']);

      actions = {
        idle: idleClip ? mixer.clipAction(idleClip) : null,
        run: runClip ? mixer.clipAction(runClip) : null,
        attack: attackClip ? mixer.clipAction(attackClip) : null,
        roll: rollClip ? mixer.clipAction(rollClip) : null,
        block: blockClip ? mixer.clipAction(blockClip) : null,
      };
      if (actions.idle) {
        actions.idle.play();
        activeAction = actions.idle;
      }
    }

    customModelState = {
      modelScene,
      animations: resolvedAnimations,
      mixer,
      actions,
      activeAction,
    };
  }

  function getEditableModelSnapshot() {
    if (customModelState?.modelScene) {
      const cloned = SkeletonUtils.clone(customModelState.modelScene, { cloneMaterials: true });
      syncVertexBlendShadersOnHierarchy(cloned);
      return {
        scene: cloned,
        animations: (customModelState.animations || []).map((c) => c.clone()),
        isCustom: true,
      };
    }

    const snapshot = new THREE.Group();
    snapshot.name = 'HusarKnight_Default';
    const bodyClone = bodyPivot.clone(true);
    bodyClone.position.set(0, 0.92, 0);
    bodyClone.rotation.set(0, 0, 0);
    bodyClone.visible = true;

    const toRemove = [];
    bodyClone.traverse((child) => {
      if (child.isPoints) {
        toRemove.push(child);
        return;
      }
      if (child.isMesh) {
        if (child.material?.blending === THREE.AdditiveBlending) {
          toRemove.push(child);
          return;
        }
        if (child.material) {
          const cloneCleanMat = (m) => {
            const c = m.clone();
            delete c.onBeforeCompile;
            delete c.customProgramCacheKey;
            c.transparent = false;
            c.needsUpdate = true;
            return c;
          };
          child.material = Array.isArray(child.material)
            ? child.material.map(cloneCleanMat)
            : cloneCleanMat(child.material);
        }
      }
    });
    for (const rem of toRemove) {
      rem.parent?.remove(rem);
    }

    snapshot.add(bodyClone);
    return {
      scene: snapshot,
      animations: [],
      isCustom: false,
    };
  }

  function applyCustomTextures(textures) {
    if (!textures) return;
    if (customModelState?.modelScene) {
      customModelState.modelScene.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (textures.color) mat.map = textures.color;
          if (textures.normal) mat.normalMap = textures.normal;
          if (textures.roughness) mat.roughnessMap = textures.roughness;
          if (textures.metalness) mat.metalnessMap = textures.metalness;
          mat.needsUpdate = true;
        }
      });
      return;
    }

    for (const mat of [steelMat, darkIronMat, crimsonClothMat]) {
      if (textures.color) {
        mat.map = textures.color;
        mat.color.setHex(0xffffff);
      }
      if (textures.normal) mat.normalMap = textures.normal;
      if (textures.roughness) mat.roughnessMap = textures.roughness;
      if (textures.metalness) mat.metalnessMap = textures.metalness;
      mat.needsUpdate = true;
    }
  }

  function clearCustomModel() {
    while (customModelPivot.children.length > 0) {
      customModelPivot.remove(customModelPivot.children[0]);
    }
    if (customModelState?.mixer) {
      customModelState.mixer.stopAllAction();
    }
    if (customModelState?.knightAnimation) {
      useKnightEquipment(false);
      rightForearm.add(swordPivot);
      leftForearm.add(shieldPivot);
      swordPivot.position.set(0, -0.27, 0.04);
      shieldPivot.position.set(-0.08, -0.16, 0.08);
      swordPivot.rotation.set(0, 0, 0);
      shieldPivot.rotation.set(0, 0, 0);
      shieldPivot.visible = true;
    }
    customModelState = null;
    customModelPivot.position.set(0, 0, 0);
    customModelPivot.rotation.set(0, 0, 0);
    customModelPivot.visible = false;
    bodyPivot.visible = true;
    swordSoulPoints.position.set(0, 0, 0);
    swordPivot.add(swordSoulPoints);
  }

  function clearCustomTextures() {
    for (const mat of [steelMat, darkIronMat, crimsonClothMat]) {
      mat.map = null;
      mat.normalMap = null;
      mat.roughnessMap = null;
      mat.metalnessMap = null;
      mat.needsUpdate = true;
    }
    steelMat.color.setHex(0x525866);
    darkIronMat.color.setHex(0x252730);
    crimsonClothMat.color.setHex(0x7b1822);
  }

  function setEquipmentVisuals({
    bladeColor = 0xd8e0ec,
    bladeEmissive = 0x1a2230,
    bladeScale = 1.0,
    steelColor = 0x525866,
    brassColor = 0xc99a45,
    cloakColor = 0x7b1822,
    helmColor = steelColor,
    crestColor = cloakColor,
    shieldColor = 0x3b2f26,
    shieldRimColor = brassColor,
    shieldScale = 1.0,
    gauntletColor = steelColor,
    greaveColor = steelColor,
    enchantGlow = 0.25,
  } = {}) {
    currentBladeScale = bladeScale;
    baseBladeEmissiveHex = bladeEmissive;
    baseBladeEmissiveIntensity = enchantGlow;
    bladeMat.color.setHex(bladeColor);
    bladeMat.emissive.setHex(bladeEmissive);
    bladeMat.emissiveIntensity = enchantGlow;
    blade.scale.set(1, 1, bladeScale);
    blade.position.z = 0.72 + (bladeScale - 1) * 0.48;
    steelMat.color.setHex(steelColor);
    brassMat.color.setHex(brassColor);
    crimsonClothMat.color.setHex(cloakColor);
    helmMat.color.setHex(helmColor);
    crestMat.color.setHex(crestColor);
    shieldBodyMat.color.setHex(shieldColor);
    shieldRimMat.color.setHex(shieldRimColor);
    gauntletMat.color.setHex(gauntletColor);
    greaveMat.color.setHex(greaveColor);
    const sScale = Math.max(0.85, Math.min(1.22, shieldScale));
    shieldBody.scale.setScalar(sScale);
    shieldRim.scale.set(0.7 * sScale, sScale, sScale);
    shieldBoss.scale.set(0.6 * sScale, sScale, sScale);
    heaterShield.scale.setScalar(sScale);
  }

  function triggerSoulConsumption(duration = 0.55) {
    soulConsumeDuration = Math.max(0.25, duration);
    soulConsumeTimer = soulConsumeDuration;
    soulConsumeBurstDone = false;

    const bladeMinZ = 0.18;
    const bladeMaxZ = 0.72 + (currentBladeScale - 1) * 0.48 + 0.56 * currentBladeScale;
    for (let i = 0; i < SWORD_SOUL_COUNT; i++) {
      const p = swordSoulData[i];
      p.active = true;
      p.mode = 0;
      p.age = 0;
      p.delay = (i / SWORD_SOUL_COUNT) * soulConsumeDuration * 0.2;
      p.life = soulConsumeDuration * (0.26 + Math.random() * 0.16);
      p.angle = Math.random() * Math.PI * 2;
      p.startRadius = 0.45 + Math.random() * 0.85;
      p.startZ = (Math.random() - 0.35) * 0.75;
      p.targetZ = bladeMinZ + Math.random() * Math.max(0.4, bladeMaxZ - bladeMinZ);
      p.spinRate = (Math.random() > 0.5 ? 1 : -1) * (5.5 + Math.random() * 6.5);
      const isViolet = i % 5 === 0;
      const isBrightWhite = i % 4 === 0;
      p.baseR = isBrightWhite ? 0.86 : isViolet ? 0.62 : 0.28;
      p.baseG = isBrightWhite ? 0.99 : isViolet ? 0.52 : 0.88;
      p.baseB = 1.0;
      swordSoulPositions[i * 3 + 1] = -999;
    }
    swordSoulGeo.attributes.position.needsUpdate = true;
    swordSoulPoints.visible = true;
  }

  function getBladeWorldPosition(targetVec) {
    const out = targetVec || new THREE.Vector3();
    if (customModelState && !customModelState.knightAnimation) {
      root.updateMatrixWorld(true);
      _swordWorldFallbackOffset.set(0.32, 1.12, 0.55);
      return out.copy(_swordWorldFallbackOffset).applyMatrix4(root.matrixWorld);
    }
    blade.updateWorldMatrix(true, false);
    return blade.getWorldPosition(out);
  }

  const _rollAxisTmp = new THREE.Vector3();

  function updateAnimation(dt, animState) {
    const {
      moveSpeed = 0,
      isBlocking = false,
      isParryWindow = false,
      isRolling = false,
      rollProgress = 0,
      rollLocalFwd = 1,
      rollLocalRight = 0,
      iFrameIntensity = 0,
      isAttacking = false,
      comboStep = 1,
      attackProgress = 0,
      isChargingHeavy = false,
      heavyChargeProgress = 0,
      isDashStrike = false,
      isHeavyStrike = false,
      isSpecial = false,
      specialProgress = 0,
      isResting = false,
      isDrinkingEstus = false,
      drinkProgress = 0,
      hurtTimer = 0,
      speedBuffActive = false,
      defenseBuffActive = false,
      elapsed = 0,
    } = animState;

    // Update i-frame ghosting / shimmer shader uniforms
    ghostUniforms.uIFrameActive.value = iFrameIntensity;
    ghostUniforms.uTime.value = elapsed;
    const shouldBeGhostTransparent = iFrameIntensity > 0.01;
    if (shouldBeGhostTransparent !== lastGhostTransparent) {
      lastGhostTransparent = shouldBeGhostTransparent;
      for (const m of knightMaterials) {
        m.transparent = shouldBeGhostTransparent;
        m.needsUpdate = true;
      }
      shadowMesh.material.opacity = shouldBeGhostTransparent ? 0.22 : 0.48;
    }

    // Reset base transforms smoothly
    bodyPivot.position.y = 0.92;
    bodyPivot.rotation.set(0, 0, 0);
    torsoGroup.rotation.set(0, 0, 0);
    headGroup.rotation.set(0, 0, 0);
    swordPivot.rotation.set(0, 0, 0);
    slashArcMat.opacity = 0;
    slashArcMesh.position.y = 1.15;

    // Shockwave ring expansion
    if (shockwaveTimer > 0) {
      shockwaveTimer = Math.max(0, shockwaveTimer - dt);
      const p = 1 - shockwaveTimer / shockwaveDuration;
      const s = 1 + p * 7.2;
      shockwaveMesh.scale.set(s, 1, s);
      shockwaveMat.opacity = (1 - p) * 0.92;
    } else {
      shockwaveMat.opacity = 0;
    }

    // Secondary elevated Astral Soul Wave expansion
    if (soulWaveTimer > 0) {
      soulWaveTimer = Math.max(0, soulWaveTimer - dt);
      const p = 1 - soulWaveTimer / soulWaveDuration;
      const s = 0.9 + p * 5.2;
      soulWaveMesh.scale.set(s, 1, s);
      soulWaveMesh.rotation.y += dt * 5.5;
      soulWaveMat.opacity = (1 - p) * 0.85;
    } else {
      soulWaveMat.opacity = 0;
    }

    // Soul Aura Dome pulse during Soul Cleave [E]
    if (isSpecial) {
      const p = specialProgress;
      const auraScale = p < 0.35
        ? THREE.MathUtils.lerp(0.65, 1.35, p / 0.35)
        : THREE.MathUtils.lerp(1.35, 3.4, (p - 0.35) / 0.65);
      soulAuraMesh.scale.setScalar(auraScale);
      soulAuraMat.opacity = p < 0.35
        ? 0.28 + 0.16 * Math.sin(elapsed * 26)
        : Math.max(0, (1 - (p - 0.35) / 0.65) * 0.45);
    } else {
      soulAuraMat.opacity = 0;
    }

    // Active Speedup Rush Aura
    if (speedBuffActive) {
      const spPulse = 0.5 + 0.5 * Math.sin(elapsed * 11);
      speedAuraMat.opacity = 0.42 + spPulse * 0.24;
      const spScale = 0.94 + spPulse * 0.14;
      speedAuraMesh.scale.set(spScale, 1, spScale);
      speedAuraMesh.rotation.y += dt * 4.8;
    } else if (speedAuraMat.opacity > 0) {
      speedAuraMat.opacity = 0;
    }

    // Active Defense Bastion Protective Ring
    if (defenseBuffActive) {
      const defPulse = 0.5 + 0.5 * Math.sin(elapsed * 6.5);
      defenseWardMat.opacity = 0.48 + defPulse * 0.26;
      const defScale = 0.98 + defPulse * 0.08;
      defenseWardMesh.scale.set(defScale, defScale, defScale);
      defenseWardMesh.position.y = 1.02 + Math.sin(elapsed * 3.8) * 0.08;
      defenseWardMesh.rotation.z = Math.sin(elapsed * 2.2) * 0.14;
      defenseWardMesh.rotation.y -= dt * 2.4;
    } else if (defenseWardMat.opacity > 0) {
      defenseWardMat.opacity = 0;
    }

    // Locomotion stride
    if (moveSpeed > 0.25 && !isRolling) {
      walkPhase += dt * (4.5 + moveSpeed * 1.15);
      const stride = Math.min(0.68, moveSpeed * 0.11);
      leftLeg.rotation.x = Math.sin(walkPhase) * stride;
      rightLeg.rotation.x = -Math.sin(walkPhase) * stride;
      bodyPivot.position.y = 0.92 + Math.abs(Math.cos(walkPhase)) * 0.04;
      capePivot.rotation.x = 0.26 + Math.min(0.45, moveSpeed * 0.06) + Math.sin(elapsed * 8) * 0.05;
    } else {
      leftLeg.rotation.x *= 0.82;
      rightLeg.rotation.x *= 0.82;
      const breathe = Math.sin(elapsed * 2.4) * 0.015;
      bodyPivot.position.y = 0.92 + breathe;
      capePivot.rotation.x = 0.12 + Math.sin(elapsed * 2.0) * 0.03;
    }

    // Default Ready Stance for Arms
    let rShX = -0.35;
    let rShY = 0.1;
    let rShZ = 0.2;
    let rFaX = -0.65;

    let lShX = -0.32;
    let lShY = -0.15;
    let lShZ = -0.22;
    let lFaX = -0.55;
    let shRotY = -0.25;

    // Shield Block Pose (Left Shift / Right Mouse Hold)
    if (isBlocking && !isRolling && !isAttacking) {
      lShX = -1.25;
      lShY = 0.72;
      lShZ = 0.15;
      lFaX = -0.45;
      shRotY = -Math.PI * 0.44;
      torsoGroup.rotation.y = 0.22;
      if (isParryWindow) {
        blockWardMesh.material.color.setHex(0xffe066);
        blockWardMesh.material.opacity = 0.72;
        blockWardMesh.scale.setScalar(1.18);
      } else {
        blockWardMesh.material.color.setHex(0x88c8ff);
        blockWardMesh.material.opacity = 0.24 + Math.sin(elapsed * 7) * 0.08;
        blockWardMesh.scale.setScalar(1.0);
      }
    } else {
      blockWardMesh.material.opacity = 0;
      blockWardMesh.scale.setScalar(1.0);
    }

    // Dodge Roll (Spacebar)
    if (isResting) {
      bodyPivot.position.y = 0.62 + Math.sin(elapsed * 2.2) * 0.012;
      torsoGroup.rotation.x = 0.24;
      headGroup.rotation.x = 0.22;
      leftLeg.rotation.x = -0.85;
      rightLeg.rotation.x = 0.55;
      rShX = -0.45;
      rFaX = -0.75;
      lShX = -0.18;
      lFaX = -0.28;
      capePivot.rotation.x = 0.35;
    } else if (isDrinkingEstus) {
      const sip = Math.sin(Math.min(1, drinkProgress) * Math.PI);
      torsoGroup.rotation.x = -0.14 * sip;
      headGroup.rotation.x = -0.22 * sip;
      lShX = THREE.MathUtils.lerp(lShX, -1.55, sip);
      lShY = THREE.MathUtils.lerp(lShY, 0.35, sip);
      lFaX = THREE.MathUtils.lerp(lFaX, -1.25, sip);
      shRotY = -0.55;
      rShX = -0.22;
      rFaX = -0.45;
    } else if (isRolling) {
      const spinAngle = rollProgress * Math.PI * 2;
      _rollAxisTmp.set(rollLocalFwd, 0, rollLocalRight);
      if (_rollAxisTmp.lengthSq() < 0.0001) {
        _rollAxisTmp.set(1, 0, 0);
      } else {
        _rollAxisTmp.normalize();
      }
      bodyPivot.position.y = 0.68 + Math.sin(rollProgress * Math.PI) * 0.24;
      bodyPivot.quaternion.setFromAxisAngle(_rollAxisTmp, spinAngle);
      leftLeg.rotation.x = -0.9;
      rightLeg.rotation.x = -0.9;
      rShX = -1.1;
      lShX = -1.1;
      capePivot.rotation.x = 0.72 + Math.abs(rollLocalRight) * 0.14;
    } else if (isSpecial) {
      // Soul Cleave Special Attack
      const p = specialProgress;
      const swing = Math.sin(Math.min(1, p * 1.35) * Math.PI);
      torsoGroup.rotation.y = THREE.MathUtils.lerp(-1.1, 1.35, Math.min(1, p * 1.4));
      rShX = -1.35;
      rShY = THREE.MathUtils.lerp(-1.1, 1.3, p);
      rFaX = -0.15;
      slashArcMesh.rotation.set(0, torsoGroup.rotation.y + 0.4, 0);
      slashArcMesh.scale.setScalar(1.45);
      slashArcMat.color.setHex(0x52e0ff);
      slashArcMat.opacity = swing * 0.92;
    } else if (isChargingHeavy) {
      // Heavy Charge Coiled Windup Stance
      const cp = Math.max(0, Math.min(1, heavyChargeProgress));
      const tremor = cp >= 0.75 ? Math.sin(elapsed * 32) * 0.025 : 0;
      torsoGroup.rotation.y = THREE.MathUtils.lerp(-0.25, -0.82, cp) + tremor;
      torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.08, -0.36, cp);
      rShX = THREE.MathUtils.lerp(-1.35, -2.75, cp);
      rShY = THREE.MathUtils.lerp(-0.2, -0.65, cp);
      rShZ = 0.28;
      rFaX = -0.35;
      lShX = THREE.MathUtils.lerp(-0.9, -1.9, cp);
      lShY = 0.35;
    } else if (isAttacking) {
      // 5 Distinct Combo Animations + Dash-Strike / Heavy Sunder overrides!
      const p = attackProgress;
      const strike = COMBO_STRIKES[comboStep - 1] || COMBO_STRIKES[0];
      const swingActive = p >= strike.hitStart * 0.75 && p <= strike.hitEnd + 0.12;
      const slashAlpha = swingActive
        ? Math.sin(((p - strike.hitStart * 0.75) / (strike.hitEnd + 0.12 - strike.hitStart * 0.75)) * Math.PI)
        : 0;

      slashArcMat.color.setHex(
        isDashStrike ? 0xffe082 : isHeavyStrike ? 0xff7028 : strike.slashColor
      );
      slashArcMesh.scale.setScalar(
        isHeavyStrike ? 1.52 : isDashStrike ? 1.28 : 1.0 + (comboStep - 1) * 0.12
      );

      if (isDashStrike) {
        const thrust = THREE.MathUtils.smoothstep(p, 0.1, 0.7);
        bodyPivot.position.y += Math.sin(p * Math.PI) * 0.14;
        torsoGroup.rotation.x = THREE.MathUtils.lerp(0.18, 0.38, thrust);
        torsoGroup.rotation.y = THREE.MathUtils.lerp(-0.35, 0.45, thrust);
        rShX = THREE.MathUtils.lerp(-1.45, -1.55, thrust);
        rShY = THREE.MathUtils.lerp(-0.4, 0.2, thrust);
        rFaX = THREE.MathUtils.lerp(-0.85, -0.08, thrust);
        slashArcMesh.rotation.set(0.08, THREE.MathUtils.lerp(-0.45, 0.65, thrust), -0.18);
        slashArcMat.opacity = slashAlpha * 0.92;
      } else if (comboStep === 1) {
        // Strike 1: Diagonal Right-to-Left Slash
        const sweep = THREE.MathUtils.smoothstep(p, 0.18, 0.72);
        torsoGroup.rotation.y = THREE.MathUtils.lerp(-0.45, 0.65, sweep);
        torsoGroup.rotation.x = 0.18 * Math.sin(p * Math.PI);
        rShX = THREE.MathUtils.lerp(-1.65, -0.45, sweep);
        rShY = THREE.MathUtils.lerp(-0.75, 1.05, sweep);
        rShZ = THREE.MathUtils.lerp(0.65, -0.35, sweep);
        rFaX = -0.25;
        slashArcMesh.rotation.set(strike.slashRot.x, THREE.MathUtils.lerp(-0.8, 1.1, sweep), strike.slashRot.z);
        slashArcMat.opacity = slashAlpha * 0.75;
      } else if (comboStep === 2) {
        // Strike 2: Reverse Left-to-Right Backhand Cleave
        const sweep = THREE.MathUtils.smoothstep(p, 0.18, 0.72);
        torsoGroup.rotation.y = THREE.MathUtils.lerp(0.65, -0.65, sweep);
        torsoGroup.rotation.x = 0.15 * Math.sin(p * Math.PI);
        rShX = THREE.MathUtils.lerp(-0.6, -1.45, sweep);
        rShY = THREE.MathUtils.lerp(1.1, -0.95, sweep);
        rShZ = THREE.MathUtils.lerp(-0.4, 0.7, sweep);
        rFaX = -0.2;
        slashArcMesh.rotation.set(strike.slashRot.x, THREE.MathUtils.lerp(1.1, -0.9, sweep), strike.slashRot.z);
        slashArcMat.opacity = slashAlpha * 0.8;
      } else if (comboStep === 3) {
        // Strike 3: Rising Crescent Uppercut
        const sweep = THREE.MathUtils.smoothstep(p, 0.2, 0.75);
        bodyPivot.position.y += Math.sin(p * Math.PI) * 0.18;
        torsoGroup.rotation.x = THREE.MathUtils.lerp(0.35, -0.28, sweep);
        rShX = THREE.MathUtils.lerp(0.35, -2.55, sweep);
        rShY = 0.2;
        rShZ = 0.15;
        rFaX = -0.15;
        slashArcMesh.rotation.set(0, 0.15, strike.slashRot.z);
        slashArcMesh.position.y = 1.25;
        slashArcMat.opacity = slashAlpha * 0.85;
      } else if (comboStep === 4) {
        // Strike 4: Full 360° Spinning Whirlwind Sweep
        const spin = THREE.MathUtils.smoothstep(p, 0.1, 0.85);
        bodyPivot.rotation.y = spin * Math.PI * 2;
        torsoGroup.rotation.x = 0.22;
        rShX = -1.42;
        rShY = -0.9;
        rShZ = 0.85;
        rFaX = -0.1;
        slashArcMesh.rotation.set(0.05, spin * Math.PI * 2, 0);
        slashArcMat.opacity = slashAlpha * 0.9;
      } else {
        // Strike 5: High Leaping Overhead Execution Slam
        const leap = Math.sin(Math.min(1, p * 1.15) * Math.PI);
        bodyPivot.position.y = 0.92 + leap * 0.58;
        const slam = THREE.MathUtils.smoothstep(p, 0.35, 0.7);
        torsoGroup.rotation.x = THREE.MathUtils.lerp(-0.38, 0.52, slam);
        rShX = THREE.MathUtils.lerp(-2.85, -0.25, slam);
        lShX = THREE.MathUtils.lerp(-2.55, -0.35, slam);
        rShY = 0.05;
        rFaX = -0.1;
        slashArcMesh.rotation.set(0, 0, strike.slashRot.z);
        slashArcMat.opacity = slashAlpha * 0.98;
      }
    }

    // Hurt stagger feedback
    if (hurtTimer > 0) {
      torsoGroup.rotation.x -= Math.sin(hurtTimer * 24) * 0.22;
      torsoGroup.rotation.z += Math.cos(hurtTimer * 18) * 0.12;
    }

    // Apply arm poses
    rightShoulder.rotation.set(rShX, rShY, rShZ);
    rightForearm.rotation.x = rFaX;
    leftShoulder.rotation.set(lShX, lShY, lShZ);
    leftForearm.rotation.x = lFaX;
    shieldPivot.rotation.y = shRotY;

    // Sync custom attached character model animations if active
    if (customModelState?.knightAnimation) {
      // The animation already contains the forward tumble and whirlwind rotation.
      customModelPivot.rotation.y = isRolling && !animState.isDead
        ? Math.atan2(-rollLocalRight, rollLocalFwd) : 0;
      customModelState.knightAnimation.update(dt, animState);
      slashArcMesh.position.set(0, 0, 0);
      slashArcMesh.rotation.set(0, 0, 0);
      slashArcMesh.scale.setScalar(1);
      slashArcMat.opacity *= 0.68;
      trail.update(swordPivot, blade, dt, slashArcMat.opacity);
    } else if (customModelState) {
      customModelPivot.position.set(0, 0, 0);
      customModelPivot.rotation.set(0, 0, 0);

      const hasMixer = Boolean(customModelState.mixer && customModelState.actions);
      if (hasMixer) {
        const { actions, mixer } = customModelState;
        let nextAction = actions.idle;
        if (isRolling && actions.roll) nextAction = actions.roll;
        else if ((isAttacking || isSpecial) && actions.attack) nextAction = actions.attack;
        else if (isBlocking && actions.block) nextAction = actions.block;
        else if (moveSpeed > 0.25 && actions.run) nextAction = actions.run;

        if (nextAction && nextAction !== customModelState.activeAction) {
          if (customModelState.activeAction) {
            customModelState.activeAction.fadeOut(0.14);
          }
          nextAction.reset().fadeIn(0.14).play();
          customModelState.activeAction = nextAction;
        }
        mixer.update(dt);
      }

      // Procedural fallback motion for unrigged models, plus 8-directional roll flip & whirlwind spin
      if (isRolling) {
        _rollAxisTmp.set(rollLocalFwd, 0, rollLocalRight);
        if (_rollAxisTmp.lengthSq() < 0.0001) {
          _rollAxisTmp.set(1, 0, 0);
        } else {
          _rollAxisTmp.normalize();
        }
        customModelPivot.position.y = Math.sin(rollProgress * Math.PI) * 0.45;
        customModelPivot.quaternion.setFromAxisAngle(_rollAxisTmp, rollProgress * Math.PI * 2);
      } else if (isAttacking && comboStep === 4) {
        customModelPivot.rotation.y = attackProgress * Math.PI * 2;
      } else if (!hasMixer) {
        if (isAttacking) {
          customModelPivot.rotation.x = Math.sin(attackProgress * Math.PI) * 0.22;
        } else if (isResting) {
          customModelPivot.position.y = -0.25;
          customModelPivot.rotation.x = 0.25;
        } else if (moveSpeed > 0.25) {
          customModelPivot.position.y = Math.abs(Math.cos(walkPhase)) * 0.05;
          customModelPivot.rotation.x = 0.08;
        }
      } else if (isResting) {
        customModelPivot.position.y = -0.25;
      }
      if (hurtTimer > 0) {
        customModelPivot.rotation.z = Math.sin(hurtTimer * 24) * 0.12;
      }
    }

    // Update Sword-Attached Soul Consumption Particle Emitter & Blade Charge Glow
    if (soulConsumeTimer > 0) {
      soulConsumeTimer = Math.max(0, soulConsumeTimer - dt);
      const cp = 1 - soulConsumeTimer / soulConsumeDuration;
      const chargeIntensity = cp < 0.38
        ? THREE.MathUtils.smoothstep(cp, 0.0, 0.38)
        : Math.max(0, 1 - (cp - 0.38) / 0.62);

      _baseBladeColorTmp.setHex(baseBladeEmissiveHex);
      bladeMat.emissive.copy(_baseBladeColorTmp).lerp(_consumeTargetColor, chargeIntensity * 0.92);
      bladeMat.emissiveIntensity = baseBladeEmissiveIntensity + chargeIntensity * 2.15;
      bladeAuraMat.opacity = chargeIntensity * 0.68;

      if (!soulConsumeBurstDone && cp >= 0.36) {
        soulConsumeBurstDone = true;
        const bladeMinZ = 0.2;
        const bladeMaxZ = 0.72 + (currentBladeScale - 1) * 0.48 + 0.56 * currentBladeScale;
        for (let i = 0; i < SWORD_SOUL_COUNT; i++) {
          const p = swordSoulData[i];
          p.active = true;
          p.mode = 1;
          p.age = 0;
          p.delay = (i % 8) * 0.018;
          p.life = 0.38 + Math.random() * 0.28;
          p.startZ = bladeMinZ + Math.random() * Math.max(0.4, bladeMaxZ - bladeMinZ);
          const outAngle = Math.random() * Math.PI * 2;
          const outSpd = 0.8 + Math.random() * 1.9;
          p.vx = Math.cos(outAngle) * outSpd;
          p.vy = Math.sin(outAngle) * outSpd * 0.7 + 0.35;
          p.vz = (Math.random() - 0.3) * 0.9;
          swordSoulPositions[i * 3] = 0;
          swordSoulPositions[i * 3 + 1] = 0.01;
          swordSoulPositions[i * 3 + 2] = p.startZ;
        }
      }
    } else if (isChargingHeavy) {
      const cp = Math.max(0.08, Math.min(1, heavyChargeProgress));
      _baseBladeColorTmp.setHex(baseBladeEmissiveHex);
      _consumeTargetColor.setHex(cp >= 0.72 ? 0xff7028 : 0xffcc54);
      bladeMat.emissive.copy(_baseBladeColorTmp).lerp(_consumeTargetColor, 0.35 + cp * 0.65);
      bladeMat.emissiveIntensity = baseBladeEmissiveIntensity + cp * 2.25;
      bladeAuraMat.color.setHex(cp >= 0.72 ? 0xff7a2e : 0xffcc54);
      bladeAuraMat.opacity = 0.16 + cp * 0.58;
    } else if (bladeAuraMat.opacity > 0.002) {
      bladeMat.emissive.setHex(baseBladeEmissiveHex);
      bladeMat.emissiveIntensity = baseBladeEmissiveIntensity;
      bladeAuraMat.opacity = 0;
    }

    let hasActiveSwordParticles = false;
    for (let i = 0; i < SWORD_SOUL_COUNT; i++) {
      const p = swordSoulData[i];
      if (!p.active) continue;
      hasActiveSwordParticles = true;

      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }

      p.age += dt;
      const t = Math.min(1, p.age / p.life);
      if (t >= 1) {
        p.active = false;
        swordSoulPositions[i * 3 + 1] = -999;
        swordSoulColors[i * 3] = 0;
        swordSoulColors[i * 3 + 1] = 0;
        swordSoulColors[i * 3 + 2] = 0;
        continue;
      }

      if (p.mode === 0) {
        // Spiral inward onto the blade edge/core
        const pull = t * t * (3 - 2 * t);
        const r = p.startRadius * (1 - pull);
        const theta = p.angle + p.age * p.spinRate;
        const zPos = THREE.MathUtils.lerp(p.startZ, p.targetZ, pull);
        swordSoulPositions[i * 3] = Math.cos(theta) * r;
        swordSoulPositions[i * 3 + 1] = 0.01 + Math.sin(theta) * r;
        swordSoulPositions[i * 3 + 2] = zPos;

        const fade = t < 0.2 ? t / 0.2 : 1.0 - (t - 0.2) * 0.25;
        const coreHeat = pull * 0.35;
        swordSoulColors[i * 3] = Math.min(1, (p.baseR + coreHeat) * fade);
        swordSoulColors[i * 3 + 1] = Math.min(1, (p.baseG + coreHeat * 0.2) * fade);
        swordSoulColors[i * 3 + 2] = Math.min(1, p.baseB * fade);
      } else {
        // Burst & trail outward off the energized blade during the cleave
        const drag = Math.pow(0.18, dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;
        swordSoulPositions[i * 3] += p.vx * dt;
        swordSoulPositions[i * 3 + 1] += p.vy * dt;
        swordSoulPositions[i * 3 + 2] += p.vz * dt;

        const fade = Math.pow(1 - t, 1.35);
        swordSoulColors[i * 3] = p.baseR * fade;
        swordSoulColors[i * 3 + 1] = p.baseG * fade;
        swordSoulColors[i * 3 + 2] = p.baseB * fade;
      }
    }
    if (hasActiveSwordParticles) {
      swordSoulGeo.attributes.position.needsUpdate = true;
      swordSoulGeo.attributes.color.needsUpdate = true;
    }

    slashArcMesh.visible = slashArcMat.opacity > 0.002;
    shockwaveMesh.visible = shockwaveMat.opacity > 0.002;
    soulWaveMesh.visible = soulWaveMat.opacity > 0.002;
    soulAuraMesh.visible = soulAuraMat.opacity > 0.002;
    blockWardMesh.visible = blockWardMesh.material.opacity > 0.002;
    bladeAuraMesh.visible = bladeAuraMat.opacity > 0.002;
    speedAuraMesh.visible = speedAuraMat.opacity > 0.002;
    defenseWardMesh.visible = defenseWardMat.opacity > 0.002;
    swordSoulPoints.visible = hasActiveSwordParticles;
  }

  function setVfxWarmupState(active, transparentGhost = false) {
    if (active) {
      slashArcMat.opacity = 0.05;
      shockwaveMat.opacity = 0.05;
      soulWaveMat.opacity = 0.05;
      soulAuraMat.opacity = 0.05;
      blockWardMesh.material.opacity = 0.05;
      bladeAuraMat.opacity = 0.05;
      speedAuraMat.opacity = 0.05;
      defenseWardMat.opacity = 0.05;
      slashArcMesh.visible = true;
      shockwaveMesh.visible = true;
      soulWaveMesh.visible = true;
      soulAuraMesh.visible = true;
      blockWardMesh.visible = true;
      bladeAuraMesh.visible = true;
      speedAuraMesh.visible = true;
      defenseWardMesh.visible = true;
      swordSoulPoints.visible = true;
      ghostUniforms.uIFrameActive.value = transparentGhost ? 0.5 : 0.0;
      for (const m of knightMaterials) {
        m.transparent = Boolean(transparentGhost);
        m.needsUpdate = true;
      }
      lastGhostTransparent = Boolean(transparentGhost);
    } else {
      slashArcMat.opacity = 0;
      shockwaveMat.opacity = 0;
      soulWaveMat.opacity = 0;
      soulAuraMat.opacity = 0;
      blockWardMesh.material.opacity = 0;
      bladeAuraMat.opacity = 0;
      speedAuraMat.opacity = 0;
      defenseWardMat.opacity = 0;
      slashArcMesh.visible = false;
      shockwaveMesh.visible = false;
      soulWaveMesh.visible = false;
      soulAuraMesh.visible = false;
      blockWardMesh.visible = false;
      bladeAuraMesh.visible = false;
      speedAuraMesh.visible = false;
      defenseWardMesh.visible = false;
      swordSoulPoints.visible = false;
      ghostUniforms.uIFrameActive.value = 0.0;
      for (const m of knightMaterials) {
        m.transparent = false;
        m.needsUpdate = true;
      }
      lastGhostTransparent = false;
    }
  }

  return {
    root,
    bodyPivot,
    updateAnimation,
    triggerShockwave,
    triggerSoulConsumption,
    getBladeWorldPosition,
    setEquipmentVisuals,
    setVfxWarmupState,
    setCustomModel,
    getCustomModel: () =>
      customModelState?.modelScene
        ? { scene: customModelState.modelScene, animations: customModelState.animations || [] }
        : null,
    getEditableModelSnapshot,
    applyCustomTextures,
    clearCustomModel,
    clearCustomTextures,
  };
}
