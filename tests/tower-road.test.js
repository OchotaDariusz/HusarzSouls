import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHeadlessArena } from './headless-arena.js';
import { roadX, TOWER_Z } from '../src/scene/TowerRoad.js';
import { createEncounters } from '../src/systems/Encounters.js';
import { createSpawnStore } from '../src/systems/SpawnZones.js';

test('Thornwatch loads real props, keeps the road clear and isolates its patrols', async t => {
  const arena = createHeadlessArena(t);
  const store = createSpawnStore(arena);
  const assets = new URL('../public/', import.meta.url);
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(new URL(url, assets))));
  arena.setWorldMap('tower');
  arena.openFullMap();
  assert.equal(await arena.whenReady(), true);
  assert.equal(arena.hazards.length, 0);
  assert.ok(arena.obstacles.some(o => o.kind === 'tower' && o.z === TOWER_Z));
  assert.ok(arena.obstacles.filter(o => o.kind === 'tree').length > 100);
  for (let z = 10; z <= TOWER_Z - 9; z += 0.25) {
    for (const o of arena.obstacles) {
      assert.ok(Math.hypot(o.x - roadX(z), o.z - z) >= o.radius + 1.5, 'blocked at ' + z);
    }
  }
  const patrols = store.read();
  assert.ok(patrols.custom && patrols.zones.some(zone => zone.type === 'boss'));
  const enemies = [];
  const encounters = createEncounters({
    arena, spawnStore: store, random: () => 0.5,
    enemyManager: {
      enemies, clearPreloadedWaves() {}, retireDistantRoamers() {},
      spawnRoamer(spec) { enemies.push({ ...spec, root: { position: spec } }); },
    },
  });
  encounters.reset('open');
  for (let i = 0; i < 8; i++) encounters.tick(0.1, { x: 0, z: 31 }, false);
  assert.equal(enemies.filter(e => e.isBoss && e.zoneId === 4).length, 1);
  store.save({ ...patrols, zones: [] });
  assert.equal(store.prepopulate, false);
  arena.setWorldMap('citadel');
  assert.equal(store.read().custom, false);
  assert.ok(arena.hazards.length > 0);
  assert.ok(!arena.obstacles.some(o => o.kind === 'tower'));
  arena.setWorldMap('tower');
  assert.deepEqual(store.read().zones, []);
  assert.equal(arena.obstacles.filter(o => o.kind === 'tower').length, 1);
});
