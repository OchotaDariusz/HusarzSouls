import { createTowerGate } from '../src/systems/TowerGate.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLTFLoader, Matrix4, Scene, Vector3 } from '../src/engine/index.js';
import { createCultistEnemyManager } from '../src/scene/CultistEnemyManager.js';
import { STRIKE_CONTACT } from '../src/scene/EnemyAnimation.js';

const assets = new URL('../public/', import.meta.url);
const { enemies } = JSON.parse(await readFile(new URL('assets/asset-manifest.json', assets)));
const models = {};
for (const [key, config] of Object.entries(enemies)) {
  const bytes = await readFile(new URL(config.modelUrl, assets));
  models[key] = await new GLTFLoader()._parseBuffer(Uint8Array.from(bytes).buffer);
}
const { elder } = models;

async function setup(...events) {
  // Exercise the real manager in Node without decoding the fallback sprites.
  globalThis.Image = class { set src(url) { this.onerror(); } };
  globalThis.document = { createElement: () => ({
    getContext: () => ({ fillRect() {}, beginPath() {}, arc() {}, fill() {} }),
  }) };
  const manager = createCultistEnemyManager(new Scene(), { arenaRadius: 40, obstacles: [] }, ...events);
  await manager.texturesPromise;
  delete globalThis.Image;
  delete globalThis.document;
  for (const [key, model] of Object.entries(models)) manager.setCustomEnemyModel(key, model);
  return manager;
}

const action = e => e.customModelState.animation.activeAction;
const clip = e => action(e).getClip().name;
const camera = new Vector3(0, 3, 19);

test('zombies and bosses use a skinned model with independently animated wave instances', async () => {
  assert.equal(new Set(Object.values(enemies).map(e => e.modelUrl)).size, 5);
  const m = await setup();
  await m.preloadWave(2);
  m.spawnWave(2);
  const [a, b] = m.enemies.filter(e => e.assetKey === 'cultist');
  const mesh = e => e.customModelState.model.getObjectByName('Zombie_Body');
  assert.ok(m.getActiveBoss().customModelState.model.getObjectByName('Prelate_Body').isSkinnedMesh);
  assert.notEqual(mesh(a).geometry, mesh(b).geometry);
  assert.notEqual(mesh(a).skeleton.bones[0], mesh(b).skeleton.bones[0]);
  assert.ok(mesh(a).geometry.attributes.position.count <= 9000);
  assert.equal(a.billboardMesh.visible, false);
  m.applyDamage(a, 1, null, 0.6);
  m.update(0.1, 0.1, new Vector3(), camera, assert.fail);
  assert.equal(clip(a), 'Stagger');
  assert.equal(clip(b), 'Run');
  assert.notDeepEqual(mesh(a).skeleton.bones[0].position.toArray(), mesh(b).skeleton.bones[0].position.toArray());
  m.applyDamage(a, a.hp);
  m.update(0.4, 0.5, new Vector3(), camera, assert.fail);
  assert.equal(clip(a), 'Death');
  assert.ok(!m.getAliveEnemies().includes(a));
  m.update(0.36, 0.86, new Vector3(), camera, assert.fail);
  assert.equal(a.root.parent, null);
  assert.equal(a.customModelState, null);
  assert.equal(clip(b), 'Run');
});

test('passive, safe area, chase, hit, interrupted windup and practice refill', async () => {
  const warnings = [];
  const m = await setup(enemy => warnings.push(enemy));
  m.spawnPracticeTargets({ preset: 'cultist' });
  const e = m.enemies[0];
  const tick = (z, safe = false) => m.update(1 / 60, 1, new Vector3(0, 0, z), camera, assert.fail, safe);
  tick(0);
  assert.equal(clip(e), 'Idle');
  m.setPracticeAiActive(true);
  tick(0, true);
  assert.equal(clip(e), 'Walk');
  tick(0);
  assert.equal(clip(e), 'Run');
  m.applyDamage(e, 3);
  tick(0);
  assert.equal(clip(e), 'Hit');
  assert.equal(warnings.length, 0);
  tick(15);
  assert.equal(clip(e), 'Windup');
  tick(15);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0], e);
  m.applyDamage(e, 0, null, 1.55);
  tick(15);
  assert.equal(clip(e), 'Stagger');
  assert.equal(warnings.length, 1);
  m.setPracticeAiActive(false);
  m.refillPracticeTargets();
  tick(15);
  assert.equal(clip(e), 'Idle');
});

