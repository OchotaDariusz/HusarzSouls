import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncounters } from '../src/systems/Encounters.js';
import { createSpawnStore, spawnSettings, MAX_POPULATION, MAX_ZONES } from '../src/systems/SpawnZones.js';
import { commitSpawnNumber } from '../src/ui/SpawnEditor.js';

const origin = { x: 0, z: 0 };
const west = { id: 1, x: -30, z: 0, type: 'eliteElder', interval: 3, limit: 1 };
const east = { id: 2, x: 30, z: 0, type: 'cultist', interval: 2, limit: 2 };

test('clearing a coordinate or entering an invalid limit preserves the spawn draft', () => {
  const draft = spawnSettings({ custom: true, limit: 4, zones: [west, east] }, 90);
  const original = structuredClone(draft);
  for (const [owner, key, valueAsNumber] of [
    [draft.zones[0], 'x', NaN], [draft.zones[1], 'z', NaN], [draft, 'limit', -1],
  ]) {
    const input = { validity: { valid: false }, validationMessage: 'Invalid', valueAsNumber };
    assert.equal(commitSpawnNumber(input, owner, key), 'Invalid');
    assert.equal(input.value, owner[key]);
  }
  assert.deepEqual(spawnSettings(draft, 90), original);
  assert.equal(commitSpawnNumber({ validity: { valid: true }, valueAsNumber: 0 }, draft, 'limit'), '');
  assert.equal(draft.limit, 0);
});

function fixture(zones, limit = 3) {
  const arena = {
    arenaRadius: 90, safeAreaPos: origin, safeAreaRadius: 9, sanctuaryPos: origin,
    sanctuaryRadius: 9, obstacles: [], hazards: [],
  };
  const enemies = [];
  const enemyManager = {
    enemies, clearPreloadedWaves() {}, retireDistantRoamers() {},
    clearAllEnemies() { enemies.length = 0; },
    spawnRoamer(spec) { enemies.push({ ...spec, root: { position: spec } }); },
    spawnWave(wave) { return wave; },
  };
  let seed = 7;
  const settings = spawnSettings({ custom: true, limit, zones }, 90);
  const director = createEncounters({
    arena, enemyManager, spawnStore: { read: () => settings },
    random: () => (seed = Math.imul(seed, 16807) >>> 0) / 2 ** 32,
  });
  director.reset('open');
  director.populate(1, origin);
  return { arena, enemies, director, tick: (dt, ward = false) => director.tick(dt, origin, ward) };
}

test('zones use independent game clocks, respect both caps and replenish after death', () => {
  const { enemies, tick } = fixture([west, east], 2);
  tick(90, true);
  tick(1);
  assert.equal(enemies.length, 0);
  tick(1);
  assert.equal(enemies[0].zoneId, east.id);
  tick(1);
  assert.equal(enemies[1].assetKey, 'elder');
  assert.equal(enemies[1].isElite, true);
  for (let i = 0; i < 10; i++) tick(12);
  assert.equal(enemies.length, 2);
  enemies[0].state = 'dead';
  tick(2);
  assert.equal(enemies[2].zoneId, east.id);
  for (const e of enemies) {
    const center = e.zoneId === 1 ? west : east;
    assert.ok(Math.hypot(e.x - center.x, e.z - center.z) <= 12);
  }
  const solo = fixture([west], 10);
  solo.tick(5);
  solo.tick(10);
  assert.equal(solo.enemies.length, 1);
});

test('disabled, empty, distant, blocked and zero-budget zones never fall back to random spawns', () => {
  for (const zones of [[], [{ ...west, enabled: false }], [{ ...west, x: -78 }],
    [{ ...west, x: 0 }]]) {
    const { tick, enemies } = fixture(zones);
    tick(100);
    assert.equal(enemies.length, 0);
  }
  const off = fixture([east], 0);
  off.tick(100);
  assert.equal(off.enemies.length, 0);
  for (const key of ['obstacles', 'hazards']) {
    const { tick, arena, enemies } = fixture([west]);
    arena[key].push({ ...west, radius: 15 });
    tick(20);
    assert.equal(enemies.length, 0);
    arena[key].pop();
    tick(1);
    assert.equal(enemies.length, 1);
  }
});

