import { WORLD_MAPS } from '../scene/WorldMaps.js';
import { spawnPresetsKey, validateCollection } from './SpawnPresets.js';
import { spawnSettingsKey } from './SpawnZones.js';

/** Capture both storage records per map without loading a scene or changing the active run. */
export function openSpawnBackup(arena, store) {
  const originals = new Map();
  function read(key) {
    const raw = localStorage.getItem(key);
    originals.set(key, raw);
    return raw === null ? undefined : JSON.parse(raw);
  }

  const maps = Object.keys(WORLD_MAPS).map(mapId => {
    try {
      const presets = read(spawnPresetsKey(mapId));
      const saved = read(spawnSettingsKey(mapId));
      const data = { presets: presets === undefined ? [] : presets, mapDefault: saved?.mapDefault ?? null };
      return { mapId, ...validateCollection(data, arena.getWaveRadius(20, mapId)) };
    } catch (error) {
      throw new Error(WORLD_MAPS[mapId].name + ' — ' + error.message);
    }
  });

  // Only change the default field. Preserve native patrols and legacy default-only saves.
  function withDefault(raw, mapDefault) {
    const saved = JSON.parse(raw);
    const active = Array.isArray(saved?.zones) ? saved
      : saved?.usingBuiltIn ? { usingBuiltIn: true } : saved?.mapDefault ?? { usingBuiltIn: true };
    return JSON.stringify({ ...active, mapDefault });
  }

  function commit(decisions) {
    const writes = new Map();
    const changed = [];
    for (const local of maps) {
      const id = local.mapId;
      if (!decisions.has(id)) continue;
      const next = validateCollection(decisions.get(id), arena.getWaveRadius(20, id));
      const presets = spawnPresetsKey(id), settings = spawnSettingsKey(id);
      for (const key of [presets, settings]) {
        if (localStorage.getItem(key) !== originals.get(key)) {
          throw new Error(WORLD_MAPS[id].name + ' changed elsewhere. Reopen the backup before importing.');
        }
      }
      if (JSON.stringify(local.presets) !== JSON.stringify(next.presets)) {
        writes.set(presets, JSON.stringify(next.presets));
      }
      if (JSON.stringify(local.mapDefault) !== JSON.stringify(next.mapDefault)) {
        writes.set(settings, withDefault(originals.get(settings), next.mapDefault));
      }
      if (writes.has(settings) || writes.has(presets)) changed.push(id);
    }

    // localStorage has no multi-key transaction. Undo completed writes in reverse on failure.
    const written = [];
    try {
      for (const [key, value] of writes) {
        localStorage.setItem(key, value);
        written.push(key);
      }
    } catch {
      let failed = false;
      for (const key of written.reverse()) {
        try {
          const previous = originals.get(key);
          if (previous === null) localStorage.removeItem(key);
          else localStorage.setItem(key, previous);
        } catch { failed = true; }
      }
      if (failed) throw new Error('Storage failed during recovery. Reload and verify your saved collections.');
      throw new Error('Could not save the backup. Previous collections restored. Check device storage.');
    }
    for (const id of changed) if (writes.has(spawnSettingsKey(id))) store.invalidate(id);
    return changed;
  }
  return { maps, commit };
}
