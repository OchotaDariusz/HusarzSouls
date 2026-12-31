import { bosses } from '../scene/BossProfiles.js';

// All times are in game seconds. Keep audio pitch within a useful range even under stacked buffs.
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

export function attackSound(strike, duration, dash = false) {
  const speed = strike.duration / duration;
  const charge = strike.chargeRatio ?? 0;
  const weight = strike.isHeavy ? 0.53 + 0.47 * charge : (strike.step - 1) / 4;
  const cue = dash ? 'dash' : strike.isHeavy || strike.step === 5 ? 'heavy' : 'swing';
  const gain = (dash ? 0.66 : 0.48 + 0.4 * weight) * (strike.isExhaustedHeavy ? 0.78 : 1);
  const rate = clamp(speed * (dash ? 1.08 : 1.08 - 0.22 * weight), 0.72, 1.52);

  // The strongest part of each sweep should fall just inside the active hit window.
  // Leave the sound attached to the attack clock until then so an interruption cancels it.
  const peak = { swing: 0.115, heavy: 0.2, dash: 0.085 }[cue];
  const contact = duration * (strike.hitStart + 0.18 * (strike.hitEnd - strike.hitStart));
  return { cue, gain, rate, at: Math.max(0, contact - peak / rate), step: strike.step, sunder: strike.isSunder };
}

export function impactSound(damage, critical = false) {
  const force = clamp((damage - 10) / 60, 0, 1);
  return {
    gain: Math.min(0.96, 0.58 + 0.32 * force + (critical ? 0.12 : 0)),
    rate: 1.06 - 0.25 * force,
  };
}

export function guardSound(damage, parry) {
  const force = clamp(damage / 40, 0, 1);
  return { gain: (parry ? 0.74 : 0.55) + force * 0.21, rate: 1.09 - 0.21 * force };
}

export function warningSound(enemy) {
  const cue = enemy.isBoss ? 'boss' : enemy.assetKey === 'elder' ? 'elder' : 'zombie';
  const normal = enemy.isBoss ? (bosses[enemy.assetKey] || bosses.boss).windup : cue === 'elder' ? 0.82 : 0.6;
  const rate = clamp(normal / (enemy.windupDuration || normal), 0.8, 1.4);
  const pitch = enemy.assetKey === 'colossus' ? 0.76 : 1;
  return { cue, rate: rate * pitch, gain: (enemy.isBoss ? 0.82 : 0.62) * Math.sqrt(rate) };
}

export function footfallSound(speed, blocking) {
  const pace = clamp(speed / (blocking ? 3.5 : 5.6), 0.35, 1.5);
  return { gain: (blocking ? 0.19 : 0.27) * pace, rate: 0.73 + 0.27 * pace };
}
