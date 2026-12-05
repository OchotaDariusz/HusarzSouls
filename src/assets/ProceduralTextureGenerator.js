import * as THREE from 'three';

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

function tileableFbm(u, v, baseFreq, seed) {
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
  if (target === 'enemy:boss') {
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
  if (target === 'enemy:cultist') {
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

export function ensureMeshHasUVs(geometry) {
  if (!geometry?.attributes?.position) return false;
  if (geometry.attributes.uv && geometry.attributes.uv.count === geometry.attributes.position.count) {
    return false;
  }

  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const size = bb ? bb.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
  const min = bb ? bb.min : new THREE.Vector3(0, 0, 0);
  const sx = Math.max(0.001, size.x);
  const sy = Math.max(0.001, size.y);
  const sz = Math.max(0.001, size.z);

  const uvArray = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - min.x) / sx;
    const y = (pos.getY(i) - min.y) / sy;
    const z = (pos.getZ(i) - min.z) / sz;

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
  return true;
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
    const uv = obj.geometry?.attributes?.uv;
    if (pos && (!uv || uv.count !== pos.count)) {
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
