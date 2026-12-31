import * as THREE from '../engine/index.js';
import { tileableFbm } from '../assets/ProceduralTextureGenerator.js';

function basaltTexture() {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / size, v = Math.floor(i / size) / size;
    const strata = tileableFbm(u, v, 5, 23);
    const grain = tileableFbm(u + strata * 0.13, v, 46, 31);
    const shade = 18 + 85 * Math.abs(2 * strata - 1) + 60 * grain;
    pixels.data.fill(shade, 4 * i, 4 * i + 3);
    pixels.data[4 * i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const rock = new THREE.CanvasTexture(canvas);
  rock.wrapS = rock.wrapT = THREE.RepeatWrapping;
  rock.colorSpace = THREE.SRGBColorSpace;
  return rock;
}

// Keep the fractures in world space so the rock stays put as the arena opens.
const fissures = /* glsl */ `
uniform float uHeatTime;
vec2 basaltSeed(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
void getEmission() {
  vec2 p = vPositionW.xz;
  float t = uHeatTime;
  vec2 w = p + 0.35*sin(p.yx*1.7) + 0.09*sin(p*6.4 + p.yx*3.1)
           + 0.034*sin(p.yx*21.0 + p*13.0);
  float bands = sin(w.x*0.49 + w.y*0.26) + sin(w.y*0.72 - w.x*0.22)
              + 0.52*sin(w.x*1.2 + w.y*0.83 + 0.18*sin(t));
  float heat = smoothstep(0.15, 1.65, bands) * smoothstep(3.0, 7.0, length(p));
  vec2 cell = w * 0.93;
  vec2 nearest = vec2(8.0);
  for (int i = -1; i <= 1; ++i) {
    for (int j = -1; j <= 1; ++j) {
      vec2 offset = vec2(float(i),float(j));
      vec2 v = offset + 0.14 + 0.72*basaltSeed(floor(cell)+offset) - fract(cell);
      float d = dot(v,v);
      nearest = vec2(min(nearest.x, d), min(nearest.y, max(d, nearest.x)));
    }
  }
  float edge = nearest.y - nearest.x;
  float pulse = 0.88 + 0.12*sin(t*1.65 + p.x + 0.6*p.y);
  float vein = 1.0 - smoothstep(0.004, 0.025 + 0.062*heat, edge);
  vec3 glow = vec3(0.34,0.008,0.002) * (0.32 + exp(-edge*6.0));
  dEmission = heat * pulse * (glow + vein*vec3(2.4,0.035+0.29*heat*heat,0.005));
}`;

const lavaFalls = /* glsl */ `
uniform float uHeatTime;
void getEmission() {
  float a = atan(vPositionW.z, vPositionW.x);
  float y = vPositionW.y;
  float flow = y*1.1 + uHeatTime*3.6;
  float channel = sin(13.0*a + 1.6*sin(5.0*a)) + 0.38*sin(43.0*a + y*0.06);
  float streaks = sin(181.0*a + 0.6*sin(flow)) + 0.55*sin(371.0*a + flow*0.5)
                + 0.26*sin(792.0*a + sin(flow*2.1));
  float stream = smoothstep(0.95,1.04,channel + 0.13*streaks);
  float core = smoothstep(-1.3,1.9, streaks + 0.3*sin(flow + 31.0*a));
  dEmission = vec3(0.52,0.026,0.002)*exp(-max(0.0,y)*0.46)
            + vec3(0.44,0.016,0.001)*smoothstep(0.54,1.24,channel)
            + stream*vec3(1.5+core,0.03+0.74*core*core,0.009);
}`;

function emissionChunk(shader) {
  return (material, chunks) => {
    material.shaderChunksVersion = '1.57';
    chunks.set('emissivePS', shader);
  };
}

function heatedRock(name, shader, clock, rock) {
  const mat = new THREE.MeshStandardMaterial({
    map: rock, color: 0x99827e, roughness: 0.86, side: THREE.DoubleSide, emissive: 0xffffff,
  });
  mat.pcShaderKey = name;
  mat.pcShaderHook = emissionChunk(shader);
  mat.pcShaderUpdate = (material) => material.setParameter('uHeatTime', clock.value);
  return mat;
}

function roofHeight(x, z) {
  return 15 + Math.sin(x * 0.28 + z * 0.16) * 1.9 + Math.cos(z * 0.39) * 1.35;
}

function buildVault(root, radius, stone, wallMaterial, rand) {
  const ceiling = new THREE.PlaneGeometry(radius * 2, radius * 2, 128, 128);
  ceiling.rotateX(Math.PI / 2);
  const { position, uv } = ceiling.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    position.setXYZ(i, x, roofHeight(x, z) - rand() * 1.7, z);
    uv.setXY(i, x * 0.11, z * 0.11);
  }
  ceiling.computeVertexNormals();
  root.add(new THREE.Mesh(ceiling, stone));

  const wallGeo = new THREE.CylinderGeometry(1, 1, 22, 256, 10, true);
  const wallPos = wallGeo.attributes.position;
  for (let i = 0; i < wallPos.count; i++) {
    const y = wallPos.getY(i) + 10;
    const a = (i % 257) * Math.PI / 128;
    // Close the seam exactly and keep the base outside the collision circle.
    const r = 1.036 + 0.006 * Math.sin(37 * a + y * 0.28) + 0.012 * rand();
    wallPos.setXYZ(i, r * Math.sin(a), y, r * Math.cos(a));
    if (i % 257 === 256) wallPos.setXYZ(i, 0, y, wallPos.getZ(i - 256));
    wallGeo.attributes.uv.setXY(i, a * 16, y * 0.13);
  }
  wallGeo.computeVertexNormals();
  const wall = new THREE.Group();
  wall.add(new THREE.Mesh(wallGeo, wallMaterial));
  // Broken basalt shelves rise between the falls and merge into the vault.
  const pillars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.76, 1, 1, 6), stone, 480);
  const column = new THREE.Object3D();
  for (let i = 0; i < pillars.count; i++) {
    const a = i * Math.PI * 2 / pillars.count;
    const width = 0.009 + 0.024 * rand();
    // Leave the channels below the lava falls open down to the floor.
    const angle = Math.PI / 2 - a;
    const channel = Math.sin(13 * angle + 1.6 * Math.sin(5 * angle)) + 0.38 * Math.sin(43 * angle);
    const height = (1.5 + (0.5 + 0.5 * Math.sin(29 * a)) * 8 + rand() * 5)
      * (1 - 0.98 * THREE.MathUtils.smoothstep(channel, 0.44, 0.9));
    const r = 1.002 + width;
    column.position.set(Math.sin(a) * r, height * 0.49, Math.cos(a) * r);
    column.scale.set(width, height, width);
    column.rotation.y = a;
    column.updateMatrix();
    pillars.setMatrixAt(i, column.matrix);
  }
  wall.add(pillars);
  root.add(wall);
  return wall;
}

