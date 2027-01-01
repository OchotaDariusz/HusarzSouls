// Match the existing stable distance sort, keeping only sources the mixer can play.
export function nearestWindAnchor(obstacles, player) {
  let nearest = null;
  let best = 26 * 26;
  for (const obstacle of obstacles) {
    if (obstacle.kind !== 'tree' && obstacle.kind !== 'gate') continue;
    const distance = (obstacle.x - player.x) ** 2 + (obstacle.z - player.z) ** 2;
    if (distance < best) {
      nearest = obstacle;
      best = distance;
    }
  }
  return nearest;
}

/** Reuse the output slots across frames. Only the first returned count are active. */
export function createFireSources(capacity) {
  const slots = Array.from({ length: capacity }, () => ({}));
  let count = 0;

  function offer(point, player, isHearth) {
    const distSq = (point.x - player.x) ** 2 + (point.z - player.z) ** 2;
    if (distSq > 22 * 22 || !capacity) return;
    if (count === capacity && distSq >= slots[count - 1].distSq) return;
    let i = Math.min(count, capacity - 1);
    const slot = slots[i];
    while (i > 0 && slots[i - 1].distSq > distSq) {
      slots[i] = slots[i - 1];
      i--;
    }
    slots[i] = slot;
    slot.x = point.x;
    slot.z = point.z;
    slot.y = isHearth ? 0.45 : 0.35;
    slot.distSq = distSq;
    slot.isHearth = isHearth;
    slot.intensity = isHearth ? 0.72 : 1 + (point.triggerFlash || 0) * 0.5;
    if (count < capacity) count++;
  }

  return {
    slots,
    select(player, hearth, hazards) {
      count = 0;
      if (hearth) offer(hearth, player, true);
      for (const h of hazards) {
        if (h.type === 'embers' && !(h.ringRef?.riseProgress < 0.45)) offer(h, player, false);
      }
      return count;
    },
  };
}
