import { WORLD_MAPS } from '../scene/WorldMaps.js';
import { validateSpawnSettings } from './SpawnZones.js';

const FORMAT = 'husar-souls/spawn-zones';
const VERSION = 1;
const MAX_BYTES = 64 * 1024;

/** Serialize the current map's draft, excluding local defaults and runtime state. */
export function exportSpawnLayout(mapId, draft, radius) {
  if (!Object.hasOwn(WORLD_MAPS, mapId)) throw new Error('Unknown battleground.');
  const settings = validateSpawnSettings(draft, radius);
  // Only legacy saves need a redundant single type alongside the pool.
  settings.zones = settings.zones.map(({ type, ...zone }) => zone);
  return JSON.stringify({ format: FORMAT, version: VERSION, mapId, settings }, null, 2) + '\n';
}

/** Return a validated, detached draft. Reading a file never changes the map or any saved layout. */
export async function importSpawnLayout(file, mapId, radius) {
  if (file.size > MAX_BYTES) throw new Error('Choose a JSON file no larger than 64 KiB.');
  let text;
  try {
    text = await file.text();
  } catch {
    throw new Error('Could not read the file. Try selecting it again.');
  }
  let layout;
  try {
    layout = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON. Check the file syntax and try again.');
  }
  if (layout?.format !== FORMAT) throw new Error('Choose a Husar Souls spawn layout JSON file.');
  if (layout.version !== VERSION) throw new Error('Unsupported spawn layout version.');
  if (typeof layout.mapId !== 'string' || !Object.hasOwn(WORLD_MAPS, layout.mapId)) {
    throw new Error('The layout has an unknown battleground.');
  }
  if (layout.mapId !== mapId) {
    throw new Error(`This layout belongs to ${WORLD_MAPS[layout.mapId].name}. Select that battleground first.`);
  }
  return validateSpawnSettings(layout.settings, radius);
}
