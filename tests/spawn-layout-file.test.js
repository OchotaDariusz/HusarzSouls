import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncounters } from '../src/systems/Encounters.js';
import { WORLD_MAPS } from '../src/scene/WorldMaps.js';
import { exportSpawnLayout, importSpawnLayout } from '../src/systems/SpawnLayoutFile.js';
import { createSpawnStore, guardZone, MAX_ZONES, spawnSettings } from '../src/systems/SpawnZones.js';

const radius = 90;
const patrol = {
  id: 2, types: ['elder', 'eliteCultist'], enabled: true, x: -30, z: 15,
  radius: 9, interval: 13, limit: 3,
};
const layout = spawnSettings({
  custom: true, limit: 7,
  zones: [patrol, { ...patrol, id: 5, types: ['boss'], enabled: false }],
}, radius);
const file = data => new Blob([JSON.stringify(data)], { type: 'application/json' });
const documentFor = map => JSON.parse(exportSpawnLayout(map, layout, radius));

test('JSON round-trips mixed and disabled zones on every map without leaking local metadata', async () => {
  for (const mapId of Object.keys(WORLD_MAPS)) {
    for (const settings of [layout, { ...layout, custom: false }, { custom: true, limit: 0, zones: [] }]) {
      const draft = { ...settings, mapDefault: layout, timers: [2, 1] };
      const json = exportSpawnLayout(mapId, draft, radius);
      const data = JSON.parse(json);
      assert.equal(data.mapId, mapId);
      assert.equal(data.version, 1);
      assert.ok(!('mapDefault' in data.settings) && !('timers' in data.settings));
      const result = await importSpawnLayout(new Blob([json]), mapId, radius);
      assert.deepEqual(result, settings);
      result.zones.pop();
      assert.equal(draft.zones.length, settings.zones.length);
    }
  }
  const doc = documentFor('citadel');
  delete doc.settings.zones[1].types;
  doc.settings.zones[1].type = 'boss';
  assert.deepEqual(await importSpawnLayout(file(doc), 'citadel', radius), layout);
});

test('rejects invalid files, wrong battlegrounds, unsupported versions and oversized files before reading', async () => {
  const read = data => importSpawnLayout(data, 'citadel', radius);
  const doc = documentFor('citadel');
  await assert.rejects(read(new Blob(['{'])), /Invalid JSON/);
  await assert.rejects(read(file(null)), /spawn layout/);
  await assert.rejects(read(file({ ...doc, version: 2 })), /version/);
  await assert.rejects(read(file({ ...doc, mapId: 'constructor' })), /unknown battleground/);
  await assert.rejects(read(file({ ...doc, mapId: 'tower' })), /Thornwatch Road/);
  await assert.rejects(read({ size: 10, text: async () => { throw Error('unreadable'); } }), /Could not read/);
  let opened = false;
  await assert.rejects(read({ size: 65537, text: () => { opened = true; } }), /64 KiB/);
  assert.equal(opened, false);
});

test('a bad zone rejects the entire file without silently clamping, dropping or merging zones', async () => {
  const doc = documentFor('citadel');
  const read = patch => importSpawnLayout(file({
    ...doc, settings: { ...doc.settings, ...patch },
  }), 'citadel', radius);
  for (const patch of [
    { id: 2 }, { id: 0 }, { enabled: 1 }, { types: ['regent'] }, { types: [] }, { types: null },
    { types: ['boss', 'boss'] }, { types: [['boss']] }, { type: 'elder' }, { x: 70, z: 70 },
    { x: -88 }, { z: 1.1 }, { radius: 2 }, { radius: 88 }, { interval: 0 }, { interval: 301 },
    { interval: 3.5 }, { limit: 0 }, { limit: 25 },
  ]) {
    await assert.rejects(read({ zones: [patrol, { ...doc.settings.zones[1], ...patch }] }), /Zone 2/);
  }
  await assert.rejects(read({ custom: 'false' }), /custom/);
  await assert.rejects(read({ limit: 25 }), /Map limit/);
  await assert.rejects(read({ zones: Array(MAX_ZONES + 1).fill(patrol) }), /list/);
  const caldera = documentFor('volcano');
  caldera.settings.zones[0].x = 150;
  assert.equal((await importSpawnLayout(file(caldera), 'volcano', 202)).zones[0].x, 150);
});

function useStorage(t, storage) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  });
}

