import { guardZone } from './SpawnZones.js';
import { createTowerGate } from './TowerGate.js';
import { createWaveBreak } from './WaveBreak.js';

export function gameMode(value) {
  return value === 'open' ? 'open' : 'waves';
}

export const MAX_ROAMERS = 5;

function near(point, center, radius) {
  return (point.x - center.x) ** 2 + (point.z - center.z) ** 2 < radius ** 2;
}

function blocked(point, arena, enemies) {
  const radius = Math.hypot(point.x, point.z);
  return radius > arena.arenaRadius - 3 ||
        near(point, arena.safeAreaPos, arena.safeAreaRadius + 5) ||
        near(point, arena.sanctuaryPos, arena.sanctuaryRadius + 3) ||
        arena.obstacles.some(o => near(point, o, o.radius + 1.6)) ||
        arena.hazards.some(h => near(point, h, h.radius + 2)) ||
        enemies.some(e => near(point, e.root.position, 5));
}

function chooseInZone(zone, arena, player, enemies, random) {
  const { type } = zone;
  const isBoss = type === 'boss' || type === 'colossus';
  if (isBoss && enemies.some(e => e.isBoss)) return null;
  const distance = Math.hypot(zone.x - player.x, zone.z - player.z);
  if (distance > 50 + zone.radius || distance + zone.radius < 15) return null;
  const isElite = type === 'eliteCultist' || type === 'eliteElder';
  const assetKey = isElite ? (type === 'eliteElder' ? 'elder' : 'cultist') : type;
  // Sample the smaller disc, then test the intersection. Never spawn at the player's feet.
  for (let attempt = 0; attempt < 32; attempt++) {
    const center = zone.radius > 50 ? player : zone;
    const r = Math.sqrt(random()) * Math.min(zone.radius, 50);
    const angle = random() * Math.PI * 2;
    const x = center.x + r * Math.cos(angle);
    const z = center.z + r * Math.sin(angle);
    const point = { x, z };
    if (Math.hypot(x - zone.x, z - zone.z) > zone.radius ||
        near(point, player, 15) || !near(point, player, 50) || blocked(point, arena, enemies)) continue;
    const level = Math.max(isBoss ? 3 : 1, 1 + Math.floor(Math.hypot(x, z) / arena.arenaRadius * 4));
    return { x, z, level, assetKey, isElite, isBoss, zoneId: zone.id };
  }
  return null;
}

// Sample around the player, even near the edge of the large Caldera map.
// Reject blocked locations instead of snapping an enemy into view or into the ward.
export function chooseEncounter(arena, player, enemies, random = Math.random) {
  if (enemies.length >= MAX_ROAMERS) return null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const angle = random() * Math.PI * 2;
    const distance = 15 + random() * 10;
    const x = player.x + Math.cos(angle) * distance;
    const z = player.z + Math.sin(angle) * distance;
    const point = { x, z };
    const radius = Math.hypot(x, z);
    if (blocked(point, arena, enemies)) continue;

    const depth = radius / arena.arenaRadius;
    const level = 1 + Math.floor(depth * 4);
    const isBoss = depth >= 0.6 && !enemies.some(e => e.isBoss) && random() < 0.12;
    const isElite = !isBoss && random() < 0.12 + depth * 0.2;
    const assetKey = isBoss ? (random() < 0.5 ? 'boss' : 'colossus')
      : random() < 0.4 ? 'elder' : 'cultist';
    return { x, z, level, assetKey, isElite, isBoss };
  }
  return null;
}

