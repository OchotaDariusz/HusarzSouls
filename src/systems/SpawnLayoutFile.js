import { WORLD_MAPS } from '../scene/WorldMaps.js';
import { validateSpawnSettings } from './SpawnZones.js';
import { validateCollection } from './SpawnPresets.js';

const COLLECTION = 'husar-souls/spawn-presets';
const COLLECTION_BYTES = 16 * 1024 * 1024;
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
  const layout = await readFile(file, mapId, FORMAT, MAX_BYTES);
  return validateSpawnSettings(layout.settings, radius);
}

/** A null default means use the game's native rules, including Thornwatch patrols. */
export function exportSpawnCollection(mapId, data, radius) {
  if (!Object.hasOwn(WORLD_MAPS, mapId)) throw new Error('Unknown battleground.');
  const collection = validateCollection(data, radius);
  const json = JSON.stringify({ format: COLLECTION, version: VERSION, mapId, ...collection }) + '\n';
  if (new Blob([json]).size > COLLECTION_BYTES) throw new Error('Collection exceeds 16 MiB.');
  return json;
}

export async function importSpawnCollection(file, mapId, radius) {
  const data = await readFile(file, mapId, COLLECTION, COLLECTION_BYTES);
  return validateCollection(data, radius);
}

async function readFile(file, mapId, format, maxBytes) {
  const collection = format === COLLECTION;
  if (file.size > maxBytes) throw new Error(collection ? 'Collection exceeds 16 MiB.' : 'Choose a JSON file no larger than 64 KiB.');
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
  if (layout?.format !== format) {
    throw new Error(collection ? 'Choose a Husar Souls preset collection JSON file.' : 'Choose a Husar Souls spawn layout JSON file.');
  }
  if (layout.version !== VERSION) throw new Error('Unsupported spawn layout version.');
  if (typeof layout.mapId !== 'string' || !Object.hasOwn(WORLD_MAPS, layout.mapId)) {
    throw new Error('The layout has an unknown battleground.');
  }
  if (layout.mapId !== mapId) {
    throw new Error(`This layout belongs to ${WORLD_MAPS[layout.mapId].name}. Select that battleground first.`);
  }
  return layout;
}
