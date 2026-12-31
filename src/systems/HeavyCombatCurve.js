export const HEAVY_SUNDER_THRESHOLD = 0.7;
export const HEAVY_OVERCHARGE_LIMIT = 1.24;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function getHeavyChargeTier(chargeRatio = 0) {
  const r = clamp(chargeRatio, 0, 1.5);
  if (r >= 0.98) return 'overcharged';
  if (r >= HEAVY_SUNDER_THRESHOLD) return 'sunder';
  if (r >= 0.45) return 'cleave';
  return 'windup';
}

/**
 * Non-linear continuous stamina drain rate (stamina/sec) while holding a heavy charge.
 * Low stance tension early, rising sharply past the Sunder Slam threshold.
 */
export function getHeavyChargeDrainRate(chargeRatio = 0, { comboBoost = false } = {}) {
  const r = clamp(chargeRatio, 0, 1);
  const baseTension = 4 + 10 * Math.pow(r, 1.8);
  const sunderSpike =
    r > HEAVY_SUNDER_THRESHOLD
      ? 14 * Math.pow((r - HEAVY_SUNDER_THRESHOLD) / (1 - HEAVY_SUNDER_THRESHOLD), 1.6)
      : 0;
  const discount = comboBoost ? 0.8 : 1.0;
  return Number(((baseTension + sunderSpike) * discount).toFixed(2));
}

/**
 * Non-linear stamina burst spent when releasing a charged heavy strike.
 * Quick taps stay economical; full Sunder Slams carry meaningful stamina commitment.
 */
export function computeHeavyReleaseStaminaCost(
  chargeRatio = 0,
  baseCost = 18,
  { comboBoost = false } = {}
) {
  const r = clamp(chargeRatio, 0, 1);
  const curve = 0.58 + 0.52 * Math.pow(r, 1.45);
  const discount = comboBoost ? 0.86 : 1.0;
  return Math.max(4, Math.round(baseCost * curve * discount));
}

/**
 * Builds scaled strike parameters and post-release stamina recovery delay.
 */
export function computeHeavyReleaseStats(
  chargeRatio = 0,
  baseStrike,
  { exhausted = false, comboBoost = false } = {}
) {
  const r = clamp(chargeRatio, 0, 1);
  const isSunder = r >= HEAVY_SUNDER_THRESHOLD;
  const damageMult =
    (0.82 + r * 0.5) *
    (comboBoost ? 1.06 : 1.0) *
    (exhausted ? (isSunder ? 0.88 : 0.76) : 1.0);
  const staggerMult = (0.88 + r * 0.34) * (exhausted ? 0.84 : 1.0);
  const stunMult = (0.84 + r * 0.44) * (exhausted ? 0.85 : 1.0);
  const releaseStaminaCost = computeHeavyReleaseStaminaCost(r, baseStrike.staminaCost, {
    comboBoost,
  });
  const regenDelay = exhausted ? (isSunder ? 1.15 : 0.9) : isSunder ? 0.62 : 0.36;

  return {
    isSunder,
    exhausted: Boolean(exhausted),
    staggerTier: isSunder ? 'sunder' : 'heavy',
    releaseStaminaCost,
    regenDelay,
    strike: {
      ...baseStrike,
      name: exhausted && !isSunder ? 'FATIGUED HEAVY CLEAVE' : baseStrike.name,
      damage: Math.round(baseStrike.damage * damageMult),
      stunGain: Math.round((baseStrike.stunGain || 28) * stunMult),
      stagger: Number((baseStrike.stagger * staggerMult).toFixed(2)),
      lungeSpeed: Number((baseStrike.lungeSpeed * (exhausted ? 0.78 : 1.0)).toFixed(2)),
      staggerTier: isSunder ? 'sunder' : 'heavy',
      chargeRatio: r,
      isSunder,
      isExhaustedHeavy: Boolean(exhausted),
    },
  };
}

/**
 * Weighted directional screen-shake profile tuned for grounded Souls-like impact.
 */
export function computeHeavyImpactShake({
  isSunder = false,
  isSlamImpact = false,
  chargeRatio = 0,
  hitCount = 1,
  isExhausted = false,
  isStaggerBreak = false,
  isRiposte = false,
} = {}) {
  const r = clamp(chargeRatio, 0, 1);
  const multi = Math.min(Math.max(0, hitCount - 1), 3);

  if (isSlamImpact) {
    return {
      shake: Math.min(0.28, (isSunder ? 0.16 + r * 0.08 : 0.09 + r * 0.05) + (isExhausted ? 0.03 : 0)),
      shakeVertical: Math.min(0.36, isSunder ? 0.24 + r * 0.11 : 0.12 + r * 0.06),
      shakeRoll: Math.min(0.028, (isSunder ? 0.016 + r * 0.008 : 0.008) * (isExhausted ? 1.15 : 1.0)),
      fov: Math.min(1.5, isSunder ? 1.05 + r * 0.35 : 0.55),
      hitstop: isSunder ? 0.032 : 0.018,
      rumbleStrong: isSunder ? 0.42 : 0.22,
      rumbleWeak: isSunder ? 0.28 : 0.14,
      rumbleMs: isSunder ? 105 : 65,
    };
  }

  let shake = (isSunder ? 0.15 + r * 0.08 : 0.09 + r * 0.06) + multi * 0.022;
  let shakeVertical = (isSunder ? 0.18 + r * 0.09 : 0.08 + r * 0.05) + multi * 0.018;
  let shakeRoll = (isSunder ? 0.015 + r * 0.008 : 0.008 + r * 0.005) + multi * 0.002;
  let fov = (isSunder ? 0.85 + r * 0.3 : 0.45 + r * 0.2) + multi * 0.08;
  let hitstop = isSunder ? 0.044 : 0.03;

  if (isStaggerBreak) {
    shake += 0.07;
    shakeVertical += 0.08;
    shakeRoll += 0.007;
    fov += 0.35;
    hitstop = Math.max(hitstop, 0.056);
  }
  if (isRiposte) {
    shake += 0.08;
    shakeVertical += 0.06;
    shakeRoll += 0.008;
    fov += 0.3;
    hitstop = Math.max(hitstop, 0.058);
  }

  return {
    shake: Math.min(0.36, Number(shake.toFixed(4))),
    shakeVertical: Math.min(0.42, Number(shakeVertical.toFixed(4))),
    shakeRoll: Math.min(0.032, Number(shakeRoll.toFixed(4))),
    fov: Math.min(1.6, Number(fov.toFixed(3))),
    hitstop: Math.min(0.06, Number(hitstop.toFixed(4))),
    rumbleStrong: Math.min(0.75, isSunder ? 0.46 : 0.26),
    rumbleWeak: Math.min(0.55, isSunder ? 0.32 : 0.18),
    rumbleMs: isSunder ? 115 : 75,
  };
}
