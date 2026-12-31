import * as THREE from 'three';

const _tmpColor = new THREE.Color();
const _localHit = new THREE.Vector3();
const _vtxPos = new THREE.Vector3();
const _avgCol = new THREE.Color();
const _invMat = new THREE.Matrix4();

export const VERTEX_BLEND_MODES = {
  tint: {
    id: 'tint',
    label: 'Standard Vertex Tint',
    hint: 'Multiplies base albedo directly by painted RGB vertex colors.',
  },
  moss_ash_arcane: {
    id: 'moss_ash_arcane',
    label: 'Moss / Ash / Arcane Mask',
    hint: 'R = Ancient Moss & Patina · G = Charred Soot & Ash · B = Glowing Soul Runes · Dark = Grime AO.',
  },
  blood_scorch_frost: {
    id: 'blood_scorch_frost',
    label: 'Blood / Scorch / Frost Mask',
    hint: 'R = Wet Crimson Blood · G = Smoldering Magma Cracks · B = Hoarfrost Ice · Dark = Scorch Soot.',
  },
  patina_gold_void: {
    id: 'patina_gold_void',
    label: 'Patina / Gilt Gold / Void Mask',
    hint: 'R = Verdigris Copper · G = Burnished Gold Trim · B = Abyssal Void Glow · Dark = Oil Patina.',
  },
};

function setMaterialVertexColorsEnabled(mat) {
  if (!mat) return;
  const mats = Array.isArray(mat) ? mat : [mat];
  for (const m of mats) {
    if (!m || m.isShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial) continue;
    if (!m.vertexColors) {
      m.vertexColors = true;
      m.needsUpdate = true;
    }
  }
}

/**
 * Ensures `mesh.geometry` has a writable Float32 RGB `color` BufferAttribute
 * (defaulting unpainted vertices to neutral white 1,1,1 so original textures stay intact)
 * and enables `material.vertexColors = true`.
 */
export function ensureMeshVertexColors(mesh, defaultHex = '#ffffff') {
  const geo = mesh?.geometry;
  const pos = geo?.attributes?.position;
  if (!geo || !pos || pos.count === 0) return null;

  let colAttr = geo.attributes.color;
  if (!colAttr || colAttr.count !== pos.count || colAttr.itemSize < 3 || !(colAttr.array instanceof Float32Array)) {
    const arr = new Float32Array(pos.count * 3);
    if (colAttr && colAttr.count === pos.count && colAttr.itemSize >= 3) {
      const scale = colAttr.normalized && !(colAttr.array instanceof Float32Array) ? 1 / 255 : 1;
      for (let i = 0; i < pos.count; i++) {
        arr[i * 3] = Math.min(1, Math.max(0, colAttr.getX(i) * scale));
        arr[i * 3 + 1] = Math.min(1, Math.max(0, colAttr.getY(i) * scale));
        arr[i * 3 + 2] = Math.min(1, Math.max(0, colAttr.getZ(i) * scale));
      }
    } else {
      _tmpColor.set(defaultHex);
      for (let i = 0; i < pos.count; i++) {
        arr[i * 3] = _tmpColor.r;
        arr[i * 3 + 1] = _tmpColor.g;
        arr[i * 3 + 2] = _tmpColor.b;
      }
    }
    colAttr = new THREE.Float32BufferAttribute(arr, 3);
    geo.setAttribute('color', colAttr);
    colAttr.needsUpdate = true;
  }

  setMaterialVertexColorsEnabled(mesh.material);
  return colAttr;
}

/**
 * Snapshots a mesh's vertex color Float32Array for undo history.
 */
export function captureVertexColorSnapshot(mesh) {
  const colAttr = ensureMeshVertexColors(mesh);
  if (!colAttr) return null;
  return new Float32Array(colAttr.array);
}

/**
 * Restores a previously captured vertex color Float32Array snapshot onto `mesh`.
 */
export function restoreVertexColorSnapshot(mesh, snapshot) {
  if (!mesh?.geometry || !snapshot) return false;
  const colAttr = ensureMeshVertexColors(mesh);
  if (!colAttr || colAttr.array.length !== snapshot.length) return false;
  colAttr.array.set(snapshot);
  colAttr.needsUpdate = true;
  mesh.userData.hasPaintedVertexColors = true;
  syncVertexColorsToSiblingLods(mesh);
  return true;
}

