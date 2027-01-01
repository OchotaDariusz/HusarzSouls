import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Scene, Vector3 } from '../src/engine/index.js';
import { createCultistEnemyManager } from '../src/scene/CultistEnemyManager.js';
import { chooseEncounter, createEncounters, gameMode, MAX_ROAMERS, killReward } from '../src/systems/Encounters.js';
import { createRunRecords } from '../src/systems/RunRecords.js';
import { createHeadlessArena } from './headless-arena.js';

function randomStream(seed = 42) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32);
}

test('open encounters respect the full terrain, hazards and safe zones on all three maps', async t => {
  const basalt = await readFile(new URL('../public/assets/models/volcanic-basalt.glb', import.meta.url));
  t.mock.method(globalThis, 'fetch', async () => new Response(basalt));
  const arena = createHeadlessArena(t);
  const random = randomStream();
  for (const map of ['citadel', 'highlands', 'volcano']) {
    arena.setWorldMap(map);
    await arena.whenReady();
    arena.setWaveExpansion(1);
    const preview = arena.getOpenWorldHazards();
    assert.equal(arena.hazards.length, 0);
    arena.openFullMap();
    assert.deepEqual(preview, arena.hazards.map(({ x, z, radius, type }) => ({ x, z, radius, type })));
    assert.equal(arena.arenaRadius, arena.getWaveRadius(20));
    assert.equal(arena.hazards.length, 28);
    let spawned = 0;
    const types = new Set();
    for (let i = 0; i < 300; i++) {
      const r = random() * arena.arenaRadius;
      const player = { x: Math.cos(i) * r, z: Math.sin(i) * r };
      const spec = chooseEncounter(arena, player, [], random);
      if (!spec) continue;
      spawned++;
      types.add(spec.assetKey);
      const distance = Math.hypot(player.x - spec.x, player.z - spec.z);
      assert.ok(distance >= 15 && distance <= 25);
      assert.ok(Math.hypot(spec.x, spec.z) < arena.arenaRadius - 2);
      assert.ok(Math.hypot(spec.x, spec.z) >= arena.safeAreaRadius + 5);
      assert.ok([...arena.obstacles, ...arena.hazards].every(
        o => Math.hypot(o.x - spec.x, o.z - spec.z) > o.radius + 1
      ));
      if (spec.isBoss) assert.ok(spec.level >= 3 && !spec.isElite);
    }
    assert.ok(spawned > 270);
    assert.deepEqual(types, new Set(['cultist', 'elder', 'boss', 'colossus']));
  }
  arena.setWaveExpansion(1);
  assert.equal(arena.hazards.length, 0);
});

test('roaming spawns append, stop in the ward, respect the cap and never award a wave break', async t => {
  const arena = createHeadlessArena(t);
  globalThis.Image = class { set src(url) { this.onerror(); } };
  t.after(() => { delete globalThis.Image; });
  const enemies = createCultistEnemyManager(new Scene(), arena);
  await enemies.texturesPromise;
  const director = createEncounters({ arena, enemyManager: enemies, random: randomStream() });
  const player = new Vector3(0, 0, -3.2);
  const { preparation } = director;
  director.reset('open');
  director.stage(1);
  director.populate(1, player);
  assert.equal(enemies.enemies.length, 2);
  const original = enemies.enemies[0];
  assert.ok(preparation.visit('halvar'));
  assert.ok(preparation.canTrade('halvar', 'sell'));
  assert.ok(!preparation.canTrade('halvar', 'infuseRune'));
  preparation.leave();
  assert.ok(!preparation.depart());
  director.tick(120, player, true);
  director.tick(4, player, false);
  assert.equal(enemies.enemies.length, 2);
  player.z = 32;
  director.tick(15, player, false);
  assert.equal(enemies.enemies.length, 3);
  assert.equal(enemies.enemies[0], original);
  for (let i = 0; i < 100; i++) director.tick(30, player, false);
  assert.equal(enemies.enemies.length, MAX_ROAMERS);
  player.z = -80;
  director.tick(30, player, false, original);
  assert.equal(enemies.enemies.length, 2);
  assert.equal(enemies.enemies[0], original);
  assert.ok(enemies.enemies[1].root.position.distanceTo(player) < 26);
  enemies.clearAllEnemies();
  assert.equal(director.beginBreak(), false);
  assert.equal(preparation.active, false);
  director.tick(30, player, false);
  assert.equal(enemies.enemies.length, 1);
  assert.deepEqual(killReward({ level: 3, isElite: true }), { meterBase: 18, purseBonus: 47 });
  director.reset('waves');
  director.stage(1);
  director.populate(1, player);
  assert.equal(arena.arenaRadius, arena.getWaveRadius(1));
  assert.equal(enemies.enemies.length, 3);
  assert.equal(preparation.visit('halvar'), false);
  assert.equal(director.beginBreak(), false);
  enemies.clearAllEnemies();
  assert.equal(director.beginBreak(), true);
  assert.equal(director.tick(60, player, false), true);
  assert.ok(preparation.depart());
  assert.equal(enemies.enemies.length, 0);
});