// Simulation time only. No pending timers or spawn callbacks survive a mode change.
export function createEncounters({ arena, enemyManager, spawnStore, random = Math.random }) {
  const gate = createTowerGate(arena, enemyManager);
  let open = false;
  let delay = 0;
  const preparation = createWaveBreak({ freeTrade: () => open });

  let settings;
  let post;
  let timers;
  let cursor;
  let cleanup;

  function refreshSpawns() {
    settings = spawnStore?.read();
    post = arena.getWorldMap?.() === 'tower' ? guardZone(settings) : null;
    // Default road patrols are ready on approach. Editor zones respect their configured delay.
    timers = settings?.zones.map(zone => spawnStore.prepopulate ? 0 : zone.interval);
    cursor = cleanup = 0;
    delay = open ? 5 + random() * 4 : 0;
  }

  function tickZones(dt, player, lockedEnemy) {
    cleanup -= dt;
    if (cleanup <= 0) {
      enemyManager.retireDistantRoamers(player, lockedEnemy);
      cleanup = 2;
    }
    const { zones, limit } = settings;
    for (let i = 0; i < timers.length; i++) timers[i] -= dt;
    // Rotate priority when multiple zones are due. No bursts after a long frame.
    let live;
    for (let n = 0; n < zones.length; n++) {
      const i = (cursor + n) % zones.length;
      const zone = zones[i];
      const guardian = zone === post;
      if (!zone.enabled || timers[i] > 0 || (guardian && gate.unlocked)) continue;
      timers[i] = 1; // Retry blocked zones once per game second.
      live ??= enemyManager.enemies.filter(e => e.state !== 'dead');
      if (live.length >= limit || live.filter(e => e.zoneId === zone.id).length >= zone.limit) continue;
      const spec = chooseInZone(zone, arena, player, live, random);
      if (!spec) continue;
      const enemy = enemyManager.spawnRoamer(spec);
      if (guardian) gate.track(enemy);
      // A retired guardian must be available on the player's next approach.
      timers[i] = guardian && spawnStore.prepopulate ? 1 : zone.interval;
      cursor = (i + 1) % zones.length;
      break;
    }
  }

  function spawn(player) {
    // Automatic encounters reserve the boss slot for the tower guard.
    if (post && !gate.unlocked && enemyManager.enemies.length < MAX_ROAMERS) {
      const spec = chooseInZone(post, arena, player, enemyManager.enemies, random);
      if (spec) {
        gate.track(enemyManager.spawnRoamer(spec));
        return true;
      }
    }
    const spec = chooseEncounter(arena, player, enemyManager.enemies, random);
    if (!spec || (post && spec.isBoss)) return false;
    enemyManager.spawnRoamer(spec);
    return true;
  }

  return {
    preparation,
    gate,
    refreshSpawns,
    get open() { return open; },
    get hasGuardZone() { return Boolean(post); },
    reset(mode) {
      gate.reset();
      open = gameMode(mode) === 'open';
      preparation.reset();
      refreshSpawns();
      if (open) enemyManager.clearPreloadedWaves();
    },
    stage(wave) {
      if (open) {
        arena.openFullMap();
        return false;
      }
      return arena.setWaveExpansion(wave);
    },
    populate(wave, player) {
      if (!open) return enemyManager.spawnWave(wave);
      enemyManager.clearAllEnemies();
      if (settings?.custom) return;
      spawn(player);
      spawn(player);
    },
    beginBreak() {
      return !open && !preparation.active &&
        !enemyManager.enemies.some(e => e.state !== 'dead') && preparation.begin();
    },
    tick(dt, player, inWard, lockedEnemy) {
      if (!open) return preparation.tick(dt);
      if (inWard) return false;
      if (settings?.custom) {
        tickZones(dt, player, lockedEnemy);
        return false;
      }
      delay -= dt;
      if (delay <= 0) {
        enemyManager.retireDistantRoamers(player, lockedEnemy);
        // At most one addition per tick. Back off when crowded or terrain is blocked.
        delay = spawn(player) ? 6 + random() * 8 : 2;
      }
      return false;
    },
  };
}

export function killReward(enemy) {
  const level = enemy.level;
  if (enemy.isBoss) return { meterBase: 28, purseBonus: 55 + level * 10 };
  if (enemy.isElite) return { meterBase: 18, purseBonus: 32 + level * 5 };
  return { meterBase: 10, purseBonus: 16 + level * 3 };
}
