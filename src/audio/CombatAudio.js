export function createCombatAudio() {
  let ctx = null;
  let masterGain = null;
  let spatialGain = null;
  let windGain = null;
  let windSource = null;
  let muted = true;
  let initialized = false;

  const windEmitters = [];
  const fireEmitters = [];
  let groanTimer = 2.6;
  let sharedCrackleNoiseBuf = null;

  function ensureContext() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.42;
    masterGain.connect(ctx.destination);

    spatialGain = ctx.createGain();
    spatialGain.gain.value = 0.88;
    spatialGain.connect(masterGain);

    initialized = true;
    startAmbientWind();
    initSpatialEmitters();
  }

  function createNoiseBuffer(durationSec = 1.5) {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 2.6;
    }
    return buffer;
  }

  function createWhiteNoiseBuffer(durationSec = 0.5) {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function startAmbientWind() {
    if (!ctx || windSource) return;
    const buffer = createNoiseBuffer(3.0);
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 195;
    filter.Q.value = 1.3;

    windGain = ctx.createGain();
    windGain.gain.value = 0.045;

    windSource.connect(filter);
    filter.connect(windGain);
    windGain.connect(masterGain);
    windSource.start();
  }

  function createSpatialPanner(refDistance = 3, maxDistance = 30, rolloffFactor = 1.3) {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloffFactor;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 1;
    panner.connect(spatialGain);
    return panner;
  }

  function setPannerPosition(panner, x, y, z, now) {
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(x, now, 0.045);
      panner.positionY.setTargetAtTime(y, now, 0.045);
      panner.positionZ.setTargetAtTime(z, now, 0.045);
    } else if (panner.setPosition) {
      panner.setPosition(x, y, z);
    }
  }

  function syncAudioListener(pos, camYaw, now) {
    if (!ctx || !ctx.listener) return;
    const listener = ctx.listener;
    const lx = pos.x || 0;
    const ly = 1.45;
    const lz = pos.z || 0;

    // Camera looks along (-sin(camYaw), -0.15, -cos(camYaw))
    const fx = -Math.sin(camYaw);
    const fy = -0.15;
    const fz = -Math.cos(camYaw);
    const fLen = Math.hypot(fx, fy, fz) || 1;

    if (listener.positionX && listener.forwardX) {
      listener.positionX.setTargetAtTime(lx, now, 0.03);
      listener.positionY.setTargetAtTime(ly, now, 0.03);
      listener.positionZ.setTargetAtTime(lz, now, 0.03);
      listener.forwardX.setTargetAtTime(fx / fLen, now, 0.03);
      listener.forwardY.setTargetAtTime(fy / fLen, now, 0.03);
      listener.forwardZ.setTargetAtTime(fz / fLen, now, 0.03);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    } else if (listener.setPosition && listener.setOrientation) {
      listener.setPosition(lx, ly, lz);
      listener.setOrientation(fx / fLen, fy / fLen, fz / fLen, 0, 1, 0);
    }
  }

  function initSpatialEmitters() {
    if (!ctx || windEmitters.length > 0) return;
    sharedCrackleNoiseBuf = createWhiteNoiseBuffer(0.6);

    // 4 Coordinate-Based Spatial Wind Emitters (perimeter gusts & tree groves)
    for (let i = 0; i < 4; i++) {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(2.6 + i * 0.45);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 260 + i * 65;
      filter.Q.value = 1.85;

      const gain = ctx.createGain();
      gain.gain.value = 0.0;

      const panner = createSpatialPanner(4.5, 34, 1.25);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      src.start(ctx.currentTime + i * 0.13);

      windEmitters.push({
        src,
        filter,
        gain,
        panner,
        baseAngle: (i / 4) * Math.PI * 2 + Math.PI / 4,
        phase: i * 1.67,
      });
    }

    // 5 Pooled Coordinate-Based Fire Emitters (Ember Hazards + Central Bonfire)
    for (let i = 0; i < 5; i++) {
      const bedSrc = ctx.createBufferSource();
      bedSrc.buffer = createNoiseBuffer(2.2 + i * 0.3);
      bedSrc.loop = true;

      const bedFilter = ctx.createBiquadFilter();
      bedFilter.type = 'bandpass';
      bedFilter.frequency.value = 280 + i * 35;
      bedFilter.Q.value = 1.1;

      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.0;

      const panner = createSpatialPanner(2.1, 21, 1.55);
      bedSrc.connect(bedFilter);
      bedFilter.connect(bedGain);
      bedGain.connect(panner);
      bedSrc.start(ctx.currentTime + i * 0.09);

      fireEmitters.push({
        panner,
        bedFilter,
        bedGain,
        active: false,
        x: 0,
        y: 0.4,
        z: 0,
        proximity: 0,
        nextCrackleIn: 0.05 + i * 0.04,
      });
    }
  }

  function triggerFireCrackleSnap(panner, proximity, isHearth) {
    if (!ctx || !sharedCrackleNoiseBuf || muted) return;
    const now = ctx.currentTime;
    const dur = 0.016 + Math.random() * 0.028;

    const src = ctx.createBufferSource();
    src.buffer = sharedCrackleNoiseBuf;
    const offset = Math.random() * Math.max(0.05, sharedCrackleNoiseBuf.duration - dur - 0.02);

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2100 + Math.random() * 3400, now);
    hp.Q.value = 1.5 + Math.random() * 1.8;

    const amp = (isHearth ? 0.16 : 0.28) * Math.min(1.2, proximity) * (0.45 + Math.random() * 0.75);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(hp);
    hp.connect(g);
    g.connect(panner);
    src.start(now, offset, dur + 0.005);

    // Occasional low wood-coal pop
    if (Math.random() < 0.28) {
      const pop = ctx.createOscillator();
      pop.type = 'triangle';
      pop.frequency.setValueAtTime(240 + Math.random() * 180, now);
      pop.frequency.exponentialRampToValueAtTime(68, now + 0.032);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(amp * 0.42, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
      pop.connect(pg);
      pg.connect(panner);
      pop.start(now);
      pop.stop(now + 0.038);
    }
  }

  function playSpatialHollowGroan(x, y, z, dist) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const dur = 1.65 + Math.random() * 0.85;

    const panner = createSpatialPanner(5.0, 48, 1.05);
    setPannerPosition(panner, x, y, z, now);

    // Dual detuned vocal cords descending in eerie hollow cadence
    const baseHz = 78 + Math.random() * 34;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(baseHz * 1.12, now);
    oscA.frequency.exponentialRampToValueAtTime(baseHz * 0.72, now + dur);

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(baseHz * 1.51, now);
    oscB.frequency.exponentialRampToValueAtTime(baseHz * 0.96, now + dur);

    // Throat & cavern formant filters
    const formantLow = ctx.createBiquadFilter();
    formantLow.type = 'bandpass';
    formantLow.frequency.setValueAtTime(295 + Math.random() * 90, now);
    formantLow.frequency.linearRampToValueAtTime(210, now + dur);
    formantLow.Q.value = 3.1;

    const formantHigh = ctx.createBiquadFilter();
    formantHigh.type = 'bandpass';
    formantHigh.frequency.setValueAtTime(720 + Math.random() * 180, now);
    formantHigh.frequency.linearRampToValueAtTime(510, now + dur);
    formantHigh.Q.value = 2.4;

    const distScale = Math.max(0.28, Math.min(1.0, 1.0 - (dist - 8) / 42));
    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(0.001, now);
    vGain.gain.linearRampToValueAtTime(0.24 * distScale, now + dur * 0.24);
    vGain.gain.linearRampToValueAtTime(0.16 * distScale, now + dur * 0.58);
    vGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    // Raspy ghostly breath layer
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = createNoiseBuffer(dur + 0.1);
    const breathBp = ctx.createBiquadFilter();
    breathBp.type = 'bandpass';
    breathBp.frequency.setValueAtTime(540, now);
    breathBp.frequency.exponentialRampToValueAtTime(280, now + dur);
    breathBp.Q.value = 2.2;
    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.001, now);
    breathGain.gain.linearRampToValueAtTime(0.12 * distScale, now + dur * 0.28);
    breathGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    oscA.connect(formantLow);
    oscB.connect(formantHigh);
    formantLow.connect(vGain);
    formantHigh.connect(vGain);
    vGain.connect(panner);

    breathSrc.connect(breathBp);
    breathBp.connect(breathGain);
    breathGain.connect(panner);

    oscA.start(now);
    oscB.start(now);
    breathSrc.start(now);
    oscA.stop(now + dur + 0.05);
    oscB.stop(now + dur + 0.05);
    breathSrc.stop(now + dur + 0.05);

    setTimeout(() => {
      try {
        panner.disconnect();
      } catch (_err) {
        // Ignore cleanup
      }
    }, Math.ceil((dur + 0.25) * 1000));
  }

  function updateSpatialAudio(dt, elapsed, { playerPos, camYaw, arena, enemies = [], paused = false } = {}) {
    if (!ctx || !initialized || !playerPos) return;
    const now = ctx.currentTime;

    syncAudioListener(playerPos, camYaw || 0, now);

    if (muted || paused) {
      if (spatialGain) {
        spatialGain.gain.setTargetAtTime(0.0, now, 0.08);
      }
      return;
    }

    if (spatialGain) {
      spatialGain.gain.setTargetAtTime(0.88, now, 0.1);
    }

    const visualRadius = arena?.getVisualRadius ? arena.getVisualRadius() : arena?.arenaRadius || 21.5;

    // 1. Update Coordinate-Based Spatial Wind Emitters (outer rim, gates & tree groves)
    const treeAnchors = [];
    if (arena?.obstacles) {
      for (const obs of arena.obstacles) {
        if (obs.kind === 'tree' || obs.kind === 'gate') {
          const dSq = (obs.x - playerPos.x) ** 2 + (obs.z - playerPos.z) ** 2;
          treeAnchors.push({ x: obs.x, z: obs.z, dSq });
        }
      }
      treeAnchors.sort((a, b) => a.dSq - b.dSq);
    }

    for (let i = 0; i < windEmitters.length; i++) {
      const we = windEmitters[i];
      let wx;
      let wz;
      let wy = 2.0;

      // Anchor first wind emitter to nearest outer tree/archway when expanded, others to perimeter frontier gusts
      if (i === 0 && treeAnchors.length > 0 && treeAnchors[0].dSq < 26 * 26) {
        wx = treeAnchors[0].x;
        wz = treeAnchors[0].z;
        wy = 2.6;
      } else {
        const driftAngle = we.baseAngle + Math.sin(elapsed * 0.14 + we.phase) * 0.22;
        const rimR = visualRadius * 0.92;
        wx = Math.cos(driftAngle) * rimR;
        wz = Math.sin(driftAngle) * rimR;
      }

      setPannerPosition(we.panner, wx, wy, wz, now);
      const dist = Math.hypot(wx - playerPos.x, wz - playerPos.z);
      const prox = Math.max(0.18, Math.min(1.0, 1.0 - (dist - 4) / 28));
      const gust = 0.58 + 0.42 * Math.sin(elapsed * 0.55 + we.phase) * Math.cos(elapsed * 0.29 + i);
      we.filter.frequency.setTargetAtTime(210 + gust * 310 + prox * 120, now, 0.12);
      we.gain.gain.setTargetAtTime((0.09 + gust * 0.14) * prox, now, 0.12);
    }

    // 2. Update Pooled Fire Crackle Emitters (Burning Ember Hazard Zones + Central Bonfire)
    const fireCoords = [];
    if (arena?.bonfirePos) {
      const bx = arena.bonfirePos.x;
      const bz = arena.bonfirePos.z;
      const distSq = (bx - playerPos.x) ** 2 + (bz - playerPos.z) ** 2;
      if (distSq <= 22 * 22) {
        fireCoords.push({ x: bx, y: 0.45, z: bz, distSq, intensity: 0.72, isHearth: true });
      }
    }
    if (arena?.hazards) {
      for (const h of arena.hazards) {
        if (h.type !== 'embers') continue;
        if (h.ringRef && h.ringRef.riseProgress < 0.45) continue;
        const distSq = (h.x - playerPos.x) ** 2 + (h.z - playerPos.z) ** 2;
        if (distSq <= 22 * 22) {
          fireCoords.push({
            x: h.x,
            y: 0.35,
            z: h.z,
            distSq,
            intensity: 1.0 + (h.triggerFlash || 0) * 0.5,
            isHearth: false,
          });
        }
      }
    }
    fireCoords.sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < fireEmitters.length; i++) {
      const fe = fireEmitters[i];
      const target = fireCoords[i];
      if (!target) {
        fe.active = false;
        fe.bedGain.gain.setTargetAtTime(0, now, 0.08);
        continue;
      }

      fe.active = true;
      fe.x = target.x;
      fe.y = target.y;
      fe.z = target.z;
      const dist = Math.sqrt(target.distSq);
      const prox = Math.max(0, Math.min(1.15, 1.0 - (dist - 1.5) / 19.5));
      fe.proximity = prox * target.intensity;

      setPannerPosition(fe.panner, target.x, target.y, target.z, now);
      fe.bedFilter.frequency.setTargetAtTime(240 + Math.sin(elapsed * 4.5 + i) * 65, now, 0.08);
      fe.bedGain.gain.setTargetAtTime((target.isHearth ? 0.085 : 0.145) * fe.proximity, now, 0.08);

      fe.nextCrackleIn -= dt;
      if (fe.nextCrackleIn <= 0 && fe.proximity > 0.04) {
        triggerFireCrackleSnap(fe.panner, fe.proximity, target.isHearth);
        const rateBoost = target.isHearth ? 1.25 : 1.0;
        fe.nextCrackleIn = (0.04 + Math.random() * 0.17) * rateBoost;
      }
    }

    // 3. Periodic Distant Hollow Groans anchored to distant enemy or outer ruin coordinates
    groanTimer -= dt;
    if (groanTimer <= 0) {
      groanTimer = 4.0 + Math.random() * 4.5;
      const groanCandidates = [];

      for (const e of enemies) {
        if (!e || e.state === 'dead') continue;
        const dx = e.root.position.x - playerPos.x;
        const dz = e.root.position.z - playerPos.z;
        const d = Math.hypot(dx, dz);
        if (d >= 7.5 && d <= 40) {
          groanCandidates.push({ x: e.root.position.x, z: e.root.position.z, dist: d });
        }
      }

      if (arena?.obstacles) {
        for (const obs of arena.obstacles) {
          if (obs.kind === 'bonfire') continue;
          const dx = obs.x - playerPos.x;
          const dz = obs.z - playerPos.z;
          const d = Math.hypot(dx, dz);
          if (d >= 11.5 && d <= 42) {
            groanCandidates.push({ x: obs.x, z: obs.z, dist: d });
          }
        }
      }

      if (groanCandidates.length === 0) {
        const randA = Math.random() * Math.PI * 2;
        const rimR = visualRadius * 0.86;
        const gx = Math.cos(randA) * rimR;
        const gz = Math.sin(randA) * rimR;
        const d = Math.hypot(gx - playerPos.x, gz - playerPos.z);
        if (d >= 8) groanCandidates.push({ x: gx, z: gz, dist: d });
      }

      if (groanCandidates.length > 0) {
        const pick = groanCandidates[Math.floor(Math.random() * groanCandidates.length)];
        playSpatialHollowGroan(pick.x, 1.4, pick.z, pick.dist);
      }
    }
  }

  function setMuted(nextMuted) {
    muted = nextMuted;
    if (!muted) {
      ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.04);
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function unlock() {
    if (!initialized && !muted) {
      ensureContext();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function playSwing(comboStep = 1) {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const dur = comboStep === 5 ? 0.34 : 0.18 + comboStep * 0.02;

    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(dur + 0.05);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = comboStep === 5 ? 320 : 680 - comboStep * 65;
    filter.frequency.setValueAtTime(baseFreq * 1.6, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(140, baseFreq * 0.5), now + dur);
    filter.Q.value = 1.8;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28 + comboStep * 0.04, now + dur * 0.28);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Subtle steel ring on higher combo steps
    if (comboStep >= 3) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420 + comboStep * 70, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.08, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(og);
      og.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }

  function playHit(comboStep = 1, heavy = false) {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // Low impact thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startHz = heavy || comboStep === 5 ? 165 : 135 + comboStep * 10;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (comboStep === 5 ? 0.28 : 0.16));

    const g = ctx.createGain();
    g.gain.setValueAtTime(comboStep === 5 ? 0.55 : 0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (comboStep === 5 ? 0.3 : 0.18));

    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.32);

    // Crisp slash crunch
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(0.14);
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(masterGain);
    noise.start(now);
    noise.stop(now + 0.13);
  }

  function playParryClang() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // 1. Sharp steel-on-steel impact transient
    const sparkNoise = ctx.createBufferSource();
    sparkNoise.buffer = createWhiteNoiseBuffer(0.08);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1900, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.45, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    sparkNoise.connect(hp);
    hp.connect(ng);
    ng.connect(masterGain);
    sparkNoise.start(now);
    sparkNoise.stop(now + 0.075);

    // 2. Heavy shield kinetic thud
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(185, now);
    sub.frequency.exponentialRampToValueAtTime(56, now + 0.16);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(now);
    sub.stop(now + 0.18);

    // 3. Inharmonic metallic clang ring-out partials
    const partials = [
      { freq: 685, type: 'square', gain: 0.13, dur: 0.52 },
      { freq: 1140, type: 'triangle', gain: 0.2, dur: 0.64 },
      { freq: 1765, type: 'sine', gain: 0.22, dur: 0.72 },
      { freq: 2510, type: 'sine', gain: 0.15, dur: 0.62 },
      { freq: 3490, type: 'sine', gain: 0.09, dur: 0.45 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq * 1.035, now);
      osc.frequency.exponentialRampToValueAtTime(p.freq * 0.985, now + p.dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, now + p.dur);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }
  }

  function playBlock(isParry = false) {
    if (isParry) {
      playParryClang();
      return;
    }
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const freqs = [410, 620];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.84, now + 0.22);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }

  function playRoll() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // 1. Airy wind-swoosh sweep as the knight lunges into the roll
    const swooshDur = 0.28;
    const swooshSrc = ctx.createBufferSource();
    swooshSrc.buffer = createWhiteNoiseBuffer(swooshDur + 0.04);

    const swooshBp = ctx.createBiquadFilter();
    swooshBp.type = 'bandpass';
    swooshBp.frequency.setValueAtTime(1420, now);
    swooshBp.frequency.exponentialRampToValueAtTime(320, now + swooshDur);
    swooshBp.Q.value = 1.65;

    const swooshGain = ctx.createGain();
    swooshGain.gain.setValueAtTime(0.001, now);
    swooshGain.gain.linearRampToValueAtTime(0.32, now + 0.03);
    swooshGain.gain.exponentialRampToValueAtTime(0.001, now + swooshDur);

    swooshSrc.connect(swooshBp);
    swooshBp.connect(swooshGain);
    swooshGain.connect(masterGain);
    swooshSrc.start(now);
    swooshSrc.stop(now + swooshDur + 0.02);

    // 2. Crisp cloth-rustling / cape-flutter double transient
    const rustleOffsets = [0.0, 0.075];
    rustleOffsets.forEach((offset, idx) => {
      const t0 = now + offset;
      const dur = idx === 0 ? 0.11 : 0.14;
      const rustleSrc = ctx.createBufferSource();
      rustleSrc.buffer = createWhiteNoiseBuffer(dur + 0.02);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(idx === 0 ? 2100 : 2650, t0);

      const peak = ctx.createBiquadFilter();
      peak.type = 'bandpass';
      peak.frequency.setValueAtTime(idx === 0 ? 3400 : 4100, t0);
      peak.frequency.exponentialRampToValueAtTime(2200, t0 + dur);
      peak.Q.value = 1.1;

      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.001, t0);
      rg.gain.linearRampToValueAtTime(idx === 0 ? 0.19 : 0.14, t0 + 0.014);
      rg.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      rustleSrc.connect(hp);
      hp.connect(peak);
      peak.connect(rg);
      rg.connect(masterGain);
      rustleSrc.start(t0);
      rustleSrc.stop(t0 + dur + 0.01);
    });

    // 3. Subtle low body weight shift
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(125, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.14, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(masterGain);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.16);
  }

  function playPlayerHurt() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.connect(lp);
    lp.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function playSoulSpecial() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const chord = [220, 330, 440, 659.25];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * 0.9, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.66);
    });
  }

  function playCriticalHit() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // Deep critical bass punch
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.34);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.62, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(now);
    sub.stop(now + 0.38);

    // Metallic backstab pierce chime harmonics
    const chimeFreqs = [880, 1320, 1980];
    chimeFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 1.08, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.42);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22 / (idx + 1), now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.46);
    });

    // Sharp steel rend transient
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(0.18);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2200, now);
    hp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(masterGain);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  function playEnemyDeath() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.45);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(750, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(lp);
    lp.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  function playBonfireRest() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const notes = [293.66, 440.0, 587.33, 880.0];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t0 = now + idx * 0.08;
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.75);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.78);
    });
  }

  function playBossPhase2() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.85);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(lp);
    lp.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  function playLockOn() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // High-pitched crystalline lock-on ping
    const primary = ctx.createOscillator();
    primary.type = 'sine';
    primary.frequency.setValueAtTime(1520, now);
    primary.frequency.exponentialRampToValueAtTime(2280, now + 0.032);
    primary.frequency.exponentialRampToValueAtTime(2160, now + 0.17);

    const primaryGain = ctx.createGain();
    primaryGain.gain.setValueAtTime(0.001, now);
    primaryGain.gain.linearRampToValueAtTime(0.22, now + 0.008);
    primaryGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    primary.connect(primaryGain);
    primaryGain.connect(masterGain);
    primary.start(now);
    primary.stop(now + 0.19);

    // Bright upper harmonic shimmer
    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(2980, now + 0.012);
    overtone.frequency.exponentialRampToValueAtTime(3420, now + 0.045);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.001, now + 0.012);
    overtoneGain.gain.linearRampToValueAtTime(0.1, now + 0.02);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    overtone.connect(overtoneGain);
    overtoneGain.connect(masterGain);
    overtone.start(now + 0.012);
    overtone.stop(now + 0.15);
  }

  function playRiposteOpen() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    // Deep golden posture-break gong + radiant harmonic chime
    const freqs = [196.0, 587.33, 880.0, 1174.66];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.65);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.28 : 0.14 / idx, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.7);
    });
  }

  function playSoulEchoRetrieve() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const arp = [392.0, 523.25, 659.25, 783.99, 1046.5];
    arp.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      const t0 = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.65);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.68);
    });
  }

  function playOutOfBreathGrunt() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // 1. Low guttural chest/throat grunt filtered through vocal-like formants
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(128, now);
    osc.frequency.exponentialRampToValueAtTime(74, now + 0.34);

    const formant1 = ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(410, now);
    formant1.frequency.exponentialRampToValueAtTime(280, now + 0.34);
    formant1.Q.value = 3.2;

    const formant2 = ctx.createBiquadFilter();
    formant2.type = 'bandpass';
    formant2.frequency.setValueAtTime(980, now);
    formant2.Q.value = 2.6;

    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(0.001, now);
    vGain.gain.linearRampToValueAtTime(0.32, now + 0.035);
    vGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(formant1);
    osc.connect(formant2);
    formant1.connect(vGain);
    formant2.connect(vGain);
    vGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.38);

    // 2. Heavy, raspy exhausted breath exhale
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = createWhiteNoiseBuffer(0.42);
    const breathBp = ctx.createBiquadFilter();
    breathBp.type = 'bandpass';
    breathBp.frequency.setValueAtTime(1180, now);
    breathBp.frequency.exponentialRampToValueAtTime(460, now + 0.38);
    breathBp.Q.value = 1.4;

    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.001, now);
    breathGain.gain.linearRampToValueAtTime(0.28, now + 0.045);
    breathGain.gain.linearRampToValueAtTime(0.16, now + 0.19);
    breathGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    breathSrc.connect(breathBp);
    breathBp.connect(breathGain);
    breathGain.connect(masterGain);
    breathSrc.start(now);
    breathSrc.stop(now + 0.41);
  }

  function playStaminaDepleted() {
    if (muted || !ctx) return;
    playOutOfBreathGrunt();
    const now = ctx.currentTime;

    // Distinct hollow "stamina depleted" double-pulse low warning thud
    [0, 0.11].forEach((offset, idx) => {
      const t0 = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 175 : 132, t0);
      osc.frequency.exponentialRampToValueAtTime(62, t0 + 0.09);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.24, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    });
  }

  function playShatter() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;

    // 1. Sharp crack & cascading crystalline shard bursts
    const burstOffsets = [0.0, 0.032, 0.072, 0.118];
    burstOffsets.forEach((offset, idx) => {
      const t0 = now + offset;
      const dur = 0.085 + idx * 0.02;
      const src = ctx.createBufferSource();
      src.buffer = createWhiteNoiseBuffer(dur + 0.02);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400 + idx * 520, t0);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3800 + idx * 650, t0);
      bp.Q.value = 1.6;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.32 - idx * 0.045, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      src.connect(hp);
      hp.connect(bp);
      bp.connect(g);
      g.connect(masterGain);
      src.start(t0);
      src.stop(t0 + dur + 0.01);
    });

    // 2. High-pitched glassy shard chimes scattering outward
    const shardFreqs = [2280, 3140, 4180, 5360, 2790];
    shardFreqs.forEach((f, idx) => {
      const t0 = now + idx * 0.022;
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.88, t0 + 0.24);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.11 - idx * 0.012, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.27);
    });

    // 3. Crisp posture-break punch beneath the shatter
    const punch = ctx.createOscillator();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(240, now);
    punch.frequency.exponentialRampToValueAtTime(58, now + 0.14);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.28, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    punch.connect(pg);
    pg.connect(masterGain);
    punch.start(now);
    punch.stop(now + 0.16);
  }

  function playArenaExpand() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;

    // 1. Deep subterranean seismic stone rumble
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(68, now);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.95);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    subOsc.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start(now);
    subOsc.stop(now + 1.08);

    // 2. Grinding monolith stone scrape noise burst
    const noiseLen = Math.floor(ctx.sampleRate * 0.72);
    const nBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      const env = Math.sin((i / noiseLen) * Math.PI);
      nData[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = nBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380, now);
    lp.frequency.linearRampToValueAtTime(190, now + 0.72);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    noiseSrc.connect(lp);
    lp.connect(ng);
    ng.connect(masterGain);
    noiseSrc.start(now);

    // 3. Resonant citadel chime announcing newly opened territory
    [220, 330].forEach((freq, idx) => {
      const chime = ctx.createOscillator();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(freq, now + 0.1 + idx * 0.08);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, now + 0.1 + idx * 0.08);
      cg.gain.linearRampToValueAtTime(0.11, now + 0.14 + idx * 0.08);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.88 + idx * 0.08);
      chime.connect(cg);
      cg.connect(masterGain);
      chime.start(now + 0.1 + idx * 0.08);
      chime.stop(now + 0.9 + idx * 0.08);
    });
  }

  function playHazardHit(type = 'embers') {
    if (!ctx || muted) return;
    const now = ctx.currentTime;

    if (type === 'spikes') {
      // Sharp iron spring snap + steel pierce ring
      const snapOsc = ctx.createOscillator();
      snapOsc.type = 'sawtooth';
      snapOsc.frequency.setValueAtTime(520, now);
      snapOsc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.22, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      snapOsc.connect(sg);
      sg.connect(masterGain);
      snapOsc.start(now);
      snapOsc.stop(now + 0.15);

      const clang = ctx.createOscillator();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(1480, now);
      clang.frequency.exponentialRampToValueAtTime(940, now + 0.22);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.16, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      clang.connect(cg);
      cg.connect(masterGain);
      clang.start(now);
      clang.stop(now + 0.25);
    } else {
      // Burning embers scorch/sizzle burst
      const len = Math.floor(ctx.sampleRate * 0.28);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.3);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, now);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      src.start(now);

      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(135, now);
      thump.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.2, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      thump.connect(tg);
      tg.connect(masterGain);
      thump.start(now);
      thump.stop(now + 0.16);
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    playSwing,
    playHit,
    playCriticalHit,
    playShatter,
    playBlock,
    playParryClang,
    playRoll,
    playOutOfBreathGrunt,
    playStaminaDepleted,
    playLockOn,
    playRiposteOpen,
    playSoulEchoRetrieve,
    playPlayerHurt,
    playSoulSpecial,
    playBonfireRest,
    playBossPhase2,
    playEnemyDeath,
    playArenaExpand,
    playHazardHit,
    updateSpatialAudio,
  };
}