test('blocked positions are retried finitely, with no overlapping or duplicate boss spawns', () => {
  const center = { x: 0, z: 0 };
  const arena = { arenaRadius: 90, safeAreaPos: center, safeAreaRadius: 9,
    sanctuaryPos: center, sanctuaryRadius: 9, obstacles: [], hazards: [] };
  const player = { x: 50, z: 0 };
  const boss = chooseEncounter(arena, player, [], () => 0);
  assert.equal(boss.isBoss, true);
  const present = [{ isBoss: true, root: { position: boss } }];
  assert.equal(chooseEncounter(arena, player, present, () => 0), null);
  present[0].root.position = center;
  assert.equal(chooseEncounter(arena, player, present, () => 0).isBoss, false);
  arena.obstacles.push({ ...boss, radius: 3 });
  assert.equal(chooseEncounter(arena, player, [], () => 0), null);
});

test('open records persist general progress without granting wave achievements or times', () => {
  assert.equal(gameMode(undefined), 'waves');
  assert.equal(gameMode('invalid'), 'waves');
  let saved;
  const storage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  const records = createRunRecords({ storage });
  records.startRun();
  records.recordRunEnd({ wave: 2 });
  records.startRun({ mode: 'open' });
  records.recordKill({ isBoss: true, wave: 4 });
  records.recordWaveCleared({ clearedWave: 1, waveDurationSec: 1 });
  records.recordWaveReached(5, 'citadel');
  records.recordRunEnd({ wave: 6 });
  const snapshot = createRunRecords({ storage }).getSnapshot();
  assert.equal(snapshot.records.bestWave, 2);
  assert.equal(snapshot.records.fastestWave1Sec, null);
  assert.equal(snapshot.totals.totalBossKills, 1);
  assert.equal(snapshot.totals.totalWavesCleared, 0);
  assert.deepEqual(snapshot.runs.map(r => r.mode), ['open', 'waves']);
});

test('custom zones create real elite roamers on every map and can revert to automatic spawns', async t => {
  const basalt = await readFile(new URL('../public/assets/models/volcanic-basalt.glb', import.meta.url));
  t.mock.method(globalThis, 'fetch', async () => new Response(basalt));
  const arena = createHeadlessArena(t);
  globalThis.Image = class { set src(url) { this.onerror(); } };
  t.after(() => { delete globalThis.Image; });
  const enemyManager = createCultistEnemyManager(new Scene(), arena);
  await enemyManager.texturesPromise;
  const settings = { custom: true, limit: 1, zones: [
    { id: 8, type: 'eliteElder', x: 27, z: 0, radius: 11, enabled: true, interval: 2, limit: 1 },
  ] };
  const director = createEncounters({
    arena, enemyManager, random: randomStream(), spawnStore: { read: () => structuredClone(settings) },
  });
  const player = new Vector3(0, 0, 17);
  for (const map of ['citadel', 'highlands', 'volcano']) {
    arena.setWorldMap(map);
    await arena.whenReady();
    director.reset('open');
    director.stage(1);
    director.populate(1, player);
    director.tick(2, player, false);
    const [enemy] = enemyManager.enemies;
    assert.equal(enemy.zoneId, 8);
    assert.equal(enemy.zoneMap, map);
    assert.equal(enemy.assetKey, 'elder');
    assert.ok(enemy.isElite);
    const { x, z } = enemy.root.position;
    assert.ok(Math.hypot(x - 27, z) <= 11);
  }
  settings.custom = false;
  director.refreshSpawns();
  director.tick(12, player, false);
  assert.equal(enemyManager.enemies.length, 2);
  assert.equal(enemyManager.enemies[1].zoneId, null);
});

test('late wave restoration preserves progression and stops building rings at the map edge', t => {
  const arena = createHeadlessArena(t);
  const expected = arena.getOpenWorldHazards();
  arena.setWaveExpansion(10000);
  assert.equal(arena.getCurrentWaveExpansion(), 10000);
  assert.deepEqual(arena.hazards.map(({ x, z, radius, type }) => ({ x, z, radius, type })), expected);
  assert.equal(arena.preloadWaveExpansion(10001), false);
});
