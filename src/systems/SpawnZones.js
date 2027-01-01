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

export function createSpawnStore(arena) {
  const cache = new Map();
  const defaults = new Set();
  const key = () => 'husar_spawns_v1_' + arena.getWorldMap();
  const normalize = value => spawnSettings(value, arena.getWaveRadius(20));
  return {
    read() {
      if (!cache.has(key())) {
        let saved;
        try { saved = JSON.parse(localStorage.getItem(key())); } catch { /* Session only */ }
        if (saved == null && arena.getWorldMap() === 'tower') {
          defaults.add(key());
          saved = towerPatrols;
        }
        cache.set(key(), normalize(saved));
      }
      return normalize(cache.get(key()));
    },
    get prepopulate() { return defaults.has(key()); },
    save(value) {
      defaults.delete(key());
      const settings = normalize(value);
      cache.set(key(), settings);
      try {
        localStorage.setItem(key(), JSON.stringify(settings));
        return true;
      } catch {
        return false;
      }
    },
  };
}
