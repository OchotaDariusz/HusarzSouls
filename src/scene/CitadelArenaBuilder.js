import * as THREE from '../engine/index.js';
import { buildTowerRoad, roadX, TOWER_Z } from './TowerRoad.js';
import { buildCalderaDepths } from './CalderaDepths.js';
import { worldMapId } from './WorldMaps.js';
import { syncVertexBlendShadersOnHierarchy } from '../assets/VertexPainterEngine.js';
export { WORLD_MAPS } from './WorldMaps.js';

function createCobblestoneTextures() {
  const size = 1024;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d');

  ctx.fillStyle = '#141318';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 8;
  const cellH = size / rows;
  const cellW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset + 3;
      const y = r * cellH + 3;
      const w = cellW - 6;
      const h = cellH - 6;

      const shade = 34 + ((r * 37 + c * 73) % 20);
      const warm = ((r * 13 + c * 29) % 7) - 3;
      ctx.fillStyle = `rgb(${shade + warm}, ${shade}, ${shade + 5})`;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = 'rgba(255, 240, 220, 0.06)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

      const bVal = 135 + ((r * 41 + c * 19) % 70);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fillRect(x, y, w, h);
    }
  }

  // Subtle moss & ash grime blotches
  for (let i = 0; i < 480; i++) {
    const gx = (i * 193) % size;
    const gy = (i * 317) % size;
    const rad = 6 + (i % 18);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(12, 16, 12, 0.16)' : 'rgba(8, 7, 10, 0.18)';
    ctx.beginPath();
    ctx.arc(gx, gy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(diff);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(10, 10);
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(10, 10);

  return { map, bumpMap };
}

function createStoneWallTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1b1a20';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const v = 42 + ((r * 23 + c * 47) % 18);
      ctx.fillStyle = `rgb(${v}, ${v - 1}, ${v + 4})`;
      ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createEmberBedTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const radGrad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size * 0.5);
  radGrad.addColorStop(0, '#ff681a');
  radGrad.addColorStop(0.45, '#9a2408');
  radGrad.addColorStop(0.8, '#26120c');
  radGrad.addColorStop(1, '#120d0c');
  ctx.fillStyle = radGrad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const dist = ((i * 37) % 100) * 0.0046 * size;
    const cx = size * 0.5 + Math.cos(angle) * dist;
    const cy = size * 0.5 + Math.sin(angle) * dist;
    const r = 10 + (i % 16);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(20, 14, 13, 0.86)' : 'rgba(34, 18, 14, 0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#ffae38';
  ctx.lineWidth = 2.6;
  for (let v = 0; v < 14; v++) {
    const a = (v / 14) * Math.PI * 2 + 0.15;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    const midR = size * 0.24;
    const endR = size * 0.44;
    ctx.quadraticCurveTo(
      size * 0.5 + Math.cos(a + 0.35) * midR,
      size * 0.5 + Math.sin(a + 0.35) * midR,
      size * 0.5 + Math.cos(a - 0.12) * endR,
      size * 0.5 + Math.sin(a - 0.12) * endR
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrassTextures() {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d');

  ctx.fillStyle = '#182418';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);

  // Mossy soil patches
  for (let i = 0; i < 240; i++) {
    const x = (i * 157) % size;
    const y = (i * 293) % size;
    const r = 10 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(32, 48, 26, 0.32)' : 'rgba(20, 26, 18, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized dark-fantasy ash-grass blades
  for (let i = 0; i < 1800; i++) {
    const x = (i * 73 + (i % 13) * 19) % size;
    const y = (i * 137 + (i % 7) * 23) % size;
    const h = 5 + (i % 9);
    const lean = ((i % 5) - 2) * 1.4;
    const g = 52 + (i % 34);
    ctx.strokeStyle = `rgb(${24 + (i % 14)}, ${g}, ${22 + (i % 12)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lean, y - h);
    ctx.stroke();

    const bv = 135 + (i % 75);
    bCtx.strokeStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + lean, y - h);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diff);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function createWoodTextures() {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d');

  ctx.fillStyle = '#3b281c';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  const planks = 6;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const x = p * pw;
    const base = 48 + (p * 11) % 18;
    ctx.fillStyle = `rgb(${base + 14}, ${base - 4}, ${base - 16})`;
    ctx.fillRect(x + 2, 0, pw - 4, size);

    // Grain streaks
    for (let g = 0; g < 26; g++) {
      const gx = x + 4 + ((g * 19 + p * 7) % (pw - 8));
      ctx.strokeStyle = g % 2 === 0 ? 'rgba(20, 11, 6, 0.28)' : 'rgba(110, 76, 48, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + 3, size * 0.33, gx - 3, size * 0.66, gx, size);
      ctx.stroke();

      bCtx.strokeStyle = 'rgba(195, 195, 195, 0.35)';
      bCtx.beginPath();
      bCtx.moveTo(gx, 0);
      bCtx.lineTo(gx, size);
      bCtx.stroke();
    }

    // Plank seam
    ctx.fillStyle = '#140c08';
    ctx.fillRect(x, 0, 3, size);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(x, 0, 3, size);
  }

  const map = new THREE.CanvasTexture(diff);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function createTreeFoliageTextures() {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d');

  ctx.fillStyle = '#15251a';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = (i * 89) % size;
    const y = (i * 149) % size;
    const len = 10 + (i % 14);
    const angle = ((i * 37) % 360) * (Math.PI / 180);
    const g = 42 + (i % 38);
    ctx.strokeStyle = `rgb(${18 + (i % 14)}, ${g}, ${24 + (i % 16)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(diff);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 8;
  return { map };
}

function createFullWorldSurfaceGeometry(maxRadius, radialRings = 28, angularSegs = 96) {
  const geo = new THREE.BufferGeometry();
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let rIdx = 0; rIdx <= radialRings; rIdx++) {
    const t = rIdx / radialRings;
    const r = t * maxRadius;
    for (let aIdx = 0; aIdx <= angularSegs; aIdx++) {
      const theta = (aIdx / angularSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      // Keep playable courtyard and routes level at y=0, with subtle ridge rise at extreme world rim
      const rimLift = r > maxRadius - 2.5 ? ((r - (maxRadius - 2.5)) / 2.5) * 0.45 : 0;
      positions.push(x, rimLift, z);
      normals.push(0, 1, 0);
      uvs.push(x * 0.14, z * 0.14);
    }
  }

  const stride = angularSegs + 1;
  for (let rIdx = 0; rIdx < radialRings; rIdx++) {
    for (let aIdx = 0; aIdx < angularSegs; aIdx++) {
      const a = rIdx * stride + aIdx;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildCitadelArena(scene) {
  const BASE_ARENA_RADIUS = 34.0;
  const RADIUS_STEP_PER_WAVE = 8.0;
  const FULL_MAP_RADIUS = 92.0;
  const LAST_TERRAIN_WAVE = 1 + Math.floor((FULL_MAP_RADIUS - BASE_ARENA_RADIUS) / RADIUS_STEP_PER_WAVE);
  const BASE_FOG_DENSITY_CITADEL = 0.0175;
  const BASE_FOG_DENSITY_HIGHLANDS = 0.0068;

  let activeWorldMap = 'citadel';
  let caldera = null;
  let road = null;
  const wallInset = 0.85;
  const mapScale = (mapId = activeWorldMap) => mapId === 'volcano' ? Math.sqrt(5) : 1;
  // Scale the playable disc, leaving the same clearance for characters at the wall.
  function waveRadius(wave, mapId) {
    const edge = Math.min(
      FULL_MAP_RADIUS - 0.8,
      BASE_ARENA_RADIUS + (Math.max(1, wave) - 1) * RADIUS_STEP_PER_WAVE
    );
    return (edge - wallInset) * mapScale(mapId);
  }
  let currentExpandedWave = 1;
  let currentVisualRadius = BASE_ARENA_RADIUS;
  let targetVisualRadius = BASE_ARENA_RADIUS;

  const root = new THREE.Group();
  root.name = 'CitadelArena';

  // Atmospheric Dark-Fantasy / Alpine Lighting (dynamically updated by setWorldMap)
  scene.background = new THREE.Color(0x0b0c14);
  scene.fog = new THREE.FogExp2(0x0b0c14, BASE_FOG_DENSITY_CITADEL);

  const hemiLight = new THREE.HemisphereLight(0x6b82b8, 0x1c1412, 0.65);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xa6c4ff, 1.55);
  moonLight.position.set(18, 28, -16);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 140;
  const baseShadowD = 36;
  moonLight.shadow.camera.left = -baseShadowD;
  moonLight.shadow.camera.right = baseShadowD;
  moonLight.shadow.camera.top = baseShadowD;
  moonLight.shadow.camera.bottom = -baseShadowD;
  moonLight.shadow.bias = -0.0005;
  scene.add(moonLight);

  // Subtle fill rim light from opposite angle
  const rimLight = new THREE.DirectionalLight(0xff9b54, 0.45);
  rimLight.position.set(-20, 12, 18);
  scene.add(rimLight);

  // Full Moon disc in night sky (Citadel)
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xdce8ff })
  );
  moonMesh.position.set(52, 62, -58);
  root.add(moonMesh);

  // Alpine Dusk Sun Glow Disc (Highlands)
  const sunDiscMesh = new THREE.Mesh(
    new THREE.SphereGeometry(5.8, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe4ad })
  );
  sunDiscMesh.position.set(78, 48, -124);
  sunDiscMesh.visible = false;
  root.add(sunDiscMesh);

  // Procedural Biome Textures (Rock, Grass, Wood, Tree) — overridable via External Asset Loader
  const { map: defaultRockMap, bumpMap: defaultRockBump } = createCobblestoneTextures();
  defaultRockMap.repeat.set(1, 1);
  defaultRockBump.repeat.set(1, 1);
  const { map: defaultGrassMap, bumpMap: defaultGrassBump } = createGrassTextures();
  const { map: defaultWoodMap, bumpMap: defaultWoodBump } = createWoodTextures();
  const { map: defaultTreeMap } = createTreeFoliageTextures();

  const revealUniforms = {
    uRevealRadius: { value: BASE_ARENA_RADIUS + 0.8 },
    uTime: { value: 0 },
    uGrassMap: { value: defaultGrassMap },
    uHighlandMode: { value: 0 },
    uTowerRoad: { value: 0 },
  };

  function injectWorldRevealShader(mat, blendBiomeGrass = false) {
    mat.pcShaderKey = () => (blendBiomeGrass ? 'pc-world-reveal-biome-v1' : 'pc-world-reveal-v1');
    mat.pcShaderHook = (pcMat, chunks) => {
      const grassMixBlock = blendBiomeGrass
        ? `
  float rDist = length(vPositionW.xz);
  float angleRad = atan(vPositionW.z, vPositionW.x);
  float routeTrack = pow(abs(cos(angleRad * 4.0)), 8.0);
  float citadelGrass = smoothstep(31.5, 37.5, rDist) * (1.0 - routeTrack * 0.78) * 0.86;
  float highlandClear = smoothstep(7.6, 10.6, rDist);
  float trailBlend = 1.0 - routeTrack * 0.42;
  float highlandGrass = highlandClear * trailBlend * 0.94;
  float grassMix = mix(citadelGrass, highlandGrass, uHighlandMode);
  vec2 grassUv = vPositionW.xz * 0.16;
  vec3 grassTex = texture2D(uGrassMap, grassUv).rgb;
  vec3 meadowBoost = mix(grassTex, grassTex * vec3(1.22, 1.48, 1.08) + vec3(0.02, 0.055, 0.015), uHighlandMode);
  if (uTowerRoad > 0.5) {
    // Match roadX in TowerRoad.js. Vary the verge with the grass texture.
    float z = vPositionW.z;
    float bend = 6.0 * sin(clamp(z - 10.0, 0.0, 52.0) * 0.12083049);
    float verge = abs(vPositionW.x - bend) + grassTex.g * 1.8;
    float track = (1.0 - smoothstep(2.3, 3.6, verge)) * smoothstep(6.0, 10.0, z);
    float court = 1.0 - smoothstep(10.0, 14.0, length(vPositionW.xz - vec2(0.0, 73.0)));
    grassMix = highlandClear * (1.0 - max(track, court));
    dAlbedo *= vec3(1.42, 1.17, 0.88);
    meadowBoost *= vec3(0.58, 0.67, 0.61);
  }
  dAlbedo = mix(dAlbedo, meadowBoost, grassMix);`
        : `
  float rDist = length(vPositionW.xz);`;

      chunks.set(
        'diffusePS',
        /* glsl */ `
uniform vec3 material_diffuse;
uniform float uRevealRadius;
uniform float uTime;
uniform sampler2D uGrassMap;
uniform float uHighlandMode;
uniform float uTowerRoad;
#ifdef STD_DIFFUSEDETAIL_TEXTURE
  #include "detailModesPS"
#endif
void getAlbedo() {
  dAlbedo = material_diffuse.rgb;
  #ifdef STD_DIFFUSE_TEXTURE
    vec3 albedoTexture = {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
    dAlbedo *= albedoTexture;
  #endif
  #ifdef STD_DIFFUSE_VERTEX
    dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
  #endif
${grassMixBlock}
  float shroudMask = smoothstep(uRevealRadius - 0.5, uRevealRadius + 2.6, rDist);
  float frontierRim = exp(-pow((rDist - uRevealRadius) * 0.95, 2.0)) * (0.25 + 0.1 * sin(uTime * 3.2));
  vec3 shroudColor = mix(vec3(0.035, 0.038, 0.062), vec3(0.11, 0.16, 0.13), uHighlandMode);
  vec3 rimColor = mix(vec3(0.92, 0.54, 0.22), vec3(0.45, 0.88, 0.58), uHighlandMode);
  dAlbedo = mix(dAlbedo, shroudColor, shroudMask * mix(0.93, 0.58, uHighlandMode));
  dAlbedo += rimColor * frontierRim * 0.45;
}`
      );
      void pcMat;
    };
    mat.pcShaderUpdate = (pcMat, device) => {
      pcMat.setParameter('uRevealRadius', revealUniforms.uRevealRadius.value);
      pcMat.setParameter('uTime', revealUniforms.uTime.value);
      pcMat.setParameter('uTowerRoad', revealUniforms.uTowerRoad.value);
      pcMat.setParameter('uHighlandMode', revealUniforms.uHighlandMode.value);
      const grassTex = revealUniforms.uGrassMap.value?.toPlayCanvasTexture?.(device);
      if (grassTex) pcMat.setParameter('uGrassMap', grassTex);
    };
  }

  // Full-size World Terrain Surface (built at full radius up front and progressively revealed wave-by-wave)
  const floorMat = new THREE.MeshStandardMaterial({
    map: defaultRockMap,
    bumpMap: defaultRockBump,
    bumpScale: 0.045,
    roughness: 0.86,
    metalness: 0.08,
  });
  injectWorldRevealShader(floorMat, true);

  const defaultFloorMesh = new THREE.Mesh(
    createFullWorldSurfaceGeometry(FULL_MAP_RADIUS, 34, 96),
    floorMat
  );
  defaultFloorMesh.receiveShadow = true;
  root.add(defaultFloorMesh);

  const worldSurfaceContainer = new THREE.Group();
  root.add(worldSurfaceContainer);
  let customWorldShapeGroup = null;

  // Outer mist abyss skirt beyond full world radius
  const outerAbyss = new THREE.Mesh(
    new THREE.RingGeometry(FULL_MAP_RADIUS - 0.5, 280, 64),
    new THREE.MeshBasicMaterial({ color: 0x07070c, side: THREE.DoubleSide })
  );
  outerAbyss.rotation.x = -Math.PI / 2;
  outerAbyss.position.y = -0.16;
  root.add(outerAbyss);

  // Shared Architectural & Biome Materials
  const stoneTex = createStoneWallTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.88,
    metalness: 0.1,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: defaultRockMap,
    bumpMap: defaultRockBump,
    bumpScale: 0.05,
    roughness: 0.9,
    metalness: 0.06,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: defaultGrassMap,
    bumpMap: defaultGrassBump,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.02,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: defaultWoodMap,
    bumpMap: defaultWoodBump,
    bumpScale: 0.035,
    roughness: 0.84,
    metalness: 0.04,
  });
  const treeFoliageMat = new THREE.MeshStandardMaterial({
    map: defaultTreeMap,
    roughness: 0.88,
    metalness: 0.02,
  });
  const routeSlateMat = new THREE.MeshStandardMaterial({
    color: 0x2a2933,
    roughness: 0.78,
    metalness: 0.14,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x26252b,
    roughness: 0.48,
    metalness: 0.82,
  });
  const runeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x4fb8d4,
    emissive: 0x2c8bb0,
    emissiveIntensity: 1.65,
    roughness: 0.35,
  });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffaa3b });

  // Hazard Zone Materials & Shared Geometries (Burning Embers & Iron Spike Traps)
  const emberBedTex = createEmberBedTexture();
  const emberBedMat = new THREE.MeshStandardMaterial({
    map: emberBedTex,
    emissiveMap: emberBedTex,
    emissive: 0xff5412,
    emissiveIntensity: 2.1,
    roughness: 0.88,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const charredRimMat = new THREE.MeshStandardMaterial({
    color: 0x1c1718,
    roughness: 0.94,
    metalness: 0.08,
  });
  const glowingCoalMat = new THREE.MeshStandardMaterial({
    color: 0x3b1810,
    emissive: 0xff4e12,
    emissiveIntensity: 2.4,
    roughness: 0.78,
  });
  const spikeSteelMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8d2,
    roughness: 0.24,
    metalness: 0.9,
  });
  const spikeWarnRingMat = new THREE.MeshStandardMaterial({
    color: 0x5c1a1c,
    emissive: 0x8f1f1f,
    emissiveIntensity: 0.85,
    roughness: 0.65,
    metalness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const emberRimGeo = new THREE.TorusGeometry(1.82, 0.14, 8, 28);
  const emberBedGeo = new THREE.CircleGeometry(1.78, 28);
  const emberCoalGeo = new THREE.DodecahedronGeometry(0.19, 0);
  const spikeBaseGeo = new THREE.CylinderGeometry(1.66, 1.78, 0.08, 12);
  const spikeWarnRingGeo = new THREE.RingGeometry(1.44, 1.66, 24);
  const spikeSocketGeo = new THREE.CylinderGeometry(0.15, 0.17, 0.05, 8);
  const spikeConeGeo = new THREE.ConeGeometry(0.115, 0.96, 5);

  // Central Ritual / Bonfire Altar Ring
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 0.16, 24), stoneMat);
  dais.position.set(0, 0.08, 0);
  dais.receiveShadow = true;
  root.add(dais);

  // Coiled Bonfire Sword in the center of the arena (0, 0, 0) on the stone dais
  const bonfirePos = new THREE.Vector3(0, 0, 0);
  const bonfireGroup = new THREE.Group();
  bonfireGroup.position.set(0, 0.16, 0);

  const ashMound = new THREE.Mesh(
    new THREE.ConeGeometry(0.58, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.95 })
  );
  ashMound.position.y = 0.11;
  bonfireGroup.add(ashMound);

  const emberCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshStandardMaterial({
      color: 0xff6a1a,
      emissive: 0xff5a12,
      emissiveIntensity: 3.4,
      roughness: 0.4,
    })
  );
  emberCore.position.y = 0.22;
  bonfireGroup.add(emberCore);

  const coiledBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.35, 0.12), darkIronMat);
  coiledBlade.position.y = 0.72;
  coiledBlade.rotation.z = 0.08;
  bonfireGroup.add(coiledBlade);

  const coiledGuard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.08), darkIronMat);
  coiledGuard.position.y = 1.15;
  coiledGuard.rotation.z = 0.08;
  bonfireGroup.add(coiledGuard);

  const bonfireLight = new THREE.PointLight(0xff7728, 5.2, 16, 1.5);
  bonfireLight.position.set(0, 0.95, 0);
  bonfireLight.castShadow = true;
  bonfireGroup.add(bonfireLight);

  // Subtle glowing 'Rest at Bonfire' Interaction Zone Ring around the center dais
  const restZoneMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const restZoneRing = new THREE.Mesh(new THREE.RingGeometry(2.45, 2.72, 48), restZoneMat);
  restZoneRing.rotation.x = -Math.PI / 2;
  restZoneRing.position.y = -0.088;
  bonfireGroup.add(restZoneRing);

  // Enlarged Bonfire Respawn Safe Area Sanctum Boundary (encompasses Bonfire + all 3 Sanctuary NPCs)
  const SAFE_AREA_RADIUS = 9.0;
  const safeAreaRingMat = new THREE.MeshBasicMaterial({
    color: 0x62f2b4,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const safeAreaRing = new THREE.Mesh(
    new THREE.RingGeometry(SAFE_AREA_RADIUS - 0.18, SAFE_AREA_RADIUS, 72),
    safeAreaRingMat
  );
  safeAreaRing.rotation.x = -Math.PI / 2;
  safeAreaRing.position.y = -0.086;
  bonfireGroup.add(safeAreaRing);

  const safeAreaFillMat = new THREE.MeshBasicMaterial({
    color: 0x45d89c,
    transparent: true,
    opacity: 0.045,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const safeAreaFill = new THREE.Mesh(
    new THREE.RingGeometry(2.74, SAFE_AREA_RADIUS - 0.18, 72),
    safeAreaFillMat
  );
  safeAreaFill.rotation.x = -Math.PI / 2;
  safeAreaFill.position.y = -0.092;
  bonfireGroup.add(safeAreaFill);

  root.add(bonfireGroup);

  // Obstacles & lights lists (mutated in-place so external references stay valid)
  const sharedBaseObstacles = [{ x: bonfirePos.x, z: bonfirePos.z, radius: 0.62, kind: 'bonfire' }];
  const citadelPillarObstacles = [];
  const highlandBaseObstacles = [];
  const baseTorchLights = [{ light: bonfireLight, baseIntensity: 5.2, phase: 0 }];

  // Ruined Gothic Pillars with Torch Braziers (Ash Citadel inner ring + expanded outer colonnade)
  const citadelPillarGroup = new THREE.Group();
  citadelPillarGroup.name = 'CitadelInnerPillars';
  root.add(citadelPillarGroup);

  const pillarCount = 8;
  const innerRingR = 15.5;
  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(angle) * innerRingR;
    const pz = Math.sin(angle) * innerRingR;

    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(px, 0, pz);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.5), stoneMat);
    plinth.position.y = 0.325;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    pillarGroup.add(plinth);

    const height = i % 2 === 0 ? 5.6 : 3.2;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, height, 10), stoneMat);
    shaft.position.y = 0.65 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pillarGroup.add(shaft);

    // Torch brazier mounted on every other pillar facing inward
    if (i % 2 === 0) {
      const dirIn = new THREE.Vector3(-px, 0, -pz).normalize();
      const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.12, 0.32, 8), darkIronMat);
      brazier.position.set(dirIn.x * 0.7, 2.55, dirIn.z * 0.7);
      pillarGroup.add(brazier);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 8), flameMat);
      flame.position.set(dirIn.x * 0.7, 2.86, dirIn.z * 0.7);
      pillarGroup.add(flame);

      const tLight = new THREE.PointLight(0xff8433, 3.6, 15, 1.6);
      tLight.position.set(dirIn.x * 0.85, 2.95, dirIn.z * 0.85);
      pillarGroup.add(tLight);
      baseTorchLights.push({ light: tLight, baseIntensity: 3.6, phase: i * 1.37 });
    }

    citadelPillarGroup.add(pillarGroup);
    citadelPillarObstacles.push({ x: px, z: pz, radius: 0.82, kind: 'pillar' });
  }

  // Expanded Wave-1 Outer Courtyard Ruined Colonade & Braziers (r = 25.5m)
  const outerRingR = 25.5;
  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(angle) * outerRingR;
    const pz = Math.sin(angle) * outerRingR;

    const outerGroup = new THREE.Group();
    outerGroup.position.set(px, 0, pz);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 1.7), stoneMat);
    plinth.position.y = 0.35;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    outerGroup.add(plinth);

    const height = i % 2 === 1 ? 5.2 : 2.6;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, height, 10), stoneMat);
    shaft.position.y = 0.7 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    outerGroup.add(shaft);

    if (i % 2 === 1) {
      const dirIn = new THREE.Vector3(-px, 0, -pz).normalize();
      const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.34, 8), darkIronMat);
      brazier.position.set(dirIn.x * 0.75, 2.55, dirIn.z * 0.75);
      outerGroup.add(brazier);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 8), flameMat);
      flame.position.set(dirIn.x * 0.75, 2.88, dirIn.z * 0.75);
      outerGroup.add(flame);

      const tLight = new THREE.PointLight(0xff8433, 3.8, 16, 1.6);
      tLight.position.set(dirIn.x * 0.9, 3.0, dirIn.z * 0.9);
      outerGroup.add(tLight);
      baseTorchLights.push({ light: tLight, baseIntensity: 3.8, phase: i * 1.9 + 2.4 });
    }

    citadelPillarGroup.add(outerGroup);
    citadelPillarObstacles.push({ x: px, z: pz, radius: 0.92, kind: 'pillar' });
  }

  // -------------------------------------------------------------------------
  // HIGHLAND WILDS OPEN BIOME (Mountains, Pine/Oak Forest & 3D Grass Tufts)
  // -------------------------------------------------------------------------
  const highlandsGroup = new THREE.Group();
  highlandsGroup.name = 'HighlandWildsBiome';
  highlandsGroup.visible = false;
  const alpineProps = new THREE.Group();
  highlandsGroup.add(alpineProps);
  root.add(highlandsGroup);

  const outerMeadowSkirt = new THREE.Mesh(
    new THREE.RingGeometry(FULL_MAP_RADIUS - 0.5, 280, 72),
    new THREE.MeshStandardMaterial({ color: 0x223820, roughness: 0.95, metalness: 0.02, side: THREE.DoubleSide })
  );
  outerMeadowSkirt.rotation.x = -Math.PI / 2;
  outerMeadowSkirt.position.y = -0.14;
  outerMeadowSkirt.receiveShadow = true;
  highlandsGroup.add(outerMeadowSkirt);

  // 1. Towering 3D Jagged Mountain Peaks & Alpine Ridges ringing the distant horizon
  const mountainRockMat = new THREE.MeshStandardMaterial({
    color: 0x3b444f,
    roughness: 0.94,
    metalness: 0.04,
    flatShading: true,
  });
  const mountainSnowMat = new THREE.MeshStandardMaterial({
    color: 0xdce7f2,
    roughness: 0.72,
    metalness: 0.05,
    flatShading: true,
  });
  const mountainFoothillMat = new THREE.MeshStandardMaterial({
    color: 0x273f28,
    roughness: 0.96,
    metalness: 0.02,
    flatShading: true,
  });

  const mountainCount = 36;
  for (let m = 0; m < mountainCount; m++) {
    const theta = (m / mountainCount) * Math.PI * 2 + (m % 2 === 0 ? 0.04 : -0.05);
    const ringLayer = m % 3;
    const dist = 104 + ringLayer * 26 + ((m * 17) % 14);
    const mx = Math.cos(theta) * dist;
    const mz = Math.sin(theta) * dist;
    const peakH = 26 + ringLayer * 12 + ((m * 29) % 16);
    const baseR = 18 + ringLayer * 5.5 + ((m * 13) % 7);

    const mGroup = new THREE.Group();
    mGroup.position.set(mx, -0.5, mz);
    mGroup.rotation.y = theta + m * 0.7;

    const peakMesh = new THREE.Mesh(
      new THREE.ConeGeometry(baseR, peakH, 6 + (m % 3)),
      mountainRockMat
    );
    peakMesh.position.y = peakH * 0.5;
    peakMesh.scale.set(1.15, 1.0, 0.85);
    mGroup.add(peakMesh);

    if (peakH > 26) {
      const capH = peakH * 0.34;
      const snowCap = new THREE.Mesh(
        new THREE.ConeGeometry(baseR * 0.355, capH, 6 + (m % 3)),
        mountainSnowMat
      );
      snowCap.position.y = peakH - capH * 0.5 + 0.15;
      snowCap.scale.set(1.15, 1.0, 0.85);
      mGroup.add(snowCap);
    }

    const shoulder = new THREE.Mesh(
      new THREE.ConeGeometry(baseR * 0.75, peakH * 0.52, 6),
      mountainFoothillMat
    );
    shoulder.position.set(baseR * 0.42, peakH * 0.24, baseR * 0.16);
    mGroup.add(shoulder);

    highlandsGroup.add(mGroup);
  }

  // 2. Dense Forest Clusters (InstancedMesh trunks + layered foliage tiers for zero frame stutter)
  const forestLocations = [];
  const forestRings = [
    { count: 18, rMin: 20.0, rMax: 31.5, isPlayable: true },
    { count: 32, rMin: 35.5, rMax: 54.0, isPlayable: true },
    { count: 48, rMin: 56.0, rMax: 88.0, isPlayable: true },
    { count: 58, rMin: 94.0, rMax: 142.0, isPlayable: false },
  ];
  let seedVal = 4219;
  const nextRand = () => {
    seedVal = (seedVal * 16807) % 2147483647;
    return (seedVal - 1) / 2147483646;
  };

  for (const ring of forestRings) {
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 + (nextRand() - 0.5) * 0.22;
      const dist = ring.rMin + nextRand() * (ring.rMax - ring.rMin);
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      // Keep central Bonfire Sanctuary clearing unobstructed
      if (Math.hypot(tx, tz) < 16.5) continue;
      // Keep the 8 main radial exploration trails unobstructed
      const sectorMod = Math.abs((((angle % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4)) - Math.PI / 8);
      if (ring.isPlayable && sectorMod > Math.PI / 8 - 0.12) continue;

      const scale = 0.85 + nextRand() * 0.72;
      forestLocations.push({ x: tx, z: tz, scale, yaw: nextRand() * Math.PI * 2, isPlayable: ring.isPlayable });
      if (ring.isPlayable && dist <= FULL_MAP_RADIUS - 4.0) {
        highlandBaseObstacles.push({ x: tx, z: tz, radius: 0.78 * scale, kind: 'tree' });
      }
    }
  }

  // Scattered scenic meadow boulders in expanded starting field
  for (let b = 0; b < 10; b++) {
    const ba = (b / 10) * Math.PI * 2 + 0.34;
    const br = 16.5 + (b % 3) * 4.4;
    const bx = Math.cos(ba) * br;
    const bz = Math.sin(ba) * br;
    if (Math.hypot(bx, bz) < 14.5) continue;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), rockMat);
    rock.position.set(bx, 0.48, bz);
    rock.scale.set(1.25, 0.85, 1.05);
    rock.rotation.set(0.2, ba, 0.1);
    rock.castShadow = true;
    rock.receiveShadow = true;
    alpineProps.add(rock);
    highlandBaseObstacles.push({ x: bx, z: bz, radius: 0.96, kind: 'rock' });
  }

  const totalTrees = forestLocations.length;
  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.34, 2.5, 7),
    woodMat,
    totalTrees
  );
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const lushPineMat = new THREE.MeshStandardMaterial({
    map: defaultTreeMap,
    color: 0x3b6e3c,
    roughness: 0.88,
    metalness: 0.02,
  });
  const canopyLowInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1.48, 2.35, 8), lushPineMat, totalTrees);
  const canopyMidInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1.12, 2.05, 8), lushPineMat, totalTrees);
  const canopyTopInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.72, 1.65, 8), lushPineMat, totalTrees);
  canopyLowInst.castShadow = true;
  canopyMidInst.castShadow = true;
  canopyTopInst.castShadow = true;
  canopyLowInst.receiveShadow = true;

  const dummyObj = new THREE.Object3D();
  forestLocations.forEach((t, idx) => {
    dummyObj.rotation.set(0, t.yaw, 0);
    dummyObj.scale.setScalar(t.scale);
    dummyObj.position.set(t.x, 1.22 * t.scale, t.z);
    dummyObj.updateMatrix();
    trunkInst.setMatrixAt(idx, dummyObj.matrix);

    dummyObj.position.set(t.x, 2.65 * t.scale, t.z);
    dummyObj.updateMatrix();
    canopyLowInst.setMatrixAt(idx, dummyObj.matrix);

    dummyObj.position.set(t.x, 3.85 * t.scale, t.z);
    dummyObj.rotation.y = t.yaw + 0.55;
    dummyObj.updateMatrix();
    canopyMidInst.setMatrixAt(idx, dummyObj.matrix);

    dummyObj.position.set(t.x, 4.95 * t.scale, t.z);
    dummyObj.rotation.y = t.yaw + 1.1;
    dummyObj.updateMatrix();
    canopyTopInst.setMatrixAt(idx, dummyObj.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyLowInst.instanceMatrix.needsUpdate = true;
  canopyMidInst.instanceMatrix.needsUpdate = true;
  canopyTopInst.instanceMatrix.needsUpdate = true;
  alpineProps.add(trunkInst, canopyLowInst, canopyMidInst, canopyTopInst);

  // 3. Instanced 3D Swaying Grass Meadow Tufts across open field
  const grassBladeGeo = new THREE.ConeGeometry(0.085, 0.62, 3);
  grassBladeGeo.translate(0, 0.31, 0);
  const grassBladeMat = new THREE.MeshStandardMaterial({
    color: 0x4b873b,
    roughness: 0.9,
    metalness: 0.02,
    flatShading: true,
  });
  const grassTuftCount = 1900;
  const grassInst = new THREE.InstancedMesh(grassBladeGeo, grassBladeMat, grassTuftCount);
  grassInst.receiveShadow = true;
  const vergeGrass = new THREE.InstancedMesh(grassBladeGeo, grassBladeMat, grassTuftCount);
  let vergeCount = 0;
  let grassPlaced = 0;
  for (let g = 0; g < grassTuftCount * 2 && grassPlaced < grassTuftCount; g++) {
    const ga = nextRand() * Math.PI * 2;
    const gr = 9.6 + Math.sqrt(nextRand()) * (FULL_MAP_RADIUS - 12.0);
    const gx = Math.cos(ga) * gr;
    const gz = Math.sin(ga) * gr;
    dummyObj.position.set(gx, 0, gz);
    dummyObj.rotation.set(
      (nextRand() - 0.5) * 0.28,
      nextRand() * Math.PI * 2,
      (nextRand() - 0.5) * 0.28
    );
    const gs = 0.72 + nextRand() * 0.88;
    dummyObj.scale.set(gs * 1.15, gs, gs * 1.15);
    dummyObj.updateMatrix();
    grassInst.setMatrixAt(grassPlaced, dummyObj.matrix);
    if ((gz < 0 || Math.abs(gx - roadX(gz)) > 3) && Math.hypot(gx, gz - TOWER_Z + 7) > 12) {
      vergeGrass.setMatrixAt(vergeCount++, dummyObj.matrix);
    }
    grassPlaced += 1;
  }
  grassInst.count = grassPlaced;
  grassInst.instanceMatrix.needsUpdate = true;
  alpineProps.add(grassInst);
  vergeGrass.count = vergeCount;
  vergeGrass.receiveShadow = true;

  // Open Frontier Trail Stone Cairns (mark playable boundary gently in Highland Wilds instead of tall walls)
  const highlandBoundaryGroup = new THREE.Group();
  highlandsGroup.add(highlandBoundaryGroup);
  const boundaryPostItems = [];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x564636, roughness: 0.88, metalness: 0.05 });
  const postCapMat = new THREE.MeshStandardMaterial({
    color: 0x62f2b4,
    emissive: 0x2ca87a,
    emissiveIntensity: 1.1,
    roughness: 0.4,
  });

  const boundaryCairnGeo = new THREE.CylinderGeometry(0.28, 0.44, 0.55, 6);
  const boundaryPostGeo = new THREE.CylinderGeometry(0.09, 0.12, 1.35, 6);
  const boundaryMarkerGeo = new THREE.OctahedronGeometry(0.11, 0);

  function rebuildHighlandBoundaryPosts(forRadius) {
    while (highlandBoundaryGroup.children.length > 0) {
      highlandBoundaryGroup.remove(highlandBoundaryGroup.children[0]);
    }
    boundaryPostItems.length = 0;
    const postCount = Math.max(18, Math.round((forRadius / BASE_ARENA_RADIUS) * 18));
    for (let i = 0; i < postCount; i++) {
      const a = (i / postCount) * Math.PI * 2;
      const g = new THREE.Group();
      const cairn = new THREE.Mesh(boundaryCairnGeo, rockMat);
      cairn.position.y = 0.275;
      cairn.castShadow = true;
      g.add(cairn);
      const post = new THREE.Mesh(boundaryPostGeo, postMat);
      post.position.y = 0.92;
      post.castShadow = true;
      g.add(post);
      if (i % 2 === 0) {
        const marker = new THREE.Mesh(boundaryMarkerGeo, postCapMat);
        marker.position.y = 1.65;
        g.add(marker);
      }
      highlandBoundaryGroup.add(g);
      boundaryPostItems.push({ angle: a, group: g });
    }
    syncHighlandBoundaryPositions(currentVisualRadius);
  }

  function syncHighlandBoundaryPositions(radius) {
    const r = radius + 0.5;
    for (const item of boundaryPostItems) {
      item.group.position.set(Math.cos(item.angle) * r, 0, Math.sin(item.angle) * r);
    }
  }
  rebuildHighlandBoundaryPosts(BASE_ARENA_RADIUS);

  function getActiveBaseObstacles() {
    if (activeWorldMap === 'tower') return [...sharedBaseObstacles, ...road.obstacles];
    if (activeWorldMap === 'volcano') {
      return [...sharedBaseObstacles, ...caldera.obstaclesBetween(0, waveRadius(1))];
    }
    return activeWorldMap === 'highlands'
      ? [...sharedBaseObstacles, ...highlandBaseObstacles]
      : [...sharedBaseObstacles, ...citadelPillarObstacles];
  }

  const obstacles = getActiveBaseObstacles().map((o) => ({ ...o }));
  const torchLights = [...baseTorchLights];

  // -------------------------------------------------------------------------
  // CITADEL SANCTUARY WARD (Centered around Bonfire inside Safe Area with 3 NPCs)
  // -------------------------------------------------------------------------
  const sanctuaryPos = new THREE.Vector3(0, 0, 0);
  const sanctuaryRadius = 8.65;
  const sanctuaryGroup = new THREE.Group();
  sanctuaryGroup.name = 'CitadelSanctuaryWard';
  sanctuaryGroup.position.copy(sanctuaryPos);
  root.add(sanctuaryGroup);

  const sanctuaryDais = new THREE.Mesh(
    new THREE.CylinderGeometry(8.85, 9.15, 0.06, 24),
    stoneMat
  );
  sanctuaryDais.position.y = 0.03;
  sanctuaryDais.receiveShadow = true;
  sanctuaryGroup.add(sanctuaryDais);

  const sanctuaryTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc99642,
    metalness: 0.78,
    roughness: 0.34,
  });
  const sanctuaryWardMat = new THREE.MeshBasicMaterial({
    color: 0xf4bd5c,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sanctuaryWardRing = new THREE.Mesh(
    new THREE.RingGeometry(sanctuaryRadius - 0.16, sanctuaryRadius + 0.04, 72),
    sanctuaryWardMat
  );
  sanctuaryWardRing.rotation.x = -Math.PI / 2;
  sanctuaryWardRing.position.y = 0.072;
  sanctuaryGroup.add(sanctuaryWardRing);

  // Twin lantern pillars framing the Sanctuary front threshold facing the battleground
  for (const side of [-1, 1]) {
    const gx = side * 4.6;
    const gz = 7.2;
    const gPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 0.85), stoneMat);
    gPlinth.position.set(gx, 0.225, gz);
    gPlinth.castShadow = true;
    gPlinth.receiveShadow = true;
    sanctuaryGroup.add(gPlinth);

    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.35, 8), woodMat);
    gPost.position.set(gx, 1.55, gz);
    gPost.castShadow = true;
    sanctuaryGroup.add(gPost);

    const lantern = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: 0xffc66e })
    );
    lantern.position.set(gx, 2.75, gz);
    sanctuaryGroup.add(lantern);

    const sLight = new THREE.PointLight(0xffae4a, 2.8, 12, 1.6);
    sLight.position.set(gx, 2.75, gz);
    sanctuaryGroup.add(sLight);
    baseTorchLights.push({ light: sLight, baseIntensity: 2.8, phase: side * 1.1 + 4.2 });
    sharedBaseObstacles.push({ x: sanctuaryPos.x + gx, z: sanctuaryPos.z + gz, radius: 0.56, kind: 'pillar' });
  }

  // Station 1 (West-South-West): Halvar's Armory Stall & Weapon Rack inside Safe Area
  const armoryStall = new THREE.Group();
  armoryStall.position.set(-7.15, 0.06, 1.45);
  armoryStall.rotation.y = 1.38;
  sanctuaryGroup.add(armoryStall);

  for (const px of [-0.95, 0.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.25, 0.16), woodMat);
    post.position.set(px, 1.12, -0.35);
    post.castShadow = true;
    armoryStall.add(post);
  }
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.12, 1.25), new THREE.MeshStandardMaterial({ color: 0x6b1b24, roughness: 0.85 }));
  awning.position.set(0, 2.24, 0);
  awning.rotation.x = 0.16;
  awning.castShadow = true;
  armoryStall.add(awning);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.82, 0.62), woodMat);
  counter.position.set(0, 0.41, 0.05);
  counter.castShadow = true;
  counter.receiveShadow = true;
  armoryStall.add(counter);

  const rackSword = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.92, 0.08), new THREE.MeshStandardMaterial({ color: 0xd9e4f2, metalness: 0.92, roughness: 0.18 }));
  rackSword.position.set(-0.48, 1.15, -0.1);
  rackSword.rotation.z = 0.14;
  armoryStall.add(rackSword);
  const rackShield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.07, 8), sanctuaryTrimMat);
  rackShield.rotation.x = Math.PI / 2;
  rackShield.position.set(0.45, 1.05, -0.05);
  armoryStall.add(rackShield);
  sharedBaseObstacles.push({ x: sanctuaryPos.x - 7.15, z: sanctuaryPos.z + 1.45, radius: 0.88, kind: 'barricade' });

  // Station 2 (North-West): Vespera's Arcane Enchanting Lectern & Soul Crystal inside Safe Area
  const lecternGroup = new THREE.Group();
  lecternGroup.position.set(-4.95, 0.06, -5.25);
  sanctuaryGroup.add(lecternGroup);

  const lecternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.66, 1.12, 8), stoneMat);
  lecternBase.position.y = 0.56;
  lecternBase.castShadow = true;
  lecternGroup.add(lecternBase);

  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x68eeff,
    emissive: 0x2ec8ff,
    emissiveIntensity: 2.2,
    roughness: 0.18,
    metalness: 0.35,
  });
  const arcaneCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), crystalMat);
  arcaneCrystal.position.y = 1.62;
  lecternGroup.add(arcaneCrystal);

  const crystalHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.03, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x8ef5ff })
  );
  crystalHalo.position.y = 1.62;
  lecternGroup.add(crystalHalo);

  const arcaneLight = new THREE.PointLight(0x52e0ff, 2.8, 10, 1.6);
  arcaneLight.position.set(0, 1.75, 0);
  lecternGroup.add(arcaneLight);
  baseTorchLights.push({ light: arcaneLight, baseIntensity: 2.8, phase: 7.4 });
  sharedBaseObstacles.push({ x: sanctuaryPos.x - 4.95, z: sanctuaryPos.z - 5.25, radius: 0.68, kind: 'monolith' });

  // Station 3 (East): Torin's Forge Hearth & Iron Anvil inside Safe Area
  const forgeGroup = new THREE.Group();
  forgeGroup.position.set(7.2, 0.06, 0.25);
  forgeGroup.rotation.y = -1.52;
  sanctuaryGroup.add(forgeGroup);

  const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 0.95), stoneMat);
  hearth.position.set(0.2, 0.525, -0.15);
  hearth.castShadow = true;
  hearth.receiveShadow = true;
  forgeGroup.add(hearth);

  const forgeCoals = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.14, 10), glowingCoalMat);
  forgeCoals.position.set(0.2, 1.08, -0.15);
  forgeGroup.add(forgeCoals);

  const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.56, 0.42), darkIronMat);
  anvilBase.position.set(-0.68, 0.28, 0.35);
  anvilBase.castShadow = true;
  forgeGroup.add(anvilBase);
  const anvilHorn = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.34), darkIronMat);
  anvilHorn.position.set(-0.68, 0.66, 0.35);
  anvilHorn.castShadow = true;
  forgeGroup.add(anvilHorn);

  const forgeLight = new THREE.PointLight(0xff6b24, 3.4, 11, 1.5);
  forgeLight.position.set(0.2, 1.45, -0.1);
  forgeGroup.add(forgeLight);
  baseTorchLights.push({ light: forgeLight, baseIntensity: 3.4, phase: 9.1 });
  sharedBaseObstacles.push({ x: sanctuaryPos.x + 7.2, z: sanctuaryPos.z + 0.25, radius: 0.88, kind: 'brazier' });

  // Composite 3D NPC Builder (7–10 distinct geometric parts per NPC + interactive ward ring)
  function createSanctuaryNpc({ id, name, title, role, defaultTab, localX, localZ, yaw, palette, propKind }) {
    const npcGroup = new THREE.Group();
    npcGroup.position.set(localX, 0.06, localZ);
    npcGroup.rotation.y = yaw;
    sanctuaryGroup.add(npcGroup);

    const robeMat = new THREE.MeshStandardMaterial({ color: palette.robe, roughness: 0.82, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: palette.trim, roughness: 0.32, metalness: 0.84 });
    const skinMat = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.68, metalness: 0.04 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d1c22, roughness: 0.62, metalness: 0.45 });

    // 1. Ground interactive indicator ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: palette.ring,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.04, 28), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.02;
    npcGroup.add(ringMesh);

    const body = new THREE.Group();
    npcGroup.add(body);

    // 2. Boots & Lower Robe/Skirt
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.82, 10), robeMat);
    skirt.position.y = 0.41;
    skirt.castShadow = true;
    body.add(skirt);

    // 3. Chest / Torso
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.23, 0.56, 10), robeMat);
    chest.position.y = 1.08;
    chest.scale.set(1.15, 1.0, 0.82);
    chest.castShadow = true;
    body.add(chest);

    // 4. Belt / Shoulder Mantle
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.16, 10), trimMat);
    mantle.position.y = 1.32;
    mantle.scale.set(1.15, 1.0, 0.88);
    body.add(mantle);

    // 5. Head & Hood/Helm
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), skinMat);
    head.position.y = 1.56;
    head.castShadow = true;
    body.add(head);

    const helmOrHood = new THREE.Mesh(
      propKind === 'staff'
        ? new THREE.ConeGeometry(0.22, 0.36, 9)
        : new THREE.SphereGeometry(0.175, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
      propKind === 'staff' ? robeMat : trimMat
    );
    helmOrHood.position.set(0, propKind === 'staff' ? 1.66 : 1.58, -0.02);
    body.add(helmOrHood);

    // 6-7. Left & Right Arms
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.46, 8), darkMat);
      arm.position.set(s * 0.31, 1.1, 0.06);
      arm.rotation.z = s * 0.18;
      arm.rotation.x = -0.35;
      arm.castShadow = true;
      body.add(arm);
    }

    // 8. Signature Prop (Hammer, Runestaff, or Forge Maul)
    const propGroup = new THREE.Group();
    propGroup.position.set(0.36, 0.96, 0.24);
    body.add(propGroup);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.028, propKind === 'staff' ? 1.65 : 0.95, 8),
      woodMat
    );
    shaft.position.y = propKind === 'staff' ? 0.15 : -0.05;
    propGroup.add(shaft);

    if (propKind === 'staff') {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: 0x72f0ff })
      );
      orb.position.y = 1.05;
      propGroup.add(orb);
    } else {
      const headSize = propKind === 'maul' ? [0.24, 0.16, 0.16] : [0.18, 0.12, 0.12];
      const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(...headSize), trimMat);
      hammerHead.position.y = 0.42;
      hammerHead.castShadow = true;
      propGroup.add(hammerHead);
    }

    const worldX = sanctuaryPos.x + localX;
    const worldZ = sanctuaryPos.z + localZ;
    sharedBaseObstacles.push({ x: worldX, z: worldZ, radius: 0.52, kind: 'pillar' });

    return {
      id,
      name,
      title,
      role,
      defaultTab,
      x: worldX,
      z: worldZ,
      interactRadius: 2.55,
      group: npcGroup,
      body,
      propGroup,
      idleMixer: null,
      ringMesh,
      ringMat,
      phase: Math.abs(localX) + Math.abs(localZ),
    };
  }

  const npcs = [
    createSanctuaryNpc({
      id: 'halvar',
      name: 'Halvar the Armorer',
      title: 'ARMORY & BLADESMITH',
      role: 'Sells Weapons & Armor Sets',
      defaultTab: 'shop',
      localX: -5.5,
      localZ: 1.1,
      yaw: 1.38,
      palette: { robe: 0x3a2a24, trim: 0xc99642, skin: 0xc8a388, ring: 0xffc668 },
      propKind: 'hammer',
    }),
    createSanctuaryNpc({
      id: 'vespera',
      name: 'Vespera the Runesmith',
      title: 'ENCHANTER & FATE-WEAVER',
      role: 'Enchants Items & Gambles Prefixes',
      defaultTab: 'enchant',
      localX: -3.85,
      localZ: -4.1,
      yaw: 0.76,
      palette: { robe: 0x242848, trim: 0x62d9ff, skin: 0xd4c2b8, ring: 0x68ebff },
      propKind: 'staff',
    }),
    createSanctuaryNpc({
      id: 'torin',
      name: 'Torin the Forgemaster',
      title: 'PATRIARCH OF THE ANVIL',
      role: 'Merges Weapons Into Higher Tiers',
      defaultTab: 'merge',
      localX: 5.55,
      localZ: 0.2,
      yaw: -1.52,
      palette: { robe: 0x451c1c, trim: 0xff8c42, skin: 0xb88b72, ring: 0xff8a3b },
      propKind: 'maul',
    }),
  ];

  // Refresh obstacles / torchLights copies after adding Sanctuary items
  obstacles.length = 0;
  for (const o of getActiveBaseObstacles()) obstacles.push({ ...o });
  torchLights.length = 0;
  for (const tl of baseTorchLights) torchLights.push(tl);

  let activeNpcId = null;
  function setActiveNpcHighlight(npcId) {
    activeNpcId = npcId;
  }

  function setSanctuaryNpcModel(id, model, animations = []) {
    const npc = npcs.find(candidate => candidate.id === id);
    if (!npc) return;
    const idle = animations.find(clip => /^idle\b/i.test(clip.name));
    npc.idleMixer?.stopAllAction();
    npc.idleMixer = idle ? new THREE.AnimationMixer(model) : null;
    if (idle) {
      npc.idleMixer.clipAction(idle).play();
      // Stagger the first gestures even when all three assets load together.
      npc.idleMixer.update(idle.duration * npcs.indexOf(npc) / npcs.length);
    }
    npc.group.remove(npc.body);
    npc.body = model;
    npc.propGroup = null;
    npc.group.add(model);
  }

  // Dynamic Perimeter Gothic Battlement Walls (rebuilt to fit expanding circumference & pushed radially)
  const perimeterWallGroup = new THREE.Group();
  root.add(perimeterWallGroup);
  const wallItems = [];
  const wallGeoShort = new THREE.BoxGeometry(5.9, 2.8, 1.0);
  const wallGeoTall = new THREE.BoxGeometry(5.9, 4.4, 1.0);
  const merlonGeo = new THREE.BoxGeometry(1.1, 1.0, 1.05);

  function rebuildPerimeterWalls(forRadius) {
    while (perimeterWallGroup.children.length > 0) {
      perimeterWallGroup.remove(perimeterWallGroup.children[0]);
    }
    wallItems.length = 0;

    const wallSegments = Math.max(24, Math.round((forRadius / BASE_ARENA_RADIUS) * 24));
    const segSpanScale = Math.max(1.0, ((2 * Math.PI * (forRadius + 0.6)) / wallSegments) / 5.75);

    for (let i = 0; i < wallSegments; i++) {
      const a = (i / wallSegments) * Math.PI * 2;
      const isTall = i % 3 === 0;
      const wall = new THREE.Mesh(isTall ? wallGeoTall : wallGeoShort, stoneMat);
      wall.scale.x = segSpanScale;
      wall.rotation.y = -a + Math.PI / 2;
      wall.castShadow = true;
      wall.receiveShadow = true;
      perimeterWallGroup.add(wall);

      let merlon = null;
      if (i % 2 === 0) {
        merlon = new THREE.Mesh(merlonGeo, stoneMat);
        merlon.rotation.y = -a + Math.PI / 2;
        perimeterWallGroup.add(merlon);
      }

      wallItems.push({
        angle: a,
        wall,
        wallY: (isTall ? 4.4 : 2.8) * 0.5,
        merlon,
      });
    }
    syncPerimeterWallPositions(currentVisualRadius);
  }

  function syncPerimeterWallPositions(radius) {
    const r = radius + 0.6;
    for (const item of wallItems) {
      const wx = Math.cos(item.angle) * r;
      const wz = Math.sin(item.angle) * r;
      item.wall.position.set(wx, item.wallY, wz);
      if (item.merlon) {
        item.merlon.position.set(wx, 3.3, wz);
      }
    }
  }

  rebuildPerimeterWalls(BASE_ARENA_RADIUS);

  // Dynamic Expansion Rings Container (holds newly revealed routes, archways, monoliths, sarcophagi & braziers)
  const expansionRingsGroup = new THREE.Group();
  root.add(expansionRingsGroup);
  const expansionRings = [];
  const preloadedExpansionRings = new Map();

  // Shared geometries & materials reused across every wave expansion ring
  const expSlabGeo = new THREE.BoxGeometry(2.55, 0.08, 3.05);
  const expGatePlinthGeo = new THREE.BoxGeometry(1.25, 0.55, 1.25);
  const expGateShaftGeo = new THREE.CylinderGeometry(0.42, 0.5, 3.7, 8);
  const expMonolithPlinthGeo = new THREE.BoxGeometry(1.75, 0.65, 1.75);
  const expObeliskGeo = new THREE.CylinderGeometry(0.36, 0.72, 4.4, 6);
  const expRuneBandGeo = new THREE.CylinderGeometry(0.56, 0.6, 0.24, 6);
  const expSarcBaseGeo = new THREE.BoxGeometry(2.55, 1.15, 1.38);
  const expSarcLidGeo = new THREE.BoxGeometry(2.25, 0.34, 1.12);
  const expBrazierPedestalGeo = new THREE.CylinderGeometry(0.56, 0.74, 1.45, 8);
  const expBrazierBowlGeo = new THREE.CylinderGeometry(0.62, 0.32, 0.45, 10);
  const expBrazierFlameGeo = new THREE.ConeGeometry(0.28, 0.72, 8);
  const expRootMoundGeo = new THREE.CylinderGeometry(0.75, 1.15, 0.35, 8);
  const expTreeTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 2.6, 8);
  const expCanopyGeos = [
    new THREE.ConeGeometry(1.55, 2.1, 9),
    new THREE.ConeGeometry(1.22, 1.8, 9),
    new THREE.ConeGeometry(0.84, 1.45, 9),
  ];
  const expMainRockGeo = new THREE.DodecahedronGeometry(1.05, 0);
  const expSideRockGeo = new THREE.DodecahedronGeometry(0.68, 0);
  const expMossCapGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const expCapRingMat = new THREE.MeshBasicMaterial({
    color: 0x3b3545,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
  });

  const routeCount = 8;
  function buildRuins(waveIndex, innerEdge, outerEdge, ringGroup, ringObstacles, ringTorchLights) {
    // Carved threshold stone ring marking the newly unlocked frontier
    const thresholdRing = new THREE.Mesh(
      new THREE.RingGeometry(innerEdge - 0.18, innerEdge + 0.28, 64),
      routeSlateMat
    );
    thresholdRing.rotation.x = -Math.PI / 2;
    thresholdRing.position.y = 0.02;
    thresholdRing.receiveShadow = true;
    ringGroup.add(thresholdRing);

    // 8 Radial Routes & Mid-Sector Collision Objects
    const gateRadius = innerEdge + 1.45;
    const midRadius = innerEdge + RADIUS_STEP_PER_WAVE * 0.56;

    for (let k = 0; k < routeCount; k++) {
      const routeAngle = (k / routeCount) * Math.PI * 2;
      const dirX = Math.cos(routeAngle);
      const dirZ = Math.sin(routeAngle);

      // 1. Navigable Radial Causeways (alternating stone slate & weathered wood plank walkways)
      const useWoodBridge = k % 2 === 1;
      for (let s = 0; s < 2; s++) {
        const sr = innerEdge + 1.85 + s * 3.35;
        const slab = new THREE.Mesh(expSlabGeo, useWoodBridge ? woodMat : routeSlateMat);
        slab.position.set(dirX * sr, 0.04, dirZ * sr);
        slab.rotation.y = -routeAngle + Math.PI / 2;
        slab.receiveShadow = true;
        ringGroup.add(slab);
      }

      // 2. Paired Archway Gate Pillars flanking alternating routes (clear central route gap)
      if ((k + waveIndex) % 2 === 0) {
        const halfGateSpreadAngle = 2.05 / gateRadius;
        const leftA = routeAngle - halfGateSpreadAngle;
        const rightA = routeAngle + halfGateSpreadAngle;
        const lx = Math.cos(leftA) * gateRadius;
        const lz = Math.sin(leftA) * gateRadius;
        const rx = Math.cos(rightA) * gateRadius;
        const rz = Math.sin(rightA) * gateRadius;

        for (const [gx, gz] of [
          [lx, lz],
          [rx, rz],
        ]) {
          const gPlinth = new THREE.Mesh(expGatePlinthGeo, stoneMat);
          gPlinth.position.set(gx, 0.275, gz);
          gPlinth.castShadow = true;
          gPlinth.receiveShadow = true;
          ringGroup.add(gPlinth);

          const gShaft = new THREE.Mesh(expGateShaftGeo, stoneMat);
          gShaft.position.set(gx, 0.55 + 1.85, gz);
          gShaft.castShadow = true;
          gShaft.receiveShadow = true;
          ringGroup.add(gShaft);

          ringObstacles.push({ x: gx, z: gz, radius: 0.72, kind: 'gate' });
        }

        // Overhead Stone Arch Lintel connecting the paired gate pillars
        const lintelSpan = Math.hypot(rx - lx, rz - lz) + 1.1;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(lintelSpan, 0.65, 0.95), stoneMat);
        lintel.position.set((lx + rx) * 0.5, 4.45, (lz + rz) * 0.5);
        lintel.rotation.y = -routeAngle + Math.PI / 2;
        lintel.castShadow = true;
        lintel.receiveShadow = true;
        ringGroup.add(lintel);
      }

      // 3. New Outer Collision Objects placed in sectors BETWEEN the radial routes
      const sectorAngle = routeAngle + Math.PI / 8 + (waveIndex % 2 === 0 ? 0.03 : -0.03);
      const sx = Math.cos(sectorAngle) * midRadius;
      const sz = Math.sin(sectorAngle) * midRadius;
      const variant = (k + waveIndex) % 5;

      if (variant === 0) {
        const plinth = new THREE.Mesh(expMonolithPlinthGeo, stoneMat);
        plinth.position.set(sx, 0.325, sz);
        plinth.rotation.y = -sectorAngle;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        ringGroup.add(plinth);

        const obelisk = new THREE.Mesh(expObeliskGeo, stoneMat);
        obelisk.position.set(sx, 0.65 + 2.2, sz);
        obelisk.rotation.y = -sectorAngle;
        obelisk.castShadow = true;
        obelisk.receiveShadow = true;
        ringGroup.add(obelisk);

        const runeBand = new THREE.Mesh(expRuneBandGeo, runeGlowMat);
        runeBand.position.set(sx, 2.35, sz);
        runeBand.rotation.y = -sectorAngle;
        ringGroup.add(runeBand);

        ringObstacles.push({ x: sx, z: sz, radius: 0.96, kind: 'monolith' });
      } else if (variant === 1) {
        const tangX = -Math.sin(sectorAngle);
        const tangZ = Math.cos(sectorAngle);

        const baseBlock = new THREE.Mesh(expSarcBaseGeo, rockMat);
        baseBlock.position.set(sx, 0.575, sz);
        baseBlock.rotation.y = -sectorAngle + Math.PI / 2;
        baseBlock.castShadow = true;
        baseBlock.receiveShadow = true;
        ringGroup.add(baseBlock);

        const lid = new THREE.Mesh(expSarcLidGeo, woodMat);
        lid.position.set(sx, 1.32, sz);
        lid.rotation.y = -sectorAngle + Math.PI / 2;
        lid.rotation.z = 0.05;
        lid.castShadow = true;
        ringGroup.add(lid);

        ringObstacles.push({ x: sx - tangX * 0.58, z: sz - tangZ * 0.58, radius: 0.84, kind: 'barricade' });
        ringObstacles.push({ x: sx + tangX * 0.58, z: sz + tangZ * 0.58, radius: 0.84, kind: 'barricade' });
      } else if (variant === 2) {
        const pedestal = new THREE.Mesh(expBrazierPedestalGeo, stoneMat);
        pedestal.position.set(sx, 0.725, sz);
        pedestal.castShadow = true;
        pedestal.receiveShadow = true;
        ringGroup.add(pedestal);

        const bowl = new THREE.Mesh(expBrazierBowlGeo, darkIronMat);
        bowl.position.set(sx, 1.65, sz);
        bowl.castShadow = true;
        ringGroup.add(bowl);

        const flame = new THREE.Mesh(expBrazierFlameGeo, flameMat);
        flame.position.set(sx, 2.15, sz);
        ringGroup.add(flame);

        const outerLight = new THREE.PointLight(0xff8433, 4.2, 17, 1.5);
        outerLight.position.set(sx, 2.45, sz);
        ringGroup.add(outerLight);
        ringTorchLights.push({ light: outerLight, baseIntensity: 4.2, phase: waveIndex * 1.9 + k * 0.87 });

        ringObstacles.push({ x: sx, z: sz, radius: 0.84, kind: 'brazier' });
      } else if (variant === 3) {
        const treeGroup = new THREE.Group();
        treeGroup.position.set(sx, 0, sz);

        const rootMound = new THREE.Mesh(expRootMoundGeo, grassMat);
        rootMound.position.y = 0.175;
        rootMound.receiveShadow = true;
        treeGroup.add(rootMound);

        const trunk = new THREE.Mesh(expTreeTrunkGeo, woodMat);
        trunk.position.y = 1.3;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        treeGroup.add(trunk);

        const canopyY = [2.55, 3.7, 4.7];
        for (let tier = 0; tier < 3; tier++) {
          const cone = new THREE.Mesh(expCanopyGeos[tier], treeFoliageMat);
          cone.position.y = canopyY[tier];
          cone.rotation.y = tier * 0.65 + k;
          cone.castShadow = true;
          cone.receiveShadow = true;
          treeGroup.add(cone);
        }

        ringGroup.add(treeGroup);
        ringObstacles.push({ x: sx, z: sz, radius: 0.92, kind: 'tree' });
      } else {
        const rockGroup = new THREE.Group();
        rockGroup.position.set(sx, 0, sz);

        const mainRock = new THREE.Mesh(expMainRockGeo, rockMat);
        mainRock.position.set(0, 0.72, 0);
        mainRock.scale.set(1.15, 1.35, 0.95);
        mainRock.rotation.set(0.2, sectorAngle, 0.15);
        mainRock.castShadow = true;
        mainRock.receiveShadow = true;
        rockGroup.add(mainRock);

        const sideRock = new THREE.Mesh(expSideRockGeo, rockMat);
        sideRock.position.set(0.68, 0.42, 0.38);
        sideRock.rotation.set(-0.3, k * 0.9, 0.2);
        sideRock.castShadow = true;
        sideRock.receiveShadow = true;
        rockGroup.add(sideRock);

        const mossCap = new THREE.Mesh(expMossCapGeo, grassMat);
        mossCap.position.set(-0.48, 0.3, -0.35);
        mossCap.scale.set(1.2, 0.55, 1.1);
        mossCap.receiveShadow = true;
        rockGroup.add(mossCap);

        ringGroup.add(rockGroup);
        ringObstacles.push({ x: sx, z: sz, radius: 1.08, kind: 'rock' });
      }
    }

    if (outerEdge > BASE_ARENA_RADIUS + 1.0) {
      const capRing = new THREE.Mesh(
        new THREE.RingGeometry(outerEdge - 0.14, outerEdge + 0.14, 64),
        expCapRingMat
      );
      capRing.rotation.x = -Math.PI / 2;
      capRing.position.y = 0.015;
      ringGroup.add(capRing);
    }
  }

  // The editor previews the same exclusion areas before any ring has
  // loaded. Reading the layout must not construct meshes or change the arena.
  function hazardLayout(waveIndex) {
    const inner = waveRadius(waveIndex - 1) + wallInset;
    const outer = waveRadius(waveIndex) + wallInset;
    const distance = inner + (outer - inner) * 0.55;
    return Array.from({ length: 4 }, (_, q) => {
      const angle = ((q * 2 + waveIndex % 2) / routeCount) * Math.PI * 2;
      const embers = (q + waveIndex) % 2 === 0;
      return {
        x: Math.cos(angle) * distance, z: Math.sin(angle) * distance,
        type: embers ? 'embers' : 'spikes', radius: embers ? 1.82 : 1.66,
      };
    });
  }

  function getOpenWorldHazards() {
    if (activeWorldMap === 'tower') return [];
    return Array.from({ length: LAST_TERRAIN_WAVE - 1 }, (_, i) => hazardLayout(i + 2)).flat();
  }

  function buildExpansionRing(waveIndex, { staged = false } = {}) {
    if (activeWorldMap === 'tower') return;
    const innerEdge = waveRadius(waveIndex - 1) + wallInset;
    const outerEdge = waveRadius(waveIndex) + wallInset;
    const ringGroup = new THREE.Group();
    ringGroup.position.y = -3.8;
    if (staged) ringGroup.visible = false;

    const ringObstacles = [];
    const ringTorchLights = [];
    const ringHazards = [];
    if (activeWorldMap === 'volcano') {
      ringObstacles.push(...caldera.obstaclesBetween(waveRadius(waveIndex - 1), waveRadius(waveIndex)));
    } else {
      buildRuins(waveIndex, innerEdge, outerEdge, ringGroup, ringObstacles, ringTorchLights);
    }

    // Keep gameplay hazards distinct from cosmetic hot rock.
    for (const [q, hazard] of hazardLayout(waveIndex).entries()) {
      const { x: hx, z: hz, type: hazardType } = hazard;
      const hazardGroup = new THREE.Group();
      hazardGroup.position.set(hx, 0, hz);

      if (hazardType === 'embers') {
        const rim = new THREE.Mesh(emberRimGeo, charredRimMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.05;
        rim.receiveShadow = true;
        hazardGroup.add(rim);

        const bed = new THREE.Mesh(emberBedGeo, emberBedMat);
        bed.rotation.x = -Math.PI / 2;
        bed.position.y = 0.068;
        hazardGroup.add(bed);

        for (let c = 0; c < 7; c++) {
          const ca = (c / 7) * Math.PI * 2 + waveIndex * 0.4;
          const cr = c === 0 ? 0.15 : 0.55 + ((c * 19) % 7) * 0.13;
          const coal = new THREE.Mesh(emberCoalGeo, glowingCoalMat);
          coal.position.set(Math.cos(ca) * cr, 0.09, Math.sin(ca) * cr);
          coal.scale.setScalar(0.75 + ((c * 13) % 5) * 0.16);
          coal.rotation.set(c * 0.7, c * 1.1, 0);
          hazardGroup.add(coal);
        }

        const sparkPtsCount = 14;
        const sparkPtsPos = new Float32Array(sparkPtsCount * 3);
        const sparkSeeds = new Float32Array(sparkPtsCount);
        for (let p = 0; p < sparkPtsCount; p++) {
          const pa = Math.random() * Math.PI * 2;
          const pr = Math.sqrt(Math.random()) * 1.45;
          sparkPtsPos[p * 3] = Math.cos(pa) * pr;
          sparkPtsPos[p * 3 + 1] = 0.1 + Math.random() * 1.4;
          sparkPtsPos[p * 3 + 2] = Math.sin(pa) * pr;
          sparkSeeds[p] = Math.random() * Math.PI * 2;
        }
        const pitSparkGeo = new THREE.BufferGeometry();
        pitSparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPtsPos, 3));
        const pitSparkMat = new THREE.PointsMaterial({
          color: 0xff8a30,
          size: 0.1,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const pitSparks = new THREE.Points(pitSparkGeo, pitSparkMat);
        hazardGroup.add(pitSparks);

        const emberLight = new THREE.PointLight(0xff5a18, 2.3, 9.5, 1.6);
        emberLight.position.set(0, 0.75, 0);
        hazardGroup.add(emberLight);
        ringTorchLights.push({
          light: emberLight,
          baseIntensity: 2.3,
          phase: waveIndex * 2.1 + q * 1.45,
        });

        ringHazards.push({
          id: `w${waveIndex}_h${q}`,
          ...hazard,
          wave: waveIndex,
          ringRef: null,
          light: emberLight,
          pitSparkGeo,
          sparkSeeds,
          triggerFlash: 0,
        });
      } else {
        const pad = new THREE.Mesh(spikeBaseGeo, darkIronMat);
        pad.position.y = 0.045;
        pad.receiveShadow = true;
        hazardGroup.add(pad);

        const warnRing = new THREE.Mesh(spikeWarnRingGeo, spikeWarnRingMat);
        warnRing.rotation.x = -Math.PI / 2;
        warnRing.position.y = 0.088;
        hazardGroup.add(warnRing);

        const spikeRack = new THREE.Group();
        spikeRack.position.y = -0.34;
        for (let sx = -1; sx <= 1; sx++) {
          for (let sz = -1; sz <= 1; sz++) {
            const ox = sx * 0.68;
            const oz = sz * 0.68;
            const socket = new THREE.Mesh(spikeSocketGeo, charredRimMat);
            socket.position.set(ox, 0.08, oz);
            hazardGroup.add(socket);

            const spike = new THREE.Mesh(spikeConeGeo, spikeSteelMat);
            spike.position.set(ox, 0.48, oz);
            spike.castShadow = true;
            spikeRack.add(spike);
          }
        }
        hazardGroup.add(spikeRack);

        ringHazards.push({
          id: `w${waveIndex}_h${q}`,
          ...hazard,
          wave: waveIndex,
          ringRef: null,
          spikeRack,
          triggerFlash: 0,
          phase: waveIndex * 1.7 + q * 1.23,
        });
      }

      ringGroup.add(hazardGroup);
    }

    const ringRecord = {
      wave: waveIndex,
      group: ringGroup,
      riseProgress: 0,
      pendingObstacles: ringObstacles,
      pendingTorchLights: ringTorchLights,
      pendingHazards: ringHazards,
    };
    for (const h of ringHazards) {
      h.ringRef = ringRecord;
    }

    expansionRingsGroup.add(ringGroup);
    if (staged) {
      preloadedExpansionRings.set(waveIndex, ringRecord);
    } else {
      activateRingRecord(ringRecord);
    }
    return ringRecord;
  }

  function activateRingRecord(ringRecord) {
    if (!ringRecord) return;
    ringRecord.group.visible = true;
    ringRecord.riseProgress = 0;
    if (ringRecord.pendingObstacles) {
      for (const o of ringRecord.pendingObstacles) obstacles.push(o);
      ringRecord.pendingObstacles = null;
    }
    if (ringRecord.pendingTorchLights) {
      for (const tl of ringRecord.pendingTorchLights) torchLights.push(tl);
      ringRecord.pendingTorchLights = null;
    }
    if (ringRecord.pendingHazards) {
      for (const h of ringRecord.pendingHazards) hazards.push(h);
      ringRecord.pendingHazards = null;
    }
    expansionRings.push(ringRecord);
  }

  function preloadWaveExpansion(waveNum) {
    const targetWave = Math.max(2, Math.floor(waveNum));
    if (targetWave <= currentExpandedWave) return false;
    if (preloadedExpansionRings.has(targetWave)) return true;
    if (targetWave > LAST_TERRAIN_WAVE) {
      return false;
    }
    buildExpansionRing(targetWave, { staged: true });
    return true;
  }

  function updateAtmosphereForRadius(radius, waveNum) {
    const d = Math.max(baseShadowD, radius + 4);
    moonLight.shadow.camera.left = -d;
    moonLight.shadow.camera.right = d;
    moonLight.shadow.camera.top = d;
    moonLight.shadow.camera.bottom = -d;
    moonLight.shadow.camera.far = Math.max(140, radius * 2.5 + 36);
    moonLight.shadow.camera.updateProjectionMatrix();

    if (activeWorldMap === 'volcano') {
      scene.fog.density = 0.016;
    } else if (activeWorldMap === 'tower') {
      scene.fog.density = 0.012;
    } else if (activeWorldMap === 'highlands') {
      scene.fog.density = Math.max(0.004, BASE_FOG_DENSITY_HIGHLANDS - (waveNum - 1) * 0.0005);
    } else {
      // Slightly ease exponential fog as arena widens so distant outer ruins remain legible
      scene.fog.density = Math.max(0.0095, BASE_FOG_DENSITY_CITADEL - (waveNum - 1) * 0.0016);
    }
  }

  function applyWorldMapAtmosphere() {
    const isRoad = activeWorldMap === 'tower';
    const isHighlands = activeWorldMap === 'highlands' || isRoad;
    revealUniforms.uTowerRoad.value = isRoad ? 1 : 0;
    alpineProps.visible = !isRoad;
    if (road) road.root.visible = isRoad;
    const isVolcano = activeWorldMap === 'volcano';
    const isCitadel = activeWorldMap === 'citadel';
    revealUniforms.uHighlandMode.value = isHighlands ? 1.0 : 0.0;

    citadelPillarGroup.visible = isCitadel;
    perimeterWallGroup.visible = isCitadel;
    outerAbyss.visible = isCitadel;
    moonMesh.visible = isCitadel;
    defaultFloorMesh.visible = !isVolcano && !customWorldShapeGroup;
    worldSurfaceContainer.visible = !isVolcano;
    sanctuaryDais.material = isVolcano ? caldera.stone : stoneMat;
    dais.material = isVolcano ? caldera.stone : stoneMat;
    if (caldera) caldera.root.visible = isVolcano;

    highlandsGroup.visible = isHighlands;
    sunDiscMesh.visible = isHighlands;

    if (isVolcano) {
      scene.background.setHex(0x2d0b09);
      scene.fog.color.setHex(0x53150b);
      hemiLight.color.setHex(0xba9ea7);
      hemiLight.groundColor.setHex(0xff4315);
      hemiLight.intensity = 0.85;
      moonLight.color.setHex(0xffcfac);
      moonLight.intensity = 1.4;
      moonLight.position.set(14, 24, -12);
      rimLight.color.setHex(0xff4a12);
      rimLight.intensity = 1.2;
      moteMat.color.setHex(0xff5922);
    } else if (isHighlands) {
      scene.background.setHex(0x1b2b38);
      scene.fog.color.setHex(0x1e303a);
      hemiLight.color.setHex(0xa8d4ff);
      hemiLight.groundColor.setHex(0x284220);
      hemiLight.intensity = 1.05;
      moonLight.color.setHex(0xffe1b0);
      moonLight.intensity = 1.85;
      moonLight.position.set(28, 32, -26);
      rimLight.color.setHex(0x88c9a8);
      rimLight.intensity = 0.55;
      moteMat.color.setHex(0xd4ff9c);
    } else {
      scene.background.setHex(0x0b0c14);
      scene.fog.color.setHex(0x0b0c14);
      hemiLight.color.setHex(0x6b82b8);
      hemiLight.groundColor.setHex(0x1c1412);
      hemiLight.intensity = 0.65;
      moonLight.color.setHex(0xa6c4ff);
      moonLight.intensity = 1.55;
      moonLight.position.set(14, 24, -12);
      rimLight.color.setHex(0xff9b54);
      rimLight.intensity = 0.45;
      moteMat.color.setHex(0xffb36b);
    }
    updateAtmosphereForRadius(currentVisualRadius, currentExpandedWave);
  }

  function setWorldMap(mapId) {
    const next = worldMapId(mapId);
    if (next === activeWorldMap) return next;
    activeWorldMap = next;
    if (next === 'tower' && !road) {
      road = buildTowerRoad(waveRadius(20), darkIronMat, flameMat, { stoneMat, rockMat, woodMat });
      road.exterior.add(vergeGrass);
      root.add(road.root);
    }
    if (next === 'volcano' && !caldera) {
      caldera = buildCalderaDepths(arenaObj.fullMapRadius + 10, waveRadius(1), arenaObj.radiusStepPerWave);
      root.add(caldera.root);
    }
    applyWorldMapAtmosphere();

    // Rebuild base obstacles cleanly while preserving any dynamic wave ring obstacles
    const prevWave = currentExpandedWave;
    setWaveExpansion(1);
    if (prevWave > 1) {
      setWaveExpansion(prevWave);
      syncVisualRadius(targetVisualRadius);
    }
    return activeWorldMap;
  }

  function getWorldMap() {
    return activeWorldMap;
  }

  function syncFloorAndAbyssScales(radius) {
    // Full-size world surface stays unstretched; reveal mask expands cleanly wave-by-wave
    revealUniforms.uRevealRadius.value = radius + 0.8;
  }

  function setWorldShapeModel(modelGroup) {
    if (customWorldShapeGroup) {
      worldSurfaceContainer.remove(customWorldShapeGroup);
      customWorldShapeGroup = null;
    }
    if (!modelGroup) {
      defaultFloorMesh.visible = activeWorldMap !== 'volcano';
      return;
    }

    // Inject wave-reveal shroud into every mesh material of the attached custom world surface
    modelGroup.traverse((child) => {
      if (child.isMesh) {
        child.receiveShadow = true;
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            injectWorldRevealShader(mat, false);
            mat.needsUpdate = true;
          }
        }
      }
    });
    syncVertexBlendShadersOnHierarchy(modelGroup);

    customWorldShapeGroup = modelGroup;
    worldSurfaceContainer.add(customWorldShapeGroup);
    defaultFloorMesh.visible = false;
  }

  function setBiomeTexture(biome, slot, texture) {
    if (!texture) return;
    if (biome === 'grass') {
      if (slot === 'color') {
        revealUniforms.uGrassMap.value = texture;
        grassMat.map = texture;
        grassMat.needsUpdate = true;
      } else if (slot === 'bump' || slot === 'normal') {
        if (slot === 'normal') grassMat.normalMap = texture;
        else grassMat.bumpMap = texture;
        grassMat.needsUpdate = true;
      } else if (slot === 'roughness') {
        grassMat.roughnessMap = texture;
        grassMat.needsUpdate = true;
      }
    } else if (biome === 'rock') {
      if (slot === 'color') {
        floorMat.map = texture;
        rockMat.map = texture;
        stoneMat.map = texture;
      } else if (slot === 'normal') {
        floorMat.normalMap = texture;
        rockMat.normalMap = texture;
        stoneMat.normalMap = texture;
      } else if (slot === 'bump') {
        floorMat.bumpMap = texture;
        rockMat.bumpMap = texture;
      } else if (slot === 'roughness') {
        floorMat.roughnessMap = texture;
        rockMat.roughnessMap = texture;
      }
      floorMat.needsUpdate = true;
      rockMat.needsUpdate = true;
      stoneMat.needsUpdate = true;
    } else if (biome === 'wood') {
      if (slot === 'color') woodMat.map = texture;
      else if (slot === 'normal') woodMat.normalMap = texture;
      else if (slot === 'bump') woodMat.bumpMap = texture;
      else if (slot === 'roughness') woodMat.roughnessMap = texture;
      woodMat.needsUpdate = true;
    } else if (biome === 'tree') {
      if (slot === 'color') treeFoliageMat.map = texture;
      else if (slot === 'normal') treeFoliageMat.normalMap = texture;
      else if (slot === 'bump') treeFoliageMat.bumpMap = texture;
      else if (slot === 'roughness') treeFoliageMat.roughnessMap = texture;
      treeFoliageMat.needsUpdate = true;
    }
  }

  function resetWorldAsset(target = 'all') {
    if (target === 'all' || target === 'world:shape') {
      setWorldShapeModel(null);
    }
    if (target === 'all' || target === 'world:grass') {
      revealUniforms.uGrassMap.value = defaultGrassMap;
      grassMat.map = defaultGrassMap;
      grassMat.bumpMap = defaultGrassBump;
      grassMat.normalMap = null;
      grassMat.roughnessMap = null;
      grassMat.needsUpdate = true;
    }
    if (target === 'all' || target === 'world:rock') {
      floorMat.map = defaultRockMap;
      floorMat.bumpMap = defaultRockBump;
      floorMat.normalMap = null;
      floorMat.roughnessMap = null;
      floorMat.needsUpdate = true;
      rockMat.map = defaultRockMap;
      rockMat.bumpMap = defaultRockBump;
      rockMat.normalMap = null;
      rockMat.roughnessMap = null;
      rockMat.needsUpdate = true;
      stoneMat.map = stoneTex;
      stoneMat.normalMap = null;
      stoneMat.needsUpdate = true;
    }
    if (target === 'all' || target === 'world:wood') {
      woodMat.map = defaultWoodMap;
      woodMat.bumpMap = defaultWoodBump;
      woodMat.normalMap = null;
      woodMat.roughnessMap = null;
      woodMat.needsUpdate = true;
    }
    if (target === 'all' || target === 'world:tree') {
      treeFoliageMat.map = defaultTreeMap;
      treeFoliageMat.normalMap = null;
      treeFoliageMat.bumpMap = null;
      treeFoliageMat.roughnessMap = null;
      treeFoliageMat.needsUpdate = true;
    }
  }

  const hazards = [];

  function triggerHazardVisual(hazard) {
    if (!hazard) return;
    hazard.triggerFlash = 1.0;
  }

  function syncVisualRadius(radius) {
    currentVisualRadius = radius;
    arenaObj.arenaRadius = radius - wallInset;
    if (activeWorldMap === 'volcano') {
      caldera.setRadius(radius);
    } else {
      syncFloorAndAbyssScales(radius);
      syncPerimeterWallPositions(radius);
      syncHighlandBoundaryPositions(radius);
    }
  }

  function setWaveExpansion(waveNum) {
    const clampedWave = Math.max(1, Math.floor(waveNum));

    if (clampedWave <= 1) {
      const didReset = currentExpandedWave > 1 || targetVisualRadius !== arenaObj.baseRadius;
      while (expansionRingsGroup.children.length > 0) {
        expansionRingsGroup.remove(expansionRingsGroup.children[0]);
      }
      expansionRings.length = 0;
      preloadedExpansionRings.clear();
      hazards.length = 0;

      obstacles.length = 0;
      for (const o of getActiveBaseObstacles()) obstacles.push({ ...o });

      torchLights.length = 0;
      for (const tl of baseTorchLights) torchLights.push(tl);
      if (activeWorldMap === 'tower') torchLights.push(...road.lights);

      currentExpandedWave = 1;
      targetVisualRadius = arenaObj.baseRadius;
      if (activeWorldMap !== 'volcano') {
        rebuildPerimeterWalls(targetVisualRadius);
        rebuildHighlandBoundaryPosts(targetVisualRadius);
      }
      syncVisualRadius(targetVisualRadius);
      updateAtmosphereForRadius(targetVisualRadius, 1);
      return didReset;
    }

    if (clampedWave <= currentExpandedWave) {
      return false;
    }

    // Restoring a late Soul Echo can skip many waves beyond the final ring.
    const lastRing = Math.min(clampedWave, LAST_TERRAIN_WAVE);
    for (let w = currentExpandedWave + 1; w <= lastRing; w++) {
      const preloaded = preloadedExpansionRings.get(w);
      if (preloaded) {
        preloadedExpansionRings.delete(w);
        activateRingRecord(preloaded);
      } else {
        buildExpansionRing(w);
      }
    }

    currentExpandedWave = clampedWave;
    targetVisualRadius = waveRadius(clampedWave) + wallInset;
    if (activeWorldMap !== 'volcano') {
      rebuildPerimeterWalls(targetVisualRadius);
      rebuildHighlandBoundaryPosts(targetVisualRadius);
    }
    updateAtmosphereForRadius(targetVisualRadius, clampedWave);
    return true;
  }

  // Drifting Ash Motes Particle System
  const moteCount = 340;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const r = Math.sqrt(Math.random()) * BASE_ARENA_RADIUS;
    const theta = Math.random() * Math.PI * 2;
    motePos[i * 3] = Math.cos(theta) * r;
    motePos[i * 3 + 1] = 0.2 + Math.random() * 6.5;
    motePos[i * 3 + 2] = Math.sin(theta) * r;
    moteSeeds[i] = Math.random() * Math.PI * 2;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xffb36b,
    size: 0.065,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  root.add(motes);

  scene.add(root);

  let bonfireZonePulse = 0;
  let safeAreaActive = false;

  function setBonfireZoneActive(inZone, isResting) {
    bonfireZonePulse = isResting ? 2 : inZone ? 1 : 0;
  }

  function setSafeAreaActive(isInside) {
    safeAreaActive = Boolean(isInside);
  }

  function update(elapsed, dt, playerPos = bonfirePos) {
    revealUniforms.uTime.value = elapsed;

    // Smoothly expand perimeter battlement walls, reveal radius & playable bounds
    if (Math.abs(currentVisualRadius - targetVisualRadius) > 0.005) {
      currentVisualRadius = THREE.MathUtils.lerp(
        currentVisualRadius,
        targetVisualRadius,
        Math.min(1, dt * 3.4)
      );
      if (Math.abs(currentVisualRadius - targetVisualRadius) <= 0.01) {
        currentVisualRadius = targetVisualRadius;
      }
      syncVisualRadius(currentVisualRadius);
    }
    if (activeWorldMap === 'volcano') caldera.update(elapsed, playerPos, currentVisualRadius);

    // Animate newly revealed outer ruins rising out of the ash floor
    for (const ring of expansionRings) {
      if (ring.riseProgress < 1) {
        ring.riseProgress = Math.min(1, ring.riseProgress + dt * 1.15);
        const eased = 1 - Math.pow(1 - ring.riseProgress, 3);
        ring.group.position.y = -3.8 * (1 - eased);
      }
    }

    for (const item of torchLights) {
      const flicker =
        Math.sin(elapsed * 9.3 + item.phase) * 0.28 +
        Math.sin(elapsed * 17.7 + item.phase * 2.1) * 0.16;
      item.light.intensity = item.baseIntensity + flicker + (bonfireZonePulse === 2 ? 2.4 : 0);
    }

    const baseRingAlpha = bonfireZonePulse === 2 ? 0.78 : bonfireZonePulse === 1 ? 0.52 : 0.22;
    restZoneMat.opacity = baseRingAlpha + Math.sin(elapsed * (bonfireZonePulse === 2 ? 9.0 : 3.2)) * 0.1;

    const safeTargetAlpha = safeAreaActive ? 0.44 : 0.22;
    safeAreaRingMat.opacity = safeTargetAlpha + Math.sin(elapsed * 2.6) * 0.06;
    safeAreaFillMat.opacity = (safeAreaActive ? 0.095 : 0.038) + Math.sin(elapsed * 2.0) * 0.012;

    // Animate Sanctuary Crystal & NPCs
    arcaneCrystal.rotation.y += dt * 1.45;
    arcaneCrystal.position.y = 1.62 + Math.sin(elapsed * 2.3) * 0.08;
    crystalHalo.rotation.x = elapsed * 1.1;
    crystalHalo.rotation.y = elapsed * 0.7;
    sanctuaryWardMat.opacity = 0.22 + Math.sin(elapsed * 2.1) * 0.06;

    for (const npc of npcs) {
      if (npc.idleMixer) {
        npc.idleMixer.update(dt);
      } else if (npc.propGroup) {
        npc.body.position.y = Math.sin(elapsed * 2.0 + npc.phase) * 0.022;
        npc.propGroup.rotation.x = Math.sin(elapsed * 1.8 + npc.phase) * 0.04;
      } else {
        // The unrigged models breathe subtly around their grounded pivot.
        npc.body.scale.y = 1 + Math.sin(elapsed * 2.0 + npc.phase) * 0.0035;
      }
      const isHighlighted = npc.id === activeNpcId;
      npc.ringMat.opacity = isHighlighted
        ? 0.72 + Math.sin(elapsed * 6.5) * 0.18
        : 0.18 + Math.sin(elapsed * 2.4 + npc.phase) * 0.05;
      npc.ringMesh.scale.setScalar(isHighlighted ? 1.14 : 1.0);
    }

    // Animate hazard zones (ember sparks rising & spike traps pulsing/snapping)
    emberBedMat.emissiveIntensity = 1.9 + Math.sin(elapsed * 5.2) * 0.35;
    for (const h of hazards) {
      if (h.triggerFlash > 0) {
        h.triggerFlash = Math.max(0, h.triggerFlash - dt * 2.4);
      }
      if (h.type === 'embers' && h.pitSparkGeo) {
        const spAttr = h.pitSparkGeo.getAttribute('position');
        for (let p = 0; p < spAttr.count; p++) {
          let py = spAttr.getY(p) + dt * (0.75 + h.triggerFlash * 1.4);
          let px = spAttr.getX(p) + Math.sin(elapsed * 2.8 + h.sparkSeeds[p]) * dt * 0.22;
          let pz = spAttr.getZ(p) + Math.cos(elapsed * 2.5 + h.sparkSeeds[p]) * dt * 0.22;
          if (py > 1.75) {
            py = 0.08;
            const pa = Math.random() * Math.PI * 2;
            const pr = Math.sqrt(Math.random()) * 1.45;
            px = Math.cos(pa) * pr;
            pz = Math.sin(pa) * pr;
          }
          spAttr.setXYZ(p, px, py, pz);
        }
        spAttr.needsUpdate = true;
        if (h.light) {
          h.light.intensity = 2.3 + h.triggerFlash * 3.4 + Math.sin(elapsed * 11 + h.x) * 0.35;
        }
      } else if (h.type === 'spikes' && h.spikeRack) {
        const periodicThrust = Math.max(0, Math.sin(elapsed * 2.4 + h.phase)) * 0.14;
        const targetY = -0.34 + periodicThrust + h.triggerFlash * 0.38;
        h.spikeRack.position.y = THREE.MathUtils.lerp(
          h.spikeRack.position.y,
          targetY,
          Math.min(1, dt * (h.triggerFlash > 0.1 ? 24 : 8))
        );
      }
    }

    const posAttr = moteGeo.getAttribute('position');
    for (let i = 0; i < moteCount; i++) {
      let y = posAttr.getY(i) + dt * 0.45;
      let x = posAttr.getX(i) + Math.sin(elapsed * 0.7 + moteSeeds[i]) * dt * 0.25;
      let z = posAttr.getZ(i) + Math.cos(elapsed * 0.6 + moteSeeds[i]) * dt * 0.25;
      if (y > 7.2) {
        y = 0.15;
        const r = Math.sqrt(Math.random()) * currentVisualRadius;
        const theta = Math.random() * Math.PI * 2;
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
      }
      posAttr.setXYZ(i, x, y, z);
    }
    posAttr.needsUpdate = true;
  }

  function setVfxWarmupState(active) {
    // Expose biome groups & additive safe-area / sanctuary rings cleanly during startup compile
    safeAreaRingMat.opacity = active ? 0.45 : 0.24;
    safeAreaFillMat.opacity = active ? 0.1 : 0.045;
    if (active) {
      citadelPillarGroup.visible = true;
      perimeterWallGroup.visible = true;
      highlandsGroup.visible = true;
      if (caldera) caldera.root.visible = true;
    } else {
      applyWorldMapAtmosphere();
    }
  }

  const arenaObj = {
    root,
    arenaRadius: waveRadius(1),
    get baseRadius() { return waveRadius(1) + wallInset; },
    get radiusStepPerWave() { return RADIUS_STEP_PER_WAVE * mapScale(); },
    get fullMapRadius() { return FULL_MAP_RADIUS * mapScale(); },
    obstacles,
    hazards,
    bonfirePos,
    bonfireRestRadius: 3.1,
    safeAreaPos: bonfirePos,
    safeAreaRadius: SAFE_AREA_RADIUS,
    sanctuaryPos,
    sanctuaryRadius,
    npcs,
    setActiveNpcHighlight,
    setSanctuaryNpcModel,
    getVisualRadius: () => currentVisualRadius,
    getWaveRadius: (wave = currentExpandedWave, mapId) => waveRadius(wave, mapId),
    getCurrentWaveExpansion: () => currentExpandedWave,
    getOpenWorldHazards,
    openFullMap() {
      const lastRing = 1 + Math.ceil((FULL_MAP_RADIUS - BASE_ARENA_RADIUS) / RADIUS_STEP_PER_WAVE);
      setWaveExpansion(lastRing);
      syncVisualRadius(targetVisualRadius);
    },
    setWaveExpansion,
    preloadWaveExpansion,
    whenReady: () => {
      if (activeWorldMap === 'tower') return road.readyPromise;
      if (activeWorldMap === 'volcano') return caldera.readyPromise;
      return Promise.resolve(true);
    },
    showTowerInterior(inside) {
      if (!road) return;
      road.exterior.visible = !inside;
      road.chamber.visible = inside;
    },
    setWorldMap,
    getWorldMap,
    setWorldShapeModel,
    getWorldShapeModel: () =>
      customWorldShapeGroup ? { scene: customWorldShapeGroup, animations: [] } : null,
    setBiomeTexture,
    resetWorldAsset,
    triggerHazardVisual,
    setBonfireZoneActive,
    setSafeAreaActive,
    setVfxWarmupState,
    update,
  };

  return arenaObj;
}
