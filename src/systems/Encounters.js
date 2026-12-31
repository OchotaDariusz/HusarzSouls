import { createWaveBreak } from './WaveBreak.js';

export function gameMode(value) {
  return value === 'open' ? 'open' : 'waves';
}

export const MAX_ROAMERS = 5;

function near(point, center, radius) {
  return (point.x - center.x) ** 2 + (point.z - center.z) ** 2 < radius ** 2;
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
    if (radius > arena.arenaRadius - 3 ||
        near(point, arena.safeAreaPos, arena.safeAreaRadius + 5) ||
        near(point, arena.sanctuaryPos, arena.sanctuaryRadius + 3) ||
        arena.obstacles.some(o => near(point, o, o.radius + 1.6)) ||
        arena.hazards.some(h => near(point, h, h.radius + 2)) ||
        enemies.some(e => near(point, e.root.position, 5))) continue;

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
export function createEncounters({ arena, enemyManager, random = Math.random }) {
  let open = false;
  let delay = 0;
  const preparation = createWaveBreak({ freeTrade: () => open });

  function spawn(player) {
    const spec = chooseEncounter(arena, player, enemyManager.enemies, random);
    if (!spec) return false;
    enemyManager.spawnRoamer(spec);
    return true;
  }

  return {
    preparation,
    get open() { return open; },
    reset(mode) {
      open = gameMode(mode) === 'open';
      preparation.reset();
      delay = open ? 5 + random() * 4 : 0;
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
