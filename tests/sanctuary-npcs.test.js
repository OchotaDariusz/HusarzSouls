import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameAssetManager } from '../src/assets/GameAssetManager.js';
import { AnimationMixer, GLTFLoader } from '../src/engine/index.js';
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
  assert.equal(vespera.idleMixer, null);
  assert.ok(vespera.propGroup);
  assert.ok(arena.npcs.filter(n => n !== vespera).every(n => !n.propGroup));

  missing = null;
  await manager.loadManifest();
  arena.setActiveNpcHighlight('vespera');
  arena.update(2, 0.016);
  assert.notEqual(vespera.body, fallback);
  assert.ok(vespera.ringMesh.scale.x > 1);
  const services = { halvar: 'shop', vespera: 'enchant', torin: 'merge' };
  const poses = arena.npcs.map(npc => npc.body.getObjectByName('RightForeArm').quaternion.toArray());
  arena.update(3, 1);
  assert.equal(arena.npcs.length, 3);
  for (const npc of arena.npcs) {
    assert.equal(npc.defaultTab, services[npc.id]);
    assert.equal(npc.propGroup, null);
    assert.equal(npc.group.children.length, 2);
    assert.equal(npc.ringMesh.parent, npc.group);
    assert.equal(npc.body.parent, npc.group);
    assert.equal(npc.body.position.y, 0);
    assert.equal(npc.body.scale.y, 1);
    assert.notDeepEqual(npc.body.getObjectByName('RightForeArm').quaternion.toArray(),
      poses[arena.npcs.indexOf(npc)], npc.id);
    let textured = false;
    npc.body.traverse(node => {
      if (node.isMesh && node.material.map && node.material.normalMap) textured = true;
    });
    assert.ok(textured, npc.id);
  }
});

test('bonfire idle clips loop with planted feet and rigid hand-held tools', async () => {
  const assets = new URL('../public/', import.meta.url);
  const { sanctuary } = JSON.parse(await readFile(new URL('assets/asset-manifest.json', assets)));
  const names = new Set();
  for (const [id, tool] of Object.entries({ halvar: 'Hammer', vespera: 'CrystalStaff', torin: 'Maul' })) {
    const bytes = await readFile(new URL(sanctuary[id].modelUrl, assets));
    const { scene, animations } = await new GLTFLoader()._parseBuffer(Uint8Array.from(bytes).buffer);
    const idle = animations.find(clip => /^idle\b/i.test(clip.name));
    assert.ok(idle?.duration > 0, id);
    names.add(idle.name);
    for (const track of idle.tracks) {
      assert.deepEqual(track.values.slice(0, track.valueSize), track.values.slice(-track.valueSize));
    }
    let mesh;
    scene.traverse(node => { if (node.isSkinnedMesh) mesh = node; });
    const bone = scene.getObjectByName(tool);
    assert.equal(bone.parent.name, 'RightHand');
    const index = mesh.skeleton.bones.indexOf(bone);
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const vertices = [];
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) === index) {
        assert.equal(skinWeight.getX(i), 1);
        vertices.push(i);
      }
    }
    assert.ok(vertices.length > 1);
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(idle).play();
    const base = mesh.getVertexPosition(vertices[0]);
    let travel = 0;
    for (let step = 0; step < 16; step++) {
      mixer.update(idle.duration / 16);
      scene.updateMatrixWorld(true);
      travel = Math.max(travel, mesh.getVertexPosition(vertices[0]).distanceTo(base));
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) > -0.44 || skinIndex.getX(i) === index) continue;
        const point = mesh.getVertexPosition(i);
        assert.ok(point.distanceTo(point.clone().fromBufferAttribute(position, i)) < 1e-5, id);
      }
    }
    assert.ok(travel > 0.04, id);
  }
  assert.equal(names.size, 3);
});
