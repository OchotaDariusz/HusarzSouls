import { validateSpawnSettings } from './SpawnZones.js';

export const spawnPresetsKey = mapId => 'husar_spawn_presets_v1_' + mapId;
export const PRESET_NAME_LIMIT = 40;

function cleanName(value) {
  const name = typeof value === 'string' ? value.normalize().trim().replace(/\s+/gu, ' ') : '';
  if (!/[^\p{C}\s]/u.test(name) || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    throw new Error('Enter a visible preset name.');
  }
  if ([...name].length > PRESET_NAME_LIMIT) {
    throw new Error(`Use up to ${PRESET_NAME_LIMIT} characters.`);
  }
  return name;
}

/** Reject an entire imported collection if even one snapshot cannot be restored. */
export function validateCollection(data, radius) {
  if (!Array.isArray(data.presets)) throw new Error('Missing preset list.');
  const names = new Set();
  const presets = data.presets.map(record => {
    const name = cleanName(record?.name);
    const id = name.toLowerCase();
    if (names.has(id)) throw new Error('Duplicate preset name in collection.');
    names.add(id);
    return { name, settings: validateSpawnSettings(record.settings, radius) };
  });
  const mapDefault = data.mapDefault === null ? null : validateSpawnSettings(data.mapDefault, radius);
  return { presets, mapDefault };
}

/**
 * Open one battleground's named snapshots for an editor session. They use a
 * separate key so even restoring the built-in layout leaves presets intact.
 * Nothing is added to the list until the storage write succeeds.
 */
export function openSpawnPresets(mapId, radius) {
  const key = spawnPresetsKey(mapId);
  const validate = settings => validateSpawnSettings(settings, radius);
  const read = () => {
    try { return localStorage.getItem(key); }
    catch { throw new Error('Device storage is unavailable. Use JSON files to keep layouts.'); }
  };
  let original = read();
  let records;
  try { records = JSON.parse(original ?? '[]'); } catch { /* Handled below. */ }
  if (!Array.isArray(records)) throw new Error('Cannot read this map’s presets. The stored data is damaged.');

  let entries = new Map();
  let skipped = 0;
  for (const record of records) {
    try {
      const name = cleanName(record?.name);
      const id = name.toLowerCase();
      if (entries.has(id)) { skipped++; continue; }
      entries.set(id, { name, settings: validate(record.settings) });
    } catch { skipped++; }
  }

  function find(name) {
    const entry = entries.get(name.toLowerCase());
    if (!entry) throw new Error('Select an existing preset.');
    return entry;
  }

  function commit(next, writeDefault) {
    if (read() !== original) throw new Error('Presets changed elsewhere. Reopen Spawn Zones before saving.');
    const text = JSON.stringify([...next.values()]);
    try { localStorage.setItem(key, text); }
    catch { throw new Error('Could not write presets. Check device storage or export the draft as JSON.'); }
    // A failed second write must leave the previous list and in-memory selection intact.
    if (writeDefault) {
      try { writeDefault(); }
      catch (error) {
        if (original == null) localStorage.removeItem(key);
        else localStorage.setItem(key, original);
        throw error;
      }
    }
    original = text;
    entries = next;
    skipped = 0;
  }

  function put(name, settings, previous) {
    const label = cleanName(name);
    const id = label.toLowerCase();
    if (entries.has(id) && entries.get(id) !== previous) {
      throw new Error('This map already has that name. Choose another or update the existing preset.');
    }
    const next = new Map(entries);
    if (previous) next.delete(previous.name.toLowerCase());
    next.set(id, { name: label, settings: validate(settings) });
    commit(next);
    return label;
  }

  return {
    get skipped() { return skipped; },
    snapshot(store) {
      if (skipped) throw new Error('Cannot export a complete collection with damaged presets.');
      if (read() !== original) throw new Error('Presets changed elsewhere. Reopen Spawn Zones.');
      return {
        presets: structuredClone([...entries.values()]),
        mapDefault: store.hasDefault ? store.readDefault() : null,
      };
    },
    replaceCollection(data, store) {
      const { presets, mapDefault } = validateCollection(data, radius);
      const next = new Map(presets.map(record => [record.name.toLowerCase(), record]));
      commit(next, () => store.replaceDefault(mapDefault));
    },
    names: () => [...entries.values()].map(entry => entry.name).sort((a, b) => a.localeCompare(b)),
    load: name => validate(find(name).settings),
    save: (name, settings) => put(name, settings),
    update(name, settings) {
      const entry = find(name);
      return put(entry.name, settings, entry);
    },
    rename(name, newName) {
      const entry = find(name);
      return put(newName, entry.settings, entry);
    },
    delete(name) {
      const next = new Map(entries);
      next.delete(find(name).name.toLowerCase());
      commit(next);
    },
  };
}