for (const preset of ['boss', 'colossus']) {
  test(`${preset} contact tracks both phase timings and the riposte window interrupts recovery`, async () => {
    const contacts = [], phases = [];
    const m = await setup(null, e => contacts.push(e), e => phases.push(e));
    m.spawnPracticeTargets({ preset, aiActive: true });
    const e = m.enemies[0];
    let hits = 0;
    const tick = dt => m.update(dt, 1, new Vector3(0, 0, 16.6), camera, () => hits++);
    for (const phase of [1, 2]) {
      if (phase === 2) m.applyDamage(e, e.maxHp / 2);
      assert.equal(e.phase2, phase === 2);
      tick(0.01);
      assert.equal(clip(e), 'Windup');
      tick(e.windupDuration);
      assert.equal(clip(e), 'Strike');
      tick(e.strikeDuration * (STRIKE_CONTACT - 0.01));
      assert.equal(contacts.length, phase - 1);
      assert.equal(hits, phase - 1);
      tick(e.strikeDuration * 0.02);
      assert.equal(hits, phase);
      assert.ok(Math.abs(action(e).time / action(e).getClip().duration - STRIKE_CONTACT) < 0.011);
      tick(e.strikeDuration * (1 - STRIKE_CONTACT));
      assert.equal(clip(e), 'Recover');
      assert.equal(hits, phase);
      assert.equal(contacts.length, phase);
      assert.equal(contacts.at(-1), e);
      assert.equal(phases.length, phase - 1);
      if (phase === 1) tick(e.recoverDuration);
    }
    m.applyDamage(e, 1, null, 0.5, e.maxStun);
    tick(0.2);
    assert.equal(clip(e), 'Vulnerable');
    m.consumeRiposte(e);
    tick(0.1);
    assert.equal(clip(e), 'Stagger');
  });
}

test('mixed waves preserve distinct rigs and replacing the Elder leaves zombies untouched', async () => {
  const m = await setup();
  m.spawnWave(1);
  assert.deepEqual(m.enemies.map(e => e.assetKey), ['cultist', 'elder', 'cultist']);
  await m.preloadWave(2);
  m.spawnWave(2);
  const elders = m.enemies.filter(e => e.assetKey === 'elder');
  assert.equal(elders.length, 2);
  const [a, b] = elders;
  const mesh = e => e.customModelState.model.getObjectByName('Elder_Body');
  assert.equal(a.name, 'Hollow Elder');
  assert.ok(mesh(a).isSkinnedMesh && mesh(a).geometry.attributes.position.count <= 9000);
  assert.notEqual(mesh(a).skeleton.bones[0], mesh(b).skeleton.bones[0]);
  assert.notEqual(mesh(a).geometry, mesh(b).geometry);
  const zombieState = m.enemies[0].customModelState;
  const bossState = m.getActiveBoss().customModelState;
  m.clearCustomEnemyAsset('elder');
  assert.equal(a.customModelState, null);
  assert.equal(b.billboardMesh.visible, true);
  m.setCustomEnemyModel('elder', elder);
  assert.ok(mesh(a) && mesh(b));
  assert.equal(m.enemies[0].customModelState, zombieState);
  assert.equal(m.getActiveBoss().customModelState, bossState);
});

test('Elder practice lunge extends both hands during the single damage event', async () => {
  const m = await setup();
  m.spawnPracticeTargets({ preset: 'elder', aiActive: true });
  const e = m.enemies[0];
  const model = e.customModelState.model;
  const reach = () => {
    model.updateWorldMatrix(true, true);
    const inverse = new Matrix4().copy(model.matrixWorld).invert();
    return ['LeftHand', 'RightHand'].map(side => {
      const hand = model.getObjectByName('mixamorig:' + side);
      return hand.getWorldPosition(new Vector3()).applyMatrix4(inverse).z;
    });
  };
  let hits = 0;
  const tick = dt => m.update(dt, 1, new Vector3(0, 0, 16.7), camera, () => hits++);
  tick(0.01);
  assert.equal(clip(e), 'Windup');
  tick(e.windupDuration);
  assert.equal(clip(e), 'Strike');
  const raised = reach();
  tick(e.strikeDuration * (STRIKE_CONTACT - 0.01));
  assert.equal(hits, 0);
  tick(e.strikeDuration * 0.011);
  assert.equal(hits, 1);
  assert.ok(reach().every((z, i) => z > 0.45 && z > raised[i] + 0.25));
  tick(e.strikeDuration * (1 - STRIKE_CONTACT));
  assert.equal(clip(e), 'Recover');
  assert.equal(hits, 1);
  m.applyDamage(e, 8, null, 0.8);
  tick(0.05);
  assert.equal(clip(e), 'Stagger');
  e.isPracticeDummy = false;
  m.applyDamage(e, e.maxHp);
  tick(0.1);
  assert.equal(clip(e), 'Death');
});

