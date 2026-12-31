import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLTFLoader, Matrix4, Scene, Vector3 } from '../src/engine/index.js';
import { createCultistEnemyManager } from '../src/scene/CultistEnemyManager.js';
import { STRIKE_CONTACT } from '../src/scene/EnemyAnimation.js';

const assets = new URL('../public/', import.meta.url);
const { enemies } = JSON.parse(await readFile(new URL('assets/asset-manifest.json', assets)));
const glb = await readFile(new URL(enemies.cultist.modelUrl, assets));
const zombie = await new GLTFLoader()._parseBuffer(Uint8Array.from(glb).buffer);

const elderBytes = await readFile(new URL(enemies.elder.modelUrl, assets));
const elder = await new GLTFLoader()._parseBuffer(Uint8Array.from(elderBytes).buffer);

async function setup(onWindup) {
  // Exercise the real manager in Node without decoding the fallback sprites.
  globalThis.Image = class { set src(url) { this.onerror(); } };
  globalThis.document = { createElement: () => ({
    getContext: () => ({ fillRect() {}, beginPath() {}, arc() {}, fill() {} }),
  }) };
  const manager = createCultistEnemyManager(new Scene(), { arenaRadius: 40, obstacles: [] }, onWindup);
  await manager.texturesPromise;
  delete globalThis.Image;
  delete globalThis.document;
  manager.setCustomEnemyModel('cultist', zombie);
  manager.setCustomEnemyModel('boss', zombie);
  manager.setCustomEnemyModel('elder', elder);
  return manager;
}

const action = e => e.customModelState.animation.activeAction;
const clip = e => action(e).getClip().name;
const camera = new Vector3(0, 3, 19);

test('zombies and bosses use a skinned model with independently animated wave instances', async () => {
  assert.equal(enemies.cultist.modelUrl, enemies.boss.modelUrl);
  const m = await setup();
  await m.preloadWave(2);
  m.spawnWave(2);
  const [a, b] = m.enemies.filter(e => e.assetKey === 'cultist');
  const mesh = e => e.customModelState.model.getObjectByName('Zombie_Body');
  assert.ok(mesh(m.getActiveBoss()).isSkinnedMesh);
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

test('boss contact tracks both phase timings and the riposte window interrupts recovery', async () => {
  const m = await setup();
  m.spawnPracticeTargets({ preset: 'boss', aiActive: true });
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
    assert.equal(hits, phase - 1);
    tick(e.strikeDuration * 0.02);
    assert.equal(hits, phase);
    assert.ok(Math.abs(action(e).time / action(e).getClip().duration - STRIKE_CONTACT) < 0.011);
    tick(e.strikeDuration * (1 - STRIKE_CONTACT));
    assert.equal(clip(e), 'Recover');
    assert.equal(hits, phase);
    if (phase === 1) tick(e.recoverDuration);
  }
  m.applyDamage(e, 1, null, 0.5, e.maxStun);
  tick(0.2);
  assert.equal(clip(e), 'Vulnerable');
  m.consumeRiposte(e);
  tick(0.1);
  assert.equal(clip(e), 'Stagger');
});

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
