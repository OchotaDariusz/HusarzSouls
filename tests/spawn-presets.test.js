import test from 'node:test';
import assert from 'node:assert/strict';
import { planSpawnMerge } from '../src/systems/SpawnCollectionMerge.js';
import { WORLD_MAPS } from '../src/scene/WorldMaps.js';
import { createHeadlessArena } from './headless-arena.js';
import { openSpawnBackup } from '../src/systems/SpawnBackup.js';
import {
  exportAllMaps, exportSpawnCollection, exportSpawnLayout, importAllMaps, importSpawnCollection, importSpawnLayout,
} from '../src/systems/SpawnLayoutFile.js';
import { openSpawnPresets, PRESET_NAME_LIMIT } from '../src/systems/SpawnPresets.js';
import { createSpawnStore, spawnSettings } from '../src/systems/SpawnZones.js';

const radius = 90;
const patrol = spawnSettings({
  custom: true, limit: 6,
  zones: [
    { id: 2, types: ['cultist', 'eliteElder'], x: 25, z: 12, radius: 11, interval: 7, limit: 2 },
    { id: 4, type: 'boss', x: 0, z: 68, enabled: false },
  ],
}, radius);
const quiet = { custom: true, limit: 0, zones: [] };
const open = (map = 'citadel') => openSpawnPresets(map, radius);

function device(t) {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  return { data, storage };
}

test('multiple snapshots survive reopening and share names across battlegrounds without sharing changes', t => {
  device(t);
  for (const [index, map] of Object.keys(WORLD_MAPS).entries()) {
    const presets = open(map);
    assert.deepEqual(presets.names(), []);
    presets.save('West', { ...patrol, limit: index + 1 });
    presets.save('Peace', quiet);
  }
  for (const [index, map] of Object.keys(WORLD_MAPS).entries()) {
    const presets = open(map);
    assert.deepEqual(presets.names(), ['Peace', 'West']);
    assert.deepEqual(presets.load('West'), { ...patrol, limit: index + 1 });
    presets.rename('West', 'North');
    presets.delete('Peace');
    assert.deepEqual(open(map).names(), ['North']);
    assert.equal(open(map).load('North').limit, index + 1);
    assert.throws(() => presets.load('West'), /existing/);
    presets.delete('North');
    assert.deepEqual(open(map).names(), []);
  }
});

test('save, load and update copy the full draft without retaining references or metadata', async t => {
  device(t);
  const presets = open();
  const draft = structuredClone(patrol);
  presets.save('Day', { ...draft, mapDefault: quiet, timers: [1] });
  presets.save('Night', quiet);
  draft.zones[0].types.pop();
  presets.load('Day').zones.pop();
  assert.deepEqual(presets.load('Day'), patrol);
  const file = new Blob([exportSpawnLayout('citadel', presets.load('Day'), radius)]);
  const imported = await importSpawnLayout(file, 'citadel', radius);
  imported.custom = false;
  presets.update('Night', imported);
  imported.zones[0].interval = 12;
  assert.deepEqual(open().load('Night'), { ...patrol, custom: false });
  assert.deepEqual(open().load('Day'), patrol);
});

test('preset changes never apply a layout, change the default or interfere with built-in patrols', t => {
  device(t);
  const arena = { getWorldMap: () => 'tower', getWaveRadius: () => radius };
  const store = createSpawnStore(arena);
  const presets = open('tower');
  presets.save('Empty', quiet);
  assert.ok(createSpawnStore(arena).prepopulate);
  store.save(patrol, { asDefault: true });
  store.save(presets.load('Empty'));
  presets.rename('Empty', 'Quiet');
  presets.update('Quiet', patrol);
  presets.delete('Quiet');
  assert.deepEqual(createSpawnStore(arena).read(), quiet);
  assert.deepEqual(createSpawnStore(arena).readDefault(), patrol);
  presets.save('Spare', quiet);
  store.restoreBuiltIn();
  assert.deepEqual(open('tower').load('Spare'), quiet);
  assert.ok(createSpawnStore(arena).prepopulate);
});

