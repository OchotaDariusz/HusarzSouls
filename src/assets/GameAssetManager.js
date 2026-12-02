import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export function createGameAssetManager({ renderer, arena, knight, enemyManager, onLog }) {
  const slots = {
    'world:shape': { label: 'World Map Shape / Surface', activeName: null },
    'world:grass': { label: 'World Texture: Grass', activeName: null },
    'world:rock': { label: 'World Texture: Rock', activeName: null },
    'world:wood': { label: 'World Texture: Wood', activeName: null },
    'world:tree': { label: 'World Texture: Tree', activeName: null },
    player: { label: 'Main Character (Husar)', activeName: null },
    'enemy:cultist': { label: 'Enemy: Hollow Cultist', activeName: null },
    'enemy:boss': { label: 'Boss: Arch-Hollow Prelate', activeName: null },
  };

  const extLoader = window.HusarExternalAssetLoader;
  if (!extLoader) {
    console.warn('[GameAssetManager] External asset loader script not found on window.');
    return {
      async loadManifest() {
        return null;
      },
      async attachFiles() {
        return [];
      },
      resetSlot() {},
      getSlotsState() {
        return { ...slots };
      },
    };
  }

  extLoader.init(
    {
      THREE,
      LoaderClasses: { GLTFLoader, OBJLoader, MTLLoader, FBXLoader },
      loaders: {
        texture: new THREE.TextureLoader(),
      },
      maxAnisotropy: renderer?.capabilities?.getMaxAnisotropy?.() || 4,
    },
    {
      onWorldShapeLoaded(modelGroup, sourceName) {
        arena.setWorldShapeModel(modelGroup);
        slots['world:shape'].activeName = sourceName;
        onLog?.(`🗺 World Map Shape loaded: ${sourceName}`, 'special');
      },
      onWorldBiomeTextureLoaded(biome, slot, texture, sourceName) {
        arena.setBiomeTexture(biome, slot, texture);
        const key = `world:${biome}`;
        if (slots[key]) {
          slots[key].activeName = `${sourceName} (${slot})`;
        }
        onLog?.(`🌿 World ${biome.toUpperCase()} [${slot}] applied: ${sourceName}`, 'system');
      },
      onPlayerModelLoaded(payload, sourceName) {
        knight.setCustomModel(payload);
        slots.player.activeName = sourceName;
        onLog?.(`🛡 Main Character Model attached: ${sourceName}`, 'special');
      },
      onPlayerTexturesLoaded(texMap, sourceName) {
        knight.applyCustomTextures(texMap);
        slots.player.activeName = `Textures (${sourceName})`;
        onLog?.(`🎨 Main Character Textures applied: ${sourceName}`, 'system');
      },
      onEnemyModelLoaded(enemyKey, payload, sourceName) {
        enemyManager.setCustomEnemyModel(enemyKey, payload);
        const key = enemyKey === 'boss' ? 'enemy:boss' : 'enemy:cultist';
        slots[key].activeName = sourceName;
        onLog?.(`☠ ${key === 'enemy:boss' ? 'Boss' : 'Enemy'} Model attached: ${sourceName}`, 'special');
      },
      onEnemyTexturesLoaded(enemyKey, texMap, sourceName) {
        enemyManager.setCustomEnemyTextures(enemyKey, texMap);
        const key = enemyKey === 'boss' ? 'enemy:boss' : 'enemy:cultist';
        slots[key].activeName = `Textures (${sourceName})`;
        onLog?.(`🎨 ${key === 'enemy:boss' ? 'Boss' : 'Enemy'} Textures applied: ${sourceName}`, 'system');
      },
    }
  );

  function resetSlot(target) {
    if (target.startsWith('world:')) {
      arena.resetWorldAsset(target);
    } else if (target === 'player') {
      knight.clearCustomModel();
      knight.clearCustomTextures();
    } else if (target === 'enemy:cultist') {
      enemyManager.clearCustomEnemyAsset('cultist');
    } else if (target === 'enemy:boss') {
      enemyManager.clearCustomEnemyAsset('boss');
    }
    if (slots[target]) {
      slots[target].activeName = null;
    }
  }

  return {
    loadManifest: (url) => extLoader.loadManifest(url),
    attachFiles: (files, target = 'auto') => extLoader.attachFiles(files, target),
    resetSlot,
    getSlotsState: () =>
      Object.entries(slots).map(([key, info]) => ({
        key,
        label: info.label,
        activeName: info.activeName,
      })),
  };
}
