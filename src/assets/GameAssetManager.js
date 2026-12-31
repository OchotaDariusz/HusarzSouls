import * as THREE from '../engine/index.js';
import {
  GLTFLoader,
  OBJLoader,
  MTLLoader,
  FBXLoader,
  GLTFExporter,
  SkeletonUtils,
} from '../engine/index.js';
import { ensureSkeletonForModel, inspectModelSkeleton } from './AutoRigBuilder.js';
import {
  autoGenerateModelTextures,
  getSafeBlankTextureDataUrl,
  inspectModelTextureMaps,
} from './ProceduralTextureGenerator.js';
import { verifySceneGraphIntegrity } from './ModelIntegrityChecker.js';
import { createZipBlob } from './ZipArchiveBuilder.js';
import { syncVertexBlendShadersOnHierarchy } from './VertexPainterEngine.js';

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
      isModified: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
    'world:grass': { label: 'World Texture: Grass', activeName: null, hasModel: false, isModified: false, modelSourceName: null, skeletonSummary: null },
    'world:rock': { label: 'World Texture: Rock', activeName: null, hasModel: false, isModified: false, modelSourceName: null, skeletonSummary: null },
    'world:wood': { label: 'World Texture: Wood', activeName: null, hasModel: false, isModified: false, modelSourceName: null, skeletonSummary: null },
    'world:tree': { label: 'World Texture: Tree', activeName: null, hasModel: false, isModified: false, modelSourceName: null, skeletonSummary: null },
    player: {
      label: 'Main Character (Husar)',
      activeName: null,
      hasModel: false,
      isModified: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
    'enemy:cultist': {
      label: 'Enemy: Hollow Cultist',
      activeName: null,
      hasModel: false,
      isModified: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
    'enemy:boss': {
      label: 'Boss: Arch-Hollow Prelate',
      activeName: null,
      hasModel: false,
      isModified: false,
      modelSourceName: null,
      skeletonSummary: null,
    },
  };

  // Tracks standalone modified texture maps (world biomes or texture-only character overrides)
  const modifiedSlotTextures = {};
  const characterDefaults = new Map();

  function restoreCharacterDefault(target) {
    const { payload, sourceName, summary } = characterDefaults.get(target);
    const scene = SkeletonUtils.clone(payload.scene, { cloneMaterials: true });
    if (target === 'player') knight.setCustomModel({ ...payload, scene });
    else enemyManager.setCustomEnemyModel(target.split(':')[1], { ...payload, scene });
    Object.assign(slots[target], {
      hasModel: true, isModified: false, activeName: null,
      modelSourceName: sourceName, skeletonSummary: summary,
    });
  }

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
      async exportAllModifiedSlotsZip() {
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
        const preAudit = inspectModelTextureMaps(modelGroup);
        modelGroup.userData.glbUploadAudit = {
          fileName: sourceName,
          missingChannels: Object.values(preAudit.channels)
            .filter((c) => c.status === 'missing' || c.status === 'partial')
            .map((c) => c.key),
          missingUvCount: preAudit.missingUvCount,
        };
        autoGenerateModelTextures(modelGroup, {
          target: 'world:shape',
          sourceName,
          overwriteExisting: false,
        });
        arena.setWorldShapeModel(modelGroup);
        slots['world:shape'].activeName = sourceName;
        slots['world:shape'].hasModel = true;
        slots['world:shape'].isModified = true;
        slots['world:shape'].modelSourceName = sourceName;
        slots['world:shape'].skeletonSummary = null;
        onLog?.(`🗺 World Map Shape loaded: ${sourceName}`, 'special');
      },
      onWorldBiomeTextureLoaded(biome, slot, texture, sourceName) {
        arena.setBiomeTexture(biome, slot, texture);
        const key = `world:${biome}`;
        if (slots[key]) {
          slots[key].activeName = `${sourceName} (${slot})`;
          slots[key].isModified = true;
          slots[key].modelSourceName = sourceName;
        }
        if (!modifiedSlotTextures[key]) modifiedSlotTextures[key] = {};
        modifiedSlotTextures[key][slot] = { texture, sourceName };
        onLog?.(`🌿 World ${biome.toUpperCase()} [${slot}] applied: ${sourceName}`, 'system');
      },
      onPlayerModelLoaded(payload, sourceName, isDefault = false) {
        if (payload?.scene) {
          const preAudit = inspectModelTextureMaps(payload.scene);
          payload.scene.userData.glbUploadAudit = {
            fileName: sourceName,
            missingChannels: Object.values(preAudit.channels)
              .filter((c) => c.status === 'missing' || c.status === 'partial')
              .map((c) => c.key),
            missingUvCount: preAudit.missingUvCount,
          };
          autoGenerateModelTextures(payload.scene, {
            target: 'player',
            sourceName,
            overwriteExisting: false,
          });
        }
        const { summary } = prepareCharacterSkeleton(payload, 'player', sourceName);
        if (isDefault) {
          characterDefaults.set('player', { payload, sourceName, summary });
          restoreCharacterDefault('player');
          return;
        }
        knight.setCustomModel(payload);
        slots.player.activeName = sourceName;
        slots.player.hasModel = true;
        slots.player.isModified = true;
        slots.player.modelSourceName = sourceName;
        slots.player.skeletonSummary = summary;
        onLog?.(`🛡 Main Character Model attached: ${sourceName}`, 'special');
      },
      onPlayerTexturesLoaded(texMap, sourceName) {
        knight.applyCustomTextures(texMap);
        slots.player.activeName = slots.player.hasModel
          ? `${slots.player.modelSourceName} + ${sourceName}`
          : `Textures (${sourceName})`;
        slots.player.isModified = true;
        if (!modifiedSlotTextures.player) modifiedSlotTextures.player = {};
        for (const [ch, tex] of Object.entries(texMap || {})) {
          if (tex) modifiedSlotTextures.player[ch] = { texture: tex, sourceName };
        }
        onLog?.(`🎨 Main Character Textures applied: ${sourceName}`, 'system');
      },
      onEnemyModelLoaded(enemyKey, payload, sourceName, isDefault = false) {
        const targetKey = enemyKey === 'boss' ? 'enemy:boss' : 'enemy:cultist';
        if (payload?.scene) {
          const preAudit = inspectModelTextureMaps(payload.scene);
          payload.scene.userData.glbUploadAudit = {
            fileName: sourceName,
            missingChannels: Object.values(preAudit.channels)
              .filter((c) => c.status === 'missing' || c.status === 'partial')
              .map((c) => c.key),
            missingUvCount: preAudit.missingUvCount,
          };
          autoGenerateModelTextures(payload.scene, {
            target: targetKey,
            sourceName,
            overwriteExisting: false,
          });
        }
        const { summary } = prepareCharacterSkeleton(payload, targetKey, sourceName);
        if (isDefault) {
          characterDefaults.set(targetKey, { payload, sourceName, summary });
          restoreCharacterDefault(targetKey);
          return;
        }
        enemyManager.setCustomEnemyModel(enemyKey, payload);
        slots[targetKey].activeName = sourceName;
        slots[targetKey].hasModel = true;
        slots[targetKey].isModified = true;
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
        slots[key].isModified = true;
        if (!modifiedSlotTextures[key]) modifiedSlotTextures[key] = {};
        for (const [ch, tex] of Object.entries(texMap || {})) {
          if (tex) modifiedSlotTextures[key][ch] = { texture: tex, sourceName };
        }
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
        syncVertexBlendShadersOnHierarchy(cleanClone);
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
        syncVertexBlendShadersOnHierarchy(snap.scene);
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
        const clonedScene = SkeletonUtils.clone(payload.scene);
        syncVertexBlendShadersOnHierarchy(clonedScene);
        return {
          scene: clonedScene,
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
    syncVertexBlendShadersOnHierarchy(clonedScene);

    if (target === 'world:shape') {
      arena.setWorldShapeModel(clonedScene);
      slots['world:shape'].activeName = sourceName;
      slots['world:shape'].hasModel = true;
      slots['world:shape'].isModified = true;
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
      slots.player.isModified = true;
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
      slots[target].isModified = true;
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
    try {
      if (modelEntry.ext === 'glb' || modelEntry.ext === 'gltf') {
        const loader = new GLTFLoader(manager);
        const gltf = await new Promise((resolve, reject) => loader.load(modelEntry.blobUrl, resolve, undefined, reject));
        loadedScene = gltf.scene || (Array.isArray(gltf.scenes) ? gltf.scenes[0] : null);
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
    } catch (parseError) {
      const integrityReport = verifySceneGraphIntegrity(null, {
        fileName: modelEntry.file.name,
        fileExt: modelEntry.ext,
        fileSize: modelEntry.file.size || 0,
        target,
        parseError,
        phase: 'pre-process',
      });
      return {
        scene: null,
        animations: [],
        sourceName: modelEntry.file.name,
        blocked: true,
        integrityReport,
        error: parseError?.message || 'Unable to parse 3D model file.',
      };
    }

    // Automated pre-processing scene graph verification BEFORE scaling, grounding, or auto-texturing
    const integrityReport = verifySceneGraphIntegrity(loadedScene, {
      fileName: modelEntry.file.name,
      fileExt: modelEntry.ext,
      fileSize: modelEntry.file.size || 0,
      target,
      animations: loadedAnims,
      phase: 'pre-process',
    });

    if (!integrityReport.canProcess) {
      const firstErr =
        integrityReport.issues?.find((i) => i.severity === 'error')?.detail ||
        'Imported 3D scene graph failed pre-processing integrity check.';
      return {
        scene: null,
        animations: loadedAnims,
        sourceName: modelEntry.file.name,
        blocked: true,
        integrityReport,
        error: firstErr,
      };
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
    wrapper.userData.integrityReport = integrityReport;
    wrapper.add(loadedScene);
    const box = new THREE.Box3().setFromObject(loadedScene);
    if (!box.isEmpty()) {
      const sz = box.getSize(new THREE.Vector3());
      const finiteBounds =
        Number.isFinite(sz.x) &&
        Number.isFinite(sz.y) &&
        Number.isFinite(sz.z) &&
        Number.isFinite(box.min.y);
      if (finiteBounds) {
        const targetHeight = target === 'enemy:boss' ? 2.85 : target === 'enemy:cultist' ? 1.98 : 1.88;
        const scale =
          target === 'world:shape'
            ? 136 / Math.max(0.01, sz.x, sz.z)
            : targetHeight / Math.max(0.01, sz.y);
        if (Number.isFinite(scale) && scale > 0) {
          loadedScene.scale.multiplyScalar(scale);
          loadedScene.updateMatrixWorld(true);
          const scaledBox = new THREE.Box3().setFromObject(loadedScene);
          const scCenter = scaledBox.getCenter(new THREE.Vector3());
          if (Number.isFinite(scCenter.x) && Number.isFinite(scCenter.z) && Number.isFinite(scaledBox.min.y)) {
            loadedScene.position.x -= scCenter.x;
            loadedScene.position.z -= scCenter.z;
            loadedScene.position.y -= scaledBox.min.y;
          }
        }
      }
    }

    // Audit native PBR channels from the uploaded file before filling missing maps
    const preAudit = inspectModelTextureMaps(wrapper);
    wrapper.userData.glbUploadAudit = {
      fileName: modelEntry.file.name,
      isGlb: modelEntry.ext === 'glb' || modelEntry.ext === 'gltf',
      missingChannels: Object.values(preAudit.channels)
        .filter((c) => c.status === 'missing' || c.status === 'partial')
        .map((c) => c.key),
      missingUvCount: preAudit.missingUvCount,
    };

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
      integrityReport,
    };
  }

  async function serializePayloadToGlbBuffer(payload) {
    const exporter = new GLTFExporter();
    const restoredVis = [];
    payload.scene?.traverse((node) => {
      if (node?.isLOD && node.userData?.isAutoLodGroup) {
        for (const lv of node.levels || []) {
          if (lv?.object && lv.object.visible === false) {
            restoredVis.push(lv.object);
            lv.object.visible = true;
          }
        }
      }
    });
    try {
      return await new Promise((resolve, reject) => {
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
          (err) => reject(err || new Error('Failed to serialize GLB model.')),
          {
            binary: true,
            animations: payload.animations || [],
          }
        );
      });
    } finally {
      for (const obj of restoredVis) {
        obj.visible = false;
      }
    }
  }

  async function textureToPngBuffer(tex) {
    const img = tex?.image;
    if (!img) return null;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    try {
      if (tex.isDataTexture && img.data) {
        const clamped = new Uint8ClampedArray(img.data.length);
        clamped.set(img.data);
        ctx.putImageData(new ImageData(clamped, w, h), 0, 0);
      } else {
        ctx.drawImage(img, 0, 0, w, h);
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      return blob ? await blob.arrayBuffer() : null;
    } catch {
      return null;
    }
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

    const arrayBuffer = await serializePayloadToGlbBuffer(payload);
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

  async function exportAllModifiedSlotsZip({ activeEditorOverride = null, onProgress = null } = {}) {
    const modelTargets = ['player', 'enemy:cultist', 'enemy:boss', 'world:shape'];
    const textureTargets = ['world:grass', 'world:rock', 'world:wood', 'world:tree'];

    const workItems = [];
    for (const key of modelTargets) {
      const hasOverride =
        Boolean(activeEditorOverride?.isDirty) &&
        activeEditorOverride?.target === key &&
        Boolean(activeEditorOverride?.payload?.scene);
      const slotModified = Boolean(slots[key]?.isModified || slots[key]?.hasModel);

      if (hasOverride) {
        workItems.push({
          kind: 'model',
          target: key,
          payload: activeEditorOverride.payload,
          fromActiveEditor: true,
        });
      } else if (slotModified) {
        let payload = null;
        if (key === 'world:shape') payload = arena.getWorldShapeModel?.() || null;
        else if (key === 'player') payload = knight.getCustomModel?.() || knight.getEditableModelSnapshot?.() || null;
        else if (key === 'enemy:cultist') payload = enemyManager.getCustomEnemyModel?.('cultist') || null;
        else if (key === 'enemy:boss') payload = enemyManager.getCustomEnemyModel?.('boss') || null;
        if (payload?.scene) {
          workItems.push({
            kind: 'model',
            target: key,
            payload: {
              ...payload,
              sourceName: payload.sourceName || slots[key]?.modelSourceName || slots[key]?.label,
            },
            fromActiveEditor: false,
          });
        }
      }

      if (modifiedSlotTextures[key] && Object.keys(modifiedSlotTextures[key]).length > 0) {
        workItems.push({
          kind: 'textures',
          target: key,
          textures: modifiedSlotTextures[key],
        });
      }
    }

    for (const key of textureTargets) {
      if (slots[key]?.isModified && modifiedSlotTextures[key]) {
        workItems.push({
          kind: 'textures',
          target: key,
          textures: modifiedSlotTextures[key],
        });
      }
    }

    if (workItems.length === 0) {
      return {
        ok: false,
        empty: true,
        error: 'No modified character, enemy, or world slots found to export yet.',
      };
    }

    const entries = [];
    const manifestSlots = [];
    const total = workItems.length;

    for (let i = 0; i < workItems.length; i++) {
      const item = workItems[i];
      const safeSlotDir = item.target.replace(/[^a-zA-Z0-9_-]+/g, '-');
      onProgress?.({
        current: i + 1,
        total,
        label: slots[item.target]?.label || item.target,
      });

      if (item.kind === 'model') {
        const arrayBuffer = await serializePayloadToGlbBuffer(item.payload);
        const fileName = buildExportFilename(
          item.payload.sourceName || slots[item.target]?.modelSourceName,
          item.target
        );
        const archivePath = `models/${safeSlotDir}/${fileName}`;
        entries.push({ path: archivePath, data: arrayBuffer });
        manifestSlots.push({
          slot: item.target,
          label: slots[item.target]?.label || item.target,
          type: '3d-model-glb',
          sourceName: item.payload.sourceName || slots[item.target]?.modelSourceName || fileName,
          archivePath,
          bytes: arrayBuffer.byteLength,
          animationCount: item.payload.animations?.length || 0,
          fromUnsavedEditorViewport: Boolean(item.fromActiveEditor),
        });
      } else if (item.kind === 'textures') {
        for (const [channel, info] of Object.entries(item.textures || {})) {
          const pngBuffer = await textureToPngBuffer(info?.texture);
          if (!pngBuffer) continue;
          const cleanBase = String(info?.sourceName || channel)
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9._-]+/g, '-');
          const archivePath = `textures/${safeSlotDir}/${channel}-${cleanBase}.png`;
          entries.push({ path: archivePath, data: pngBuffer });
          manifestSlots.push({
            slot: item.target,
            label: slots[item.target]?.label || item.target,
            type: 'texture-png',
            channel,
            sourceName: info?.sourceName || channel,
            archivePath,
            bytes: pngBuffer.byteLength,
          });
        }
      }
    }

    if (entries.length === 0) {
      return {
        ok: false,
        empty: true,
        error: 'Modified slots produced no exportable binary assets.',
      };
    }

    const now = new Date();
    const manifest = {
      project: 'Husar Souls',
      archiveVersion: 1,
      exportedAt: now.toISOString(),
      totalFiles: entries.length,
      items: manifestSlots,
    };
    entries.unshift({
      path: 'manifest.json',
      data: JSON.stringify(manifest, null, 2),
    });

    const zipBlob = createZipBlob(entries);
    const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 16);
    const zipFileName = `husar-souls-modified-slots-${stamp}.zip`;
    const blobUrl = URL.createObjectURL(zipBlob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = zipFileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 6000);

    onLog?.(
      `🗜 Batch Exported ${manifestSlots.length} modified slot asset(s) into "${zipFileName}" (${Math.max(1, Math.round(zipBlob.size / 1024))} KB).`,
      'special'
    );

    return {
      ok: true,
      fileName: zipFileName,
      bytes: zipBlob.size,
      exportedCount: manifestSlots.length,
      items: manifestSlots,
    };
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
    delete modifiedSlotTextures[target];
    if (characterDefaults.has(target)) {
      restoreCharacterDefault(target);
      return;
    }
    if (slots[target]) {
      slots[target].activeName = null;
      slots[target].hasModel = false;
      slots[target].isModified = false;
      slots[target].modelSourceName = null;
      slots[target].skeletonSummary = null;
    }
  }

  return {
    loadManifest: (url) => extLoader.loadManifest(url),
    attachFiles: (files, target = 'auto') => extLoader.attachFiles(files, target),
    exportModel,
    exportAllModifiedSlotsZip,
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
        isModified: info.isModified,
        skeletonSummary: info.skeletonSummary,
      })),
  };
}