test('names normalize spaces and Unicode, reject collisions and allow case-only renames', t => {
  device(t);
  const presets = open();
  for (const name of ['', ' \t ', '\u200b', null, 'x\u202ey', 'a'.repeat(PRESET_NAME_LIMIT + 1)]) {
    assert.throws(() => presets.save(name, patrol), /visible|characters/);
  }
  assert.equal(presets.save('  Straż   drogi  ', patrol), 'Straż drogi');
  assert.throws(() => presets.save('STRAZ\u0307 DROGI', quiet), /already/);
  presets.save('Camp', quiet);
  assert.throws(() => presets.rename('Camp', 'Straż drogi'), /already/);
  assert.equal(presets.rename('Camp', 'CAMP'), 'CAMP');
  assert.deepEqual(open().load('Straż drogi'), patrol);
  assert.deepEqual(open().load('CAMP'), quiet);
  presets.save('__proto__', patrol);
  assert.deepEqual(open().load('__proto__'), patrol);
});

test('damaged entries do not hide valid presets and malformed collections remain untouched', t => {
  const { data } = device(t);
  const key = 'husar_spawn_presets_v1_citadel';
  data.set(key, '{');
  assert.throws(() => open(), /damaged/);
  assert.equal(data.get(key), '{');
  data.set(key, JSON.stringify([
    null, { name: 'West', settings: patrol }, { name: 'west', settings: quiet },
    { name: 'Out of bounds', settings: { ...patrol, zones: [{ ...patrol.zones[0], x: 120 }] } },
    { name: 'Disabled', settings: quiet },
  ]));
  const presets = open();
  assert.equal(presets.skipped, 3);
  assert.deepEqual(presets.names(), ['Disabled', 'West']);
  assert.throws(() => presets.update('West', { ...quiet, limit: -1 }), /Map limit/);
  assert.deepEqual(open().load('West'), patrol);
});

test('blocked storage and failed writes never report or cache an unsuccessful mutation', t => {
  const { storage } = device(t);
  const presets = open();
  presets.save('Night', patrol);
  const fail = () => { throw Error('unavailable'); };
  storage.setItem = fail;
  assert.throws(() => presets.save('New', quiet), /storage/);
  assert.throws(() => presets.update('Night', quiet), /storage/);
  assert.throws(() => presets.rename('Night', 'Sunset'), /storage/);
  assert.throws(() => presets.delete('Night'), /storage/);
  assert.deepEqual(presets.names(), ['Night']);
  assert.deepEqual(presets.load('Night'), patrol);
  assert.deepEqual(open().load('Night'), patrol);
  storage.getItem = fail;
  assert.throws(() => open(), /storage/);
});

test('a stale editor cannot silently overwrite a newer collection from another tab', t => {
  device(t);
  const editor = open();
  editor.save('Guard', patrol);
  open().rename('Guard', 'Gate');
  assert.throws(() => editor.delete('Guard'), /changed elsewhere/);
  assert.deepEqual(open().names(), ['Gate']);
});

test('collection files transfer all names and an independent default without applying it', async t => {
  device(t);
  for (const mapId of Object.keys(WORLD_MAPS)) {
    const arena = { getWorldMap: () => mapId, getWaveRadius: () => radius };
    const store = createSpawnStore(arena);
    const presets = open(mapId);
    store.save({ ...patrol, limit: 9 }, { asDefault: true });
    presets.save('Straż bramy', patrol);
    presets.save('Peace', quiet);
    const file = new Blob([exportSpawnCollection(mapId, presets.snapshot(store), radius)]);
    const imported = await importSpawnCollection(file, mapId, radius);
    presets.delete('Peace');
    presets.save('Obsolete', quiet);
    store.save({ ...patrol, limit: 11 }, { asDefault: true });
    presets.replaceCollection(imported, store);
    imported.mapDefault.limit = 1;
    assert.deepEqual(open(mapId).names(), ['Peace', 'Straż bramy']);
    assert.deepEqual(open(mapId).load('Straż bramy'), patrol);
    assert.deepEqual(open(mapId).load('Peace'), quiet);
    assert.equal(createSpawnStore(arena).readDefault().limit, 9);
    assert.equal(createSpawnStore(arena).read().limit, 11);
  }
});

