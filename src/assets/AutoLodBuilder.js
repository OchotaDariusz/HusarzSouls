import * as THREE from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';

const simplifyModifier = new SimplifyModifier();

export function getDefaultLodPreset(target = 'player') {
  if (target === 'world:shape') {
    return {
      lod1Distance: 28,
      lod2Distance: 58,
      lod1Ratio: 0.5,
      lod2Ratio: 0.22,
      hysteresis: 0.08,
    };
  }
  if (target === 'enemy:boss') {
    return {
      lod1Distance: 18,
      lod2Distance: 36,
      lod1Ratio: 0.5,
      lod2Ratio: 0.24,
      hysteresis: 0.08,
    };
  }
  return {
    lod1Distance: 14,
    lod2Distance: 28,
    lod1Ratio: 0.5,
    lod2Ratio: 0.22,
    hysteresis: 0.08,
  };
}

export function getGeometryTriangleCount(geometry) {
  if (!geometry?.attributes?.position) return 0;
  if (geometry.index) return Math.floor(geometry.index.count / 3);
  return Math.floor(geometry.attributes.position.count / 3);
}

/**
 * Transfers nearest-vertex skinIndex and skinWeight attributes from sourceGeometry
 * onto a simplified targetGeometry so SkinnedMeshes keep animating cleanly across LODs.
 */
function transferSkinningAttributes(sourceGeometry, targetGeometry) {
  const srcPos = sourceGeometry?.attributes?.position;
  const srcSkinIdx = sourceGeometry?.attributes?.skinIndex;
  const srcSkinWt = sourceGeometry?.attributes?.skinWeight;
  const dstPos = targetGeometry?.attributes?.position;
  if (!srcPos || !srcSkinIdx || !srcSkinWt || !dstPos || srcPos.count === 0 || dstPos.count === 0) {
    return;
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < srcPos.count; i++) {
    const x = srcPos.getX(i);
    const y = srcPos.getY(i);
    const z = srcPos.getZ(i);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const span = Math.max(1e-4, maxX - minX, maxY - minY, maxZ - minZ);
  const gridRes = Math.max(4, Math.min(28, Math.round(Math.cbrt(srcPos.count))));
  const cellSize = span / gridRes;
  const buckets = new Map();

  const cellKey = (cx, cy, cz) => `${cx},${cy},${cz}`;
  for (let i = 0; i < srcPos.count; i++) {
    const cx = Math.min(gridRes, Math.max(0, Math.floor((srcPos.getX(i) - minX) / cellSize)));
    const cy = Math.min(gridRes, Math.max(0, Math.floor((srcPos.getY(i) - minY) / cellSize)));
    const cz = Math.min(gridRes, Math.max(0, Math.floor((srcPos.getZ(i) - minZ) / cellSize)));
    const key = cellKey(cx, cy, cz);
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(i);
  }

  const dstCount = dstPos.count;
  const outIdx = new Uint16Array(dstCount * 4);
  const outWt = new Float32Array(dstCount * 4);

  for (let di = 0; di < dstCount; di++) {
    const tx = dstPos.getX(di);
    const ty = dstPos.getY(di);
    const tz = dstPos.getZ(di);

    const cx = Math.min(gridRes, Math.max(0, Math.floor((tx - minX) / cellSize)));
    const cy = Math.min(gridRes, Math.max(0, Math.floor((ty - minY) / cellSize)));
    const cz = Math.min(gridRes, Math.max(0, Math.floor((tz - minZ) / cellSize)));

    let bestIdx = 0;
    let bestDistSq = Infinity;

    for (let ring = 0; ring <= 2; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dy = -ring; dy <= ring; dy++) {
          for (let dx = -ring; dx <= ring; dx++) {
            if (
              ring > 0 &&
              Math.abs(dx) < ring &&
              Math.abs(dy) < ring &&
              Math.abs(dz) < ring
            ) {
              continue;
            }
            const arr = buckets.get(cellKey(cx + dx, cy + dy, cz + dz));
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const si = arr[k];
              const ddx = srcPos.getX(si) - tx;
              const ddy = srcPos.getY(si) - ty;
              const ddz = srcPos.getZ(si) - tz;
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
              if (d2 < bestDistSq) {
                bestDistSq = d2;
                bestIdx = si;
              }
            }
          }
        }
      }
      if (bestDistSq < Infinity) break;
    }

    if (bestDistSq === Infinity) {
      const stride = srcPos.count > 4000 ? Math.ceil(srcPos.count / 1500) : 1;
      for (let si = 0; si < srcPos.count; si += stride) {
        const ddx = srcPos.getX(si) - tx;
        const ddy = srcPos.getY(si) - ty;
        const ddz = srcPos.getZ(si) - tz;
        const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = si;
        }
      }
    }

    const base = di * 4;
    outIdx[base] = srcSkinIdx.getX(bestIdx);
    outIdx[base + 1] = srcSkinIdx.getY(bestIdx);
    outIdx[base + 2] = srcSkinIdx.getZ(bestIdx);
    outIdx[base + 3] = srcSkinIdx.getW(bestIdx);

    const w0 = srcSkinWt.getX(bestIdx);
    const w1 = srcSkinWt.getY(bestIdx);
    const w2 = srcSkinWt.getZ(bestIdx);
    const w3 = srcSkinWt.getW(bestIdx);
    const sum = w0 + w1 + w2 + w3 || 1;
    outWt[base] = w0 / sum;
    outWt[base + 1] = w1 / sum;
    outWt[base + 2] = w2 / sum;
    outWt[base + 3] = w3 / sum;
  }

  targetGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outIdx, 4));
  targetGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outWt, 4));
}

