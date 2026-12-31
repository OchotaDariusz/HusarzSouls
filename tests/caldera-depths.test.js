import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Scene } from '../src/engine/index.js';
import { buildCitadelArena } from '../src/scene/CitadelArenaBuilder.js';
import { worldMapId } from '../src/scene/WorldMaps.js';

test('Caldera keeps five times the playable area through expansion, switches and reset', async (t) => {
  const glb = await readFile(new URL('../public/assets/models/volcanic-basalt.glb', import.meta.url));
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, './assets/models/volcanic-basalt.glb');
    return new Response(glb);
  });
  // The headless scene uses real geometry, materials and GLB decoding, without rasterization.
  const ctx = {
    fillRect() {}, strokeRect() {}, beginPath() {}, lineTo() {}, moveTo() {}, stroke() {},
    fill() {}, arc() {}, quadraticCurveTo() {}, bezierCurveTo() {}, putImageData() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const arena = buildCitadelArena(new Scene());
  const waves = [1, 2, 4, 8, 9, 20];
  const original = waves.map(w => arena.getWaveRadius(w));
  assert.equal(worldMapId('unknown'), 'citadel');
  assert.equal(arena.setWorldMap('volcano'), 'volcano');
  await new Promise(resolve => setImmediate(resolve));
  const cave = arena.root.getObjectByName('CalderaDepths');
  let basalt;
  cave.traverse(node => {
    if (node.material?.pcShaderKey === 'caldera-basalt') basalt = node;
  });
  assert.ok(basalt?.geometry.attributes.position.count > 0);
  assert.ok(basalt.material.map && basalt.material.normalMap);
  arena.update(0, 0);
  const drop = cave.children.find(child => child.name === 'MagmaDrop' && child.visible && child.position.y > 2);
  const startHeight = drop.position.y;
  arena.update(0.05, 0.05);
  assert.ok(drop.position.y < startHeight);
  assert.ok(cave.children.some(child => child.name === 'MagmaSplash' && child.visible));
  const initialObstacles = arena.obstacles.length;
  assert.ok(arena.preloadWaveExpansion(2));
  assert.equal(arena.hazards.length, 0);
  for (const [i, wave] of waves.entries()) {
    arena.setWaveExpansion(wave);
    arena.update(wave, 1);
    assert.ok(Math.abs((arena.arenaRadius / original[i]) ** 2 - 5) < 1e-10);
    assert.ok(Math.abs(arena.arenaRadius - arena.getWaveRadius(wave)) < 1e-10);
    assert.ok(arena.obstacles.every(o => Math.hypot(o.x, o.z) + o.radius < arena.arenaRadius));
    assert.ok(arena.hazards.every(h => Math.hypot(h.x, h.z) + h.radius < arena.arenaRadius));
    for (const h of arena.hazards) {
      assert.ok(arena.obstacles.every(o => Math.hypot(h.x - o.x, h.z - o.z) > h.radius + o.radius), h.id);
    }
  }
  assert.ok(arena.obstacles.length > initialObstacles);
  assert.equal(arena.hazards.length, 28);
  arena.setWorldMap('highlands');
  assert.equal(cave.visible, false);
  assert.equal(arena.arenaRadius, original.at(-1));
  arena.setWorldMap('volcano');
  assert.equal(cave.visible, true);
  assert.equal(arena.getCurrentWaveExpansion(), 20);
  arena.setWaveExpansion(1);
  assert.equal(arena.obstacles.length, initialObstacles);
  assert.equal(arena.hazards.length, 0);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
  arena.setWorldMap('citadel');
  assert.equal(arena.arenaRadius, original[0]);
  assert.equal(arena.fullMapRadius, 92);
});
