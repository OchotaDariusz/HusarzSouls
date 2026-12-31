// Combat and the paused ledger share the same rounding boundaries and caps.
const strikeWeights = [0.75, 0.9, 1.05, 1.22, 1.45];
export const CRITICAL_FACTOR = 1.45;
export const SHATTER_FACTOR = 1.65;

export function strikePower(strike, gear, heavy) {
  const weight = strikeWeights[Math.max(0, Math.min(4, strike.step - 1))] || 1;
  return (strike.damage + (gear.weaponDamageBonus || 0) * weight) *
    (gear.weaponDamageMult || 1) * (heavy ? gear.heavyDamageMult || 1 : 1);
}

export function incomingFactor(reduction, aegis, hazard = false) {
  return Math.max(hazard ? 0.25 : 0.28, (1 - reduction) * (1 - aegis));
}

// Each row contains base, equipped and effective totals. Show deltas only in the view.
export function combatProfile(first, gear, player, skills, practiceBoost) {
  const rush = player.speedBuffTimer > 0 && skills.speedup;
  const ward = player.defenseBuffTimer > 0 ? skills.defense.mitigation : 0;
  const shatter = player.soulShatterTimer > 0 ? SHATTER_FACTOR : 1;
  const regen = gear.staminaRegenMult * (rush ? rush.staminaMult : 1) * (practiceBoost ? 2.4 : 1);
  return [
    ['Max vitality', player.maxHp - gear.bonusMaxHp, player.maxHp],
    ['Max stamina', player.maxStamina - gear.bonusMaxStamina, player.maxStamina],
    ['First slash', first.damage, Math.round(strikePower(first, gear, false))],
    ['Attack speed', 1, 1, rush ? rush.atkMult : 1, '%'],
    ['Critical chance', 0, gear.critBonus, undefined, '%'],
    ['Critical damage', CRITICAL_FACTOR, CRITICAL_FACTOR, undefined, '%'],
    ['Heavy power', 1, gear.heavyDamageMult, undefined, '%'],
    ['Stagger', 1, gear.staggerMult, undefined, '%'],
    ['First slash reach', first.range, first.range + gear.reachBonus, undefined, ' m'],
    ['Life per hit', 0, gear.lifestealOnHit],
    ['Damage reduction', 0, gear.armorReduction, 1 - incomingFactor(gear.armorReduction, ward), '%'],
    ['Hazard ward', 0, gear.hazardResist, 1 - incomingFactor(gear.hazardResist, ward, true), '%'],
    ['Run speed', 1, gear.moveSpeedMult, gear.moveSpeedMult * (rush ? rush.moveMult : 1), '%'],
    ['Stamina recovery', 1, gear.staminaRegenMult, regen, '%'],
    ['Magic power', 1, gear.magicPowerMult, undefined, '%'],
    ['Soul gain', 1, gear.soulGainMult, gear.soulGainMult * shatter, '%'],
  ];
}
