import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../src/engine/index.js';
import { SPECIAL_STRIKES } from '../src/scene/HusarKnightBuilder.js';
import { createArmorySystem } from '../src/systems/ArmorySystem.js';
import { createCultistEnemyManager } from '../src/scene/CultistEnemyManager.js';

function withMockLocalStorage(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    return fn();
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

test('SPECIAL_STRIKES exposes dash-strike, heavy cleave, and charged sunder definitions', () => {
  for (const key of ['dash', 'heavyCleave', 'heavySunder']) {
    const s = SPECIAL_STRIKES[key];
    assert.ok(s, `missing SPECIAL_STRIKES.${key}`);
    assert.ok(typeof s.name === 'string' && s.name.length > 0);
    assert.ok(s.damage > 0);
    assert.ok(s.duration > 0);
    assert.ok(s.hitStart >= 0 && s.hitEnd > s.hitStart && s.hitEnd <= 1);
    assert.ok(s.range > 0);
    assert.ok(s.staminaCost > 0);
  }
  assert.equal(SPECIAL_STRIKES.dash.isHeavy, false);
  assert.equal(SPECIAL_STRIKES.heavyCleave.isHeavy, true);
  assert.equal(SPECIAL_STRIKES.heavySunder.isHeavy, true);
  assert.ok(SPECIAL_STRIKES.heavySunder.damage > SPECIAL_STRIKES.heavyCleave.damage);
  assert.ok(SPECIAL_STRIKES.heavyCleave.damage > SPECIAL_STRIKES.dash.damage);
});

test('ArmorySystem.grantEliteDrop returns valid weapon/armor/temper/cache rewards and credits bonusSouls', () => {
  withMockLocalStorage(() => {
    const armory = createArmorySystem();
    const initial = armory.getStateSnapshot();
    const seenKinds = new Set();

    let prevSouls = initial.soulsBalance;
    for (let i = 0; i < 40; i++) {
      const drop = armory.grantEliteDrop({
        wave: 4,
        isBoss: i % 5 === 0,
        affixId: i % 2 === 0 ? 'gilded' : 'crimson',
      });
      assert.ok(drop && typeof drop === 'object');
      assert.ok(['weapon', 'armor', 'temper', 'cache'].includes(drop.kind));
      assert.ok(typeof drop.message === 'string' && drop.message.length > 0);
      assert.ok(drop.bonusSouls > 0);
      seenKinds.add(drop.kind);

      const snap = armory.getStateSnapshot();
      assert.equal(snap.soulsBalance, prevSouls + drop.bonusSouls);
      prevSouls = snap.soulsBalance;

      if (drop.kind === 'weapon' || drop.kind === 'armor' || drop.kind === 'temper') {
        assert.ok(drop.item && typeof drop.item.fullName === 'string');
      } else {
        assert.equal(drop.item, null);
      }
    }

    // With 40 wave-4 drops, all tier-window gear eventually fills out and falls back to temper/cache
    assert.ok(seenKinds.has('weapon') || seenKinds.has('armor'));
    assert.ok(seenKinds.has('temper') || seenKinds.has('cache'));
  });
});

test('CultistEnemyManager spawns wave elites with affix visuals and disposes aura materials on death', async () => {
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

  let manager;
  try {
    manager = createCultistEnemyManager(new Scene(), { arenaRadius: 40, obstacles: [] });
    await manager.texturesPromise;
  } finally {
    if (prevImage === undefined) delete globalThis.Image;
    else globalThis.Image = prevImage;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }

  manager.spawnWave(2);
  const elites = manager.enemies.filter((e) => e.isElite && !e.isBoss);
  assert.ok(elites.length >= 1, 'expected at least one mini-boss elite in wave 2');

  const elite = elites[0];
  assert.ok(typeof elite.eliteAffix === 'string' && elite.eliteAffix.length > 0);
  assert.ok(typeof elite.eliteColorHex === 'number');
  assert.ok(elite.eliteAuraRingMesh && elite.eliteAuraRingMat);
  assert.ok(elite.eliteCrownMesh && elite.eliteCrownMat);

  let ringDisposed = 0;
  let crownDisposed = 0;
  const origRingDispose = elite.eliteAuraRingMat.dispose.bind(elite.eliteAuraRingMat);
  const origCrownDispose = elite.eliteCrownMat.dispose.bind(elite.eliteCrownMat);
  elite.eliteAuraRingMat.dispose = () => {
    ringDisposed += 1;
    origRingDispose();
  };
  elite.eliteCrownMat.dispose = () => {
    crownDisposed += 1;
    origCrownDispose();
  };

  manager.applyDamage(elite, elite.maxHp);
  // Advance past death cleanup timer
  const cam = new Vector3(0, 3, 19);
  manager.update(0.4, 0.5, new Vector3(), cam, () => {});
  manager.update(0.5, 1.0, new Vector3(), cam, () => {});

  assert.equal(elite.root.parent, null);
  assert.equal(ringDisposed, 1);
  assert.equal(crownDisposed, 1);
});
