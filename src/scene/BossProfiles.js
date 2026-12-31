// Keep the original "boss" asset key compatible with saved Prelate overrides.
export const bosses = {
  boss: {
    name: 'Arch-Hollow Prelate', height: 3.35, speed: 2.85, range: 2.65,
    windup: 0.72, strike: 0.24, recovery: 0.88, aura: 0x3b0724, shroud: 0x1a0414,
  },
  colossus: {
    name: 'Cinder Colossus', height: 3.8, speed: 2.45, range: 3.05,
    windup: 1.02, strike: 0.36, recovery: 1.18, aura: 0xf45312, shroud: 0x962000,
  },
};

export function bossKeyForWave(wave) {
  return wave % 2 === 0 ? 'boss' : 'colossus';
}

export function bossForTarget(target) {
  if (target === 'enemy:boss') return bosses.boss;
  if (target === 'enemy:colossus') return bosses.colossus;
  return null;
}
