import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../src/engine/index.js';
import {
  HEAVY_SUNDER_THRESHOLD,
  getHeavyChargeTier,
  getHeavyChargeDrainRate,
  computeHeavyReleaseStaminaCost,
  computeHeavyReleaseStats,
  computeHeavyImpactShake,
} from '../src/systems/HeavyCombatCurve.js';
import { SPECIAL_STRIKES } from '../src/scene/HusarKnightBuilder.js';
import { createCultistEnemyManager } from '../src/scene/CultistEnemyManager.js';

async function setupEnemyManager() {
  const prevImage = globalThis.Image;
  const prevDocument = globalThis.document;
  globalThis.Image = class {
    set src(_url) {
      this.onerror();
    }
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ fillRect() {}, beginPath() {}, arc() {}, fill() {} }),
    }),
  };
  try {
    const manager = createCultistEnemyManager(new Scene(), { arenaRadius: 40, obstacles: [] });
    await manager.texturesPromise;
    return manager;
  } finally {
    if (prevImage === undefined) delete globalThis.Image;
    else globalThis.Image = prevImage;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
}

test('Heavy stamina consumption curves scale non-linearly and reward combo boosts', () => {
  const d0 = getHeavyChargeDrainRate(0);
  const dMid = getHeavyChargeDrainRate(0.5);
  const dThresh = getHeavyChargeDrainRate(HEAVY_SUNDER_THRESHOLD);
  const dFull = getHeavyChargeDrainRate(1.0);
  assert.ok(d0 < dMid && dMid < dThresh && dThresh < dFull);
  // Steep spike above Sunder threshold compared to early ramp
  assert.ok(dFull - dThresh > dThresh - d0);
  assert.ok(getHeavyChargeDrainRate(0.9, { comboBoost: true }) < getHeavyChargeDrainRate(0.9));

  const cTap = computeHeavyReleaseStaminaCost(0.1, SPECIAL_STRIKES.heavyCleave.staminaCost);
  const cMid = computeHeavyReleaseStaminaCost(0.55, SPECIAL_STRIKES.heavyCleave.staminaCost);
  const cFull = computeHeavyReleaseStaminaCost(1.0, SPECIAL_STRIKES.heavySunder.staminaCost);
  assert.ok(cTap < cMid && cMid < cFull);
  assert.ok(
    computeHeavyReleaseStaminaCost(1.0, SPECIAL_STRIKES.heavySunder.staminaCost, { comboBoost: true }) <
      cFull
  );

  assert.equal(getHeavyChargeTier(0.1), 'windup');
  assert.equal(getHeavyChargeTier(0.5), 'cleave');
  assert.equal(getHeavyChargeTier(0.8), 'sunder');
  assert.equal(getHeavyChargeTier(1.0), 'overcharged');
});

test('computeHeavyReleaseStats handles heavy/sunder tiers and exhausted stamina recovery delays', () => {
  const heavy = computeHeavyReleaseStats(0.45, SPECIAL_STRIKES.heavyCleave);
  const sunder = computeHeavyReleaseStats(0.9, SPECIAL_STRIKES.heavySunder);
  const exhaustedCleave = computeHeavyReleaseStats(0.45, SPECIAL_STRIKES.heavyCleave, { exhausted: true });
  const exhaustedSunder = computeHeavyReleaseStats(0.9, SPECIAL_STRIKES.heavySunder, { exhausted: true });

  assert.equal(heavy.isSunder, false);
  assert.equal(heavy.staggerTier, 'heavy');
  assert.equal(sunder.isSunder, true);
  assert.equal(sunder.staggerTier, 'sunder');
  assert.ok(sunder.regenDelay > heavy.regenDelay);

  assert.equal(exhaustedCleave.strike.name, 'FATIGUED HEAVY CLEAVE');
  assert.ok(exhaustedCleave.strike.damage < heavy.strike.damage);
  assert.ok(exhaustedCleave.regenDelay > heavy.regenDelay);
  assert.ok(exhaustedSunder.strike.damage < sunder.strike.damage);
  assert.ok(exhaustedSunder.regenDelay > sunder.regenDelay);
});

test('computeHeavyImpactShake delivers weighted vertical slam thump and respects safe caps', () => {
  const cleaveHit = computeHeavyImpactShake({ isSunder: false, chargeRatio: 0.45 });
  const sunderHit = computeHeavyImpactShake({ isSunder: true, chargeRatio: 0.95 });
  const sunderSlam = computeHeavyImpactShake({ isSunder: true, isSlamImpact: true, chargeRatio: 0.95 });
  const multiBreak = computeHeavyImpactShake({
    isSunder: true,
    chargeRatio: 1.0,
    hitCount: 6,
    isStaggerBreak: true,
    isRiposte: true,
  });

  assert.ok(sunderHit.shake > cleaveHit.shake);
  assert.ok(sunderHit.shakeVertical > cleaveHit.shakeVertical);
  assert.ok(sunderHit.shakeRoll > cleaveHit.shakeRoll);
  assert.ok(sunderSlam.shakeVertical > sunderSlam.shake);
  assert.ok(multiBreak.shake <= 0.36);
  assert.ok(multiBreak.shakeVertical <= 0.42);
  assert.ok(multiBreak.shakeRoll <= 0.032);
  assert.ok(multiBreak.hitstop <= 0.06);
});

test('CultistEnemyManager differentiates heavy, sunder, and elite guard-break stagger states', async () => {
  const manager = await setupEnemyManager();
  manager.spawnWave(2);
  const regular = manager.enemies.find((e) => !e.isBoss && !e.isElite);
  const elite = manager.enemies.find((e) => e.isElite && !e.isBoss);
  assert.ok(regular && elite);

  const dir = new Vector3(1, 0, 0);
  const cam = new Vector3(0, 3, 19);

  // Heavy stagger vs Sunder stagger on regular enemy
  manager.applyDamage(regular, 5, dir, 0.65, 20, 'heavy');
  assert.equal(regular.state, 'staggered');
  assert.equal(regular.staggerTier, 'heavy');
  const heavyDur = regular.staggerDuration;
  const heavyKnock = regular.knockVel.length();

  manager.applyDamage(regular, 5, dir, 1.1, 45, 'sunder');
  assert.equal(regular.state, 'staggered');
  assert.equal(regular.staggerTier, 'sunder');
  assert.ok(regular.staggerDuration > heavyDur);
  assert.ok(regular.knockVel.length() > heavyKnock);

  manager.update(0.05, 0.1, new Vector3(), cam, () => {});
  assert.equal(regular.staggerRingMat.color.getHex(), 0xff6a2a);

  // Sunder attacks build mini-boss elite stun gauge into guard_break riposte state
  manager.applyDamage(elite, 10, dir, 1.1, 60, 'sunder');
  assert.equal(elite.riposteVulnerable, false);
  assert.ok(elite.stun >= 60);

  manager.applyDamage(elite, 10, dir, 1.1, 60, 'sunder');
  assert.equal(elite.riposteVulnerable, true);
  assert.equal(elite.staggerTier, 'guard_break');
  assert.equal(elite.justBecameRiposteVulnerable, true);

  manager.update(0.05, 0.15, new Vector3(), cam, () => {});
  assert.equal(elite.staggerRingMat.color.getHex(), 0xffe45e);

  manager.consumeRiposte(elite);
  assert.equal(elite.riposteVulnerable, false);
  assert.equal(elite.staggerTier, 'heavy');
  assert.equal(elite.stun, 0);
});
