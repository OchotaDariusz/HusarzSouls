export const ENEMY_TYPES = {
  cultist: 'Hollow Cultist',
  elder: 'Hollow Elder',
  eliteCultist: 'Elite Cultist',
  eliteElder: 'Elite Elder',
  boss: 'Arch-Hollow Prelate',
  colossus: 'Cinder Colossus',
};
export const MAX_ZONES = 24;
export const MAX_POPULATION = 24;
export const MAX_INTERVAL = 300;
export const GUARD_RADIUS = 12;
export const CLEARANCE = { wall: 3, ward: 5, sanctuary: 3, obstacle: 1.6, hazard: 2, enemy: 5 };

export function isBossType(type) {
  return type === 'boss' || type === 'colossus';
}

// Keep v1's type as the single-enemy fallback for older layouts and clients.
export function zoneTypes(zone) {
  return zone.types ?? [zone.type];
}

function integer(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

export function spawnSettings(input, radius) {
  const zones = [];
  const edge = Math.floor(radius - CLEARANCE.wall);
  for (const zone of Array.isArray(input?.zones) ? input.zones : []) {
    if (!zone || !Number.isSafeInteger(zone.id) || zone.id < 1 ||
        zones.some(z => z.id === zone.id) ||
        !Number.isFinite(zone.x) || !Number.isFinite(zone.z)) continue;
    const choices = Array.isArray(zone.types) ? zone.types : [zone.type];
    const types = [...new Set(choices.filter(type => typeof type === 'string' && Object.hasOwn(ENEMY_TYPES, type)))];
    if (!types.length) continue;
    const scale = Math.min(1, edge / Math.hypot(zone.x, zone.z));
    zones.push({
      id: zone.id, type: types[0], types, enabled: zone.enabled !== false,
      x: Math.trunc(zone.x * scale), z: Math.trunc(zone.z * scale),
      radius: integer(zone.radius, 3, edge, 12),
      interval: integer(zone.interval, 1, MAX_INTERVAL, 10),
      limit: integer(zone.limit, 1, MAX_POPULATION, 3),
    });
    if (zones.length === MAX_ZONES) break;
  }
  return {
    custom: input?.custom === true,
    limit: integer(input?.limit, 0, MAX_POPULATION, 5),
    zones,
  };
}

export const gatePost = { id: 4, type: 'boss', x: 0, z: 68, radius: 4, interval: 180, limit: 1 };

export function guardZone(settings) {
  if (!settings?.custom) return gatePost;
  if (!settings.limit) return null;
  let closest = null;
  let best = GUARD_RADIUS;
  for (const zone of settings.zones) {
    // A regular enemy can never unlock the gate, so reserve a boss-only post.
    if (!zone.enabled || !zoneTypes(zone).every(isBossType)) continue;
    const distance = Math.hypot(zone.x - gatePost.x, zone.z - gatePost.z);
    if (distance < best) {
      closest = zone;
      best = distance;
    }
  }
  return closest;
}

const towerPatrols = {
  custom: true, limit: 6,
  zones: [
    { id: 1, type: 'cultist', x: 5, z: 22, radius: 7, interval: 12, limit: 2 },
    { id: 2, type: 'elder', x: -5, z: 46, radius: 10, interval: 16, limit: 2 },
    { id: 3, type: 'eliteCultist', x: 0, z: 59, radius: 6, interval: 35, limit: 1 },
    gatePost,
  ],
};

/**
 * Check a complete layout before accepting an external file or saved default.
 * Regular v1 saves retain the more forgiving migration in spawnSettings().
 */
export function validateSpawnSettings(input, radius) {
  const edge = Math.floor(radius - CLEARANCE.wall);
  const check = (number, min, max, label) => {
    if (!Number.isInteger(number) || number < min || number > max) {
      throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
    }
  };
  if (typeof input?.custom !== 'boolean') throw new Error('Missing or invalid custom zone setting.');
  check(input.limit, 0, MAX_POPULATION, 'Map limit');
  if (!Array.isArray(input.zones) || input.zones.length > MAX_ZONES) {
    throw new Error(`The layout must contain a list of up to ${MAX_ZONES} zones.`);
  }
  const ids = new Set();
  for (const [i, zone] of input.zones.entries()) {
    const label = `Zone ${i + 1}`;
    if (!Number.isSafeInteger(zone?.id) || zone.id < 1 || ids.has(zone.id)) {
      throw new Error(`${label} needs a unique positive ID.`);
    }
    ids.add(zone.id);
    if (typeof zone.enabled !== 'boolean') throw new Error(`${label} needs an enabled flag.`);
    const types = Object.hasOwn(zone, 'types') ? zone.types : [zone.type];
    if (!Array.isArray(types) || !types.length || types.length > Object.keys(ENEMY_TYPES).length ||
        types.some(type => typeof type !== 'string' || !Object.hasOwn(ENEMY_TYPES, type)) ||
        new Set(types).size !== types.length || (Object.hasOwn(zone, 'type') && zone.type !== types[0])) {
      throw new Error(`${label} has missing, conflicting or invalid enemy types.`);
    }
    if (!Number.isInteger(zone.x) || !Number.isInteger(zone.z) || Math.hypot(zone.x, zone.z) > edge) {
      throw new Error(`${label} needs whole X and Z coordinates inside this map.`);
    }
    check(zone.radius, 3, edge, label + ' radius');
    check(zone.interval, 1, MAX_INTERVAL, label + ' spawn interval');
    check(zone.limit, 1, MAX_POPULATION, label + ' limit');
  }
  return spawnSettings(input, radius);
}

export const spawnSettingsKey = mapId => 'husar_spawns_v1_' + mapId;

export function createSpawnStore(arena) {
  const cache = new Map();
  const key = () => spawnSettingsKey(arena.getWorldMap());
  const normalize = value => spawnSettings(value, arena.getWaveRadius(20));
  const builtIn = () => arena.getWorldMap() === 'tower' ? towerPatrols : null;

  function entry() {
    const id = key();
    if (!cache.has(id)) {
      let saved, mapDefault, raw;
      try { raw = localStorage.getItem(id); saved = JSON.parse(raw); } catch { /* Session only */ }
      if (saved?.mapDefault) {
        try {
          mapDefault = validateSpawnSettings(saved.mapDefault, arena.getWaveRadius(20));
        } catch { /* Keep the active layout if its separate default is damaged. */ }
      }
      // A collection can change the default while built-in encounters remain active.
      const active = Array.isArray(saved?.zones) ? normalize(saved)
        : saved?.usingBuiltIn ? null : mapDefault ?? null;
      cache.set(id, { active, mapDefault, raw });
    }
    return cache.get(id);
  }

  return {
    invalidate(mapId) { cache.delete(spawnSettingsKey(mapId)); },
    read() {
      const { active } = entry();
      return normalize(active ?? builtIn());
    },
    readDefault: () => normalize(entry().mapDefault ?? builtIn()),
    get hasDefault() { return Boolean(entry().mapDefault); },
    get prepopulate() {
      const { active } = entry();
      return arena.getWorldMap() === 'tower' && !active;
    },
    /** Change only the stored default. Fail before changing the cached state. */
    replaceDefault(value) {
      const current = entry();
      const mapDefault = value === null ? null : validateSpawnSettings(value, arena.getWaveRadius(20));
      const raw = JSON.stringify({ ...(current.active ?? { usingBuiltIn: true }), mapDefault });
      if (localStorage.getItem(key()) !== current.raw) {
        throw new Error('Map settings changed elsewhere. Reload before importing.');
      }
      localStorage.setItem(key(), raw);
      cache.set(key(), { active: current.active, mapDefault, raw });
    },
    // Store both snapshots in a single write. Keep the v1 active fields at the
    // top level, and never let a later ordinary save replace the map default.
    save(value, { asDefault = false } = {}) {
      const active = normalize(value);
      const mapDefault = asDefault ? active : entry().mapDefault;
      const raw = JSON.stringify({ ...active, mapDefault });
      cache.set(key(), { active, mapDefault, raw });
      try {
        localStorage.setItem(key(), raw);
        return true;
      } catch {
        return false;
      }
    },
    // Removing the override also restores the original instant tower patrols.
    restoreBuiltIn() {
      cache.set(key(), { active: null, mapDefault: null, raw: null });
      try {
        localStorage.removeItem(key());
        return true;
      } catch {
        return false;
      }
    },
  };
}