test('native Thornwatch encounters survive importing a personal default and an empty collection', async t => {
  device(t);
  const arena = { getWorldMap: () => 'tower', getWaveRadius: () => radius };
  const presets = open('tower');
  const store = createSpawnStore(arena);
  const native = store.read();
  const file = new Blob([exportSpawnCollection('tower', presets.snapshot(store), radius)]);
  presets.replaceCollection({ presets: [{ name: 'Guard', settings: patrol }], mapDefault: quiet }, store);
  const reopened = createSpawnStore(arena);
  assert.deepEqual(reopened.read(), native);
  assert.ok(reopened.prepopulate);
  assert.deepEqual(reopened.readDefault(), quiet);
  presets.replaceCollection(await importSpawnCollection(file, 'tower', radius), reopened);
  assert.equal(reopened.hasDefault, false);
  assert.deepEqual(reopened.readDefault(), native);
  assert.deepEqual(open('tower').names(), []);
});

test('collection import rejects invalid or incomplete snapshots, collisions and wrong file types', async () => {
  const item = { name: 'Camp', settings: patrol };
  const good = JSON.parse(exportSpawnCollection('citadel', { presets: [item], mapDefault: null }, radius));
  const read = patch => importSpawnCollection(new Blob([JSON.stringify({ ...good, ...patch })]), 'citadel', radius);
  for (const patch of [
    { presets: null }, { presets: [item, { ...item, name: ' CAMP ' }] },
    { presets: [item, { ...item, name: ' ' }] }, { presets: [item, { name: 'Bad', settings: {} }] },
    { mapDefault: undefined }, { mapDefault: { ...quiet, limit: 25 } },
    { version: 2 }, { mapId: 'tower' }, { format: 'husar-souls/spawn-zones' },
  ]) await assert.rejects(read(patch));
  await assert.rejects(importSpawnCollection({ size: 16 * 1024 * 1024 + 1 }, 'citadel', radius), /16 MiB/);
  await assert.rejects(importSpawnLayout(new Blob([JSON.stringify(good)]), 'citadel', radius), /spawn layout/);
});

test('a failed default write rolls back preset replacement on disk and in memory', t => {
  const { storage, data } = device(t);
  const store = createSpawnStore({ getWorldMap: () => 'citadel', getWaveRadius: () => radius });
  const presets = open();
  store.save(patrol, { asDefault: true });
  presets.save('Keep', patrol);
  const before = new Map(data);
  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === 'husar_spawns_v1_citadel') throw Error('quota');
    write(key, value);
  };
  assert.throws(() => presets.replaceCollection({ presets: [], mapDefault: quiet }, store), /quota/);
  assert.deepEqual(data, before);
  assert.deepEqual(presets.names(), ['Keep']);
  assert.deepEqual(store.readDefault(), patrol);
  assert.deepEqual(store.read(), patrol);
});

