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

function integer(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

export function spawnSettings(input, radius) {
  const zones = [];
  const edge = Math.floor(radius - 3);
  for (const zone of Array.isArray(input?.zones) ? input.zones : []) {
    if (!zone || !Number.isSafeInteger(zone.id) || zone.id < 1 ||
        zones.some(z => z.id === zone.id) || typeof zone.type !== 'string' || !Object.hasOwn(ENEMY_TYPES, zone.type) ||
        !Number.isFinite(zone.x) || !Number.isFinite(zone.z)) continue;
    const scale = Math.min(1, edge / Math.hypot(zone.x, zone.z));
    zones.push({
      id: zone.id, type: zone.type, enabled: zone.enabled !== false,
      x: Math.trunc(zone.x * scale), z: Math.trunc(zone.z * scale),
      radius: integer(zone.radius, 3, edge, 12),
      interval: integer(zone.interval, 1, 300, 10),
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
  let best = 12;
  for (const zone of settings.zones) {
    if (!zone.enabled || (zone.type !== 'boss' && zone.type !== 'colossus')) continue;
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