function buildDrips(root, radius, stone, rand) {
  const sites = [];
  for (let i = -13; i <= 13; i++) {
    for (let j = -13; j <= 13; j++) {
      const x = 16 * i + 5 + rand() * 7, z = 16 * j + 4 + rand() * 8;
      const r = Math.hypot(x, z);
      if (r < 10 || r > radius - 2) continue;
      sites.push({ x, z, r, tip: 7.2 + rand() * 2.8, phase: rand() * 4, period: 1.8 + rand() * 0.9 });
    }
  }
  const spikeGeo = new THREE.CylinderGeometry(1, 0.035, 1, 6);
  const spikeStone = stone.clone();
  spikeStone.emissive.setHex(0xffffff);
  spikeStone.pcShaderKey = 'caldera-stalactite';
  spikeStone.pcShaderHook = emissionChunk(`
    void getEmission() {
      float heat = pow(1.0 - clamp(vUv0.y, 0.0, 1.0), 9.0);
      dEmission = vec3(1.75, 0.16 * heat, 0.002) * heat;
    }`);
  const spikes = new THREE.InstancedMesh(spikeGeo, spikeStone, sites.length * 4);
  const magma = new THREE.MeshStandardMaterial({ color: 0xff6321, emissive: 0xff5107, emissiveIntensity: 3 });
  const tips = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), magma, sites.length);
  const transform = new THREE.Object3D();
  sites.forEach(({ x, z, tip }, index) => {
    const top = roofHeight(x, z) + 2;
    for (let k = 0; k < 4; k++) {
      const a = k * 2.4 + index;
      const d = k ? 0.8 + rand() * 1.5 : 0;
      const h = (top - tip) * (k ? 0.48 + 0.45 * rand() : 1);
      const w = k ? 0.65 + rand() : 1.5 + rand();
      transform.position.set(x + Math.sin(a) * d, top - h / 2, z + Math.cos(a) * d);
      transform.scale.set(w, h, w * 0.8);
      transform.rotation.y = a;
      transform.updateMatrix();
      spikes.setMatrixAt(index * 4 + k, transform.matrix);
    }
    transform.position.set(x, tip, z);
    transform.scale.set(0.15, 0.36, 0.15);
    transform.updateMatrix();
    tips.setMatrixAt(index, transform.matrix);
  });
  root.add(spikes, tips);

  // Only animate nearby drops. A fixed pool avoids rebuilding merged meshes every frame.
  const dropGeo = new THREE.SphereGeometry(1, 8, 6);
  const splashGeo = new THREE.RingGeometry(0.72, 1, 12);
  const drops = Array.from({ length: 40 }, () => {
    const drop = new THREE.Mesh(dropGeo, magma);
    const splash = new THREE.Mesh(splashGeo, magma);
    drop.name = 'MagmaDrop';
    splash.name = 'MagmaSplash';
    drop.visible = splash.visible = false;
    splash.rotation.x = -Math.PI / 2;
    root.add(drop, splash);
    return { drop, splash };
  });
  return (time, player, boundary) => {
    let used = 0;
    for (const { x, z, r, tip, phase, period } of sites) {
      if (r > boundary || (player.x - x) ** 2 + (player.z - z) ** 2 > 45 ** 2) continue;
      const age = (time + phase) % period;
      const impact = Math.sqrt(tip / 4.905);
      if (age > impact + 0.32) continue;
      const { drop, splash } = drops[used++];
      drop.visible = age < impact;
      drop.position.set(x, tip - 4.905 * age * age, z);
      drop.scale.set(0.105, 0.17 + age * 0.24, 0.105);
      splash.visible = !drop.visible;
      splash.position.set(x, 0.035, z);
      splash.scale.setScalar(0.12 + Math.max(0, age - impact) * 1.9);
      if (used === drops.length) break;
    }
    for (; used < drops.length; used++) {
      drops[used].splash.visible = drops[used].drop.visible = false;
    }
  };
}

