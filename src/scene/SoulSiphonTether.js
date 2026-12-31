import * as THREE from '../engine/index.js';

function createSiphonBeadTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(130, 246, 255, 0.95)');
    grad.addColorStop(0.65, 'rgba(72, 168, 255, 0.35)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SIPHON_VERT = /* glsl */ `
  attribute float aT;
  attribute float aSide;
  varying float vT;
  varying float vSide;

  void main() {
    vT = aT;
    vSide = aSide;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SIPHON_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uBoost;
  uniform float uOpacity;
  varying float vT;
  varying float vSide;

  void main() {
    float edgeDist = abs(vSide);
    float core = pow(max(0.0, 1.0 - edgeDist), 2.4);
    float outer = pow(max(0.0, 1.0 - edgeDist), 1.15);

    // Directional waves flowing from Enemy (vT = 0) -> Weapon Blade (vT = 1)
    float streamWave = 0.5 + 0.5 * sin(vT * 22.0 - uTime * 26.0);
    float fineWave = 0.5 + 0.5 * sin(vT * 42.0 - uTime * 38.0);

    // Primary luminous siphon packet traveling from enemy to blade
    float packetHead = clamp(uProgress * 1.35, 0.0, 1.15);
    float packetPulse = exp(-pow((vT - packetHead) * 6.5, 2.0));

    // Taper smoothly at endpoints while keeping weapon-tip charge bright
    float endFade = smoothstep(0.0, 0.10, vT) * smoothstep(1.0, 0.90, vT);
    float intensity = (core * (0.65 + 0.55 * streamWave) + outer * 0.28 * fineWave + core * packetPulse * 1.15) * endFade * uBoost;

    vec3 enemyHue = vec3(0.45, 0.42, 1.0);
    vec3 bladeHue = vec3(0.42, 0.96, 1.0);
    vec3 col = mix(enemyHue, bladeHue, smoothstep(0.08, 0.92, vT));
    col = mix(col, vec3(0.95, 1.0, 1.0), clamp(core * (0.45 + packetPulse * 0.65), 0.0, 1.0));

    float alpha = clamp(intensity * uOpacity, 0.0, 1.0);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col * (1.2 + packetPulse * 0.6), alpha);
  }
`;

export function createSoulSiphonTether(scene) {
  const MAX_TETHERS = 4;
  const SEGMENTS = 24;
  const BEADS_PER_TETHER = 12;
  const beadTex = createSiphonBeadTexture();

  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _p2 = new THREE.Vector3();
  const _bladePos = new THREE.Vector3();
  const _tangent = new THREE.Vector3();
  const _sideA = new THREE.Vector3();
  const _sideB = new THREE.Vector3();
  const _camDir = new THREE.Vector3();
  const _pt = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  function evalQuadBezier(p0, p1, p2, t, out) {
    const omt = 1 - t;
    out.set(
      omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x,
      omt * omt * p0.y + 2 * omt * t * p1.y + t * t * p2.y,
      omt * omt * p0.z + 2 * omt * t * p1.z + t * t * p2.z
    );
    return out;
  }

  function createTetherSlot() {
    // 2 crossed ribbons per segment => (SEGMENTS + 1) * 4 vertices
    const vertCount = (SEGMENTS + 1) * 4;
    const positions = new Float32Array(vertCount * 3);
    const aT = new Float32Array(vertCount);
    const aSide = new Float32Array(vertCount);
    const indices = [];

    for (let ribbon = 0; ribbon < 2; ribbon++) {
      const baseOffset = ribbon * (SEGMENTS + 1) * 2;
      for (let i = 0; i <= SEGMENTS; i++) {
        const t = i / SEGMENTS;
        const vIdx = baseOffset + i * 2;
        aT[vIdx] = t;
        aT[vIdx + 1] = t;
        aSide[vIdx] = -1;
        aSide[vIdx + 1] = 1;
        if (i < SEGMENTS) {
          const a = vIdx;
          const b = vIdx + 1;
          const c = vIdx + 2;
          const d = vIdx + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ribbonGeo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    ribbonGeo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    ribbonGeo.setIndex(indices);

    const ribbonMat = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uBoost: { value: 1 },
        uOpacity: { value: 0 },
      },
      vertexShader: SIPHON_VERT,
      fragmentShader: SIPHON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.visible = false;
    ribbonMesh.renderOrder = 6;
    scene.add(ribbonMesh);

    // Traveling glowing siphon beads moving along the curve into the weapon blade
    const beadPositions = new Float32Array(BEADS_PER_TETHER * 3);
    const beadGeo = new THREE.BufferGeometry();
    beadGeo.setAttribute('position', new THREE.BufferAttribute(beadPositions, 3));
    const beadMat = new THREE.PointsMaterial({
      map: beadTex,
      color: 0x8ef5ff,
      size: 0.24,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beadPoints = new THREE.Points(beadGeo, beadMat);
    beadPoints.frustumCulled = false;
    beadPoints.visible = false;
    beadPoints.renderOrder = 7;
    scene.add(beadPoints);

    // Blade absorption arrival flare sprite
    const flareMat = new THREE.SpriteMaterial({
      map: beadTex,
      color: 0x9cf7ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bladeFlare = new THREE.Sprite(flareMat);
    bladeFlare.scale.setScalar(0.55);
    bladeFlare.visible = false;
    bladeFlare.renderOrder = 8;
    scene.add(bladeFlare);

    return {
      active: false,
      age: 0,
      duration: 0.5,
      enemy: null,
      lastEnemyPos: new THREE.Vector3(),
      enemyHeight: 1.1,
      arcSideSign: 1,
      arcHeight: 0.85,
      boost: 1.0,
      ribbonGeo,
      ribbonMat,
      ribbonMesh,
      positions,
      beadGeo,
      beadMat,
      beadPoints,
      beadPositions,
      bladeFlare,
      flareMat,
    };
  }

  const slots = [];
  for (let i = 0; i < MAX_TETHERS; i++) {
    slots.push(createTetherSlot());
  }
  let slotCursor = 0;

  function writeRibbonVertices(slot, p0, p1, p2, halfWidth, elapsed) {
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS;
      evalQuadBezier(p0, p1, p2, t, _pt);

      // Add subtle energetic sinusoidal flutter in the middle of the tether
      const envelope = Math.sin(t * Math.PI);
      const wave = Math.sin(t * 14.0 - elapsed * 24.0) * 0.065 * envelope;

      // Tangent along Bezier: 2*(1-t)*(p1-p0) + 2*t*(p2-p1)
      const omt = 1 - t;
      _tangent.set(
        2 * omt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
        2 * omt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
        2 * omt * (p1.z - p0.z) + 2 * t * (p2.z - p1.z)
      );
      if (_tangent.lengthSq() < 0.0001) {
        _tangent.set(0, 0, 1);
      } else {
        _tangent.normalize();
      }

      _sideA.crossVectors(_tangent, _up);
      if (_sideA.lengthSq() < 0.0001) {
        _sideA.set(1, 0, 0);
      } else {
        _sideA.normalize();
      }
      _sideB.crossVectors(_tangent, _sideA).normalize();

      _pt.addScaledVector(_sideA, wave);
      const w = halfWidth * (0.45 + 0.75 * envelope);

      // Ribbon 0 (horizontal)
      const idx0 = i * 2 * 3;
      slot.positions[idx0] = _pt.x - _sideA.x * w;
      slot.positions[idx0 + 1] = _pt.y - _sideA.y * w;
      slot.positions[idx0 + 2] = _pt.z - _sideA.z * w;
      slot.positions[idx0 + 3] = _pt.x + _sideA.x * w;
      slot.positions[idx0 + 4] = _pt.y + _sideA.y * w;
      slot.positions[idx0 + 5] = _pt.z + _sideA.z * w;

      // Ribbon 1 (perpendicular vertical-ish)
      const idx1 = ((SEGMENTS + 1) * 2 + i * 2) * 3;
      slot.positions[idx1] = _pt.x - _sideB.x * w;
      slot.positions[idx1 + 1] = _pt.y - _sideB.y * w;
      slot.positions[idx1 + 2] = _pt.z - _sideB.z * w;
      slot.positions[idx1 + 3] = _pt.x + _sideB.x * w;
      slot.positions[idx1 + 4] = _pt.y + _sideB.y * w;
      slot.positions[idx1 + 5] = _pt.z + _sideB.z * w;
    }
    slot.ribbonGeo.attributes.position.needsUpdate = true;
  }

  let lastSpawnMs = 0;

  function spawn({ enemy = null, enemyOrigin = null, enemyScale = 1, isCombo = false, isBoss = false } = {}) {
    const nowMs = performance.now();
    let activeCount = 0;
    for (let i = 0; i < MAX_TETHERS; i++) {
      if (slots[i].active) activeCount++;
    }
    if (activeCount >= 2 && nowMs - lastSpawnMs < 85 && !isBoss) {
      return;
    }
    lastSpawnMs = nowMs;

    let slot = slots.find((s) => !s.active);
    if (!slot) {
      slot = slots[slotCursor];
      slotCursor = (slotCursor + 1) % MAX_TETHERS;
    }

    slot.active = true;
    slot.age = 0;
    slot.duration = isCombo ? 0.52 : 0.44;
    slot.enemy = enemy;
    slot.enemyHeight = 1.08 * (enemyScale || 1);
    if (enemy?.root?.position) {
      slot.lastEnemyPos.copy(enemy.root.position);
    } else if (enemyOrigin) {
      slot.lastEnemyPos.copy(enemyOrigin);
    } else {
      slot.lastEnemyPos.set(0, 0, 0);
    }
    slot.arcSideSign = Math.random() < 0.5 ? 1 : -1;
    slot.arcHeight = 0.68 + Math.random() * 0.42;
    slot.boost = (isCombo ? 1.25 : 1.0) * (isBoss ? 1.15 : 1.0);
    slot.ribbonMesh.visible = true;
    slot.beadPoints.visible = true;
    slot.bladeFlare.visible = true;
  }

  function update(dt, elapsed, getBladeWorldPos) {
    let anyActive = false;
    for (let i = 0; i < MAX_TETHERS; i++) {
      if (slots[i].active) {
        anyActive = true;
        break;
      }
    }
    if (!anyActive) return;

    if (typeof getBladeWorldPos === 'function') {
      getBladeWorldPos(_bladePos);
    } else {
      _bladePos.set(0, 1.1, 0);
    }

    for (let i = 0; i < MAX_TETHERS; i++) {
      const slot = slots[i];
      if (!slot.active) continue;

      slot.age += dt;
      const p = Math.min(1, slot.age / slot.duration);
      if (p >= 1) {
        slot.active = false;
        slot.ribbonMesh.visible = false;
        slot.beadPoints.visible = false;
        slot.bladeFlare.visible = false;
        continue;
      }

      if (slot.enemy?.root?.position && slot.enemy.state !== 'dead') {
        slot.lastEnemyPos.copy(slot.enemy.root.position);
      }

      _p0.set(
        slot.lastEnemyPos.x,
        slot.lastEnemyPos.y + slot.enemyHeight,
        slot.lastEnemyPos.z
      );
      _p2.copy(_bladePos);

      // Compute graceful arched control point curving up and slightly sideways
      _camDir.subVectors(_p2, _p0);
      const dist = Math.max(0.25, _camDir.length());
      _camDir.divideScalar(dist);
      _sideA.crossVectors(_camDir, _up);
      if (_sideA.lengthSq() < 0.001) _sideA.set(1, 0, 0);
      else _sideA.normalize();

      _p1
        .addVectors(_p0, _p2)
        .multiplyScalar(0.5)
        .addScaledVector(_up, slot.arcHeight + Math.min(0.65, dist * 0.14))
        .addScaledVector(_sideA, slot.arcSideSign * Math.min(0.6, dist * 0.16));

      const fadeIn = THREE.MathUtils.smoothstep(p, 0.0, 0.14);
      const fadeOut = 1.0 - THREE.MathUtils.smoothstep(p, 0.62, 1.0);
      const opacity = fadeIn * fadeOut;
      const halfWidth = 0.095 * (slot.boost > 1.1 ? 1.2 : 1.0) * (0.75 + 0.25 * (1 - p));

      writeRibbonVertices(slot, _p0, _p1, _p2, halfWidth, elapsed);

      slot.ribbonMat.uniforms.uProgress.value = p;
      slot.ribbonMat.uniforms.uTime.value = elapsed;
      slot.ribbonMat.uniforms.uBoost.value = slot.boost;
      slot.ribbonMat.uniforms.uOpacity.value = opacity * 0.95;

      // Update traveling beads siphoning into the blade
      for (let b = 0; b < BEADS_PER_TETHER; b++) {
        const phase = b / BEADS_PER_TETHER;
        const bt = Math.min(1, Math.max(0, p * 1.32 - phase * 0.36));
        evalQuadBezier(_p0, _p1, _p2, bt, _pt);
        const env = Math.sin(bt * Math.PI);
        const spiral = elapsed * 14.0 + b * 1.4;
        slot.beadPositions[b * 3] = _pt.x + Math.cos(spiral) * 0.06 * env;
        slot.beadPositions[b * 3 + 1] = _pt.y + Math.sin(spiral) * 0.06 * env;
        slot.beadPositions[b * 3 + 2] = _pt.z;
      }
      slot.beadGeo.attributes.position.needsUpdate = true;
      slot.beadMat.opacity = opacity * 0.92;
      slot.beadMat.size = (0.20 + 0.08 * Math.sin(p * Math.PI)) * (slot.boost > 1.1 ? 1.15 : 1.0);

      // Blade arrival flare pulses as energy arrives into the weapon
      const bladeArrival = THREE.MathUtils.smoothstep(p, 0.28, 0.72) * fadeOut;
      slot.bladeFlare.position.copy(_p2);
      slot.bladeFlare.scale.setScalar(0.38 + bladeArrival * 0.42 * slot.boost);
      slot.flareMat.opacity = bladeArrival * 0.85;
    }
  }

  function setWarmupState(active) {
    const slot = slots[0];
    if (!slot) return;
    if (active) {
      _p0.set(0, 1.1, 2.0);
      _p1.set(0.3, 1.9, 1.0);
      _p2.set(0, 1.1, 0.0);
      writeRibbonVertices(slot, _p0, _p1, _p2, 0.08, 0);
      slot.ribbonMesh.visible = true;
      slot.ribbonMat.uniforms.uProgress.value = 0.5;
      slot.ribbonMat.uniforms.uOpacity.value = 0.05;
      slot.beadPoints.visible = true;
      slot.beadMat.opacity = 0.05;
      slot.bladeFlare.visible = true;
      slot.flareMat.opacity = 0.05;
    } else {
      clear();
    }
  }

  function clear() {
    for (let i = 0; i < MAX_TETHERS; i++) {
      const slot = slots[i];
      slot.active = false;
      slot.ribbonMesh.visible = false;
      slot.ribbonMat.uniforms.uOpacity.value = 0;
      slot.beadPoints.visible = false;
      slot.beadMat.opacity = 0;
      slot.bladeFlare.visible = false;
      slot.flareMat.opacity = 0;
    }
  }

  return {
    spawn,
    update,
    setWarmupState,
    clear,
  };
}