/**
 * Fast O(N) spatial voxel vertex-clustering decimator for high-poly meshes where
 * progressive O(V^2) edge collapse would stall the UI thread.
 */
function vertexClusterSimplify(geometry, targetRatio) {
  const posAttr = geometry.attributes?.position;
  if (!posAttr || posAttr.count < 12) return geometry.clone();

  const indexAttr = geometry.index;
  const origTris = getGeometryTriangleCount(geometry);
  if (origTris <= 12) return geometry.clone();

  const uvAttr = geometry.attributes?.uv || null;
  const normAttr = geometry.attributes?.normal || null;
  const colAttr = geometry.attributes?.color || null;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const sx = Math.max(1e-4, maxX - minX);
  const sy = Math.max(1e-4, maxY - minY);
  const sz = Math.max(1e-4, maxZ - minZ);
  const maxSpan = Math.max(sx, sy, sz);

  const desiredTris = Math.max(12, Math.round(origTris * Math.max(0.08, Math.min(0.9, targetRatio))));
  let lowRes = 4;
  let highRes = Math.max(12, Math.min(96, Math.round(Math.cbrt(posAttr.count) * 1.45)));
  let bestRes = Math.max(5, Math.round(lowRes + (highRes - lowRes) * Math.sqrt(targetRatio)));

  const evalCluster = (res) => {
    const cell = maxSpan / res;
    const map = new Int32Array(posAttr.count);
    const cellToNew = new Map();
    let nextId = 0;
    for (let i = 0; i < posAttr.count; i++) {
      const gx = Math.floor((posAttr.getX(i) - minX) / cell);
      const gy = Math.floor((posAttr.getY(i) - minY) / cell);
      const gz = Math.floor((posAttr.getZ(i) - minZ) / cell);
      const key = gx + gy * 1024 + gz * 1048576;
      let id = cellToNew.get(key);
      if (id === undefined) {
        id = nextId++;
        cellToNew.set(key, id);
      }
      map[i] = id;
    }
    let triCount = 0;
    for (let t = 0; t < origTris; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      const a = map[i0];
      const b = map[i1];
      const c = map[i2];
      if (a !== b && b !== c && a !== c) triCount += 1;
    }
    return { triCount, map, clusterCount: nextId };
  };

  let bestEval = null;
  let bestDiff = Infinity;
  for (let step = 0; step < 7; step++) {
    const mid = Math.round((lowRes + highRes) * 0.5);
    const res = evalCluster(mid);
    const diff = Math.abs(res.triCount - desiredTris);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestRes = mid;
      bestEval = res;
    }
    if (res.triCount < desiredTris) {
      lowRes = mid + 1;
    } else {
      highRes = mid - 1;
    }
    if (lowRes > highRes) break;
  }

  if (!bestEval || bestEval.triCount < 8) {
    bestEval = evalCluster(Math.max(bestRes, 8));
  }

  const { map, clusterCount } = bestEval;
  const sumPos = new Float32Array(clusterCount * 3);
  const counts = new Uint32Array(clusterCount);
  const sumNorm = normAttr ? new Float32Array(clusterCount * 3) : null;
  const sumUv = uvAttr ? new Float32Array(clusterCount * 2) : null;
  const sumCol = colAttr ? new Float32Array(clusterCount * 3) : null;

  for (let i = 0; i < posAttr.count; i++) {
    const cid = map[i];
    counts[cid] += 1;
    sumPos[cid * 3] += posAttr.getX(i);
    sumPos[cid * 3 + 1] += posAttr.getY(i);
    sumPos[cid * 3 + 2] += posAttr.getZ(i);
    if (sumNorm) {
      sumNorm[cid * 3] += normAttr.getX(i);
      sumNorm[cid * 3 + 1] += normAttr.getY(i);
      sumNorm[cid * 3 + 2] += normAttr.getZ(i);
    }
    if (sumUv) {
      sumUv[cid * 2] += uvAttr.getX(i);
      sumUv[cid * 2 + 1] += uvAttr.getY(i);
    }
    if (sumCol) {
      sumCol[cid * 3] += colAttr.getX(i);
      sumCol[cid * 3 + 1] += colAttr.getY(i);
      sumCol[cid * 3 + 2] += colAttr.getZ(i);
    }
  }

  const outPos = new Float32Array(clusterCount * 3);
  const outNorm = sumNorm ? new Float32Array(clusterCount * 3) : null;
  const outUv = sumUv ? new Float32Array(clusterCount * 2) : null;
  const outCol = sumCol ? new Float32Array(clusterCount * 3) : null;

  for (let cid = 0; cid < clusterCount; cid++) {
    const cnt = counts[cid] || 1;
    outPos[cid * 3] = sumPos[cid * 3] / cnt;
    outPos[cid * 3 + 1] = sumPos[cid * 3 + 1] / cnt;
    outPos[cid * 3 + 2] = sumPos[cid * 3 + 2] / cnt;
    if (outNorm) {
      const nx = sumNorm[cid * 3];
      const ny = sumNorm[cid * 3 + 1];
      const nz = sumNorm[cid * 3 + 2];
      const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
      outNorm[cid * 3] = nx * inv;
      outNorm[cid * 3 + 1] = ny * inv;
      outNorm[cid * 3 + 2] = nz * inv;
    }
    if (outUv) {
      outUv[cid * 2] = sumUv[cid * 2] / cnt;
      outUv[cid * 2 + 1] = sumUv[cid * 2 + 1] / cnt;
    }
    if (outCol) {
      outCol[cid * 3] = sumCol[cid * 3] / cnt;
      outCol[cid * 3 + 1] = sumCol[cid * 3 + 1] / cnt;
      outCol[cid * 3 + 2] = sumCol[cid * 3 + 2] / cnt;
    }
  }

  const outIndices = [];
  const seenTriKeys = new Set();
  for (let t = 0; t < origTris; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const a = map[i0];
    const b = map[i1];
    const c = map[i2];
    if (a === b || b === c || a === c) continue;
    const lo = Math.min(a, b, c);
    const hi = Math.max(a, b, c);
    const mid = a + b + c - lo - hi;
    const triKey = `${lo}_${mid}_${hi}`;
    if (seenTriKeys.has(triKey)) continue;
    seenTriKeys.add(triKey);
    outIndices.push(a, b, c);
  }

  if (outIndices.length < 12) {
    return geometry.clone();
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) outGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  if (outUv) outGeo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  if (outCol) outGeo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
  outGeo.setIndex(outIndices);
  if (!outNorm) outGeo.computeVertexNormals();
  return outGeo;
}

