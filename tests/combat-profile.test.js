import test from 'node:test';
import assert from 'node:assert/strict';
import { combatProfile, incomingFactor, strikePower } from '../src/systems/CombatProfile.js';
import { meter } from '../src/ui/Vitals.js';
import { createArmorySystem } from '../src/systems/ArmorySystem.js';

test('strike preview retains combo scaling and rounds only after heavy bonuses', () => {
  const gear = { weaponDamageBonus: 7, weaponDamageMult: 1, heavyDamageMult: 1.2 };
  assert.equal(strikePower({ step: 1, damage: 14 }, gear, false), 19.25);
  assert.equal(strikePower({ step: 6, damage: 35 }, gear, true), (35 + 7 * 1.45) * 1.2);
});

test('damage and hazard floors apply after multiplicative mitigation', () => {
  assert.equal(incomingFactor(0.25, 0.5), 0.375);
  assert.equal(incomingFactor(0.62, 0.56), 0.28);
  assert.equal(incomingFactor(0.85, 0.56, true), 0.25);
});

test('profile separates worn gear from active buffs and practice recovery', () => {
  const gear = { ...createArmorySystem().getDerivedStats(), moveSpeedMult: 0.9, bonusMaxHp: 30 };
  const player = { maxHp: 150, maxStamina: 100, speedBuffTimer: 2, defenseBuffTimer: 2, soulShatterTimer: 1 };
  const skills = { speedup: { moveMult: 1.4, atkMult: 1.25, staminaMult: 1.5 }, defense: { mitigation: 0.42 } };
  const read = () => Object.fromEntries(combatProfile({ step: 1, damage: 14, range: 2.65 },
    gear, player, skills, true).map(([name, base, worn, final = worn]) => [name, [base, worn, final]]));
  const rows = read();
  for (const row of Object.values(rows)) assert.ok(row.every(Number.isFinite));
  assert.deepEqual(rows['Max vitality'], [120, 150, 150]);
  assert.deepEqual(rows['Run speed'], [1, 0.9, 1.26]);
  assert.equal(rows['Stamina recovery'][2], gear.staminaRegenMult * 1.5 * 2.4);
  assert.equal(rows['Soul gain'][2], gear.soulGainMult * 1.65);
  player.speedBuffTimer = 0;
  assert.deepEqual(read()['Run speed'], [1, 0.9, 0.9]);
});

test('health meters expose equipment maxima and skip unchanged DOM writes', () => {
  const attrs = new Map();
  let writes = 0;
  const track = { getAttribute: key => attrs.get(key), setAttribute(key, value) { writes++; attrs.set(key, value); } };
  const fill = { style: { set transform(value) { writes++; } } };
  const label = {};
  const update = meter(track, fill, null, label, Math.ceil);
  update(103.2, 150);
  assert.equal(label.textContent, '104 / 150');
  assert.equal(attrs.get('aria-valuemax'), '150');
  const first = writes;
  update(103.2, 150);
  assert.equal(writes, first);
  update(-1, 120);
  assert.equal(attrs.get('aria-valuenow'), '0');
  assert.equal(label.textContent, '0 / 120');
});