test('map defaults survive later saves, restarts and map switches while old v1 saves remain usable', t => {
  const data = new Map([['husar_spawns_v1_citadel', JSON.stringify(layout)]]);
  useStorage(t, {
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  });
  let map = 'citadel';
  const arena = { getWorldMap: () => map, getWaveRadius: () => radius };
  let store = createSpawnStore(arena);
  assert.deepEqual(store.read(), layout);
  assert.equal(store.hasDefault, false);
  assert.equal(store.readDefault().custom, false);
  for (const [i, id] of Object.keys(WORLD_MAPS).entries()) {
    map = id;
    const draft = structuredClone(layout);
    draft.limit = i;
    assert.ok(store.save(draft, { asDefault: true }));
    assert.equal(store.read().limit, i);
    draft.zones.length = 0;
    store.readDefault().zones[0].types.pop();
    assert.deepEqual(store.readDefault().zones, layout.zones);
    assert.ok(store.save({ ...layout, limit: 10 + i }));
  }
  store = createSpawnStore(arena);
  for (const [i, id] of Object.keys(WORLD_MAPS).entries()) {
    map = id;
    assert.ok(store.hasDefault);
    assert.equal(store.read().limit, 10 + i);
    assert.equal(store.readDefault().limit, i);
    assert.ok(!store.prepopulate);
  }
  map = 'tower';
  assert.ok(store.restoreBuiltIn());
  assert.equal(store.hasDefault, false);
  assert.ok(store.prepopulate);
  assert.equal(guardZone(store.read()).id, 4);
  assert.ok(createSpawnStore(arena).prepopulate);
  map = 'citadel';
  assert.equal(store.readDefault().limit, 0);
  assert.equal(store.read().limit, 10);
  assert.ok(store.restoreBuiltIn());
  assert.equal(createSpawnStore(arena).read().custom, false);
});

test('unavailable storage keeps snapshots separate for this session and reports failure', t => {
  const fail = () => { throw Error('storage unavailable'); };
  useStorage(t, { getItem: fail, setItem: fail, removeItem: fail });
  const store = createSpawnStore({ getWorldMap: () => 'tower', getWaveRadius: () => radius });
  assert.equal(store.save(layout, { asDefault: true }), false);
  assert.equal(store.save({ ...layout, zones: [] }), false);
  assert.deepEqual(store.readDefault(), layout);
  assert.deepEqual(store.read().zones, []);
  assert.equal(store.restoreBuiltIn(), false);
  assert.ok(store.prepopulate);
});

test('a corrupt default does not invalidate an existing active layout', t => {
  useStorage(t, { getItem: () => JSON.stringify({ ...layout, mapDefault: { zones: [{}] } }) });
  const store = createSpawnStore({ getWorldMap: () => 'citadel', getWaveRadius: () => radius });
  assert.equal(store.hasDefault, false);
  assert.deepEqual(store.read(), layout);
  assert.equal(store.readDefault().custom, false);
});

test('import previews are inert and activating a map default restarts zone clocks', async t => {
  let saved;
  useStorage(t, { getItem: () => saved, setItem: (_, value) => { saved = value; } });
  const origin = { x: 0, z: 0 };
  const arena = {
    getWorldMap: () => 'citadel', getWaveRadius: () => radius,
    arenaRadius: radius, safeAreaPos: origin, safeAreaRadius: 9, sanctuaryPos: origin,
    sanctuaryRadius: 9, obstacles: [], hazards: [],
  };
  const enemies = [];
  const spawnStore = createSpawnStore(arena);
  spawnStore.save({ custom: true, limit: 0, zones: [] });
  const encounters = createEncounters({
    arena, spawnStore, random: () => 0.5,
    enemyManager: {
      enemies, clearPreloadedWaves() {}, retireDistantRoamers() {},
      spawnRoamer(spec) { enemies.push({ ...spec, root: { position: spec } }); },
    },
  });
  encounters.reset('open');
  const draft = await importSpawnLayout(file(documentFor('citadel')), 'citadel', radius);
  encounters.tick(60, origin, false);
  assert.equal(enemies.length, 0);
  spawnStore.save(draft, { asDefault: true });
  encounters.refreshSpawns();
  encounters.tick(12, origin, false);
  assert.equal(enemies.length, 0);
  encounters.tick(1, origin, false);
  assert.equal(enemies.length, 1);
  assert.equal(enemies[0].zoneId, patrol.id);
  assert.equal(enemies[0].assetKey, 'cultist');
  assert.equal(enemies[0].isElite, true);
});

test('a saved map default supplies missing active settings and preserves a zero population', t => {
  const mapDefault = { ...layout, limit: 0 };
  useStorage(t, { getItem: () => JSON.stringify({ mapDefault }) });
  const store = createSpawnStore({ getWorldMap: () => 'tower', getWaveRadius: () => radius });
  assert.deepEqual(store.read(), mapDefault);
  assert.equal(store.prepopulate, false);
});