test('merge adds new names, skips identical matches and independently resolves each conflict', t => {
  device(t);
  const store = createSpawnStore({ getWorldMap: () => 'citadel', getWaveRadius: () => radius });
  store.save(patrol, { asDefault: true });
  const presets = open();
  for (const name of ['Local', 'Camp', 'West', 'East', 'North']) presets.save(name, patrol);
  const local = presets.snapshot(store);
  const incoming = {
    presets: [
      { name: 'CAMP', settings: patrol }, { name: 'west', settings: quiet },
      { name: 'East', settings: quiet }, { name: 'North', settings: quiet },
      { name: 'New', settings: quiet }, { name: 'West (2)', settings: patrol },
    ],
    mapDefault: null,
  };
  const plan = planSpawnMerge(local, incoming);
  assert.deepEqual([plan.added, plan.identical, plan.conflicts.length], [2, 1, 3]);
  assert.equal(plan.defaultConflict, true);
  assert.equal(plan.conflicts[0].copyName, 'west (3)');
  const preview = plan.resolve();
  assert.equal(preview.presets.length, 7);
  assert.deepEqual(preview.mapDefault, patrol);
  preview.presets[0].settings.limit = 0;
  assert.deepEqual(local.presets[0].settings, patrol);
  assert.deepEqual(presets.snapshot(store), local);

  const merged = plan.resolve(new Map([['West', 'both'], ['East', 'incoming']]), 'incoming');
  presets.replaceCollection(merged, store);
  const reopened = open();
  assert.equal(reopened.names().length, 8);
  for (const name of ['Local', 'Camp', 'West', 'West (2)', 'North']) assert.deepEqual(reopened.load(name), patrol);
  for (const name of ['west (3)', 'East', 'New']) assert.deepEqual(reopened.load(name), quiet);
  assert.equal(store.hasDefault, false);
  assert.deepEqual(store.read(), patrol);
});

test('copy names respect the Unicode length bound and avoid collisions after truncation', () => {
  const prefix = 'Ż'.repeat(PRESET_NAME_LIMIT - 1);
  const names = [prefix + 'a', prefix + 'b'];
  const collection = settings => ({ presets: names.map(name => ({ name, settings })), mapDefault: null });
  const plan = planSpawnMerge(collection(patrol), collection(quiet));
  const result = plan.resolve(new Map(names.map(name => [name, 'both'])));
  assert.equal(new Set(result.presets.map(item => item.name)).size, 4);
  assert.ok(result.presets.every(item => [...item.name].length <= PRESET_NAME_LIMIT));
  assert.equal(plan.defaultConflict, false);
  assert.doesNotThrow(() => exportSpawnCollection('citadel', result, radius));
});

test('default-only merges support built-in and personal settings without applying them', t => {
  device(t);
  const arena = { getWorldMap: () => 'tower', getWaveRadius: () => radius };
  const store = createSpawnStore(arena);
  const presets = open('tower');
  const local = presets.snapshot(store);
  const plan = planSpawnMerge(local, { presets: [], mapDefault: quiet });
  assert.equal(plan.defaultConflict, true);
  assert.deepEqual(plan.resolve(), local);
  presets.replaceCollection(plan.resolve(new Map(), 'incoming'), store);
  assert.deepEqual(createSpawnStore(arena).readDefault(), quiet);
  assert.ok(store.prepopulate);
  assert.deepEqual(store.read(), createSpawnStore(arena).read());
});

test('a concurrent preset edit invalidates a reviewed merge without changing the map default', t => {
  device(t);
  const store = createSpawnStore({ getWorldMap: () => 'citadel', getWaveRadius: () => radius });
  const presets = open();
  const plan = planSpawnMerge(presets.snapshot(store), { presets: [], mapDefault: quiet });
  open().save('Another tab', patrol);
  assert.throws(() => presets.replaceCollection(plan.resolve(new Map(), 'incoming'), store), /changed elsewhere/);
  assert.equal(store.hasDefault, false);
  assert.deepEqual(open().names(), ['Another tab']);
});

