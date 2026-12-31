import { bossForTarget } from '../scene/BossProfiles.js';
import * as THREE from '../engine/index.js';

const SAFE_NEUTRAL_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mP8////fwYGBgYABf4C/9y8l/8AAAAASUVORK5CYII=';

function hash2D(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x1, y0, seed);
  const n01 = hash2D(x0, y1, seed);
  const n11 = hash2D(x1, y1, seed);

  const nx0 = n00 * (1 - u) + n10 * u;
  const nx1 = n01 * (1 - u) + n11 * u;
  return nx0 * (1 - v) + nx1 * v;
}

export function tileableFbm(u, v, baseFreq, seed) {
  let sum = 0;
  let amp = 0.52;
  let freq = baseFreq;
  for (let oct = 0; oct < 4; oct++) {
    sum += amp * valueNoise(u * freq, v * freq, freq, seed + oct * 31);
    freq *= 2;
    amp *= 0.5;
  }
  return Math.max(0, Math.min(1, sum));
}

function getBiomePalette(target, preserveTint) {
  if (preserveTint) {
    // High-value subtle detail modulation so existing material tint stays intact
    return {
      dark: [188, 192, 198],
      mid: [224, 228, 234],
      accent: [250, 244, 232],
      roughMin: 118,
      roughMax: 205,
      metalMin: 24,
      metalMax: 168,
      defaultRoughness: 0.58,
      defaultMetalness: target === 'world:shape' ? 0.06 : 0.22,
    };
  }
  if (target === 'world:shape') {
    return {
      dark: [52, 54, 48],
      mid: [82, 86, 74],
      accent: [108, 114, 88],
      roughMin: 178,
      roughMax: 238,
      metalMin: 8,
      metalMax: 64,
      defaultRoughness: 0.86,
      defaultMetalness: 0.06,
    };
  }
  if (bossForTarget(target)) {
    return {
      dark: [34, 26, 36],
      mid: [72, 46, 56],
      accent: [186, 146, 76],
      roughMin: 86,
      roughMax: 185,
      metalMin: 50,
      metalMax: 226,
      defaultRoughness: 0.48,
      defaultMetalness: 0.42,
    };
  }
  if (target === 'enemy:cultist' || target === 'enemy:elder') {
    return {
      dark: [46, 32, 34],
      mid: [96, 56, 52],
      accent: [176, 152, 126],
      roughMin: 138,
      roughMax: 222,
      metalMin: 16,
      metalMax: 148,
      defaultRoughness: 0.72,
      defaultMetalness: 0.14,
    };
  }
  // 'player' (Winged Husar dark-steel & crimson-gold plate)
  return {
    dark: [44, 48, 58],
    mid: [92, 98, 112],
    accent: [188, 152, 92],
    roughMin: 82,
    roughMax: 176,
    metalMin: 58,
    metalMax: 234,
    defaultRoughness: 0.46,
    defaultMetalness: 0.45,
  };
}

