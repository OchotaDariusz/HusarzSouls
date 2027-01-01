import test from 'node:test';
import assert from 'node:assert/strict';
import { createFireSources, nearestWindAnchor } from '../src/audio/SpatialSources.js';

const listener = { x: 0, z: 0 };
test('wind follows the first nearest tree or gate strictly within 26 units', () => {
  const obstacles = [{ kind: 'tree', x: 0, z: 26 }, { kind: 'rock', x: 1, z: 0 }];
  assert.equal(nearestWindAnchor(obstacles, listener), null);
  const gate = { kind: 'gate', x: 4, z: 3 };
  obstacles.push({ kind: 'tree', x: 6, z: 0 }, gate, { kind: 'tree', x: 0, z: 5 });
  assert.equal(nearestWindAnchor(obstacles, listener), gate);
});

test('fire slots retain stable distance order and ignore inactive or out-of-range hazards', () => {
  const fire = createFireSources(3);
  const pool = new Set(fire.slots);
  const embers = [23, 8, 4, -4, 1].map(x => ({ type: 'embers', x, z: 0 }));
  embers.push({ type: 'spikes', x: 0, z: 0 },
    { type: 'embers', x: 0, z: 0, ringRef: { riseProgress: 0.44 } });
  assert.equal(fire.select(listener, { x: 0, z: 4 }, embers), 3);
  assert.deepEqual(fire.slots.map(s => s.x), [1, 0, 4]);
  assert.ok(fire.slots[1].isHearth);
  assert.equal(fire.select(listener, null, embers), 3);
  assert.deepEqual(fire.slots.map(s => s.x), [1, 4, -4]);
  assert.deepEqual(new Set(fire.slots), pool);
  assert.equal(fire.select(listener, null, [embers[0]]), 0);
  assert.equal(fire.select({ x: 1, z: 0 }, null, [embers[0]]), 1);
});
