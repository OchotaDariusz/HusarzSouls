import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene, Vector3 } from '../src/engine/index.js';
import { VFX_LIMITS, createVfxEventBudget } from '../src/systems/VfxBudget.js';
import { createSoulSiphonTether } from '../src/scene/SoulSiphonTether.js';
import { createCultistEnemyManager } from '../src/scene/CultistEnemyManager.js';

function withMockDom(fn) {
  const prevImage = globalThis.Image;
  const prevDoc = globalThis.document;
  globalThis.Image = class {
    set src(_url) {
      this.onerror?.();
    }
  };
  globalThis.document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {},
        beginPath() {},
        arc() {},
        fill() {},
      }),
    }),
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prevImage === undefined) delete globalThis.Image;
      else globalThis.Image = prevImage;
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
    });
}

test('VfxEventBudget enforces hard per-frame event, burst, particle, HUD, log, and sound caps', () => {
  const budget = createVfxEventBudget();
  budget.beginFrame(1000);

  let normalAccepted = 0;
  for (let i = 0; i < 40; i++) {
    if (budget.tryConsumeEvent({ weight: 1 }, 1000)) {
      normalAccepted += 1;
    }
  }
  assert.equal(normalAccepted, VFX_LIMITS.maxEventsPerFrame);
  assert.equal(budget.tryConsumeEvent({ weight: 1, priority: true }, 1000), true);
  assert.equal(budget.tryConsumeEvent({ weight: 1, priority: true }, 1000), true);
  assert.equal(budget.tryConsumeEvent({ weight: 1, priority: true }, 1000), false);

  budget.beginFrame(1020);
  let burstAccepted = 0;
  for (let i = 0; i < 20; i++) {
    if (budget.tryConsumeEvent({ weight: 1, burst: true }, 1020)) {
      burstAccepted += 1;
    }
  }
  assert.equal(burstAccepted, VFX_LIMITS.maxBurstEventsPerFrame);

  let sparksGranted = 0;
  let spectralGranted = 0;
  for (let i = 0; i < 20; i++) {
    sparksGranted += budget.reserveParticles('sparks', 10, 1020);
    spectralGranted += budget.reserveParticles('spectral', 20, 1020);
  }
  assert.equal(sparksGranted, VFX_LIMITS.maxSparksPerFrame);
  assert.equal(spectralGranted, VFX_LIMITS.maxSpectralPerFrame);

  let hudAccepted = 0;
  let logAccepted = 0;
  let soundAccepted = 0;
  for (let i = 0; i < 30; i++) {
    if (budget.tryConsumeHudEvent({}, 1020)) hudAccepted += 1;
    if (budget.tryConsumeLogEvent({}, 1020)) logAccepted += 1;
    if (budget.tryConsumeSoundEvent(`tag_${i}`, 36, 1020)) soundAccepted += 1;
  }
  assert.equal(hudAccepted, VFX_LIMITS.maxHudVfxEventsPerFrame);
  assert.equal(logAccepted, VFX_LIMITS.maxHudLogEventsPerFrame);
  assert.equal(soundAccepted, VFX_LIMITS.maxSoundEventsPerFrame);

  // Automatic 16ms frame reset restores budgets and enforces per-tag audio cooldowns.
  assert.equal(budget.tryConsumeSoundEvent('hit', 40, 1050), true);
  assert.equal(budget.tryConsumeSoundEvent('hit', 40, 1070), false);
  assert.equal(budget.tryConsumeSoundEvent('hit', 40, 1095), true);
});

test('SoulSiphonTether caps simultaneous active tether meshes even under burst spawns', async () => {
  await withMockDom(() => {
    const scene = new Scene();
    const tether = createSoulSiphonTether(scene);
    // 4 pooled slots * 3 objects (ribbon, beads, flare) = 12 total scene children max.
    assert.equal(scene.children.length, 12);
    for (let i = 0; i < 30; i++) {
      tether.spawn({ enemyOrigin: new Vector3(i, 1, i), enemyScale: 1 });
    }
    tether.update(0.016, 1.0, () => new Vector3(0, 1.2, 0));
    // Rapid non-boss spawns within 85ms throttle to 2 active slots (6 visible objects).
    assert.equal(scene.children.filter((c) => c.visible).length, 6);

    for (let i = 0; i < 10; i++) {
      tether.spawn({ enemyOrigin: new Vector3(i, 1, i), isBoss: true });
    }
    tether.update(0.016, 1.02, () => new Vector3(0, 1.2, 0));
    assert.equal(scene.children.filter((c) => c.visible).length, 12);

    tether.clear();
    assert.equal(scene.children.filter((c) => c.visible).length, 0);
  });
});