function buildProceduralTextureSet(target, preserveTint, seedBase = 17) {
  const size = 256;
  const palette = getBiomePalette(target, preserveTint);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d');
  const albedoImg = albedoCtx.createImageData(size, size);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const normalCtx = normalCanvas.getContext('2d');
  const normalImg = normalCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d');
  const roughImg = roughCtx.createImageData(size, size);

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = size;
  metalCanvas.height = size;
  const metalCtx = metalCanvas.getContext('2d');
  const metalImg = metalCtx.createImageData(size, size);

  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const n = tileableFbm(u, v, 6, seedBase);
      const micro = tileableFbm(u, v, 16, seedBase + 101);

      // Subtle armor plate / fabric weave / stone strata lines
      const pattern =
        target === 'world:shape'
          ? Math.sin(u * Math.PI * 10 + n * 3.0) * 0.08
          : 0.5 * Math.sin(u * Math.PI * 24) * Math.cos(v * Math.PI * 24) * 0.09 +
            (Math.abs(((v * 4) % 1) - 0.5) > 0.46 ? -0.14 : 0.0);

      const h = Math.max(0, Math.min(1, n * 0.72 + micro * 0.28 + pattern));
      heights[idx] = h;

      // Albedo blend dark -> mid -> accent
      let r;
      let g;
      let b;
      if (h < 0.58) {
        const t = h / 0.58;
        r = palette.dark[0] * (1 - t) + palette.mid[0] * t;
        g = palette.dark[1] * (1 - t) + palette.mid[1] * t;
        b = palette.dark[2] * (1 - t) + palette.mid[2] * t;
      } else {
        const t = (h - 0.58) / 0.42;
        r = palette.mid[0] * (1 - t) + palette.accent[0] * t;
        g = palette.mid[1] * (1 - t) + palette.accent[1] * t;
        b = palette.mid[2] * (1 - t) + palette.accent[2] * t;
      }

      const p4 = idx * 4;
      albedoImg.data[p4] = Math.round(r);
      albedoImg.data[p4 + 1] = Math.round(g);
      albedoImg.data[p4 + 2] = Math.round(b);
      albedoImg.data[p4 + 3] = 255;

      const roughByte = Math.round(palette.roughMin + (1 - h) * (palette.roughMax - palette.roughMin));
      roughImg.data[p4] = roughByte;
      roughImg.data[p4 + 1] = roughByte;
      roughImg.data[p4 + 2] = roughByte;
      roughImg.data[p4 + 3] = 255;

      const metalFactor = Math.max(0, Math.min(1, Math.pow(h, 1.15) * 0.85 + micro * 0.25));
      const metalByte = Math.round(
        palette.metalMin + metalFactor * (palette.metalMax - palette.metalMin)
      );
      metalImg.data[p4] = metalByte;
      metalImg.data[p4 + 1] = metalByte;
      metalImg.data[p4 + 2] = metalByte;
      metalImg.data[p4 + 3] = 255;
    }
  }

  // Derive tangent-space normal map from heightfield
  const strength = target === 'world:shape' ? 3.2 : 2.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const p4 = (y * size + x) * 4;
      normalImg.data[p4] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  metalCtx.putImageData(metalImg, 0, 0);

  const configureTex = (canvas, isSrgb, channel) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(target === 'world:shape' ? 6 : 2, target === 'world:shape' ? 6 : 2);
    tex.userData = {
      isProceduralGenerated: true,
      proceduralChannel: channel,
    };
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configureTex(albedoCanvas, true, 'color'),
    normalMap: configureTex(normalCanvas, false, 'normal'),
    roughnessMap: configureTex(roughCanvas, false, 'roughness'),
    metalnessMap: configureTex(metalCanvas, false, 'metalness'),
    defaultRoughness: palette.defaultRoughness,
    defaultMetalness: palette.defaultMetalness,
  };
}

/**
 * Audits a BufferGeometry's UV channel for missing, mismatched, non-finite, or collapsed coordinates.
 */
export function inspectMeshUVs(geometry) {
  const pos = geometry?.attributes?.position;
  if (!pos || pos.count === 0) {
    return { valid: false, reason: 'no-geometry', count: 0 };
  }
  const uv = geometry.attributes.uv;
  if (!uv) {
    return { valid: false, reason: 'missing', count: 0 };
  }
  if (uv.count !== pos.count) {
    return { valid: false, reason: 'count-mismatch', count: uv.count };
  }

  let nonFinite = 0;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  const sampleStep = Math.max(1, Math.floor(uv.count / 2048));
  for (let i = 0; i < uv.count; i += sampleStep) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (!Number.isFinite(u) || !Number.isFinite(v)) {
      nonFinite += 1;
    } else {
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }

  if (nonFinite > 0) {
    return { valid: false, reason: 'non-finite', count: uv.count };
  }
  const spanU = maxU - minU;
  const spanV = maxV - minV;
  if (uv.count >= 3 && spanU < 1e-4 && spanV < 1e-4) {
    return { valid: false, reason: 'collapsed', count: uv.count };
  }

  return { valid: true, reason: 'ok', count: uv.count, spanU, spanV };
}

