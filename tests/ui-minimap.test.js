import test from 'node:test';
import assert from 'node:assert/strict';
import { createMinimapTerrain } from '../src/ui/MinimapTerrain.js';

test('minimap reuses the terrain across actor updates and refreshes on map, ring and marker changes', () => {
  let paints = 0;
  const ctx = {
    clearRect() { paints++; },
    createRadialGradient() { return { addColorStop() {} }; },
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    setLineDash() {}, strokeRect() {},
  };
  const canvas = {
    width: 300, height: 300,
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
  };
  const terrainFor = createMinimapTerrain(canvas);
  const marker = { kind: 'tree', x: 4, z: 15, radius: 2 };
  const frame = { mapId: 'tower', visualRadius: 92, obstacles: [marker] };
  const first = terrainFor(frame);
  for (let i = 0; i < 60; i++) {
    assert.equal(terrainFor({ ...frame, playerPos: { x: 0, z: i }, elapsed: i / 60 }), first);
  }
  assert.equal(paints, 1);
  marker.x++;
  assert.notEqual(terrainFor(frame), first);
  frame.obstacles[0] = { ...marker, kind: 'pillar' };
  terrainFor(frame);
  frame.obstacles.push(marker);
  terrainFor(frame);
  frame.mapId = 'citadel';
  terrainFor(frame);
  frame.wave = 2;
  terrainFor(frame);
  frame.visualRadius = 46;
  assert.ok(terrainFor(frame).scale > first.scale);
  canvas.height = 200;
  assert.equal(terrainFor(frame).terrain.height, 200);
  assert.equal(paints, 8);
});