/**
 * Produces a simplified BufferGeometry at roughly `targetRatio` of original triangles,
 * automatically choosing progressive edge collapse for compact meshes and O(N) spatial
 * vertex clustering for heavy meshes, while retaining UVs, vertex colors, and skin weights.
 */
export function simplifyGeometry(sourceGeometry, targetRatio = 0.5) {
  if (!sourceGeometry?.attributes?.position) return sourceGeometry;

  const clampedRatio = Math.max(0.08, Math.min(0.92, Number(targetRatio) || 0.5));
  const origTris = getGeometryTriangleCount(sourceGeometry);
  if (origTris <= 14) {
    return sourceGeometry.clone();
  }

  let simplified = null;
  try {
    const clean = sourceGeometry.clone();
    delete clean.morphAttributes.position;
    delete clean.morphAttributes.normal;
    for (const attrName of Object.keys(clean.attributes)) {
      if (!['position', 'uv', 'normal', 'tangent', 'color'].includes(attrName)) {
        clean.deleteAttribute(attrName);
      }
    }
    const merged = BufferGeometryUtils.mergeVertices(clean, 1e-4);
    const mergedVerts = merged.attributes?.position?.count || 0;

    if (mergedVerts > 24 && mergedVerts <= 2800) {
      const removeCount = Math.max(
        1,
        Math.min(mergedVerts - 8, Math.round(mergedVerts * (1 - clampedRatio)))
      );
      simplified = simplifyModifier.modify(merged, removeCount);
      if (getGeometryTriangleCount(simplified) < 8) {
        simplified = vertexClusterSimplify(sourceGeometry, clampedRatio);
      }
    } else {
      simplified = vertexClusterSimplify(sourceGeometry, clampedRatio);
    }
  } catch {
    simplified = vertexClusterSimplify(sourceGeometry, clampedRatio);
  }

  if (!simplified || !simplified.attributes?.position || getGeometryTriangleCount(simplified) === 0) {
    simplified = sourceGeometry.clone();
  }

  if (!simplified.attributes.normal) {
    simplified.computeVertexNormals();
  }

  if (sourceGeometry.attributes?.skinIndex && sourceGeometry.attributes?.skinWeight) {
    transferSkinningAttributes(sourceGeometry, simplified);
  }

  return simplified;
}