function writeTriplanarVertexUVs(geometry) {
  const pos = geometry.attributes.position;
  if (!geometry.attributes.normal || geometry.attributes.normal.count !== pos.count) {
    geometry.computeVertexNormals();
  }
  const norm = geometry.attributes.normal;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const size = bb ? bb.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
  const min = bb ? bb.min : new THREE.Vector3(0, 0, 0);
  const maxSpan = Math.max(0.001, size.x, size.y, size.z);

  const uvArray = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - min.x) / maxSpan;
    const y = (pos.getY(i) - min.y) / maxSpan;
    const z = (pos.getZ(i) - min.z) / maxSpan;

    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 0;
    const nz = norm ? Math.abs(norm.getZ(i)) : 1;

    if (ny >= nx && ny >= nz) {
      uvArray[i * 2] = x;
      uvArray[i * 2 + 1] = z;
    } else if (nx >= nz) {
      uvArray[i * 2] = z;
      uvArray[i * 2 + 1] = y;
    } else {
      uvArray[i * 2] = x;
      uvArray[i * 2 + 1] = y;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
  geometry.attributes.uv.needsUpdate = true;
}

/**
 * Performs Smart 6-Face Box-Atlas UV unwrapping on a Three.js Mesh (or BufferGeometry).
 * Converts indexed geometry to seam-free non-indexed triangles when safe so adjacent
 * orthogonal faces never stretch across UV chart seams.
 */
export function autoUnwrapMeshUVs(meshOrGeometry, { force = false, padding = 0.03 } = {}) {
  const isMesh = Boolean(meshOrGeometry?.isMesh);
  let geo = isMesh ? meshOrGeometry.geometry : meshOrGeometry;
  if (!geo?.attributes?.position || geo.attributes.position.count === 0) {
    return { unwrapped: false, reason: 'no-geometry', expandedFromIndexed: false };
  }

  const audit = inspectMeshUVs(geo);
  if (!force && audit.valid) {
    return { unwrapped: false, reason: 'already-valid', expandedFromIndexed: false };
  }

  let expandedFromIndexed = false;
  const hasMorphs = Boolean(geo.morphAttributes && Object.keys(geo.morphAttributes).length > 0);
  const indexedVerts = geo.index ? geo.index.count : geo.attributes.position.count;

  if (isMesh && geo.index && !hasMorphs && indexedVerts <= 150000) {
    geo = geo.toNonIndexed();
    meshOrGeometry.geometry = geo;
    expandedFromIndexed = true;
  }

  const pos = geo.attributes.position;
  if (!geo.attributes.normal || geo.attributes.normal.count !== pos.count) {
    geo.computeVertexNormals();
  }

  if (geo.index || pos.count % 3 !== 0) {
    writeTriplanarVertexUVs(geo);
    return {
      unwrapped: true,
      reason: audit.valid ? 're-unwrapped' : audit.reason,
      expandedFromIndexed,
    };
  }

  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const size = bb ? bb.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
  const min = bb ? bb.min : new THREE.Vector3(0, 0, 0);
  const maxSpan = Math.max(0.001, size.x, size.y, size.z);
  const pad = Math.max(0.01, Math.min(0.12, padding));
  const innerSpan = 1 - 2 * pad;

  const uvArray = new Float32Array(pos.count * 2);
  const norm = geo.attributes.normal;

  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i);
    const ay = pos.getY(i);
    const az = pos.getZ(i);
    const bx = pos.getX(i + 1);
    const by = pos.getY(i + 1);
    const bz = pos.getZ(i + 1);
    const cx = pos.getX(i + 2);
    const cy = pos.getY(i + 2);
    const cz = pos.getZ(i + 2);

    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;

    let fnx = e1y * e2z - e1z * e2y;
    let fny = e1z * e2x - e1x * e2z;
    let fnz = e1x * e2y - e1y * e2x;

    if (Math.hypot(fnx, fny, fnz) < 1e-8 && norm) {
      fnx = norm.getX(i) + norm.getX(i + 1) + norm.getX(i + 2);
      fny = norm.getY(i) + norm.getY(i + 1) + norm.getY(i + 2);
      fnz = norm.getZ(i) + norm.getZ(i + 1) + norm.getZ(i + 2);
    }

    const absX = Math.abs(fnx);
    const absY = Math.abs(fny);
    const absZ = Math.abs(fnz);

    let col = 2;
    let row = 0;
    let axis = 'z';
    let flipU = false;
    let flipV = false;

    if (absY >= absX && absY >= absZ) {
      axis = 'y';
      col = 1;
      row = fny >= 0 ? 0 : 1;
      flipV = fny < 0;
    } else if (absX >= absZ) {
      axis = 'x';
      col = 0;
      row = fnx >= 0 ? 0 : 1;
      flipU = fnx < 0;
    } else {
      axis = 'z';
      col = 2;
      row = fnz >= 0 ? 0 : 1;
      flipU = fnz < 0;
    }

    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      const nx = (pos.getX(vi) - min.x) / maxSpan;
      const ny = (pos.getY(vi) - min.y) / maxSpan;
      const nz = (pos.getZ(vi) - min.z) / maxSpan;

      let lu;
      let lv;
      if (axis === 'y') {
        lu = nx;
        lv = nz;
      } else if (axis === 'x') {
        lu = nz;
        lv = ny;
      } else {
        lu = nx;
        lv = ny;
      }
      if (flipU) lu = 1 - lu;
      if (flipV) lv = 1 - lv;

      lu = Math.max(0, Math.min(1, lu));
      lv = Math.max(0, Math.min(1, lv));

      uvArray[vi * 2] = (col + pad + lu * innerSpan) / 3;
      uvArray[vi * 2 + 1] = (row + pad + lv * innerSpan) / 2;
    }
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
  geo.attributes.uv.needsUpdate = true;

  return {
    unwrapped: true,
    reason: audit.valid ? 're-unwrapped' : audit.reason,
    expandedFromIndexed,
  };
}

