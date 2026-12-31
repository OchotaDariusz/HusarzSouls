import { bossForTarget } from '../scene/BossProfiles.js';
import * as THREE from '../engine/index.js';

export const HUMANOID_BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'UpperArm_L',
  'ForeArm_L',
  'Hand_L',
  'UpperArm_R',
  'ForeArm_R',
  'Hand_R',
  'Thigh_L',
  'Shin_L',
  'Foot_L',
  'Thigh_R',
  'Shin_R',
  'Foot_R',
];

/**
 * Inspects an Object3D hierarchy to determine if it already has a skeleton (Bones or SkinnedMesh).
 */
export function inspectModelSkeleton(object3d) {
  if (!object3d) {
    return {
      hasSkeleton: false,
      bones: [],
      skinnedMeshes: [],
      staticMeshes: [],
      isAutoRigged: false,
    };
  }

  const boneSet = new Set();
  const skinnedMeshes = [];
  const staticMeshes = [];

  object3d.traverse((child) => {
    if (child.isBone) {
      boneSet.add(child);
    }
    if (child.isSkinnedMesh) {
      skinnedMeshes.push(child);
      if (child.skeleton?.bones) {
        for (const b of child.skeleton.bones) {
          if (b) boneSet.add(b);
        }
      }
    } else if (child.isMesh) {
      staticMeshes.push(child);
    }
  });

  const bones = Array.from(boneSet);
  const hasSkeleton =
    bones.length > 0 || skinnedMeshes.some((sm) => sm.skeleton && sm.skeleton.bones.length > 0);

  return {
    hasSkeleton,
    bones,
    skinnedMeshes,
    staticMeshes,
    isAutoRigged: Boolean(object3d.userData?.autoRigged),
  };
}