/**
 * Unwraps any previously generated `THREE.LOD` containers inside `root` back to their base
 * LOD0 mesh so repeated Auto-LOD runs stay clean and idempotent.
 */
export function unwrapAutoLods(root, scopeMesh = null) {
  if (!root && !scopeMesh) return 0;
  const lodNodes = [];
  const collect = (node) => {
    if (node?.isLOD && node.userData?.isAutoLodGroup) {
      lodNodes.push(node);
    }
  };
  if (scopeMesh?.parent?.isLOD && scopeMesh.parent.userData?.isAutoLodGroup) {
    lodNodes.push(scopeMesh.parent);
  } else if (root) {
    root.traverse(collect);
  }

  let unwrapped = 0;
  for (const lod of lodNodes) {
    const parent = lod.parent;
    const baseObj = lod.levels?.[0]?.object || lod.children?.[0];
    if (!parent || !baseObj) continue;

    const childIdx = parent.children.indexOf(lod);
    baseObj.position.copy(lod.position);
    baseObj.rotation.copy(lod.rotation);
    baseObj.scale.copy(lod.scale);
    baseObj.visible = true;
    delete baseObj.userData.lodLevel;

    for (let i = 1; i < lod.levels.length; i++) {
      const alt = lod.levels[i]?.object;
      if (alt && alt !== baseObj && alt.geometry) {
        alt.geometry.dispose?.();
      }
    }

    parent.remove(lod);
    parent.add(baseObj);
    if (childIdx >= 0 && childIdx < parent.children.length - 1) {
      const last = parent.children.pop();
      parent.children.splice(childIdx, 0, last);
    }
    unwrapped += 1;
  }
  return unwrapped;
}

/**
 * Generates lower-poly LOD1 & LOD2 meshes and installs THREE.LOD containers with configured
 * camera-distance switching thresholds for both the Editor viewport and in-game rendering.
 */