/**
 * Runs Auto-UV Unwrap across a single scoped mesh or every mesh in a model root.
 */
export function autoUnwrapModelUVs(root, { scopeMesh = null, force = true } = {}) {
  const result = {
    totalMeshes: 0,
    unwrappedCount: 0,
    repairedCount: 0,
    expandedIndexedCount: 0,
  };
  if (!root && !scopeMesh) return result;

  const processMesh = (obj) => {
    if (!obj?.isMesh) return;
    result.totalMeshes += 1;
    const before = inspectMeshUVs(obj.geometry);
    const res = autoUnwrapMeshUVs(obj, { force });
    if (res.unwrapped) {
      result.unwrappedCount += 1;
      if (!before.valid) result.repairedCount += 1;
      if (res.expandedFromIndexed) result.expandedIndexedCount += 1;
    }
  };

  if (scopeMesh?.isMesh) {
    processMesh(scopeMesh);
  } else if (root) {
    root.traverse(processMesh);
  }

  return result;
}

export function ensureMeshHasUVs(geometry) {
  if (!geometry?.attributes?.position) return false;
  if (inspectMeshUVs(geometry).valid) {
    return false;
  }
  const res = autoUnwrapMeshUVs(geometry, { force: true });
  return Boolean(res.unwrapped);
}

function isBlankFallbackTexture(tex) {
  if (!tex) return false;
  const img = tex.image;
  if (!img) return false;
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  return w > 0 && w <= 2 && h > 0 && h <= 2;
}

function getTextureSizeLabel(tex) {
  const img = tex?.image;
  if (!img) return '';
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  return w > 0 && h > 0 ? `${w}×${h}` : '';
}

const PBR_CHANNEL_DEFS = [
  { key: 'color', prop: 'map', label: 'Color', shortLabel: 'COLOR' },
  { key: 'normal', prop: 'normalMap', label: 'Normal', shortLabel: 'NORMAL' },
  { key: 'roughness', prop: 'roughnessMap', label: 'Roughness', shortLabel: 'ROUGH' },
  { key: 'metalness', prop: 'metalnessMap', label: 'Metalness', shortLabel: 'METAL' },
];

/**
 * Scans a 3D model hierarchy (or single mesh) and audits all 4 core PBR texture channels
 * (color, normal, roughness, metalness) plus UV readiness.
 */
