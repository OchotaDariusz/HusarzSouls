import { PRESET_NAME_LIMIT } from './SpawnPresets.js';

// Both the store and importer produce canonical snapshots via validateSpawnSettings.
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/** Plan a merge of validated snapshots. All decisions stay local until the editor commits. */
export function planSpawnMerge(local, incoming) {
  const saved = new Map(local.presets.map(item => [item.name.toLowerCase(), item]));
  const reserved = new Set(saved.keys());
  for (const item of incoming.presets) reserved.add(item.name.toLowerCase());

  // Reserve every original name before allocating copies, including later file entries.
  const counters = new Map();
  function copyName(name) {
    const chars = [...name];
    const prefix = chars.slice(0, PRESET_NAME_LIMIT - 4).join('').toLowerCase();
    let number = counters.get(prefix) ?? 2;
    let candidate;
    do {
      const suffix = ' (' + number++ + ')';
      candidate = chars.slice(0, PRESET_NAME_LIMIT - suffix.length).join('').trimEnd() + suffix;
    } while (reserved.has(candidate.toLowerCase()));
    counters.set(prefix, number);
    reserved.add(candidate.toLowerCase());
    return candidate;
  }

  const conflicts = [];
  let added = 0, identical = 0;
  for (const item of incoming.presets) {
    const key = item.name.toLowerCase();
    const existing = saved.get(key);
    if (!existing) {
      saved.set(key, item);
      added++;
    } else if (same(existing.settings, item.settings)) {
      identical++;
    } else {
      conflicts.push({ existing, incoming: item, copyName: copyName(item.name) });
    }
  }

  return {
    added, identical, conflicts,
    defaultConflict: !same(local.mapDefault, incoming.mapDefault),
    resolve(choices = new Map(), defaultChoice = 'local') {
      const result = new Map(saved);
      for (const { existing, incoming: item, copyName } of conflicts) {
        const choice = choices.get(existing.name) ?? 'local';
        if (choice === 'incoming') result.set(existing.name.toLowerCase(), item);
        else if (choice === 'both') result.set(copyName.toLowerCase(), { ...item, name: copyName });
        else if (choice !== 'local') throw new Error('Invalid preset choice.');
      }
      if (!['local', 'incoming'].includes(defaultChoice)) throw new Error('Invalid default choice.');
      const mapDefault = defaultChoice === 'incoming' ? incoming.mapDefault : local.mapDefault;
      return structuredClone({ presets: [...result.values()], mapDefault });
    },
  };
}
