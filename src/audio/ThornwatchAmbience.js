import { TOWER_Z } from '../scene/TowerRoad.js';
import { createSoundBank } from './SoundBank.js';

export const roadFiles = {
  ruins: ['world/thornwatch-ruins.wav'], // vOmf0NBsxUGhBU3zat1N
  forest: ['world/thornwatch-forest.wav'], // 0TiKstBF2QtVWCGOcEJn
  chamber: ['world/thornwatch-chamber.wav'], // rTZuyzZlIFnudgMAMye7
  torches: ['world/thornwatch-torches.wav'], // HuJ0La4CMj899IQ1Uc3S
  tower: ['world/thornwatch-tower.wav'], // 1suJ44wXh673BqxSCkUz
};

// Fade across the broken abbey walls and the clearing before the gate.
// Distance keeps the forest audible beside the tower when roaming off-road.
function proximity(distance, inner, outer) {
  const t = Math.max(0, Math.min(1, (outer - distance) / (outer - inner)));
  return t * t * (3 - 2 * t);
}

export function roadMix({ x, z }, interior = 0) {
  const ruins = proximity(Math.hypot(x, z), 9, 27);
  const tower = proximity(Math.hypot(x, z - TOWER_Z), 13, 32);
  // Equal power for uncorrelated recordings. The two landmark discs never overlap.
  const outside = Math.cos(interior * Math.PI / 2);
  const inside = Math.sin(interior * Math.PI / 2);
  // Fire comes forward near the perimeter sconces. Keep the total interior power steady.
  const fire = 0.32 + 0.24 * (1 - proximity(Math.hypot(x, z - TOWER_Z), 1, 4.5));
  return {
    ruins: outside * Math.sqrt(ruins),
    forest: outside * Math.sqrt(1 - ruins - tower),
    tower: outside * Math.sqrt(tower),
    chamber: inside * Math.sqrt(1 - fire * fire),
    torches: inside * fire,
  };
}

export function createThornwatchAmbience(ctx, spatialGain) {
  const wind = ctx.createGain();
  wind.connect(spatialGain);
  let loading = null;
  let layers = null;
  let interior = 0;
  let lastTime = ctx.currentTime;

  async function load() {
    const bank = createSoundBank(ctx, spatialGain, null, roadFiles);
    await bank.ready;
    return Object.keys(roadFiles).map(cue => ({ cue, node: bank.loop(cue, spatialGain, 0) }));
  }

  function update(active, position, inside = false) {
    // Follow the audio clock through hit-stop. Reversing at the threshold continues
    // from the current blend without restarting either recording.
    const step = (ctx.currentTime - lastTime) / 1.25;
    lastTime = ctx.currentTime;
    interior = active && inside ? Math.min(1, interior + step) : Math.max(0, interior - step);
    if (active && !loading) {
      loading = load().then(result => { layers = result; });
    }
    if (!layers) return;
    const mix = active ? roadMix(position, interior) : null;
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