export function inspectModelTextureMaps(root, { scopeMesh = null, glbAuditRoot = null } = {}) {
  const channelStats = {};
  for (const def of PBR_CHANNEL_DEFS) {
    channelStats[def.key] = {
      key: def.key,
      prop: def.prop,
      label: def.label,
      shortLabel: def.shortLabel,
      totalMaterials: 0,
      presentCount: 0,
      nativeCount: 0,
      proceduralCount: 0,
      missingCount: 0,
      status: 'missing',
      glbMissingOnUpload: false,
      sampleRes: '',
    };
  }

  if (!root && !scopeMesh) {
    return {
      meshCount: 0,
      materialCount: 0,
      missingUvCount: 0,
      missingChannelCount: 4,
      warningCount: 4,
      channels: channelStats,
      uploadAudit: null,
    };
  }

  const uploadAudit = (glbAuditRoot || root)?.userData?.glbUploadAudit || null;
  const seenMats = new Set();
  let meshCount = 0;
  let missingUvCount = 0;

  const inspectMesh = (obj) => {
    if (!obj?.isMesh) return;
    meshCount += 1;
    const pos = obj.geometry?.attributes?.position;
    if (pos && !inspectMeshUVs(obj.geometry).valid) {
      missingUvCount += 1;
    }
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (
        !mat ||
        seenMats.has(mat) ||
        mat.isShaderMaterial ||
        mat.isPointsMaterial ||
        mat.isLineBasicMaterial
      ) {
        continue;
      }
      seenMats.add(mat);
      for (const def of PBR_CHANNEL_DEFS) {
        const entry = channelStats[def.key];
        entry.totalMaterials += 1;
        const tex = mat[def.prop];
        const valid = Boolean(tex) && !isBlankFallbackTexture(tex);
        if (valid) {
          entry.presentCount += 1;
          if (tex.userData?.isProceduralGenerated) {
            entry.proceduralCount += 1;
          } else {
            entry.nativeCount += 1;
          }
          if (!entry.sampleRes) {
            entry.sampleRes = getTextureSizeLabel(tex);
          }
        } else {
          entry.missingCount += 1;
        }
      }
    }
  };

  if (scopeMesh?.isMesh) {
    inspectMesh(scopeMesh);
  } else if (root) {
    root.traverse(inspectMesh);
  }

  let missingChannelCount = 0;
  let warningCount = 0;
  for (const def of PBR_CHANNEL_DEFS) {
    const entry = channelStats[def.key];
    const glbMissing = Boolean(uploadAudit?.missingChannels?.includes(def.key));
    entry.glbMissingOnUpload = glbMissing;
    if (entry.totalMaterials === 0 || entry.presentCount === 0) {
      entry.status = 'missing';
      missingChannelCount += 1;
      warningCount += 1;
    } else if (entry.missingCount > 0) {
      entry.status = 'partial';
      missingChannelCount += 1;
      warningCount += 1;
    } else if (entry.proceduralCount === entry.totalMaterials) {
      entry.status = 'procedural';
      if (glbMissing) warningCount += 1;
    } else {
      entry.status = 'native';
    }
  }
  if (missingUvCount > 0) {
    warningCount += 1;
  }

  return {
    meshCount,
    materialCount: seenMats.size,
    missingUvCount,
    missingChannelCount,
    warningCount,
    channels: channelStats,
    uploadAudit,
  };
}

/**
 * Automatically generates procedural PBR textures (Albedo, Normal, Roughness, Metalness)
 * and missing UVs for any imported 3D model that lacks companion texture maps, or for
 * specific requested channels.
 */