/**
 * Synchronizes vertex colors from a painted LOD0 mesh onto sibling LOD1/LOD2 meshes
 * inside a THREE.LOD parent so distance switching keeps painted blending masks intact.
 */
export function syncVertexColorsToSiblingLods(sourceMesh) {
  const parent = sourceMesh?.parent;
  if (!parent?.isLOD || !parent.userData?.isAutoLodGroup) return 0;
  const srcPos = sourceMesh.geometry?.attributes?.position;
  const srcCol = sourceMesh.geometry?.attributes?.color;
  if (!srcPos || !srcCol || srcPos.count === 0) return 0;

  let updatedLevels = 0;
  for (const level of parent.levels || []) {
    const lodMesh = level?.object;
    if (!lodMesh || lodMesh === sourceMesh || !lodMesh.geometry?.attributes?.position) continue;
    const dstPos = lodMesh.geometry.attributes.position;
    const dstCol = ensureMeshVertexColors(lodMesh);
    if (!dstCol) continue;

    const stride = srcPos.count > 4500 ? Math.ceil(srcPos.count / 1800) : 1;
    for (let di = 0; di < dstPos.count; di++) {
      const tx = dstPos.getX(di);
      const ty = dstPos.getY(di);
      const tz = dstPos.getZ(di);
      let bestIdx = 0;
      let bestD2 = Infinity;
      for (let si = 0; si < srcPos.count; si += stride) {
        const dx = srcPos.getX(si) - tx;
        const dy = srcPos.getY(si) - ty;
        const dz = srcPos.getZ(si) - tz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = si;
        }
      }
      dstCol.setXYZ(di, srcCol.getX(bestIdx), srcCol.getY(bestIdx), srcCol.getZ(bestIdx));
    }
    dstCol.needsUpdate = true;
    updatedLevels += 1;
  }
  return updatedLevels;
}

/**
 * Paints, smooths, or erases vertex colors on `mesh` within a spherical world-space brush.
 */
export function paintMeshAtWorldPoint({
  mesh,
  worldPoint,
  radius = 0.35,
  strength = 0.65,
  falloff = 0.65,
  colorHex = '#ff2a1f',
  mode = 'paint',
}) {
  if (!mesh?.isMesh || !mesh.geometry?.attributes?.position || !worldPoint) {
    return { paintedVertices: 0 };
  }

  const colAttr = ensureMeshVertexColors(mesh);
  if (!colAttr) return { paintedVertices: 0 };

  mesh.updateMatrixWorld(true);
  _invMat.copy(mesh.matrixWorld).invert();
  _localHit.copy(worldPoint).applyMatrix4(_invMat);

  // Convert world brush radius into approximate local radius under object scale
  const ws = mesh.getWorldScale(_vtxPos);
  const avgScale = Math.max(0.001, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);
  const localRadius = Math.max(0.005, radius / avgScale);
  const localRadiusSq = localRadius * localRadius;

  const posAttr = mesh.geometry.attributes.position;
  const count = posAttr.count;
  const isSkinned = Boolean(mesh.isSkinnedMesh && typeof mesh.getVertexPosition === 'function');
  const clampedStrength = Math.max(0.02, Math.min(1, strength));
  const softPower = 0.35 + Math.max(0, Math.min(1, falloff)) * 2.15;

  if (mode === 'erase') {
    _tmpColor.setRGB(1, 1, 1);
  } else {
    _tmpColor.set(colorHex);
  }

  const touched = [];
  for (let i = 0; i < count; i++) {
    if (isSkinned) {
      mesh.getVertexPosition(i, _vtxPos);
    } else {
      _vtxPos.fromBufferAttribute(posAttr, i);
    }
    const d2 = _vtxPos.distanceToSquared(_localHit);
    if (d2 <= localRadiusSq) {
      const dist = Math.sqrt(d2);
      const t = 1 - dist / localRadius;
      const w = Math.pow(Math.max(0, t), softPower) * clampedStrength;
      touched.push(i, w);
    }
  }

  if (touched.length === 0) {
    return { paintedVertices: 0 };
  }

  if (mode === 'smooth') {
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    let wSum = 0;
    for (let k = 0; k < touched.length; k += 2) {
      const idx = touched[k];
      const w = touched[k + 1] + 0.05;
      avgR += colAttr.getX(idx) * w;
      avgG += colAttr.getY(idx) * w;
      avgB += colAttr.getZ(idx) * w;
      wSum += w;
    }
    if (wSum > 0) {
      _avgCol.setRGB(avgR / wSum, avgG / wSum, avgB / wSum);
      for (let k = 0; k < touched.length; k += 2) {
        const idx = touched[k];
        const w = touched[k + 1];
        const r = colAttr.getX(idx) + (_avgCol.r - colAttr.getX(idx)) * w;
        const g = colAttr.getY(idx) + (_avgCol.g - colAttr.getY(idx)) * w;
        const b = colAttr.getZ(idx) + (_avgCol.b - colAttr.getZ(idx)) * w;
        colAttr.setXYZ(idx, r, g, b);
      }
    }
  } else {
    for (let k = 0; k < touched.length; k += 2) {
      const idx = touched[k];
      const w = touched[k + 1];
      const cr = colAttr.getX(idx);
      const cg = colAttr.getY(idx);
      const cb = colAttr.getZ(idx);
      colAttr.setXYZ(
        idx,
        cr + (_tmpColor.r - cr) * w,
        cg + (_tmpColor.g - cg) * w,
        cb + (_tmpColor.b - cb) * w
      );
    }
  }

  colAttr.needsUpdate = true;
  mesh.userData.hasPaintedVertexColors = true;
  return { paintedVertices: touched.length / 2 };
}

