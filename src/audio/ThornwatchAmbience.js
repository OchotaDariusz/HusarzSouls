import { TOWER_Z } from '../scene/TowerRoad.js';
import { createSoundBank } from './SoundBank.js';

export const roadFiles = {
  ruins: ['world/thornwatch-ruins.wav'], // vOmf0NBsxUGhBU3zat1N
  forest: ['world/thornwatch-forest.wav'], // 0TiKstBF2QtVWCGOcEJn
  tower: ['world/thornwatch-tower.wav'], // 1suJ44wXh673BqxSCkUz
};

// Fade across the broken abbey walls and the clearing before the gate.
// Distance keeps the forest audible beside the tower when roaming off-road.
function proximity(distance, inner, outer) {
  const t = Math.max(0, Math.min(1, (outer - distance) / (outer - inner)));
  return t * t * (3 - 2 * t);
}

export function roadMix({ x, z }) {
  const ruins = proximity(Math.hypot(x, z), 9, 27);
  const tower = proximity(Math.hypot(x, z - TOWER_Z), 13, 32);
  // Equal power for uncorrelated recordings. The two landmark discs never overlap.
  return { ruins: Math.sqrt(ruins), forest: Math.sqrt(1 - ruins - tower), tower: Math.sqrt(tower) };
}

export function createThornwatchAmbience(ctx, spatialGain) {
  const wind = ctx.createGain();
  wind.connect(spatialGain);
  let loading = null;
  let layers = null;

  async function load() {
    const bank = createSoundBank(ctx, spatialGain, null, roadFiles);
    await bank.ready;
    return Object.keys(roadFiles).map(cue => ({ cue, node: bank.loop(cue, spatialGain, 0) }));
  }

  function update(active, position) {
    if (active && !loading) {
      loading = load().then(result => { layers = result; });
    }
    if (!layers) return;
    const mix = active ? roadMix(position) : null;
    let power = 0;
    for (const { cue, node } of layers) {
      if (!node) continue;
      const weight = mix?.[cue] ?? 0;
      power += weight * weight;
      node.gain.setTargetAtTime(0.18 * weight, ctx.currentTime, 0.28);
    }
    // Restore the ordinary wind on other maps or if a local recording failed.
    wind.gain.setTargetAtTime(Math.sqrt(Math.max(0, 1 - power)), ctx.currentTime, 0.28);
  }

  return { wind, update };
}
