import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('every shipped enemy is selectable in both the editor and asset loader', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const manifest = JSON.parse(await readFile(new URL('../public/assets/asset-manifest.json', import.meta.url)));
  for (const id of ['asset-target-select', 'me-target-select']) {
    const select = page.split('id="' + id + '"')[1].split('</select>')[0];
    const options = [...select.matchAll(/value="enemy:([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(options.sort(), Object.keys(manifest.enemies).sort());
  }
});

async function loadAssetScript(t) {
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  await import('../public/assets/external-asset-loader.js?' + encodeURIComponent(t.name));
  return window.HusarExternalAssetLoader;
}

test('standalone PBR texture names select the correct character and channel', async t => {
  const loader = await loadAssetScript(t);
  for (const [file, target, slot] of [
    ['regent_normal_map.png', 'enemy:regent', 'normal'],
    ['colossus_n.png', 'enemy:colossus', 'normal'],
    ['knightMetallicMap.png', 'player', 'metalness'],
    ['grass_color_map.png', 'world:grass', 'color'],
  ]) {
    assert.equal(loader.detectTargetFromFilename(file, false), target);
    assert.equal(loader.detectTextureSlot(file, target), slot);
  }
  assert.equal(loader.detectTargetFromFilename('map.glb', true), 'world:shape');
});

test('malformed manifests leave the current manifest intact', async t => {
  const loader = await loadAssetScript(t);
  let json = '{"version":1}';
  loader.init({}, {});
  t.mock.method(globalThis, 'fetch', async () => new Response(json));
  const original = await loader.loadManifest();
  assert.deepEqual(original, { version: 1 });
  t.mock.method(console, 'warn', () => {});
  for (json of ['[]', 'null', 'true', 'invalid']) {
    assert.equal(await loader.loadManifest(), null);
    assert.equal(loader.getManifest(), original);
  }
});

test('repeated previews preserve the original shader and remove blending on tint', async () => {
  const { Mesh, BoxGeometry, MeshStandardMaterial, SkeletonUtils } = await import('../src/engine/index.js');
  const { applyVertexBlendModeToModel, syncVertexBlendShadersOnHierarchy } =
    await import('../src/assets/VertexPainterEngine.js');
  const live = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const baseHook = () => {};
  live.material.pcShaderHook = baseHook;
  applyVertexBlendModeToModel(live, { mode: 'moss_ash_arcane' });
  const key = live.material.pcShaderKey();
  let preview = live;
  for (let i = 0; i < 5; i++) {
    preview = SkeletonUtils.clone(preview, { cloneMaterials: true });
    syncVertexBlendShadersOnHierarchy(preview);
    assert.equal(preview.material.pcShaderKey(), key);
  }
  let writes = 0;
  preview.material.pcShaderHook({}, { set() { writes++; } });
  assert.equal(writes, 2);
  applyVertexBlendModeToModel(preview, { mode: 'tint' });
  assert.equal(preview.material.pcShaderHook, baseHook);
  assert.equal(live.material.pcShaderKey(), key);
});

test('opening a painted knight preview leaves the live material and shader untouched', async t => {
  const { Scene, Group, Mesh, BoxGeometry, MeshStandardMaterial } = await import('../src/engine/index.js');
  const { buildHusarKnight } = await import('../src/scene/HusarKnightBuilder.js');
  const { applyVertexBlendModeToModel } = await import('../src/assets/VertexPainterEngine.js');
  globalThis.document = { createElement: () => ({ getContext: () => null }) };
  t.after(() => { delete globalThis.document; });
  const knight = buildHusarKnight(new Scene());
  const scene = new Group();
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  scene.add(mesh);
  applyVertexBlendModeToModel(scene, { mode: 'moss_ash_arcane' });
  knight.setCustomModel({ scene });
  const original = mesh.material.pcShaderHook;
  const preview = knight.getEditableModelSnapshot();
  assert.ok(original);
  assert.notEqual(preview.scene.children[0].material, mesh.material);
  assert.equal(mesh.material.pcShaderHook, original);
});