export function generateAutoLodsForModel(root, options = {}) {
  const {
    target = 'player',
    scopeMesh = null,
    camera = null,
  } = options;

  const preset = getDefaultLodPreset(target);
  const lod1Distance = Math.max(2, Number(options.lod1Distance ?? preset.lod1Distance));
  const lod2Distance = Math.max(lod1Distance + 2, Number(options.lod2Distance ?? preset.lod2Distance));
  const lod1Ratio = Math.max(0.15, Math.min(0.85, Number(options.lod1Ratio ?? preset.lod1Ratio)));
  const lod2Ratio = Math.max(0.08, Math.min(lod1Ratio - 0.05, Number(options.lod2Ratio ?? preset.lod2Ratio)));
  const hysteresis = Math.max(0, Math.min(0.25, Number(options.hysteresis ?? preset.hysteresis)));

  const stats = {
    lodGroupCount: 0,
    skippedLowPolyCount: 0,
    lod0Tris: 0,
    lod1Tris: 0,
    lod2Tris: 0,
    reductionPct: 0,
    lod1Distance,
    lod2Distance,
    lod1Ratio,
    lod2Ratio,
    primaryMesh: null,
  };

  if (!root && !scopeMesh) return stats;

  unwrapAutoLods(root, scopeMesh);

  const candidates = [];
  if (scopeMesh?.isMesh) {
    candidates.push(scopeMesh);
  } else if (root) {
    root.traverse((obj) => {
      if (obj.isMesh && !obj.userData?.lodLevel) {
        candidates.push(obj);
      }
    });
  }

  for (const mesh of candidates) {
    const parent = mesh.parent;
    const origTris = getGeometryTriangleCount(mesh.geometry);
    if (!parent || origTris < 16) {
      stats.skippedLowPolyCount += 1;
      stats.lod0Tris += origTris;
      stats.lod1Tris += origTris;
      stats.lod2Tris += origTris;
      continue;
    }

    const lod1Geo = simplifyGeometry(mesh.geometry, lod1Ratio);
    const lod2Geo = simplifyGeometry(mesh.geometry, lod2Ratio);
    const lod1Tris = getGeometryTriangleCount(lod1Geo);
    const lod2Tris = getGeometryTriangleCount(lod2Geo);

    const buildLodMesh = (geo, levelIndex) => {
      let clonedMesh;
      if (mesh.isSkinnedMesh && mesh.skeleton) {
        clonedMesh = new THREE.SkinnedMesh(geo, mesh.material);
        clonedMesh.bind(mesh.skeleton, mesh.bindMatrix);
      } else {
        clonedMesh = new THREE.Mesh(geo, mesh.material);
      }
      clonedMesh.name = `${mesh.name || 'Mesh'}_LOD${levelIndex}`;
      clonedMesh.castShadow = levelIndex < 2 ? mesh.castShadow : false;
      clonedMesh.receiveShadow = mesh.receiveShadow;
      clonedMesh.frustumCulled = mesh.frustumCulled;
      clonedMesh.userData = {
        ...mesh.userData,
        lodLevel: levelIndex,
      };
      return clonedMesh;
    };

    const lod = new THREE.LOD();
    lod.name = `${mesh.name || 'Mesh'}_LOD`;
    lod.autoUpdate = true;
    lod.position.copy(mesh.position);
    lod.rotation.copy(mesh.rotation);
    lod.scale.copy(mesh.scale);
    lod.userData = {
      isAutoLodGroup: true,
      lodDistances: [0, lod1Distance, lod2Distance],
      lodRatios: [1, lod1Ratio, lod2Ratio],
      lodStats: { lod0Tris, lod1Tris, lod2Tris },
    };

    const childIdx = parent.children.indexOf(mesh);
    parent.remove(mesh);

    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.userData.lodLevel = 0;

    const lod1Mesh = buildLodMesh(lod1Geo, 1);
    const lod2Mesh = buildLodMesh(lod2Geo, 2);

    lod.addLevel(mesh, 0, hysteresis);
    lod.addLevel(lod1Mesh, lod1Distance, hysteresis);
    lod.addLevel(lod2Mesh, lod2Distance, hysteresis);

    parent.add(lod);
    if (childIdx >= 0 && childIdx < parent.children.length - 1) {
      const last = parent.children.pop();
      parent.children.splice(childIdx, 0, last);
    }

    if (camera) {
      lod.updateMatrixWorld(true);
      lod.update(camera);
    }

    if (!stats.primaryMesh) stats.primaryMesh = mesh;
    stats.lodGroupCount += 1;
    stats.lod0Tris += origTris;
    stats.lod1Tris += lod1Tris;
    stats.lod2Tris += lod2Tris;
  }

  if (stats.lod0Tris > 0 && stats.lodGroupCount > 0) {
    stats.reductionPct = Math.max(
      0,
      Math.round((1 - stats.lod2Tris / stats.lod0Tris) * 100)
    );
  }

  return stats;
}

/**
 * Audits current LOD setup and active camera distance levels in a model hierarchy.
 */
export function inspectModelLods(root) {
  const groups = [];
  if (!root) {
    return {
      hasLod: false,
      groupCount: 0,
      activeLevel: 0,
      lod1Distance: null,
      lod2Distance: null,
      lod0Tris: 0,
      lod1Tris: 0,
      lod2Tris: 0,
    };
  }

  let lod0Tris = 0;
  let lod1Tris = 0;
  let lod2Tris = 0;

  root.traverse((node) => {
    if (node.isLOD && node.userData?.isAutoLodGroup) {
      groups.push(node);
      lod0Tris += getGeometryTriangleCount(node.levels?.[0]?.object?.geometry);
      lod1Tris += getGeometryTriangleCount(node.levels?.[1]?.object?.geometry);
      lod2Tris += getGeometryTriangleCount(node.levels?.[2]?.object?.geometry);
    }
  });

  if (groups.length === 0) {
    return {
      hasLod: false,
      groupCount: 0,
      activeLevel: 0,
      lod1Distance: null,
      lod2Distance: null,
      lod0Tris: 0,
      lod1Tris: 0,
      lod2Tris: 0,
    };
  }

  const first = groups[0];
  const dists = first.userData?.lodDistances || [0, first.levels?.[1]?.distance || 14, first.levels?.[2]?.distance || 28];
  return {
    hasLod: true,
    groupCount: groups.length,
    activeLevel: first.getCurrentLevel?.() ?? 0,
    lod1Distance: dists[1] ?? 14,
    lod2Distance: dists[2] ?? 28,
    lod0Tris,
    lod1Tris,
    lod2Tris,
  };
}