/**
 * Fills all vertices of the scoped mesh (or every primary mesh in root) with a solid color.
 */
export function fillModelVertexColors(root, { scopeMesh = null, colorHex = '#ffffff' } = {}) {
  let meshCount = 0;
  _tmpColor.set(colorHex);

  const applyToMesh = (mesh) => {
    if (!mesh?.isMesh || !mesh.geometry?.attributes?.position) return;
    if (mesh.userData?.lodLevel > 0) return;
    const colAttr = ensureMeshVertexColors(mesh, colorHex);
    if (!colAttr) return;
    for (let i = 0; i < colAttr.count; i++) {
      colAttr.setXYZ(i, _tmpColor.r, _tmpColor.g, _tmpColor.b);
    }
    colAttr.needsUpdate = true;
    mesh.userData.hasPaintedVertexColors = colorHex.toLowerCase() !== '#ffffff';
    syncVertexColorsToSiblingLods(mesh);
    meshCount += 1;
  };

  if (scopeMesh?.isMesh) {
    applyToMesh(scopeMesh);
  } else if (root) {
    root.traverse(applyToMesh);
  }
  return meshCount;
}

const BLEND_PALETTES = {
  moss_ash_arcane: {
    rCol: 'vec3(0.14, 0.34, 0.13)',
    gCol: 'vec3(0.08, 0.08, 0.09)',
    bCol: 'vec3(0.12, 0.54, 0.92)',
    bEmissive: 'vec3(0.18, 0.72, 1.35)',
    rRough: 0.92,
    gRough: 0.96,
    bRough: 0.24,
    rMetal: 0.02,
    gMetal: 0.08,
    bMetal: 0.65,
  },
  blood_scorch_frost: {
    rCol: 'vec3(0.36, 0.03, 0.03)',
    gCol: 'vec3(0.09, 0.05, 0.04)',
    bCol: 'vec3(0.68, 0.88, 1.00)',
    bEmissive: 'vec3(0.14, 0.45, 0.72)',
    rRough: 0.16,
    gRough: 0.94,
    bRough: 0.22,
    rMetal: 0.06,
    gMetal: 0.18,
    bMetal: 0.42,
  },
  patina_gold_void: {
    rCol: 'vec3(0.15, 0.48, 0.42)',
    gCol: 'vec3(0.86, 0.64, 0.22)',
    bCol: 'vec3(0.14, 0.04, 0.28)',
    bEmissive: 'vec3(0.55, 0.18, 0.95)',
    rRough: 0.74,
    gRough: 0.22,
    bRough: 0.32,
    rMetal: 0.38,
    gMetal: 0.92,
    bMetal: 0.55,
  },
};

const vpHookState = new WeakMap();

