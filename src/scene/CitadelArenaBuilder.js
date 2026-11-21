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

export function buildCitadelArena(scene) {
  const arenaRadius = 21.5;
  const root = new THREE.Group();
  root.name = 'CitadelArena';

  // Atmospheric Dark-Fantasy Lighting
  scene.background = new THREE.Color(0x0b0c14);
  scene.fog = new THREE.FogExp2(0x0b0c14, 0.026);

  const hemiLight = new THREE.HemisphereLight(0x6b82b8, 0x1c1412, 0.65);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xa6c4ff, 1.55);
  moonLight.position.set(14, 24, -12);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 65;
  const d = 24;
  moonLight.shadow.camera.left = -d;
  moonLight.shadow.camera.right = d;
  moonLight.shadow.camera.top = d;
  moonLight.shadow.camera.bottom = -d;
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
  moonMesh.position.set(34, 48, -36);
  root.add(moonMesh);

  // Ground Courtyard Slab
  const { map: floorMap, bumpMap: floorBump } = createCobblestoneTextures();
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMap,
    bumpMap: floorBump,
    bumpScale: 0.04,
    roughness: 0.86,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(arenaRadius + 1.5, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Outer mist abyss skirt
  const outerAbyss = new THREE.Mesh(
    new THREE.RingGeometry(arenaRadius + 1.4, 75, 48),
    new THREE.MeshBasicMaterial({ color: 0x07070c, side: THREE.DoubleSide })
  );
  outerAbyss.rotation.x = -Math.PI / 2;
  outerAbyss.position.y = -0.15;
  root.add(outerAbyss);

  // Central Ritual / Bonfire Altar Ring
  const stoneTex = createStoneWallTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.88,
    metalness: 0.1,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x26252b,
    roughness: 0.48,
    metalness: 0.82,
  });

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

  // Obstacles list (pillars + central bonfire core for tactical positioning & collision)
  const obstacles = [{ x: bonfirePos.x, z: bonfirePos.z, radius: 0.62 }];
  const torchLights = [{ light: bonfireLight, baseIntensity: 5.2, phase: 0 }];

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

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.38, 8),
        new THREE.MeshBasicMaterial({ color: 0xffaa3b })
      );
      flame.position.set(dirIn.x * 0.7, 2.86, dirIn.z * 0.7);
      pillarGroup.add(flame);

      const tLight = new THREE.PointLight(0xff8433, 3.6, 14, 1.6);
      tLight.position.set(dirIn.x * 0.85, 2.95, dirIn.z * 0.85);
      pillarGroup.add(tLight);
      torchLights.push({ light: tLight, baseIntensity: 3.6, phase: i * 1.37 });
    }

    root.add(pillarGroup);
    obstacles.push({ x: px, z: pz, radius: 0.82 });
  }

  // Perimeter Gothic Battlement Walls & Arches
  const wallSegments = 24;
  for (let i = 0; i < wallSegments; i++) {
    const a = (i / wallSegments) * Math.PI * 2;
    const wx = Math.cos(a) * (arenaRadius + 0.6);
    const wz = Math.sin(a) * (arenaRadius + 0.6);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(5.9, i % 3 === 0 ? 4.4 : 2.8, 1.0),
      stoneMat
    );
    wall.position.set(wx, (i % 3 === 0 ? 4.4 : 2.8) * 0.5, wz);
    wall.rotation.y = -a + Math.PI / 2;
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    // Battlement merlons
    if (i % 2 === 0) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.05), stoneMat);
      merlon.position.set(wx, 3.3, wz);
      merlon.rotation.y = -a + Math.PI / 2;
      root.add(merlon);
    }
  }

  // Drifting Ash Motes Particle System
  const moteCount = 260;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const r = Math.sqrt(Math.random()) * arenaRadius;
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
    for (const item of torchLights) {
      const flicker =
        Math.sin(elapsed * 9.3 + item.phase) * 0.28 +
        Math.sin(elapsed * 17.7 + item.phase * 2.1) * 0.16;
      item.light.intensity = item.baseIntensity + flicker + (bonfireZonePulse === 2 ? 2.4 : 0);
    }

    const baseRingAlpha = bonfireZonePulse === 2 ? 0.78 : bonfireZonePulse === 1 ? 0.52 : 0.22;
    restZoneMat.opacity = baseRingAlpha + Math.sin(elapsed * (bonfireZonePulse === 2 ? 9.0 : 3.2)) * 0.1;

    const posAttr = moteGeo.getAttribute('position');
    for (let i = 0; i < moteCount; i++) {
      let y = posAttr.getY(i) + dt * 0.45;
      let x = posAttr.getX(i) + Math.sin(elapsed * 0.7 + moteSeeds[i]) * dt * 0.25;
      let z = posAttr.getZ(i) + Math.cos(elapsed * 0.6 + moteSeeds[i]) * dt * 0.25;
      if (y > 7.2) y = 0.15;
      posAttr.setXYZ(i, x, y, z);
    }
    posAttr.needsUpdate = true;
  }

  return {
    root,
    arenaRadius: arenaRadius - 0.85,
    obstacles,
    bonfirePos,
    bonfireRestRadius: 3.1,
    setBonfireZoneActive,
    update,
  };
}