test('waves alternate giant bosses with matching practice stats and phase-two auras', async () => {
  const m = await setup();
  const profiles = new Map();
  for (const [wave, key, name] of [
    [2, 'boss', 'Arch-Hollow Prelate'],
    [3, 'colossus', 'Cinder Colossus'],
    [4, 'boss', 'Arch-Hollow Prelate'],
  ]) {
    await m.preloadWave(wave);
    m.spawnWave(wave);
    const boss = m.getActiveBoss();
    assert.equal(m.enemies.filter(e => e.isBoss).length, 1);
    assert.equal(boss.assetKey, key);
    assert.equal(boss.name, name);
    const meshName = key === 'boss' ? 'Prelate_Body' : 'Colossus_Body';
    assert.ok(boss.customModelState.model.getObjectByName(meshName).isSkinnedMesh);
    assert.ok(enemies[key].targetHeight >= enemies.cultist.targetHeight * 1.6);
    assert.ok(Math.abs(enemies[key].targetHeight - boss.scale * enemies.cultist.targetHeight) < 0.001);
    assert.deepEqual(models[key].animations.map(c => c.name),
      ['Idle', 'Walk', 'Run', 'Windup', 'Strike', 'Recover', 'Hit', 'Stagger', 'Vulnerable', 'Death']);
    assert.ok(m.enemies.every(e => e === boss || boss.radius > e.radius));
    m.spawnPracticeTargets({ preset: key, aiActive: true });
    const practice = m.getActiveBoss();
    assert.equal(practice.assetKey, key);
    assert.equal(practice.windupDuration, boss.windupDuration);
    assert.equal(practice.scale, boss.scale);
    profiles.set(key, boss);
    m.applyDamage(practice, practice.maxHp / 2);
    m.update(0.01, 0.01, new Vector3(0, 0, 16.6), camera, assert.fail);
    assert.equal(practice.phase2, true);
    assert.ok(practice.bossAuraRingMesh.scale.x >= practice.scale);
    assert.ok(practice.windupDuration < boss.windupDuration);
  }
  assert.ok(profiles.get('colossus').scale > profiles.get('boss').scale);
  assert.ok(profiles.get('colossus').windupDuration > profiles.get('boss').windupDuration);
});

test('boss strike audio survives a dodge but not a canceled swing', async () => {
  for (const cancel of [true, false]) {
    const contacts = [];
    const m = await setup(null, enemy => contacts.push(enemy));
    m.spawnPracticeTargets({ preset: 'colossus', aiActive: true });
    const e = m.enemies[0];
    const tick = (dt, z, safe = false) => m.update(dt, 1, new Vector3(0, 0, z), camera, () => assert.fail('unexpected hit'), safe);
    tick(0.01, 16.6);
    tick(e.windupDuration, 16.6);
    assert.equal(clip(e), 'Strike');
    tick(e.strikeDuration * 0.5, 0, cancel);
    assert.equal(contacts.length, cancel ? 0 : 1);
  }
});

