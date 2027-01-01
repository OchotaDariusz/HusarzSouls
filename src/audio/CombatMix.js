import { AWAKEN_DURATION, DEATH_DURATION, RISE_DURATION } from '../scene/EnemyAnimation.js';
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

// Rendered warnings span a full windup. Strike tails start at the contact frame.
export function bossSound(enemy, event) {
  const profile = bosses[enemy.assetKey];
  if (!enemy.isBoss || !profile) return null;
  if (enemy.assetKey === 'regent') {
    // Each attack has its own recording. Nova is already edited for the shorter windup.
    const nova = enemy.phase2;
    const prefix = nova ? 'regentNova' : 'regent';
    if (event === 'Rise') return { cue: 'regentRise', gain: 0.67, rate: 2.4 / RISE_DURATION };
    if (event === 'Phase') return { cue: 'regentPhase', gain: 0.82, rate: 1.4 / AWAKEN_DURATION };
    // Armor hits the floor at 78% of the collapse. The crown rings out afterwards.
    if (event === 'Death') return { cue: 'regentDeath', gain: 0.83, rate: 0.75 / DEATH_DURATION };
    const warning = event === 'Windup';
    const reference = warning ? (nova ? 0.68 : 0.94) : (nova ? 0.3268 : 0.38);
    const duration = warning ? enemy.windupDuration : enemy.strikeDuration;
    const rate = clamp(reference / (duration || reference), 0.65, 1.6);
    const level = warning ? (nova ? 0.70 : 0.60) : (nova ? 0.90 : 0.76);
    return { cue: prefix + event, rate, gain: Math.min(0.95, level * Math.sqrt(rate)) };
  }
  const giant = enemy.assetKey === 'colossus';
  const cue = (giant ? 'colossus' : 'prelate') + event;
  if (event === 'Phase') return { cue, gain: 0.84, rate: 1 };
  const warning = event === 'Windup';
  const base = warning ? profile.windup : profile.strike;
  const duration = warning ? enemy.windupDuration : enemy.strikeDuration;
  const gain = warning ? (giant ? 0.67 : 0.62) : (giant ? 0.8 : 0.75);
  return { cue, rate: clamp(base / (duration || base), 0.8, 1.5), gain: gain * (enemy.phase2 ? 1.16 : 1) };
}

export function warningSound(enemy) {
  const boss = bossSound(enemy, 'Windup');
  if (boss) return boss;
  const cue = enemy.isBoss ? 'boss' : enemy.assetKey === 'elder' ? 'elder' : 'zombie';
  const normal = enemy.isBoss ? bosses.boss.windup : cue === 'elder' ? 0.82 : 0.6;
  const rate = clamp(normal / (enemy.windupDuration || normal), 0.8, 1.4);
  return { cue, rate, gain: (enemy.isBoss ? 0.82 : 0.62) * Math.sqrt(rate) };
}

export function footfallSound(speed, blocking) {
  const pace = clamp(speed / (blocking ? 3.5 : 5.6), 0.35, 1.5);
  return { gain: (blocking ? 0.19 : 0.27) * pace, rate: 0.73 + 0.27 * pace };
}
