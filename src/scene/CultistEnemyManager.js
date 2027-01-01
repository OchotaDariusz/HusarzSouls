import { bosses, bossKeyForWave } from './BossProfiles.js';
import * as THREE from '../engine/index.js';
import { ensureSkeletonForModel, inspectModelSkeleton } from '../assets/AutoRigBuilder.js';
import { syncVertexBlendShadersOnHierarchy } from '../assets/VertexPainterEngine.js';
import { constrainChamber } from '../systems/TowerGate.js';
import { TOWER_Z } from './TowerRoad.js';
import { createEnemyAnimation, AWAKEN_DURATION, RISE_DURATION, DEATH_DURATION, HIT_DURATION, STRIKE_CONTACT } from './EnemyAnimation.js';
import { VFX_LIMITS } from '../systems/VfxBudget.js';

const ASSET_BASE = import.meta.env?.BASE_URL || './';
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

export function createCultistEnemyManager(scene, arena, onWindup = null, onBossStrike = null, onBossPhase2 = null, onBossRise = null) {
  const enemies = [];
  const preloadedWaves = new Map();
  let preloadGeneration = 0;
  let warmupProbe = null;
  let nextEnemyId = 1;
  const defaultTextures = { front: null, back: null, side: null };
  let texturesReady = false;

  const customEnemyAssets = {
    cultist: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
    elder: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
    boss: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
    regent: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
    colossus: { modelTemplate: null, animations: [], textures: {}, customSprites: {} },
  };

  function resolveAssetKey(target) {
    return Object.hasOwn(customEnemyAssets, target) ? target : 'cultist';
  }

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
    texturesReady = true;
    for (const enemy of enemies) {
      if (!enemy.customModelState) {
        enemy.billboardMat.map = defaultTextures.front;
        enemy.billboardMat.needsUpdate = true;
      }
    }
    for (const entry of preloadedWaves.values()) {
      for (const enemy of entry.enemies) {
        if (!enemy.customModelState) {
          enemy.billboardMat.map = defaultTextures.front;
          enemy.billboardMat.needsUpdate = true;
        }
      }
    }
  })();

  // Shared geometries for world-space floating HP bars, telegraph rings & boss auras
  const shadowGeo = new THREE.CircleGeometry(0.56, 18);
  const billboardGeo = new THREE.PlaneGeometry(1.55, 2.08);
  billboardGeo.translate(0, 1.04, 0);

  const slashArcGeo = new THREE.RingGeometry(1.34, 1.75, 22, 1, -Math.PI * 0.8, Math.PI * 0.6);
  slashArcGeo.rotateX(-Math.PI / 2);

  const elderArcGeo = new THREE.RingGeometry(1.19, 1.28, 22, 1, -Math.PI * 0.64, Math.PI * 0.28);
  elderArcGeo.rotateX(-Math.PI / 2);

  const telegraphGeo = new THREE.RingGeometry(0.68, 0.85, 24);
  const staggerRingGeo = new THREE.RingGeometry(0.32, 0.46, 20);
  const bossAuraRingGeo = new THREE.RingGeometry(0.75, 1.55, 32);
  const bossAuraShroudGeo = new THREE.CylinderGeometry(0.55, 1.05, 2.25, 18, 1, true);
  const eliteAuraRingGeo = new THREE.RingGeometry(0.72, 1.18, 28);
  const eliteCrownGeo = new THREE.RingGeometry(0.24, 0.37, 6);
  const hpBgGeo = new THREE.PlaneGeometry(0.92, 0.09);
  const hpFillGeo = new THREE.PlaneGeometry(0.88, 0.06);

  const ELITE_AFFIX_LIST = [
    {
      id: 'crimson',
      prefix: 'Bloodbound',
      colorHex: 0xe63946,
      emissiveHex: 0x5c0c18,
      hpMult: 1.75,
      dmgMult: 1.24,
      spdMult: 1.06,
    },
    {
      id: 'astral',
      prefix: 'Astral',
      colorHex: 0x38d9ff,
      emissiveHex: 0x0e4466,
      hpMult: 1.65,
      dmgMult: 1.15,
      spdMult: 1.18,
    },
    {
      id: 'gilded',
      prefix: 'Gilded',
      colorHex: 0xffc845,
      emissiveHex: 0x614408,
      hpMult: 1.95,
      dmgMult: 1.2,
      spdMult: 0.98,
    },
  ];
  const sharedShadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const sharedHpBgMat = new THREE.MeshBasicMaterial({
    color: 0x100c12,
    transparent: true,
    opacity: 0.82,
  });
  let waveHasProgress = false;
  let lastActiveVfxRingCount = 0;
  const vfxRingCandidates = [];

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

  function detachModel(enemy) {
    const state = enemy.customModelState;
    if (!state) return;
    state.animation?.mixer.stopAllAction();
    enemy.customModelPivot.remove(state.model);
    state.model.traverse(child => {
      if (child.isSkinnedMesh) child.geometry.dispose();
    });
    for (const { material } of state.materials) material.dispose();
    enemy.customModelState = null;
  }

  function attachCustomModelToEnemy(enemy, asset) {
    detachModel(enemy);
    enemy.customModelPivot.rotation.set(0, enemy.facingYaw, 0);
    enemy.customModelPivot.position.y = 0;
    if (!asset?.modelTemplate) {
      enemy.customModelPivot.visible = false;
      enemy.billboardMesh.visible = true;
      return;
    }

    const cloned = THREE.SkeletonUtils.clone(asset.modelTemplate, { cloneMaterials: true });
    const materials = [];
    cloned.traverse((child) => {
      // The renderer writes CPU-skinned positions into the geometry's GPU buffer.
      if (child.isSkinnedMesh) child.geometry = child.geometry.clone();
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          for (const material of [child.material].flat()) {
            materials.push({ material, glow: material.emissive?.clone(), intensity: material.emissiveIntensity });
          }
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

    enemy.customModelState = {
      model: cloned,
      animation: asset.animations?.length ? createEnemyAnimation(cloned, asset.animations) : null,
      materials,
    };
  }

  function updateModel(e, dt, elapsed, speed) {
    const { animation, materials } = e.customModelState;
    const pivot = e.customModelPivot;
    pivot.rotation.y = e.facingYaw;
    if (animation) {
      animation.update(e, dt, speed);
    } else {
      pivot.position.y = speed > 0 ? Math.abs(Math.sin(elapsed * 7 + e.id)) * 0.04 : 0;
      pivot.rotation.x = e.state === 'dead' ? -(1 - e.deathTimer / DEATH_DURATION) * Math.PI / 2
        : e.state === 'strike' ? 0.22 : e.state === 'windup' ? -0.14 : e.state === 'staggered' ? -0.22 : 0;
    }
    const feedback = e.state !== 'dead' && (e.hitFlashTimer > 0 || e.riposteVulnerable || e.phase2 || e.isElite || e.state === 'staggered');
    if (!feedback && !e.customModelState.hasFeedback) return;
    e.customModelState.hasFeedback = feedback;
    for (const { material, glow, intensity } of materials) {
      if (!glow) continue;
      if (feedback) {
        material.emissive.copy(e.billboardMat.emissive);
        material.emissiveIntensity = e.billboardMat.emissiveIntensity * 0.45;
      } else {
        material.emissive.copy(glow);
        material.emissiveIntensity = intensity;
      }
      material.needsUpdate = true;
    }
  }

  function createEnemy({
    x,
    z,
    isBoss = false,
    isElite = false,
    eliteAffix = null,
    assetKey = isBoss ? 'boss' : 'cultist',
    level = 1,
    isPracticeDummy = false,
    practicePassive = false,
    customName = null,
    maxHpOverride = null,
    staged = false,
    zoneId = null,
    zoneMap = null,
  }) {
    const eliteSpec = isElite && !isBoss
      ? (typeof eliteAffix === 'string'
          ? ELITE_AFFIX_LIST.find((a) => a.id === eliteAffix)
          : eliteAffix) || ELITE_AFFIX_LIST[(Math.max(1, level) + nextEnemyId) % ELITE_AFFIX_LIST.length]
      : null;
    const boss = isBoss ? bosses[assetKey] : null;
    const scale = boss ? boss.height / 1.98 : eliteSpec ? 1.18 : 1.0 + Math.random() * 0.08;
    const baseMaxHp = isBoss
      ? Math.round(310 * Math.pow(1.25, Math.max(0, level - 2)))
      : Math.round(85 * Math.pow(1.22, Math.max(0, level - 1)) * (eliteSpec ? eliteSpec.hpMult : 1.0));
    const maxHp = maxHpOverride != null ? maxHpOverride : baseMaxHp;
    const attackDamage = Math.round(
      (isBoss
        ? 28 + Math.max(0, level - 2) * 5.5
        : 16 + Math.max(0, level - 1) * 4.2) * (eliteSpec ? eliteSpec.dmgMult : 1.0)
    );
    const isElder = assetKey === 'elder';
    const baseName = boss ? boss.name : isElder ? 'Hollow Elder' : 'Hollow Cultist';
    const name = customName || (eliteSpec ? `${eliteSpec.prefix} ${baseName}` : baseName);

    const root = new THREE.Group();
    root.position.set(x, 0, z);

    // Ground shadow
    const shadow = new THREE.Mesh(shadowGeo, sharedShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    shadow.scale.setScalar(scale);
    root.add(shadow);

    // Directional Chroma-Keyed Sprite Billboard (using the 3 user-attached orthographic sheets)
    const billboardMat = new THREE.MeshStandardMaterial({
      map: defaultTextures.front,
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
    telegraphRing.visible = false;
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
    const enemySlashMesh = new THREE.Mesh(isElder ? elderArcGeo : slashArcGeo, enemySlashMat);
    enemySlashMesh.position.y = 1.05 * scale;
    enemySlashMesh.scale.setScalar(scale);
    enemySlashMesh.visible = false;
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
    staggerRingMesh.visible = false;
    root.add(staggerRingMesh);

    // Boss Phase 2 Dark Aura (Ground Abyssal Ring + Rising Shadow Shroud)
    let bossAuraRingMesh = null;
    let bossAuraRingMat = null;
    let bossAuraShroudMesh = null;
    let bossAuraShroudMat = null;
    if (isBoss) {
      bossAuraRingMat = new THREE.MeshBasicMaterial({
        color: boss.aura,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bossAuraRingMesh = new THREE.Mesh(bossAuraRingGeo, bossAuraRingMat);
      bossAuraRingMesh.rotation.x = -Math.PI / 2;
      bossAuraRingMesh.position.y = 0.025;
      bossAuraRingMesh.scale.setScalar(scale);
      bossAuraRingMesh.visible = false;
      root.add(bossAuraRingMesh);

      bossAuraShroudMat = new THREE.MeshBasicMaterial({
        color: boss.shroud,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bossAuraShroudMesh = new THREE.Mesh(bossAuraShroudGeo, bossAuraShroudMat);
      bossAuraShroudMesh.position.y = 1.12 * scale;
      bossAuraShroudMesh.scale.setScalar(scale);
      bossAuraShroudMesh.visible = false;
      root.add(bossAuraShroudMesh);
    }

    // Mini-Boss Elite Unique Aura (Ground sigil ring + floating hexagonal crown)
    let eliteAuraRingMesh = null;
    let eliteAuraRingMat = null;
    let eliteCrownMesh = null;
    let eliteCrownMat = null;
    if (eliteSpec) {
      eliteAuraRingMat = new THREE.MeshBasicMaterial({
        color: eliteSpec.colorHex,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      eliteAuraRingMesh = new THREE.Mesh(eliteAuraRingGeo, eliteAuraRingMat);
      eliteAuraRingMesh.rotation.x = -Math.PI / 2;
      eliteAuraRingMesh.position.y = 0.028;
      eliteAuraRingMesh.scale.setScalar(scale);
      eliteAuraRingMesh.visible = true;
      root.add(eliteAuraRingMesh);

      eliteCrownMat = new THREE.MeshBasicMaterial({
        color: eliteSpec.colorHex,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      eliteCrownMesh = new THREE.Mesh(eliteCrownGeo, eliteCrownMat);
      eliteCrownMesh.rotation.x = -Math.PI / 2;
      eliteCrownMesh.position.y = 2.02 * scale;
      eliteCrownMesh.scale.setScalar(scale);
      eliteCrownMesh.visible = true;
      root.add(eliteCrownMesh);
    }

    // Floating 3D HP Bar above non-boss enemies
    let hpFillMesh = null;
    let hpGroup = null;
    if (!isBoss) {
      hpGroup = new THREE.Group();
      hpGroup.position.y = (eliteSpec ? 2.42 : 2.28) * scale;
      const bg = new THREE.Mesh(hpBgGeo, sharedHpBgMat);
      hpFillMesh = new THREE.Mesh(
        hpFillGeo,
        new THREE.MeshBasicMaterial({ color: eliteSpec ? eliteSpec.colorHex : 0xc92a35 })
      );
      hpFillMesh.position.z = 0.005;
      hpGroup.add(bg);
      hpGroup.add(hpFillMesh);
      hpGroup.visible = Boolean(eliteSpec);
      root.add(hpGroup);
    }

    scene.add(root);

    const enemy = {
      id: nextEnemyId++,
      zoneId,
      zoneMap,
      level,
      name,
      assetKey,
      isBoss,
      isElite: Boolean(eliteSpec),
      eliteAffix: eliteSpec ? eliteSpec.id : null,
      eliteColorHex: eliteSpec ? eliteSpec.colorHex : null,
      eliteEmissiveHex: eliteSpec ? eliteSpec.emissiveHex : null,
      scale,
      radius: 0.55 * scale,
      maxHp,
      hp: maxHp,
      attackDamage,
      attackRange: boss ? boss.range : isElder ? 2.35 : eliteSpec ? 2.25 : 2.1,
      moveSpeed: (boss ? boss.speed : isElder ? 2.4 : 2.55 + Math.random() * 0.45) * (eliteSpec ? eliteSpec.spdMult : 1.0),
      facingYaw: Math.atan2(-x, -z),
      state: 'chase', // 'chase' | 'windup' | 'strike' | 'recover' | 'staggered' | 'dead'
      stateTimer: 0,
      staggerDuration: 0.9,
      staggerTier: '',
      justStaggered: false,
      maxStun: isBoss ? 100 + Math.max(0, level - 2) * 15 : eliteSpec ? 115 : 100,
      stun: 0,
      stunDecayDelay: 0,
      riposteVulnerable: false,
      riposteDuration: 3.2,
      riposteTimer: 0,
      justBecameRiposteVulnerable: false,
      phase2: false,
      justEnteredPhase2: false,
      windupDuration: boss ? boss.windup : isElder ? 0.82 : eliteSpec ? 0.58 : 0.6,
      strikeDuration: boss ? boss.strike : isElder ? 0.32 : 0.24,
      recoverDuration: boss ? boss.recovery : isElder ? 1.2 : 1.05,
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
      telegraphRing,
      telegraphMat,
      enemySlashMesh,
      enemySlashMat,
      staggerRingMesh,
      staggerRingMat,
      bossAuraRingMesh,
      bossAuraRingMat,
      bossAuraShroudMesh,
      bossAuraShroudMat,
      eliteAuraRingMesh,
      eliteAuraRingMat,
      eliteCrownMesh,
      eliteCrownMat,
      hpGroup,
      hpFillMesh,
    };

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
    enemy.eliteAuraRingMat?.dispose?.();
    enemy.eliteCrownMat?.dispose?.();
    detachModel(enemy);
    if (enemy.hpGroup) {
      for (const child of enemy.hpGroup.children) {
        if (child.material && child.material !== sharedHpBgMat) {
          child.material.dispose?.();
        }
      }
    }
  }

  // The interior shares world coordinates with the exterior. Park the whole
  // roster so targeting, damage, AI and the HUD all see the same room.
  let outside = null;
  function enterTower(conquered) {
    outside = enemies.splice(0);
    for (const e of outside) e.root.visible = false;
    if (conquered) return null;
    const e = createEnemy({ x: 0, z: TOWER_Z + 3.8, level: 5, isBoss: true, assetKey: 'regent' });
    e.state = 'seated';
    e.root.position.y = 0.88;
    e.enemySlashMat.color.setHex(0xffcd6a);
    syncEnemyVfxVisibility(e, false);
    if (e.customModelState) updateModel(e, 0.1, 0, 0);
    return e;
  }

  function leaveTower() {
    if (!outside) return;
    for (const e of enemies.splice(0)) disposeEnemyResources(e);
    for (const e of outside) e.root.visible = true;
    enemies.push(...outside);
    outside = null;
  }

  function clearAllEnemies() {
    leaveTower();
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
      const isElite = i === count - 1 || (waveNum >= 4 && i === 2);
      const eliteAffix = isElite
        ? ELITE_AFFIX_LIST[(waveNum + i) % ELITE_AFFIX_LIST.length].id
        : null;
      specs.push({
        x: Math.cos(angle) * spawnRadius,
        z: Math.sin(angle) * spawnRadius,
        isBoss: false,
        isElite,
        eliteAffix,
        assetKey: i % 2 === 1 ? 'elder' : 'cultist',
        level: waveNum,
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
        assetKey: bossKeyForWave(waveNum),
        level: waveNum,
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
      const matchIdx = stagedList.findIndex(
        (e) => e.assetKey === spec.assetKey && Boolean(e.isElite) === Boolean(spec.isElite)
      );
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

  function applyDamage(enemy, amount, knockDir, staggerTime = 0.25, stunAmount = 0, staggerTier = '') {
    if (!targetable(enemy)) return 0;
    waveHasProgress = true;
    const dmg = amount <= 0 ? 0 : Math.max(1, Math.round(amount));
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = HIT_DURATION;
    if (enemy.isPracticeDummy) {
      enemy.practiceAutoHealTimer = 3.2;
    }

    const resolvedTier =
      staggerTier ||
      (staggerTime >= 0.95 ? 'sunder' : staggerTime >= 0.45 ? 'heavy' : 'light');

    if (knockDir) {
      const tierKnockMult = resolvedTier === 'sunder' ? 1.48 : resolvedTier === 'heavy' ? 1.18 : 1.0;
      const knockScale = (enemy.isBoss ? 3.2 : enemy.isElite ? 4.3 : 5.6) * tierKnockMult;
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
        enemy.staggerTier = '';
        enemy.telegraphMat.opacity = 0;
        enemy.enemySlashMat.opacity = 0;
        enemy.staggerRingMat.opacity = 0;
        enemy.telegraphRing.visible = false;
        enemy.telegraphRing.scale.setScalar(enemy.scale);
        enemy.telegraphMat.color.setHex(0xb83828);
        enemy.enemySlashMesh.visible = false;
        enemy.staggerRingMesh.visible = false;
        return dmg;
      }
      enemy.state = 'dead';
      enemy.deathTimer = DEATH_DURATION;
      enemy.riposteVulnerable = false;
      enemy.riposteTimer = 0;
      enemy.stun = 0;
      enemy.staggerTier = '';
      enemy.telegraphMat.opacity = 0;
      enemy.enemySlashMat.opacity = 0;
      enemy.staggerRingMat.opacity = 0;
      enemy.telegraphRing.visible = false;
      enemy.enemySlashMesh.visible = false;
      enemy.staggerRingMesh.visible = false;
      if (enemy.bossAuraRingMat) enemy.bossAuraRingMat.opacity = 0;
      if (enemy.bossAuraShroudMat) enemy.bossAuraShroudMat.opacity = 0;
      if (enemy.bossAuraRingMesh) enemy.bossAuraRingMesh.visible = false;
      if (enemy.bossAuraShroudMesh) enemy.bossAuraShroudMesh.visible = false;
      if (enemy.eliteAuraRingMat) enemy.eliteAuraRingMat.opacity = 0;
      if (enemy.eliteCrownMat) enemy.eliteCrownMat.opacity = 0;
      if (enemy.eliteAuraRingMesh) enemy.eliteAuraRingMesh.visible = false;
      if (enemy.eliteCrownMesh) enemy.eliteCrownMesh.visible = false;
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
      onBossPhase2?.(enemy);
      if (enemy.assetKey === 'regent') {
        enemy.state = 'awakening';
        enemy.stateTimer = AWAKEN_DURATION;
        enemy.riposteVulnerable = false;
        enemy.stun = 0;
        enemy.knockVel.set(0, 0, 0);
        enemy.attackRange = 2.75;
        enemy.telegraphMat.opacity = 0;
        enemy.enemySlashMat.color.setHex(0x50ffdf);
        return dmg;
      }
      enemy.enemySlashMat.color.setHex(enemy.assetKey === 'colossus' ? 0xff7624 : 0xd9145a);
      enemy.enemySlashMesh.scale.setScalar(enemy.scale * 1.18);
    }

    // Allow damage during the transformation without canceling its animation.
    if (enemy.state === 'awakening') {
      enemy.knockVel.set(0, 0, 0);
      return dmg;
    }

    // Boss & Elite Stun Gauge buildup from heavy/sunder attacks
    if ((enemy.isBoss || enemy.isElite) && !enemy.riposteVulnerable) {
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
          enemy.riposteDuration = enemy.isBoss ? 3.2 : 2.9;
          enemy.riposteTimer = enemy.riposteDuration;
          enemy.justBecameRiposteVulnerable = true;
          enemy.state = 'staggered';
          enemy.staggerTier = 'guard_break';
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

    // Heavy and Sunder attacks interrupt enemies into tiered 'staggered' animation states
    if (staggerTime >= 0.45 && !enemy.riposteVulnerable) {
      const isSunder = resolvedTier === 'sunder';
      const durMult = isSunder
        ? enemy.isBoss
          ? 0.9
          : enemy.isElite
            ? 1.12
            : 1.38
        : enemy.isBoss
          ? 0.72
          : enemy.isElite
            ? 0.94
            : 1.15;
      const minDur = isSunder ? (enemy.isBoss ? 0.85 : 1.35) : enemy.isBoss ? 0.55 : 0.75;
      const dur = Math.max(minDur, staggerTime * durMult);
      if (
        enemy.state !== 'staggered' ||
        dur > enemy.stateTimer ||
        (isSunder && enemy.staggerTier !== 'sunder')
      ) {
        enemy.state = 'staggered';
        enemy.staggerTier = isSunder ? 'sunder' : 'heavy';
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
      enemy.staggerTier = 'heavy';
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

  function syncEnemyVfxVisibility(e, allowVfx = true) {
    const showTelegraph = allowVfx && e.telegraphMat.opacity > 0.002;
    const showSlash = allowVfx && e.enemySlashMat.opacity > 0.002;
    const showStagger = allowVfx && e.staggerRingMat.opacity > 0.002;
    const showBossRing = allowVfx && Boolean(e.bossAuraRingMat && e.bossAuraRingMat.opacity > 0.002);
    const showBossShroud = allowVfx && Boolean(e.bossAuraShroudMat && e.bossAuraShroudMat.opacity > 0.002);
    const showEliteRing = allowVfx && Boolean(e.eliteAuraRingMat && e.eliteAuraRingMat.opacity > 0.002);
    const showEliteCrown = allowVfx && Boolean(e.eliteCrownMat && e.eliteCrownMat.opacity > 0.002);

    e.telegraphRing.visible = showTelegraph;
    e.enemySlashMesh.visible = showSlash;
    e.staggerRingMesh.visible = showStagger;
    if (e.bossAuraRingMesh) e.bossAuraRingMesh.visible = showBossRing;
    if (e.bossAuraShroudMesh) e.bossAuraShroudMesh.visible = showBossShroud;
    if (e.eliteAuraRingMesh) e.eliteAuraRingMesh.visible = showEliteRing;
    if (e.eliteCrownMesh) e.eliteCrownMesh.visible = showEliteCrown;

    return (
      (showTelegraph ? 1 : 0) +
      (showSlash ? 1 : 0) +
      (showStagger ? 1 : 0) +
      (showBossRing ? 1 : 0) +
      (showBossShroud ? 1 : 0) +
      (showEliteRing ? 1 : 0) +
      (showEliteCrown ? 1 : 0)
    );
  }

  function update(dt, elapsed, playerPos, cameraPos, onEnemyStrikePlayer, playerInSafeArea = false) {
    vfxRingCandidates.length = 0;
    let activeRingCount = 0;
    const enforceCap = enemies.length > VFX_LIMITS.maxActiveEnemyVfxRings;

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];

      // Keep advancing the collapse after combat has stopped targeting this enemy.
      if (e.state === 'dead') {
        e.deathTimer -= dt;
        const p = Math.max(0, e.deathTimer / DEATH_DURATION);
        if (e.customModelState) updateModel(e, dt, elapsed, 0);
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

      if (e.state === 'seated' || e.state === 'rising') {
        if (e.state === 'seated' && Math.hypot(playerPos.x, playerPos.z - e.root.position.z) <= 4.9) {
          e.state = 'rising';
          e.stateTimer = RISE_DURATION;
          onBossRise?.(e);
        }
        if (e.state === 'rising') {
          e.stateTimer -= dt;
          // Shift weight over the feet before stepping off the footrest.
          const progress = 1 - e.stateTimer / RISE_DURATION;
          const stand = Math.min(1, Math.max(0, (progress - 0.13) / 0.32));
          const step = Math.min(1, Math.max(0, (progress - 0.5) * 2));
          const descent = step * step * (3 - 2 * step);
          e.root.position.set(0, 0.88 - 0.8 * descent, TOWER_Z + 3.8 - 0.93 * stand - 1.02 * descent);
          if (e.stateTimer <= 0) e.state = 'chase';
        }
        if (e.customModelState) updateModel(e, dt, elapsed, 0);
        continue;
      }

      // Boss & Elite Stun Gauge decay / Riposte Vulnerable timer
      if (e.isBoss || e.isElite) {
        if (e.riposteVulnerable) {
          e.riposteTimer -= dt;
          if (e.riposteTimer <= 0) {
            e.riposteVulnerable = false;
            e.riposteTimer = 0;
            e.stun = 0;
            e.staggerTier = '';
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
        e.billboardMat.emissive.setHex(e.assetKey === 'regent' ? 0x006759 : 0x4b082c);
        e.billboardMat.emissiveIntensity = 0.85 + 0.35 * Math.sin(elapsed * 8.5);
      } else if (e.isElite && e.eliteEmissiveHex) {
        e.billboardMat.emissive.setHex(e.eliteEmissiveHex);
        e.billboardMat.emissiveIntensity = (e.state === 'windup' ? 1.05 : 0.62) + 0.18 * Math.sin(elapsed * 5.2 + e.id);
      } else {
        e.billboardMat.emissive.setHex(e.isBoss ? 0x240609 : 0x050304);
        e.billboardMat.emissiveIntensity = e.state === 'windup' ? 0.9 : 0.3;
      }

      // Boss Phase 2 Dark Aura Animation
      if (e.isBoss && e.phase2 && e.bossAuraRingMat && e.bossAuraShroudMat) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7.5);
        e.bossAuraRingMat.opacity = e.assetKey === 'regent' ? 0.12 + pulse * 0.12 : 0.58 + pulse * 0.25;
        e.bossAuraRingMesh.scale.setScalar(e.scale * (1.0 + pulse * 0.14));
        e.bossAuraRingMesh.rotation.z -= dt * 2.2;

        e.bossAuraShroudMat.opacity = e.assetKey === 'regent' ? 0.035 + pulse * 0.045 : 0.34 + pulse * 0.18;
        e.bossAuraShroudMesh.rotation.y += dt * 3.1;
        e.bossAuraShroudMesh.scale.set(
          e.scale * (1.0 + pulse * 0.08),
          e.scale * (1.0 + Math.sin(elapsed * 5.0) * 0.06),
          e.scale * (1.0 + pulse * 0.08)
        );
      }

      // Mini-Boss Elite Unique Aura Animation
      if (e.isElite && e.eliteAuraRingMat && e.eliteCrownMat) {
        const ePulse = 0.5 + 0.5 * Math.sin(elapsed * 4.4 + e.id);
        e.eliteAuraRingMat.opacity = 0.34 + ePulse * 0.22;
        e.eliteAuraRingMesh.scale.setScalar(e.scale * (0.96 + ePulse * 0.12));
        e.eliteAuraRingMesh.rotation.z += dt * 1.45;
        e.eliteCrownMat.opacity = 0.52 + ePulse * 0.24;
        e.eliteCrownMesh.position.y = (2.02 + Math.sin(elapsed * 3.2 + e.id) * 0.05) * e.scale;
        e.eliteCrownMesh.rotation.z -= dt * 1.85;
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

      // Only deliberate AI movement should advance the gait, not knockback or collisions.
      const startX = e.root.position.x;
      const startZ = e.root.position.z;
      // AI State Machine
      e.enemySlashMat.opacity = 0;
      e.staggerRingMat.opacity = 0;
      e.billboardMesh.rotation.x = 0;

      const nova = e.assetKey === 'regent' && e.phase2;
      if (e.state === 'awakening') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) e.state = 'chase';
      } else if (e.state === 'staggered') {
        e.stateTimer -= dt;
        const p = 1 - Math.max(0, e.stateTimer / Math.max(0.01, e.staggerDuration));
        const stunDecay = 1 - p * 0.45;
        const isSunderStagger = e.staggerTier === 'sunder' && !e.riposteVulnerable;
        e.telegraphMat.opacity = 0;
        // 'staggered' animation state: deeper crouch & flare on Sunder Slam, golden pulse on guard break
        e.billboardMesh.rotation.z =
          Math.sin(elapsed * (isSunderStagger ? 28 : 24) + e.id) *
          (isSunderStagger ? 0.22 : 0.16) *
          stunDecay;
        e.billboardMesh.rotation.x =
          (isSunderStagger ? -0.26 : -0.18) * Math.sin(Math.min(1, p * 2.2) * Math.PI);
        e.billboardMesh.position.y =
          (isSunderStagger ? -0.18 : -0.12) * Math.sin(Math.min(1, p * 1.4) * Math.PI);
        e.staggerRingMat.color.setHex(
          e.riposteVulnerable ? 0xffe45e : isSunderStagger ? 0xff6a2a : 0xffcc4d
        );
        e.staggerRingMat.opacity = e.riposteVulnerable
          ? 0.96
          : (isSunderStagger ? 0.94 : 0.85) * (1 - p * 0.48);
        e.staggerRingMesh.rotation.z +=
          dt * (e.riposteVulnerable ? 7.2 : isSunderStagger ? 6.4 : 4.5);
        e.staggerRingMesh.scale.setScalar(
          ((e.riposteVulnerable ? 1.24 : isSunderStagger ? 1.18 : 1.0) +
            (isSunderStagger ? 0.18 : 0.14) * Math.sin(elapsed * (isSunderStagger ? 18 : 14))) *
            e.scale
        );
        if (e.stateTimer <= 0) {
          e.billboardMesh.rotation.z = 0;
          e.billboardMesh.rotation.x = 0;
          e.billboardMesh.position.y = 0;
          e.staggerRingMat.opacity = 0;
          e.staggerTier = '';
          e.state = 'chase';
        }
      } else if (e.guardPost && arena.getWorldMap() === 'tower' &&
          Math.hypot(playerPos.x - e.guardPost.x, playerPos.z - e.guardPost.z) > 18) {
        // Keep the gatekeeper in the courtyard when the player retreats.
        e.state = 'chase';
        e.telegraphMat.opacity = 0;
        const dx = e.guardPost.x - startX;
        const dz = e.guardPost.z - startZ;
        const step = Math.min(1, e.moveSpeed * dt / Math.max(0.01, Math.hypot(dx, dz)));
        e.root.position.x += dx * step;
        e.root.position.z += dz * step;
        e.facingYaw = lerpAngle(e.facingYaw, Math.atan2(tmpToPlayer.x, tmpToPlayer.z), dt * 4);
      } else if (playerInSafeArea) {
        // Player is inside the Bonfire Safe Area: disengage active swings and wait outside ward ring
        if (e.state === 'windup' || e.state === 'strike' || e.state === 'recover') {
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
          onWindup?.(e);
          e.didStrikeDamage = false;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        const targetYaw = Math.atan2(tmpToPlayer.x, tmpToPlayer.z);
        e.facingYaw = lerpAngle(e.facingYaw, targetYaw, dt * 5.0);
        const p = 1 - Math.max(0, e.stateTimer / e.windupDuration);
        // Subtle realism telegraph: dark ember ring contracts inward, shifting to a crisp amber glint in the final parry window
        const inParryGlint = p >= 0.66;
        const ringScale = nova ? (e.attackRange + 0.55) / 0.85 : e.scale * (1.28 - p * 0.42);
        e.telegraphRing.scale.setScalar(ringScale);
        if (inParryGlint) {
          e.telegraphMat.color.setHex(0xffd98a);
          e.telegraphMat.opacity = 0.58 + (p - 0.66) * 0.95;
        } else {
          e.telegraphMat.color.setHex(nova ? 0x50ffdf : 0xb83828);
          e.telegraphMat.opacity = 0.18 + p * 0.46;
        }
        e.billboardMesh.position.y = p * 0.12;
        e.billboardMesh.rotation.z = -0.1 * p;

        if (e.stateTimer <= 0) {
          e.state = 'strike';
          e.stateTimer = e.strikeDuration;
          e.telegraphMat.opacity = 0;
          e.telegraphRing.scale.setScalar(e.scale);
          e.telegraphMat.color.setHex(nova ? 0x50ffdf : 0xb83828);
          // Lunge slightly forward on strike
          e.knockVel.copy(tmpToPlayer).multiplyScalar(nova ? 0 : e.isBoss ? 5.2 : 3.8);
        }
      } else if (e.state === 'strike') {
        e.stateTimer -= dt;
        const p = 1 - Math.max(0, e.stateTimer / e.strikeDuration);
        e.billboardMesh.position.y = (1 - p) * 0.1;
        e.billboardMesh.rotation.z = 0.16 * Math.sin(p * Math.PI);

        if (nova) {
          e.enemySlashMesh.position.y = Math.max(0.12, 2.6 * (1 - p / STRIKE_CONTACT));
          e.telegraphRing.scale.setScalar(Math.min(1, p / STRIKE_CONTACT) * (e.attackRange + 0.55) / 0.85);
          e.telegraphMat.opacity = 1 - p;
        } else if (e.assetKey === 'colossus') {
          // Follow the fists down to the slam, then dissipate at ground level.
          e.enemySlashMesh.rotation.y = e.facingYaw;
          e.enemySlashMesh.position.y = Math.max(0.13, 2.8 - p * 6);
        } else if (e.assetKey === 'elder') {
          // Follow the downward sweep of the Elder's two-handed lunge.
          e.enemySlashMesh.rotation.y = e.facingYaw;
          e.enemySlashMesh.position.y = 1.85 - 1.4 * p;
          e.enemySlashMesh.scale.setScalar(1 - Math.abs(p - STRIKE_CONTACT) * 0.7);
        } else {
          e.enemySlashMesh.rotation.y = e.facingYaw + (p - STRIKE_CONTACT) * 1.8;
        }
        e.enemySlashMat.opacity = Math.sin(p * Math.PI) * 0.85;

        if (!e.didStrikeDamage && p >= STRIKE_CONTACT) {
          e.didStrikeDamage = true;
          if (e.isBoss) onBossStrike?.(e);
          const facing = tmpToPlayer.x * Math.sin(e.facingYaw) + tmpToPlayer.z * Math.cos(e.facingYaw);
          const inArc = e.assetKey !== 'regent' || nova || facing >= 0;
          if (!playerInSafeArea && inArc && dist <= e.attackRange + 0.55) {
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

      const speed = dt > 0 ? Math.hypot(e.root.position.x - startX, e.root.position.z - startZ) / dt : 0;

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
      if (e.assetKey === 'regent') constrainChamber(e.root.position);
      else {
        resolveArenaBounds(e.root.position, e.radius, arena);
        resolveSafeAreaExclusion(e.root.position, e.radius);
      }

      // Update Directional Sprite Billboard Orientation & Texture Selection (Front / Back / Left / Right)
      tmpToCam.set(
        cameraPos.x - e.root.position.x,
        0,
        cameraPos.z - e.root.position.z
      ).normalize();

      const billboardYaw = Math.atan2(tmpToCam.x, tmpToCam.z);

      if (e.customModelState) {
        updateModel(e, dt, elapsed, speed);
      } else {
        e.billboardMesh.rotation.y = billboardYaw;
        const { assetKey } = e;
        const customSprites = customEnemyAssets[assetKey]?.customSprites || {};
        const override = customSprites.front || customEnemyAssets[assetKey]?.textures?.color;
        const frontTex = override || defaultTextures.front;
        const backTex = customSprites.back || override || defaultTextures.back;
        const sideTex = customSprites.side || override || defaultTextures.side;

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

      // Update floating HP bar (always visible once damaged, or slightly visible for Elites)
      if (e.hpGroup && e.hpFillMesh) {
        const showHp = e.isElite || e.hp < e.maxHp;
        e.hpGroup.visible = showHp;
        if (showHp) {
          e.hpGroup.rotation.y = billboardYaw;
          const ratio = Math.max(0.001, e.hp / e.maxHp);
          e.hpFillMesh.scale.x = ratio;
          e.hpFillMesh.position.x = -(1 - ratio) * 0.44;
        }
      }

      e._lastDistToPlayer = dist;
      const wantsVfx =
        e.telegraphMat.opacity > 0.002 ||
        e.enemySlashMat.opacity > 0.002 ||
        e.staggerRingMat.opacity > 0.002 ||
        Boolean(e.bossAuraRingMat && e.bossAuraRingMat.opacity > 0.002) ||
        Boolean(e.bossAuraShroudMat && e.bossAuraShroudMat.opacity > 0.002) ||
        Boolean(e.eliteAuraRingMat && e.eliteAuraRingMat.opacity > 0.002) ||
        Boolean(e.eliteCrownMat && e.eliteCrownMat.opacity > 0.002);

      if (!enforceCap) {
        activeRingCount += syncEnemyVfxVisibility(e, true);
      } else {
        syncEnemyVfxVisibility(e, false);
        if (wantsVfx) {
          vfxRingCandidates.push(e);
        }
      }
    }

    if (enforceCap && vfxRingCandidates.length > 0) {
      if (vfxRingCandidates.length > 1) {
        vfxRingCandidates.sort(
          (a, b) => ((b.isBoss ? 2 : b.isElite ? 1 : 0) - (a.isBoss ? 2 : a.isElite ? 1 : 0)) || (a._lastDistToPlayer - b._lastDistToPlayer)
        );
      }
      for (let k = 0; k < vfxRingCandidates.length; k++) {
        const candidate = vfxRingCandidates[k];
        if (activeRingCount >= VFX_LIMITS.maxActiveEnemyVfxRings) break;
        const needed =
          (candidate.telegraphMat.opacity > 0.002 ? 1 : 0) +
          (candidate.enemySlashMat.opacity > 0.002 ? 1 : 0) +
          (candidate.staggerRingMat.opacity > 0.002 ? 1 : 0) +
          (candidate.bossAuraRingMat?.opacity > 0.002 ? 1 : 0) +
          (candidate.bossAuraShroudMat?.opacity > 0.002 ? 1 : 0) +
          (candidate.eliteAuraRingMat?.opacity > 0.002 ? 1 : 0) +
          (candidate.eliteCrownMat?.opacity > 0.002 ? 1 : 0);
        if (activeRingCount + needed <= VFX_LIMITS.maxActiveEnemyVfxRings || activeRingCount === 0) {
          activeRingCount += syncEnemyVfxVisibility(candidate, true);
        }
      }
    }
    lastActiveVfxRingCount = activeRingCount;
  }

  function setCustomEnemyModel(target = 'cultist', { scene: modelScene, animations = [], textures: texMap = {} }) {
    const key = resolveAssetKey(target);
    let resolvedAnimations = animations || [];
    if (modelScene && !inspectModelSkeleton(modelScene).hasSkeleton) {
      const rigResult = ensureSkeletonForModel(modelScene, {
        target: `enemy:${key}`,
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
      if (enemy.assetKey === key) {
        attachCustomModelToEnemy(enemy, customEnemyAssets[key]);
      }
    }
  }

  function setCustomEnemyTextures(target = 'cultist', texMap = {}) {
    const key = resolveAssetKey(target);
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
      if (enemy.assetKey === key) {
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
    const key = resolveAssetKey(target);
    customEnemyAssets[key] = { modelTemplate: null, animations: [], textures: {}, customSprites: {} };
    clearPreloadedWaves();
    for (const enemy of enemies) {
      if (enemy.assetKey === key) {
        attachCustomModelToEnemy(enemy, null);
        if (defaultTextures.front) {
          enemy.billboardMat.map = defaultTextures.front;
          enemy.billboardMat.needsUpdate = true;
        }
      }
    }
  }

  function targetable(e) {
    return e.state !== 'dead' && e.state !== 'seated' && e.state !== 'rising';
  }

  function getAliveEnemies() {
    return enemies.filter(targetable);
  }

  function getActiveBoss() {
    return enemies.find((e) => e.isBoss && targetable(e)) || null;
  }

  function setWarmupProbeActive(active) {
    if (active) {
      if (warmupProbe) return;
      const probe = createEnemy({ x: 0, z: 8, isBoss: true, level: 1 });
      probe.telegraphMat.opacity = 0.05;
      probe.enemySlashMat.opacity = 0.05;
      probe.staggerRingMat.opacity = 0.05;
      probe.telegraphRing.visible = true;
      probe.enemySlashMesh.visible = true;
      probe.staggerRingMesh.visible = true;
      if (probe.bossAuraRingMat) probe.bossAuraRingMat.opacity = 0.05;
      if (probe.bossAuraShroudMat) probe.bossAuraShroudMat.opacity = 0.05;
      if (probe.bossAuraRingMesh) probe.bossAuraRingMesh.visible = true;
      if (probe.bossAuraShroudMesh) probe.bossAuraShroudMesh.visible = true;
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
    const isBossPreset = Object.hasOwn(bosses, preset);
    const isCultistPreset = preset === 'cultist' || preset === 'elder';
    const passive = !aiActive;

    if (isBossPreset) {
      const boss = createEnemy({
        x: 0,
        z: 15.6,
        isBoss: true,
        level: 2,
        isPracticeDummy: true,
        practicePassive: passive,
        assetKey: preset,
        maxHpOverride: 320,
      });
      resolveArenaBounds(boss.root.position, boss.radius, arena);
    } else if (isCultistPreset) {
      const cultist = createEnemy({
        x: 0,
        z: 15.0,
        isBoss: false,
        level: 1,
        isPracticeDummy: true,
        practicePassive: passive,
        assetKey: preset,
        customName: preset === 'elder' ? 'Sparring Elder' : 'Sparring Cultist',
        maxHpOverride: 135,
      });
      resolveArenaBounds(cultist.root.position, cultist.radius, arena);
    } else {
      // Target Dummy preset: primary front dummy + flanking dummy to test Soul Cleave AoE & Backstabs
      const mainDummy = createEnemy({
        x: 0,
        z: 14.6,
        isBoss: false,
        level: 1,
        isPracticeDummy: true,
        practicePassive: passive,
        customName: 'Training Dummy',
        maxHpOverride: 180,
      });
      const sideDummy = createEnemy({
        x: 2.8,
        z: 16.0,
        assetKey: 'elder',
        isBoss: false,
        level: 1,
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
      enemy.hitFlashTimer = 0;
      enemy.stun = 0;
      enemy.riposteVulnerable = false;
      enemy.riposteTimer = 0;
      enemy.staggerTier = '';
      enemy.state = 'chase';
      enemy.telegraphMat.opacity = 0;
      enemy.enemySlashMat.opacity = 0;
      enemy.staggerRingMat.opacity = 0;
      enemy.telegraphRing.visible = false;
      enemy.enemySlashMesh.visible = false;
      enemy.staggerRingMesh.visible = false;
    }
  }

  return {
    enemies,
    texturesPromise,
    spawnWave,
    clearAllEnemies,
    enterTower,
    leaveTower,
    spawnRoamer: createEnemy,
    retireDistantRoamers(player, lockedEnemy) {
      // Keep slots available when a player outruns the pack on the larger maps.
      for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];
        if (enemy === lockedEnemy || enemy.state !== 'chase') continue;
        const { x, z } = enemy.root.position;
        if ((player.x - x) ** 2 + (player.z - z) ** 2 < 60 ** 2) continue;
        disposeEnemyResources(enemy);
        enemies.splice(i, 1);
      }
    },
    preloadWave,
    clearPreloadedWaves,
    spawnPracticeTargets,
    setPracticeAiActive,
    refillPracticeTargets,
    hasWaveProgressed: () => waveHasProgress,
    getActiveVfxRingCount: () => lastActiveVfxRingCount,
    setWarmupProbeActive,
    warmupVfx,
    applyDamage,
    consumeRiposte,
    update,
    getAliveEnemies,
    getActiveBoss,
    setCustomEnemyModel,
    getCustomEnemyModel: (target = 'cultist') => {
      const key = resolveAssetKey(target);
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