test('High Seat isolates the Regent, wakes on approach and clears after both phases', async () => {
  const rises = [];
  const m = await setup(null, null, null, e => rises.push(e.id));
  const patrol = m.spawnRoamer({ x: 2, z: 69 });
  const gate = createTowerGate({ getWorldMap: () => 'tower', showTowerInterior() {} }, m);
  const guard = { isBoss: true, root: { position: new Vector3() }, state: 'dead' };
  gate.track(guard);
  assert.ok(gate.defeated(guard));
  const player = new Vector3(0, 0, 71);
  assert.ok(gate.use(player));
  assert.equal(patrol.root.visible, false);
  assert.ok(gate.use(player), 'can leave before approaching');
  assert.equal(patrol.root.visible, true);
  assert.ok(gate.use(player.set(0, 0, 71)));
  const [boss] = m.enemies;
  const strikes = [];
  let elapsed = 0;
  const tick = (dt = 1 / 60) => m.update(dt, elapsed += dt, player, camera, e => strikes.push(clip(e)));
  const until = state => {
    for (let i = 0; i < 240 && boss.state !== state; i++) tick();
    assert.equal(boss.state, state);
  };
  tick();
  assert.equal(clip(boss), 'Seated');
  assert.deepEqual(rises, []);
  assert.equal(m.getActiveBoss(), null);
  assert.deepEqual(m.getAliveEnemies(), []);
  player.z = 80.4;
  tick();
  assert.equal(clip(boss), 'Rise');
  assert.equal(m.applyDamage(boss, 100), 0);
  assert.equal(gate.use(new Vector3(0, 0, 77)), false);
  until('windup');
  assert.equal(m.getActiveBoss(), boss);
  assert.ok(Math.abs(boss.root.position.y - 0.08) < 0.001);
  assert.equal(clip(boss), 'Windup');
  until('recover');
  assert.deepEqual(strikes, ['Strike']);
  const damage = boss.attackDamage;
  m.applyDamage(boss, Math.ceil(boss.maxHp / 2));
  tick();
  assert.equal(clip(boss), 'Awaken');
  assert.ok(boss.attackDamage > damage);
  m.applyDamage(boss, 1, null, 2, 200);
  assert.equal(boss.state, 'awakening');
  until('windup');
  assert.equal(clip(boss), 'NovaWindup');
  until('recover');
  assert.equal(clip(boss), 'NovaRecover');
  assert.deepEqual(strikes, ['Strike', 'NovaStrike']);
  m.applyDamage(boss, boss.hp);
  tick();
  assert.equal(clip(boss), 'Death');
  assert.deepEqual(rises, [boss.id]);
  tick(1);
  assert.ok(gate.use(player.set(0, 0, 77)));
  assert.deepEqual(m.enemies, [patrol]);
  assert.ok(gate.use(player.set(0, 0, 71)));
  assert.equal(m.enemies.length, 0);
  gate.reset();
  assert.ok(!gate.inside && !gate.unlocked && patrol.root.visible);
});

test('an editor replacement reaches outdoor enemies parked during a tower visit', async () => {
  const m = await setup();
  const patrol = m.spawnRoamer({ x: 0, z: 60, assetKey: 'elder' });
  const regent = m.enterTower(false);
  const seated = regent.customModelState;
  m.clearCustomEnemyAsset('elder');
  assert.equal(Boolean(patrol.customModelState), false);
  m.setCustomEnemyModel('elder', elder);
  const texture = { name: 'test color' };
  m.setCustomEnemyTextures('elder', { color: texture });
  assert.equal(patrol.customModelState.materials[0].material.map, texture);
  assert.equal(regent.customModelState, seated);
  m.leaveTower();
  assert.ok(patrol.root.visible && !patrol.billboardMesh.visible);
});

test('practice boss refill and defeat cancel pending strikes and restore phase one', async () => {
  const m = await setup(null, assert.fail);
  const tick = dt => m.update(dt, 1, new Vector3(0, 0, 16.6), camera, assert.fail);
  for (const lethal of [true, false]) {
    m.spawnPracticeTargets({ preset: 'colossus', aiActive: true });
    const boss = m.getActiveBoss();
    const initial = [boss.moveSpeed, boss.attackDamage, boss.windupDuration, boss.strikeDuration, boss.recoverDuration];
    m.applyDamage(boss, boss.maxHp / 2);
    tick(0.01);
    tick(boss.windupDuration);
    assert.equal(boss.state, 'strike');
    if (lethal) m.applyDamage(boss, boss.hp);
    else m.refillPracticeTargets();
    tick(0.15);
    assert.equal(boss.phase2, false);
    assert.equal(boss.hp, boss.maxHp);
    assert.equal(boss.bossAuraRingMesh.visible, false);
    assert.deepEqual([boss.moveSpeed, boss.attackDamage, boss.windupDuration, boss.strikeDuration, boss.recoverDuration], initial);
  }
});
