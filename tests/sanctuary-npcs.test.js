import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameAssetManager } from '../src/assets/GameAssetManager.js';
import { createHeadlessArena } from './headless-arena.js';

test('bonfire NPCs keep their services and rings through a failed load and retry', async t => {
  const assets = new URL('../public/', import.meta.url);
  const { sanctuary } = JSON.parse(await readFile(new URL('assets/asset-manifest.json', assets)));
  const arena = createHeadlessArena(t);
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  await import('../public/assets/external-asset-loader.js');
  const manager = createGameAssetManager({ arena });
  let missing = sanctuary.vespera.modelUrl;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('asset-manifest.json')) return Response.json({ sanctuary });
    if (url === missing) return new Response(null, { status: 404 });
    return new Response(await readFile(new URL(url, assets)));
  });
  const warn = t.mock.method(console, 'warn', () => {});
  const vespera = arena.npcs.find(n => n.id === 'vespera');
  const fallback = vespera.body;
  await manager.loadManifest();
  arena.update(1, 0.016);
  assert.ok(warn.mock.calls.some(c => String(c.arguments[0]).includes('vespera')));
  assert.equal(vespera.body, fallback);
  assert.ok(vespera.propGroup);
  assert.ok(arena.npcs.filter(n => n !== vespera).every(n => !n.propGroup));

  missing = null;
  await manager.loadManifest();
  arena.setActiveNpcHighlight('vespera');
  arena.update(2, 0.016);
  assert.notEqual(vespera.body, fallback);
  assert.ok(vespera.ringMesh.scale.x > 1);
  const services = { halvar: 'shop', vespera: 'enchant', torin: 'merge' };
  assert.equal(arena.npcs.length, 3);
  for (const npc of arena.npcs) {
    assert.equal(npc.defaultTab, services[npc.id]);
    assert.equal(npc.propGroup, null);
    assert.equal(npc.group.children.length, 2);
    assert.equal(npc.ringMesh.parent, npc.group);
    assert.equal(npc.body.parent, npc.group);
    assert.equal(npc.body.position.y, 0);
    let textured = false;
    npc.body.traverse(node => {
      if (node.isMesh && node.material.map && node.material.normalMap) textured = true;
    });
    assert.ok(textured, npc.id);
  }
});
