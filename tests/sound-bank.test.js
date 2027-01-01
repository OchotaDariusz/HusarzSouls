import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSoundBank } from '../src/audio/SoundBank.js';
import { effectFiles } from '../src/audio/effectFiles.js';
import { createThornwatchAmbience, roadFiles, roadMix } from '../src/audio/ThornwatchAmbience.js';

test('every sound has a playable mono PCM file with headroom', async () => {
  const paths = Object.values({ ...effectFiles, ...roadFiles }).flat();
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual([...new Set(paths.map(p => p.split('/')[0]))].sort(),
    ['characters', 'combat', 'enemies', 'npcs', 'ui', 'world']);
  for (const path of paths) {
    const data = await readFile(new URL('../public/assets/audio/' + path, import.meta.url));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF', path);
    assert.equal(data.toString('ascii', 8, 12), 'WAVE', path);
    assert.equal(data.readUInt16LE(20), 1, path);
    assert.equal(data.readUInt16LE(22), 1, path);
    assert.equal(data.readUInt32LE(24), 44100, path);
    assert.equal(data.readUInt16LE(34), 16, path);
    assert.equal(data.toString('ascii', 36, 40), 'data', path);
    assert.equal(data.readUInt32LE(40), data.length - 44, path);
    let peak = 0;
    for (let i = 44; i < data.length; i += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
    assert.ok(peak > 1000 && peak < 32000, path);
  }
});

function audioFixture() {
  const played = [];
  const node = () => ({
    connect(to) { this.to = to; },
    disconnect() { this.to = null; },
  });
  const ctx = {
    state: 'running',
    currentTime: 0,
    decodeAudioData: async bytes => bytes,
    createGain: () => ({ ...node(), gain: { setTargetAtTime(v) { this.value = v; } } }),
    createBufferSource: () => ({
      ...node(), playbackRate: {},
      start() { played.push(this); },
      stop() { this.stopped = true; this.onended?.(); },
    }),
  };
  return { ctx, played, output: node(), panner: { ...node(), positionX: {}, positionY: {}, positionZ: {} } };
}

test('limited concurrent loads, no delayed replay, and fallback on a failed asset', async t => {
  const { ctx, output, played } = audioFixture();
  const warn = t.mock.method(console, 'warn', () => {});
  let pending = 0, peak = 0;
  const bank = createSoundBank(ctx, output, null, { hit: ['a','b','c','d','e'], roll: ['missing'] }, async path => {
    peak = Math.max(peak, ++pending);
    await Promise.resolve();
    pending--;
    if (path.endsWith('missing')) throw Error('missing');
    return path;
  });
  assert.equal(bank.play('hit', 1), false);
  await bank.ready;
  assert.equal(peak, 4);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(bank.play('roll', 1), false);
  assert.equal(bank.loop('missing', output, 1), null);
  assert.equal(played.length, 0);
  assert.equal(bank.play('hit', 1), true);
  assert.equal(played.length, 1);
});

test('one-shots alternate, pan, release slots and stop on mute without restarting loops', async () => {
  const { ctx, output, played, panner } = audioFixture();
  const bank = createSoundBank(ctx, output, () => panner, { boss: ['a','b'], wind: ['wind'] }, async p => p);
  await bank.ready;
  const loop = bank.loop('wind', output, 0.1);
  assert.equal(loop.gain.value, 0.1);
  assert.equal(played[0].loop, true);
  bank.play('boss', 0.7, 1.12, { x: 2, z: -4 });
  assert.equal(played[1].to.to, panner);
  assert.equal(panner.positionZ.value, -4);
  assert.equal(played[1].playbackRate.value, 1.12);
  for (let i = 0; i < 20; i++) assert.equal(bank.play('boss', 1), true);
  assert.equal(played.length, 17);
  for (let i = 2; i < played.length; i++) assert.notEqual(played[i].buffer, played[i - 1].buffer);
  played[1].onended();
  assert.equal(played[1].to, null);
  bank.play('boss', 1);
  assert.equal(played.length, 18);
  bank.stopVoices();
  assert.ok(played.slice(2).every(source => source.stopped));
  assert.ok(!played[0].stopped);
});

test('slow motion, pause and room changes retime or stop combat voices without affecting UI', async () => {
  const { ctx, output, played } = audioFixture();
  const bank = createSoundBank(ctx, output, null, { hit: ['a'], confirm: ['b'] }, async p => p);
  await bank.ready;
  bank.play('hit', 0.8, 1.2);
  bank.play('confirm', 0.5);
  const smooth = function(value, time, smoothing) {
    assert.ok(smoothing > 0);
    this.value = value;
  };
  played[0].playbackRate.setTargetAtTime = smooth;
  bank.setTimeScale(0.08);
  assert.equal(played[0].playbackRate.value, 1.2 * 0.6);
  assert.equal(played[1].playbackRate.value, 1);
  bank.play('hit', 0.7, 0.9);
  assert.equal(played[2].playbackRate.value, 0.9 * 0.6);
  played[2].playbackRate.setTargetAtTime = smooth;
  bank.setTimeScale(0);
  assert.deepEqual(played.map(source => source.playbackRate.value), [0, 1, 0]);
  bank.setTimeScale(1);
  assert.equal(played[0].playbackRate.value, 1.2);
  assert.equal(played[2].playbackRate.value, 0.9);
  bank.stopCombatVoices();
  assert.ok(played[0].stopped && played[2].stopped);
  assert.ok(!played[1].stopped);
});

test('knight vocals interrupt each other without cutting weapon or armor audio', async () => {
  const { ctx, output, played } = audioFixture();
  const files = { maleAttack: ['a'], swing: ['b'], maleHurt: ['c'], roll: ['d'], maleDeath: ['e'] };
  const bank = createSoundBank(ctx, output, null, files, async path => path);
  await bank.ready;
  bank.setTimeScale(0.64);
  bank.play('maleAttack', 0.3, 1.1);
  assert.equal(played[0].playbackRate.value, 1.1 * 0.8);
  bank.play('swing', 0.6);
  bank.play('maleHurt', 0.5);
  assert.ok(played[0].stopped);
  bank.play('roll', 0.4);
  bank.play('maleDeath', 0.7);
  assert.ok(played[2].stopped);
  bank.fadeVocal();
  assert.ok(played[4].stopped);
  assert.ok(!played[1].stopped && !played[3].stopped);
});

test('Thornwatch blends at equal power through the ruins, forest and gate', () => {
  const at = (z, x = 0) => roadMix({ x, z });
  assert.equal(at(0).ruins, 1);
  assert.equal(at(18).ruins, at(18).forest);
  assert.equal(at(40).forest, 1);
  assert.equal(at(72).tower, 1);
  assert.equal(at(72, 36).forest, 1);
  for (let z = -10; z <= 85; z += 0.1) {
    const gains = at(z);
    const power = Object.values(gains).reduce((sum, gain) => sum + gain ** 2, 0);
    assert.ok(Math.abs(power - 1) < 1e-10);
    for (const cue in gains) assert.ok(Math.abs(gains[cue] - at(z + 0.1)[cue]) < 0.012);
  }
});

test('road recordings load once on demand and crossfade back to ordinary wind', async t => {
  const { ctx, output, played } = audioFixture();
  t.mock.method(globalThis, 'fetch', async path => ({ ok: true, arrayBuffer: async () => path }));
  const sound = createThornwatchAmbience(ctx, output);
  sound.update(false, { x: 0, z: 0 });
  assert.equal(fetch.mock.callCount(), 0);
  sound.update(true, { x: 0, z: 0 });
  await new Promise(resolve => setImmediate(resolve));
  for (const [z, cue] of [[0, 'ruins'], [40, 'forest'], [72, 'tower'], [40, 'forest']]) {
    sound.update(true, { x: 0, z });
    assert.equal(sound.wind.gain.value, 0);
    assert.equal(played.length, Object.keys(roadFiles).length);
    for (const source of played) {
      assert.ok(source.loop && source.to.to === output);
      assert.equal(source.to.gain.value, source.buffer.endsWith(roadFiles[cue][0]) ? 0.18 : 0);
    }
  }
  sound.update(false, { x: 0, z: 40 });
  assert.equal(sound.wind.gain.value, 1);
  assert.ok(played.every(source => source.to.gain.value === 0));
});

test('tower threshold reverses the live blend without restarting the loops', async t => {
  const { ctx, output, played } = audioFixture();
  t.mock.method(globalThis, 'fetch', async path => ({ ok: true, arrayBuffer: async () => path }));
  const sound = createThornwatchAmbience(ctx, output);
  const pos = { x: 0, z: 77 };
  sound.update(true, pos);
  await new Promise(resolve => setImmediate(resolve));
  const level = cue => played.find(source => source.buffer.endsWith(roadFiles[cue][0])).to.gain.value;
  const advance = (dt, inside) => {
    ctx.currentTime += dt;
    sound.update(true, pos, inside);
    const power = played.reduce((sum, source) => sum + source.to.gain.value ** 2, 0);
    assert.ok(Math.abs(power - 0.18 ** 2) < 1e-10);
  };
  advance(0, false);
  assert.equal(level('tower'), 0.18);
  advance(0.625, true);
  assert.ok(Math.abs(level('tower') - 0.18 * Math.SQRT1_2) < 1e-8);
  assert.ok(level('chamber') > level('torches') && level('torches') > 0);
  advance(0.625, false);
  assert.equal(level('chamber'), 0);
  advance(1.25, true);
  assert.ok(level('tower') < 1e-8);
  const edgeFire = level('torches');
  pos.z = 80;
  advance(0.1, true);
  assert.ok(level('torches') < edgeFire);
  advance(1.25, false);
  assert.equal(level('tower'), 0.18);
  assert.equal(played.length, 5);
});

test('Regent movement accents track the full simulation slowdown', async () => {
  const { ctx, output, played } = audioFixture();
  const bank = createSoundBank(ctx, output, null, { regentRise: ['rise'] }, async p => p);
  await bank.ready;
  bank.setTimeScale(0.14);
  bank.play('regentRise', 0.67);
  assert.equal(played[0].playbackRate.value, 0.14);
  played[0].playbackRate.setTargetAtTime = function(value) { this.value = value; };
  bank.setTimeScale(0.08);
  assert.equal(played[0].playbackRate.value, 0.08);
  bank.setTimeScale(1);
  assert.equal(played[0].playbackRate.value, 1);
});
