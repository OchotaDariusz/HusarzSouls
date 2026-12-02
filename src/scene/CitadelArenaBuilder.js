import * as THREE from 'three';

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
  const BASE_ARENA_RADIUS = 21.5;
  const RADIUS_STEP_PER_WAVE = 7.5;
  const FULL_MAP_RADIUS = 68.0;
  const BASE_FOG_DENSITY = 0.024;

  let currentExpandedWave = 1;
  let currentVisualRadius = BASE_ARENA_RADIUS;
  let targetVisualRadius = BASE_ARENA_RADIUS;

  const root = new THREE.Group();
  root.name = 'CitadelArena';

  // Atmospheric Dark-Fantasy Lighting
  scene.background = new THREE.Color(0x0b0c14);
  scene.fog = new THREE.FogExp2(0x0b0c14, BASE_FOG_DENSITY);

  const hemiLight = new THREE.HemisphereLight(0x6b82b8, 0x1c1412, 0.65);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xa6c4ff, 1.55);
  moonLight.position.set(14, 24, -12);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 110;
  const baseShadowD = 24;
  moonLight.shadow.camera.left = -baseShadowD;
  moonLight.shadow.camera.right = baseShadowD;
  moonLight.shadow.camera.top = baseShadowD;
  moonLight.shadow.camera.bottom = -baseShadowD;
  moonLight.shadow.bias = -0.0005;
  scene.add(moonLight);

  // Subtle fill rim light from opposite angle
  const rimLight = new THREE.DirectionalLight(0xff9b54, 0.45);
  rimLight.position.set(-16, 10, 14);
  scene.add(rimLight);

  // Full Moon disc in night sky
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xdce8ff })
  );
  moonMesh.position.set(42, 54, -44);
  root.add(moonMesh);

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
  };

  function injectWorldRevealShader(mat, blendBiomeGrass = false) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRevealRadius = revealUniforms.uRevealRadius;
      shader.uniforms.uTime = revealUniforms.uTime;
      shader.uniforms.uGrassMap = revealUniforms.uGrassMap;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vArenaWorldPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec4 arenaWp = modelMatrix * vec4(transformed, 1.0);
vArenaWorldPos = arenaWp.xyz;`
        );

      const biomeMixSnippet = blendBiomeGrass
        ? `
float rDist = length(vArenaWorldPos.xz);
float angleRad = atan(vArenaWorldPos.z, vArenaWorldPos.x);
float routeTrack = pow(abs(cos(angleRad * 4.0)), 8.0);
float outerBiome = smoothstep(20.0, 24.5, rDist) * (1.0 - routeTrack * 0.78);
vec2 grassUv = vArenaWorldPos.xz * 0.16;
vec4 grassTex = texture2D(uGrassMap, grassUv);
diffuseColor.rgb = mix(diffuseColor.rgb, grassTex.rgb, outerBiome * 0.86);`
        : `