test('all-map JSON uses each actual map radius, includes empty collections and excludes active layouts', async t => {
  device(t);
  const arena = createHeadlessArena(t);
  const active = arena.getWorldMap();
  const store = createSpawnStore(arena);
  store.save(patrol);
  const far = { ...patrol, zones: [{ ...patrol.zones[0], x: 150 }] };
  openSpawnPresets('volcano', arena.getWaveRadius(20, 'volcano')).save('Far', far);
  const { maps } = openSpawnBackup(arena, store);
  const json = exportAllMaps(maps, arena);
  assert.deepEqual(await importAllMaps(new Blob([json]), arena), maps);
  assert.equal(arena.getWorldMap(), active);
  assert.deepEqual(maps.map(m => m.mapId), Object.keys(WORLD_MAPS));
  assert.deepEqual(maps.find(m => m.mapId === 'volcano').presets[0].settings, far);
  assert.deepEqual(maps.find(m => m.mapId === 'citadel').presets, []);
  assert.ok(maps.every(m => m.mapDefault === null));
  const invalid = JSON.parse(json);
  invalid.maps[0].mapDefault = far;
  await assert.rejects(importAllMaps(new Blob([JSON.stringify(invalid)]), arena), /Ash Citadel/);
});

const backupArena = { getWorldMap: () => 'citadel', getWaveRadius: () => radius };
const changes = { presets: [{ name: 'West', settings: quiet }], mapDefault: quiet };

test('all-map import rejects malformed, incomplete or duplicate maps before writing', async t => {
  const { data } = device(t);
  const { maps } = openSpawnBackup(backupArena, createSpawnStore(backupArena));
  const file = JSON.parse(exportAllMaps(maps, backupArena));
  for (const patch of [
    { version: 2 }, { format: 'husar-souls/spawn-presets' }, { maps: maps.slice(1) },
    { maps: [maps[1], ...maps.slice(1)] }, { maps: [{ ...maps[0], mapId: 'constructor' }, ...maps.slice(1)] },
    { maps: [...maps.slice(0, -1), { ...maps.at(-1), presets: [null] }] },
  ]) await assert.rejects(importAllMaps(new Blob([JSON.stringify({ ...file, ...patch })]), backupArena));
  assert.equal(data.size, 0);
});

test('one backup can merge, replace and skip independently while preserving active settings and cached maps', t => {
  device(t);
  let current = 'citadel';
  const arena = { ...backupArena, getWorldMap: () => current };
  const store = createSpawnStore(arena);
  for (current of Object.keys(WORLD_MAPS)) {
    open(current).save('West', patrol);
    open(current).save('Keep', patrol);
    store.save(patrol, { asDefault: true });
  }
  current = 'citadel';
  const backup = openSpawnBackup(arena, store);
  const merged = planSpawnMerge(backup.maps[0], changes).resolve(new Map([['West', 'both']]));
  const decisions = new Map([['citadel', merged], ['tower', changes], ['volcano', { ...changes, mapDefault: null }]]);
  assert.deepEqual(backup.commit(decisions), ['citadel', 'tower', 'volcano']);
  assert.deepEqual(open().names(), ['Keep', 'West', 'West (2)']);
  assert.deepEqual(open('highlands').names(), ['Keep', 'West']);
  assert.deepEqual(open('tower').names(), ['West']);
  assert.deepEqual(store.readDefault(), patrol);
  current = 'tower';
  assert.deepEqual(store.readDefault(), quiet);
  assert.deepEqual(store.read(), patrol);
  current = 'volcano';
  assert.equal(store.hasDefault, false);
  assert.deepEqual(store.read(), patrol);
});

test('all-map commit checks for stale data and restores earlier maps after a late quota failure', t => {
  const { data, storage } = device(t);
  open().save('Old', patrol);
  const store = createSpawnStore(backupArena);
  const stale = openSpawnBackup(backupArena, store);
  open('tower').save('New', patrol);
  const before = new Map(data);
  const decisions = new Map([['citadel', changes], ['tower', changes]]);
  assert.throws(() => stale.commit(decisions), /changed elsewhere/);
  assert.deepEqual(data, before);
  const backup = openSpawnBackup(backupArena, store);
  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === 'husar_spawns_v1_tower') throw Error('quota');
    write(key, value);
  };
  assert.throws(() => backup.commit(decisions), /restored/);
  assert.deepEqual(data, before);
  assert.equal(store.hasDefault, false);
});
