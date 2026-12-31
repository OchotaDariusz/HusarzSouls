import * as THREE from '../engine/index.js';
import { SkeletonUtils } from '../engine/index.js';
import { ensureSkeletonForModel, inspectModelSkeleton } from '../assets/AutoRigBuilder.js';
import { syncVertexBlendShadersOnHierarchy } from '../assets/VertexPainterEngine.js';

const ASSET_BASE = import.meta.env.BASE_URL || './';
const SPRITE_PATHS = {
  front: `${ASSET_BASE}assets/aistudio/ChatGPT_Image_Sep_26__2026__06_24_34_PM-6_8ea8376b.png`,
  back: `${ASSET_BASE}assets/aistudio/ChatGPT_Image_Sep_26__2026__06_24_34_PM-5_164d8b6f.png`,
  side: `${ASSET_BASE}assets/aistudio/ChatGPT_Image_Sep_26__2026__06_24_33_PM-4_5b30998c.png`,
};

const MAX_SPRITE_DIM = 768;

function yieldFrame() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function chromaKeyImageToTexture(img) {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const scale = Math.min(1, MAX_SPRITE_DIM / Math.max(natW, natH, 1));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Trim pure green chroma background and despill border pixels
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxRB = Math.max(r, b);
    const excessGreen = g - maxRB;

    if (g > 85 && excessGreen > 24) {
      const t = Math.min(1, (excessGreen - 24) / 48);
      data[i + 3] = Math.round(data[i + 3] * (1 - t));
      if (data[i + 3] > 0) {
        data[i + 1] = Math.min(g, maxRB + 6);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeFallbackSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const cx = c.getContext('2d');
  cx.fillStyle = '#5a1e24';
  cx.fillRect(36, 40, 56, 180);
  cx.fillStyle = '#d4c3b0';
  cx.beginPath();
  cx.arc(64, 34, 20, 0, Math.PI * 2);
  cx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function loadRawImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function createCultistEnemyManager(scene, arena) {
  const enemies = [];
  const preloadedWaves = new Map();
  let preloadGeneration = 0;
  let warmupProbe = null;
  let nextEnemyId = 1;
  const defaultTextures = { front: null, back: null, side: null };
  let textures = { front: null, back: null, side: null };
  let texturesReady = false;

  const customEnemyAssets = {
    cultist: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
    boss: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
  };

  // Download all 3 sprites in parallel, then chroma-key one per frame so startup stays smooth
  const texturesPromise = (async () => {
    const [frontImg, backImg, sideImg] = await Promise.all([
      loadRawImage(SPRITE_PATHS.front),
      loadRawImage(SPRITE_PATHS.back),
      loadRawImage(SPRITE_PATHS.side),
    ]);
    const front = frontImg ? chromaKeyImageToTexture(frontImg) : makeFallbackSpriteTexture();
    await yieldFrame();
    const back = backImg ? chromaKeyImageToTexture(backImg) : makeFallbackSpriteTexture();
    await yieldFrame();
    const side = sideImg ? chromaKeyImageToTexture(sideImg) : makeFallbackSpriteTexture();

    defaultTextures.front = front;
    defaultTextures.back = back;
    defaultTextures.side = side;
    textures = {
      front: customEnemyAssets.cultist.customSprites.front || front,
      back: customEnemyAssets.cultist.customSprites.back || back,
      side: customEnemyAssets.cultist.customSprites.side || side,
    };
    texturesReady = true;
    for (const enemy of enemies) {
      if (!enemy.customModelState) {
        enemy.billboardMat.map = textures.front;
        enemy.billboardMat.needsUpdate = true;
      }
    }
    for (const entry of preloadedWaves.values()) {
      for (const enemy of entry.enemies) {
        if (!enemy.customModelState) {
          enemy.billboardMat.map = textures.front;
          enemy.billboardMat.needsUpdate = true;
        }
      }
    }
  })();

  // Shared geometries for world-space floating HP bars, telegraph rings & boss auras
  const shadowGeo = new THREE.CircleGeometry(0.56, 18);
  const billboardGeo = new THREE.PlaneGeometry(1.55, 2.08);
  billboardGeo.translate(0, 1.04, 0);

  const slashArcGeo = new THREE.RingGeometry(0.65, 1.75, 22, 1, -Math.PI * 0.4, Math.PI * 0.8);
  slashArcGeo.rotateX(-Math.PI / 2);

  const telegraphGeo = new THREE.RingGeometry(0.68, 0.85, 24);
  const staggerRingGeo = new THREE.RingGeometry(0.32, 0.46, 20);
  const bossAuraRingGeo = new THREE.RingGeometry(0.75, 1.55, 32);
  const bossAuraShroudGeo = new THREE.CylinderGeometry(0.55, 1.05, 2.25, 18, 1, true);
  const hpBgGeo = new THREE.PlaneGeometry(0.92, 0.09);
  const hpFillGeo = new THREE.PlaneGeometry(0.88, 0.06);
  let waveHasProgress = false;

  function findClipByKeywords(clips, keywords) {
    if (!clips || clips.length === 0) return null;
    for (const kw of keywords) {
      const found = clips.find((c) => c.name.toLowerCase().includes(kw));
      if (found) return found;
    }
    return null;
  }

  function applyTexturesToEnemyModel(modelScene, texMap) {
    if (!modelScene || !texMap) return;
    modelScene.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (texMap.color) mat.map = texMap.color;
        if (texMap.normal) mat.normalMap = texMap.normal;
        if (texMap.roughness) mat.roughnessMap = texMap.roughness;
        if (texMap.metalness) mat.metalnessMap = texMap.metalness;
        mat.needsUpdate = true;
      }
    });
  }

  function attachCustomModelToEnemy(enemy, asset) {
    while (enemy.customModelPivot.children.length > 0) {
      enemy.customModelPivot.remove(enemy.customModelPivot.children[0]);
    }
    if (enemy.customModelState?.mixer) {
      enemy.customModelState.mixer.stopAllAction();
    }
    enemy.customModelState = null;

    if (!asset?.modelTemplate) {
      enemy.customModelPivot.visible = false;
      enemy.billboardMesh.visible = true;
      return;
    }

    const cloned = SkeletonUtils.clone(asset.modelTemplate);
    cloned.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          child.material = Array.isArray(child.material)
            ? child.material.map((m) => m.clone())
            : child.material.clone();
        }
      }
    });
    if (asset.textures && Object.keys(asset.textures).length > 0) {
      applyTexturesToEnemyModel(cloned, asset.textures);
    }
    syncVertexBlendShadersOnHierarchy(cloned);

    enemy.customModelPivot.add(cloned);
    enemy.customModelPivot.visible = true;
    enemy.billboardMesh.visible = false;

    let mixer = null;
    let actions = null;
    let activeAction = null;
    if (asset.animations && asset.animations.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      const idleClip = findClipByKeywords(asset.animations, ['idle', 'stand']) || asset.animations[0];
      const runClip = findClipByKeywords(asset.animations, ['walk', 'run', 'chase', 'move']);
      const attackClip = findClipByKeywords(asset.animations, ['attack', 'slash', 'strike', 'swing']);
      const staggerClip = findClipByKeywords(asset.animations, ['hit', 'stagger', 'hurt', 'stun']);
      actions = {
        idle: idleClip ? mixer.clipAction(idleClip) : null,
        run: runClip ? mixer.clipAction(runClip) : null,
        attack: attackClip ? mixer.clipAction(attackClip) : null,
        stagger: staggerClip ? mixer.clipAction(staggerClip) : null,
      };
      if (actions.idle) {
        actions.idle.play();
        activeAction = actions.idle;
      }
    }

    enemy.customModelState = {
      model: cloned,
      mixer,
      actions,
      activeAction,
    };
  }

  function createEnemy({
    x,
    z,
    isBoss = false,
    wave = 1,
    isPracticeDummy = false,
    practicePassive = false,
    customName = null,
    maxHpOverride = null,
    staged = false,
  }) {
    const scale = isBoss ? 1.42 : 1.0 + Math.random() * 0.08;
    const maxHp =
      maxHpOverride != null
        ? maxHpOverride
        : isBoss
          ? Math.round(310 * Math.pow(1.25, Math.max(0, wave - 2)))
          : Math.round(85 * Math.pow(1.22, Math.max(0, wave - 1)));
    const attackDamage = isBoss
      ? Math.round(28 + Math.max(0, wave - 2) * 5.5)
      : Math.round(16 + Math.max(0, wave - 1) * 4.2);
    const name = customName || (isBoss ? 'Arch-Hollow Prelate' : 'Hollow Cultist');

    const root = new THREE.Group();
    root.position.set(x, 0, z);

    // Ground shadow
    const shadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    shadow.scale.setScalar(scale);
    root.add(shadow);

    // Directional Chroma-Keyed Sprite Billboard (using the 3 user-attached orthographic sheets)
    const billboardMat = new THREE.MeshStandardMaterial({
      map: textures.front,
      transparent: true,
      alphaTest: 0.14,
      roughness: 0.78,
      metalness: 0.05,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(isBoss ? 0x240609 : 0x050304),
      emissiveIntensity: 0.35,
    });
    const billboardMesh = new THREE.Mesh(billboardGeo, billboardMat);
    billboardMesh.scale.setScalar(scale);
    billboardMesh.castShadow = true;
    root.add(billboardMesh);

    const customModelPivot = new THREE.Group();
    customModelPivot.visible = false;
    root.add(customModelPivot);

    // Attack Telegraph Ring at Feet (glows bright crimson during enemy windup)
    const telegraphMat = new THREE.MeshBasicMaterial({
      color: 0xff2b38,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const telegraphRing = new THREE.Mesh(telegraphGeo, telegraphMat);
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 0.03;
    telegraphRing.scale.setScalar(scale);
    root.add(telegraphRing);

    // Enemy Attack Slash Arc
    const enemySlashMat = new THREE.MeshBasicMaterial({
      color: isBoss ? 0xff4030 : 0xd93838,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const enemySlashMesh = new THREE.Mesh(slashArcGeo, enemySlashMat);
    enemySlashMesh.position.y = 1.05 * scale;
    enemySlashMesh.scale.setScalar(scale);
    root.add(enemySlashMesh);

    // Overhead Staggered Halo Ring (visible during 'staggered' animation state)
    const staggerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffcc4d,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const staggerRingMesh = new THREE.Mesh(staggerRingGeo, staggerRingMat);
    staggerRingMesh.rotation.x = -Math.PI / 2;
    staggerRingMesh.position.y = 2.08 * scale;
    staggerRingMesh.scale.setScalar(scale);
    root.add(staggerRingMesh);

    // Boss Phase 2 Dark Aura (Ground Abyssal Ring + Rising Shadow Shroud)
    let bossAuraRingMesh = null;
    let bossAuraRingMat = null;
    let bossAuraShroudMesh = null;
    let bossAuraShroudMat = null;
    if (isBoss) {
      bossAuraRingMat = new THREE.MeshBasicMaterial({
        color: 0x3b0724,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bossAuraRingMesh = new THREE.Mesh(bossAuraRingGeo, bossAuraRingMat);
      bossAuraRingMesh.rotation.x = -Math.PI / 2;
      bossAuraRingMesh.position.y = 0.025;
      bossAuraRingMesh.scale.setScalar(scale);
      root.add(bossAuraRingMesh);

      bossAuraShroudMat = new THREE.MeshBasicMaterial({
        color: 0x1a0414,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bossAuraShroudMesh = new THREE.Mesh(bossAuraShroudGeo, bossAuraShroudMat);
      bossAuraShroudMesh.position.y = 1.12 * scale;
      bossAuraShroudMesh.scale.setScalar(scale);
      root.add(bossAuraShroudMesh);
    }

    // Floating 3D HP Bar above non-boss enemies
    let hpFillMesh = null;
    let hpGroup = null;
    if (!isBoss) {
      hpGroup = new THREE.Group();
      hpGroup.position.y = 2.28 * scale;
      const bg = new THREE.Mesh(
        hpBgGeo,
        new THREE.MeshBasicMaterial({ color: 0x100c12, transparent: true, opacity: 0.82 })
      );
      hpFillMesh = new THREE.Mesh(
        hpFillGeo,
        new THREE.MeshBasicMaterial({ color: 0xc92a35 })
      );
      hpFillMesh.position.z = 0.005;
      hpGroup.add(bg);
      hpGroup.add(hpFillMesh);
      hpGroup.visible = false;
      root.add(hpGroup);
    }

    scene.add(root);

    const enemy = {
      id: nextEnemyId++,
      name,
      isBoss,
      scale,
      radius: 0.55 * scale,
      maxHp,
      hp: maxHp,
      attackDamage,
      attackRange: isBoss ? 2.65 : 2.1,
      moveSpeed: isBoss ? 2.85 : 2.55 + Math.random() * 0.45,
      facingYaw: Math.atan2(-x, -z),
      state: 'chase', // 'chase' | 'windup' | 'strike' | 'recover' | 'staggered' | 'dead'
      stateTimer: 0,
      staggerDuration: 0.9,
      justStaggered: false,
      maxStun: isBoss ? 100 + Math.max(0, wave - 2) * 15 : 100,
      stun: 0,
      stunDecayDelay: 0,
      riposteVulnerable: false,
      riposteDuration: 3.2,
      riposteTimer: 0,
      justBecameRiposteVulnerable: false,
      phase2: false,
      justEnteredPhase2: false,
      windupDuration: isBoss ? 0.72 : 0.6,
      strikeDuration: 0.24,
      recoverDuration: isBoss ? 0.88 : 1.05,
      didStrikeDamage: false,
      hitFlashTimer: 0,
      hazardCooldown: 0,
      deathTimer: 0,
      isPracticeDummy: Boolean(isPracticeDummy),
      practicePassive: Boolean(practicePassive),
      practiceHomeX: x,
      practiceHomeZ: z,
      practiceAutoHealTimer: 0,
      justPracticeBroken: false,
      knockVel: new THREE.Vector3(),
      strafeSign: Math.random() > 0.5 ? 1 : -1,
      root,
      billboardMesh,
      billboardMat,
      customModelPivot,
      customModelState: null,
      telegraphMat,
      enemySlashMesh,
      enemySlashMat,
      staggerRingMesh,
      staggerRingMat,
      bossAuraRingMesh,
      bossAuraRingMat,
      bossAuraShroudMesh,
      bossAuraShroudMat,
      hpGroup,
      hpFillMesh,
    };

    const assetKey = isBoss ? 'boss' : 'cultist';
    if (customEnemyAssets[assetKey]?.modelTemplate) {
      attachCustomModelToEnemy(enemy, customEnemyAssets[assetKey]);
    } else if (customEnemyAssets[assetKey]?.textures?.color) {
      billboardMat.map = customEnemyAssets[assetKey].textures.color;
      billboardMat.needsUpdate = true;
    }

    if (!staged) {
      enemies.push(enemy);
    }
    return enemy;
  }

  function disposeEnemyResources(enemy) {
    if (!enemy) return;
    scene.remove(enemy.root);
    enemy.billboardMat?.dispose?.();
    enemy.telegraphMat?.dispose?.();
    enemy.enemySlashMat?.dispose?.();
    enemy.staggerRingMat?.dispose?.();
    enemy.bossAuraRingMat?.dispose?.();
    enemy.bossAuraShroudMat?.dispose?.();
    if (enemy.customModelState?.mixer) {
      enemy.customModelState.mixer.stopAllAction();
    }
    if (enemy.customModelState?.model) {
      enemy.customModelState.model.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) mat?.dispose?.();
      });
    }
    if (enemy.hpGroup) {
      for (const child of enemy.hpGroup.children) {
        child.material?.dispose?.();
      }
    }
  }

  function clearAllEnemies() {
    while (enemies.length > 0) {
      disposeEnemyResources(enemies.pop());
    }
  }

  function clearPreloadedWaves(keepWave = null) {
    preloadGeneration++;
    for (const [w, entry] of preloadedWaves.entries()) {
      if (keepWave !== null && w === keepWave) continue;
      for (const enemy of entry.enemies) {
        disposeEnemyResources(enemy);
      }
      preloadedWaves.delete(w);
    }
  }

  function computeWaveSpecs(waveNum) {
    const count = waveNum >= 3 ? 2 + Math.min(3, waveNum - 2) : 2 + waveNum;
    const wavePlayableRadius = arena.getWaveRadius ? arena.getWaveRadius(waveNum) : arena.arenaRadius;
    const minSafeSpawn = (arena.safeAreaRadius || 9.0) + 6.0;
    const spawnRadius = Math.max(
      minSafeSpawn,
      Math.min(wavePlayableRadius - 4.5, 19.5 + (waveNum - 1) * 7.2)
    );
    const specs = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + waveNum * 0.7;
      specs.push({
        x: Math.cos(angle) * spawnRadius,
        z: Math.sin(angle) * spawnRadius,
        isBoss: false,
        wave: waveNum,
      });
    }
    if (waveNum >= 2) {
      const bossAngle = ((waveNum % 8) / 8) * Math.PI * 2 + Math.PI * 0.5;
      const bossR = Math.max(
        minSafeSpawn + 2.0,
        Math.min(wavePlayableRadius - 5.2, 23.0 + (waveNum - 2) * 7.2)
      );
      specs.push({
        x: Math.cos(bossAngle) * bossR,
        z: Math.sin(bossAngle) * bossR,
        isBoss: true,
        wave: waveNum,
      });
    }
    return { specs, wavePlayableRadius };
  }

  async function preloadWave(waveNum) {
    const targetWave = Math.max(1, Math.floor(waveNum));
    if (preloadedWaves.has(targetWave)) {
      const existing = preloadedWaves.get(targetWave);
      if (existing.complete || existing.promise) return existing.promise || existing;
    }

    const myGen = preloadGeneration;
    const { specs } = computeWaveSpecs(targetWave);
    const entry = {
      wave: targetWave,
      enemies: [],
      specs,
      complete: false,
      promise: null,
    };
    preloadedWaves.set(targetWave, entry);

    entry.promise = (async () => {
      for (let i = 0; i < specs.length; i++) {
        if (myGen !== preloadGeneration || !preloadedWaves.has(targetWave)) return null;
        if (entry.enemies.length > i) continue;
        const spec = specs[i];
        const enemy = createEnemy({ ...spec, staged: true });
        enemy.root.visible = false;
        entry.enemies.push(enemy);
        // Spread enemy cloning/material setup across frames to avoid combat hitches
        if (i + 1 < specs.length) {
          await yieldFrame();
        }
      }
      entry.complete = true;
      return entry;
    })();

    return entry.promise;
  }

  function spawnWave(waveNum) {
    clearAllEnemies();
    waveHasProgress = false;
    const targetWave = Math.max(1, Math.floor(waveNum));
    const { specs, wavePlayableRadius } = computeWaveSpecs(targetWave);

    // Reuse incrementally preloaded enemies for this wave if available
    const staged = preloadedWaves.get(targetWave);
    if (staged) {
      preloadedWaves.delete(targetWave);
    }

    const prevRadius = arena.arenaRadius;
    if (wavePlayableRadius > arena.arenaRadius) {
      arena.arenaRadius = wavePlayableRadius;
    }

    const stagedList = staged?.enemies || [];
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      let enemy = null;
      const matchIdx = stagedList.findIndex((e) => e.isBoss === spec.isBoss);
      if (matchIdx !== -1) {
        enemy = stagedList.splice(matchIdx, 1)[0];
        enemy.root.position.set(spec.x, 0, spec.z);
        enemy.root.visible = true;
        enemy.facingYaw = Math.atan2(-spec.x, -spec.z);
        enemies.push(enemy);
      } else {
        enemy = createEnemy(spec);
      }
      resolveArenaBounds(enemy.root.position, enemy.radius, arena);
      avoidHazardSpawn(enemy.root.position, enemy.radius, arena);
    }

    // Dispose any unused staged extras if specs changed
    for (const leftover of stagedList) {
      disposeEnemyResources(leftover);
    }

    arena.arenaRadius = prevRadius;
  }

  function applyDamage(enemy, amount, knockDir, staggerTime = 0.25, stunAmount = 0) {
    if (enemy.state === 'dead') return 0;
    waveHasProgress = true;
    const dmg = amount <= 0 ? 0 : Math.max(1, Math.round(amount));
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = 0.16;
    if (enemy.isPracticeDummy) {
      enemy.practiceAutoHealTimer = 3.2;
    }

    if (knockDir) {
      const knockScale = enemy.isBoss ? 3.2 : 5.6;
      enemy.knockVel.copy(knockDir).multiplyScalar(knockScale);
    }

    if (enemy.hp <= 0) {
      if (enemy.isPracticeDummy) {
        enemy.hp = enemy.maxHp;
        enemy.justPracticeBroken = true;
        enemy.hitFlashTimer = 0.28;
        enemy.riposteVulnerable = false;
        enemy.riposteTimer = 0;
        enemy.stun = 0;
        enemy.telegraphMat.opacity = 0;
        enemy.enemySlashMat.opacity = 0;
        enemy.staggerRingMat.opacity = 0;
        return dmg;
      }
      enemy.state = 'dead';
      enemy.deathTimer = 0.75;
      enemy.riposteVulnerable = false;
      enemy.riposteTimer = 0;
      enemy.stun = 0;
      enemy.telegraphMat.opacity = 0;
      enemy.enemySlashMat.opacity = 0;
      enemy.staggerRingMat.opacity = 0;
      if (enemy.bossAuraRingMat) enemy.bossAuraRingMat.opacity = 0;
      if (enemy.bossAuraShroudMat) enemy.bossAuraShroudMat.opacity = 0;
      if (enemy.hpGroup) enemy.hpGroup.visible = false;
      return dmg;
    }

    // Boss Phase 2 transition at <= 50% HP: dark aura + faster & more aggressive attacks
    if (enemy.isBoss && !enemy.phase2 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.phase2 = true;
      enemy.justEnteredPhase2 = true;
      enemy.moveSpeed *= 1.28;
      enemy.windupDuration *= 0.72;
      enemy.strikeDuration *= 0.86;
      enemy.recoverDuration *= 0.65;
      enemy.attackDamage = Math.round(enemy.attackDamage * 1.22);
      enemy.enemySlashMat.color.setHex(0xd9145a);
      enemy.enemySlashMesh.scale.setScalar(enemy.scale * 1.18);
    }

    // Boss Stun Gauge buildup from heavy attacks (staggerTime >= 0.45)
    if (enemy.isBoss && !enemy.riposteVulnerable) {
      const stunGain =
        stunAmount > 0
          ? stunAmount
          : staggerTime >= 0.45
            ? Math.round(18 + staggerTime * 26)
            : 0;
      if (stunGain > 0) {
        enemy.stun = Math.min(enemy.maxStun, enemy.stun + stunGain);
        enemy.stunDecayDelay = 4.5;
        if (enemy.stun >= enemy.maxStun) {
          enemy.riposteVulnerable = true;
          enemy.riposteDuration = 3.2;
          enemy.riposteTimer = 3.2;
          enemy.justBecameRiposteVulnerable = true;
          enemy.state = 'staggered';
          enemy.stateTimer = enemy.riposteDuration;
          enemy.staggerDuration = enemy.riposteDuration;
          enemy.justStaggered = true;
          enemy.didStrikeDamage = true;
          enemy.telegraphMat.opacity = 0;
          enemy.enemySlashMat.opacity = 0;
          return dmg;
        }
      }
    }

    // Heavy attacks (staggerTime >= 0.45) briefly interrupt enemies into the 'staggered' animation state
    if (staggerTime >= 0.45 && !enemy.riposteVulnerable) {
      const dur = enemy.isBoss ? Math.max(0.55, staggerTime * 0.72) : Math.max(0.75, staggerTime * 1.15);
      if (enemy.state !== 'staggered' || dur > enemy.stateTimer) {
        enemy.state = 'staggered';
        enemy.stateTimer = dur;
        enemy.staggerDuration = dur;
        enemy.justStaggered = true;
        enemy.didStrikeDamage = true; // Cancel any active windup/strike
        enemy.telegraphMat.opacity = 0;
        enemy.enemySlashMat.opacity = 0;
      }
    }

    return dmg;
  }

  function consumeRiposte(enemy) {
    if (!enemy || !enemy.riposteVulnerable) return;
    enemy.riposteVulnerable = false;
    enemy.riposteTimer = 0;
    enemy.stun = 0;
    enemy.stunDecayDelay = 0;
    if (enemy.state !== 'dead') {
      enemy.state = 'staggered';
      enemy.stateTimer = 0.55;
      enemy.staggerDuration = 0.55;
    }
  }

  const tmpToCam = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpToPlayer = new THREE.Vector3();

  function resolveSafeAreaExclusion(pos, enemyRadius) {
    if (!arena.safeAreaPos || !arena.safeAreaRadius) return;
    const dx = pos.x - arena.safeAreaPos.x;
    const dz = pos.z - arena.safeAreaPos.z;
    const minDist = arena.safeAreaRadius + enemyRadius + 0.18;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      if (distSq > 0.0001) {
        const d = Math.sqrt(distSq);
        pos.x = arena.safeAreaPos.x + (dx / d) * minDist;
        pos.z = arena.safeAreaPos.z + (dz / d) * minDist;
      } else {
        pos.z = arena.safeAreaPos.z + minDist;
      }
    }
  }

  function update(dt, elapsed, playerPos, cameraPos, onEnemyStrikePlayer, playerInSafeArea = false) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];

      // Handle Death Dissolve
      if (e.state === 'dead') {
        e.deathTimer -= dt;
        const p = Math.max(0, e.deathTimer / 0.75);
        e.billboardMat.opacity = p;
        e.billboardMesh.position.y = -(1 - p) * 0.45;
        e.root.position.addScaledVector(e.knockVel, dt);
        e.knockVel.multiplyScalar(Math.pow(0.05, dt));
        if (e.deathTimer <= 0) {
          disposeEnemyResources(e);
          enemies.splice(i, 1);
        }
        continue;
      }

      // Boss Stun Gauge decay / Riposte Vulnerable timer
      if (e.isBoss) {
        if (e.riposteVulnerable) {
          e.riposteTimer -= dt;
          if (e.riposteTimer <= 0) {
            e.riposteVulnerable = false;
            e.riposteTimer = 0;
            e.stun = 0;
          }
        } else if (e.stun > 0) {
          if (e.stunDecayDelay > 0) {
            e.stunDecayDelay -= dt;
          } else {
            e.stun = Math.max(0, e.stun - 11 * dt);
          }
        }
      }

      if (e.hazardCooldown > 0) {
        e.hazardCooldown = Math.max(0, e.hazardCooldown - dt);
      }

      if (e.isPracticeDummy && e.hp < e.maxHp) {
        if (e.practiceAutoHealTimer > 0) {
          e.practiceAutoHealTimer -= dt;
        } else {
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.65 * dt);
          if (e.hp >= e.maxHp) {
            e.hp = e.maxHp;
          }
        }
      }

      // Hit Flash / Golden Riposte Vulnerable / Staggered / Boss Phase 2 Emissive Visual Feedback
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        e.billboardMat.emissive.setHex(0xff5a36);
        e.billboardMat.emissiveIntensity = 1.6;
      } else if (e.riposteVulnerable) {
        e.billboardMat.emissive.setHex(0xd4961a);
        e.billboardMat.emissiveIntensity = 1.05 + 0.45 * Math.sin(elapsed * 16);
      } else if (e.state === 'staggered') {
        e.billboardMat.emissive.setHex(0x885214);
        e.billboardMat.emissiveIntensity = 0.65 + 0.3 * Math.sin(elapsed * 18);
      } else if (e.phase2) {
        e.billboardMat.emissive.setHex(0x4b082c);
        e.billboardMat.emissiveIntensity = 0.85 + 0.35 * Math.sin(elapsed * 8.5);
      } else {
        e.billboardMat.emissive.setHex(e.isBoss ? 0x240609 : 0x050304);
        e.billboardMat.emissiveIntensity = e.state === 'windup' ? 0.9 : 0.3;
      }

      // Boss Phase 2 Dark Aura Animation
      if (e.isBoss && e.phase2 && e.bossAuraRingMat && e.bossAuraShroudMat) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7.5);
        e.bossAuraRingMat.opacity = 0.58 + pulse * 0.25;
        e.bossAuraRingMesh.scale.setScalar(1.0 + pulse * 0.14);
        e.bossAuraRingMesh.rotation.z -= dt * 2.2;

        e.bossAuraShroudMat.opacity = 0.34 + pulse * 0.18;
        e.bossAuraShroudMesh.rotation.y += dt * 3.1;
        e.bossAuraShroudMesh.scale.set(
          1.0 + pulse * 0.08,
          1.0 + Math.sin(elapsed * 5.0) * 0.06,
          1.0 + pulse * 0.08
        );
      }

      // Apply Knockback Decay
      if (e.knockVel.lengthSq() > 0.001) {
        e.root.position.addScaledVector(e.knockVel, dt);
        e.knockVel.multiplyScalar(Math.pow(0.015, dt));
      }

      // Vector toward player
      tmpToPlayer.set(
        playerPos.x - e.root.position.x,
        0,
        playerPos.z - e.root.position.z
      );
      const dist = tmpToPlayer.length();
      if (dist > 0.001) tmpToPlayer.divideScalar(dist);

      // AI State Machine
      e.enemySlashMat.opacity = 0;
      e.staggerRingMat.opacity = 0;
      e.billboardMesh.rotation.x = 0;

      if (e.state === 'staggered') {
        e.stateTimer -= dt;
        const p = 1 - Math.max(0, e.stateTimer / Math.max(0.01, e.staggerDuration));
        const stunDecay = 1 - p * 0.45;
        e.telegraphMat.opacity = 0;
        // 'staggered' animation state: hunched crouch, wobble, and stunned halo ring
        e.billboardMesh.rotation.z = Math.sin(elapsed * 24 + e.id) * 0.16 * stunDecay;
        e.billboardMesh.rotation.x = -0.18 * Math.sin(Math.min(1, p * 2.2) * Math.PI);
        e.billboardMesh.position.y = -0.12 * Math.sin(Math.min(1, p * 1.4) * Math.PI);
        e.staggerRingMat.color.setHex(e.riposteVulnerable ? 0xffe45e : 0xffcc4d);
        e.staggerRingMat.opacity = e.riposteVulnerable ? 0.96 : 0.85 * (1 - p * 0.5);
        e.staggerRingMesh.rotation.z += dt * (e.riposteVulnerable ? 7.2 : 4.5);
        e.staggerRingMesh.scale.setScalar(
          ((e.riposteVulnerable ? 1.24 : 1.0) + 0.14 * Math.sin(elapsed * 14)) * e.scale
        );
        if (e.stateTimer <= 0) {
          e.billboardMesh.rotation.z = 0;
          e.billboardMesh.rotation.x = 0;
          e.billboardMesh.position.y = 0;
          e.staggerRingMat.opacity = 0;
          e.state = 'chase';
        }
      } else if (playerInSafeArea) {
        // Player is inside the Bonfire Safe Area: disengage active swings and wait outside ward ring
        if (e.state === 'windup' || e.state === 'strike') {
          e.state = 'chase';
          e.didStrikeDamage = true;
        }
        e.telegraphMat.opacity = 0;
        e.billboardMesh.rotation.z = 0;
        const targetYaw = Math.atan2(tmpToPlayer.x, tmpToPlayer.z);
        e.facingYaw = lerpAngle(e.facingYaw, targetYaw, dt * 4.0);
        const safeCenter = arena.safeAreaPos || { x: 0, z: 0 };
        const centerDx = e.root.position.x - safeCenter.x;
        const centerDz = e.root.position.z - safeCenter.z;
        const centerDist = Math.hypot(centerDx, centerDz);
        const holdDist = (arena.safeAreaRadius || 9.0) + e.radius + 1.1;
        if (centerDist > holdDist + 0.8) {
          e.root.position.x += tmpToPlayer.x * e.moveSpeed * 0.7 * dt;
          e.root.position.z += tmpToPlayer.z * e.moveSpeed * 0.7 * dt;
          e.billboardMesh.position.y = Math.abs(Math.sin(elapsed * 5.2 + e.id)) * 0.04;
        } else {
          // Strafe cautiously outside the Safe Area ward perimeter
          const orbitX = -tmpToPlayer.z * e.strafeSign;
          const orbitZ = tmpToPlayer.x * e.strafeSign;
          e.root.position.x += orbitX * e.moveSpeed * 0.42 * dt;
          e.root.position.z += orbitZ * e.moveSpeed * 0.42 * dt;
          e.billboardMesh.position.y = Math.sin(elapsed * 2.5 + e.id) * 0.02;
        }
      } else if (e.isPracticeDummy && e.practicePassive) {
        // Passive Training Dummy: stays anchored & faces player without attacking
        if (e.state === 'windup' || e.state === 'strike' || e.state === 'recover') {
          e.state = 'chase';
          e.didStrikeDamage = true;
        }
        e.telegraphMat.opacity = 0;
        e.billboardMesh.rotation.z = 0;
        const targetYaw = Math.atan2(tmpToPlayer.x, tmpToPlayer.z);
        e.facingYaw = lerpAngle(e.facingYaw, targetYaw, dt * 4.5);
        const homeDx = e.practiceHomeX - e.root.position.x;
        const homeDz = e.practiceHomeZ - e.root.position.z;
        const homeDist = Math.hypot(homeDx, homeDz);
        if (homeDist > 0.35) {
          e.root.position.x += (homeDx / homeDist) * Math.min(homeDist, 2.2 * dt);
          e.root.position.z += (homeDz / homeDist) * Math.min(homeDist, 2.2 * dt);
        }
        e.billboardMesh.position.y = Math.sin(elapsed * 2.2 + e.id) * 0.025;
      } else if (e.state === 'chase') {
        e.telegraphMat.opacity = 0;
        e.billboardMesh.rotation.z = 0;
        const targetYaw = Math.atan2(tmpToPlayer.x, tmpToPlayer.z);
        e.facingYaw = lerpAngle(e.facingYaw, targetYaw, dt * 6.5);

        if (dist > e.attackRange * 0.88) {
          // Approach player with slight eerie weave
          const strafeX = -tmpToPlayer.z * e.strafeSign * 0.28;
          const strafeZ = tmpToPlayer.x * e.strafeSign * 0.28;
          e.root.position.x += (tmpToPlayer.x + strafeX) * e.moveSpeed * dt;
          e.root.position.z += (tmpToPlayer.z + strafeZ) * e.moveSpeed * dt;
          // Eerie shamble bob
          e.billboardMesh.position.y = Math.abs(Math.sin(elapsed * 6.2 + e.id)) * 0.06;
        } else {
          // Begin telegraphed windup
          e.state = 'windup';
          e.stateTimer = e.windupDuration;
          e.didStrikeDamage = false;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        const targetYaw = Math.atan2(tmpToPlayer.x, tmpToPlayer.z);
        e.facingYaw = lerpAngle(e.facingYaw, targetYaw, dt * 5.0);
        const p = 1 - Math.max(0, e.stateTimer / e.windupDuration);
        e.telegraphMat.opacity = 0.25 + p * 0.72;
        e.billboardMesh.position.y = p * 0.12;
        e.billboardMesh.rotation.z = -0.1 * p;

        if (e.stateTimer <= 0) {
          e.state = 'strike';
          e.stateTimer = e.strikeDuration;
          e.telegraphMat.opacity = 0;
          // Lunge slightly forward on strike
          e.knockVel.copy(tmpToPlayer).multiplyScalar(e.isBoss ? 5.2 : 3.8);
        }
      } else if (e.state === 'strike') {
        e.stateTimer -= dt;
        const p = 1 - Math.max(0, e.stateTimer / e.strikeDuration);
        e.billboardMesh.position.y = (1 - p) * 0.1;
        e.billboardMesh.rotation.z = 0.16 * Math.sin(p * Math.PI);

        e.enemySlashMesh.rotation.y = e.facingYaw + THREE.MathUtils.lerp(-0.9, 0.9, p);
        e.enemySlashMat.opacity = Math.sin(p * Math.PI) * 0.85;

        if (!e.didStrikeDamage && p >= 0.32) {
          e.didStrikeDamage = true;
          if (!playerInSafeArea && dist <= e.attackRange + 0.55) {
            onEnemyStrikePlayer(e);
          }
        }

        if (e.stateTimer <= 0) {
          e.billboardMesh.rotation.z = 0;
          e.state = 'recover';
          e.stateTimer = e.recoverDuration;
        }
      } else if (e.state === 'recover') {
        e.stateTimer -= dt;
        e.billboardMesh.position.y = 0;
        if (e.stateTimer <= 0) {
          e.state = 'chase';
        }
      }

      // Enemy-vs-Enemy soft separation
      for (let j = i - 1; j >= 0; j--) {
        const other = enemies[j];
        if (other.state === 'dead') continue;
        const dx = e.root.position.x - other.root.position.x;
        const dz = e.root.position.z - other.root.position.z;
        const minD = e.radius + other.radius + 0.15;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.5;
          e.root.position.x += (dx / d) * push;
          e.root.position.z += (dz / d) * push;
          other.root.position.x -= (dx / d) * push;
          other.root.position.z -= (dz / d) * push;
        }
      }

      // Arena, Pillar & Bonfire Safe Area Collisions
      resolveArenaBounds(e.root.position, e.radius, arena);
      resolveSafeAreaExclusion(e.root.position, e.radius);

      // Update Directional Sprite Billboard Orientation & Texture Selection (Front / Back / Left / Right)
      tmpToCam.set(
        cameraPos.x - e.root.position.x,
        0,
        cameraPos.z - e.root.position.z
      ).normalize();

      const billboardYaw = Math.atan2(tmpToCam.x, tmpToCam.z);

      if (e.customModelState) {
        e.customModelPivot.rotation.y = e.facingYaw;
        const hasMixer = Boolean(e.customModelState.mixer && e.customModelState.actions);
        if (hasMixer) {
          e.customModelPivot.position.y = 0;
          e.customModelPivot.rotation.x = 0;
          const { mixer, actions } = e.customModelState;
          let nextAction = actions.idle;
          if ((e.state === 'staggered' || e.riposteVulnerable) && actions.stagger) nextAction = actions.stagger;
          else if ((e.state === 'windup' || e.state === 'strike') && actions.attack) nextAction = actions.attack;
          else if (e.state === 'chase' && actions.run) nextAction = actions.run;

          if (nextAction && nextAction !== e.customModelState.activeAction) {
            if (e.customModelState.activeAction) e.customModelState.activeAction.fadeOut(0.14);
            nextAction.reset().fadeIn(0.14).play();
            e.customModelState.activeAction = nextAction;
          }
          mixer.update(dt);
        } else {
          e.customModelPivot.position.y = e.state === 'chase' ? Math.abs(Math.sin(elapsed * 7 + e.id)) * 0.04 : 0;
          e.customModelPivot.rotation.x =
            e.state === 'strike' ? 0.22 : e.state === 'windup' ? -0.14 : e.state === 'staggered' ? -0.22 : 0;
        }
      } else {
        e.billboardMesh.rotation.y = billboardYaw;
        const assetKey = e.isBoss ? 'boss' : 'cultist';
        const customSprites = customEnemyAssets[assetKey]?.customSprites || {};
        const frontTex = customSprites.front || customEnemyAssets[assetKey]?.textures?.color || textures.front;
        const backTex = customSprites.back || frontTex || textures.back;
        const sideTex = customSprites.side || frontTex || textures.side;

        if (texturesReady || frontTex) {
          tmpForward.set(Math.sin(e.facingYaw), 0, Math.cos(e.facingYaw));
          const forwardDot = tmpForward.dot(tmpToCam);
          const crossY = tmpForward.x * tmpToCam.z - tmpForward.z * tmpToCam.x;

          let nextTex = frontTex;
          let flipX = 1;
          if (forwardDot > 0.55) {
            nextTex = frontTex;
            flipX = 1;
          } else if (forwardDot < -0.55) {
            nextTex = backTex;
            flipX = 1;
          } else {
            nextTex = sideTex;
            flipX = crossY > 0 ? -1 : 1;
          }

          if (e.billboardMat.map !== nextTex && nextTex) {
            e.billboardMat.map = nextTex;
            e.billboardMat.needsUpdate = true;
          }
          e.billboardMesh.scale.set(flipX * e.scale, e.scale, e.scale);
        }
      }

      // Update floating HP bar
      if (e.hpGroup && e.hpFillMesh) {
        const showHp = e.hp < e.maxHp;
        e.hpGroup.visible = showHp;
        if (showHp) {
          e.hpGroup.rotation.y = billboardYaw;
          const ratio = Math.max(0.001, e.hp / e.maxHp);
          e.hpFillMesh.scale.x = ratio;
          e.hpFillMesh.position.x = -(1 - ratio) * 0.44;
        }
      }
    }
  }

  function setCustomEnemyModel(target = 'cultist', { scene: modelScene, animations = [], textures: texMap = {} }) {
    const key = target === 'boss' ? 'boss' : 'cultist';
    let resolvedAnimations = animations || [];
    if (modelScene && !inspectModelSkeleton(modelScene).hasSkeleton) {
      const rigResult = ensureSkeletonForModel(modelScene, {
        target: key === 'boss' ? 'enemy:boss' : 'enemy:cultist',
        animations: resolvedAnimations,
      });
      resolvedAnimations = rigResult.animations || resolvedAnimations;
    }

    customEnemyAssets[key].modelTemplate = modelScene || null;
    customEnemyAssets[key].animations = resolvedAnimations;
    if (texMap && Object.keys(texMap).length > 0) {
      Object.assign(customEnemyAssets[key].textures, texMap);
    }

    clearPreloadedWaves();
    for (const enemy of enemies) {
      if ((key === 'boss' && enemy.isBoss) || (key === 'cultist' && !enemy.isBoss)) {
        attachCustomModelToEnemy(enemy, customEnemyAssets[key]);
      }
    }
  }

  function setCustomEnemyTextures(target = 'cultist', texMap = {}) {
    const key = target === 'boss' ? 'boss' : 'cultist';
    const asset = customEnemyAssets[key];
    for (const [slot, tex] of Object.entries(texMap || {})) {
      if (!tex) continue;
      if (slot === 'sprite:front') asset.customSprites.front = tex;
      else if (slot === 'sprite:back') asset.customSprites.back = tex;
      else if (slot === 'sprite:side') asset.customSprites.side = tex;
      else asset.textures[slot] = tex;
    }

    if (asset.modelTemplate) {
      applyTexturesToEnemyModel(asset.modelTemplate, asset.textures);
    }

    clearPreloadedWaves();
    for (const enemy of enemies) {
      if ((key === 'boss' && enemy.isBoss) || (key === 'cultist' && !enemy.isBoss)) {
        if (enemy.customModelState?.model) {
          applyTexturesToEnemyModel(enemy.customModelState.model, asset.textures);
        } else {
          const fallbackTex = asset.customSprites.front || asset.textures.color;
          if (fallbackTex) {
            enemy.billboardMat.map = fallbackTex;
            enemy.billboardMat.needsUpdate = true;
          }
        }
      }
    }
  }

  function clearCustomEnemyAsset(target = 'cultist') {
    const key = target === 'boss' ? 'boss' : 'cultist';
    customEnemyAssets[key] = { modelTemplate: null, animations: [], textures: {}, customSprites: {} };
    clearPreloadedWaves();
    for (const enemy of enemies) {
      if ((key === 'boss' && enemy.isBoss) || (key === 'cultist' && !enemy.isBoss)) {
        attachCustomModelToEnemy(enemy, null);
        if (defaultTextures.front) {
          enemy.billboardMat.map = defaultTextures.front;
          enemy.billboardMat.needsUpdate = true;
        }
      }
    }
  }

  function getAliveEnemies() {
    return enemies.filter((e) => e.state !== 'dead');
  }

  function getActiveBoss() {
    return enemies.find((e) => e.isBoss && e.state !== 'dead') || null;
  }

  function setWarmupProbeActive(active) {
    if (active) {
      if (warmupProbe) return;
      const probe = createEnemy({ x: 0, z: 8, isBoss: true, wave: 1 });
      probe.telegraphMat.opacity = 0.05;
      probe.enemySlashMat.opacity = 0.05;
      probe.staggerRingMat.opacity = 0.05;
      if (probe.bossAuraRingMat) probe.bossAuraRingMat.opacity = 0.05;
      if (probe.bossAuraShroudMat) probe.bossAuraShroudMat.opacity = 0.05;
      const idx = enemies.indexOf(probe);
      if (idx !== -1) enemies.splice(idx, 1);
      warmupProbe = probe;
    } else if (warmupProbe) {
      disposeEnemyResources(warmupProbe);
      warmupProbe = null;
    }
  }

  function warmupVfx(renderer, camera) {
    if (!renderer || !camera) return;
    setWarmupProbeActive(true);
    renderer.compile(scene, camera);
    setWarmupProbeActive(false);
  }

  function spawnPracticeTargets({ preset = 'dummy', aiActive = false } = {}) {
    clearPreloadedWaves();
    clearAllEnemies();
    waveHasProgress = false;
    const isBossPreset = preset === 'boss';
    const isCultistPreset = preset === 'cultist';
    const passive = preset === 'dummy' ? !aiActive : !aiActive;

    if (isBossPreset) {
      const boss = createEnemy({
        x: 0,
        z: 15.6,
        isBoss: true,
        wave: 2,
        isPracticeDummy: true,
        practicePassive: passive,
        customName: 'Practice Prelate',
        maxHpOverride: 320,
      });
      resolveArenaBounds(boss.root.position, boss.radius, arena);
    } else if (isCultistPreset) {
      const cultist = createEnemy({
        x: 0,
        z: 15.0,
        isBoss: false,
        wave: 1,
        isPracticeDummy: true,
        practicePassive: passive,
        customName: 'Sparring Cultist',
        maxHpOverride: 135,
      });
      resolveArenaBounds(cultist.root.position, cultist.radius, arena);
    } else {
      // Target Dummy preset: primary front dummy + flanking dummy to test Soul Cleave AoE & Backstabs
      const mainDummy = createEnemy({
        x: 0,
        z: 14.6,
        isBoss: false,
        wave: 1,
        isPracticeDummy: true,
        practicePassive: passive,
        customName: 'Training Dummy',
        maxHpOverride: 180,
      });
      const sideDummy = createEnemy({
        x: 2.8,
        z: 16.0,
        isBoss: false,
        wave: 1,
        isPracticeDummy: true,
        practicePassive: passive,
        customName: 'Training Dummy II',
        maxHpOverride: 180,
      });
      resolveArenaBounds(mainDummy.root.position, mainDummy.radius, arena);
      resolveArenaBounds(sideDummy.root.position, sideDummy.radius, arena);
    }
  }

  function setPracticeAiActive(aiActive) {
    for (const enemy of enemies) {
      if (!enemy.isPracticeDummy) continue;
      enemy.practicePassive = !aiActive;
      if (!aiActive && (enemy.state === 'windup' || enemy.state === 'strike' || enemy.state === 'recover')) {
        enemy.state = 'chase';
        enemy.didStrikeDamage = true;
        enemy.telegraphMat.opacity = 0;
        enemy.enemySlashMat.opacity = 0;
      }
    }
  }

  function refillPracticeTargets() {
    for (const enemy of enemies) {
      if (!enemy.isPracticeDummy) continue;
      enemy.hp = enemy.maxHp;
      enemy.stun = 0;
      enemy.riposteVulnerable = false;
      enemy.riposteTimer = 0;
      enemy.state = 'chase';
      enemy.telegraphMat.opacity = 0;
      enemy.enemySlashMat.opacity = 0;
      enemy.staggerRingMat.opacity = 0;
    }
  }

  return {
    enemies,
    texturesPromise,
    spawnWave,
    preloadWave,
    clearPreloadedWaves,
    spawnPracticeTargets,
    setPracticeAiActive,
    refillPracticeTargets,
    hasWaveProgressed: () => waveHasProgress,
    setWarmupProbeActive,
    warmupVfx,
    applyDamage,
    consumeRiposte,
    update,
    getAliveEnemies,
    getActiveBoss,
    setCustomEnemyModel,
    getCustomEnemyModel: (target = 'cultist') => {
      const key = target === 'boss' ? 'boss' : 'cultist';
      const asset = customEnemyAssets[key];
      return asset?.modelTemplate
        ? { scene: asset.modelTemplate, animations: asset.animations || [] }
        : null;
    },
    setCustomEnemyTextures,
    clearCustomEnemyAsset,
  };
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}