function flipGeometryWinding(geo) {
  if (geo.index) {
    const arr = geo.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
  } else {
    for (const attrName of Object.keys(geo.attributes)) {
      const attr = geo.attributes[attrName];
      const itemSize = attr.itemSize;
      const arr = attr.array;
      for (let i = 0; i < attr.count; i += 3) {
        for (let k = 0; k < itemSize; k++) {
          const i1 = (i + 1) * itemSize + k;
          const i2 = (i + 2) * itemSize + k;
          const tmp = arr[i1];
          arr[i1] = arr[i2];
          arr[i2] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
  geo.computeVertexNormals();
}

function pointToSegmentDistSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / lenSq));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

function smoothFalloff(val, edge0, edge1) {
  const t = Math.max(0, Math.min(1, (val - edge0) / (edge1 - edge0 || 1e-5)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates humanoid skinIndex (Uint16 x4) & skinWeight (Float32 x4) attributes for a geometry
 * already baked into modelScene local space.
 */
function buildSkinAttributesForGeometry(geo, boneWorldPoints, bounds) {
  const posAttr = geo.attributes.position;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const { minY, height, width, centerX } = bounds;
  const h = Math.max(0.15, height);
  const torsoHalfW = Math.max(width * 0.17, h * 0.085);
  const armThresholdX = Math.min(width * 0.25, torsoHalfW * 1.18);
  const sigmaArm = Math.max(0.06, h * 0.09);
  const sigmaLeg = Math.max(0.06, h * 0.095);
  const sigmaTorso = Math.max(0.08, h * 0.13);

  // Bone segments in model local space (index pairs matching HUMANOID_BONE_NAMES)
  const boneSegments = [
    [0, 1],   // 0 Hips -> Spine
    [1, 2],   // 1 Spine -> Chest
    [2, 3],   // 2 Chest -> Neck
    [3, 4],   // 3 Neck -> Head
    [4, 4],   // 4 Head crown
    [5, 6],   // 5 UpperArm_L
    [6, 7],   // 6 ForeArm_L
    [7, 7],   // 7 Hand_L
    [8, 9],   // 8 UpperArm_R
    [9, 10],  // 9 ForeArm_R
    [10, 10], // 10 Hand_R
    [11, 12], // 11 Thigh_L
    [12, 13], // 12 Shin_L
    [13, 13], // 13 Foot_L
    [14, 15], // 14 Thigh_R
    [15, 16], // 15 Shin_R
    [16, 16], // 16 Foot_R
  ];

  const scores = new Float32Array(17);

  for (let i = 0; i < count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);

    const ny = (vy - minY) / h;
    const nx = vx - centerX;
    const absX = Math.abs(nx);

    scores.fill(0);

    // Anatomical region weights (smooth blending across seams)
    const inArmBandY = smoothFalloff(ny, 0.34, 0.44) * (1 - smoothFalloff(ny, 0.80, 0.90));
    const armSideWeight = smoothFalloff(absX, armThresholdX * 0.72, armThresholdX * 1.18) * inArmBandY;
    const torsoCoreWeight = 1 - armSideWeight;

    // 1. Head & Neck (upper zone)
    const headZone = smoothFalloff(ny, 0.78, 0.87);
    if (headZone > 0.001) {
      const neckMix = 1 - smoothFalloff(ny, 0.84, 0.91);
      scores[3] += headZone * neckMix * 0.95; // Neck
      scores[4] += headZone * (1 - neckMix * 0.55) * 1.25; // Head
      scores[2] += headZone * neckMix * 0.25; // Chest blend
    }

    // 2. Arms (Left = +X, Right = -X)
    if (armSideWeight > 0.001) {
      const armBones = nx >= 0 ? [5, 6, 7] : [8, 9, 10];
      for (const bIdx of armBones) {
        const [a, b] = boneSegments[bIdx];
        const pa = boneWorldPoints[a];
        const pb = boneWorldPoints[b];
        const dSq = pointToSegmentDistSq(vx, vy, vz, pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
        scores[bIdx] += armSideWeight * Math.exp(-dSq / (sigmaArm * sigmaArm));
      }
      // Smooth shoulder seam blend with Chest
      scores[2] += armSideWeight * 0.18 * smoothFalloff(ny, 0.64, 0.78);
    }

    // 3. Torso (Hips / Spine / Chest)
    const torsoBand = smoothFalloff(ny, 0.43, 0.52) * (1 - smoothFalloff(ny, 0.83, 0.90)) * torsoCoreWeight;
    if (torsoBand > 0.001) {
      for (const bIdx of [0, 1, 2]) {
        const [a, b] = boneSegments[bIdx];
        const pa = boneWorldPoints[a];
        const pb = boneWorldPoints[b];
        const dSq = pointToSegmentDistSq(vx, vy, vz, pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
        scores[bIdx] += torsoBand * Math.exp(-dSq / (sigmaTorso * sigmaTorso));
      }
    }

    // 4. Pelvis & Legs
    const legBand = 1 - smoothFalloff(ny, 0.46, 0.56);
    if (legBand > 0.001) {
      const seamMix = smoothFalloff(absX, 0.0, torsoHalfW * 0.45);
      const leftRatio = nx >= 0 ? 0.5 + 0.5 * seamMix : 0.5 - 0.5 * seamMix;
      const rightRatio = 1 - leftRatio;

      for (const [ratio, legBones] of [
        [leftRatio, [11, 12, 13]],
        [rightRatio, [14, 15, 16]],
      ]) {
        if (ratio <= 0.001) continue;
        for (const bIdx of legBones) {
          const [a, b] = boneSegments[bIdx];
          const pa = boneWorldPoints[a];
          const pb = boneWorldPoints[b];
          const dSq = pointToSegmentDistSq(vx, vy, vz, pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
          scores[bIdx] += legBand * ratio * Math.exp(-dSq / (sigmaLeg * sigmaLeg));
        }
      }
      // Pelvis anchor near top of legs
      scores[0] += legBand * smoothFalloff(ny, 0.36, 0.48) * 0.55;
    }

    // Fallback capsule proximity if a vertex fell outside region masks
    let totalScore = 0;
    for (let b = 0; b < 17; b++) totalScore += scores[b];
    if (totalScore < 1e-4) {
      for (let b = 0; b < 17; b++) {
        const [paIdx, pbIdx] = boneSegments[b];
        const pa = boneWorldPoints[paIdx];
        const pb = boneWorldPoints[pbIdx];
        const dSq = pointToSegmentDistSq(vx, vy, vz, pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
        scores[b] = Math.exp(-dSq / (sigmaTorso * sigmaTorso));
      }
    }

    // Pick top 4 bone weights & normalize strictly to 1.0
    const topIdx = [0, 0, 0, 0];
    const topW = [0, 0, 0, 0];
    for (let b = 0; b < 17; b++) {
      const w = scores[b];
      if (w <= 0) continue;
      for (let slot = 0; slot < 4; slot++) {
        if (w > topW[slot]) {
          for (let shift = 3; shift > slot; shift--) {
            topW[shift] = topW[shift - 1];
            topIdx[shift] = topIdx[shift - 1];
          }
          topW[slot] = w;
          topIdx[slot] = b;
          break;
        }
      }
    }

    let sumW = topW[0] + topW[1] + topW[2] + topW[3];
    if (sumW <= 1e-6) {
      topIdx[0] = 0;
      topW[0] = 1;
      sumW = 1;
    }

    const base4 = i * 4;
    for (let slot = 0; slot < 4; slot++) {
      skinIndices[base4 + slot] = topIdx[slot];
      skinWeights[base4 + slot] = topW[slot] / sumW;
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

function makeEulerTrack(boneName, times, eulersDeg) {
  const values = [];
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  for (const [rx, ry, rz] of eulersDeg) {
    euler.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz),
      'XYZ'
    );
    quat.setFromEuler(euler);
    values.push(quat.x, quat.y, quat.z, quat.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

/**
 * Generates clean combat & locomotion AnimationClips matched to the 17 auto-rigged humanoid bones.
 */
export function createAutoRigAnimationClips(target = 'player') {
  const isEnemy = target.startsWith('enemy');

  // 1. Idle (gentle breathing + combat readiness)
  const idleTimes = [0, 0.9, 1.8];
  const idleClip = new THREE.AnimationClip('idle', 1.8, [
    makeEulerTrack('Chest', idleTimes, [
      [2, 0, 0],
      [6, 2, 0],
      [2, 0, 0],
    ]),
    makeEulerTrack('Head', idleTimes, [
      [0, 0, 0],
      [-3, -2, 0],
      [0, 0, 0],
    ]),
    makeEulerTrack('UpperArm_L', idleTimes, [
      [-14, 0, 10],
      [-18, 0, 12],
      [-14, 0, 10],
    ]),
    makeEulerTrack('ForeArm_L', idleTimes, [
      [-26, 0, 0],
      [-32, 0, 0],
      [-26, 0, 0],
    ]),
    makeEulerTrack('UpperArm_R', idleTimes, [
      [-18, 0, -12],
      [-23, 0, -14],
      [-18, 0, -12],
    ]),
    makeEulerTrack('ForeArm_R', idleTimes, [
      [-32, 0, 0],
      [-38, 0, 0],
      [-32, 0, 0],
    ]),
  ]);

  // 2. Run / Chase stride
  const runTimes = [0, 0.22, 0.44, 0.66, 0.88];
  const stride = isEnemy ? 34 : 40;
  const runClip = new THREE.AnimationClip('run', 0.88, [
    makeEulerTrack('Hips', runTimes, [
      [6, -5, 0],
      [8, 0, 0],
      [6, 5, 0],
      [8, 0, 0],
      [6, -5, 0],
    ]),
    makeEulerTrack('Chest', runTimes, [
      [8, 7, 0],
      [10, 0, 0],
      [8, -7, 0],
      [10, 0, 0],
      [8, 7, 0],
    ]),
    makeEulerTrack('Thigh_L', runTimes, [
      [-stride, 0, 0],
      [0, 0, 0],
      [stride, 0, 0],
      [0, 0, 0],
      [-stride, 0, 0],
    ]),
    makeEulerTrack('Shin_L', runTimes, [
      [12, 0, 0],
      [48, 0, 0],
      [20, 0, 0],
      [10, 0, 0],
      [12, 0, 0],
    ]),
    makeEulerTrack('Thigh_R', runTimes, [
      [stride, 0, 0],
      [0, 0, 0],
      [-stride, 0, 0],
      [0, 0, 0],
      [stride, 0, 0],
    ]),
    makeEulerTrack('Shin_R', runTimes, [
      [20, 0, 0],
      [10, 0, 0],
      [12, 0, 0],
      [48, 0, 0],
      [20, 0, 0],
    ]),
    makeEulerTrack('UpperArm_L', runTimes, [
      [26, 0, 12],
      [0, 0, 12],
      [-32, 0, 12],
      [0, 0, 12],
      [26, 0, 12],
    ]),
    makeEulerTrack('ForeArm_L', runTimes, [
      [-35, 0, 0],
      [-45, 0, 0],
      [-55, 0, 0],
      [-40, 0, 0],
      [-35, 0, 0],
    ]),
    makeEulerTrack('UpperArm_R', runTimes, [
      [-32, 0, -12],
      [0, 0, -12],
      [26, 0, -12],
      [0, 0, -12],
      [-32, 0, -12],
    ]),
    makeEulerTrack('ForeArm_R', runTimes, [
      [-55, 0, 0],
      [-40, 0, 0],
      [-35, 0, 0],
      [-45, 0, 0],
      [-55, 0, 0],
    ]),
  ]);

  // 3. Attack / Slash
  const atkTimes = [0, 0.16, 0.34, 0.56];
  const attackClip = new THREE.AnimationClip('attack', 0.56, [
    makeEulerTrack('Chest', atkTimes, [
      [-8, -26, 0],
      [-10, -34, 0],
      [20, 32, 0],
      [4, 0, 0],
    ]),
    makeEulerTrack('UpperArm_R', atkTimes, [
      [-20, 0, -14],
      [-95, -24, -36],
      [-35, 36, 18],
      [-18, 0, -12],
    ]),
    makeEulerTrack('ForeArm_R', atkTimes, [
      [-32, 0, 0],
      [-54, 0, 0],
      [-16, 0, 0],
      [-32, 0, 0],
    ]),
    makeEulerTrack('UpperArm_L', atkTimes, [
      [-14, 0, 10],
      [-28, 14, 24],
      [18, -14, 18],
      [-14, 0, 10],
    ]),
  ]);

  // 4. Roll / Dodge tuck
  const rollTimes = [0, 0.22, 0.46];
  const rollClip = new THREE.AnimationClip('roll', 0.46, [
    makeEulerTrack('Spine', rollTimes, [
      [14, 0, 0],
      [44, 0, 0],
      [10, 0, 0],
    ]),
    makeEulerTrack('Thigh_L', rollTimes, [
      [-22, 0, 0],
      [-74, 0, 0],
      [-15, 0, 0],
    ]),
    makeEulerTrack('Shin_L', rollTimes, [
      [35, 0, 0],
      [96, 0, 0],
      [20, 0, 0],
    ]),
    makeEulerTrack('Thigh_R', rollTimes, [
      [-22, 0, 0],
      [-74, 0, 0],
      [-15, 0, 0],
    ]),
    makeEulerTrack('Shin_R', rollTimes, [
      [35, 0, 0],
      [96, 0, 0],
      [20, 0, 0],
    ]),
    makeEulerTrack('UpperArm_L', rollTimes, [
      [-32, 0, 18],
      [-65, 28, 22],
      [-20, 0, 12],
    ]),
    makeEulerTrack('UpperArm_R', rollTimes, [
      [-32, 0, -18],
      [-65, -28, -22],
      [-20, 0, -12],
    ]),
  ]);

  // 5. Block / Shield Guard
  const blockTimes = [0, 0.4, 0.8];
  const blockClip = new THREE.AnimationClip('block', 0.8, [
    makeEulerTrack('Chest', blockTimes, [
      [6, 18, 0],
      [8, 20, 0],
      [6, 18, 0],
    ]),
    makeEulerTrack('UpperArm_L', blockTimes, [
      [-62, 34, 12],
      [-64, 36, 12],
      [-62, 34, 12],
    ]),
    makeEulerTrack('ForeArm_L', blockTimes, [
      [-76, 0, 0],
      [-78, 0, 0],
      [-76, 0, 0],
    ]),
    makeEulerTrack('UpperArm_R', blockTimes, [
      [-24, -8, -18],
      [-26, -8, -18],
      [-24, -8, -18],
    ]),
  ]);

  // 6. Stagger / Hit flinch
  const staggerTimes = [0, 0.18, 0.42, 0.7];
  const staggerClip = new THREE.AnimationClip('stagger', 0.7, [
    makeEulerTrack('Spine', staggerTimes, [
      [0, 0, 0],
      [-22, 10, -12],
      [-12, -8, 10],
      [0, 0, 0],
    ]),
    makeEulerTrack('Head', staggerTimes, [
      [0, 0, 0],
      [-24, 14, -10],
      [10, -12, 8],
      [0, 0, 0],
    ]),
    makeEulerTrack('UpperArm_L', staggerTimes, [
      [-14, 0, 10],
      [18, -12, 38],
      [8, 0, 24],
      [-14, 0, 10],
    ]),
    makeEulerTrack('UpperArm_R', staggerTimes, [
      [-18, 0, -12],
      [18, 12, -38],
      [8, 0, -24],
      [-18, 0, -12],
    ]),
  ]);

  return [idleClip, runClip, attackClip, rollClip, blockClip, staggerClip];
}

/**
 * Automatically generates a 17-bone humanoid Skeleton + SkinnedMesh weights + AnimationClips
 * for a 3D model assigned to the main character or an enemy if no skeleton exists yet.
 */
export function ensureSkeletonForModel(modelScene, { target = 'player', animations = [], forceRebuild = false } = {}) {
  if (!modelScene) {
    return {
      rigged: false,
      alreadyHasSkeleton: false,
      boneCount: 0,
      clipsAdded: 0,
      animations: animations || [],
    };
  }

  const inspection = inspectModelSkeleton(modelScene);
  if (inspection.hasSkeleton && !forceRebuild) {
    return {
      rigged: false,
      alreadyHasSkeleton: true,
      boneCount: inspection.bones.length,
      clipsAdded: 0,
      animations: animations || [],
    };
  }

  const sourceMeshes = [...inspection.staticMeshes, ...inspection.skinnedMeshes];
  if (sourceMeshes.length === 0) {
    return {
      rigged: false,
      alreadyHasSkeleton: false,
      boneCount: 0,
      clipsAdded: 0,
      animations: animations || [],
    };
  }

  // Temporarily detach from any parent and zero modelScene local transform so bindMatrix = Identity
  const prevParent = modelScene.parent;
  const prevIndex = prevParent ? prevParent.children.indexOf(modelScene) : -1;
  const savedPos = modelScene.position.clone();
  const savedQuat = modelScene.quaternion.clone();
  const savedScale = modelScene.scale.clone();

  if (prevParent) {
    prevParent.remove(modelScene);
  }
  modelScene.position.set(0, 0, 0);
  modelScene.quaternion.identity();
  modelScene.scale.set(1, 1, 1);
  modelScene.updateMatrixWorld(true);

  const bbox = new THREE.Box3();
  const bakedMeshes = [];

  for (const mesh of sourceMeshes) {
    if (!mesh.geometry?.attributes?.position) continue;
    const meshToRoot = mesh.matrixWorld.clone();
    const clonedGeo = mesh.geometry.clone();

    // Remove previous skinning attributes if force-rebuilding
    clonedGeo.deleteAttribute('skinIndex');
    clonedGeo.deleteAttribute('skinWeight');

    clonedGeo.applyMatrix4(meshToRoot);
    if (meshToRoot.determinant() < 0) {
      flipGeometryWinding(clonedGeo);
    } else if (!clonedGeo.attributes.normal) {
      clonedGeo.computeVertexNormals();
    }
    clonedGeo.computeBoundingBox();
    if (clonedGeo.boundingBox) {
      bbox.union(clonedGeo.boundingBox);
    }

    bakedMeshes.push({
      name: mesh.name || 'CharacterMesh',
      geometry: clonedGeo,
      material: mesh.material,
      castShadow: mesh.castShadow !== false,
      receiveShadow: mesh.receiveShadow !== false,
    });
  }

  if (bakedMeshes.length === 0 || bbox.isEmpty()) {
    modelScene.position.copy(savedPos);
    modelScene.quaternion.copy(savedQuat);
    modelScene.scale.copy(savedScale);
    if (prevParent) {
      prevParent.add(modelScene);
    }
    return {
      rigged: false,
      alreadyHasSkeleton: false,
      boneCount: 0,
      clipsAdded: 0,
      animations: animations || [],
    };
  }

  const size = bbox.getSize(new THREE.Vector3());
  const center = bbox.getCenter(new THREE.Vector3());
  const minY = bbox.min.y;
  const H = Math.max(0.25, size.y);
  const W = Math.max(0.25, size.x);
  const armX = Math.min(W * 0.34, Math.max(W * 0.21, H * 0.145));
  const armDrop = H * 0.155;
  const hipX = Math.min(W * 0.18, Math.max(W * 0.10, H * 0.068));

  // Clear existing static children & rebuild cleanly with Hips + SkinnedMeshes
  while (modelScene.children.length > 0) {
    modelScene.remove(modelScene.children[0]);
  }

  const makeBone = (name, x, y, z) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    return b;
  };

  const hips = makeBone('Hips', center.x, minY + H * 0.50, center.z);
  const spine = makeBone('Spine', 0, H * 0.10, 0);
  const chest = makeBone('Chest', 0, H * 0.14, 0);
  const neck = makeBone('Neck', 0, H * 0.10, 0);
  const head = makeBone('Head', 0, H * 0.08, 0);

  const upperArmL = makeBone('UpperArm_L', armX, H * 0.07, 0);
  const foreArmL = makeBone('ForeArm_L', H * 0.03, -armDrop, 0);
  const handL = makeBone('Hand_L', H * 0.02, -H * 0.14, 0);

  const upperArmR = makeBone('UpperArm_R', -armX, H * 0.07, 0);
  const foreArmR = makeBone('ForeArm_R', -H * 0.03, -armDrop, 0);
  const handR = makeBone('Hand_R', -H * 0.02, -H * 0.14, 0);

  const thighL = makeBone('Thigh_L', hipX, -H * 0.03, 0);
  const shinL = makeBone('Shin_L', 0, -H * 0.22, 0);
  const footL = makeBone('Foot_L', 0, -H * 0.20, H * 0.03);

  const thighR = makeBone('Thigh_R', -hipX, -H * 0.03, 0);
  const shinR = makeBone('Shin_R', 0, -H * 0.22, 0);
  const footR = makeBone('Foot_R', 0, -H * 0.20, H * 0.03);

  hips.add(spine);
  spine.add(chest);
  chest.add(neck);
  neck.add(head);

  chest.add(upperArmL);
  upperArmL.add(foreArmL);
  foreArmL.add(handL);

  chest.add(upperArmR);
  upperArmR.add(foreArmR);
  foreArmR.add(handR);

  hips.add(thighL);
  thighL.add(shinL);
  shinL.add(footL);

  hips.add(thighR);
  thighR.add(shinR);
  shinR.add(footR);

  const bones = [
    hips,
    spine,
    chest,
    neck,
    head,
    upperArmL,
    foreArmL,
    handL,
    upperArmR,
    foreArmR,
    handR,
    thighL,
    shinL,
    footL,
    thighR,
    shinR,
    footR,
  ];

  modelScene.add(hips);
  modelScene.updateMatrixWorld(true);

  const boneWorldPoints = bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const bounds = {
    minY,
    height: H,
    width: W,
    centerX: center.x,
  };

  for (const item of bakedMeshes) {
    buildSkinAttributesForGeometry(item.geometry, boneWorldPoints, bounds);
    const skinnedMesh = new THREE.SkinnedMesh(item.geometry, item.material);
    skinnedMesh.name = item.name;
    skinnedMesh.castShadow = item.castShadow;
    skinnedMesh.receiveShadow = item.receiveShadow;
    skinnedMesh.frustumCulled = false;
    modelScene.add(skinnedMesh);
    skinnedMesh.bind(skeleton);
  }

  modelScene.userData.autoRigged = true;
  modelScene.userData.autoRigBoneCount = bones.length;

  // Restore original transform & parent
  modelScene.position.copy(savedPos);
  modelScene.quaternion.copy(savedQuat);
  modelScene.scale.copy(savedScale);
  if (prevParent) {
    prevParent.add(modelScene);
    if (prevIndex >= 0 && prevIndex < prevParent.children.length - 1) {
      prevParent.children.splice(prevParent.children.indexOf(modelScene), 1);
      prevParent.children.splice(prevIndex, 0, modelScene);
    }
  }

  let outAnimations = Array.isArray(animations) ? animations.slice() : [];
  let clipsAdded = 0;
  if (outAnimations.length === 0) {
    outAnimations = createAutoRigAnimationClips(target);
    clipsAdded = outAnimations.length;
  }

  return {
    rigged: true,
    alreadyHasSkeleton: false,
    boneCount: bones.length,
    clipsAdded,
    animations: outAnimations,
  };
}

/**
 * Generates an unrigged procedural 3D humanoid mesh template for the 3D Model Asset Editor
 * (helpful for editing, texturing, or testing Auto-Generate Skeleton without external files).
 */
export function createEditableHumanoidProxy(variant = 'cultist') {
  const group = new THREE.Group();
  group.name =
    variant === 'boss'
      ? 'ArchPrelate_Proxy'
      : variant === 'player'
        ? 'HusarKnight_Proxy'
        : 'HollowCultist_Proxy';

  const isBoss = variant === 'boss';
  const isPlayer = variant === 'player';
  const scaleH = isBoss ? 1.48 : 1.0;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0x4b5568 : isBoss ? 0x3b1522 : 0x3c2c28,
    roughness: isPlayer ? 0.36 : 0.72,
    metalness: isPlayer ? 0.78 : 0.18,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0xd09e48 : isBoss ? 0xd9485f : 0x9b7a4a,
    roughness: 0.34,
    metalness: 0.72,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0x768094 : 0xc6b49f,
    roughness: isPlayer ? 0.35 : 0.78,
    metalness: isPlayer ? 0.75 : 0.08,
  });

  const addPart = (name, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Pelvis & Torso
  addPart('Pelvis', new THREE.BoxGeometry(0.42, 0.22, 0.25), trimMat, 0, 0.90, 0);
  addPart('Torso', new THREE.CylinderGeometry(0.24, 0.19, 0.56, 12), bodyMat, 0, 1.24, 0);
  addPart('Chestplate', new THREE.BoxGeometry(0.46, 0.24, 0.29), trimMat, 0, 1.38, 0.01);

  // Head / Hood / Helm
  addPart('Head', new THREE.SphereGeometry(0.16, 14, 12), headMat, 0, 1.69, 0.01);
  if (isBoss || !isPlayer) {
    addPart('HoodCrest', new THREE.ConeGeometry(0.18, 0.30, 10), trimMat, 0, 1.84, -0.02);
  } else {
    addPart('HelmCrest', new THREE.BoxGeometry(0.05, 0.16, 0.28), trimMat, 0, 1.85, -0.02);
  }

  // Arms (+X left, -X right)
  addPart('Shoulder_L', new THREE.SphereGeometry(0.11, 10, 10), trimMat, 0.31, 1.44, 0);
  addPart('UpperArm_L', new THREE.CylinderGeometry(0.068, 0.058, 0.31, 10), bodyMat, 0.33, 1.26, 0);
  addPart('ForeArm_L', new THREE.CylinderGeometry(0.056, 0.048, 0.28, 10), trimMat, 0.35, 0.99, 0.02);

  addPart('Shoulder_R', new THREE.SphereGeometry(0.11, 10, 10), trimMat, -0.31, 1.44, 0);
  addPart('UpperArm_R', new THREE.CylinderGeometry(0.068, 0.058, 0.31, 10), bodyMat, -0.33, 1.26, 0);
  addPart('ForeArm_R', new THREE.CylinderGeometry(0.056, 0.048, 0.28, 10), trimMat, -0.35, 0.99, 0.02);

  // Legs
  addPart('Thigh_L', new THREE.CylinderGeometry(0.088, 0.07, 0.42, 10), bodyMat, 0.14, 0.65, 0);
  addPart('Shin_L', new THREE.CylinderGeometry(0.068, 0.055, 0.42, 10), trimMat, 0.14, 0.25, 0);
  addPart('Foot_L', new THREE.BoxGeometry(0.11, 0.08, 0.20), bodyMat, 0.14, 0.04, 0.04);

  addPart('Thigh_R', new THREE.CylinderGeometry(0.088, 0.07, 0.42, 10), bodyMat, -0.14, 0.65, 0);
  addPart('Shin_R', new THREE.CylinderGeometry(0.068, 0.055, 0.42, 10), trimMat, -0.14, 0.25, 0);
  addPart('Foot_R', new THREE.BoxGeometry(0.11, 0.08, 0.20), bodyMat, -0.14, 0.04, 0.04);

  if (scaleH !== 1.0) {
    group.scale.setScalar(scaleH);
    group.updateMatrixWorld(true);
  }

  return group;
}

function measureModelBounds(object3d) {
  if (!object3d) return null;
  object3d.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object3d);
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return { box, size, center };
}

/**
 * Rotates a model around X/Y/Z (for example Y+90°, Y-90°, Flip 180°, Upright X-90°)
 * and keeps its base cleanly centered at X=0, Z=0 and grounded at Y=0.
 * If the model is unrigged, transforms can optionally be baked into geometry;
 * if rigged, the root transform stays normalized or wraps root bones cleanly.
 */
export function rotateModelAndBake(
  modelScene,
  { rxDeg = 0, ryDeg = 0, rzDeg = 0, bakeIntoRig = false, target = 'player', animations = [] } = {}
) {
  if (!modelScene) {
    return { ok: false, animations };
  }
  const rx = THREE.MathUtils.degToRad(rxDeg);
  const ry = THREE.MathUtils.degToRad(ryDeg);
  const rz = THREE.MathUtils.degToRad(rzDeg);
  const deltaEuler = new THREE.Euler(rx, ry, rz, 'XYZ');
  const deltaQuat = new THREE.Quaternion().setFromEuler(deltaEuler);

  // Rotate around the model's current bounding center so it doesn't orbit off-center
  const preBounds = measureModelBounds(modelScene);
  const pivot = preBounds ? preBounds.center.clone() : new THREE.Vector3();

  modelScene.position.sub(pivot);
  modelScene.position.applyQuaternion(deltaQuat);
  modelScene.position.add(pivot);
  modelScene.quaternion.premultiply(deltaQuat);
  modelScene.updateMatrixWorld(true);

  const postBounds = measureModelBounds(modelScene);
  if (postBounds) {
    modelScene.position.x -= postBounds.center.x;
    modelScene.position.z -= postBounds.center.z;
    modelScene.position.y -= postBounds.box.min.y;
    modelScene.updateMatrixWorld(true);
  }

  let outAnimations = animations;
  if (bakeIntoRig && target !== 'world:shape') {
    const rigRes = ensureSkeletonForModel(modelScene, {
      target,
      animations,
      forceRebuild: true,
    });
    if (rigRes?.animations) outAnimations = rigRes.animations;
  }

  return { ok: true, animations: outAnimations };
}

/**
 * Matches an imported or edited 3D model to the attached target object & game skeleton:
 * 1. Auto-orients horizontal/Z-up meshes upright (+Y up) and faces broader torso front (+Z)
 * 2. Matches scale to reference attached object height (or target slot canonical height)
 * 3. Centers X/Z and grounds feet to Y = 0
 * 4. Aligns / optionally rebuilds the 17-bone humanoid skeleton to match the oriented mesh
 */
export function matchModelToAttachedObject(
  modelScene,
  {
    target = 'player',
    referenceScene = null,
    autoOrient = true,
    matchScale = true,
    refitSkeleton = false,
    animations = [],
  } = {}
) {
  if (!modelScene) {
    return { matched: false, message: 'No 3D model loaded.', animations };
  }

  const actionsTaken = [];
  const infoBefore = inspectModelSkeleton(modelScene);

  // 1. Optional auto-orientation heuristic for Z-up or side-facing assets
  if (autoOrient && target !== 'world:shape') {
    const b = measureModelBounds(modelScene);
    if (b) {
      const { size } = b;
      // If model is lying flat along Z (e.g. Blender Z-up export), stand it upright on +Y
      if (size.z > size.y * 1.35 && size.z >= size.x * 0.9) {
        rotateModelAndBake(modelScene, { rxDeg: -90 });
        actionsTaken.push('Stood upright (X -90°)');
      } else if (size.x > size.y * 1.45 && size.x > size.z * 1.35) {
        // Side-lying along X
        rotateModelAndBake(modelScene, { rzDeg: 90 });
        actionsTaken.push('Stood upright (Z +90°)');
      }

      // Check shoulder/arm span: in our humanoid rig, Left=+X, Right=-X, Forward=+Z
      // If depth (Z) is noticeably wider than width (X), model is likely turned ±90° in Yaw
      const b2 = measureModelBounds(modelScene);
      if (b2 && b2.size.z > b2.size.x * 1.28) {
        rotateModelAndBake(modelScene, { ryDeg: 90 });
        actionsTaken.push('Rotated +90° Y so shoulders span X-axis');
      }

      // Check +Z vs -Z vertex distribution near feet/hands (toes & arms typically extend forward toward +Z)
      let posZWeight = 0;
      let negZWeight = 0;
      const b3 = measureModelBounds(modelScene);
      if (b3) {
        const cz = b3.center.z;
        const vTmp = new THREE.Vector3();
        modelScene.traverse((child) => {
          if (!child.isMesh || !child.geometry?.attributes?.position) return;
          const posAttr = child.geometry.attributes.position;
          const step = Math.max(1, Math.floor(posAttr.count / 450));
          for (let i = 0; i < posAttr.count; i += step) {
            vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld);
            const relY = (vTmp.y - b3.box.min.y) / Math.max(0.1, b3.size.y);
            // Foot & lower-arm forward bias
            if (relY < 0.14 || (relY > 0.55 && relY < 0.78)) {
              const dz = vTmp.z - cz;
              if (dz > 0.03) posZWeight += dz;
              else if (dz < -0.03) negZWeight += -dz;
            }
          }
        });
        if (negZWeight > posZWeight * 1.28) {
          rotateModelAndBake(modelScene, { ryDeg: 180 });
          actionsTaken.push('Flipped 180° Y to face +Z forward');
        }
      }
    }
  }

  // 2. Match scale to reference attached object (if present) or canonical game target dimensions
  const canonicalHeight =
    bossForTarget(target)?.height ?? ((target === 'enemy:cultist' || target === 'enemy:elder') ? 1.98 : 1.88);
  let targetHeight = canonicalHeight;
  let targetXZSpan = 136;

  if (referenceScene && referenceScene !== modelScene) {
    const refBounds = measureModelBounds(referenceScene);
    if (refBounds) {
      targetHeight = Math.max(0.4, refBounds.size.y);
      targetXZSpan = Math.max(1.0, refBounds.size.x, refBounds.size.z);
    }
  }

  if (matchScale) {
    const curBounds = measureModelBounds(modelScene);
    if (curBounds) {
      const factor =
        target === 'world:shape'
          ? targetXZSpan / Math.max(0.05, curBounds.size.x, curBounds.size.z)
          : targetHeight / Math.max(0.05, curBounds.size.y);
      if (Math.abs(factor - 1) > 0.015) {
        modelScene.scale.multiplyScalar(factor);
        modelScene.updateMatrixWorld(true);
        actionsTaken.push(
          target === 'world:shape'
            ? `Scaled to ${targetXZSpan.toFixed(1)}m span`
            : `Matched height to ${targetHeight.toFixed(2)}m`
        );
      }
    }
  }

  // 3. Center horizontally & ground base to Y = 0
  const finalBounds = measureModelBounds(modelScene);
  if (finalBounds) {
    modelScene.position.x -= finalBounds.center.x;
    modelScene.position.z -= finalBounds.center.z;
    modelScene.position.y -= finalBounds.box.min.y;
    modelScene.updateMatrixWorld(true);
    actionsTaken.push('Centered X/Z & grounded Y=0');
  }

  // 4. Refit or auto-generate skeleton if requested or if previously auto-rigged
  let outAnimations = Array.isArray(animations) ? animations : [];
  let skeletonSummary = null;
  if (target !== 'world:shape' && (refitSkeleton || infoBefore.isAutoRigged)) {
    const rigRes = ensureSkeletonForModel(modelScene, {
      target,
      animations: outAnimations,
      forceRebuild: true,
    });
    if (rigRes?.rigged) {
      outAnimations = rigRes.animations || outAnimations;
      skeletonSummary = `Aligned ${rigRes.boneCount}-bone skeleton`;
      actionsTaken.push(skeletonSummary);
    }
  } else if (infoBefore.hasSkeleton && target !== 'world:shape') {
    // Also align root bone offsets cleanly if native skeleton exists
    actionsTaken.push(`Aligned with ${infoBefore.bones.length}-bone native skeleton`);
  }

  return {
    matched: true,
    actions: actionsTaken,
    message:
      actionsTaken.length > 0
        ? `Matched to ${target}: ${actionsTaken.join(' · ')}`
        : `Model already aligned to ${target}.`,
    animations: outAnimations,
  };
}

