// One shared decoder/cache per game context. Keep I/O out of the input and simulation paths.
import { effectFiles } from './effectFiles.js';

// Only these one-shots follow combat slow motion. Menu feedback, NPCs and loops use real time.
const knightVocals = new Set(['maleAttack', 'maleHeavy', 'maleRoll', 'maleHurt', 'maleDeath']);
const combatCues = new Set([
  ...knightVocals,
  'swing', 'heavy', 'hit', 'critical', 'dash', 'parry', 'block', 'lance',
  'prelateWindup', 'prelateStrike', 'prelatePhase',
  'colossusWindup', 'colossusStrike', 'colossusPhase',
  'step', 'roll', 'hurt', 'zombie', 'elder', 'boss', 'death',
]);

async function readBytes(url) {
  // Electron's packaged game uses loadFile. Chromium fetch rejects file: URLs.
  if (globalThis.location?.protocol === 'file:') {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.responseType = 'arraybuffer';
      xhr.onload = () => xhr.response?.byteLength ? resolve(xhr.response) : reject(new Error('Empty file'));
      xhr.onerror = () => reject(new Error('File unavailable'));
      xhr.send();
    });
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.arrayBuffer();
}

export function createSoundBank(ctx, output, spatialPanner, files = effectFiles, read = readBytes) {
  const buffers = new Map();
  const last = new Map();
  const voices = new Map();
  let tempo = 1;
  let animationTempo = 1;
  let vocal = null;

  // A new exertion or pain reaction interrupts the previous breath, never the weapon layer.
  function fadeVocal() {
    if (!vocal) return;
    vocal.volume.gain.setTargetAtTime(0, ctx.currentTime, 0.006);
    vocal.source.stop(ctx.currentTime + 0.03);
    vocal = null;
  }
  const queue = Object.entries(files).flatMap(([cue, paths]) =>
    paths.map((path, take) => ({ cue, path, take }))
  ).sort((a, b) => a.take - b.take);

  async function load() {
    while (queue.length) {
      const { cue, path } = queue.shift();
      try {
        const bytes = await read((import.meta.env?.BASE_URL || './') + 'assets/audio/' + path);
        const buffer = await ctx.decodeAudioData(bytes);
        if (!buffers.has(cue)) buffers.set(cue, []);
        buffers.get(cue).push(buffer);
      } catch (error) {
        console.warn('[SoundBank] Unable to load', path, error.message);
      }
    }
  }
  const ready = Promise.all(Array.from({ length: 4 }, load));

  // Return false only on a cache miss, so existing synthesized effects can play immediately.
  function play(cue, gain, rate = 1, position = null) {
    const takes = buffers.get(cue);
    if (!takes) return false;
    if (voices.size >= 16 || ctx.state !== 'running') return true;
    const previous = last.get(cue) ?? -1;
    const index = (previous + 1 + Math.floor(Math.random() * (takes.length - 1))) % takes.length;
    last.set(cue, index);
    const source = ctx.createBufferSource();
    source.buffer = takes[index];
    // Regent cues contain timed movement accents, so track simulation time exactly.
    const synced = cue.startsWith('regent');
    const combat = synced || combatCues.has(cue);
    source.playbackRate.value = rate * (synced ? animationTempo : combat ? tempo : 1);
    const volume = ctx.createGain();
    volume.gain.value = gain;
    if (knightVocals.has(cue)) {
      fadeVocal();
      vocal = { source, volume };
    }
    const panner = position ? spatialPanner() : null;
    if (panner) {
      const { x, z } = position;
      if (panner.positionX) {
        panner.positionX.value = x;
        panner.positionY.value = 1.4;
        panner.positionZ.value = z;
      } else {
        panner.setPosition(x, 1.4, z);
      }
    }
    source.connect(volume);
    volume.connect(panner || output);
    voices.set(source, combat ? { rate, synced } : null);
    source.onended = () => {
      if (vocal?.source === source) vocal = null;
      voices.delete(source);
      source.disconnect();
      volume.disconnect();
      panner?.disconnect();
    };
    source.start();
    return true;
  }

  function loop(cue, destination, level) {
    const buffer = buffers.get(cue)?.[0];
    if (!buffer) return null;
    const source = ctx.createBufferSource();
    source.loop = true;
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(destination);
    source.start();
    gain.gain.setTargetAtTime(level, ctx.currentTime, 0.25);
    return gain;
  }

  function setTimeScale(scale) {
    // Smooth hit-stop and parry transitions without turning impacts into subsonic noise.
    const next = scale === 0 ? 0 : Math.max(0.6, Math.min(1, Math.sqrt(scale)));
    if (next === tempo && animationTempo === scale) return;
    animationTempo = scale;
    tempo = next;
    for (const [source, voice] of voices) {
      if (!voice) continue;
      const { rate, synced } = voice;
      source.playbackRate.setTargetAtTime(rate * (synced ? animationTempo : tempo), ctx.currentTime, synced ? 0.005 : 0.019);
    }
  }

  function stopCombatVoices() {
    vocal = null;
    for (const [source, voice] of voices) {
      if (!voice) continue;
      source.stop();
      voices.delete(source);
    }
  }

  function stopVoices() {
    vocal = null;
    for (const voice of voices.keys()) voice.stop();
    voices.clear();
  }

  return { ready, play, loop, setTimeScale, stopCombatVoices, stopVoices, fadeVocal };
}
