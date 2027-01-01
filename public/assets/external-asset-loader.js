/**
 * Husar Souls — External Game Asset Loader Script
 * ------------------------------------------------
 * Loaded outside the Vite bundle via <script src="./assets/external-asset-loader.js"></script>.
 * Reads assets/asset-manifest.json and supports attaching new 3D models (.glb, .gltf, .obj)
 * and textures (.png, .jpg, .webp) at runtime, automatically matching files to targets and PBR slots.
 */
(function initHusarExternalAssetLoader(global) {
  'use strict';

  const MODEL_EXTENSIONS = new Set(['glb', 'gltf', 'obj', 'fbx']);
  const TEXTURE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp']);
  const COMPANION_EXTENSIONS = new Set(['bin', 'mtl']);

  function getExt(name) {
    const idx = String(name || '').lastIndexOf('.');
    return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
  }

  function stripExt(name) {
    const idx = String(name || '').lastIndexOf('.');
    return idx >= 0 ? name.slice(0, idx) : String(name || '');
  }

  function normalizeTokenString(name) {
    return stripExt(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function hasAnyToken(normalized, tokens) {
    const padded = ` ${normalized} `;
    for (const t of tokens) {
      if (padded.includes(` ${t} `) || normalized.includes(t)) {
        return true;
      }
    }
    return false;
  }

  const ENEMY_KEYS = ['cultist', 'elder', 'boss', 'colossus', 'regent'];
  const ENEMY_TARGETS = ENEMY_KEYS.map(key => `enemy:${key}`);

  /**
   * Automatically matches a filename to a game target:
   *  - world:shape | world:grass | world:rock | world:wood | world:tree
   *  - player
   *  - enemy:cultist | enemy:elder | enemy:boss | enemy:colossus | enemy:regent
   */
  function detectTargetFromFilename(filename, isModel) {
    const norm = normalizeTokenString(filename);

    // Biome targets accept textures only. A terrain model belongs in the shape slot.
    if (hasAnyToken(norm, ['grass', 'turf', 'meadow', 'moss', 'lawn', 'clover'])) {
      return isModel ? 'world:shape' : 'world:grass';
    }
    if (hasAnyToken(norm, ['tree', 'pine', 'oak', 'foliage', 'canopy', 'leaf', 'leaves', 'needle', 'bush'])) {
      return isModel ? 'world:shape' : 'world:tree';
    }
    if (hasAnyToken(norm, ['wood', 'plank', 'timber', 'bark', 'log', 'lumber', 'bridge', 'crate'])) {
      return isModel ? 'world:shape' : 'world:wood';
    }
    if (hasAnyToken(norm, ['rock', 'stone', 'cliff', 'cobble', 'granite', 'slate', 'brick', 'pebble', 'boulder'])) {
      return isModel ? 'world:shape' : 'world:rock';
    }

    // "map" is also a PBR channel suffix (e.g. regent_normal_map.png).
    if ((isModel && norm.includes('map')) ||
        hasAnyToken(norm, ['world', 'terrain', 'arena', 'landscape', 'ground', 'surface', 'floor', 'citadel', 'level'])) {
      return isModel ? 'world:shape' : 'world:rock';
    }

    if (hasAnyToken(norm, ['regent'])) return 'enemy:regent';
    if (hasAnyToken(norm, ['colossus'])) return 'enemy:colossus';

    // Boss enemy
    if (hasAnyToken(norm, ['boss', 'prelate', 'arch', 'lord', 'king', 'overlord', 'demon', 'titan', 'giant'])) {
      return 'enemy:boss';
    }

    if (hasAnyToken(norm, ['elder'])) return 'enemy:elder';

    // Cultist / general enemy
    if (hasAnyToken(norm, ['cultist', 'enemy', 'hollow', 'minion', 'zealot', 'mob', 'skeleton', 'ghoul', 'zombie', 'undead', 'foe'])) {
      return 'enemy:cultist';
    }

    // Main character / player
    if (hasAnyToken(norm, ['player', 'hero', 'knight', 'husar', 'hussar', 'warrior', 'paladin', 'character', 'char', 'protagonist'])) {
      return 'player';
    }

    // Sensible defaults when ambiguous
    return isModel ? 'player' : 'world:rock';
  }

  /**
   * Matches an image texture filename to a PBR material channel or directional sprite.
   */
  function detectTextureSlot(filename, target) {
    const norm = normalizeTokenString(filename);

    if (ENEMY_TARGETS.includes(target)) {
      if (hasAnyToken(norm, ['back', 'rear'])) return 'sprite:back';
      if (hasAnyToken(norm, ['side', 'profile', 'left', 'right'])) return 'sprite:side';
      if (hasAnyToken(norm, ['front', 'sprite', 'billboard'])) return 'sprite:front';
    }

    if (hasAnyToken(norm, ['normal', 'nrm', 'norm', 'nrml', 'nor'])) return 'normal';
    if (hasAnyToken(norm, ['roughness', 'rough', 'rgh', 'gloss'])) return 'roughness';
    if (hasAnyToken(norm, ['metalness', 'metallic', 'metal', 'met'])) return 'metalness';
    if (hasAnyToken(norm, ['bump', 'height', 'disp', 'displacement'])) return 'bump';
    if (hasAnyToken(norm, ['emissive', 'emission', 'glow', 'emi'])) return 'emissive';
    if (hasAnyToken(norm, ['ao', 'ambient', 'occlusion'])) return 'ao';
    // Check compact suffixes before defaulting to color. A character name
    // such as "colossus" can itself contain a color abbreviation.
    const parts = norm.split(' ');
    const last = parts[parts.length - 1] || '';
    if (last === 'n') return 'normal';
    if (last === 'r') return 'roughness';
    if (last === 'm') return 'metalness';
    if (last === 'b' || last === 'h') return 'bump';
    if (last === 'e') return 'emissive';
    return 'color';
  }

  const state = {
    initialized: false,
    ctx: null,
    manifest: null,
    handlers: null,
  };

  async function withLocalFiles(files, run) {
    const entries = [];
    const companionMap = new Map();
    const linked = new Set();
    try {
      for (const file of files) {
        const blobUrl = URL.createObjectURL(file);
        entries.push({ file, ext: getExt(file.name), blobUrl });
        companionMap.set(file.name.toLowerCase(), blobUrl);
      }
      return await run(entries, companionMap, linked);
    } finally {
      for (const { blobUrl } of entries) URL.revokeObjectURL(blobUrl);
    }
  }

  function configureTexture(tex, slot, maxAnisotropy, isWorldSurface) {
    const { THREE } = state.ctx;
    const isColorLike = slot === 'color' || slot === 'emissive' || slot.startsWith('sprite:');
    tex.colorSpace = isColorLike ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = isWorldSurface ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = isWorldSurface ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, maxAnisotropy || 4);
    tex.needsUpdate = true;
    return tex;
  }

  function loadTextureFromUrl(url, slot, isWorldSurface, manager) {
    const { THREE } = state.ctx;
    const loader = manager ? new THREE.TextureLoader(manager) : state.ctx.loaders.texture;
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (tex) => resolve(configureTexture(tex, slot, state.ctx.maxAnisotropy, isWorldSurface)),
        undefined,
        (err) => reject(err instanceof Error ? err : new Error('Failed to decode image.'))
      );
    });
  }

  function applyTextureSetToObject(object3d, textureSet) {
    if (!object3d || !textureSet) return 0;
    let appliedMaterials = 0;
    object3d.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (textureSet.color) mat.map = textureSet.color;
        if (textureSet.normal) mat.normalMap = textureSet.normal;
        if (textureSet.roughness) mat.roughnessMap = textureSet.roughness;
        if (textureSet.metalness) mat.metalnessMap = textureSet.metalness;
        if (textureSet.bump) mat.bumpMap = textureSet.bump;
        if (textureSet.ao) mat.aoMap = textureSet.ao;
        if (textureSet.emissive) {
          mat.emissiveMap = textureSet.emissive;
          if (mat.emissive && mat.emissive.getHex() === 0) {
            mat.emissive.setHex(0xffffff);
          }
        }
        mat.needsUpdate = true;
        appliedMaterials++;
      }
    });
    return appliedMaterials;
  }

  function normalizeModelScaleAndGround(modelGroup, targetHeight, targetSpan) {
    const { THREE } = state.ctx;
    const wrapper = new THREE.Group();
    wrapper.add(modelGroup);

    // Enable shadows cleanly on every submesh
    modelGroup.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    const box = new THREE.Box3().setFromObject(modelGroup);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());

      let scale = 1;
      if (targetSpan && (size.x > 0.001 || size.z > 0.001)) {
        const maxHorizontal = Math.max(size.x, size.z);
        scale = targetSpan / maxHorizontal;
      } else if (targetHeight && size.y > 0.001) {
        scale = targetHeight / size.y;
      }

      modelGroup.scale.multiplyScalar(scale);
      modelGroup.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(modelGroup);
      const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
      modelGroup.position.x -= scaledCenter.x;
      modelGroup.position.z -= scaledCenter.z;
      modelGroup.position.y -= scaledBox.min.y;
    }

    return wrapper;
  }

  const SAFE_NEUTRAL_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mP8////fwYGBgYABf4C/9y8l/8AAAAASUVORK5CYII=';

  async function loadModelFromUrl(url, ext, companionMap, linked = new Set()) {
    const { THREE, LoaderClasses } = state.ctx;
    const manager = new THREE.LoadingManager();

    if (companionMap) manager.setURLModifier((uri) => {
      if (uri.startsWith('data:')) return uri;
      const base = decodeURIComponent(uri.split(/[?#]/)[0]).split(/[\\/]/).pop().toLowerCase();
      const resolved = companionMap.get(base);
      if (resolved) {
        linked.add(resolved);
        return resolved;
      }
      if (/\.(png|jpe?g|webp|bmp|tga|gif|tif|tiff)$/i.test(base)) return SAFE_NEUTRAL_PNG_DATA_URL;
      throw new Error(`Missing companion file "${base}". Select it together with the model.`);
    });

    if (ext === 'glb' || ext === 'gltf') {
      const gltfLoader = new LoaderClasses.GLTFLoader(manager);
      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      });
      const rootScene = gltf.scene || (Array.isArray(gltf.scenes) ? gltf.scenes[0] : null);
      return { scene: rootScene, animations: gltf.animations || [] };
    }

    if (ext === 'obj') {
      const objLoader = new LoaderClasses.OBJLoader(manager);
      // Look for companion .mtl file if provided
      if (companionMap) {
        for (const [name, blobUrl] of companionMap.entries()) {
          if (name.endsWith('.mtl')) {
            linked.add(blobUrl);
            const mtlLoader = new LoaderClasses.MTLLoader(manager);
            const materials = await new Promise((resolve, reject) => {
              mtlLoader.load(blobUrl, resolve, undefined, reject);
            });
            materials.preload();
            objLoader.setMaterials(materials);
            break;
          }
        }
      }
      const obj = await new Promise((resolve, reject) => {
        objLoader.load(url, resolve, undefined, reject);
      });
      return { scene: obj, animations: [] };
    }

    if (ext === 'fbx') {
      const fbxLoader = new LoaderClasses.FBXLoader(manager);
      const fbx = await new Promise((resolve, reject) => {
        fbxLoader.load(url, resolve, undefined, reject);
      });
      return { scene: fbx, animations: fbx.animations || [] };
    }

    throw new Error(`Unsupported model extension: .${ext}`);
  }

  async function applyManifestAsset(manifest) {
    if (!manifest || !state.handlers) return;
    state.manifest = manifest;

    // 1. World shape model
    if (manifest.world?.shapeModelUrl) {
      try {
        const ext = getExt(manifest.world.shapeModelUrl);
        const loaded = await loadModelFromUrl(manifest.world.shapeModelUrl, ext, null);
        const fullDiameter = (manifest.world.fullRadius || 68) * 2;
        const normalized = normalizeModelScaleAndGround(loaded.scene, null, fullDiameter);
        state.handlers.onWorldShapeLoaded?.(normalized, manifest.world.shapeModelUrl);
      } catch (err) {
        console.warn('[ExternalAssetLoader] Failed world shape load:', err);
      }
    }

    // 2. World biome textures (grass, rock, wood, tree)
    const biomes = manifest.world?.textures || {};
    for (const biome of ['grass', 'rock', 'wood', 'tree']) {
      const channels = biomes[biome];
      if (!channels) continue;
      for (const slot of ['color', 'normal', 'roughness', 'bump']) {
        const url = channels[slot];
        if (!url) continue;
        try {
          const tex = await loadTextureFromUrl(url, slot, true);
          state.handlers.onWorldBiomeTextureLoaded?.(biome, slot, tex, url);
        } catch (err) {
          console.warn(`[ExternalAssetLoader] Failed ${biome}.${slot} texture:`, err);
        }
      }
    }

    // 3. Player model & textures
    if (manifest.player) {
      const pTex = {};
      for (const slot of ['color', 'normal', 'roughness', 'metalness']) {
        const url = manifest.player.textures?.[slot];
        if (!url) continue;
        try {
          pTex[slot] = await loadTextureFromUrl(url, slot, false);
        } catch (err) {
          console.warn(`[ExternalAssetLoader] Failed player.${slot}:`, err);
        }
      }
      const { modelUrl, maleModelUrl } = manifest.player;
      if (modelUrl || maleModelUrl) {
        await Promise.all(Object.entries({ female: modelUrl, male: maleModelUrl }).map(async ([variant, url]) => {
          if (!url) return;
          try {
            const loaded = await loadModelFromUrl(url, getExt(url), null);
            applyTextureSetToObject(loaded.scene, pTex);
            const scene = normalizeModelScaleAndGround(loaded.scene, manifest.player.targetHeight || 1.88, null);
            state.handlers.onPlayerModelLoaded?.(
              { scene, animations: loaded.animations, textures: pTex }, url, true, variant
            );
          } catch (err) {
            console.warn('[ExternalAssetLoader] Failed player model:', url, err);
          }
        }));
      } else if (Object.keys(pTex).length > 0) {
        state.handlers.onPlayerTexturesLoaded?.(pTex, 'manifest');
      }
    }

    // 4. Enemy models & textures
    const enemyModels = new Map();
    for (const enemyKey of ENEMY_KEYS) {
      const cfg = manifest.enemies?.[enemyKey];
      if (!cfg) continue;
      const eTex = {};
      for (const slot of ['color', 'normal', 'roughness', 'metalness']) {
        const url = cfg.textures?.[slot];
        if (!url) continue;
        try {
          eTex[slot] = await loadTextureFromUrl(url, slot, false);
        } catch (err) {
          console.warn(`[ExternalAssetLoader] Failed ${enemyKey}.${slot}:`, err);
        }
      }
      if (cfg.modelUrl) {
        try {
          const ext = getExt(cfg.modelUrl);
          // Share decoded textures and clips, but normalize each enemy rig independently.
          if (!enemyModels.has(cfg.modelUrl)) {
            enemyModels.set(cfg.modelUrl, await loadModelFromUrl(cfg.modelUrl, ext, null));
          }
          const loaded = enemyModels.get(cfg.modelUrl);
          const model = state.ctx.THREE.SkeletonUtils.clone(loaded.scene, { cloneMaterials: true });
          applyTextureSetToObject(model, eTex);
          const normalized = normalizeModelScaleAndGround(
            model,
            cfg.targetHeight || (enemyKey === 'regent' ? 2.65 : enemyKey === 'colossus' ? 3.8 : enemyKey === 'boss' ? 3.35 : 1.98),
            null
          );
          state.handlers.onEnemyModelLoaded?.(
            enemyKey,
            { scene: normalized, animations: loaded.animations, textures: eTex },
            cfg.modelUrl,
            true
          );
        } catch (err) {
          console.warn(`[ExternalAssetLoader] Failed ${enemyKey} model:`, err);
        }
      } else if (Object.keys(eTex).length > 0) {
        state.handlers.onEnemyTexturesLoaded?.(enemyKey, eTex, 'manifest');
      }
    }

    // Equipment is part of each mesh, so its bounds can be offset from the feet.
    if (state.handlers.onSanctuaryNpcLoaded) {
      await Promise.all(Object.entries(manifest.sanctuary || {}).map(async ([id, cfg]) => {
        if (!cfg?.modelUrl) return;
        try {
          const loaded = await loadModelFromUrl(cfg.modelUrl, getExt(cfg.modelUrl), null);
          const model = normalizeModelScaleAndGround(loaded.scene, cfg.targetHeight || 1.88, null);
          model.rotation.y = cfg.rotationY || 0;
          model.position.set(cfg.offsetX || 0, 0, cfg.offsetZ || 0);
          state.handlers.onSanctuaryNpcLoaded(id, model, loaded.animations);
        } catch (err) {
          console.warn(`[ExternalAssetLoader] Failed sanctuary model ${id}:`, err);
        }
      }));
    }
  }

  /**
   * Attaches user-selected/dropped model & texture files, automatically matching files
   * to target entities (World Shape, Grass/Rock/Wood/Tree, Main Character, Cultist, Boss)
   * and binding companion textures to newly attached 3D models.
   */
  async function attachFiles(fileList, explicitTarget = 'auto') {
    if (!state.initialized) {
      throw new Error('ExternalAssetLoader is not initialized yet.');
    }

    const files = Array.from(fileList || []);
    if (files.length === 0) return [];

    return withLocalFiles(files, (entries, companionMap, linked) =>
      attachSelection(entries, companionMap, linked, explicitTarget));
  }

  async function attachSelection(entries, companionMap, linked, explicitTarget) {
    const modelFiles = [];
    const textureFiles = [];
    const results = [];

    for (const entry of entries) {
      const { file, ext } = entry;
      if (MODEL_EXTENSIONS.has(ext)) {
        modelFiles.push(entry);
      } else if (TEXTURE_EXTENSIONS.has(ext)) {
        textureFiles.push(entry);
      } else if (COMPANION_EXTENSIONS.has(ext)) {
        continue;
      } else {
        results.push({
          fileName: file.name,
          target: 'unknown',
          slot: ext || 'file',
          kind: 'unsupported',
          status: 'skipped',
        });
      }
    }

    // Group textures by matched target
    const texturesByTarget = new Map();
    const modelTargets = new Set();
    const validModels = [];

    // Resolve companions and validate before touching a live game slot.
    for (const entry of modelFiles) {
      const target = explicitTarget === 'auto' ? detectTargetFromFilename(entry.file.name, true) : explicitTarget;
      modelTargets.add(target);
      try {
        if (target.startsWith('world:') && target !== 'world:shape') {
          throw new Error('Choose World Map Shape to import a model into the world.');
        }
        const loaded = await loadModelFromUrl(entry.blobUrl, entry.ext, companionMap, linked);
        const report = state.ctx.verifySceneGraphIntegrity(loaded.scene, {
          target, animations: loaded.animations, fileName: entry.file.name, phase: 'pre-process',
        });
        if (!report.canProcess) throw new Error(report.issues.find(i => i.severity === 'error')?.detail || report.summary);
        validModels.push({ entry, target, loaded });
      } catch (error) {
        results.push({ fileName: entry.file.name, target, slot: '3d-model', kind: 'model', status: `error: ${error.message}` });
      }
    }
    for (const { file, ext, blobUrl } of entries) {
      if (COMPANION_EXTENSIONS.has(ext) || linked.has(blobUrl)) {
        results.push({ fileName: file.name, target: 'companion', slot: ext, kind: 'companion',
          status: linked.has(blobUrl) ? 'linked' : 'unused' });
      }
    }

    // First determine targets for models so companion textures can bind automatically if target='auto'
    const singleModelTarget =
      modelFiles.length === 1
        ? explicitTarget !== 'auto'
          ? explicitTarget
          : detectTargetFromFilename(modelFiles[0].file.name, true)
        : null;

    for (const texEntry of textureFiles) {
      if (linked.has(texEntry.blobUrl)) continue;
      let target =
        explicitTarget !== 'auto'
          ? explicitTarget
          : detectTargetFromFilename(texEntry.file.name, false);

      // If user attached 1 character/enemy/world model + generically named texture (e.g., "diffuse.png", "normal.png"),
      // match the texture directly to that attached model's target!
      if (explicitTarget === 'auto' && singleModelTarget) {
        const norm = normalizeTokenString(texEntry.file.name);
        const explicitlyBiome = hasAnyToken(norm, ['grass', 'rock', 'wood', 'tree']);
        if (!explicitlyBiome) {
          target = singleModelTarget;
        }
      }

      const slot = detectTextureSlot(texEntry.file.name, target);
      const isWorldSurface = target.startsWith('world:');
      try {
        const texture = await loadTextureFromUrl(texEntry.blobUrl, slot, isWorldSurface);
        if (!texturesByTarget.has(target)) texturesByTarget.set(target, {});
        texturesByTarget.get(target)[slot] = texture;
        results.push({
          fileName: texEntry.file.name,
          target,
          slot,
          kind: 'texture',
          status: 'matched',
          texture,
        });
      } catch (err) {
        results.push({
          fileName: texEntry.file.name,
          target,
          slot,
          kind: 'texture',
          status: `error: ${err.message}`,
        });
      }
    }

    // Load & bind 3D models
    for (const { entry: modelEntry, target, loaded } of validModels) {
      try {
        const targetTextures = texturesByTarget.get(target) || {};
        if (Object.keys(targetTextures).length > 0) {
          applyTextureSetToObject(loaded.scene, targetTextures);
        }

        let normalized;
        if (target === 'world:shape' || target.startsWith('world:')) {
          const fullDiameter = (state.manifest?.world?.fullRadius || 68) * 2;
          normalized = normalizeModelScaleAndGround(loaded.scene, null, fullDiameter);
          state.handlers.onWorldShapeLoaded?.(normalized, modelEntry.file.name);
        } else if (target === 'player') {
          normalized = normalizeModelScaleAndGround(
            loaded.scene,
            state.manifest?.player?.targetHeight || 1.88,
            null
          );
          state.handlers.onPlayerModelLoaded?.(
            { scene: normalized, animations: loaded.animations, textures: targetTextures },
            modelEntry.file.name
          );
        } else if (ENEMY_TARGETS.includes(target)) {
          const enemyKey = target.split(':')[1];
          const defaultH = enemyKey === 'regent' ? 2.65 : enemyKey === 'colossus' ? 3.8 : enemyKey === 'boss' ? 3.35 : 1.98;
          normalized = normalizeModelScaleAndGround(
            loaded.scene,
            state.manifest?.enemies?.[enemyKey]?.targetHeight || defaultH,
            null
          );
          state.handlers.onEnemyModelLoaded?.(
            enemyKey,
            { scene: normalized, animations: loaded.animations, textures: targetTextures },
            modelEntry.file.name
          );
        }

        results.push({
          fileName: modelEntry.file.name,
          target,
          slot: '3d-model',
          kind: 'model',
          status: loaded.animations?.length ? `matched (${loaded.animations.length} anims)` : 'matched',
        });
      } catch (err) {
        results.push({
          fileName: modelEntry.file.name,
          target,
          slot: '3d-model',
          kind: 'model',
          status: `error: ${err.message}`,
        });
      }
    }

    // A failed model import must not apply its textures to the previous model.
    for (const [target, texMap] of texturesByTarget.entries()) {
      if (modelTargets.has(target)) continue;
      const sampleName =
        results.find((r) => r.target === target && r.kind === 'texture')?.fileName || 'custom texture';

      if (target.startsWith('world:')) {
        const biome = target.split(':')[1];
        const validBiome = ['grass', 'rock', 'wood', 'tree'].includes(biome) ? biome : 'rock';
        for (const [slot, tex] of Object.entries(texMap)) {
          state.handlers.onWorldBiomeTextureLoaded?.(validBiome, slot, tex, sampleName);
        }
      } else if (target === 'player') {
        state.handlers.onPlayerTexturesLoaded?.(texMap, sampleName);
      } else if (ENEMY_TARGETS.includes(target)) {
        const enemyKey = target.split(':')[1];
        state.handlers.onEnemyTexturesLoaded?.(enemyKey, texMap, sampleName);
      }
    }

    return results;
  }

  global.HusarExternalAssetLoader = {
    init(ctx, handlers) {
      state.ctx = ctx;
      state.handlers = handlers;
      state.initialized = true;
      return this;
    },
    async loadManifest(url = './assets/asset-manifest.json') {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const manifest = await res.json();
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return null;
        await applyManifestAsset(manifest);
        return manifest;
      } catch (err) {
        console.warn('[ExternalAssetLoader] Manifest load skipped:', err);
        return null;
      }
    },
    attachFiles,
    withLocalFiles,
    loadModelFromUrl,
    applyTextureSetToObject,
    detectTargetFromFilename,
    detectTextureSlot,
    getManifest() {
      return state.manifest;
    },
  };
})(window);
