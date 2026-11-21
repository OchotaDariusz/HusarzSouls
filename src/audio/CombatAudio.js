export function createCombatAudio() {
  let ctx = null;
  let masterGain = null;
  let windGain = null;
  let windSource = null;
  let muted = true;
  let initialized = false;

  function ensureContext() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.42;
    masterGain.connect(ctx.destination);
    initialized = true;
    startAmbientWind();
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
    filter.frequency.value = 210;
    filter.Q.value = 1.4;

    windGain = ctx.createGain();
    windGain.gain.value = 0.08;

    windSource.connect(filter);
    filter.connect(windGain);
    windGain.connect(masterGain);
    windSource.start();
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

  return {
    unlock,
    setMuted,
    isMuted,
    playSwing,
    playHit,
    playCriticalHit,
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
  };
}