function injectBlendShaderIntoMaterial(mat, config) {
  if (!mat || mat.isShaderMaterial || mat.isPointsMaterial || mat.isLineBasicMaterial) return;
  const mode = config?.mode || 'tint';
  const strength = Math.max(0, Math.min(1.5, Number(config?.strength ?? 0.88)));
  const noiseScale = Math.max(0.5, Math.min(24, Number(config?.noiseScale ?? 5.5)));
  const prevState = vpHookState.get(mat);

  if (!config || mode === 'tint' || !BLEND_PALETTES[mode]) {
    delete mat.userData.vertexBlendConfig;
    if (prevState && mat.onBeforeCompile === prevState.installedHook) {
      if (prevState.prevHook) {
        mat.onBeforeCompile = prevState.prevHook;
      } else {
        delete mat.onBeforeCompile;
      }
      if (prevState.prevCacheKey) {
        mat.customProgramCacheKey = prevState.prevCacheKey;
      } else {
        delete mat.customProgramCacheKey;
      }
      vpHookState.delete(mat);
      mat.needsUpdate = true;
    }
    return;
  }

  mat.userData.vertexBlendConfig = { mode, strength, noiseScale };
  mat.vertexColors = true;

  let prevHook = prevState?.prevHook || null;
  let prevKeyFn = prevState?.prevCacheKey || null;
  if (mat.onBeforeCompile && mat.onBeforeCompile !== prevState?.installedHook) {
    prevHook = mat.onBeforeCompile;
    prevKeyFn = mat.customProgramCacheKey || null;
  }

  const pal = BLEND_PALETTES[mode];

  const hook = (shader, renderer) => {
    if (prevHook) {
      prevHook(shader, renderer);
    }

    shader.uniforms.uVpStrength = { value: strength };
    shader.uniforms.uVpScale = { value: noiseScale };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vVpLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vVpLocalPos = position;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uVpStrength;
uniform float uVpScale;
varying vec3 vVpLocalPos;
float vpHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vpNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(vpHash(i), vpHash(i + vec3(1,0,0)), f.x),
        mix(vpHash(i + vec3(0,1,0)), vpHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(vpHash(i + vec3(0,0,1)), vpHash(i + vec3(1,0,1)), f.x),
        mix(vpHash(i + vec3(0,1,1)), vpHash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}`
      )
      .replace(
        '#include <color_fragment>',
        `
#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
  vec3 vpC = vColor.rgb;
  float vpN = vpNoise(vVpLocalPos * uVpScale) * 0.65 + vpNoise(vVpLocalPos * (uVpScale * 2.7)) * 0.35;
  float vpR = smoothstep(0.06, 0.62, clamp(vpC.r - max(vpC.g, vpC.b), 0.0, 1.0) + (vpN - 0.5) * 0.26 * step(0.03, clamp(vpC.r - max(vpC.g, vpC.b), 0.0, 1.0)));
  float vpG = smoothstep(0.06, 0.62, clamp(vpC.g - max(vpC.r, vpC.b), 0.0, 1.0) + (vpN - 0.5) * 0.26 * step(0.03, clamp(vpC.g - max(vpC.r, vpC.b), 0.0, 1.0)));
  float vpB = smoothstep(0.06, 0.62, clamp(vpC.b - max(vpC.r, vpC.g), 0.0, 1.0) + (vpN - 0.5) * 0.26 * step(0.03, clamp(vpC.b - max(vpC.r, vpC.g), 0.0, 1.0)));
  float vpDark = clamp(1.0 - max(vpC.r, max(vpC.g, vpC.b)), 0.0, 1.0);
  float vpMaskStrength = clamp(uVpStrength, 0.0, 1.2);
  float vpPatina = 0.72 + vpN * 0.56;
  diffuseColor.rgb = mix(diffuseColor.rgb, ${pal.rCol} * vpPatina, clamp(vpR * vpMaskStrength, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${pal.gCol} * vpPatina, clamp(vpG * vpMaskStrength, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${pal.bCol} * vpPatina, clamp(vpB * vpMaskStrength, 0.0, 1.0));
  diffuseColor.rgb *= (1.0 - vpDark * 0.78 * clamp(vpMaskStrength, 0.0, 1.0));
#endif`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
  roughnessFactor = mix(roughnessFactor, ${pal.rRough.toFixed(2)}, clamp(vpR * vpMaskStrength, 0.0, 1.0));
  roughnessFactor = mix(roughnessFactor, ${pal.gRough.toFixed(2)}, clamp(vpG * vpMaskStrength, 0.0, 1.0));
  roughnessFactor = mix(roughnessFactor, ${pal.bRough.toFixed(2)}, clamp(vpB * vpMaskStrength, 0.0, 1.0));
  roughnessFactor = mix(roughnessFactor, 0.96, clamp(vpDark * 0.8, 0.0, 1.0));
#endif`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
  metalnessFactor = mix(metalnessFactor, ${pal.rMetal.toFixed(2)}, clamp(vpR * vpMaskStrength, 0.0, 1.0));
  metalnessFactor = mix(metalnessFactor, ${pal.gMetal.toFixed(2)}, clamp(vpG * vpMaskStrength, 0.0, 1.0));
  metalnessFactor = mix(metalnessFactor, ${pal.bMetal.toFixed(2)}, clamp(vpB * vpMaskStrength, 0.0, 1.0));
#endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
  totalEmissiveRadiance += ${pal.bEmissive} * (vpB * (0.45 + 0.55 * vpN) * clamp(vpMaskStrength, 0.0, 1.2));
#endif`
      );
  };

  vpHookState.set(mat, {
    installedHook: hook,
    prevHook,
    prevCacheKey: prevKeyFn,
  });
  mat.onBeforeCompile = hook;
  mat.customProgramCacheKey = () => {
    const base = prevKeyFn ? prevKeyFn() : '';
    return `${base}|vp-${mode}-${strength.toFixed(2)}-${noiseScale.toFixed(1)}`;
  };
  mat.needsUpdate = true;
}

/**
 * Sets or updates the procedural material blending/masking mode on scoped meshes.
 */
export function applyVertexBlendModeToModel(
  root,
  { scopeMesh = null, mode = 'tint', strength = 0.88, noiseScale = 5.5 } = {}
) {
  let updatedMaterials = 0;
  const seenMats = new Set();

  const processMesh = (mesh) => {
    if (!mesh?.isMesh) return;
    ensureMeshVertexColors(mesh, '#ffffff');
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      injectBlendShaderIntoMaterial(mat, { mode, strength, noiseScale });
      updatedMaterials += 1;
    }
  };

  if (scopeMesh?.isMesh) {
    processMesh(scopeMesh);
    if (scopeMesh.parent?.isLOD && scopeMesh.parent.userData?.isAutoLodGroup) {
      for (const lv of scopeMesh.parent.levels || []) {
        if (lv?.object && lv.object !== scopeMesh) processMesh(lv.object);
      }
    }
  } else if (root) {
    root.traverse(processMesh);
  }

  return { updatedMaterials, mode, strength, noiseScale };
}

/**
 * Re-attaches any persisted `mat.userData.vertexBlendConfig` shader hooks across an object
 * hierarchy (used after cloning models or integrating custom world/character shaders).
 */
export function syncVertexBlendShadersOnHierarchy(root) {
  if (!root) return 0;
  let restored = 0;
  const seen = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (mat.userData?.vertexBlendConfig?.mode && mat.userData.vertexBlendConfig.mode !== 'tint') {
        injectBlendShaderIntoMaterial(mat, mat.userData.vertexBlendConfig);
        restored += 1;
      }
    }
  });
  return restored;
}