test('bosses share one slot, rotate priority and stay out of waves', () => {
  const { enemies, director, tick } = fixture([{ ...west, type: 'boss' }, { ...east, type: 'colossus' }]);
  tick(100);
  assert.equal(enemies.length, 1);
  assert.equal(enemies[0].assetKey, 'boss');
  assert.ok(enemies[0].isBoss && !enemies[0].isElite && enemies[0].level >= 3);
  tick(10);
  assert.equal(enemies.length, 1);
  enemies[0].state = 'dead';
  tick(10);
  assert.equal(enemies[1].assetKey, 'colossus');
  director.reset('waves');
  assert.equal(director.populate(6, origin), 6);
  tick(100);
  assert.equal(enemies.length, 2);
});

test('saved settings are map-specific, bounded and isolated from unsaved edits', t => {
  const data = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value),
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  let map = 'citadel';
  const arena = { getWorldMap: () => map, getWaveRadius: () => 90 };
  const store = createSpawnStore(arena);
  assert.ok(store.save({ custom: true, limit: 99, zones: [west, west, { ...east, type: 'bad' }] }));
  store.read().zones[0].limit = 10;
  map = 'highlands';
  assert.equal(store.read().custom, false);
  map = 'citadel';
  const saved = createSpawnStore(arena).read();
  assert.equal(saved.limit, MAX_POPULATION);
  assert.equal(saved.zones.length, 1);
  assert.equal(saved.zones[0].limit, 1);
  const zones = Array.from({ length: 50 }, (_, i) => ({ ...east, id: i + 1, interval: 0, radius: -1 }));
  const bounded = spawnSettings({ zones }, 90).zones;
  assert.equal(bounded.length, MAX_ZONES);
  assert.equal(bounded[0].interval, 1);
  assert.equal(bounded[0].radius, 3);
});

test('legacy single types and mixed choices normalize without duplicates or invalid enemies', () => {
  const mixed = { ...east, types: ['boss', 'eliteElder', 'boss', 'regent', 'toString', ['cultist']] };
  const draft = spawnSettings({ custom: true, zones: [west, mixed, { ...east, id: 3, types: [] }] }, 90);
  assert.equal(draft.zones.length, 2);
  assert.deepEqual(draft.zones[0].types, ['eliteElder']);
  assert.deepEqual(draft.zones[1].types, ['boss', 'eliteElder']);
  assert.equal(draft.zones[1].type, 'boss');
  const copy = spawnSettings(JSON.parse(JSON.stringify(draft)), 90);
  assert.deepEqual(copy, draft);
  copy.zones[1].types.pop();
  assert.equal(draft.zones[1].types.length, 2);
});

test('mixed zones only pick selected types, share a live limit and keep spawning regulars alongside a boss', () => {
  const { tick, enemies } = fixture([{ ...east, types: ['colossus', 'eliteElder'], limit: 3 }], 8);
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    tick(3);
    const live = enemies.filter(e => e.state !== 'dead');
    assert.ok(live.length <= 3);
    assert.ok(live.filter(e => e.isBoss).length <= 1);
    for (const e of live) {
      seen.add(e.assetKey);
      assert.equal(e.isElite, e.assetKey === 'elder');
      assert.equal(e.isBoss, e.assetKey === 'colossus');
    }
    if (live.length === 3 && i % 2 === 0) live.find(e => !e.isBoss).state = 'dead';
  }
  assert.deepEqual(seen, new Set(['colossus', 'elder']));
  assert.ok(enemies.length > 10);
});

test('a narrow intersecting arc is reachable without allowing out-of-zone or too-close spawns', () => {
  for (const x of [52, 13, 30]) {
    const { tick, enemies } = fixture([{ ...east, x, radius: 3, limit: 1 }]);
    tick(3);
    assert.equal(enemies.length, 1);
    const point = enemies[0];
    const distance = Math.hypot(point.x, point.z);
    assert.ok(distance >= 15 && distance < 50);
    assert.ok(Math.hypot(point.x - x, point.z) <= 3);
  }
  const centered = fixture([{ ...east, x: 0, radius: 25 }]);
  centered.tick(3);
  assert.ok(Number.isFinite(centered.enemies[0].x));
});

test('survivors count towards the map cap but do not claim a matching zone on a different map', () => {
  const { arena, enemies, director, tick } = fixture([{ ...east, limit: 1 }], 2);
  let map = 'citadel';
  arena.getWorldMap = () => map;
  director.refreshSpawns();
  tick(3);
  assert.equal(enemies[0].zoneMap, 'citadel');
  enemies[0].root.position = { x: -40, z: 0 };
  tick(3);
  assert.equal(enemies.length, 1);
  map = 'highlands';
  director.refreshSpawns();
  tick(3);
  assert.equal(enemies[1].zoneMap, 'highlands');
  map = 'volcano';
  director.refreshSpawns();
  tick(3);
  assert.equal(enemies.length, 2);
});
