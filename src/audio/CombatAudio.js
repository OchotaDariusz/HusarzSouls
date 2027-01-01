import { bossSound, footfallSound, guardSound, impactSound, warningSound } from './CombatMix.js';
import { createThornwatchAmbience } from './ThornwatchAmbience.js';
import { createSoundBank } from './SoundBank.js';
import { createVfxEventBudget } from '../systems/VfxBudget.js';

export function createCombatAudio(vfxBudget = null) {
  const audioBudget = vfxBudget || createVfxEventBudget();
  let ctx = null;
  let masterGain = null;
  let spatialGain = null;
  let roadAmbience = null;
  let samples = null;
  let maleKnight = false;

  function setKnightVoice(variant) {
    samples?.fadeVocal();
    maleKnight = variant === 'male';
  }

  function playPlayerDeath() {
    if (maleKnight && !muted && samples) samples.play('maleDeath', 0.77);
  }
  let fireLoop = null;
  let firePanner = null;
  let stepDistance = 0;
  let windGain = null;
  let windSource = null;
  let muted = true;
  let initialized = false;

  const windEmitters = [];
  const fireEmitters = [];
  const npcAudioStates = new Map();
  let globalNpcVoiceCooldown = 0;
  let groanTimer = 2.6;
  let sharedCrackleNoiseBuf = null;

  // Adaptive 4-Layer Music State
  let musicBus = null;
  let musicExploreGain = null;
  let musicCombatGain = null;
  let musicBossGain = null;
  let musicPhase2Gain = null;
  let musicStepAccum = 0;
  let musicStepIndex = 0;
  let musicIntensity = { explore: 1, combat: 0, boss: 0, phase2: 0 };

  function ensureContext() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.42;
    masterGain.connect(ctx.destination);

    spatialGain = ctx.createGain();
    spatialGain.gain.value = 0;
    spatialGain.connect(masterGain);
    roadAmbience = createThornwatchAmbience(ctx, spatialGain);

    initAdaptiveMusicBus();

    initialized = true;
    startAmbientWind();
    initSpatialEmitters();

    samples = createSoundBank(ctx, masterGain, createSpatialPanner);
    samples.ready.then(() => {
      // Retain the directional gusts but crossfade out the synthesized wind bed.
      if (samples.loop('wind', roadAmbience.wind, 0.14)) {
        windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.18);
        windSource.stop(ctx.currentTime + 1);
      }
      firePanner = createSpatialPanner(2.1, 21, 1.55);
      fireLoop = samples.loop('fire', firePanner, 0);
    });
  }

  function initAdaptiveMusicBus() {
    if (!ctx || musicBus) return;
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.24;
    musicBus.connect(masterGain);

    musicExploreGain = ctx.createGain();
    musicExploreGain.gain.value = 0.42;
    musicExploreGain.connect(musicBus);

    musicCombatGain = ctx.createGain();
    musicCombatGain.gain.value = 0.0;
    musicCombatGain.connect(musicBus);

    musicBossGain = ctx.createGain();
    musicBossGain.gain.value = 0.0;
    musicBossGain.connect(musicBus);

    musicPhase2Gain = ctx.createGain();
    musicPhase2Gain.gain.value = 0.0;
    musicPhase2Gain.connect(musicBus);

    // Warm D-minor Gothic drone foundation (D2 + A2) routed into explore layer
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 240;
    droneFilter.connect(musicExploreGain);

    [73.42, 110.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.18 : 0.11;
      osc.connect(g);
      g.connect(droneFilter);
      osc.start();
    });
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
    windGain.connect(roadAmbience.wind);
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

  function playNpcVoiceAmbient(npc, isEntryGreeting = false) {
    if (!ctx || muted || !npc) return;
    const now = ctx.currentTime;
    const id = npc.id || 'halvar';
    if (!audioBudget.tryConsumeSoundEvent('npc', 500)) return;
    if (samples.play(id, isEntryGreeting ? 0.62 : 0.28, 0.97 + Math.random() * 0.06, npc)) return;

    const panner = createSpatialPanner(1.8, 12.5, 1.45);
    setPannerPosition(panner, npc.x || 0, 1.55, npc.z || 0, now);

    // Distinct vocal timbre & formant profile per Sanctuary NPC
    let baseHz = 126;
    let f1Start = 420;
    let f1End = 510;
    let f2Start = 920;
    let f2End = 1040;
    let breathCenter = 1350;
    let breathWeight = 0.08;
    let voiceWeight = 0.14;
    let vibRate = 4.8;
    let vibDepth = 3.0;
    let dur = isEntryGreeting ? 0.98 + Math.random() * 0.22 : 0.72 + Math.random() * 0.2;

    if (id === 'vespera') {
      // Ethereal female alto whisper & crystalline arcane cadence
      baseHz = 248 + Math.random() * 20;
      f1Start = 580;
      f1End = 740;
      f2Start = 1340;
      f2End = 1660;
      breathCenter = 1850;
      breathWeight = 0.145;
      voiceWeight = 0.095;
      vibRate = 5.6;
      vibDepth = 4.2;
      dur = isEntryGreeting ? 1.12 + Math.random() * 0.25 : 0.8 + Math.random() * 0.22;
    } else if (id === 'torin') {
      // Deep elder bass hum & warm anvil-hearth sigh
      baseHz = 92 + Math.random() * 10;
      f1Start = 310;
      f1End = 390;
      f2Start = 680;
      f2End = 760;
      breathCenter = 980;
      breathWeight = 0.07;
      voiceWeight = 0.16;
      vibRate = 4.1;
      vibDepth = 2.4;
      dur = isEntryGreeting ? 1.08 + Math.random() * 0.22 : 0.78 + Math.random() * 0.2;
    } else {
      // Halvar: steady warm forge-armorer baritone murmur
      baseHz = 124 + Math.random() * 14;
      f1Start = 430;
      f1End = 520;
      f2Start = 900;
      f2End = 1020;
      breathCenter = 1280;
      breathWeight = 0.08;
      voiceWeight = 0.145;
    }

    const levelScale = isEntryGreeting ? 1.0 : 0.68;

    // Vibrato LFO for organic human warmth (contrast with rigid hollow groans)
    const vibLfo = ctx.createOscillator();
    vibLfo.type = 'sine';
    vibLfo.frequency.setValueAtTime(vibRate, now);
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(vibDepth, now);
    vibLfo.connect(vibGain);

    // Glottal pitch carriers (warm triangle fundamental + soft fifth/octave harmonic)
    const glottalPrimary = ctx.createOscillator();
    glottalPrimary.type = 'triangle';
    glottalPrimary.frequency.setValueAtTime(baseHz * 0.96, now);
    glottalPrimary.frequency.linearRampToValueAtTime(baseHz * 1.04, now + dur * 0.35);
    glottalPrimary.frequency.linearRampToValueAtTime(baseHz * 0.92, now + dur);
    vibGain.connect(glottalPrimary.frequency);

    const glottalHarmonic = ctx.createOscillator();
    glottalHarmonic.type = 'sine';
    const harmRatio = id === 'vespera' ? 2.0 : 1.5;
    glottalHarmonic.frequency.setValueAtTime(baseHz * harmRatio * 0.97, now);
    glottalHarmonic.frequency.linearRampToValueAtTime(baseHz * harmRatio * 1.03, now + dur * 0.38);
    glottalHarmonic.frequency.linearRampToValueAtTime(baseHz * harmRatio * 0.93, now + dur);

    // Parallel vocal tract vowel formants (F1 + F2)
    const formant1 = ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(f1Start, now);
    formant1.frequency.linearRampToValueAtTime(f1End, now + dur * 0.45);
    formant1.frequency.linearRampToValueAtTime(f1Start * 0.94, now + dur);
    formant1.Q.value = 3.8;

    const formant2 = ctx.createBiquadFilter();
    formant2.type = 'bandpass';
    formant2.frequency.setValueAtTime(f2Start, now);
    formant2.frequency.linearRampToValueAtTime(f2End, now + dur * 0.45);
    formant2.frequency.linearRampToValueAtTime(f2Start * 0.92, now + dur);
    formant2.Q.value = 3.2;

    // Gentle two-syllable prosody envelope ("hum-hmm" / soft whispered cadence)
    const voiceEnv = ctx.createGain();
    voiceEnv.gain.setValueAtTime(0.001, now);
    voiceEnv.gain.linearRampToValueAtTime(voiceWeight * levelScale, now + dur * 0.14);
    voiceEnv.gain.linearRampToValueAtTime(voiceWeight * levelScale * 0.48, now + dur * 0.42);
    voiceEnv.gain.linearRampToValueAtTime(voiceWeight * levelScale * 0.92, now + dur * 0.62);
    voiceEnv.gain.exponentialRampToValueAtTime(0.001, now + dur);

    glottalPrimary.connect(formant1);
    glottalPrimary.connect(formant2);
    glottalHarmonic.connect(formant2);
    formant1.connect(voiceEnv);
    formant2.connect(voiceEnv);
    voiceEnv.connect(panner);

    // Airy sibilant whisper / breath layer modulated in syllable swells
    const whisperSrc = ctx.createBufferSource();
    whisperSrc.buffer = createNoiseBuffer(dur + 0.08);
    const whisperBp = ctx.createBiquadFilter();
    whisperBp.type = 'bandpass';
    whisperBp.frequency.setValueAtTime(breathCenter * 0.88, now);
    whisperBp.frequency.linearRampToValueAtTime(breathCenter * 1.18, now + dur * 0.48);
    whisperBp.frequency.linearRampToValueAtTime(breathCenter * 0.82, now + dur);
    whisperBp.Q.value = id === 'vespera' ? 2.8 : 2.1;

    const whisperEnv = ctx.createGain();
    whisperEnv.gain.setValueAtTime(0.001, now);
    whisperEnv.gain.linearRampToValueAtTime(breathWeight * levelScale, now + dur * 0.12);
    whisperEnv.gain.linearRampToValueAtTime(breathWeight * levelScale * 0.35, now + dur * 0.4);
    whisperEnv.gain.linearRampToValueAtTime(breathWeight * levelScale * 0.95, now + dur * 0.62);
    whisperEnv.gain.exponentialRampToValueAtTime(0.001, now + dur);

    whisperSrc.connect(whisperBp);
    whisperBp.connect(whisperEnv);
    whisperEnv.connect(panner);

    vibLfo.start(now);
    glottalPrimary.start(now);
    glottalHarmonic.start(now);
    whisperSrc.start(now);

    const stopAt = now + dur + 0.04;
    vibLfo.stop(stopAt);
    glottalPrimary.stop(stopAt);
    glottalHarmonic.stop(stopAt);
    whisperSrc.stop(stopAt);

    setTimeout(() => {
      try {
        panner.disconnect();
      } catch (_err) {
        // Ignore cleanup
      }
    }, Math.ceil((dur + 0.25) * 1000));
  }

  function updateSpatialAudio(dt, elapsed, { playerPos, camYaw, arena, enemies = [], paused = false, insideTower = false } = {}) {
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

    roadAmbience.update(arena?.getWorldMap?.() === 'tower', playerPos, insideTower);
    const visualRadius = arena?.getVisualRadius ? arena.getVisualRadius() : arena?.arenaRadius || 34.0;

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
      we.gain.gain.setTargetAtTime(insideTower ? 0 : (0.09 + gust * 0.14) * prox, now, insideTower ? 0.3 : 0.12);
    }

    // 2. Update Pooled Fire Crackle Emitters (Burning Ember Hazard Zones + Central Bonfire)
    const fireCoords = [];
    if (fireLoop && !arena?.bonfirePos) fireLoop.gain.setTargetAtTime(0, now, 0.15);
    if (arena?.bonfirePos) {
      const bx = arena.bonfirePos.x;
      const bz = arena.bonfirePos.z;
      const distSq = (bx - playerPos.x) ** 2 + (bz - playerPos.z) ** 2;
      if (fireLoop) {
        setPannerPosition(firePanner, bx, 0.45, bz, now);
        const proximity = Math.max(0, 1 - Math.sqrt(distSq) / 22);
        fireLoop.gain.setTargetAtTime(0.35 * proximity, now, 0.12);
      } else if (distSq <= 22 * 22) {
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
    if (!insideTower && groanTimer <= 0) {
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

    // 4. Sanctuary NPC Proximity Voice-Like Hums & Whispers
    globalNpcVoiceCooldown = Math.max(0, globalNpcVoiceCooldown - dt);
    if (arena?.npcs && arena.npcs.length > 0) {
      const npcEntries = [];
      for (const npc of arena.npcs) {
        const dx = (npc.x || 0) - playerPos.x;
        const dz = (npc.z || 0) - playerPos.z;
        npcEntries.push({ npc, dist: Math.hypot(dx, dz) });
      }
      npcEntries.sort((a, b) => a.dist - b.dist);

      for (const { npc, dist } of npcEntries) {
        const enterRadius = (npc.interactRadius || 2.95) + 0.65;
        const exitRadius = enterRadius + 0.55;
        let state = npcAudioStates.get(npc.id);
        if (!state) {
          state = { inside: false, cooldown: 0 };
          npcAudioStates.set(npc.id, state);
        }

        if (dist <= enterRadius) {
          if (!state.inside) {
            state.inside = true;
            if (globalNpcVoiceCooldown <= 0) {
              playNpcVoiceAmbient(npc, true);
              globalNpcVoiceCooldown = 0.72;
              state.cooldown = 4.6 + Math.random() * 3.2;
            } else {
              // Stagger slightly behind another NPC who just greeted
              state.cooldown = 0.75 + Math.random() * 0.45;
            }
          } else {
            state.cooldown -= dt;
            if (state.cooldown <= 0 && globalNpcVoiceCooldown <= 0) {
              playNpcVoiceAmbient(npc, false);
              globalNpcVoiceCooldown = 1.45;
              state.cooldown = 4.8 + Math.random() * 3.8;
            }
          }
        } else if (dist > exitRadius && state.inside) {
          state.inside = false;
        }
      }
    }
  }

  function setMuted(nextMuted) {
    muted = nextMuted;
    if (muted) samples?.stopVoices();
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

  function playTowerUnlock() {
    if (!muted) samples?.play('towerUnlock', 0.82);
  }

  function playTowerDoor(entering) {
    if (!muted) samples?.play('towerDoor', entering ? 0.34 : 0.31, entering ? 1 : 0.94);
  }

  function playUiConfirm() {
    if (muted || !ctx || !audioBudget.tryConsumeSoundEvent('confirm', 60)) return;
    const confirm = () => {
      if (!muted && !samples.play('confirm', 0.3)) playSkillSwap();
    };
    // A first click may also be the gesture that resumes the browser's audio context.
    if (ctx.state === 'suspended') ctx.resume().then(confirm).catch(() => {});
    else confirm();
  }

  function playEnemyWindup(enemy) {
    if (muted || !ctx) return;
    const { cue, gain, rate } = warningSound(enemy);
    if (!audioBudget.tryConsumeSoundEvent(cue, 140)) return;
    const position = enemy.root.position;
    if (!samples.play(cue, gain, rate, position)) {
      playSpatialHollowGroan(position.x, 1.4, position.z, 3);
    }
  }

  // Steps follow resolved travel, so walking into a wall cannot generate a running cadence.
  function updateFootsteps(distance, blocking, speed) {
    if (muted || !ctx || distance <= 0.0001) {
      stepDistance = 0;
      return;
    }
    const stride = blocking ? 1.2 : 1.51;
    stepDistance += distance;
    if (stepDistance < stride) return;
    stepDistance %= stride;
    if (!audioBudget.tryConsumeSoundEvent('step', 120)) return;
    const { gain, rate } = footfallSound(speed, blocking);
    samples.play('step', gain, rate);
  }

  function playAttack({ cue, gain, rate, step, sunder }) {
    if (muted || !ctx || !audioBudget.tryConsumeSoundEvent(cue, 40)) return;
    if (maleKnight) {
      const heavy = cue === 'heavy';
      const pitch = Math.max(0.9, Math.min(1.12, Math.sqrt(rate)));
      samples.play(heavy ? 'maleHeavy' : 'maleAttack', gain * (heavy ? 0.65 : 0.5), pitch);
    }
    if (samples.play(cue, gain, rate)) return;
    if (cue === 'dash') playDashStrike();
    else if (cue === 'heavy') playHeavyRelease(sunder);
    else playSwing(step);
  }

  function playSwing(comboStep) {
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

  function playHit(comboStep, heavy, damage) {
    if (muted || !ctx) return;
    if (!audioBudget.tryConsumeSoundEvent('hit', 38)) return;
    const { gain, rate } = impactSound(damage);
    if (samples.play('hit', gain, rate)) return;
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

  function playParryClang(damage) {
    if (muted || !ctx || !masterGain) return;
    if (!audioBudget.tryConsumeSoundEvent('parry', 55)) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const { gain, rate } = guardSound(damage, true);
    if (samples.play('parry', gain, rate)) return;
    const now = ctx.currentTime;
    const pitchJitter = 0.985 + Math.random() * 0.03;

    // 1. Immediate crisp high-frequency steel spark transient (0 - 42ms)
    const sparkNoise = ctx.createBufferSource();
    sparkNoise.buffer = createWhiteNoiseBuffer(0.06);
    const sparkHp = ctx.createBiquadFilter();
    sparkHp.type = 'highpass';
    sparkHp.frequency.setValueAtTime(3600, now);
    const sparkBp = ctx.createBiquadFilter();
    sparkBp.type = 'bandpass';
    sparkBp.frequency.setValueAtTime(5600 * pitchJitter, now);
    sparkBp.Q.setValueAtTime(2.4, now);
    const sparkGain = ctx.createGain();
    sparkGain.gain.setValueAtTime(0.001, now);
    sparkGain.gain.linearRampToValueAtTime(0.68, now + 0.0012);
    sparkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.044);
    sparkNoise.connect(sparkHp);
    sparkHp.connect(sparkBp);
    sparkBp.connect(sparkGain);
    sparkGain.connect(masterGain);
    sparkNoise.start(now);
    sparkNoise.stop(now + 0.055);

    // 2. Crisp FM metallic edge-clash transient ("SHING" bite)
    const fmCarrier = ctx.createOscillator();
    fmCarrier.type = 'sine';
    fmCarrier.frequency.setValueAtTime(4280 * pitchJitter, now);
    fmCarrier.frequency.exponentialRampToValueAtTime(3720 * pitchJitter, now + 0.14);

    const fmMod = ctx.createOscillator();
    fmMod.type = 'sine';
    fmMod.frequency.setValueAtTime(2940 * pitchJitter, now);

    const fmModGain = ctx.createGain();
    fmModGain.gain.setValueAtTime(2600, now);
    fmModGain.gain.exponentialRampToValueAtTime(40, now + 0.095);

    const fmOut = ctx.createGain();
    fmOut.gain.setValueAtTime(0.001, now);
    fmOut.gain.linearRampToValueAtTime(0.28, now + 0.0015);
    fmOut.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    fmMod.connect(fmModGain);
    fmModGain.connect(fmCarrier.frequency);
    fmCarrier.connect(fmOut);
    fmOut.connect(masterGain);
    fmMod.start(now);
    fmCarrier.start(now);
    fmMod.stop(now + 0.17);
    fmCarrier.stop(now + 0.17);

    // 3. Tight tactile guard punch (keeps impact solid without muddying highs)
    const punch = ctx.createOscillator();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(290, now);
    punch.frequency.exponentialRampToValueAtTime(92, now + 0.065);
    const punchGain = ctx.createGain();
    punchGain.gain.setValueAtTime(0.26, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    punch.connect(punchGain);
    punchGain.connect(masterGain);
    punch.start(now);
    punch.stop(now + 0.08);

    // 4. High-frequency crystalline steel clash partials (2.1 kHz - 9.1 kHz)
    const partials = [
      { freq: 2150, type: 'triangle', gain: 0.15, dur: 0.34 },
      { freq: 3180, type: 'sine', gain: 0.24, dur: 0.46 },
      { freq: 4460, type: 'sine', gain: 0.26, dur: 0.54 },
      { freq: 5920, type: 'sine', gain: 0.2, dur: 0.48 },
      { freq: 7480, type: 'sine', gain: 0.14, dur: 0.36 },
      { freq: 9120, type: 'sine', gain: 0.09, dur: 0.22 },
    ];
    for (const p of partials) {
      const f = p.freq * pitchJitter;
      const osc = ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.setValueAtTime(f * 1.045, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, now + 0.035);
      osc.frequency.exponentialRampToValueAtTime(f * 0.985, now + p.dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.0012);
      g.gain.exponentialRampToValueAtTime(0.001, now + p.dur);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }

    // 5. Micro-ricochet blade scrape (+15ms) for double-edge clash realism
    const scrapeAt = now + 0.015;
    const scrapeNoise = ctx.createBufferSource();
    scrapeNoise.buffer = createWhiteNoiseBuffer(0.035);
    const scrapeHp = ctx.createBiquadFilter();
    scrapeHp.type = 'highpass';
    scrapeHp.frequency.setValueAtTime(4800, scrapeAt);
    const scrapeGain = ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.001, scrapeAt);
    scrapeGain.gain.linearRampToValueAtTime(0.24, scrapeAt + 0.001);
    scrapeGain.gain.exponentialRampToValueAtTime(0.001, scrapeAt + 0.028);
    scrapeNoise.connect(scrapeHp);
    scrapeHp.connect(scrapeGain);
    scrapeGain.connect(masterGain);
    scrapeNoise.start(scrapeAt);
    scrapeNoise.stop(scrapeAt + 0.034);

    const scrapeOsc = ctx.createOscillator();
    scrapeOsc.type = 'sine';
    scrapeOsc.frequency.setValueAtTime(5240 * pitchJitter, scrapeAt);
    scrapeOsc.frequency.exponentialRampToValueAtTime(6180 * pitchJitter, scrapeAt + 0.075);
    const scrapeOscGain = ctx.createGain();
    scrapeOscGain.gain.setValueAtTime(0.001, scrapeAt);
    scrapeOscGain.gain.linearRampToValueAtTime(0.14, scrapeAt + 0.0015);
    scrapeOscGain.gain.exponentialRampToValueAtTime(0.001, scrapeAt + 0.14);
    scrapeOsc.connect(scrapeOscGain);
    scrapeOscGain.connect(masterGain);
    scrapeOsc.start(scrapeAt);
    scrapeOsc.stop(scrapeAt + 0.15);
  }

  function playBlock(damage) {
    if (muted || !ctx || !audioBudget.tryConsumeSoundEvent('block', 45)) return;
    const { gain, rate } = guardSound(damage, false);
    if (samples.play('block', gain, rate)) return;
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

  function playRoll(speed) {
    if (muted || !ctx) return;
    if (!audioBudget.tryConsumeSoundEvent('roll', 100)) return;
    if (maleKnight) samples.play('maleRoll', 0.29, Math.sqrt(speed));
    if (samples.play('roll', 0.52 * Math.sqrt(speed), speed)) return;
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

  function playPlayerHurt(damage, { lethal = false, hazard = false } = {}) {
    if (maleKnight ? lethal : hazard) return;
    if (muted || !ctx) return;
    if (!audioBudget.tryConsumeSoundEvent('playerHurt', 65)) return;
    const severity = Math.min(1, damage / 35);
    if (samples.play(maleKnight ? 'maleHurt' : 'hurt', 0.44 + severity * 0.38, 1.08 - severity * 0.18)) return;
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

  function playCriticalHit(damage) {
    if (muted || !ctx) return;
    if (!audioBudget.tryConsumeSoundEvent('crit', 45)) return;
    const { gain, rate } = impactSound(damage, true);
    if (samples.play('critical', gain, rate)) return;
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

  function playBossRise(enemy) {
    if (muted || !ctx) return;
    const { cue, gain, rate } = bossSound(enemy, 'Rise');
    samples.play(cue, gain, rate, enemy.root.position);
  }

  function playEnemyDeath(enemy) {
    if (muted || !ctx) return;
    if (enemy?.assetKey === 'regent') {
      const { cue, gain, rate } = bossSound(enemy, 'Death');
      if (samples.play(cue, gain, rate, enemy.root.position)) return;
    }
    if (!audioBudget.tryConsumeSoundEvent('enemyDeath', 50)) return;
    if (samples.play('death', 0.64, enemy?.isBoss ? 0.73 : enemy?.assetKey === 'elder' ? 1.13 : 1, enemy?.root.position)) return;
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

  function playBossStrike(enemy) {
    if (muted || !ctx) return;
    const sound = bossSound(enemy, 'Strike');
    if (!sound) return;
    const { cue, gain, rate } = sound;
    if (!samples.play(cue, gain, rate, enemy.root.position)) {
      samples.play('heavy', gain, rate, enemy.root.position);
    }
  }

  function playBossPhase2(enemy) {
    if (muted || !ctx) return;
    const sound = enemy && bossSound(enemy, 'Phase');
    if (sound && samples.play(sound.cue, sound.gain, sound.rate, enemy.root.position)) return;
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
    if (!audioBudget.tryConsumeSoundEvent('lock', 80) || samples.play('lock', 0.44)) return;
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
    if (!audioBudget.tryConsumeSoundEvent('shatter', 50)) return;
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
    if (!audioBudget.tryConsumeSoundEvent('hazard', 65)) return;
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

  function playSoulShatter() {
    if (!ctx || muted) return;
    if (!audioBudget.tryConsumeSoundEvent('soulShatter', 60)) return;
    playShatter();
    const now = ctx.currentTime;

    // Deep resonant soul shockwave + ascending astral shimmer chord
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.52);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.45, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(subG);
    subG.connect(masterGain);
    sub.start(now);
    sub.stop(now + 0.56);

    [440, 659.25, 880, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const t0 = now + idx * 0.04;
      osc.frequency.setValueAtTime(freq * 0.92, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, t0 + 0.48);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14 - idx * 0.015, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.58);
    });
  }

  function playSanctuaryPurchase() {
    if (!ctx || muted) return;
    if (!audioBudget.tryConsumeSoundEvent('purchase', 80) || samples.play('purchase', 0.44)) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t0 = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  }

  function playEnchantSuccess() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    [392, 587.33, 880, 1174.66].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t0 = now + idx * 0.05;
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.15, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  }

  function playEnchantFail() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    [220, 164.8].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const t0 = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t0 + 0.22);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(lp);
      lp.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  }

  function playGambleRoll(rarity = 'Common') {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const notes =
      rarity === 'Mythic' || rarity === 'Epic'
        ? [440, 554.37, 659.25, 880, 1108.73]
        : [392, 493.88, 587.33];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const t0 = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.15, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  function playForgeMerge() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    // Heavy anvil hammer clangs + quench hiss
    [0, 0.14].forEach((offset, idx) => {
      const t0 = now + offset;
      const clang = ctx.createOscillator();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(idx === 0 ? 1120 : 1480, t0);
      clang.frequency.exponentialRampToValueAtTime(760, t0 + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.28, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      clang.connect(g);
      g.connect(masterGain);
      clang.start(t0);
      clang.stop(t0 + 0.38);

      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(160, t0);
      thud.frequency.exponentialRampToValueAtTime(48, t0 + 0.22);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.32, t0);
      tg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      thud.connect(tg);
      tg.connect(masterGain);
      thud.start(t0);
      thud.stop(t0 + 0.25);
    });
  }

  function playSafeAreaReset() {
    if (!ctx || muted || !masterGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = [329.63, 493.88, 659.25, 987.77];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      const t0 = now + idx * 0.065;
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.11 / (1 + idx * 0.18), t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.72);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.75);
    });
  }

  function playSkillSwap() {
    if (!ctx || muted || !masterGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = [440, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t0 = now + idx * 0.04;
      osc.frequency.setValueAtTime(freq, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.08, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    });
  }

  function playSkillBuff(kind = 'speedup') {
    if (!ctx || muted || !masterGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const isSpeed = kind === 'speedup';
    const notes = isSpeed ? [392, 523.25, 783.99, 1046.5] : [220, 329.63, 440, 554.37];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = isSpeed ? (idx % 2 === 0 ? 'sine' : 'triangle') : idx === 0 ? 'sawtooth' : 'triangle';
      const t0 = now + idx * (isSpeed ? 0.036 : 0.048);
      osc.frequency.setValueAtTime(freq, t0);
      if (isSpeed) {
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t0 + 0.28);
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(isSpeed ? 0.12 : 0.13, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  function playEstusDrink() {
    if (!ctx || muted || !masterGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!audioBudget.tryConsumeSoundEvent('flask', 100) || samples.play('flask', 0.54)) return;
    const now = ctx.currentTime;
    // Crisp crystalline uncork + warm golden restoration chime
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      const t0 = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t0 + 0.32);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14 / (1 + idx * 0.14), t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.44);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.46);
    });
  }

  function playHeavyChargePulse(progress, isMax = false) {
    if (!ctx || muted || !masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = isMax ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isMax ? 587.33 : 350 + progress * 130, now);
    osc.frequency.exponentialRampToValueAtTime(isMax ? 880.0 : 493.88, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isMax ? 0.15 : 0.065 + progress * 0.09, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function playHeavyRelease(isSunder = false) {
    if (!ctx || muted || !masterGain) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isSunder ? 145 : 115, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + (isSunder ? 0.34 : 0.24));
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(isSunder ? 0.34 : 0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + (isSunder ? 0.36 : 0.26));
    sub.connect(sg);
    sg.connect(masterGain);
    sub.start(now);
    sub.stop(now + 0.38);

    const blade = ctx.createOscillator();
    blade.type = 'sawtooth';
    blade.frequency.setValueAtTime(isSunder ? 420 : 320, now);
    blade.frequency.exponentialRampToValueAtTime(110, now + 0.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 680;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(isSunder ? 0.18 : 0.12, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    blade.connect(filter);
    filter.connect(bg);
    bg.connect(masterGain);
    blade.start(now);
    blade.stop(now + 0.24);
  }

  function playDashStrike() {
    if (!ctx || muted || !masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function playSoulLance() {
    if (!ctx || muted || !masterGain) return;
    if (!audioBudget.tryConsumeSoundEvent('lance', 80) || samples.play('lance', 0.68)) return;
    const now = ctx.currentTime;
    [523.25, 783.99, 1046.5].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(f * 1.15, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.34);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1850;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.13 / (1 + idx * 0.35), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(filter);
      filter.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.38);
    });
  }

  function playEliteDrop() {
    if (!ctx || muted || !masterGain) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const t0 = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.13 / (1 + idx * 0.12), t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.56);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.58);
    });
  }

  // D-minor / Phrygian musical motifs for 16-step adaptive gothic score
  const MUSIC_HARP_NOTES = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 293.66];
  const MUSIC_COMBAT_BASS = [146.83, 146.83, 174.61, 146.83, 130.81, 146.83, 116.54, 130.81];
  const MUSIC_BOSS_BRASS = [73.42, 73.42, 87.31, 82.41, 65.41, 73.42, 58.27, 65.41];
  const MUSIC_PHASE2_LEAD = [587.33, 622.25, 587.33, 440.0, 466.16, 440.0, 349.23, 440.0];

  function scheduleMusicNote(targetGain, freq, type, duration, amp, filterHz = 950) {
    if (!ctx || !targetGain || amp <= 0.002) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterHz;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(g);
    g.connect(targetGain);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function scheduleMusicDrum(targetGain, accent = false) {
    if (!ctx || !targetGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 105 : 78, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(accent ? 0.24 : 0.15, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(targetGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  function updateMusic(
    dt,
    { inCombat = false, bossActive = false, bossPhase2 = false, inSafeArea = false, paused = false, dead = false } = {}
  ) {
    if (!ctx || !musicBus || muted) return;
    if (ctx.state === 'suspended') return;

    const now = ctx.currentTime;
    const busTarget = dead ? 0.04 : paused ? 0.09 : 0.24;
    musicBus.gain.setTargetAtTime(busTarget, now, 0.25);

    const targetExplore = inSafeArea ? 0.52 : bossActive ? 0.16 : inCombat ? 0.26 : 0.44;
    const targetCombat = !inSafeArea && inCombat ? 0.48 : 0.0;
    const targetBoss = !inSafeArea && bossActive ? 0.56 : 0.0;
    const targetPhase2 = !inSafeArea && bossActive && bossPhase2 ? 0.46 : 0.0;

    const lerpRate = Math.min(1, Math.max(0.01, dt * 1.8));
    musicIntensity.explore += (targetExplore - musicIntensity.explore) * lerpRate;
    musicIntensity.combat += (targetCombat - musicIntensity.combat) * lerpRate;
    musicIntensity.boss += (targetBoss - musicIntensity.boss) * lerpRate;
    musicIntensity.phase2 += (targetPhase2 - musicIntensity.phase2) * lerpRate;

    musicExploreGain.gain.setTargetAtTime(musicIntensity.explore, now, 0.18);
    musicCombatGain.gain.setTargetAtTime(musicIntensity.combat, now, 0.18);
    musicBossGain.gain.setTargetAtTime(musicIntensity.boss, now, 0.18);
    musicPhase2Gain.gain.setTargetAtTime(musicIntensity.phase2, now, 0.18);

    if (paused || dead) return;

    // Step tempo quickens subtly from calm 92 BPM -> combat 116 BPM -> boss 132 BPM
    const stepInterval = bossPhase2 ? 0.21 : bossActive ? 0.24 : inCombat ? 0.27 : 0.36;
    musicStepAccum += Math.min(0.1, dt);
    if (musicStepAccum < stepInterval) return;
    musicStepAccum -= stepInterval;

    const step = musicStepIndex % 16;
    const phraseIdx = Math.floor(musicStepIndex / 2) % 8;
    musicStepIndex = (musicStepIndex + 1) % 64;

    // Layer 1: Sanctuary / Exploration plucked lute/harp notes
    if (musicIntensity.explore > 0.08 && step % 2 === 0) {
      scheduleMusicNote(
        musicExploreGain,
        MUSIC_HARP_NOTES[phraseIdx],
        'sine',
        0.58,
        0.11,
        880
      );
    }

    // Layer 2: Combat Tension ostinato & frame drum
    if (musicIntensity.combat > 0.05) {
      if (step % 4 === 0 || step === 10) {
        scheduleMusicDrum(musicCombatGain, step === 0 || step === 8);
      }
      if (step % 2 === 0) {
        scheduleMusicNote(
          musicCombatGain,
          MUSIC_COMBAT_BASS[phraseIdx],
          'triangle',
          0.32,
          0.14,
          620
        );
      }
    }

    // Layer 3: Boss Brass Fifths & Heavy Timpani
    if (musicIntensity.boss > 0.05) {
      if (step % 4 === 0) {
        const root = MUSIC_BOSS_BRASS[phraseIdx];
        scheduleMusicNote(musicBossGain, root, 'sawtooth', 0.65, 0.11, 420);
        scheduleMusicNote(musicBossGain, root * 1.5, 'triangle', 0.6, 0.09, 540);
      }
      if (step % 2 === 0) {
        scheduleMusicDrum(musicBossGain, step % 4 === 0);
      }
    }

    // Layer 4: Boss Phase II Urgent Phrygian Lead
    if (musicIntensity.phase2 > 0.05) {
      scheduleMusicNote(
        musicPhase2Gain,
        MUSIC_PHASE2_LEAD[step % MUSIC_PHASE2_LEAD.length],
        step % 2 === 0 ? 'triangle' : 'sine',
        0.22,
        0.09,
        1350
      );
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    playUiConfirm,
    playTowerUnlock,
    playTowerDoor,
    playEnemyWindup,
    playBossRise,
    playBossStrike,
    updateFootsteps,
    playAttack,
    setTimeScale: scale => samples?.setTimeScale(scale),
    playHit,
    playCriticalHit,
    playShatter,
    playSoulShatter,
    playSkillSwap,
    playSkillBuff,
    playEstusDrink,
    playHeavyChargePulse,
    playSoulLance,
    playEliteDrop,
    playSanctuaryPurchase,
    playEnchantSuccess,
    playEnchantFail,
    playGambleRoll,
    playForgeMerge,
    playBlock,
    playParryClang,
    playRoll,
    playOutOfBreathGrunt,
    playStaminaDepleted,
    playLockOn,
    playRiposteOpen,
    playSoulEchoRetrieve,
    setKnightVoice,
    playPlayerDeath,
    playPlayerHurt,
    playSoulSpecial,
    playBonfireRest,
    playSafeAreaReset,
    playBossPhase2,
    playEnemyDeath,
    playArenaExpand,
    playHazardHit,
    updateSpatialAudio,
    updateMusic,
  };
}