export function resolveArenaBounds(pos, radius, arena) {
  const maxR = arena.arenaRadius - radius;
  const distSq = pos.x * pos.x + pos.z * pos.z;
  if (distSq > maxR * maxR) {
    const d = Math.sqrt(distSq);
    pos.x = (pos.x / d) * maxR;
    pos.z = (pos.z / d) * maxR;
  }

  for (const obs of arena.obstacles) {
    const dx = pos.x - obs.x;
    const dz = pos.z - obs.z;
    const minD = obs.radius + radius;
    const oSq = dx * dx + dz * dz;
    if (oSq < minD * minD && oSq > 0.00001) {
      const d = Math.sqrt(oSq);
      pos.x = obs.x + (dx / d) * minD;
      pos.z = obs.z + (dz / d) * minD;
    }
  }
}

function avoidHazardSpawn(pos, radius, arena) {
  if (!arena.hazards) return;
  for (const h of arena.hazards) {
    const dx = pos.x - h.x;
    const dz = pos.z - h.z;
    const minD = h.radius + radius + 0.6;
    const dSq = dx * dx + dz * dz;
    if (dSq < minD * minD) {
      const d = Math.sqrt(dSq);
      const nx = d > 0.001 ? dx / d : 1;
      const nz = d > 0.001 ? dz / d : 0;
      pos.x = h.x + nx * minD;
      pos.z = h.z + nz * minD;
    }
  }
}
