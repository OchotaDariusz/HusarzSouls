import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ensureSkeletonForModel, inspectModelSkeleton } from './AutoRigBuilder.js';
import {
  autoGenerateModelTextures,
  getSafeBlankTextureDataUrl,
} from './ProceduralTextureGenerator.js';

function buildExportFilename(sourceName, target) {
  const fallbackMap = {
    'world:shape': 'husar-world-surface',
    player: 'husar-character',
    'enemy:cultist': 'hollow-cultist',
    'enemy:boss': 'arch-hollow-prelate',
  };
  const raw = (sourceName || fallbackMap[target] || 'attached-model').trim();
  const base = raw.replace(/\.(glb|gltf|obj|fbx)$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
  return `${base || fallbackMap[target] || 'model'}-attached.glb`;
}

export function createGameAssetManager({ renderer, arena, knight, enemyManager, onLog }) {
  const slots = {
    'world:shape': {
      label: 'World Map Shape / Surface',
      activeName: null,
      hasModel: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
    'world:grass': { label: 'World Texture: Grass', activeName: null, hasModel: false, modelSourceName: null, skeletonSummary: null },
    'world:rock': { label: 'World Texture: Rock', activeName: null, hasModel: false, modelSourceName: null, skeletonSummary: null },
    'world:wood': { label: 'World Texture: Wood', activeName: null, hasModel: false, modelSourceName: null, skeletonSummary: null },
    'world:tree': { label: 'World Texture: Tree', activeName: null, hasModel: false, modelSourceName: null, skeletonSummary: null },
    player: {
      label: 'Main Character (Husar)',
      activeName: null,
      hasModel: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
    'enemy:cultist': {
      label: 'Enemy: Hollow Cultist',
      activeName: null,
      hasModel: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
    'enemy:boss': {
      label: 'Boss: Arch-Hollow Prelate',
      activeName: null,
      hasModel: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
  };

  function prepareCharacterSkeleton(payload, target, sourceName) {
    if (!payload?.scene) return { rigResult: null, summary: null };
    const before = inspectModelSkeleton(payload.scene);
    if (before.hasSkeleton) {
      const summary = `${before.isAutoRigged ? 'Auto-Rig' : 'Native Rig'} (${before.bones.length} bones)`;
      return { rigResult: null, summary };
    }
    const rigResult = ensureSkeletonForModel(payload.scene, {
      target,
      animations: payload.animations || [],
    });
    if (rigResult.rigged) {
      payload.animations = rigResult.animations;
      const summary = `Auto-Rigged (${rigResult.boneCount} bones · ${rigResult.clipsAdded} anims)`;
      onLog?.(
        `🦴 Auto-generated ${rigResult.boneCount}-bone humanoid skeleton for ${sourceName || target} (+${rigResult.clipsAdded} anims)`,
        'special'
      );
      return { rigResult, summary };
    }
    return { rigResult, summary: 'Static Mesh' };
  }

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
      async exportModel() {
        return { ok: false, error: 'Asset loader not initialized.' };
      },
      async loadRawFilesForEditor() {
        return null;
      },
      applyEditedModel() {},
      getSlotModelPayload() {
        return null;
      },
      resetSlot() {},
      getSlotsState() {
        return Object.entries(slots).map(([key, info]) => ({
          key,
          label: info.label,
          activeName: info.activeName,
          hasModel: info.hasModel,
          skeletonSummary: info.skeletonSummary,
        }));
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
        slots['world:shape'].hasModel = true;
        slots['world:shape'].modelSourceName = sourceName;
        slots['world:shape'].skeletonSummary = null;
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
        const { summary } = prepareCharacterSkeleton(payload, 'player', sourceName);
        knight.setCustomModel(payload);
        slots.player.activeName = sourceName;
        slots.player.hasModel = true;
        slots.player.modelSourceName = sourceName;
        slots.player.skeletonSummary = summary;
        onLog?.(`🛡 Main Character Model attached: ${sourceName}`, 'special');
      },
      onPlayerTexturesLoaded(texMap, sourceName) {
        knight.applyCustomTextures(texMap);
        slots.player.activeName = slots.player.hasModel
          ? `${slots.player.modelSourceName} + ${sourceName}`
          : `Textures (${sourceName})`;
        onLog?.(`🎨 Main Character Textures applied: ${sourceName}`, 'system');
      },
      onEnemyModelLoaded(enemyKey, payload, sourceName) {
        const targetKey = enemyKey === 'boss' ? 'enemy:boss' : 'enemy:cultist';
        const { summary } = prepareCharacterSkeleton(payload, targetKey, sourceName);
        enemyManager.setCustomEnemyModel(enemyKey, payload);
        slots[targetKey].activeName = sourceName;
        slots[targetKey].hasModel = true;
        slots[targetKey].modelSourceName = sourceName;
        slots[targetKey].skeletonSummary = summary;
        onLog?.(
          `☠ ${targetKey === 'enemy:boss' ? 'Boss' : 'Enemy'} Model attached: ${sourceName}`,
          'special'
        );
      },
      onEnemyTexturesLoaded(enemyKey, texMap, sourceName) {
        enemyManager.setCustomEnemyTextures(enemyKey, texMap);
        const key = enemyKey === 'boss' ? 'enemy:boss' : 'enemy:cultist';
        slots[key].activeName = slots[key].hasModel
          ? `${slots[key].modelSourceName} + ${sourceName}`
          : `Textures (${sourceName})`;
        onLog?.(`🎨 ${key === 'enemy:boss' ? 'Boss' : 'Enemy'} Textures applied: ${sourceName}`, 'system');
      },
    }
  );

  function getSlotModelPayload(target) {
    if (target === 'world:shape') {
      const worldPayload = arena.getWorldShapeModel?.();
      if (worldPayload?.scene) {
        const cleanClone = worldPayload.scene.clone(true);
        cleanClone.traverse((child) => {
          if (child.isMesh && child.material) {
            const resetMat = (m) => {
              const c = m.clone();
              delete c.onBeforeCompile;
              delete c.customProgramCacheKey;
              c.needsUpdate = true;
              return c;
            };
            child.material = Array.isArray(child.material)
              ? child.material.map(resetMat)
              : resetMat(child.material);
          }
        });
        return {
          scene: cleanClone,
          animations: [],
          isCustom: true,
          sourceName: slots['world:shape'].modelSourceName || 'Custom World Shape',
        };
      }
      return null;
    }

    if (target === 'player') {
      const snap = knight.getEditableModelSnapshot?.();
      if (snap?.scene) {
        return {
          ...snap,
          sourceName: slots.player.modelSourceName || 'Husar Knight (Default)',
        };
      }
      return null;
    }

    if (target === 'enemy:cultist' || target === 'enemy:boss') {
      const enemyKey = target === 'enemy:boss' ? 'boss' : 'cultist';
      const payload = enemyManager.getCustomEnemyModel?.(enemyKey);
      if (payload?.scene) {
        return {
          scene: SkeletonUtils.clone(payload.scene),
          animations: (payload.animations || []).map((c) => c.clone()),
          isCustom: true,
          sourceName: slots[target].modelSourceName || target,
        };
      }
      return null;
    }

    return null;
  }

  function applyEditedModel(target, { scene: editedScene, animations = [], sourceName = 'Edited 3D Asset' }) {
    if (!editedScene) return { ok: false, error: 'No 3D scene provided.' };

    const clonedScene = SkeletonUtils.clone(editedScene);
    const clonedAnims = (animations || []).map((c) => c.clone());

    if (target === 'world:shape') {
      arena.setWorldShapeModel(clonedScene);
      slots['world:shape'].activeName = sourceName;
      slots['world:shape'].hasModel = true;
      slots['world:shape'].modelSourceName = sourceName;
      slots['world:shape'].skeletonSummary = null;
      onLog?.(`🛠 Applied edited World Shape: ${sourceName}`, 'special');
      return { ok: true, target, sourceName };
    }

    if (target === 'player') {
      const payload = { scene: clonedScene, animations: clonedAnims, textures: {} };
      const { summary } = prepareCharacterSkeleton(payload, 'player', sourceName);
      knight.setCustomModel(payload);
      slots.player.activeName = sourceName;
      slots.player.hasModel = true;
      slots.player.modelSourceName = sourceName;
      slots.player.skeletonSummary = summary;
      onLog?.(`🛠 Applied edited Player 3D model: ${sourceName}`, 'special');
      return { ok: true, target, sourceName, skeletonSummary: summary };
    }

    if (target === 'enemy:cultist' || target === 'enemy:boss') {
      const enemyKey = target === 'enemy:boss' ? 'boss' : 'cultist';
      const payload = { scene: clonedScene, animations: clonedAnims, textures: {} };
      const { summary } = prepareCharacterSkeleton(payload, target, sourceName);
      enemyManager.setCustomEnemyModel(enemyKey, payload);
      slots[target].activeName = sourceName;
      slots[target].hasModel = true;
      slots[target].modelSourceName = sourceName;
      slots[target].skeletonSummary = summary;
      onLog?.(`🛠 Applied edited ${enemyKey === 'boss' ? 'Boss' : 'Cultist'} 3D model: ${sourceName}`, 'special');
      return { ok: true, target, sourceName, skeletonSummary: summary };
    }

    return { ok: false, error: `Unsupported 3D model slot: ${target}` };
  }

  async function loadRawFilesForEditor(fileList, target = 'player') {
    const files = Array.from(fileList || []);
    if (files.length === 0) return null;

    const companionMap = new Map();
    let modelEntry = null;
    const textureFiles = [];

    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const blobUrl = URL.createObjectURL(file);
      companionMap.set(file.name.toLowerCase(), blobUrl);
      if (['glb', 'gltf', 'obj', 'fbx'].includes(ext)) {
        modelEntry = { file, ext, blobUrl };
      } else if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) {
        textureFiles.push({ file, blobUrl });
      }
    }

    if (!modelEntry) return null;

    const manager = new THREE.LoadingManager();
    const safeBlankTexUrl = getSafeBlankTextureDataUrl();
    manager.setURLModifier((requestedUrl) => {
      if (!requestedUrl || requestedUrl.startsWith('blob:') || requestedUrl.startsWith('data:')) {
        return requestedUrl;
      }
      const clean = decodeURIComponent(requestedUrl.split('?')[0]);
      const base = clean.split('/').pop().toLowerCase();
      if (companionMap.has(base)) {
        return companionMap.get(base);
      }
      // Prevent optional external texture references in .gltf/.obj/.fbx from failing import
      if (/\.(png|jpe?g|webp|bmp|tga|gif|tif|tiff)$/i.test(base)) {
        return safeBlankTexUrl;
      }
      return requestedUrl;
    });

    let loadedScene = null;
    let loadedAnims = [];
    if (modelEntry.ext === 'glb' || modelEntry.ext === 'gltf') {
      const loader = new GLTFLoader(manager);
      const gltf = await new Promise((resolve, reject) => loader.load(modelEntry.blobUrl, resolve, undefined, reject));
      loadedScene = gltf.scene;
      loadedAnims = gltf.animations || [];
    } else if (modelEntry.ext === 'obj') {
      const objLoader = new OBJLoader(manager);
      for (const [name, bUrl] of companionMap.entries()) {
        if (name.endsWith('.mtl')) {
          const mtlLoader = new MTLLoader(manager);
          const mats = await new Promise((resolve, reject) => mtlLoader.load(bUrl, resolve, undefined, reject));
          mats.preload();
          objLoader.setMaterials(mats);
          break;
        }
      }
      loadedScene = await new Promise((resolve, reject) => objLoader.load(modelEntry.blobUrl, resolve, undefined, reject));
    } else if (modelEntry.ext === 'fbx') {
      const fbxLoader = new FBXLoader(manager);
      const fbx = await new Promise((resolve, reject) => fbxLoader.load(modelEntry.blobUrl, resolve, undefined, reject));
      loadedScene = fbx;
      loadedAnims = fbx.animations || [];
    }

    // Apply any dropped texture files onto the loaded model
    if (loadedScene && textureFiles.length > 0) {
      const texLoader = new THREE.TextureLoader();
      for (const tf of textureFiles) {
        const slot = extLoader.detectTextureSlot(tf.file.name, target);
        const tex = await new Promise((resolve, reject) => texLoader.load(tf.blobUrl, resolve, undefined, reject));
        tex.colorSpace = slot === 'color' || slot === 'emissive' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        loadedScene.traverse((child) => {
          if (!child.isMesh || !child.material) return;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            if (slot === 'color') mat.map = tex;
            else if (slot === 'normal') mat.normalMap = tex;
            else if (slot === 'roughness') mat.roughnessMap = tex;
            else if (slot === 'metalness') mat.metalnessMap = tex;
            mat.needsUpdate = true;
          }
        });
      }
    }

    // Normalize scale & ground cleanly for editor & game
    const wrapper = new THREE.Group();
    wrapper.name = modelEntry.file.name.replace(/\.[^.]+$/, '');
    wrapper.add(loadedScene);
    const box = new THREE.Box3().setFromObject(loadedScene);
    if (!box.isEmpty()) {
      const sz = box.getSize(new THREE.Vector3());
      const targetHeight = target === 'enemy:boss' ? 2.85 : target === 'enemy:cultist' ? 1.98 : 1.88;
      const scale =
        target === 'world:shape'
          ? 136 / Math.max(0.01, sz.x, sz.z)
          : targetHeight / Math.max(0.01, sz.y);
      loadedScene.scale.multiplyScalar(scale);
      loadedScene.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(loadedScene);
      const scCenter = scaledBox.getCenter(new THREE.Vector3());
      loadedScene.position.x -= scCenter.x;
      loadedScene.position.z -= scCenter.z;
      loadedScene.position.y -= scaledBox.min.y;
    }

    // Auto-generate PBR textures & UVs whenever the imported model lacks embedded/provided textures
    const autoTexInfo = autoGenerateModelTextures(wrapper, {
      target,
      sourceName: modelEntry.file.name,
      overwriteExisting: false,
    });

    return {
      scene: wrapper,
      animations: loadedAnims,
      sourceName: modelEntry.file.name,
      autoTexInfo,
    };
  }

  async function exportModel(target, overridePayload = null) {
    let payload = overridePayload;
    if (!payload) {
      if (target === 'world:shape') {
        payload = arena.getWorldShapeModel?.() || null;
      } else if (target === 'player') {
        payload = knight.getCustomModel?.() || null;
      } else if (target === 'enemy:cultist') {
        payload = enemyManager.getCustomEnemyModel?.('cultist') || null;
      } else if (target === 'enemy:boss') {
        payload = enemyManager.getCustomEnemyModel?.('boss') || null;
      }
    }

    if (!payload?.scene) {
      return { ok: false, error: 'No attached 3D model found in this slot.' };
    }

    const exporter = new GLTFExporter();
    const arrayBuffer = await new Promise((resolve, reject) => {
      exporter.parse(
        payload.scene,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            const jsonText = JSON.stringify(result);
            resolve(new TextEncoder().encode(jsonText).buffer);
          }
        },
        (err) => reject(err || new Error('Failed to export GLB model.')),
        {
          binary: true,
          animations: payload.animations || [],
        }
      );
    });

    const fileName = buildExportFilename(payload.sourceName || slots[target]?.modelSourceName, target);
    const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

    onLog?.(`📦 Exported attached model: ${fileName}`, 'special');
    return { ok: true, target, fileName, bytes: arrayBuffer.byteLength };
  }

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
      slots[target].hasModel = false;
      slots[target].modelSourceName = null;
      slots[target].skeletonSummary = null;
    }
  }

  return {
    loadManifest: (url) => extLoader.loadManifest(url),
    attachFiles: (files, target = 'auto') => extLoader.attachFiles(files, target),
    exportModel,
    applyEditedModel,
    getSlotModelPayload,
    loadRawFilesForEditor,
    resetSlot,
    getSlotsState: () =>
      Object.entries(slots).map(([key, info]) => ({
        key,
        label: info.label,
        activeName: info.activeName,
        hasModel: info.hasModel,
        skeletonSummary: info.skeletonSummary,
      })),
  };
}
