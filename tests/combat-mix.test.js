import test from 'node:test';
import assert from 'node:assert/strict';
import { COMBO_STRIKES, SPECIAL_STRIKES } from '../src/scene/HusarKnightBuilder.js';
import { computeHeavyReleaseStats } from '../src/systems/HeavyCombatCurve.js';
import { bosses } from '../src/scene/BossProfiles.js';
import { bossSound, attackSound, footfallSound, guardSound, impactSound, warningSound } from '../src/audio/CombatMix.js';
import { effectFiles } from '../src/audio/effectFiles.js';
import { readFile } from 'node:fs/promises';

// Measure the loudest 20 ms of each rendered take, including the original recordings.
async function peakSeconds(path) {
  const wav = await readFile(new URL('../public/assets/audio/' + path, import.meta.url));
  const rate = wav.readUInt32LE(24);
  const window = rate / 50;
  let peak = 0, at = 0;
  for (let i = 0; 44 + 2 * (i + window) <= wav.length; i += window / 2) {
    let energy = 0;
    for (let j = 0; j < window; j++) energy += wav.readInt16LE(44 + 2 * (i + j)) ** 2;
    if (energy > peak) {
      peak = energy;
      at = (i + window / 2) / rate;
    }
  }
  return at;
}

test('every blade take peaks in the attack window at normal and boosted speed', async () => {
  const charged = computeHeavyReleaseStats(1, SPECIAL_STRIKES.heavySunder).strike;
  const fatigued = computeHeavyReleaseStats(0.35, SPECIAL_STRIKES.heavyCleave, { exhausted: true }).strike;
  for (const strike of [...COMBO_STRIKES, ...Object.values(SPECIAL_STRIKES), charged, fatigued]) {
    const dash = strike === SPECIAL_STRIKES.dash;
    for (const speed of [1, 1.22, 1.36]) {
      const duration = strike.duration * (strike.isExhaustedHeavy ? 1.08 : 1) / speed;
      const sound = attackSound(strike, duration, dash);
      for (const file of effectFiles[sound.cue]) {
        const contact = sound.at + await peakSeconds(file) / sound.rate;
        const frame = 1 / 60;
        assert.ok(contact >= duration * strike.hitStart - frame && contact <= duration * strike.hitEnd + frame,
          [strike.name, file, speed, contact, duration * strike.hitStart, duration * strike.hitEnd].join(' '));
      }
    }
  }
});

test('charge, fatigue, damage and guard modulate volume and speed within bounds', () => {
  const slam = SPECIAL_STRIKES.heavySunder;
  const weak = attackSound(computeHeavyReleaseStats(0.2, SPECIAL_STRIKES.heavyCleave).strike, 0.48);
  const full = attackSound(computeHeavyReleaseStats(1, slam).strike, slam.duration);
  const tired = attackSound(computeHeavyReleaseStats(1, slam, { exhausted: true }).strike, slam.duration * 1.08);
  assert.ok(full.gain > weak.gain && full.rate < weak.rate);
  assert.ok(tired.gain < full.gain && tired.rate < full.rate);
  assert.ok(impactSound(60).gain > impactSound(12).gain);
  assert.ok(impactSound(60).rate < impactSound(12).rate);
  assert.ok(impactSound(1000, true).gain < 1);
  assert.ok(guardSound(25, true).gain > guardSound(25, false).gain);
  assert.ok(guardSound(40, false).rate < guardSound(10, false).rate);
});

test('phase two warnings and footsteps respond to real animation timing', () => {
  const boss = warningSound({ isBoss: true, windupDuration: 0.72 });
  const fast = warningSound({ isBoss: true, windupDuration: 0.72 * 0.72 });
  assert.equal(boss.cue, 'boss');
  assert.ok(fast.rate > boss.rate && fast.gain > boss.gain && fast.gain < 1);
  assert.equal(warningSound({ assetKey: 'elder', windupDuration: 0.82 }).rate, 1);
  assert.ok(footfallSound(7, false).rate > footfallSound(5.6, false).rate);
  assert.ok(footfallSound(3.5, true).gain < footfallSound(5.6, false).gain);
});

test('boss warnings fit their animations and impacts follow phase speed', async () => {
  for (const [assetKey, prefix] of [['boss', 'prelate'], ['colossus', 'colossus']]) {
    const { windup, strike } = bosses[assetKey];
    const enemy = { isBoss: true, assetKey, windupDuration: windup, strikeDuration: strike };
    const warning = warningSound(enemy);
    const impact = bossSound(enemy, 'Strike');
    assert.equal(warning.cue, prefix + 'Windup');
    assert.equal(impact.cue, prefix + 'Strike');
    const wav = await readFile(new URL('../public/assets/audio/' + effectFiles[warning.cue][0], import.meta.url));
    const duration = wav.readUInt32LE(40) / wav.readUInt32LE(28);
    assert.equal(duration / warning.rate, windup);
    for (const file of effectFiles[impact.cue]) assert.ok(await peakSeconds(file) <= 0.06, file);
    enemy.phase2 = true;
    enemy.windupDuration *= 0.72;
    enemy.strikeDuration *= 0.86;
    assert.equal(bossSound(enemy, 'Phase').cue, prefix + 'Phase');
    const fast = warningSound(enemy);
    const slam = bossSound(enemy, 'Strike');
    assert.ok(Math.abs(duration / fast.rate - enemy.windupDuration) < 0.001);
    assert.ok(Math.abs(strike / slam.rate - enemy.strikeDuration) < 0.001);
    assert.ok(fast.gain > warning.gain && slam.gain > impact.gain && slam.gain < 1);
  }
});

test('Regent accents match the rise, awakening, floor impact and both attack windows', async () => {
  const e = { assetKey: 'regent', isBoss: true, windupDuration: 0.94, strikeDuration: 0.38 };
  for (const [event, accent] of [['Rise', 2.07], ['Phase', 1.4 * 0.39], ['Death', 0.75 * 0.78]]) {
    const sound = bossSound(e, event);
    assert.equal(sound.cue, 'regent' + event);
    assert.ok(Math.abs(await peakSeconds(effectFiles[sound.cue][0]) / sound.rate - accent) < 0.06);
  }
  for (const prefix of ['regent', 'regentNova']) {
    const warning = warningSound(e);
    const strike = bossSound(e, 'Strike');
    assert.equal(warning.cue, prefix + 'Windup');
    assert.equal(strike.cue, prefix + 'Strike');
    assert.ok(warning.gain < strike.gain && strike.gain < 1);
    for (const file of effectFiles[warning.cue]) {
      const wav = await readFile(new URL('../public/assets/audio/' + file, import.meta.url));
      assert.ok(Math.abs(wav.readUInt32LE(40) / wav.readUInt32LE(28) / warning.rate - e.windupDuration) < 0.001);
    }
    for (const file of effectFiles[strike.cue]) assert.ok(await peakSeconds(file) / strike.rate <= 0.06);
    e.phase2 = true;
    e.strikeDuration = 0.38 * 0.86;
    e.windupDuration = 0.94 * 0.72;
  }
  const normal = bossSound(e, 'Strike');
  e.strikeDuration *= 0.8;
  const fast = bossSound(e, 'Strike');
  assert.ok(fast.rate > normal.rate && fast.gain > normal.gain);
});