export function autoGenerateModelTextures(
  root,
  { target = 'player', sourceName = 'model', overwriteExisting = false, channels = null } = {}
) {
  if (!root) {
    return { updatedMaterials: 0, generatedMaps: 0, generatedUVs: 0 };
  }

  const activeChannels = new Set(
    Array.isArray(channels) && channels.length > 0
      ? channels
      : overwriteExisting
        ? ['color', 'normal', 'roughness', 'metalness']
        : ['color', 'normal', 'roughness']
  );

  let seedBase = 19;
  for (let i = 0; i < sourceName.length; i++) {
    seedBase = (seedBase * 31 + sourceName.charCodeAt(i)) % 9973;
  }

  const cachedSets = new Map();
  const getSet = (preserveTint) => {
    const key = `${target}:${preserveTint ? 'tint' : 'full'}`;
    if (!cachedSets.has(key)) {
      cachedSets.set(key, buildProceduralTextureSet(target, preserveTint, seedBase));
    }
    return cachedSets.get(key);
  };

  let updatedMaterials = 0;
  let generatedMaps = 0;
  let generatedUVs = 0;
  const processedMats = new Set();

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.geometry && ensureMeshHasUVs(obj.geometry)) {
      generatedUVs += 1;
    }
    if (!obj.material) {
      obj.material = new THREE.MeshStandardMaterial({ color: 0xffffff });
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (
        !mat ||
        processedMats.has(mat) ||
        mat.isShaderMaterial ||
        mat.isPointsMaterial ||
        mat.isLineBasicMaterial
      ) {
        continue;
      }
      processedMats.add(mat);

      const hasValidColorMap = Boolean(mat.map) && !isBlankFallbackTexture(mat.map);
      const hasValidNormalMap = Boolean(mat.normalMap) && !isBlankFallbackTexture(mat.normalMap);
      const hasValidRoughnessMap =
        Boolean(mat.roughnessMap) && !isBlankFallbackTexture(mat.roughnessMap);
      const hasValidMetalnessMap =
        Boolean(mat.metalnessMap) && !isBlankFallbackTexture(mat.metalnessMap);

      const needsColor = activeChannels.has('color') && (overwriteExisting || !hasValidColorMap);
      const needsNormal = activeChannels.has('normal') && (overwriteExisting || !hasValidNormalMap);
      const needsRough =
        activeChannels.has('roughness') && (overwriteExisting || !hasValidRoughnessMap);
      const needsMetal =
        activeChannels.has('metalness') && (overwriteExisting || !hasValidMetalnessMap);
      if (!needsColor && !needsNormal && !needsRough && !needsMetal) continue;

      const c = mat.color;
      const hasDistinctTint =
        Boolean(mat.vertexColors) || (Boolean(c) && !(c.r > 0.94 && c.g > 0.94 && c.b > 0.94));
      const texSet = getSet(hasDistinctTint);

      if (needsColor) {
        mat.map = texSet.map;
        generatedMaps += 1;
      }
      if (needsNormal && 'normalMap' in mat) {
        mat.normalMap = texSet.normalMap;
        generatedMaps += 1;
      }
      if (needsRough && 'roughnessMap' in mat) {
        mat.roughnessMap = texSet.roughnessMap;
        if (typeof mat.roughness === 'number' && mat.roughness >= 0.95) {
          mat.roughness = texSet.defaultRoughness;
        }
        generatedMaps += 1;
      }
      if (needsMetal && 'metalnessMap' in mat) {
        mat.metalnessMap = texSet.metalnessMap;
        if (typeof mat.metalness === 'number' && mat.metalness < 0.55) {
          mat.metalness = Math.max(0.75, texSet.defaultMetalness);
        }
        generatedMaps += 1;
      } else if ('metalness' in mat && typeof mat.metalness === 'number' && mat.metalness === 0) {
        mat.metalness = texSet.defaultMetalness;
      }

      mat.needsUpdate = true;
      updatedMaterials += 1;
    }
  });

  return { updatedMaterials, generatedMaps, generatedUVs };
}

export function getSafeBlankTextureDataUrl() {
  return SAFE_NEUTRAL_PNG_DATA_URL;
}

