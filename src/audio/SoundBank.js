// One shared decoder/cache per game context. Keep I/O out of the input and simulation paths.
import { effectFiles } from './effectFiles.js';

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
  const voices = new Set();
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
    source.playbackRate.value = rate;
    const volume = ctx.createGain();
    volume.gain.value = gain;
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
    voices.add(source);
    source.onended = () => {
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

  return { ready, play, loop, stopVoices() {
    for (const voice of voices) voice.stop();
    voices.clear();
  } };
}
