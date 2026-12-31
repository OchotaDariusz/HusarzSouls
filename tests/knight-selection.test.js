import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameAssetManager } from '../src/assets/GameAssetManager.js';

test('a selection made during preload survives model swaps and player slot resets', async t => {
  const assets = new URL('../public/', import.meta.url);
  const { player } = JSON.parse(await readFile(new URL('assets/asset-manifest.json', assets)));
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  await import('../public/assets/external-asset-loader.js');
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('asset-manifest.json')
    ? Response.json({ player })
    : new Response(await readFile(new URL(url, assets))));
  let live;
  const knight = {
    setCustomModel(model) { live = model; },
    clearCustomModel() { live = null; },
    clearCustomTextures() {},
    getEditableModelSnapshot() { return live; },
  };
  const assetsManager = createGameAssetManager({ knight });
  const loading = assetsManager.loadManifest();
  assetsManager.selectKnight('male');
  await loading;
  const source = () => assetsManager.getSlotModelPayload('player').sourceName;
  assert.equal(source(), player.maleModelUrl);
  const original = live.scene;
  assetsManager.resetSlot('player');
  assert.equal(source(), player.maleModelUrl);
  assert.notEqual(live.scene, original);
  assert.ok(live.scene.getObjectByName('SwordGrip'));
  assetsManager.selectKnight('female');
  assert.equal(source(), player.modelUrl);
  assetsManager.selectKnight('male');
  assert.equal(source(), player.maleModelUrl);
  assert.equal(assetsManager.getSlotsState().find(s => s.key === 'player').isModified, false);
});
