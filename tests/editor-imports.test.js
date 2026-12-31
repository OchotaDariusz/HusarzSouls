import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, GLTFLoader, SkeletonUtils } from '../src/engine/index.js';
import { createGameAssetManager } from '../src/assets/GameAssetManager.js';

test('editor restores a cloned animated rig without changing the live pose', async () => {
  const file = await readFile(new URL('../public/assets/models/knight.glb', import.meta.url));
  const { scene, animations } = await new GLTFLoader()._parseBuffer(Uint8Array.from(file).buffer);
  const hips = scene.getObjectByName('mixamorig:Hips');
  const rest = hips.position.clone();
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  mixer.update(0.25);
  hips.position.y += 1;
  const live = hips.position.clone();
  const preview = SkeletonUtils.clone(scene);
  preview.scale.setScalar(2);
  preview.traverse(mesh => mesh.skeleton?.pose());
  assert.deepEqual(preview.getObjectByName(hips.name).position.toArray(), rest.toArray());
  assert.deepEqual(hips.position.toArray(), live.toArray());
  assert.equal(preview.scale.x, 2);
});

test('editor and Assets use the same local companions and reject invalid replacements', async t => {
  globalThis.window = {};
  globalThis.document = { createElement: () => ({ getContext: () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  }) }) };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  await import('../public/assets/external-asset-loader.js');
  let attached;
  const manager = createGameAssetManager({
    arena: { setWorldShapeModel(model) { attached = model; } },
  });
  const target = 'world:shape';
  const triangle = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const model = new File([JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ uri: 'mesh/Surface%20Data.bin', byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
  })], 'terrain.gltf');
  const bin = new File([triangle], 'surface data.bin');
  const revoke = t.mock.method(URL, 'revokeObjectURL');
  const imported = await manager.loadRawFilesForEditor([model, bin], target);
  assert.equal(imported.integrityReport.canProcess, true);
  const results = await manager.attachFiles([bin, model], target);
  assert.equal(results.find(r => r.kind === 'model').status, 'matched');
  assert.equal(results.find(r => r.kind === 'companion').status, 'linked');
  const original = attached;
  assert.ok(original);
  for (const invalid of [
    model,
    new File(['# empty'], 'empty.obj'),
    new File(['v 0 0 0\nf 1 2 3'], 'invalid.obj'),
  ]) {
    const preview = await manager.loadRawFilesForEditor([invalid], target);
    assert.equal(preview.blocked, true);
    const [result] = await manager.attachFiles([invalid], target);
    assert.match(result.status, /^error:/);
    assert.equal(attached, original);
  }
  assert.equal(revoke.mock.callCount(), 10);
});
