import { TOWER_Z } from '../scene/TowerRoad.js';

const threshold = TOWER_Z - 9;
const landing = TOWER_Z - 3;

export function createTowerGate(arena, enemyManager) {
  let conquered = false;
  let regent = null;
  let guard = null;
  let unlocked = false;
  let inside = false;

  function setInside(value) {
    if (value) {
      regent = enemyManager?.enterTower?.(conquered);
    } else {
      conquered ||= regent?.state === 'dead';
      enemyManager?.leaveTower?.();
      regent = null;
    }
    inside = value;
    arena.showTowerInterior(value);
  }

  return {
    threshold,
    get inside() { return inside; },
    get unlocked() { return unlocked; },
    reset() {
      if (inside) setInside(false);
      conquered = false;
      guard = null;
      unlocked = false;
    },
    track(enemy) {
      guard = enemy;
      if (enemy) enemy.guardPost = { x: enemy.root.position.x, z: enemy.root.position.z };
    },
    defeated(enemy) {
      if (!enemy?.isBoss || enemy.state !== 'dead' || enemy !== guard || arena.getWorldMap() !== 'tower') return false;
      guard = null;
      unlocked = true;
      return true;
    },
    nearDoor(pos) {
      if (regent && regent.state !== 'seated' && regent.state !== 'dead') return false;
      return arena.getWorldMap() === 'tower' &&
        Math.hypot(pos.x, pos.z - (inside ? landing - 1 : threshold)) <= 2.4;
    },
    use(pos) {
      if (!unlocked || !this.nearDoor(pos)) return false;
      setInside(!inside);
      pos.set(0, 0, inside ? landing : threshold - 4);
      return true;
    },
    leave(pos) {
      if (!inside) return;
      setInside(false);
      pos.set(0, 0, threshold);
    },
    constrainCamera(player, camera) {
      // Shorten the boom along its viewing ray before it intersects masonry.
      const dx = camera.x - player.x;
      const dz = camera.z - player.z;
      const z = player.z - TOWER_Z;
      const a = dx * dx + dz * dz;
      if (!a) return;
      const b = player.x * dx + z * dz;
      const clearance = 5.85 ** 2 - player.x ** 2 - z ** 2;
      let t = Math.min(1, (-b + Math.sqrt(b * b + a * clearance)) / a);
      // The high back of the throne can otherwise pass between camera and knight.
      const offset = z - 4.12;
      const projection = player.x * dx + offset * dz;
      const discriminant = projection ** 2 - a * (player.x ** 2 + offset ** 2 - 1.4 ** 2);
      if (projection < 0 && discriminant > 0) {
        t = Math.min(t, (-projection - Math.sqrt(discriminant)) / a);
      }
      camera.x = player.x + dx * t;
      camera.z = player.z + dz * t;
      camera.y = 1.45 + (camera.y - 1.45) * t;
    },
    constrain: constrainChamber,
  };
}

export function constrainChamber(pos) {
  // Leave space behind the player for the camera and around the throne dais.
  const dz = pos.z - TOWER_Z;
  const scale = Math.min(1, 4.5 / Math.hypot(pos.x, dz));
  pos.x *= scale;
  pos.z = TOWER_Z + dz * scale;
  const fromThrone = pos.z - (TOWER_Z + 3.9);
  if (Math.abs(pos.x) < 1.65 && fromThrone > -1.65) pos.z = TOWER_Z + 2.25;
}