function readTextureToCanvas(tex, maxDim = 512) {
  const img = tex?.image;
  if (!img) return null;
  const rawW = img.naturalWidth || img.width || 0;
  const rawH = img.naturalHeight || img.height || 0;
  if (rawW <= 2 || rawH <= 2) return null;

  const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
  const w = Math.max(4, Math.round(rawW * scale));
  const h = Math.max(4, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (tex.isDataTexture && img.data) {
    const tmp = document.createElement('canvas');
    tmp.width = rawW;
    tmp.height = rawH;
    const tctx = tmp.getContext('2d');
    if (!tctx) return null;
    const clamped = new Uint8ClampedArray(rawW * rawH * 4);
    if (img.data.length === clamped.length) {
      clamped.set(img.data);
    } else {
      for (let i = 0, j = 0; i < rawW * rawH && j < img.data.length; i++) {
        clamped[i * 4] = img.data[j++] || 0;
        clamped[i * 4 + 1] = img.data[j++] ?? clamped[i * 4];
        clamped[i * 4 + 2] = img.data[j++] ?? clamped[i * 4];
        clamped[i * 4 + 3] = 255;
      }
    }
    tctx.putImageData(new ImageData(clamped, rawW, rawH), 0, 0);
    ctx.drawImage(tmp, 0, 0, w, h);
  } else {
    try {
      ctx.drawImage(img, 0, 0, w, h);
    } catch {
      return null;
    }
  }

  return { canvas, ctx, w, h };
}

/**
 * Applies an edge-preserving, tileable 5x5 bilateral spatial filter to a PBR texture
 * (vector renormalization for tangent-space normals, scalar range filtering for roughness).
 */
export function denoisePbrTexture(tex, channel = 'roughness') {
  const surface = readTextureToCanvas(tex, 512);
  if (!surface) return null;
  const { canvas, ctx, w, h } = surface;

  let imgData;
  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch {
    return null;
  }

  const src = imgData.data;
  const dst = new Uint8ClampedArray(src.length);
  const radius = Math.max(w, h) > 384 ? 1 : 2;
  const sigmaSpatial = radius === 2 ? 1.65 : 1.15;
  const twoSigmaS2 = 2 * sigmaSpatial * sigmaSpatial;

  const kernelSize = radius * 2 + 1;
  const spatialWeights = new Float32Array(kernelSize * kernelSize);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      spatialWeights[(dy + radius) * kernelSize + (dx + radius)] = Math.exp(
        -(dx * dx + dy * dy) / twoSigmaS2
      );
    }
  }

  const tileWrap = tex.wrapS === THREE.RepeatWrapping;

  if (channel === 'normal') {
    const count = w * h;
    const nxBuf = new Float32Array(count);
    const nyBuf = new Float32Array(count);
    const nzBuf = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const p4 = i * 4;
      const vx = (src[p4] / 255) * 2 - 1;
      const vy = (src[p4 + 1] / 255) * 2 - 1;
      const vz = Math.max(0.05, (src[p4 + 2] / 255) * 2 - 1);
      const inv = 1 / Math.hypot(vx, vy, vz);
      nxBuf[i] = vx * inv;
      nyBuf[i] = vy * inv;
      nzBuf[i] = vz * inv;
    }

    const twoSigmaVec2 = 2 * 0.38 * 0.38;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cIdx = y * w + x;
        const cx = nxBuf[cIdx];
        const cy = nyBuf[cIdx];
        const cz = nzBuf[cIdx];

        let ax = 0;
        let ay = 0;
        let az = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const sy = tileWrap ? (y + dy + h) % h : Math.max(0, Math.min(h - 1, y + dy));
          const rowOff = sy * w;
          const kRow = (dy + radius) * kernelSize;
          for (let dx = -radius; dx <= radius; dx++) {
            const sx = tileWrap ? (x + dx + w) % w : Math.max(0, Math.min(w - 1, x + dx));
            const sIdx = rowOff + sx;
            const nx = nxBuf[sIdx];
            const ny = nyBuf[sIdx];
            const nz = nzBuf[sIdx];
            const d2 = (nx - cx) * (nx - cx) + (ny - cy) * (ny - cy) + (nz - cz) * (nz - cz);
            const wt = spatialWeights[kRow + dx + radius] * Math.exp(-d2 / twoSigmaVec2);
            ax += nx * wt;
            ay += ny * wt;
            az += nz * wt;
          }
        }

        const safeZ = Math.max(0.05, az);
        const inv = 1 / Math.hypot(ax, ay, safeZ);
        const p4 = cIdx * 4;
        dst[p4] = Math.round((ax * inv * 0.5 + 0.5) * 255);
        dst[p4 + 1] = Math.round((ay * inv * 0.5 + 0.5) * 255);
        dst[p4 + 2] = Math.round((safeZ * inv * 0.5 + 0.5) * 255);
        dst[p4 + 3] = src[p4 + 3];
      }
    }
  } else {
    // Scalar bilateral spatial filter (roughness / grayscale PBR channel)
    const twoSigmaR2 = 2 * 34 * 34;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c4 = (y * w + x) * 4;
        const cr = src[c4];
        const cg = src[c4 + 1];
        const cb = src[c4 + 2];

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let wr = 0;
        let wg = 0;
        let wb = 0;

        for (let dy = -radius; dy <= radius; dy++) {
          const sy = tileWrap ? (y + dy + h) % h : Math.max(0, Math.min(h - 1, y + dy));
          const rowOff = sy * w;
          const kRow = (dy + radius) * kernelSize;
          for (let dx = -radius; dx <= radius; dx++) {
            const sx = tileWrap ? (x + dx + w) % w : Math.max(0, Math.min(w - 1, x + dx));
            const s4 = (rowOff + sx) * 4;
            const sw = spatialWeights[kRow + dx + radius];

            const rVal = src[s4];
            const gVal = src[s4 + 1];
            const bVal = src[s4 + 2];

            const wR = sw * Math.exp(-((rVal - cr) * (rVal - cr)) / twoSigmaR2);
            const wG = sw * Math.exp(-((gVal - cg) * (gVal - cg)) / twoSigmaR2);
            const wB = sw * Math.exp(-((bVal - cb) * (bVal - cb)) / twoSigmaR2);

            sr += rVal * wR;
            wr += wR;
            sg += gVal * wG;
            wg += wG;
            sb += bVal * wB;
            wb += wB;
          }
        }

        dst[c4] = Math.round(sr / Math.max(1e-6, wr));
        dst[c4 + 1] = Math.round(sg / Math.max(1e-6, wg));
        dst[c4 + 2] = Math.round(sb / Math.max(1e-6, wb));
        dst[c4 + 3] = src[c4 + 3];
      }
    }
  }

  ctx.putImageData(new ImageData(dst, w, h), 0, 0);

  const outTex = new THREE.CanvasTexture(canvas);
  outTex.colorSpace = THREE.NoColorSpace;
  outTex.wrapS = tex.wrapS;
  outTex.wrapT = tex.wrapT;
  outTex.repeat.copy(tex.repeat);
  outTex.offset.copy(tex.offset);
  outTex.center.copy(tex.center);
  outTex.rotation = tex.rotation;
  outTex.flipY = tex.flipY;
  outTex.userData = {
    ...(tex.userData || {}),
    proceduralChannel: tex.userData?.proceduralChannel || channel,
    denoised: true,
    denoisePasses: (tex.userData?.denoisePasses || 0) + 1,
  };
  outTex.needsUpdate = true;
  return outTex;
}

