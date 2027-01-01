import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHeadlessArena } from './headless-arena.js';
import { roadX, TOWER_Z } from '../src/scene/TowerRoad.js';
import { createEncounters } from '../src/systems/Encounters.js';
import { Vector3 } from '../src/engine/index.js';
import { createSpawnStore, guardZone } from '../src/systems/SpawnZones.js';

test('Thornwatch loads real props, keeps the road clear and isolates its patrols', async t => {
  const arena = createHeadlessArena(t);
  const store = createSpawnStore(arena);
  const assets = new URL('../public/', import.meta.url);
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(new URL(url, assets))));
  arena.setWorldMap('tower');
  arena.openFullMap();
  assert.equal(await arena.whenReady(), true);
  assert.equal(arena.hazards.length, 0);
  assert.deepEqual(arena.getOpenWorldHazards(), []);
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
      spawnRoamer(spec) { enemies.push({ ...spec, root: { position: spec } }); return enemies.at(-1); },
    },
  });
  encounters.reset('open');
  for (let i = 0; i < 8; i++) encounters.tick(0.1, { x: 0, z: 31 }, false);
  assert.equal(enemies.filter(e => e.isBoss && e.zoneId === 4).length, 1);
  const guard = enemies.find(e => e.isBoss);
  const { gate } = encounters;
  const pos = new Vector3(0, 0, 71);
  assert.equal(gate.use(pos), false);
  assert.equal(gate.defeated(guard), false);
  guard.state = 'dead';
  assert.equal(gate.defeated({ ...guard }), false);
  assert.equal(gate.defeated(guard), true);
  assert.equal(gate.defeated(guard), false);
  encounters.tick(190, { x: 0, z: 31 }, false);
  assert.equal(enemies.filter(e => e.isBoss).length, 1);
  assert.equal(gate.use(new Vector3(0, 0, 89)), false);
  assert.equal(gate.use(pos), true);
  let hall;
  arena.root.traverse(node => { if (node.name === 'Thornwatch High Seat') hall = node; });
  assert.ok(hall.visible);
  pos.set(0, 0, TOWER_Z + 6);
  gate.constrain(pos);
  assert.ok(pos.z < TOWER_Z + 2.5);
  const camera = new Vector3(12, 3, 83);
  gate.constrainCamera(pos, camera);
  assert.ok(Math.hypot(camera.x, camera.z - TOWER_Z) < 6);
  assert.equal(gate.use(pos), false);
  pos.set(0, 0, TOWER_Z - 4);
  assert.ok(gate.use(pos));
  assert.ok(!hall.visible && !gate.inside && pos.z < 73);
  pos.set(0, 0, 71);
  assert.ok(gate.use(pos));
  encounters.reset('open');
  assert.ok(!gate.unlocked && !gate.inside && !hall.visible);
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

test('only an enabled courtyard boss can guard the entrance in a custom layout', () => {
  const boss = { id: 8, type: 'colossus', enabled: true, x: -3, z: 65 };
  const draft = { custom: true, limit: 3, zones: [
    { ...boss, id: 4, z: 32 }, { ...boss, id: 5, enabled: false }, { ...boss, id: 6, type: 'elder' },
  ] };
  assert.equal(guardZone(draft), null);
  draft.zones.push({ ...boss, id: 7, types: ['boss', 'cultist'] });
  assert.equal(guardZone(draft), null);
  boss.types = ['boss', 'colossus'];
  draft.zones.push(boss);
  assert.equal(guardZone(draft), boss);
  assert.equal(guardZone({ ...draft, limit: 0 }), null);
  assert.equal(guardZone({ custom: false }).type, 'boss');
});