export function buildCalderaDepths(radius, baseRadius, waveStep) {
  const root = new THREE.Group();
  root.name = 'CalderaDepths';
  let seed = 8723;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const clock = { value: 0 };
  const rock = basaltTexture();
  const stone = new THREE.MeshStandardMaterial({ map: rock, color: 0xb19c96, roughness: 0.96, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    heatedRock('caldera-floor', fissures, clock, rock)
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const uv = floor.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 58, uv.getY(i) * 58);
  root.add(floor);
  const wall = buildVault(root, radius, stone, heatedRock('caldera-wall', lavaFalls, clock, rock), rand);
  const updateDrips = buildDrips(root, radius, stone, rand);

  const formations = [];
  const distances = [26, 49, baseRadius - 8];
  for (let r = baseRadius + waveStep / 2; r < radius - 14; r += waveStep) distances.push(r);
  for (const [ring, distance] of distances.entries()) {
    const count = 5 + ring;
    for (let i = 0; i < count; i++) {
      let a = (i / count) * Math.PI * 2 + ring * 1.93 + 0.36;
      // The eight radial paths carry the expansion hazards. Keep them clear.
      if (distance > baseRadius) {
        const path = Math.round(a / (Math.PI / 4)) * Math.PI / 4;
        const clearance = 8 / distance;
        if (Math.abs(a - path) < clearance) a = path + (a < path ? -clearance : clearance);
      }
      const size = 6.5 + rand() * 5;
      const x = Math.sin(a) * distance, z = Math.cos(a) * distance;
      const group = new THREE.Group();
      group.position.set(x, size * 0.48, z);
      // The cascade faces local +X in this GLB.
      group.rotation.y = a + Math.PI / 2;
      group.scale.setScalar(size);
      root.add(group);
      formations.push({ group, distance, obstacle: { x, z, radius: size * 0.45, kind: 'rock' } });
    }
  }
  // Tripo export is centred, one unit tall. Reuse its buffers and PBR textures.
  const readyPromise = new Promise((resolve) => {
    new THREE.GLTFLoader().load('./assets/models/volcanic-basalt.glb', ({ scene }) => {
      scene.traverse((node) => {
        if (!node.isMesh) return;
        node.material.emissive.setHex(0xffffff);
        node.material.pcShaderKey = 'caldera-basalt';
        node.material.pcShaderHook = emissionChunk(`
          void getEmission() {
            float lava = smoothstep(0.14, 0.55, dAlbedo.r - dAlbedo.b);
            dEmission = dAlbedo * lava * 2.6;
          }`);
      });
      for (const { group } of formations) group.add(scene.clone());
      resolve(true);
    }, undefined, (error) => {
      console.warn('Could not load volcanic basalt', error);
      // Keep rock collisions visible if a local model is unavailable.
      const boulder = new THREE.DodecahedronGeometry(0.52, 0);
      for (const { group } of formations) group.add(new THREE.Mesh(boulder, stone));
      resolve(false);
    });
  });

  function setRadius(current) {
    wall.scale.set(current, 1, current);
    for (const { group, distance } of formations) group.visible = distance < current;
  }
  return {
    root,
    stone,
    readyPromise,
    setRadius,
    obstaclesBetween: (inner, outer) => formations
      .filter(({ distance }) => distance >= inner && distance < outer)
      .map(({ obstacle }) => obstacle),
    update(time, player, boundary) {
      clock.value = time;
      updateDrips(time, player, boundary);
    },
  };
}