/**
 * Applies spatial denoising to generated PBR maps (normal & roughness by default) across a model.
 */
export function denoiseModelPbrTextures(
  root,
  { scopeMesh = null, channels = ['normal', 'roughness'], proceduralOnly = false } = {}
) {
  const result = {
    updatedMaterials: 0,
    denoisedMaps: 0,
    normalCount: 0,
    roughnessCount: 0,
    proceduralCount: 0,
  };
  if (!root && !scopeMesh) return result;

  const targetChannels = new Set(channels);
  const channelProps = {
    normal: 'normalMap',
    roughness: 'roughnessMap',
    metalness: 'metalnessMap',
  };

  const processedMats = new Set();
  const filteredTexCache = new Map();

  const processMesh = (obj) => {
    if (!obj?.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (
        !mat ||
        processedMats.has(mat) ||
        mat.isShaderMaterial ||
        mat.isPointsMaterial ||
        mat.isLineBasicMaterial
      ) {
        continue;
      }
      processedMats.add(mat);

      let matUpdated = false;
      for (const ch of targetChannels) {
        const prop = channelProps[ch];
        if (!prop || !(prop in mat)) continue;
        const tex = mat[prop];
        if (!tex || isBlankFallbackTexture(tex)) continue;
        if (proceduralOnly && !tex.userData?.isProceduralGenerated) continue;

        const cacheKey = `${ch}:${tex.uuid}`;
        let nextTex = filteredTexCache.get(cacheKey);
        if (nextTex === undefined) {
          nextTex = denoisePbrTexture(tex, ch);
          filteredTexCache.set(cacheKey, nextTex);
        }
        if (!nextTex) continue;

        mat[prop] = nextTex;
        matUpdated = true;
        result.denoisedMaps += 1;
        if (ch === 'normal') result.normalCount += 1;
        if (ch === 'roughness') result.roughnessCount += 1;
        if (nextTex.userData?.isProceduralGenerated) result.proceduralCount += 1;
      }

      if (matUpdated) {
        mat.needsUpdate = true;
        result.updatedMaterials += 1;
      }
    }
  };

  if (scopeMesh?.isMesh) {
    processMesh(scopeMesh);
  } else if (root) {
    root.traverse(processMesh);
  }

  return result;
}
