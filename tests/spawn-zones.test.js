import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncounters } from '../src/systems/Encounters.js';
import { createSpawnStore, spawnSettings, MAX_POPULATION, MAX_ZONES } from '../src/systems/SpawnZones.js';

const origin = { x: 0, z: 0 };
const west = { id: 1, x: -30, z: 0, type: 'eliteElder', interval: 3, limit: 1 };
const east = { id: 2, x: 30, z: 0, type: 'cultist', interval: 2, limit: 2 };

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