test('CultistEnemyManager caps active enemy VFX rings and hides idle VFX meshes under horde load', async () => {
  await withMockDom(async () => {
    const scene = new Scene();
    const manager = createCultistEnemyManager(scene, { arenaRadius: 60, obstacles: [] });
    await manager.texturesPromise;

    manager.spawnWave(1);
    const dummyGeo = new PlaneGeometry(1, 1);

    // Populate up to 40 staggered enemies so every enemy wants an active stagger ring.
    while (manager.enemies.length < 40) {
      const idx = manager.enemies.length + 1;
      const root = new Mesh(dummyGeo, new MeshBasicMaterial());
      root.position.set((idx % 8) * 3 - 10, 0, Math.floor(idx / 8) * 3 + 6);
      scene.add(root);

      const billboardMat = new MeshStandardMaterial({ transparent: true, opacity: 1 });
      const billboardMesh = new Mesh(dummyGeo, billboardMat);
      const telegraphMat = new MeshBasicMaterial({ transparent: true, opacity: 0 });
      const telegraphRing = new Mesh(dummyGeo, telegraphMat);
      const enemySlashMat = new MeshBasicMaterial({ transparent: true, opacity: 0 });
      const enemySlashMesh = new Mesh(dummyGeo, enemySlashMat);
      const staggerRingMat = new MeshBasicMaterial({ transparent: true, opacity: 0 });
      const staggerRingMesh = new Mesh(dummyGeo, staggerRingMat);
      root.add(billboardMesh, telegraphRing, enemySlashMesh, staggerRingMesh);

      manager.enemies.push({
        id: 1000 + idx,
        name: 'Hollow Cultist',
        assetKey: 'cultist',
        isBoss: false,
        scale: 1,
        radius: 0.55,
        maxHp: 100,
        hp: 100,
        attackDamage: 15,
        moveSpeed: 3.2,
        attackRange: 2.1,
        windupDuration: 0.6,
        strikeDuration: 0.3,
        recoverDuration: 0.5,
        state: 'staggered',
        stateTimer: 1.5,
        staggerDuration: 1.5,
        hitFlashTimer: 0,
        deathTimer: 0,
        stun: 0,
        maxStun: 100,
        stunDecayDelay: 0,
        riposteVulnerable: false,
        riposteDuration: 0,
        riposteTimer: 0,
        phase2: false,
        justEnteredPhase2: false,
        justBecameRiposteVulnerable: false,
        justStaggered: false,
        hazardCooldown: 0,
        didStrikeDamage: false,
        facingYaw: 0,
        strafeSign: 1,
        knockVel: new Vector3(),
        root,
        billboardMesh,
        billboardMat,
        customModelPivot: new Mesh(dummyGeo, new MeshBasicMaterial()),
        customModelState: null,
        telegraphRing,
        telegraphMat,
        enemySlashMesh,
        enemySlashMat,
        staggerRingMesh,
        staggerRingMat,
        bossAuraRingMesh: null,
        bossAuraRingMat: null,
        bossAuraShroudMesh: null,
        bossAuraShroudMat: null,
        hpGroup: null,
        hpFillMesh: null,
      });
    }

    for (const enemy of manager.enemies) {
      enemy.state = 'staggered';
      enemy.stateTimer = 1.5;
      enemy.staggerDuration = 1.5;
    }

    manager.update(0.016, 1.0, new Vector3(0, 0, 0), new Vector3(0, 4, 14), () => {});
    assert.ok(manager.getActiveVfxRingCount() <= VFX_LIMITS.maxActiveEnemyVfxRings);
    assert.ok(manager.getActiveVfxRingCount() > 0);

    // Zero-opacity idle enemies must keep transient VFX meshes hidden; only persistent elite auras remain visible.
    for (const enemy of manager.enemies) {
      enemy.state = 'chase';
      enemy.stateTimer = 0;
    }
    manager.update(0.016, 1.1, new Vector3(0, 0, 0), new Vector3(0, 4, 14), () => {});
    const expectedEliteRings = manager.enemies.filter((e) => e.isElite && !e.isBoss).length * 2;
    assert.equal(manager.getActiveVfxRingCount(), expectedEliteRings);
    for (const enemy of manager.enemies) {
      assert.equal(enemy.telegraphRing.visible, false);
      assert.equal(enemy.enemySlashMesh.visible, false);
      assert.equal(enemy.staggerRingMesh.visible, false);
    }
  });
});

test('a full open-world elite roster keeps attack warnings ahead of decorative rings', async () => {
  await withMockDom(async () => {
    const manager = createCultistEnemyManager(new Scene(), { arenaRadius: 60, obstacles: [] });
    await manager.texturesPromise;
    for (let i = 0; i < 24; i++) {
      const enemy = manager.spawnRoamer({ x: (i % 6) * 3, z: 15 + Math.floor(i / 6) * 3, isElite: true });
      enemy.state = 'windup';
      enemy.stateTimer = enemy.windupDuration;
    }
    const tick = () => manager.update(0.016, 1, new Vector3(), new Vector3(0, 4, 14), assert.fail);
    tick();
    assert.equal(manager.getActiveVfxRingCount(), VFX_LIMITS.maxActiveEnemyVfxRings);
    for (const enemy of manager.enemies) {
      assert.ok(enemy.telegraphRing.visible);
      assert.ok(!enemy.eliteAuraRingMesh.visible && !enemy.eliteCrownMesh.visible);
      enemy.state = 'chase';
    }
    tick();
    assert.equal(manager.getActiveVfxRingCount(), VFX_LIMITS.maxActiveEnemyVfxRings);
    assert.ok(manager.enemies[0].eliteAuraRingMesh.visible);
    assert.ok(!manager.enemies.at(-1).eliteAuraRingMesh.visible);
  });
});