float rDist = length(vArenaWorldPos.xz);`;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uRevealRadius;
uniform float uTime;
uniform sampler2D uGrassMap;
varying vec3 vArenaWorldPos;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
${biomeMixSnippet}
float shroudMask = smoothstep(uRevealRadius - 0.5, uRevealRadius + 2.6, rDist);
float frontierRim = exp(-pow((rDist - uRevealRadius) * 0.95, 2.0)) * (0.25 + 0.1 * sin(uTime * 3.2));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.038, 0.062), shroudMask * 0.93);
diffuseColor.rgb += vec3(0.92, 0.54, 0.22) * frontierRim;`
        );
    };
    mat.customProgramCacheKey = () => (blendBiomeGrass ? 'world-reveal-biome-v1' : 'world-reveal-v1');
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
    createFullWorldSurfaceGeometry(FULL_MAP_RADIUS, 28, 96),
    floorMat
  );
  defaultFloorMesh.receiveShadow = true;
  root.add(defaultFloorMesh);

  const worldSurfaceContainer = new THREE.Group();
  root.add(worldSurfaceContainer);
  let customWorldShapeGroup = null;

  // Outer mist abyss skirt beyond full world radius
  const outerAbyss = new THREE.Mesh(
    new THREE.RingGeometry(FULL_MAP_RADIUS - 0.4, 240, 64),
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
  restZoneRing.position.y = -0.13;
  bonfireGroup.add(restZoneRing);

  root.add(bonfireGroup);

  // Obstacles & lights lists (mutated in-place so external references stay valid)
  const baseObstacles = [{ x: bonfirePos.x, z: bonfirePos.z, radius: 0.62, kind: 'bonfire' }];
  const baseTorchLights = [{ light: bonfireLight, baseIntensity: 5.2, phase: 0 }];

  // 8 Ruined Gothic Pillars with Torch Braziers
  const pillarCount = 8;
  const innerRingR = 11.5;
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

      const tLight = new THREE.PointLight(0xff8433, 3.6, 14, 1.6);
      tLight.position.set(dirIn.x * 0.85, 2.95, dirIn.z * 0.85);
      pillarGroup.add(tLight);
      baseTorchLights.push({ light: tLight, baseIntensity: 3.6, phase: i * 1.37 });
    }

    root.add(pillarGroup);
    baseObstacles.push({ x: px, z: pz, radius: 0.82, kind: 'pillar' });
  }

  const obstacles = baseObstacles.map((o) => ({ ...o }));
  const torchLights = [...baseTorchLights];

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

  function buildExpansionRing(waveIndex) {
    const innerEdge = BASE_ARENA_RADIUS + (waveIndex - 2) * RADIUS_STEP_PER_WAVE;
    const outerEdge = BASE_ARENA_RADIUS + (waveIndex - 1) * RADIUS_STEP_PER_WAVE;
    const ringGroup = new THREE.Group();
    ringGroup.position.y = -3.8;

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
    const routeCount = 8;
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
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(2.55, 0.08, 3.05),
          useWoodBridge ? woodMat : routeSlateMat
        );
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
          const gPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.55, 1.25), stoneMat);
          gPlinth.position.set(gx, 0.275, gz);
          gPlinth.castShadow = true;
          gPlinth.receiveShadow = true;
          ringGroup.add(gPlinth);

          const gShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 3.7, 8), stoneMat);
          gShaft.position.set(gx, 0.55 + 1.85, gz);
          gShaft.castShadow = true;
          gShaft.receiveShadow = true;
          ringGroup.add(gShaft);

          obstacles.push({ x: gx, z: gz, radius: 0.72, kind: 'gate' });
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
        // Carved Runic Monolith / Obelisk
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 1.75), stoneMat);
        plinth.position.set(sx, 0.325, sz);
        plinth.rotation.y = -sectorAngle;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        ringGroup.add(plinth);

        const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.72, 4.4, 6), stoneMat);
        obelisk.position.set(sx, 0.65 + 2.2, sz);
        obelisk.rotation.y = -sectorAngle;
        obelisk.castShadow = true;
        obelisk.receiveShadow = true;
        ringGroup.add(obelisk);

        const runeBand = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.6, 0.24, 6), runeGlowMat);
        runeBand.position.set(sx, 2.35, sz);
        runeBand.rotation.y = -sectorAngle;
        ringGroup.add(runeBand);

        obstacles.push({ x: sx, z: sz, radius: 0.96, kind: 'monolith' });
      } else if (variant === 1) {
        // Fallen Crypt Sarcophagus / Timber-Braced Barricade
        const tangX = -Math.sin(sectorAngle);
        const tangZ = Math.cos(sectorAngle);

        const baseBlock = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.15, 1.38), rockMat);
        baseBlock.position.set(sx, 0.575, sz);
        baseBlock.rotation.y = -sectorAngle + Math.PI / 2;
        baseBlock.castShadow = true;
        baseBlock.receiveShadow = true;
        ringGroup.add(baseBlock);

        const lid = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.34, 1.12), woodMat);
        lid.position.set(sx, 1.32, sz);
        lid.rotation.y = -sectorAngle + Math.PI / 2;
        lid.rotation.z = 0.05;
        lid.castShadow = true;
        ringGroup.add(lid);

        obstacles.push({ x: sx - tangX * 0.58, z: sz - tangZ * 0.58, radius: 0.84, kind: 'barricade' });
        obstacles.push({ x: sx + tangX * 0.58, z: sz + tangZ * 0.58, radius: 0.84, kind: 'barricade' });
      } else if (variant === 2) {
        // Blazing Outer Iron Brazier Shrine
        const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.74, 1.45, 8), stoneMat);
        pedestal.position.set(sx, 0.725, sz);
        pedestal.castShadow = true;
        pedestal.receiveShadow = true;
        ringGroup.add(pedestal);

        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.32, 0.45, 10), darkIronMat);
        bowl.position.set(sx, 1.65, sz);
        bowl.castShadow = true;
        ringGroup.add(bowl);

        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 8), flameMat);
        flame.position.set(sx, 2.15, sz);
        ringGroup.add(flame);

        const outerLight = new THREE.PointLight(0xff8433, 4.2, 17, 1.5);
        outerLight.position.set(sx, 2.45, sz);
        ringGroup.add(outerLight);
        torchLights.push({ light: outerLight, baseIntensity: 4.2, phase: waveIndex * 1.9 + k * 0.87 });

        obstacles.push({ x: sx, z: sz, radius: 0.84, kind: 'brazier' });
      } else if (variant === 3) {
        // Multi-part Dark-Fantasy Cypress / Pine Tree (wood trunk + roots + 3 foliage crowns)
        const treeGroup = new THREE.Group();
        treeGroup.position.set(sx, 0, sz);

        const rootMound = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.15, 0.35, 8), grassMat);
        rootMound.position.y = 0.175;
        rootMound.receiveShadow = true;
        treeGroup.add(rootMound);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 2.6, 8), woodMat);
        trunk.position.y = 1.3;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        treeGroup.add(trunk);

        const canopyRadii = [1.55, 1.22, 0.84];
        const canopyHeights = [2.1, 1.8, 1.45];
        const canopyY = [2.55, 3.7, 4.7];
        for (let tier = 0; tier < 3; tier++) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(canopyRadii[tier], canopyHeights[tier], 9),
            treeFoliageMat
          );
          cone.position.y = canopyY[tier];
          cone.rotation.y = tier * 0.65 + k;
          cone.castShadow = true;
          cone.receiveShadow = true;
          treeGroup.add(cone);
        }

        ringGroup.add(treeGroup);
        obstacles.push({ x: sx, z: sz, radius: 0.92, kind: 'tree' });
      } else {
        // Multi-part Craggy Rock Outcrop Cluster
        const rockGroup = new THREE.Group();
        rockGroup.position.set(sx, 0, sz);

        const mainRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), rockMat);
        mainRock.position.set(0, 0.72, 0);
        mainRock.scale.set(1.15, 1.35, 0.95);
        mainRock.rotation.set(0.2, sectorAngle, 0.15);
        mainRock.castShadow = true;
        mainRock.receiveShadow = true;
        rockGroup.add(mainRock);

        const sideRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), rockMat);
        sideRock.position.set(0.68, 0.42, 0.38);
        sideRock.rotation.set(-0.3, k * 0.9, 0.2);
        sideRock.castShadow = true;
        sideRock.receiveShadow = true;
        rockGroup.add(sideRock);

        const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), grassMat);
        mossCap.position.set(-0.48, 0.3, -0.35);
        mossCap.scale.set(1.2, 0.55, 1.1);
        mossCap.receiveShadow = true;
        rockGroup.add(mossCap);

        ringGroup.add(rockGroup);
        obstacles.push({ x: sx, z: sz, radius: 1.08, kind: 'rock' });
      }
    }

    // Subtle secondary lantern/cairn marker near outer ring rim on diagonal sectors
    if (outerEdge > BASE_ARENA_RADIUS + 1.0) {
      const capRing = new THREE.Mesh(
        new THREE.RingGeometry(outerEdge - 0.14, outerEdge + 0.14, 64),
        new THREE.MeshBasicMaterial({
          color: 0x3b3545,
          transparent: true,
          opacity: 0.25,
          side: THREE.DoubleSide,
        })
      );
      capRing.rotation.x = -Math.PI / 2;
      capRing.position.y = 0.015;
      ringGroup.add(capRing);
    }

    // 4. Environmental Hazard Zones in newly revealed territory (2 Burning Ember Pits + 2 Spike Traps per ring)
    const hazardRadiusDist = innerEdge + RADIUS_STEP_PER_WAVE * 0.55;
    for (let q = 0; q < 4; q++) {
      const hRouteIdx = q * 2 + (waveIndex % 2);
      const hAngle = (hRouteIdx / routeCount) * Math.PI * 2;
      const hx = Math.cos(hAngle) * hazardRadiusDist;
      const hz = Math.sin(hAngle) * hazardRadiusDist;
      const hazardType = (q + waveIndex) % 2 === 0 ? 'embers' : 'spikes';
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

        // Rising ember sparks inside pit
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
        torchLights.push({
          light: emberLight,
          baseIntensity: 2.3,
          phase: waveIndex * 2.1 + q * 1.45,
        });

        hazards.push({
          id: `w${waveIndex}_h${q}`,
          type: 'embers',
          x: hx,
          z: hz,
          radius: 1.82,
          wave: waveIndex,
          ringRef: null,
          light: emberLight,
          pitSparkGeo,
          sparkSeeds,
          triggerFlash: 0,
        });
      } else {
        // Iron Spike Trap Pad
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

        hazards.push({
          id: `w${waveIndex}_h${q}`,
          type: 'spikes',
          x: hx,
          z: hz,
          radius: 1.66,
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
    };
    for (const h of hazards) {
      if (h.wave === waveIndex && !h.ringRef) {
        h.ringRef = ringRecord;
      }
    }

    expansionRingsGroup.add(ringGroup);
    expansionRings.push(ringRecord);
  }

  function updateAtmosphereForRadius(radius, waveNum) {
    const d = Math.max(baseShadowD, radius + 4);
    moonLight.shadow.camera.left = -d;
    moonLight.shadow.camera.right = d;
    moonLight.shadow.camera.top = d;
    moonLight.shadow.camera.bottom = -d;
    moonLight.shadow.camera.far = Math.max(110, radius * 2.5 + 30);
    moonLight.shadow.camera.updateProjectionMatrix();

    // Slightly ease exponential fog as arena widens so distant outer ruins remain legible
    scene.fog.density = Math.max(0.012, BASE_FOG_DENSITY - (waveNum - 1) * 0.0024);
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
      defaultFloorMesh.visible = true;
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

  function setWaveExpansion(waveNum) {
    const clampedWave = Math.max(1, Math.floor(waveNum));

    if (clampedWave <= 1) {
      const didReset = currentExpandedWave > 1 || targetVisualRadius !== BASE_ARENA_RADIUS;
      while (expansionRingsGroup.children.length > 0) {
        expansionRingsGroup.remove(expansionRingsGroup.children[0]);
      }
      expansionRings.length = 0;
      hazards.length = 0;

      obstacles.length = 0;
      for (const o of baseObstacles) obstacles.push({ ...o });

      torchLights.length = 0;
      for (const tl of baseTorchLights) torchLights.push(tl);

      currentExpandedWave = 1;
      currentVisualRadius = BASE_ARENA_RADIUS;
      targetVisualRadius = BASE_ARENA_RADIUS;
      arenaObj.arenaRadius = BASE_ARENA_RADIUS - 0.85;

      rebuildPerimeterWalls(BASE_ARENA_RADIUS);
      syncFloorAndAbyssScales(BASE_ARENA_RADIUS);
      updateAtmosphereForRadius(BASE_ARENA_RADIUS, 1);
      return didReset;
    }

    if (clampedWave <= currentExpandedWave) {
      return false;
    }

    for (let w = currentExpandedWave + 1; w <= clampedWave; w++) {
      buildExpansionRing(w);
    }

    currentExpandedWave = clampedWave;
    targetVisualRadius = BASE_ARENA_RADIUS + (clampedWave - 1) * RADIUS_STEP_PER_WAVE;
    rebuildPerimeterWalls(targetVisualRadius);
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

  function setBonfireZoneActive(inZone, isResting) {
    bonfireZonePulse = isResting ? 2 : inZone ? 1 : 0;
  }

  function update(elapsed, dt) {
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
      arenaObj.arenaRadius = currentVisualRadius - 0.85;
      syncFloorAndAbyssScales(currentVisualRadius);
      syncPerimeterWallPositions(currentVisualRadius);
    }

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

  const arenaObj = {
    root,
    arenaRadius: BASE_ARENA_RADIUS - 0.85,
    baseRadius: BASE_ARENA_RADIUS,
    radiusStepPerWave: RADIUS_STEP_PER_WAVE,
    fullMapRadius: FULL_MAP_RADIUS,
    obstacles,
    hazards,
    bonfirePos,
    bonfireRestRadius: 3.1,
    getVisualRadius: () => currentVisualRadius,
    getWaveRadius: (wave = currentExpandedWave) =>
      BASE_ARENA_RADIUS + (Math.max(1, wave) - 1) * RADIUS_STEP_PER_WAVE - 0.85,
    getCurrentWaveExpansion: () => currentExpandedWave,
    setWaveExpansion,
    setWorldShapeModel,
    setBiomeTexture,
    resetWorldAsset,
    triggerHazardVisual,
    setBonfireZoneActive,
    update,
  };

  return arenaObj;
}