/**
 * Inspects vertex color & blend shader status on the target scope.
 */
export function inspectModelVertexPaintState(root, scopeMesh = null) {
  let hasVertexColors = false;
  let paintedMeshCount = 0;
  let totalVertices = 0;
  let blendMode = 'tint';
  let blendStrength = 0.88;
  let noiseScale = 5.5;

  const inspectOne = (mesh) => {
    if (!mesh?.isMesh || mesh.userData?.lodLevel > 0) return;
    const pos = mesh.geometry?.attributes?.position;
    if (pos) totalVertices += pos.count;
    if (mesh.geometry?.attributes?.color) {
      hasVertexColors = true;
      if (mesh.userData?.hasPaintedVertexColors) paintedMeshCount += 1;
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m?.userData?.vertexBlendConfig?.mode) {
        blendMode = m.userData.vertexBlendConfig.mode;
        blendStrength = m.userData.vertexBlendConfig.strength ?? 0.88;
        noiseScale = m.userData.vertexBlendConfig.noiseScale ?? 5.5;
        break;
      }
    }
  };

  if (scopeMesh?.isMesh) {
    inspectOne(scopeMesh);
  } else if (root) {
    root.traverse(inspectOne);
  }

  return {
    hasVertexColors,
    paintedMeshCount,
    totalVertices,
    blendMode,
    blendStrength,
    noiseScale,
  };
}
