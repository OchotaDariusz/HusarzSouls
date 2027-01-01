import { createSpawnStore } from './systems/SpawnZones.js';
import { strikePower, incomingFactor, CRITICAL_FACTOR, SHATTER_FACTOR } from './systems/CombatProfile.js';
import { bosses, bossKeyForWave } from './scene/BossProfiles.js';
import * as THREE from './engine/index.js';
import {
  EffectComposer,
  RenderPass,
  UnrealBloomPass,
  ShaderPass,
  OutputPass,
} from './engine/index.js';

import { buildCitadelArena } from './scene/CitadelArenaBuilder.js';
import { WORLD_MAPS, worldMapId } from './scene/WorldMaps.js';
import { buildHusarKnight, COMBO_STRIKES, SPECIAL_STRIKES } from './scene/HusarKnightBuilder.js';
import { createCultistEnemyManager, resolveArenaBounds } from './scene/CultistEnemyManager.js';
import { buildSoulEcho } from './scene/SoulEchoBuilder.js';
import { createSoulSiphonTether } from './scene/SoulSiphonTether.js';
import { attackSound } from './audio/CombatMix.js';
import { createCombatAudio } from './audio/CombatAudio.js';
import { createCombatHud } from './ui/CombatHud.js';
import { createModelAssetEditor } from './ui/ModelAssetEditor.js';
import { createLoadingScreen } from './ui/LoadingScreen.js';
import { createGameAssetManager } from './assets/GameAssetManager.js';
import { createVfxPreloader } from './assets/VfxPreloader.js';
import { createArmorySystem } from './systems/ArmorySystem.js';
import { createEncounters, gameMode, killReward } from './systems/Encounters.js';
import { createRunRecords, normalizeDeathHistory, normalizeSoulEcho } from './systems/RunRecords.js';
import { createGamepadInput } from './systems/GamepadInput.js';
import { VFX_LIMITS, createVfxEventBudget } from './systems/VfxBudget.js';
import {
  HEAVY_SUNDER_THRESHOLD,
  HEAVY_OVERCHARGE_LIMIT,
  getHeavyChargeDrainRate,
  computeHeavyReleaseStats,
  computeHeavyImpactShake,
} from './systems/HeavyCombatCurve.js';

const SOUL_SPECIAL_COST = 35;
const ACTIVE_SKILLS = {
  offensive: {
    id: 'offensive',
    name: 'SOUL CLEAVE',
    short: 'CLEAVE',
    cost: 35,
    duration: 0,
    colorHex: 0x62e8ff,
  },
  speedup: {
    id: 'speedup',
    name: 'QUICKSILVER RUSH',
    short: 'SPEEDUP',
    cost: 25,
    duration: 7.0,
    colorHex: 0x5ef7b8,
  },
  defense: {
    id: 'defense',
    name: 'AEGIS BASTION',
    short: 'DEFENSE',
    cost: 30,
    duration: 7.0,
    colorHex: 0xffd25a,
  },
  lance: {
    id: 'lance',
    name: 'SOUL LANCE',
    short: 'LANCE',
    cost: 30,
    duration: 0,
    colorHex: 0x38f2d8,
  },
};
const SKILL_ORDER = ['offensive', 'speedup', 'defense', 'lance'];
const ACTIVE_SKILL_COSTS = {
  offensive: ACTIVE_SKILLS.offensive.cost,
  speedup: ACTIVE_SKILLS.speedup.cost,
  defense: ACTIVE_SKILLS.defense.cost,
  lance: ACTIVE_SKILLS.lance.cost,
};
const DEFENSE_SKILL_BLOCK_STAMINA_COST = 6;

function getScaledSpeedStats(magicPowerMult = 1.0) {
  const magBonus = Math.max(0, magicPowerMult - 1.0);
  return {
    duration: Number((7.0 + Math.min(4.0, magBonus * 4.5)).toFixed(1)),
    moveMult: Math.min(1.5, 1.35 + magBonus * 0.16),
    atkMult: Math.min(1.36, 1.22 + magBonus * 0.14),
    rollMult: Math.min(1.25, 1.15 + magBonus * 0.1),
    staminaMult: Math.min(1.6, 1.35 + magBonus * 0.25),
  };
}

function getScaledDefenseStats(magicPowerMult = 1.0) {
  const magBonus = Math.max(0, magicPowerMult - 1.0);
  return {
    duration: Number((7.0 + Math.min(4.0, magBonus * 4.5)).toFixed(1)),
    mitigation: Math.min(0.56, 0.42 + magBonus * 0.16),
  };
}

function getScaledCleaveStats(derived = {}) {
  const magicMult = derived.magicPowerMult || 1.0;
  const damage = Math.round(
    (56 * magicMult + (derived.weaponDamageBonus || 0) * 0.55) * (derived.heavyDamageMult || 1.0)
  );
  const range = 4.4 + (derived.reachBonus || 0) * 0.6;
  return { damage, range };
}

function getScaledLanceStats(derived = {}) {
  const magicMult = derived.magicPowerMult || 1.0;
  const damage = Math.round(
    (50 * magicMult + (derived.weaponDamageBonus || 0) * 0.6) * (derived.heavyDamageMult || 1.0)
  );
  const range = 7.4 + (derived.reachBonus || 0) * 0.9;
  return { damage, range };
}

const ROLL_MIN_STAMINA = 14;
const ROLL_STAMINA_COST = 24;
const COMBO_WINDOW_SEC = 1.15;
const PARRY_WINDOW_SEC = 0.22;
const SOUL_SHATTER_DURATION = 10.0;

const SOUL_ABSORPTION_BASE_PCT = 0.04; // 4% of maxSoul on Light Strike 1
const SOUL_ABSORPTION_COMBO_PCT = 0.07; // 7% of maxSoul on Light Strike 2 combo chain
const SOUL_ABSORPTION_BOSS_BONUS_PCT = 0.02; // +2% vs Bosses for longer encounters
const SOUL_ECHO_INTERACT_RADIUS = 2.5;
const SOUL_ECHO_STORAGE_KEY = 'husar_souls_echo_v1';
const DEATHS_STORAGE_KEY = 'husar_souls_deaths_v1';
const DEATH_HISTORY_STORAGE_KEY = 'husar_souls_death_history_v1';
const SETTINGS_STORAGE_KEY = 'husar_souls_settings_v1';
const MAX_RECENT_DEATHS = 25;

function clampHudScale(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1.0;
  return Math.max(0.75, Math.min(1.25, Math.round(num * 20) / 20));
}

function clampHudOpacity(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1.0;
  return Math.max(0.35, Math.min(1.0, Math.round(num * 20) / 20));
}

function loadGameSettings() {
  const defaults = {
    worldMap: 'citadel',
    mode: 'waves',
    knightVariant: 'female',
    audioEnabled: true,
    bloomEnabled: true,
    shadowQuality: 'high',
    hudScale: 1.0,
    hudOpacity: 1.0,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      worldMap: parsed?.worldMap === 'tower' && parsed.mode !== 'open' ? 'citadel' : worldMapId(parsed?.worldMap),
      mode: gameMode(parsed?.mode),
      knightVariant: parsed?.knightVariant === 'male' ? 'male' : 'female',
      audioEnabled: parsed?.audioEnabled !== false,
      bloomEnabled: parsed?.bloomEnabled !== false,
      shadowQuality: parsed?.shadowQuality === 'balanced' ? 'balanced' : 'high',
      hudScale: clampHudScale(parsed?.hudScale),
      hudOpacity: clampHudOpacity(parsed?.hudOpacity),
    };
  } catch (_err) {
    return defaults;
  }
}

function saveGameSettings(settings) {
  try {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        worldMap: worldMapId(settings.worldMap),
        mode: settings.mode,
        knightVariant: settings.knightVariant,
        audioEnabled: settings.audioEnabled !== false,
        bloomEnabled: settings.bloomEnabled !== false,
        shadowQuality: settings.shadowQuality === 'balanced' ? 'balanced' : 'high',
        hudScale: clampHudScale(settings.hudScale),
        hudOpacity: clampHudOpacity(settings.hudOpacity),
      })
    );
  } catch (_err) {
    // Ignore storage errors
  }
}

const DodgeChromaticAberrationShader = {
  uniforms: {
    tDiffuse: { value: null },
    uIntensity: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uIntensity;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      if (uIntensity <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 dir = vUv - vec2(0.5);
      float dist = length(dir);
      float shimmer = sin(vUv.y * 32.0 + uTime * 28.0) * 0.0012 * uIntensity;
      vec2 offset = dir * (0.017 * uIntensity * (0.35 + dist * 1.45)) + vec2(shimmer, 0.0);

      float r = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0)).b;
      float a = texture2D(tDiffuse, vUv).a;

      vec3 col = vec3(r, g, b);
      // Subtle ethereal i-frame edge aura
      col += vec3(0.06, 0.16, 0.24) * (dist * uIntensity * 0.45);
      gl_FragColor = vec4(col, a);
    }
  `,
};

const ParryImpactShader = {
  uniforms: {
    tDiffuse: { value: null },
    uIntensity: { value: 0.0 },
    uProgress: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1.77 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uIntensity;
    uniform float uProgress;
    uniform vec2 uCenter;
    uniform float uAspect;
    varying vec2 vUv;

    void main() {
      if (uIntensity <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 delta = vec2((vUv.x - uCenter.x) * uAspect, vUv.y - uCenter.y);
      float dist = length(delta);
      vec2 radialDir = dist > 0.0005 ? normalize(vUv - uCenter) : vec2(0.0);

      // Expanding circular shockwave ring from the clash point
      float ringRadius = 0.015 + uProgress * 0.62;
      float ringMask = exp(-pow((dist - ringRadius) * 28.0, 2.0));
      float innerRing = exp(-pow((dist - ringRadius * 0.58) * 38.0, 2.0));

      vec2 warpUv = vUv - radialDir * (ringMask * 0.022 * uIntensity);
      vec2 chromaOff = radialDir * (ringMask * 0.014 * uIntensity);
      float r = texture2D(tDiffuse, clamp(warpUv + chromaOff, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, clamp(warpUv, 0.0, 1.0)).g;
      float b = texture2D(tDiffuse, clamp(warpUv - chromaOff, 0.0, 1.0)).b;
      float a = texture2D(tDiffuse, vUv).a;
      vec3 col = vec3(r, g, b);

      // Crisp starburst rays + anamorphic parry glint at clash point
      float angle = atan(delta.y, delta.x);
      float rays = pow(abs(cos(angle * 4.0 + uProgress * 1.4)), 12.0);
      float coreFlash = exp(-dist * (12.0 + uProgress * 14.0));
      float rayFlash = rays * exp(-dist * (5.5 + uProgress * 7.5)) * (1.0 - uProgress * 0.75);
      float glintStreak = exp(-abs(delta.y) * 95.0) * exp(-abs(delta.x) * 4.5) * (1.0 - uProgress * 0.85);

      vec3 goldCol = vec3(1.0, 0.86, 0.36);
      vec3 whiteHot = vec3(1.0, 0.98, 0.88);
      col += whiteHot * (coreFlash * 0.92 + glintStreak * 0.78) * uIntensity;
      col += goldCol * (ringMask * 0.68 + innerRing * 0.32 + rayFlash * 0.82) * uIntensity;

      gl_FragColor = vec4(col, a);
    }
  `,
};

async function ensureExternalAssetLoader() {
  if (typeof window === 'undefined' || window.HusarExternalAssetLoader) {
    return window?.HusarExternalAssetLoader || null;
  }
  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-external-asset-loader="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.HusarExternalAssetLoader || null), { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = './assets/external-asset-loader.js';
    script.async = false;
    script.dataset.externalAssetLoader = 'true';
    script.onload = () => resolve(window.HusarExternalAssetLoader || null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

async function initHusarSouls() {
  const externalAssetLoaderPromise = ensureExternalAssetLoader();
  const container = document.getElementById('canvas-container');

  // -------------------------------------------------------------------------
  // 1. THREE.JS SCENE, RENDERER & BLOOM POST-PROCESSING
  // -------------------------------------------------------------------------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / window.innerHeight,
    0.1,
    260
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.38,
    0.42,
    0.92
  );
  composer.addPass(bloomPass);
  const chromaticPass = new ShaderPass(DodgeChromaticAberrationShader);
  composer.addPass(chromaticPass);
  const parryImpactPass = new ShaderPass(ParryImpactShader);
  composer.addPass(parryImpactPass);
  composer.addPass(new OutputPass());

  const settings = loadGameSettings();
  renderer.shadowMap.enabled = settings.shadowQuality === 'high';
  bloomPass.enabled = settings.bloomEnabled;

  // -------------------------------------------------------------------------
  // 2. ARENA, WINGED HUSAR PLAYER, ENEMY MANAGER & AUDIO
  // -------------------------------------------------------------------------
  const arena = buildCitadelArena(scene);
  arena.setWorldMap(settings.worldMap);
  const knight = buildHusarKnight(scene);
  const soulEchoMesh = buildSoulEcho(scene);
  const soulSiphon = createSoulSiphonTether(scene);
  const tmpSiphonBladePos = new THREE.Vector3();
  const vfxBudget = createVfxEventBudget();
  const tmpVfxOrigin = new THREE.Vector3();
  const audio = createCombatAudio(vfxBudget);
  audio.setKnightVoice(settings.knightVariant);
  audio.setMuted(!settings.audioEnabled);
  const enemyManager = createCultistEnemyManager(
    scene, arena, audio.playEnemyWindup, audio.playBossStrike, audio.playBossPhase2, audio.playBossRise
  );
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    if (!button || button.disabled) return;
    if (button.matches('[id^="btn-welcome-"], [role="tab"], [data-practice-preset], [data-me-tab], .practice-action-btn')) {
      audio.playUiConfirm();
    }
  });
  const armory = createArmorySystem();
  let derivedStats = armory.getDerivedStats();
  let speedStatsForGear = getScaledSpeedStats(derivedStats.magicPowerMult);
  let defenseStatsForGear = getScaledDefenseStats(derivedStats.magicPowerMult);
  let assetManager = null;
  let modelEditor = null;

  // Floating 3D Spark Particles on Hit / Parry
  const sparkCount = 48;
  const sparkGeo = new THREE.BufferGeometry();
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkVelocities = [];
  const sparkAges = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkVelocities.push(new THREE.Vector3());
    sparkAges[i] = 0;
  }
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffd27a,
    size: 0.11,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);

  let sparkCursor = 0;
  let activeSparkCount = 0;
  let activeSpectralCount = 0;
  let frameSparkSpawns = 0;
  let frameSpectralSpawns = 0;
  let lastShatterVfxMs = 0;
  let lastShockwaveVfxMs = 0;
  const MAX_SPARKS_PER_FRAME = VFX_LIMITS.maxSparksPerFrame;
  const MAX_SPECTRAL_PER_FRAME = VFX_LIMITS.maxSpectralPerFrame;

  function getVfxPressure() {
    const hudLoad = hud?.getActiveVfxCount ? hud.getActiveVfxCount() / 36 : 0;
    const budgetStats = vfxBudget.getStats();
    return Math.min(
      1,
      Math.max(
        activeSparkCount / sparkCount,
        activeSpectralCount / spectralCount,
        hudLoad,
        frameSparkSpawns / MAX_SPARKS_PER_FRAME,
        frameSpectralSpawns / MAX_SPECTRAL_PER_FRAME,
        budgetStats.frameEvents / VFX_LIMITS.maxEventsPerFrame
      )
    );
  }

  function triggerKnightShockwave(
    colorHex = 0x5ce0ff,
    duration = 0.45,
    withSoulWave = false,
    { priority = false } = {}
  ) {
    const nowMs = performance.now();
    if (nowMs - lastShockwaveVfxMs < 95) return false;
    if (!vfxBudget.tryConsumeEvent({ weight: 1, burst: withSoulWave, priority }, nowMs)) {
      return false;
    }
    lastShockwaveVfxMs = nowMs;
    knight.triggerShockwave(colorHex, duration, withSoulWave);
    return true;
  }

  function spawnSparks(origin, colorHex = 0xffd27a, count = 14, { priority = false } = {}) {
    const nowMs = performance.now();
    const pressure = getVfxPressure();
    if (count <= 1) {
      if (pressure > 0.55 || frameSparkSpawns >= 18) return;
    }
    const frameRemaining = MAX_SPARKS_PER_FRAME - frameSparkSpawns;
    if (frameRemaining <= 0) return;
    if (!vfxBudget.tryConsumeEvent({ weight: 1, priority }, nowMs)) return;

    let finalCount = count;
    if (count > 1) {
      const scale =
        pressure > 0.68 || frameSparkSpawns >= 20
          ? 0.35
          : pressure > 0.36 || frameSparkSpawns >= 12
            ? 0.58
            : 1.0;
      finalCount = Math.max(3, Math.round(count * scale));
    }
    finalCount = vfxBudget.reserveParticles('sparks', Math.min(finalCount, frameRemaining), nowMs);
    if (finalCount <= 0) return;

    sparkMat.color.setHex(colorHex);
    for (let i = 0; i < finalCount; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % sparkCount;
      if (sparkAges[idx] <= 0) {
        activeSparkCount++;
      }
      sparkPositions[idx * 3] = origin.x;
      sparkPositions[idx * 3 + 1] = origin.y;
      sparkPositions[idx * 3 + 2] = origin.z;
      sparkVelocities[idx].set(
        (Math.random() - 0.5) * 6.5,
        1.5 + Math.random() * 4.5,
        (Math.random() - 0.5) * 6.5
      );
      sparkAges[idx] = 0.32 + Math.random() * 0.2;
    }
    frameSparkSpawns += finalCount;
    sparkGeo.attributes.position.needsUpdate = true;
  }

  function spawnRadialSparks(center, radius, colorHex = 0x70ecff, count = 14) {
    const nowMs = performance.now();
    const pressure = getVfxPressure();
    const frameRemaining = MAX_SPARKS_PER_FRAME - frameSparkSpawns;
    if (frameRemaining <= 0) return;
    if (!vfxBudget.tryConsumeEvent({ weight: 1, burst: true }, nowMs)) return;
    const scale = pressure > 0.6 ? 0.45 : pressure > 0.32 ? 0.7 : 1.0;
    const finalCount = vfxBudget.reserveParticles(
      'sparks',
      Math.min(frameRemaining, Math.max(4, Math.round(count * scale))),
      nowMs
    );
    if (finalCount <= 0) return;
    sparkMat.color.setHex(colorHex);
    for (let i = 0; i < finalCount; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % sparkCount;
      if (sparkAges[idx] <= 0) {
        activeSparkCount++;
      }
      const theta = (i / finalCount) * Math.PI * 2;
      sparkPositions[idx * 3] = center.x + Math.cos(theta) * radius;
      sparkPositions[idx * 3 + 1] = 1.05;
      sparkPositions[idx * 3 + 2] = center.z + Math.sin(theta) * radius;
      sparkVelocities[idx].set(
        Math.cos(theta) * (3.2 + Math.random() * 2.5),
        1.4 + Math.random() * 3.2,
        Math.sin(theta) * (3.2 + Math.random() * 2.5)
      );
      sparkAges[idx] = 0.32 + Math.random() * 0.18;
    }
    frameSparkSpawns += finalCount;
    sparkGeo.attributes.position.needsUpdate = true;
  }

  // Lingering Spectral Particle System for 'Soul Cleave' [E]
  function createSpectralSpriteTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const cx = c.getContext('2d');
    const g = cx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(235, 252, 255, 1.0)');
    g.addColorStop(0.35, 'rgba(92, 224, 255, 0.85)');
    g.addColorStop(0.7, 'rgba(72, 136, 255, 0.25)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cx.fillStyle = g;
    cx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const spectralCount = 160;
  const spectralGeo = new THREE.BufferGeometry();
  const spectralPositions = new Float32Array(spectralCount * 3);
  const spectralColors = new Float32Array(spectralCount * 3);
  const spectralData = [];
  for (let i = 0; i < spectralCount; i++) {
    spectralPositions[i * 3 + 1] = -999;
    spectralData.push({
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1,
      seed: Math.random() * Math.PI * 2,
      baseR: 0.4,
      baseG: 0.9,
      baseB: 1.0,
    });
  }
  spectralGeo.setAttribute('position', new THREE.BufferAttribute(spectralPositions, 3));
  spectralGeo.setAttribute('color', new THREE.BufferAttribute(spectralColors, 3));
  const spectralMat = new THREE.PointsMaterial({
    map: createSpectralSpriteTexture(),
    size: 0.34,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const spectralPoints = new THREE.Points(spectralGeo, spectralMat);
  spectralPoints.frustumCulled = false;
  scene.add(spectralPoints);

  let spectralCursor = 0;
  function spawnSpectralParticles(center, radius, count = 85, palette = 'soul', { priority = false } = {}) {
    const nowMs = performance.now();
    const pressure = getVfxPressure();
    if (count <= 2) {
      if (pressure > 0.55 || frameSpectralSpawns >= 28) return;
    }
    const frameRemaining = MAX_SPECTRAL_PER_FRAME - frameSpectralSpawns;
    if (frameRemaining <= 0) return;
    if (!vfxBudget.tryConsumeEvent({ weight: count > 2 ? 2 : 1, burst: count > 2, priority }, nowMs)) {
      return;
    }

    let finalCount = count;
    if (count > 2) {
      const scale =
        pressure > 0.65 || frameSpectralSpawns >= 36
          ? 0.38
          : pressure > 0.34 || frameSpectralSpawns >= 16
            ? 0.6
            : 1.0;
      finalCount = Math.max(6, Math.round(count * scale));
    }
    finalCount = vfxBudget.reserveParticles('spectral', Math.min(finalCount, frameRemaining), nowMs);
    if (finalCount <= 0) return;

    for (let i = 0; i < finalCount; i++) {
      const idx = spectralCursor;
      spectralCursor = (spectralCursor + 1) % spectralCount;
      const d = spectralData[idx];
      if (!(d.age < d.life && spectralPositions[idx * 3 + 1] > -100)) {
        activeSpectralCount++;
      }
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      spectralPositions[idx * 3] = center.x + Math.cos(angle) * r;
      spectralPositions[idx * 3 + 1] = 0.25 + Math.random() * 1.15;
      spectralPositions[idx * 3 + 2] = center.z + Math.sin(angle) * r;

      const outSpeed = 0.6 + Math.random() * 2.1;
      d.vx = Math.cos(angle) * outSpeed;
      d.vy = 0.42 + Math.random() * 0.78;
      d.vz = Math.sin(angle) * outSpeed;
      d.age = 0;
      d.life = 1.6 + Math.random() * 1.15;
      if (palette === 'abyss') {
        d.baseR = 0.78;
        d.baseG = 0.14;
        d.baseB = 0.62;
      } else {
        const cyanMix = Math.random();
        d.baseR = 0.28 + cyanMix * 0.32;
        d.baseG = 0.75 + cyanMix * 0.22;
        d.baseB = 1.0;
      }
      spectralColors[idx * 3] = d.baseR;
      spectralColors[idx * 3 + 1] = d.baseG;
      spectralColors[idx * 3 + 2] = d.baseB;
    }
    frameSpectralSpawns += finalCount;
    spectralGeo.attributes.position.needsUpdate = true;
    spectralGeo.attributes.color.needsUpdate = true;
  }

  // Expanding 3D Ring Wave for 'Soul Shatter' Heavy-Attack Kills
  const shatterRingMat = new THREE.MeshBasicMaterial({
    color: 0x78f4ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shatterRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.95, 42), shatterRingMat);
  shatterRingMesh.rotation.x = -Math.PI / 2;
  shatterRingMesh.position.y = 0.22;
  shatterRingMesh.visible = false;
  scene.add(shatterRingMesh);
  let shatterRingTimer = 0;
  const shatterRingDuration = 0.58;

  // -------------------------------------------------------------------------
  // 3. GAME & PLAYER STATE
  // -------------------------------------------------------------------------
  function loadDeathsCount() {
    try {
      const val = Number(localStorage.getItem(DEATHS_STORAGE_KEY));
      return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
    } catch (_err) {
      return 0;
    }
  }

  function saveDeathsCount(count) {
    try {
      localStorage.setItem(DEATHS_STORAGE_KEY, String(count));
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function loadDeathHistory() {
    try {
      const raw = localStorage.getItem(DEATH_HISTORY_STORAGE_KEY);
      if (!raw) return [];
      return normalizeDeathHistory(JSON.parse(raw), MAX_RECENT_DEATHS);
    } catch (_err) {
      return [];
    }
  }

  function saveDeathHistory(history) {
    try {
      localStorage.setItem(DEATH_HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, MAX_RECENT_DEATHS)));
    } catch (_err) {
      // Ignore storage errors
    }
  }

  const deathHistory = loadDeathHistory();
  const runRecords = createRunRecords();
  const spawnStore = createSpawnStore(arena);
  const encounters = createEncounters({ arena, enemyManager, spawnStore });
  const { preparation, gate } = encounters;
  let waveCombatSec = 0;

  const gameState = {
    started: false,
    mode: settings.mode,
    paused: true,
    dead: false,
    practiceMode: false,
    wave: 1,
    kills: 0,
    deaths: loadDeathsCount(),
  };

  const practiceState = {
    preset: 'dummy', // 'dummy' | 'cultist' | 'elder' | 'boss' | 'colossus'
    aiActive: false,
    infResources: true,
    lastHitLabel: '—',
    comboDmg: 0,
    parries: 0,
    comboStepsMask: 0,
    drills: {
      combo5: false,
      roll: false,
      block: false,
      parry: false,
      crit: false,
      offensive: false,
      speedup: false,
      defense: false,
      lance: false,
    },
  };

  const player = {
    pos: new THREE.Vector3(0, 0, -3.2),
    facingYaw: 0, // 0 faces +Z (into arena)
    moveSpeed: 0,
    hp: 120,
    maxHp: 120,
    soul: 40,
    maxSoul: 100,
    stamina: 100,
    maxStamina: 100,

    // Active Soul Skill & Buff Timers
    activeSkillId: 'offensive',
    speedBuffTimer: 0,
    defenseBuffTimer: 0,

    // 8-Directional Roll & Dash-Strike Opener window
    isRolling: false,
    rollTimer: 0,
    rollDuration: 0.42,
    rollDir: new THREE.Vector3(0, 0, 1),
    rollLocalFwd: 1,
    rollLocalRight: 0,
    postRollTimer: 0,

    // Shield Block & Parry timing
    isBlocking: false,
    wasBlocking: false,
    blockStartTime: -10,

    // 5-Hit Chained Combo, Heavy Charge & Dash-Strike
    isAttacking: false,
    comboStep: 0, // 1..5 when active
    lightComboHits: 0,
    attackTimer: 0,
    attackSound: null,
    attackDuration: 0.36,
    hitEnemiesThisSwing: new Set(),
    comboWindowTimer: 0,
    bufferedAttack: false,
    isChargingHeavy: false,
    heavyChargeTimer: 0,
    heavyChargeDuration: 0.85,
    heavyChargeComboBoost: false,
    heavyPulseStage: 0,
    activeSpecialStrike: null,
    staminaRegenDelay: 0,
    didHeavySlamVfx: false,
    heavyHitCountThisSwing: 0,

    // Special Soul Arts (Cleave & Lance)
    isSpecial: false,
    specialTimer: 0,
    specialDuration: 0.52,
    didSpecialHit: false,
    specialSkillCast: 'offensive',

    // Hurt stagger
    hurtTimer: 0,
    hazardCooldown: 0,

    // Soul Shatter Buff (heavy-attack kill triggers particle burst + 10s 1.75x soul collection rate)
    soulShatterTimer: 0,

    // Estus Flask Charges & Drinking Channel
    estusCharges: 3,
    maxEstus: 3,
    isDrinkingEstus: false,
    drinkTimer: 0,
    drinkDuration: 0.56,
    didEstusHeal: false,

    // Bonfire Rest & Safe Area tracking
    isResting: false,
    restTimer: 0,
    restDuration: 1.5,
    wasInSafeArea: true,
  };

  // Soul Echo (persisted spectral remnant left at location of demise)
  const soulEchoState = {
    active: false,
    x: 0,
    z: 0,
    yaw: 0,
    wave: 1,
    kills: 0,
    soul: 0,
  };

  // The unmodified key belongs to wave saves from earlier game versions.
  const echoKey = () => gameState.mode === 'open' ? SOUL_ECHO_STORAGE_KEY + '_open' : SOUL_ECHO_STORAGE_KEY;

  function saveSoulEcho() {
    try {
      localStorage.setItem(echoKey(), JSON.stringify(soulEchoState));
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  function clearSoulEcho() {
    soulEchoState.active = false;
    soulEchoState.wave = 1;
    soulEchoState.kills = 0;
    soulEchoState.soul = 0;
    soulEchoMesh.hide();
    try {
      localStorage.removeItem(echoKey());
    } catch (_err) {
      // Ignore
    }
  }

  function loadSoulEcho() {
    soulEchoMesh.hide();
    soulEchoState.active = false;
    try {
      const raw = localStorage.getItem(echoKey());
      if (!raw) return;
      const echo = normalizeSoulEcho(JSON.parse(raw));
      if (echo) Object.assign(soulEchoState, echo);
    } catch (_err) {
      // Ignore malformed storage
    }
  }

  // Third-person camera state
  const startingPitch = () => arena.getWorldMap() === 'volcano' ? 0.16 : 0.34;
  const BASE_CAMERA_FOV = 56;
  const camState = {
    yaw: Math.PI, // behind player at -Z looking toward +Z
    pitch: startingPitch(),
    distance: 5.4,
    pos: new THREE.Vector3(0, 2.8, -8.5),
    lookAt: new THREE.Vector3(0, 1.3, 0),
    shake: 0,
    shakeVertical: 0,
    shakeRoll: 0,
    shakeRollSign: 1,
    shakePhase: 0,
    fovPunch: 0,
    lockedEnemy: null,
  };

  const gamepad = createGamepadInput();
  let gamepadState = gamepad.poll();
  let hitstopTimer = 0;

  function triggerCombatImpact({
    hitstop = 0,
    shake = 0,
    shakeVertical = 0,
    shakeRoll = 0,
    fov = 0,
    rumbleStrong = 0,
    rumbleWeak = 0,
    rumbleMs = 65,
  } = {}) {
    if (hitstop > 0) {
      hitstopTimer = Math.max(hitstopTimer, Math.min(0.06, hitstop));
    }
    if (shake > 0) {
      camState.shake = Math.max(camState.shake, Math.min(0.36, shake));
    }
    if (shakeVertical > 0) {
      camState.shakeVertical = Math.max(camState.shakeVertical, Math.min(0.42, shakeVertical));
    }
    if (shakeRoll > 0) {
      camState.shakeRollSign = camState.shakeRollSign >= 0 ? -1 : 1;
      camState.shakeRoll = Math.max(camState.shakeRoll, Math.min(0.032, shakeRoll));
    }
    if (fov > 0) {
      camState.fovPunch = Math.max(camState.fovPunch, Math.min(1.6, fov));
    }
    if (gamepadState.connected && (rumbleStrong > 0 || rumbleWeak > 0)) {
      gamepad.rumble({ strong: rumbleStrong, weak: rumbleWeak, durationMs: rumbleMs });
    }
  }

  // -------------------------------------------------------------------------
  // 4. LOADING OVERLAY & HUD SETUP
  // -------------------------------------------------------------------------
  const loadingScreen = createLoadingScreen();
  let transitionInFlight = false;
  let lastTime = performance.now();
  let pausedFrame = false;
  let redrawPending = false;

  const hud = createCombatHud({
    onStart: () => {
      audio.unlock();
      startOrResumeGame();
    },
    onRespawn: () => {
      audio.unlock();
      resetRun();
    },
    onOpenMenu: () => {
      if (gameState.dead) return;
      gameState.paused = true;
      hud.setPlayerMenuVisible(true, 'menu');
      safeExitPointerLock();
    },
    onReturnToTitle: () => {
      if (gameState.dead) return;
      gameState.paused = true;
      hud.setWelcomeVisible(true, gameState.started ? 'RESUME BATTLE' : 'ENTER THE CITADEL');
      safeExitPointerLock();
    },
    onOpenPlayerMenu: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
    },
    onClosePlayerMenu: () => {
      resumeIfNoModalOpen();
    },
    getPlayerMenuState: () => ({
      firstStrike: COMBO_STRIKES[0],
      snapshot: armory.getStateSnapshot(),
      derived: derivedStats,
      helpers: armory,
      gameState: { ...gameState, preparing: preparation.active, remaining: preparation.seconds },
      player: { ...player },
      aliveEnemies: enemyManager.getAliveEnemies(),
      activeBoss: enemyManager.getActiveBoss(),
      soulEchoState: { ...soulEchoState },
      practiceState: {
        ...practiceState,
        drills: { ...practiceState.drills },
      },
      skillStats: {
        offensive: getScaledCleaveStats(derivedStats),
        speedup: speedStatsForGear,
        defense: defenseStatsForGear,
        lance: getScaledLanceStats(derivedStats),
      },
      runRecords: runRecords.getSnapshot({
        currentRun: {
          wave: gameState.wave,
          kills: gameState.kills,
          mapId: arena.getWorldMap(),
        },
      }),
    }),
    onEquipPlayerItem: (uid) => {
      const res = armory.equipItem(uid);
      if (res?.ok) {
        audio.playUiConfirm();
        syncEquipmentStatsAndVisuals();
        if (res.message) hud.logCombatEvent(`⚒ ${res.message}`, 'special');
      }
      return res;
    },
    isModelEditorOpen: () => Boolean(modelEditor?.isOpen?.()),
    onBonfireRest: () => {
      audio.unlock();
      triggerBonfireRest();
    },
    onRetrieveEcho: () => {
      audio.unlock();
      triggerRetrieveSoulEcho();
    },
    onOpenAssets: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
    },
    onCloseAssets: () => {
      resumeIfNoModalOpen();
    },
    onAttachAssetFiles: async (files, target) => {
      const results = await assetManager?.attachFiles(files, target);
      redrawPending = true;
      return results || [];
    },
    onExportAssetSlot: (target) =>
      assetManager?.exportModel(target) || { ok: false, error: 'Asset manager unavailable.' },
    onResetAssetSlot: (target) => {
      assetManager?.resetSlot(target);
      redrawPending = true;
      hud.logCombatEvent(`↺ Reset asset slot: ${target}`, 'system');
    },
    getAssetSlotsState: () => assetManager?.getSlotsState() || [],
    onOpenDeathSummary: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
    },
    onCloseDeathSummary: () => {
      resumeIfNoModalOpen();
    },
    getDeathSummaryData: () => ({
      totalDeaths: gameState.deaths,
      recentDeaths: deathHistory,
    }),
    onReturnBonfire: returnToBonfire,
    onStartWave: advanceToNextWave,
    onCloseSanctuary: () => {
      preparation.leave();
      resumeIfNoModalOpen();
    },
    onInteractNpc: () => {
      if (atTowerDoor()) return interact();
      const npc = findNearestNpc();
      if (npc) {
        audio.unlock();
        openSanctuaryForNpc(npc);
      }
    },
    getSanctuaryState: () => ({
      snapshot: armory.getStateSnapshot(),
      derived: derivedStats,
      helpers: armory,
    }),
    onSanctuaryAction: (action, payload) => {
      if (!hud.isSanctuaryModalOpen() || transitionInFlight || gameState.dead ||
          !preparation.canTrade(findNearestNpc()?.id, action)) {
        return { ok: false, error: 'Speak to the merchant between waves.' };
      }
      let res = null;
      if (action === 'buyWeapon') {
        res = armory.buyWeapon(payload.templateId);
        if (res.ok) audio.playSanctuaryPurchase();
      } else if (action === 'buyArmor') {
        res = armory.buyArmor(payload.templateId);
        if (res.ok) audio.playSanctuaryPurchase();
      } else if (action === 'sell') {
        res = armory.sellItem(payload.uid);
        if (res.ok) audio.playSanctuaryPurchase();
      } else if (action === 'enchantUpgrade') {
        res = armory.enchantUpgrade(payload.uid);
        if (res.ok) {
          if (res.succeeded) audio.playEnchantSuccess();
          else audio.playEnchantFail();
        }
      } else if (action === 'infuseRune') {
        res = armory.infuseRune(payload.uid, payload.runeId);
        if (res.ok) audio.playEnchantSuccess();
      } else if (action === 'gamblePrefix') {
        res = armory.gamblePrefix(payload.uid, payload.highStakes);
        if (res.ok) audio.playGambleRoll(res.prefix?.rarity || 'Common');
      } else if (action === 'mergeWeapons') {
        res = armory.mergeWeapons(payload.primaryUid, payload.sacrificeUid);
        if (res.ok) audio.playForgeMerge();
      }
      if (res?.ok) {
        syncEquipmentStatsAndVisuals();
        if (res.message) hud.logCombatEvent(`⚒ ${res.message}`, 'special');
      }
      return res;
    },
    onOpenModelEditor: (target) => {
      modelEditor?.open(target || 'player');
    },
    onEditAssetSlot: (target) => {
      modelEditor?.open(target || 'player');
    },
    onOpenSettings: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
    },
    onCloseSettings: () => {
      resumeIfNoModalOpen();
    },
    onChangeSettings: (partial) => applySettings(partial),
    getSettingsState,
    onSelectSkill: (skillId) => {
      audio.unlock();
      selectActiveSkill(skillId);
    },
    onCycleSkill: () => {
      audio.unlock();
      cycleActiveSkill();
    },
    onUseEstus: () => {
      audio.unlock();
      triggerEstusFlask();
    },
    onEnterPractice: () => {
      audio.unlock();
      enterPracticeMode();
    },
    onExitPractice: () => {
      audio.unlock();
      exitPracticeMode();
    },
    onPracticePreset: (preset) => {
      audio.unlock();
      setPracticePreset(preset);
    },
    onTogglePracticeAi: () => {
      audio.unlock();
      togglePracticeAi();
    },
    onTogglePracticeInf: () => {
      audio.unlock();
      togglePracticeInf();
    },
    onResetPractice: () => {
      audio.unlock();
      resetPracticeTargets();
    },
    onRefillPractice: () => {
      audio.unlock();
      refillPracticeVitals();
    },
    loadingScreen,
    vfxBudget,
  });
  hud.syncSettingsUi(getSettingsState());
  hud.syncModalAccessibilityState({ restoreFocus: false });

  function getSettingsState() {
    return {
      worldMap: settings.worldMap,
      mode: settings.mode,
      started: gameState.started,
      currentMode: gameState.mode,
      audioEnabled: !audio.isMuted(),
      bloomEnabled: settings.bloomEnabled,
      shadowQuality: settings.shadowQuality,
      hudScale: clampHudScale(settings.hudScale),
      hudOpacity: clampHudOpacity(settings.hudOpacity),
    };
  }

  function notifyAchievements(unlocked) {
    if (!Array.isArray(unlocked) || unlocked.length === 0) return;
    for (const ach of unlocked) {
      hud.showAchievementToast?.(ach);
      hud.logCombatEvent(`★ Milestone Unlocked: ${ach.title} — ${ach.description}`, 'special');
      if (!audio.isMuted()) {
        audio.playUiConfirm();
      }
    }
  }

  async function switchWorldMapWithLoading(nextMap) {
    if (transitionInFlight) return;
    transitionInFlight = true;
    const isHighlands = nextMap === 'highlands';
    const realmTitle = WORLD_MAPS[nextMap].name;
    const prevPaused = gameState.paused;
    if (!gameState.dead) {
      gameState.paused = true;
    }
    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'REALM TRANSITION',
          title: `SHIFTING TO ${realmTitle.toUpperCase()}`,
          status: WORLD_MAPS[nextMap].loading,
          progress: 18,
          theme: isHighlands ? 'emerald' : 'gold',
          minDurationMs: 420,
        },
        async (update) => {
          if (gate.inside) {
            gate.leave(player.pos);
            clearRoomTargets();
          }
          arena.setWorldMap(nextMap);
          await arena.whenReady();
          if (encounters.open) encounters.refreshSpawns();
          if (!gameState.started) camState.pitch = startingPitch();
          resolveArenaBounds(player.pos, 0.48, arena);
          for (const enemy of enemyManager.getAliveEnemies()) {
            resolveArenaBounds(enemy.root.position, enemy.radius, arena);
          }
          if (soulEchoState.active) {
            resolveArenaBounds(soulEchoState, 1, arena);
            soulEchoMesh.showAt(new THREE.Vector3(soulEchoState.x, 0, soulEchoState.z), soulEchoState.yaw);
          }
          update({
            progress: 58,
            status: 'Refreshing realm lighting & fog...',
          });
          composer.render();
          if (gameState.started && !gameState.practiceMode) {
            scheduleNextWavePreload(gameState.wave + 1);
          }
          update({ progress: 88, status: 'Syncing minimap & arena bounds...' });
          hud.updateMinimap({
            playerPos: player.pos,
            playerYaw: player.facingYaw,
            camYaw: camState.yaw,
            visualRadius: arena.getVisualRadius(),
            baseRadius: arena.baseRadius,
            radiusStep: arena.radiusStepPerWave,
            fullMapRadius: arena.fullMapRadius,
            wave: gameState.wave,
            obstacles: arena.obstacles,
            hazards: arena.hazards,
            enemies: enemyManager.getAliveEnemies(),
            bonfirePos: arena.bonfirePos,
            safeAreaRadius: arena.safeAreaRadius,
            sanctuaryPos: arena.sanctuaryPos,
            sanctuaryRadius: arena.sanctuaryRadius,
            npcs: arena.npcs,
            soulEcho: soulEchoState,
            mapId: arena.getWorldMap(),
            elapsed,
          });
        }
      );
      hud.logCombatEvent(`🗺 World Map switched to ${realmTitle}`, 'special');
      if (gameState.started && !gameState.dead) {
        hud.showBanner(`REALM SHIFTED — ${realmTitle.toUpperCase()}`, 2200);
      }
    } finally {
      transitionInFlight = false;
      if (!prevPaused) {
        resumeIfNoModalOpen();
      }
    }
  }

  function applySettings(partial = {}) {
    if ('mode' in partial && !transitionInFlight) {
      settings.mode = gameMode(partial.mode);
      if (!gameState.started) gameState.mode = settings.mode;
      if (settings.mode !== 'open' && settings.worldMap === 'tower') partial = { ...partial, worldMap: 'citadel' };
    }
    if ('worldMap' in partial) {
      const nextMap = worldMapId(partial.worldMap);
      if (!transitionInFlight && nextMap !== settings.worldMap) {
        settings.worldMap = nextMap;
        switchWorldMapWithLoading(nextMap);
      }
    }
    if ('bloomEnabled' in partial) {
      settings.bloomEnabled = Boolean(partial.bloomEnabled);
      bloomPass.enabled = settings.bloomEnabled;
    }
    if ('shadowQuality' in partial) {
      settings.shadowQuality = partial.shadowQuality === 'balanced' ? 'balanced' : 'high';
      renderer.shadowMap.enabled = settings.shadowQuality === 'high';
      renderer.shadowMap.needsUpdate = true;
    }
    if ('audioEnabled' in partial) {
      const muted = audio.setMuted(!partial.audioEnabled);
      settings.audioEnabled = !muted;
    }
    if ('hudScale' in partial) {
      settings.hudScale = clampHudScale(partial.hudScale);
    }
    if ('hudOpacity' in partial) {
      settings.hudOpacity = clampHudOpacity(partial.hudOpacity);
    }
    redrawPending = true;
    saveGameSettings(settings);
    return getSettingsState();
  }

  function syncEquipmentStatsAndVisuals() {
    const prevMaxHp = player.maxHp;
    const prevMaxStamina = player.maxStamina;
    derivedStats = armory.getDerivedStats();
    speedStatsForGear = getScaledSpeedStats(derivedStats.magicPowerMult);
    defenseStatsForGear = getScaledDefenseStats(derivedStats.magicPowerMult);
    const nextMaxHp = 120 + (derivedStats.bonusMaxHp || 0);
    const nextMaxStamina = 100 + (derivedStats.bonusMaxStamina || 0);
    player.maxHp = nextMaxHp;
    player.maxStamina = nextMaxStamina;
    if (nextMaxHp > prevMaxHp) {
      player.hp = Math.min(nextMaxHp, player.hp + (nextMaxHp - prevMaxHp));
    } else {
      player.hp = Math.min(nextMaxHp, player.hp);
    }
    if (nextMaxStamina > prevMaxStamina) {
      player.stamina = Math.min(nextMaxStamina, player.stamina + (nextMaxStamina - prevMaxStamina));
    } else {
      player.stamina = Math.min(nextMaxStamina, player.stamina);
    }
    knight.setEquipmentVisuals(derivedStats.visuals);
    redrawPending = true;
  }
  syncEquipmentStatsAndVisuals();

  function resumeIfNoModalOpen() {
    if (gameState.started && !gameState.dead) {
      const welcomeOpen = !document
        .getElementById('welcome-dialog-overlay')
        ?.classList.contains('hidden');
      if (
        !welcomeOpen &&
        !hud.isAssetModalOpen() &&
        !hud.isDeathSummaryModalOpen() &&
        !hud.isSanctuaryModalOpen() &&
        !hud.isPlayerMenuOpen() &&
        !hud.isSettingsModalOpen() &&
        !modelEditor?.isOpen()
      ) {
        gameState.paused = false;
      }
    }
  }

  function grantSoulAndCurrency({ meterBase = 0, purseBonus = 0 } = {}) {
    const shatterMult = player.soulShatterTimer > 0 ? SHATTER_FACTOR : 1.0;
    const totalMult = shatterMult * (derivedStats.soulGainMult || 1.0);
    const meterGain = Math.round(meterBase * totalMult);
    const purseGain = gameState.practiceMode
      ? 0
      : Math.round((meterBase + purseBonus) * totalMult);
    if (meterGain > 0) {
      player.soul = Math.min(player.maxSoul, player.soul + meterGain);
    }
    if (purseGain > 0) {
      armory.addSouls(purseGain);
      derivedStats.soulsBalance = armory.getDerivedStats().soulsBalance;
    }
    return { meterGain, purseGain, totalMult };
  }

  function markPracticeDrill(drillKey) {
    if (!gameState.practiceMode || !drillKey) return;
    if (drillKey in practiceState.drills && !practiceState.drills[drillKey]) {
      practiceState.drills[drillKey] = true;
    }
  }

  function recordPracticeHit({ dmg = 0, label = '', comboStep = 0, isCrit = false } = {}) {
    if (!gameState.practiceMode) return;
    if (label) {
      practiceState.lastHitLabel = label;
    } else if (dmg > 0) {
      practiceState.lastHitLabel = `${dmg} DMG`;
    }
    if (comboStep >= 1 && comboStep <= 5) {
      if (comboStep === 1 && !player.isAttacking) {
        practiceState.comboDmg = dmg;
      } else {
        practiceState.comboDmg += dmg;
      }
      practiceState.comboStepsMask |= 1 << (comboStep - 1);
      if ((practiceState.comboStepsMask & 31) === 31 || comboStep === 5) {
        practiceState.drills.combo5 = true;
      }
    } else if (dmg > 0) {
      practiceState.comboDmg += dmg;
    }
    if (isCrit) {
      practiceState.drills.crit = true;
    }
  }

  function selectActiveSkill(skillId, { silent = false } = {}) {
    const nextSkill = ACTIVE_SKILLS[skillId];
    if (!nextSkill) return;
    if (player.activeSkillId === nextSkill.id) return;
    player.activeSkillId = nextSkill.id;
    if (!silent) {
      audio.playSkillSwap();
      hud.logCombatEvent(
        `◈ Active Skill → ${nextSkill.name} (${nextSkill.cost} Soul) [E]`,
        'system'
      );
    }
  }

  function cycleActiveSkill() {
    const idx = SKILL_ORDER.indexOf(player.activeSkillId);
    const nextId = SKILL_ORDER[(idx + 1) % SKILL_ORDER.length];
    selectActiveSkill(nextId);
  }

  function triggerSoulShatter(worldPos, enemyScale = 1, isBoss = false) {
    player.soulShatterTimer = SOUL_SHATTER_DURATION;
    const nowMs = performance.now();
    const isStackedShatter = nowMs - lastShatterVfxMs < 240;
    lastShatterVfxMs = nowMs;

    tmpVfxOrigin.set(worldPos.x, 1.15 * enemyScale, worldPos.z);
    if (isStackedShatter || !vfxBudget.tryConsumeEvent({ weight: 2, burst: true, priority: isBoss }, nowMs)) {
      // Throttled follow-up burst when multi-target Soul Cleave slays several foes simultaneously
      spawnSparks(tmpVfxOrigin, 0x72f4ff, 6);
      return;
    }

    audio.playSoulShatter();
    hud.triggerWhiteFlash(0.09);
    triggerCombatImpact({
      hitstop: isBoss ? 0.052 : 0.034,
      shake: isBoss ? 0.24 : 0.16,
      fov: isBoss ? 1.4 : 0.9,
      rumbleStrong: isBoss ? 0.55 : 0.35,
      rumbleWeak: 0.28,
      rumbleMs: 110,
    });

    // 3D Explosion of Particles + Expanding Shatter Shockwave Ring
    spawnSpectralParticles(worldPos, isBoss ? 3.2 : 2.35, isBoss ? 72 : 48, 'soul', { priority: true });
    spawnSparks(tmpVfxOrigin, 0x72f4ff, isBoss ? 24 : 18, { priority: true });
    spawnSparks(tmpVfxOrigin, 0xffe074, isBoss ? 14 : 10, { priority: true });
    hud.triggerSoulCollectionParticles(worldPos, enemyScale, camera, true);

    shatterRingMesh.position.set(worldPos.x, 0.24, worldPos.z);
    shatterRingMesh.scale.setScalar(1.0);
    shatterRingMat.opacity = 0.95;
    shatterRingMesh.visible = true;
    shatterRingTimer = shatterRingDuration;

    hud.showBanner('✦ SOUL SHATTER — +65% SOUL RATE FOR 10s!', 2100);
    hud.logCombatEvent(
      '✦ SOUL SHATTER! Heavy Kill erupted (+65% Soul Collection Rate for 10s)',
      'special'
    );
  }

  function findNearestNpc() {
    if (gameState.practiceMode || !arena.npcs || arena.npcs.length === 0) return null;
    let best = null;
    let bestDistSq = Infinity;
    for (const npc of arena.npcs) {
      const dx = npc.x - player.pos.x;
      const dz = npc.z - player.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= npc.interactRadius * npc.interactRadius && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = npc;
      }
    }
    return best;
  }

  function openSanctuaryForNpc(npc) {
    if (!npc || gameState.practiceMode || gameState.paused || gameState.dead || transitionInFlight || !preparation.visit(npc.id)) return;
    gameState.paused = true;
    safeExitPointerLock();
    hud.setSanctuaryModalVisible(true, npc.defaultTab);
  }

  function atTowerDoor() {
    return encounters.open && !gameState.practiceMode && gate.nearDoor(player.pos);
  }

  // Locks, tethers and paused combat samples belong to the previous roster.
  function clearRoomTargets() {
    camState.lockedEnemy = null;
    soulSiphon.clear();
    audio.stopCombatVoices();
  }

  function interact() {
    if (gameState.paused || gameState.dead || transitionInFlight) return;
    if (isPlayerNearSoulEcho()) return triggerRetrieveSoulEcho();
    if (!atTowerDoor()) {
      const npc = findNearestNpc();
      return npc ? openSanctuaryForNpc(npc) : triggerBonfireRest();
    }
    if (player.isRolling || player.isAttacking || player.isChargingHeavy || player.isSpecial) return;
    if (!gate.use(player.pos)) return;
    clearRoomTargets();
    player.facingYaw = gate.inside ? 0 : Math.PI;
    camState.yaw = gate.inside ? Math.PI : 0;
    camState.pitch = gate.inside ? 0.18 : startingPitch();
    camState.pos.set(0, 2, player.pos.z + (gate.inside ? -2 : 1.4));
    camState.lookAt.set(0, 1.32, player.pos.z);
    audio.playTowerDoor(gate.inside);
    hud.showBanner(gate.inside ? 'THORNWATCH • THE HIGH SEAT' : 'THORNWATCH ROAD', 1800);
  }

  function returnToBonfire() {
    if (gameState.paused || transitionInFlight || !preparation.active || gameState.dead || isPlayerInSafeArea()) return;
    player.pos.set(0, 0, -3.2);
    player.wasInSafeArea = true;
    player.facingYaw = 0;
    camState.lockedEnemy = null;
    knight.triggerShockwave(0xffb84d, 0.48);
    hud.logCombatEvent('Bonfire reached · Speak to a merchant to trade', 'system');
  }

  await externalAssetLoaderPromise;
  assetManager = createGameAssetManager({
    knightVariant: settings.knightVariant,
    renderer,
    arena,
    knight,
    enemyManager,
    onLog: (msg, type) => hud.logCombatEvent(msg, type),
  });
  const chooser = document.getElementById('knight-choice');
  const choices = [...chooser.querySelectorAll('input')];
  for (const input of choices) input.checked = input.value === settings.knightVariant;
  chooser.disabled = !assetManager.selectKnight;
  chooser.addEventListener('change', ({ target }) => {
    settings.knightVariant = target.value;
    assetManager.selectKnight(target.value);
    audio.setKnightVoice(target.value);
    hud.renderAssetSlots();
    saveGameSettings(settings);
  });

  modelEditor = createModelAssetEditor({
    spawnEditor: { arena, spawnStore, player, onSave: encounters.refreshSpawns },
    assetManager,
    loadingScreen,
    onOpen: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
      hud.syncModalAccessibilityState({ restoreFocus: false });
    },
    onClose: () => {
      resumeIfNoModalOpen();
      hud.syncModalAccessibilityState({ restoreFocus: true });
    },
    onApplied: () => {
      redrawPending = true;
      hud.renderAssetSlots();
    },
    onLog: (msg, type) => hud.logCombatEvent(msg, type),
  });
  let lastPreloaderStatus = {
    progress: 0,
    label: 'Initializing VFX & World Assets...',
    done: false,
  };
  const vfxPreloader = createVfxPreloader({
    renderer,
    scene,
    camera,
    composer,
    chromaticPass,
    parryImpactPass,
    knight,
    arena,
    enemyManager,
    soulEchoMesh,
    soulSiphon,
    shatterRingMesh,
    shatterRingMat,
    hud,
    assetManager,
    shouldStageWave: () => settings.mode === 'waves',
  });
  vfxPreloader.run((status) => {
    lastPreloaderStatus = status;
    hud.updatePreloader(status);
  }).then(() => {
    for (const input of choices) input.disabled = !assetManager.hasKnight?.(input.value);
    if (choices.some(input => input.disabled)) {
      const fallback = choices.find(input => !input.disabled);
      if (fallback && !fallback.checked) {
        fallback.checked = true;
        assetManager.selectKnight(fallback.value);
        audio.setKnightVoice(fallback.value);
        hud.renderAssetSlots();
      }
      chooser.querySelector('small').textContent = fallback
        ? 'One knight could not be loaded.'
        : 'Knight models unavailable. Using the default armor.';
    }
  });

  let nextWavePreloadHandle = null;
  let nextWavePreloadIsIdle = false;
  let nextWavePreloadToken = 0;

  function cancelNextWavePreload() {
    nextWavePreloadToken++;
    if (nextWavePreloadHandle !== null) {
      if (nextWavePreloadIsIdle && typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(nextWavePreloadHandle);
      } else {
        clearTimeout(nextWavePreloadHandle);
      }
      nextWavePreloadHandle = null;
    }
  }

  function scheduleIdleTask(fn, delayMs = 200) {
    if (typeof requestIdleCallback === 'function') {
      nextWavePreloadIsIdle = true;
      nextWavePreloadHandle = requestIdleCallback(() => {
        nextWavePreloadHandle = null;
        fn();
      }, { timeout: delayMs + 450 });
    } else {
      nextWavePreloadIsIdle = false;
      nextWavePreloadHandle = setTimeout(() => {
        nextWavePreloadHandle = null;
        fn();
      }, delayMs);
    }
  }

  function scheduleNextWavePreload(targetWave) {
    if (gameState.practiceMode || encounters.open) return;
    const waveNum = Math.max(2, Math.floor(targetWave));
    cancelNextWavePreload();
    const myToken = nextWavePreloadToken;

    scheduleIdleTask(() => {
      if (myToken !== nextWavePreloadToken || gameState.practiceMode) return;
      arena.preloadWaveExpansion?.(waveNum);
      // Separate enemy rig cloning into its own idle slice after ring staging
      scheduleIdleTask(() => {
        if (myToken !== nextWavePreloadToken || gameState.practiceMode) return;
        enemyManager.preloadWave?.(waveNum);
      }, 120);
    }, 280);
  }

  let lastPointerLockExitMs = -Infinity;
  const POINTER_LOCK_COOLDOWN_MS = 1350;

  function tryRequestPointerLock() {
    const canvas = renderer.domElement;
    if (!canvas || typeof canvas.requestPointerLock !== 'function') return;
    if (document.pointerLockElement === canvas) return;
    if (performance.now() - lastPointerLockExitMs < POINTER_LOCK_COOLDOWN_MS) return;
    try {
      const maybePromise = canvas.requestPointerLock();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          lastPointerLockExitMs = performance.now();
        });
      }
    } catch (_err) {
      // Optional pointer lock
    }
  }

  function safeExitPointerLock() {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch (_err) {
        // Ignore
      }
    }
  }

  const nextAnimFrame = () =>
    new Promise((resolve) => requestAnimationFrame(() => resolve()));

  async function loadEncounterScene({ targetWave, update, startPct = 44 }) {
    if (!vfxPreloader.isCompleted()) {
      await vfxPreloader.run((status) => {
        lastPreloaderStatus = status;
        hud.updatePreloader(status);
        update?.({
          progress: Math.min(startPct, Math.max(14, Math.round((status.progress / 100) * startPct))),
          status: status.label,
        });
      });
    }

    const label = encounters.open ? 'Open World' : `Wave ${targetWave}`;
    update?.({ progress: startPct, status: `Verifying realm assets & ${label} textures...` });
    await Promise.all([
      arena.whenReady ? arena.whenReady().catch(() => null) : Promise.resolve(),
      enemyManager.texturesPromise || Promise.resolve(),
    ]);

    update?.({ progress: Math.min(64, startPct + 14), status: `Preparing ${label} terrain...` });
    if (!encounters.open) arena.preloadWaveExpansion?.(targetWave);
    await nextAnimFrame();
    const expanded = encounters.stage(targetWave);

    resolveArenaBounds(player.pos, 0.48, arena);
    if (soulEchoState.active) {
      const clamped = new THREE.Vector3(soulEchoState.x, 0, soulEchoState.z);
      resolveArenaBounds(clamped, 1.0, arena);
      soulEchoState.x = clamped.x;
      soulEchoState.z = clamped.z;
      soulEchoMesh.showAt(clamped, soulEchoState.yaw);
    }

    update?.({ progress: 74, status: `Loading ${label} enemies & boss rigs...` });
    if (!encounters.open) await enemyManager.preloadWave?.(targetWave);

    update?.({ progress: 86, status: `Spawning ${label} enemies & compiling shaders...` });
    clearRoomTargets();
    encounters.populate(targetWave, player.pos);
    await nextAnimFrame();
    renderer.compile(scene, camera);
    composer.render();

    return { expanded };
  }

  function initializeRun() {
    gameState.mode = settings.mode;
    gameState.wave = 1;
    gameState.kills = 0;
    waveCombatSec = 0;
    encounters.reset(gameState.mode);
    loadSoulEcho();
    runRecords.startRun({ mapId: arena.getWorldMap(), mode: gameState.mode });
  }

  function showRunBanner() {
    hud.showBanner(encounters.open ? 'OPEN WORLD — EXPLORE BEYOND THE WARD' : 'WAVE 1 — THE HOLLOW CULT');
  }

  async function startOrResumeGame() {
    if (transitionInFlight) return;
    if (gameState.started && settings.mode !== gameState.mode) {
      if (!window.confirm('Start a new run in this mode? Your current run will end. Equipment and saved Soul Echoes are kept.')) return;
      hud.setWelcomeVisible(false);
      return resetRun();
    }
    if (gameState.started) {
      gameState.paused = false;
      hud.setWelcomeVisible(false);
      lastTime = performance.now();
      tryRequestPointerLock();
      return;
    }

    transitionInFlight = true;
    const isHighlands = arena.getWorldMap() === 'highlands';
    const mapLabel = WORLD_MAPS[arena.getWorldMap()].name;
    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'ENTERING REALM',
          title: `ENTERING ${mapLabel.toUpperCase()}`,
          status: lastPreloaderStatus.done
            ? 'Preparing bonfire ward & Hollow Cult vanguard...'
            : lastPreloaderStatus.label,
          progress: lastPreloaderStatus.done ? 42 : Math.max(12, lastPreloaderStatus.progress),
          theme: isHighlands ? 'emerald' : 'gold',
          minDurationMs: 440,
        },
        async (update) => {
          gameState.started = true;
          initializeRun();
          await loadEncounterScene({ targetWave: 1, update, startPct: 54 });
          hud.setWelcomeVisible(false);
          lastTime = performance.now();
          resumeIfNoModalOpen();
        }
      );
      scheduleNextWavePreload(gameState.wave + 1);
      showRunBanner();
      hud.logCombatEvent(`Entered ${mapLabel} · ${encounters.open ? 'Open World' : 'Wave 1 Begins'}`, 'system');
      if (soulEchoState.active) {
        hud.logCombatEvent('✧ Your Soul Echo awaits in the arena', 'special');
      }
    } finally {
      transitionInFlight = false;
      lastTime = performance.now();
    }
  }

  function beginPreparation() {
    if (!gameState.started || gameState.dead || gameState.practiceMode || transitionInFlight ||
        !encounters.beginBreak()) return;

    camState.lockedEnemy = null;
    const waveHeal = Math.max(30, Math.round(player.maxHp * 0.32));
    player.hp = Math.min(player.maxHp, player.hp + waveHeal);
    player.estusCharges = Math.min(player.maxEstus, player.estusCharges + 1);
    const reward = grantSoulAndCurrency({
      meterBase: 20,
      purseBonus: 32 + (gameState.wave + 1) * 10,
    });
    notifyAchievements(runRecords.recordWaveCleared({
      clearedWave: gameState.wave,
      mapId: arena.getWorldMap(),
      waveDurationSec: Math.max(0.1, waveCombatSec),
    }));
    hud.logCombatEvent(`Wave ${gameState.wave} cleared · +${reward.purseGain} Souls · +${reward.meterGain} Soul meter`, 'system');
  }

  async function advanceToNextWave() {
    if (transitionInFlight || gameState.paused || gameState.dead || !preparation.depart()) return;
    transitionInFlight = true;
    cancelNextWavePreload();
    gameState.paused = true;

    const nextWave = gameState.wave + 1;
    const bossName = bosses[bossKeyForWave(nextWave)].name.toUpperCase();
    const mapId = arena.getWorldMap();
    const isHighlands = mapId === 'highlands';
    let expanded = false;
    try {
      await loadingScreen.runTask(
        {
          eyebrow: nextWave === 2 ? 'BOSS ENCOUNTER APPROACHING' : `WAVE ${gameState.wave} CLEARED`,
          title: `WAVE ${nextWave} · ${bossName}`,
          status: `Loading Wave ${nextWave} legion, arena expansion & shaders...`,
          progress: 18,
          theme: isHighlands ? 'emerald' : 'gold',
          minDurationMs: 420,
        },
        async (update) => {
          gameState.wave = nextWave;
          const loaded = await loadEncounterScene({ targetWave: nextWave, update, startPct: 44 });
          expanded = loaded.expanded;
          lastTime = performance.now();
          resumeIfNoModalOpen();
        }
      );

      if (expanded) {
        audio.playArenaExpand();
        camState.shake = Math.max(camState.shake, 0.28);
        const newRadius = Math.round(arena.getWaveRadius(gameState.wave));
        hud.logCombatEvent(
          `⛩ Arena Expanded! New ground revealed (Radius ${newRadius}m)`,
          'special'
        );
      }

      waveCombatSec = 0;
      notifyAchievements(runRecords.recordWaveReached(gameState.wave, mapId));
      scheduleNextWavePreload(gameState.wave + 1);
      const realmLabel = WORLD_MAPS[arena.getWorldMap()].expansion;
      const msg = isPlayerInSafeArea()
        ? `Wave ${gameState.wave} active · Leave the ward to fight`
        : `WAVE ${gameState.wave} — ${realmLabel} · ${bossName}`;
      hud.showBanner(msg);
      hud.logCombatEvent(`Wave ${gameState.wave} started · ${bossName}`, 'system');
    } finally {
      transitionInFlight = false;
      lastTime = performance.now();
    }
  }

  async function resetCurrentWaveAtSafeArea() {
    if (transitionInFlight || gameState.practiceMode || gameState.dead || encounters.open) return;
    transitionInFlight = true;
    cancelNextWavePreload();
    gameState.paused = true;
    const isHighlands = arena.getWorldMap() === 'highlands';

    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'BONFIRE WARD',
          title: `RESETTING WAVE ${gameState.wave}`,
          status: `Reloading Wave ${gameState.wave} enemies & compiling shaders...`,
          progress: 24,
          theme: isHighlands ? 'emerald' : 'gold',
          minDurationMs: 320,
        },
        async (update) => {
          await loadEncounterScene({ targetWave: gameState.wave, update, startPct: 48 });
          lastTime = performance.now();
          resumeIfNoModalOpen();
        }
      );

      scheduleNextWavePreload(gameState.wave + 1);
      audio.playSafeAreaReset();
      hud.showBanner(`BONFIRE SAFE AREA — WAVE ${gameState.wave} RESET`, 2400);
      hud.logCombatEvent(
        `✦ Entered Bonfire Safe Area — Wave ${gameState.wave} reset`,
        'special'
      );
    } finally {
      transitionInFlight = false;
      lastTime = performance.now();
    }
  }

  async function resetRun() {
    if (transitionInFlight) return;
    transitionInFlight = true;
    cancelNextWavePreload();
    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'BONFIRE RESPAWN',
          title: 'REKINDLING THE BONFIRE',
          status: 'Restoring Husar knight & preparing the realm...',
          progress: 24,
          theme: 'gold',
          minDurationMs: 380,
        },
        async (update) => {
          gameState.dead = false;
          gameState.paused = true;
          gameState.practiceMode = false;
          initializeRun();

          player.pos.set(0, 0, -3.2);
          player.facingYaw = 0;
          player.hp = player.maxHp;
          player.soul = soulEchoState.active ? 15 : 40;
          player.stamina = player.maxStamina;
          player.speedBuffTimer = 0;
          player.defenseBuffTimer = 0;
          player.isRolling = false;
          player.rollLocalFwd = 1;
          player.rollLocalRight = 0;
          player.postRollTimer = 0;
          player.isAttacking = false;
          player.isChargingHeavy = false;
          player.heavyChargeTimer = 0;
          player.heavyChargeComboBoost = false;
          player.heavyPulseStage = 0;
          player.activeSpecialStrike = null;
          player.staminaRegenDelay = 0;
          player.didHeavySlamVfx = false;
          player.heavyHitCountThisSwing = 0;
          player.isSpecial = false;
          player.isBlocking = false;
          player.wasBlocking = false;
          player.comboStep = 0;
          player.lightComboHits = 0;
          player.comboWindowTimer = 0;
          player.bufferedAttack = false;
          player.hurtTimer = 0;
          player.hazardCooldown = 0;
          player.soulShatterTimer = 0;
          player.estusCharges = player.maxEstus;
          player.isDrinkingEstus = false;
          player.drinkTimer = 0;
          player.didEstusHeal = false;
          player.isResting = false;
          player.restTimer = 0;
          player.wasInSafeArea = true;
          arena.setSafeAreaActive(true);
          hud.updateSafeAreaBadge(true);
          hud.updatePracticeHud({ active: false });
          syncEquipmentStatsAndVisuals();

          camState.yaw = Math.PI;
          camState.pitch = startingPitch();
          chromaticPass.uniforms.uIntensity.value = 0;
          parryImpactPass.uniforms.uIntensity.value = 0;
          parryImpactTimer = 0;
          parrySlowMoTimer = 0;

          hud.setDeathVisible(false);
          await loadEncounterScene({ targetWave: 1, update, startPct: 52 });
          lastTime = performance.now();
          resumeIfNoModalOpen();
        }
      );
      scheduleNextWavePreload(gameState.wave + 1);
      if (soulEchoState.active) {
        hud.showBanner('RISEN AT BONFIRE — RETRIEVE YOUR SOUL ECHO');
        hud.logCombatEvent('Risen at Bonfire · Seek your Soul Echo!', 'special');
      } else {
        showRunBanner();
        hud.logCombatEvent('Risen at the Bonfire', 'system');
      }
    } finally {
      transitionInFlight = false;
      lastTime = performance.now();
    }
  }

  async function enterPracticeMode() {
    if (transitionInFlight) return;
    if (gameState.started && !window.confirm('Enter Practice? Leaving Practice will start a new run in the selected mode.')) {
      return;
    }
    hud.setPlayerMenuVisible(false);
    transitionInFlight = true;
    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'TRAINING GROUNDS',
          title: 'ENTERING PRACTICE ARENA',
          status: 'Preparing sparring targets & resetting combat drills...',
          progress: 26,
          theme: 'emerald',
          minDurationMs: 360,
        },
        async (update) => {
          if (!vfxPreloader.isCompleted()) {
            await vfxPreloader.run((status) => {
              lastPreloaderStatus = status;
              hud.updatePreloader(status);
            });
          }
          cancelNextWavePreload();
          gameState.practiceMode = true;
          gameState.mode = settings.mode;
          soulEchoMesh.hide();
          soulEchoState.active = false;
          encounters.reset('waves');
          gameState.started = true;
          gameState.dead = false;
          gameState.paused = true;
          preparation.reset();

          player.pos.set(0, 0, 10.6);
          player.facingYaw = 0;
          player.hp = player.maxHp;
          player.soul = player.maxSoul;
          player.stamina = player.maxStamina;
          player.speedBuffTimer = 0;
          player.defenseBuffTimer = 0;
          player.isRolling = false;
          player.postRollTimer = 0;
          player.isAttacking = false;
          player.isChargingHeavy = false;
          player.heavyChargeTimer = 0;
          player.heavyChargeComboBoost = false;
          player.heavyPulseStage = 0;
          player.activeSpecialStrike = null;
          player.staminaRegenDelay = 0;
          player.didHeavySlamVfx = false;
          player.heavyHitCountThisSwing = 0;
          player.isSpecial = false;
          player.isBlocking = false;
          player.wasBlocking = false;
          player.comboStep = 0;
          player.lightComboHits = 0;
          player.comboWindowTimer = 0;
          player.bufferedAttack = false;
          player.hurtTimer = 0;
          player.hazardCooldown = 0;
          player.soulShatterTimer = 0;
          player.estusCharges = player.maxEstus;
          player.isDrinkingEstus = false;
          player.drinkTimer = 0;
          player.didEstusHeal = false;
          player.isResting = false;
          player.wasInSafeArea = false;
          clearRoomTargets();
          arena.setSafeAreaActive(false);
          hud.updateSafeAreaBadge(false);

          practiceState.lastHitLabel = '—';
          practiceState.comboDmg = 0;
          practiceState.parries = 0;
          practiceState.comboStepsMask = 0;
          for (const key of Object.keys(practiceState.drills)) {
            practiceState.drills[key] = false;
          }

          camState.yaw = Math.PI;
          camState.pitch = startingPitch();
          chromaticPass.uniforms.uIntensity.value = 0;
          parryImpactPass.uniforms.uIntensity.value = 0;

          update({ progress: 70, status: 'Spawning Practice Dummy & sparring layout...' });
          arena.setWaveExpansion(1);
          arena.setWaveExpansion(2);
          enemyManager.spawnPracticeTargets({
            preset: practiceState.preset,
            aiActive: practiceState.aiActive,
          });
          hud.setWelcomeVisible(false);
          hud.setDeathVisible(false);
          hud.updatePracticeHud({ active: true, ...practiceState });

          renderer.compile(scene, camera);
          composer.render();
          gameState.paused = false;
        }
      );
      hud.showBanner('PRACTICE ARENA — TEST COMBOS, PARRIES & SKILLS [R]', 2600);
      hud.logCombatEvent(
        '✦ Entered Practice Arena · Swap skills with [R] or [1-4], strike with [LMB], cast with [E]',
        'special'
      );
    } finally {
      transitionInFlight = false;
    }
  }

  function exitPracticeMode() {
    if (!gameState.practiceMode) return;
    gameState.practiceMode = false;
    hud.updatePracticeHud({ active: false });
    resetRun();
  }

  function setPracticePreset(preset) {
    const valid = ['cultist', 'elder', ...Object.keys(bosses)].includes(preset) ? preset : 'dummy';
    practiceState.preset = valid;
    if (valid !== 'dummy' && !practiceState.aiActive) {
      practiceState.aiActive = true;
    } else if (valid === 'dummy' && practiceState.aiActive) {
      practiceState.aiActive = false;
    }
    clearRoomTargets();
    enemyManager.spawnPracticeTargets({
      preset: practiceState.preset,
      aiActive: practiceState.aiActive,
    });
    hud.logCombatEvent(
      `✦ Practice Target: ${valid.toUpperCase()} (AI Attacks: ${practiceState.aiActive ? 'ON' : 'OFF'})`,
      'system'
    );
  }

  function togglePracticeAi() {
    practiceState.aiActive = !practiceState.aiActive;
    enemyManager.setPracticeAiActive(practiceState.aiActive);
    hud.logCombatEvent(
      `✦ Practice Enemy AI: ${practiceState.aiActive ? 'ACTIVE (Sparring)' : 'PASSIVE'}`,
      'system'
    );
  }

  function togglePracticeInf() {
    practiceState.infResources = !practiceState.infResources;
    hud.logCombatEvent(
      `✦ Infinite Soul & Stamina: ${practiceState.infResources ? 'ON' : 'OFF'}`,
      'system'
    );
  }

  function resetPracticeTargets() {
    clearRoomTargets();
    enemyManager.spawnPracticeTargets({
      preset: practiceState.preset,
      aiActive: practiceState.aiActive,
    });
    practiceState.comboDmg = 0;
    practiceState.lastHitLabel = '—';
    hud.logCombatEvent('↺ Practice targets reset', 'system');
  }

  function refillPracticeVitals() {
    player.hp = player.maxHp;
    player.soul = player.maxSoul;
    player.stamina = player.maxStamina;
    player.estusCharges = player.maxEstus;
    enemyManager.refillPracticeTargets();
    triggerKnightShockwave(0x5ef7b8, 0.36, false);
    hud.logCombatEvent('✦ Vitals, Soul, Estus & Targets refilled', 'special');
  }

  // -------------------------------------------------------------------------
  // 5. INPUT HANDLING (WASD, SPACE, L-SHIFT/RMB, R-SHIFT/LMB, E, Q)
  // -------------------------------------------------------------------------
  const keys = new Set();
  let mouseRightDown = false;
  let heavyMouseDown = false;

  function triggerMainAttack() {
    if (gameState.paused || gameState.dead || player.isSpecial || player.isDrinkingEstus || player.isChargingHeavy) return;

    if (
      (player.isRolling && player.rollTimer / player.rollDuration >= 0.34) ||
      (!player.isRolling && !player.isAttacking && player.postRollTimer > 0)
    ) {
      triggerDashStrike();
      return;
    }

    if (player.isRolling) return;

    if (player.isAttacking) {
      // Buffer next strike in 5-hit combo if pressed during back half of swing
      if (player.attackTimer / player.attackDuration >= 0.38) {
        player.bufferedAttack = true;
      }
      return;
    }

    startNextComboStrike();
  }

  function startNextComboStrike() {
    // Advance combo if within window, otherwise reset back to Strike 1!
    const nextStep =
      player.comboWindowTimer > 0 && player.comboStep > 0
        ? (player.comboStep % COMBO_STRIKES.length) + 1
        : 1;

    const strike = COMBO_STRIKES[nextStep - 1];
    player.isAttacking = true;
    player.activeSpecialStrike = null;
    player.isBlocking = false;
    player.comboStep = nextStep;
    if (nextStep >= 3) {
      player.lightComboHits = 0;
    }
    if (nextStep === 1) {
      practiceState.comboDmg = 0;
    }
    player.attackTimer = 0;
    const speedAtkMult =
      player.speedBuffTimer > 0
        ? speedStatsForGear.atkMult
        : 1.0;
    player.attackDuration = strike.duration / speedAtkMult;
    player.hitEnemiesThisSwing.clear();
    player.didHeavySlamVfx = false;
    player.heavyHitCountThisSwing = 0;
    player.comboWindowTimer = 0;
    player.bufferedAttack = false;

    // Auto-orient toward locked enemy or nearest enemy in front when swinging
    const target =
      camState.lockedEnemy && camState.lockedEnemy.state !== 'dead'
        ? camState.lockedEnemy
        : findNearestEnemy(4.8);
    if (target) {
      player.facingYaw = Math.atan2(
        target.root.position.x - player.pos.x,
        target.root.position.z - player.pos.z
      );
    }

    player.attackSound = attackSound(strike, player.attackDuration);
  }

  function triggerDashStrike() {
    if (gameState.paused || gameState.dead || player.isSpecial || player.isDrinkingEstus || player.isChargingHeavy) {
      return;
    }
    if (player.isRolling && player.rollTimer / player.rollDuration < 0.3) return;
    if (player.isAttacking && player.attackTimer / player.attackDuration < 0.5) return;

    const dashStrike = SPECIAL_STRIKES.dash;
    if (!(gameState.practiceMode && practiceState.infResources)) {
      if (player.stamina < 6) {
        camState.shake = Math.max(camState.shake, 0.22);
        hud.triggerStaminaDepletedFlash();
        audio.playStaminaDepleted();
        return;
      }
      player.stamina = Math.max(0, player.stamina - dashStrike.staminaCost);
    }

    player.isRolling = false;
    player.postRollTimer = 0;
    player.isAttacking = true;
    player.activeSpecialStrike = dashStrike;
    player.isBlocking = false;
    player.comboStep = 1;
    player.lightComboHits = 0;
    player.attackTimer = 0;
    const speedAtkMult =
      player.speedBuffTimer > 0
        ? speedStatsForGear.atkMult
        : 1.0;
    player.attackDuration = dashStrike.duration / speedAtkMult;
    player.hitEnemiesThisSwing.clear();
    player.comboWindowTimer = 0;
    player.bufferedAttack = false;

    const target =
      camState.lockedEnemy && camState.lockedEnemy.state !== 'dead'
        ? camState.lockedEnemy
        : findNearestEnemy(5.6);
    if (target) {
      player.facingYaw = Math.atan2(
        target.root.position.x - player.pos.x,
        target.root.position.z - player.pos.z
      );
    }

    player.attackSound = attackSound(dashStrike, player.attackDuration, true);
    spawnSparks(new THREE.Vector3(player.pos.x, 0.9, player.pos.z), 0xffe082, 12);
  }

  function startHeavyCharge() {
    if (gameState.paused || gameState.dead || player.isRolling || player.isSpecial || player.isDrinkingEstus || player.isChargingHeavy) {
      return;
    }
    const canComboLink =
      player.comboWindowTimer > 0 ||
      (player.isAttacking && player.attackTimer / player.attackDuration >= 0.42);
    if (player.isAttacking && !canComboLink) {
      return;
    }
    if (!(gameState.practiceMode && practiceState.infResources) && player.stamina < 10) {
      camState.shake = Math.max(camState.shake, 0.2);
      hud.triggerStaminaDepletedFlash();
      audio.playStaminaDepleted();
      return;
    }

    player.isAttacking = false;
    player.activeSpecialStrike = null;
    player.isBlocking = false;
    player.bufferedAttack = false;
    player.isChargingHeavy = true;
    player.heavyChargeTimer = 0;
    player.heavyChargeComboBoost = canComboLink;
    player.heavyPulseStage = 0;
    player.comboWindowTimer = 0;

    const target =
      camState.lockedEnemy && camState.lockedEnemy.state !== 'dead'
        ? camState.lockedEnemy
        : findNearestEnemy(5.2);
    if (target) {
      player.facingYaw = Math.atan2(
        target.root.position.x - player.pos.x,
        target.root.position.z - player.pos.z
      );
    }

    audio.playHeavyChargePulse(0);
  }

  function releaseHeavyCharge({ exhausted = false } = {}) {
    if (!player.isChargingHeavy) return;
    if (gameState.paused || gameState.dead) {
      player.isChargingHeavy = false;
      player.heavyChargeTimer = 0;
      player.heavyChargeComboBoost = false;
      player.heavyPulseStage = 0;
      return;
    }

    const chargeRatio = Math.max(0, Math.min(1, player.heavyChargeTimer / player.heavyChargeDuration));
    const comboBoost = player.heavyChargeComboBoost;
    const isSunder = chargeRatio >= HEAVY_SUNDER_THRESHOLD;
    const baseStrike = isSunder ? SPECIAL_STRIKES.heavySunder : SPECIAL_STRIKES.heavyCleave;
    const releaseStats = computeHeavyReleaseStats(chargeRatio, baseStrike, {
      exhausted,
      comboBoost,
    });
    const scaledStrike = releaseStats.strike;

    player.isChargingHeavy = false;
    player.heavyChargeTimer = 0;
    player.heavyChargeComboBoost = false;
    player.heavyPulseStage = 0;

    if (!(gameState.practiceMode && practiceState.infResources)) {
      player.stamina = Math.max(0, player.stamina - releaseStats.releaseStaminaCost);
      player.staminaRegenDelay = Math.max(player.staminaRegenDelay, releaseStats.regenDelay);
      if (exhausted) {
        hud.triggerStaminaDepletedFlash();
        hud.logCombatEvent(
          isSunder
            ? '⚠ Exhausted Sunder Slam — stamina recovery delayed!'
            : '⚠ Stamina depleted — fatigued heavy cleave!',
          'system'
        );
      }
    }

    player.isAttacking = true;
    player.activeSpecialStrike = scaledStrike;
    player.isBlocking = false;
    player.comboStep = baseStrike.step;
    player.lightComboHits = 0;
    player.attackTimer = 0;
    const speedAtkMult =
      player.speedBuffTimer > 0
        ? speedStatsForGear.atkMult
        : 1.0;
    player.attackDuration = (baseStrike.duration * (exhausted ? 1.08 : 1.0)) / speedAtkMult;
    player.hitEnemiesThisSwing.clear();
    player.didHeavySlamVfx = false;
    player.heavyHitCountThisSwing = 0;
    player.comboWindowTimer = 0;
    player.bufferedAttack = false;

    const target =
      camState.lockedEnemy && camState.lockedEnemy.state !== 'dead'
        ? camState.lockedEnemy
        : findNearestEnemy(5.4);
    if (target) {
      player.facingYaw = Math.atan2(
        target.root.position.x - player.pos.x,
        target.root.position.z - player.pos.z
      );
    }

    player.attackSound = attackSound(scaledStrike, player.attackDuration);
    if (isSunder) {
      triggerCombatImpact({
        shake: exhausted ? 0.16 : 0.12,
        shakeVertical: 0.14,
        shakeRoll: exhausted ? 0.018 : 0.01,
        fov: 0.9,
        rumbleStrong: 0.3,
        rumbleWeak: 0.18,
        rumbleMs: 80,
      });
      spawnSparks(new THREE.Vector3(player.pos.x, 1.05, player.pos.z), 0xff7a2e, 14);
    } else if (exhausted) {
      triggerCombatImpact({
        shake: 0.11,
        shakeRoll: 0.014,
        rumbleWeak: 0.16,
        rumbleMs: 65,
      });
    }
  }

  function updateLocalRollAxes() {
    const fwdX = Math.sin(player.facingYaw);
    const fwdZ = Math.cos(player.facingYaw);
    // Knight local right axis in world XZ: cross((fwdX,0,fwdZ), (0,1,0)) = (-fwdZ, 0, fwdX)
    const rightX = -fwdZ;
    const rightZ = fwdX;
    player.rollLocalFwd = player.rollDir.x * fwdX + player.rollDir.z * fwdZ;
    player.rollLocalRight = player.rollDir.x * rightX + player.rollDir.z * rightZ;
  }

  function triggerRoll() {
    if (gameState.paused || gameState.dead || player.isRolling || player.isSpecial || player.isDrinkingEstus) return;
    if (player.stamina < ROLL_MIN_STAMINA) {
      camState.shake = Math.max(camState.shake, 0.24);
      hud.triggerStaminaDepletedFlash();
      audio.playStaminaDepleted();
      return;
    }

    player.stamina = Math.max(0, player.stamina - ROLL_STAMINA_COST);
    player.isRolling = true;
    player.rollTimer = 0;
    player.postRollTimer = 0;
    player.isAttacking = false;
    player.isChargingHeavy = false;
    player.heavyChargeTimer = 0;
    player.activeSpecialStrike = null;
    player.isBlocking = false;
    player.bufferedAttack = false;
    player.comboStep = 0;
    player.comboWindowTimer = 0;
    player.lightComboHits = 0;

    // 8-directional roll based on WASD camera-relative input
    const moveDir = computeEightWayMoveVector();
    if (moveDir.lengthSq() > 0.01) {
      player.rollDir.copy(moveDir).normalize();
      if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
        player.facingYaw = Math.atan2(
          camState.lockedEnemy.root.position.x - player.pos.x,
          camState.lockedEnemy.root.position.z - player.pos.z
        );
      } else {
        player.facingYaw = Math.atan2(player.rollDir.x, player.rollDir.z);
      }
    } else {
      player.rollDir.set(Math.sin(player.facingYaw), 0, Math.cos(player.facingYaw));
    }
    updateLocalRollAxes();

    audio.playRoll(player.speedBuffTimer > 0 ? speedStatsForGear.rollMult : 1);
    spawnSparks(new THREE.Vector3(player.pos.x, 0.2, player.pos.z), 0xaa9988, 10);
    markPracticeDrill('roll');
  }

  function triggerEstusFlask() {
    if (
      gameState.paused ||
      gameState.dead ||
      player.isRolling ||
      player.isAttacking ||
      player.isChargingHeavy ||
      player.isSpecial ||
      player.isResting ||
      player.isDrinkingEstus
    ) {
      return;
    }
    if (player.estusCharges <= 0) {
      audio.playStaminaDepleted();
      hud.triggerEstusEmptyFlash();
      hud.logCombatEvent('⚗ Estus Flask empty — rest at the Bonfire to refill', 'system');
      return;
    }
    if (player.hp >= player.maxHp) {
      hud.logCombatEvent('⚗ Vitality is already full', 'system');
      return;
    }
    if (!(gameState.practiceMode && practiceState.infResources)) {
      player.estusCharges = Math.max(0, player.estusCharges - 1);
    }
    player.isDrinkingEstus = true;
    player.drinkTimer = 0;
    player.didEstusHeal = false;
    player.isBlocking = false;
    audio.playEstusDrink();
  }

  function triggerSoulSpecial() {
    if (gameState.paused || gameState.dead || player.isDrinkingEstus || player.isChargingHeavy) return;
    const activeSkill = ACTIVE_SKILLS[player.activeSkillId] || ACTIVE_SKILLS.offensive;

    if (activeSkill.id === 'speedup') {
      if (player.soul < activeSkill.cost) {
        hud.logCombatEvent(`Need ${activeSkill.cost} Soul for ${activeSkill.name}`, 'system');
        return;
      }
      const speedStats = speedStatsForGear;
      const spdPct = Math.round((speedStats.moveMult - 1) * 100);
      const atkPct = Math.round((speedStats.atkMult - 1) * 100);
      player.soul = Math.max(0, player.soul - activeSkill.cost);
      player.speedBuffTimer = speedStats.duration;
      audio.playSkillBuff('speedup');
      triggerKnightShockwave(0x5ef7b8, 0.48, true);
      spawnSpectralParticles(player.pos, 1.6, 34, 'soul');
      spawnSparks(new THREE.Vector3(player.pos.x, 1.08, player.pos.z), 0x5ef7b8, 16);
      hud.showBanner(`⚡ QUICKSILVER RUSH — +${spdPct}% SPEED & +${atkPct}% ATK CADENCE!`, 1600);
      hud.logCombatEvent(
        `⚡ Quicksilver Rush (+${spdPct}% SPD, +${atkPct}% ATK) active ${speedStats.duration.toFixed(1)}s (-${activeSkill.cost} Soul)`,
        'special'
      );
      markPracticeDrill('speedup');
      return;
    }

    if (activeSkill.id === 'defense') {
      if (player.soul < activeSkill.cost) {
        hud.logCombatEvent(`Need ${activeSkill.cost} Soul for ${activeSkill.name}`, 'system');
        return;
      }
      const defStats = defenseStatsForGear;
      const mitPct = Math.round(defStats.mitigation * 100);
      player.soul = Math.max(0, player.soul - activeSkill.cost);
      player.defenseBuffTimer = defStats.duration;
      audio.playSkillBuff('defense');
      triggerKnightShockwave(0xffd25a, 0.5, true);
      spawnSparks(new THREE.Vector3(player.pos.x, 1.12, player.pos.z), 0xffd25a, 18);
      hud.showBanner(`🛡 AEGIS BASTION — -${mitPct}% DAMAGE TAKEN & POISE!`, 1600);
      hud.logCombatEvent(
        `🛡 Aegis Bastion (-${mitPct}% Ward Mitigation) active ${defStats.duration.toFixed(1)}s (-${activeSkill.cost} Soul)`,
        'special'
      );
      markPracticeDrill('defense');
      return;
    }

    if (player.isRolling || player.isAttacking || player.isSpecial) {
      return;
    }
    if (player.soul < activeSkill.cost) {
      hud.logCombatEvent(`Need ${activeSkill.cost} Soul for ${activeSkill.name}`, 'system');
      return;
    }

    const soulRatioBeforeSpend = Math.max(0.2, Math.min(1, player.soul / player.maxSoul));
    player.soul = Math.max(0, player.soul - activeSkill.cost);
    player.isSpecial = true;
    player.specialTimer = 0;
    player.didSpecialHit = false;
    player.specialSkillCast = activeSkill.id;
    player.isBlocking = false;
    player.comboStep = 0;
    player.activeSpecialStrike = null;
    player.lightComboHits = 0;
    player.comboWindowTimer = 0;

    const target =
      camState.lockedEnemy && camState.lockedEnemy.state !== 'dead'
        ? camState.lockedEnemy
        : findNearestEnemy(activeSkill.id === 'lance' ? 8.0 : 6.0);
    if (target) {
      player.facingYaw = Math.atan2(
        target.root.position.x - player.pos.x,
        target.root.position.z - player.pos.z
      );
    }

    if (activeSkill.id === 'lance') {
      audio.playSoulLance();
      knight.triggerSoulConsumption(player.specialDuration);
      hud.triggerSoulConsumptionParticles(
        (outVec) => knight.getBladeWorldPosition(outVec),
        camera,
        soulRatioBeforeSpend
      );
      spawnSparks(new THREE.Vector3(player.pos.x, 1.15, player.pos.z), 0x38f2d8, 16);
      markPracticeDrill('lance');
    } else {
      audio.playSoulSpecial();
      knight.triggerSoulConsumption(player.specialDuration);
      hud.triggerSoulConsumptionParticles(
        (outVec) => knight.getBladeWorldPosition(outVec),
        camera,
        soulRatioBeforeSpend
      );
      spawnSparks(new THREE.Vector3(player.pos.x, 1.15, player.pos.z), 0x62e8ff, 14);
      markPracticeDrill('offensive');
    }
  }

  function isPlayerInBonfireZone() {
    const dx = player.pos.x - arena.bonfirePos.x;
    const dz = player.pos.z - arena.bonfirePos.z;
    return dx * dx + dz * dz <= arena.bonfireRestRadius * arena.bonfireRestRadius;
  }

  function isPlayerInSafeArea() {
    const dx = player.pos.x - arena.safeAreaPos.x;
    const dz = player.pos.z - arena.safeAreaPos.z;
    const r = arena.safeAreaRadius || 9.0;
    return dx * dx + dz * dz <= r * r;
  }

  function triggerBonfireRest() {
    if (gameState.paused || gameState.dead || player.isRolling || player.isAttacking || player.isSpecial || player.isResting) {
      return;
    }
    if (!isPlayerInBonfireZone()) return;

    player.isResting = true;
    player.restTimer = 0;
    player.isBlocking = false;
    player.facingYaw = Math.atan2(
      arena.bonfirePos.x - player.pos.x,
      arena.bonfirePos.z - player.pos.z
    );
    audio.playBonfireRest();
    spawnSparks(new THREE.Vector3(arena.bonfirePos.x, 0.55, arena.bonfirePos.z), 0xffb84d, 16);
  }

  function isPlayerNearSoulEcho() {
    if (!soulEchoState.active) return false;
    const dx = player.pos.x - soulEchoState.x;
    const dz = player.pos.z - soulEchoState.z;
    return dx * dx + dz * dz <= SOUL_ECHO_INTERACT_RADIUS * SOUL_ECHO_INTERACT_RADIUS;
  }

  function triggerRetrieveSoulEcho() {
    if (gameState.paused || gameState.dead || !soulEchoState.active) return;
    if (!isPlayerNearSoulEcho()) return;

    const restoredSoul = soulEchoState.soul;
    const restoredKills = soulEchoState.kills;
    const restoredWave = soulEchoState.wave;

    player.soul = Math.min(player.maxSoul, player.soul + restoredSoul);
    player.hp = Math.min(player.maxHp, player.hp + 30);
    player.stamina = player.maxStamina;
    gameState.kills += restoredKills;

    const echoPos = new THREE.Vector3(soulEchoState.x, 0.9, soulEchoState.z);
    clearSoulEcho();
    hud.updateSoulEchoPrompt({ visible: false });

    audio.playSoulEchoRetrieve();
    knight.triggerShockwave(0x58ecff, 0.52, true);
    spawnSpectralParticles(echoPos, 2.2, 65, 'soul');
    spawnSparks(echoPos, 0x72f2ff, 26);

    if (!encounters.open && restoredWave > gameState.wave) {
      gameState.wave = restoredWave;
      waveCombatSec = 0;
      preparation.reset();
      clearRoomTargets();
      const expanded = arena.setWaveExpansion(gameState.wave);
      if (expanded) {
        audio.playArenaExpand();
        camState.shake = Math.max(camState.shake, 0.24);
      }
      enemyManager.spawnWave(gameState.wave);
      scheduleNextWavePreload(gameState.wave + 1);
      hud.showBanner(`SOUL ECHO RETRIEVED · WAVE ${gameState.wave} RESTORED`, 2800);
    } else {
      hud.showBanner('SOUL ECHO RETRIEVED', 2400);
    }

    const waveMsg = !encounters.open && restoredWave > 1 ? `, Wave ${restoredWave}` : '';
    hud.logCombatEvent(
      `✧ Soul Echo Retrieved! (+${restoredSoul} Soul, +${restoredKills} Slain${waveMsg})`,
      'special'
    );
  }

  function toggleLockOn() {
    if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
      camState.lockedEnemy = null;
      return;
    }
    const target = findNearestEnemy(18.0);
    camState.lockedEnemy = target;
    if (target) {
      audio.playLockOn();
    }
  }

  function findNearestEnemy(maxRange) {
    let best = null;
    let bestDistSq = maxRange * maxRange;
    for (const e of enemyManager.getAliveEnemies()) {
      const dx = e.root.position.x - player.pos.x;
      const dz = e.root.position.z - player.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }

  window.addEventListener('keydown', (e) => {
    if (e.isTrusted) gamepad.markKeyboardUsed();
    const tag = e.target?.tagName;
    const isTypingInField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const welcomeVisible = !document
      .getElementById('welcome-dialog-overlay')
      ?.classList.contains('hidden');

    if (transitionInFlight) return;
    if (e.code === 'Escape') {
      if (modelEditor?.isOpen()) {
        modelEditor.close();
        return;
      }
      if (hud.isSettingsModalOpen()) {
        hud.setSettingsModalVisible(false);
        resumeIfNoModalOpen();
        return;
      }
      if (hud.isSanctuaryModalOpen()) {
        hud.setSanctuaryModalVisible(false);
        return;
      }
      if (hud.isDeathSummaryModalOpen()) {
        hud.setDeathSummaryModalVisible(false);
        resumeIfNoModalOpen();
        return;
      }
      if (hud.isAssetModalOpen()) {
        hud.setAssetModalVisible(false);
        resumeIfNoModalOpen();
        return;
      }
      if (hud.isPlayerMenuOpen()) {
        hud.backFromPlayerMenu();
        return;
      }
      if (!gameState.dead && gameState.started) {
        if (welcomeVisible) {
          startOrResumeGame();
        } else {
          gameState.paused = true;
          safeExitPointerLock();
          hud.setPlayerMenuVisible(true, 'menu');
        }
        return;
      }
    }

    if (modelEditor?.isOpen() || isTypingInField) {
      return;
    }

    if (e.code === 'Enter') {
      const targetBtn = e.target?.closest?.(
        'button, a, input, select, textarea, summary, [role="button"], [role="tab"]'
      );
      if (targetBtn) {
        return;
      }
      if (
        hud.isDeathSummaryModalOpen() ||
        hud.isAssetModalOpen() ||
        hud.isSanctuaryModalOpen() ||
        hud.isPlayerMenuOpen() ||
        hud.isSettingsModalOpen() ||
        modelEditor?.isOpen()
      ) {
        return;
      }
      if (gameState.dead) {
        e.preventDefault();
        audio.unlock();
        resetRun();
        return;
      }
      if (welcomeVisible || gameState.paused) {
        e.preventDefault();
        audio.unlock();
        startOrResumeGame();
        return;
      }
    }

    const playerMenuHotkeyMap = {
      KeyC: 'stats',
      KeyI: 'items',
      KeyK: 'skills',
      KeyJ: 'quests',
      KeyL: 'records',
    };
    const requestedMenuTab = playerMenuHotkeyMap[e.code];
    if (requestedMenuTab && !e.repeat && !gameState.dead && !welcomeVisible) {
      if (
        !hud.isAssetModalOpen() &&
        !hud.isDeathSummaryModalOpen() &&
        !hud.isSanctuaryModalOpen() &&
        !hud.isSettingsModalOpen() &&
        !modelEditor?.isOpen()
      ) {
        e.preventDefault();
        if (hud.isPlayerMenuOpen() && hud.getActivePlayerMenuTab() === requestedMenuTab) {
          hud.backFromPlayerMenu();
        } else {
          gameState.paused = true;
          safeExitPointerLock();
          hud.setPlayerMenuVisible(true, requestedMenuTab);
        }
        return;
      }
    }

    if (!e.repeat && hud.isPlayerMenuOpen() && hud.getActivePlayerMenuTab() === 'skills' &&
        /^Digit[1-4]$/.test(e.code)) {
      hud.selectMenuSkill(Number(e.code.at(-1)));
      return;
    }
    if (!e.repeat && preparation.active && !gameState.paused) {
      if (e.code === 'KeyB') return returnToBonfire();
      if (e.code === 'KeyN') return advanceToNextWave();
    }

    if (e.code === 'KeyM') {
      const next = audio.setMuted(!audio.isMuted());
      settings.audioEnabled = !next;
      saveGameSettings(settings);
      hud.syncSettingsUi(getSettingsState());
      return;
    }

    keys.add(e.code);

    if (gameState.paused || gameState.dead) return;
    audio.unlock();

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) triggerRoll();
    } else if (e.code === 'ShiftRight') {
      e.preventDefault();
      if (!e.repeat) triggerMainAttack();
    } else if (e.code === 'KeyV') {
      if (!e.repeat) startHeavyCharge();
    } else if (e.code === 'KeyG') {
      if (!e.repeat) triggerDashStrike();
    } else if (e.code === 'KeyE') {
      if (!e.repeat) triggerSoulSpecial();
    } else if (e.code === 'KeyH') {
      if (!e.repeat) triggerEstusFlask();
    } else if (e.code === 'KeyR') {
      if (!e.repeat) cycleActiveSkill();
    } else if (e.code === 'Digit1') {
      if (!e.repeat) selectActiveSkill('offensive');
    } else if (e.code === 'Digit2') {
      if (!e.repeat) selectActiveSkill('speedup');
    } else if (e.code === 'Digit3') {
      if (!e.repeat) selectActiveSkill('defense');
    } else if (e.code === 'Digit4') {
      if (!e.repeat) selectActiveSkill('lance');
    } else if (e.code === 'KeyF') {
      if (!e.repeat) interact();
    } else if (e.code === 'KeyQ' || e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) toggleLockOn();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyV') {
      releaseHeavyCharge();
    }
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mouseRightDown = false;
    heavyMouseDown = false;
    if (player.isChargingHeavy) releaseHeavyCharge();
  });

  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  renderer.domElement.addEventListener('mousedown', (e) => {
    audio.unlock();
    if (gameState.paused || gameState.dead) return;

    tryRequestPointerLock();

    if ((e.button === 0 && e.shiftKey) || e.button === 1) {
      // Shift+LMB or Middle Click Hold -> Heavy Charged Attack
      e.preventDefault();
      heavyMouseDown = true;
      startHeavyCharge();
    } else if (e.button === 0) {
      // Left Mouse Button -> Main Attack / 5-Hit Combo / Dash-Strike Opener
      triggerMainAttack();
    } else if (e.button === 2) {
      // Right Mouse Button Hold -> Shield Block
      mouseRightDown = true;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) {
      mouseRightDown = false;
    }
    if ((e.button === 0 || e.button === 1) && heavyMouseDown) {
      heavyMouseDown = false;
      releaseHeavyCharge();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (gameState.paused || gameState.dead) return;
    if (document.pointerLockElement === renderer.domElement) {
      camState.yaw -= e.movementX * 0.0026;
      camState.pitch = THREE.MathUtils.clamp(
        camState.pitch + e.movementY * 0.0021,
        0.08,
        0.92
      );
    }
  });

  document.addEventListener('pointerlockchange', () => {
    const isLocked = document.pointerLockElement === renderer.domElement;
    if (!isLocked) {
      lastPointerLockExitMs = performance.now();
    }
    hud.onPointerLockChange(isLocked);
  });

  document.addEventListener('pointerlockerror', () => {
    lastPointerLockExitMs = performance.now();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    redrawPending = true;
  });

  // -------------------------------------------------------------------------
  // 6. MOVEMENT & COMBAT RESOLUTION
  // -------------------------------------------------------------------------
  const tmpCamFwd = new THREE.Vector3();
  const tmpCamRight = new THREE.Vector3();
  const tmpDesiredMove = new THREE.Vector3();
  const tmpUp = new THREE.Vector3(0, 1, 0);

  function computeEightWayMoveVector() {
    const kbFwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const kbRight = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const gpFwd = gamepadState.connected ? gamepadState.moveY : 0;
    const gpRight = gamepadState.connected ? gamepadState.moveX : 0;
    const fwdInput = kbFwd !== 0 ? kbFwd : gpFwd;
    const rightInput = kbRight !== 0 ? kbRight : gpRight;
    tmpDesiredMove.set(0, 0, 0);
    if (Math.abs(fwdInput) < 0.01 && Math.abs(rightInput) < 0.01) {
      return tmpDesiredMove;
    }
    tmpCamFwd.set(-Math.sin(camState.yaw), 0, -Math.cos(camState.yaw)).normalize();
    tmpCamRight.crossVectors(tmpCamFwd, tmpUp).normalize();
    tmpDesiredMove.addScaledVector(tmpCamFwd, fwdInput);
    tmpDesiredMove.addScaledVector(tmpCamRight, rightInput);
    if (tmpDesiredMove.lengthSq() > 1.0) {
      tmpDesiredMove.normalize();
    }
    return tmpDesiredMove;
  }

  function computeDesiredMoveVector() {
    return computeEightWayMoveVector();
  }

  function handleEnemyStrikePlayer(enemy) {
    const safeBlocked = !gameState.practiceMode && isPlayerInSafeArea();
    if (gameState.dead || gameState.paused || safeBlocked) return;

    // Invulnerability frames during first 78% of dodge roll!
    if (player.isRolling && player.rollTimer / player.rollDuration <= 0.78) {
      hud.logCombatEvent(`💨 Dodged ${enemy.name}`, 'blocked');
      markPracticeDrill('roll');
      return;
    }

    const rawDamage = enemy.attackDamage;
    const defenseBuffActive = player.defenseBuffTimer > 0;
    const defStats = defenseBuffActive ? defenseStatsForGear : null;
    const armorMit = derivedStats.armorReduction || 0;
    const aegisMit = defStats ? defStats.mitigation : 0;
    const combinedFactor = incomingFactor(armorMit, aegisMit);
    const mitigatedIncoming = Math.max(1, Math.round(rawDamage * combinedFactor));

    // Check Shield Block & Precise Parry Timing Window (Left Shift or Right Mouse Button)
    if (player.isBlocking) {
      const heldDuration = elapsed - player.blockStartTime;
      const isParry = heldDuration <= PARRY_WINDOW_SEC;

      if (isParry) {
        audio.playParryClang(rawDamage);
        if (!gameState.practiceMode) {
          notifyAchievements(runRecords.recordParry({ wave: gameState.wave }));
        }
        const parrySoul = grantSoulAndCurrency({ meterBase: 20, purseBonus: 6 });
        triggerCombatImpact({
          hitstop: 0.048,
          shake: 0.19,
          fov: 1.2,
          rumbleStrong: 0.55,
          rumbleWeak: 0.35,
          rumbleMs: 115,
        });
        triggerKnightShockwave(0xffe066, 0.38, false, { priority: true });

        // Compute clash point between player guard and enemy strike for radial parry impact
        parryImpactWorldPos
          .set(player.pos.x, 1.24, player.pos.z)
          .lerp(
            tmpParryEnemyPos.set(
              enemy.root.position.x,
              1.18 * (enemy.scale || 1),
              enemy.root.position.z
            ),
            0.36
          );
        parryImpactTimer = parryImpactDuration;
        parrySlowMoTimer = parrySlowMoDuration;

        spawnSparks(parryImpactWorldPos, 0xfff0a0, 34, { priority: true });
        hud.triggerParryImpactBurst(parryImpactWorldPos, camera);
        // Stagger attacker on parry
        const pushDir = new THREE.Vector3(
          enemy.root.position.x - player.pos.x,
          0,
          enemy.root.position.z - player.pos.z
        ).normalize();
        enemyManager.applyDamage(enemy, 0, pushDir, 1.55);
        hud.showBanner('PARRY!', 780);
        hud.logCombatEvent(
          `⚔ PARRY CLANG! ${enemy.name} staggered (+${parrySoul.meterGain} Soul)`,
          'parry'
        );
        if (gameState.practiceMode) {
          practiceState.parries += 1;
          practiceState.lastHitLabel = 'PARRY!';
          markPracticeDrill('parry');
          markPracticeDrill('block');
        }
        if (enemy.justBecameRiposteVulnerable) {
          enemy.justBecameRiposteVulnerable = false;
          enemy.justStaggered = false;
          audio.playRiposteOpen();
          camState.shake = Math.max(camState.shake, 0.28);
          tmpVfxOrigin.set(enemy.root.position.x, 1.35 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xffe45e, 28, { priority: true });
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        }
        return;
      }

      // Standard Shield Block mitigates 82% incoming damage (after armor & Aegis Bastion)
      const blockedAmt = Math.round(mitigatedIncoming * 0.82);
      const chipDmg = Math.max(1, mitigatedIncoming - blockedAmt);
      const blockStamCost = defenseBuffActive ? DEFENSE_SKILL_BLOCK_STAMINA_COST : 16;
      player.stamina = Math.max(0, player.stamina - blockStamCost);
      hud.showHit('Block', Math.min(player.hp, chipDmg));
      player.hp = Math.max(0, player.hp - chipDmg);
      audio.playBlock(rawDamage);
      triggerCombatImpact({
        hitstop: 0.02,
        shake: 0.075,
        fov: 0.35,
        rumbleStrong: 0.18,
        rumbleWeak: 0.12,
        rumbleMs: 55,
      });
      tmpVfxOrigin.set(player.pos.x, 1.1, player.pos.z);
      spawnSparks(tmpVfxOrigin, defenseBuffActive ? 0xffe284 : 0xffd27a, 12);
      hud.logCombatEvent(
        `🛡 Blocked ${enemy.name} → You -${chipDmg} HP (${blockedAmt} blocked${defenseBuffActive ? ' · AEGIS' : ''})`,
        'blocked'
      );
      markPracticeDrill('block');
    } else {
      // Unblocked incoming hit
      hud.showHit('Hit', Math.min(player.hp, mitigatedIncoming));
      player.hp = Math.max(0, player.hp - mitigatedIncoming);
      player.hurtTimer = defenseBuffActive ? 0.08 : 0.28;
      triggerCombatImpact({
        hitstop: defenseBuffActive ? 0.016 : 0.032,
        shake: defenseBuffActive ? 0.08 : 0.17,
        fov: defenseBuffActive ? 0.4 : 0.9,
        rumbleStrong: defenseBuffActive ? 0.2 : 0.46,
        rumbleWeak: 0.25,
        rumbleMs: 95,
      });
      audio.playPlayerHurt(mitigatedIncoming, { lethal: player.hp <= 0 && !gameState.practiceMode });
      hud.triggerBloodSplatter(Math.min(1.25, 0.75 + mitigatedIncoming / 35));
      tmpVfxOrigin.set(player.pos.x, 1.05, player.pos.z);
      spawnSparks(tmpVfxOrigin, defenseBuffActive ? 0xffd25a : 0xff3b48, 12);
      const aegisPct = defStats ? Math.round(defStats.mitigation * 100) : 0;
      hud.logCombatEvent(
        `🩸 ${enemy.name} → You -${mitigatedIncoming} HP${defenseBuffActive ? ` (AEGIS -${aegisPct}%)` : ''}`,
        'incoming'
      );
    }

    if (player.hp <= 0 && !gameState.dead) {
      if (gameState.practiceMode) {
        player.hp = player.maxHp;
        triggerKnightShockwave(0x5ef7b8, 0.35, false);
        hud.logCombatEvent('✦ Practice Arena: Lethal hit absorbed & HP restored', 'special');
      } else {
        triggerPlayerDeath(enemy.name || 'Hollow Cultist');
      }
    }
  }

  function triggerPlayerDeath(cause = 'Hollow Cultist') {
    if (gameState.dead || gameState.practiceMode) return;
    gameState.dead = true;
    audio.playPlayerDeath();
    preparation.reset();
    player.isDrinkingEstus = false;
    gameState.deaths += 1;
    saveDeathsCount(gameState.deaths);
    deathHistory.unshift({
      mode: gameState.mode,
      wave: gameState.wave,
      kills: gameState.kills,
      cause: String(cause || 'Hollow Cultist'),
      timestamp: Date.now(),
    });
    if (deathHistory.length > MAX_RECENT_DEATHS) {
      deathHistory.length = MAX_RECENT_DEATHS;
    }
    saveDeathHistory(deathHistory);
    notifyAchievements(
      runRecords.recordRunEnd({
        wave: gameState.wave,
        kills: gameState.kills,
        cause: String(cause || 'Hollow Cultist'),
        mapId: arena.getWorldMap(),
      })
    );
    if (hud.isDeathSummaryModalOpen()) {
      hud.renderDeathSummary({ totalDeaths: gameState.deaths, recentDeaths: deathHistory });
    }
    // Keep the echo reachable when the tower locks again on respawn.
    soulEchoState.active = true;
    soulEchoState.x = gate.inside ? 0 : player.pos.x;
    soulEchoState.z = gate.inside ? gate.threshold : player.pos.z;
    soulEchoState.yaw = player.facingYaw;
    soulEchoState.wave = gameState.wave;
    soulEchoState.kills = gameState.kills;
    soulEchoState.soul = Math.max(25, Math.floor(player.soul));
    saveSoulEcho();
    soulEchoMesh.showAt(player.pos, player.facingYaw);
    spawnSpectralParticles(player.pos, 1.4, 38, 'soul');
    hud.logCombatEvent(
      `✧ Soul Echo left behind (${encounters.open ? 'Open World' : 'Wave ' + soulEchoState.wave} · ${soulEchoState.kills} Slain · ${soulEchoState.soul} Soul)`,
      'special'
    );
    hud.updateSoulEchoPrompt({ visible: false });
    hud.setDeathVisible(true, gameState.wave, gameState.kills, gameState.mode);
    safeExitPointerLock();
  }

  function resolveHazardDamage(dt) {
    if (!arena.hazards || arena.hazards.length === 0) return;

    if (player.hazardCooldown > 0) {
      player.hazardCooldown = Math.max(0, player.hazardCooldown - dt);
    }

    const rollProgress = player.isRolling ? player.rollTimer / player.rollDuration : 0;
    const playerHasIFrames = player.isRolling && rollProgress <= 0.72;

    // 1. Check Player walking over hazard zones
    if (
      !gameState.dead &&
      !player.isResting &&
      !isPlayerInSafeArea() &&
      !playerHasIFrames &&
      player.hazardCooldown <= 0
    ) {
      for (const h of arena.hazards) {
        if (h.ringRef && h.ringRef.riseProgress < 0.8) continue;
        const dx = player.pos.x - h.x;
        const dz = player.pos.z - h.z;
        const hitR = h.radius + 0.25;
        if (dx * dx + dz * dz <= hitR * hitR) {
          const isSpikes = h.type === 'spikes';
          const rawHazardDmg = isSpikes ? 16 : 13;
          const aegisMit =
            player.defenseBuffTimer > 0
              ? defenseStatsForGear.mitigation
              : 0;
          const hazardFactor = incomingFactor(derivedStats.hazardResist || 0, aegisMit, true);
          const dmg = Math.max(1, Math.round(rawHazardDmg * hazardFactor));
          player.hazardCooldown = isSpikes ? 0.85 : 0.65;
          hud.showHit('Hazard', Math.min(player.hp, dmg));
          player.hp = Math.max(0, player.hp - dmg);
          player.hurtTimer = player.defenseBuffTimer > 0 ? 0.08 : 0.22;
          camState.shake = Math.max(camState.shake, isSpikes ? 0.2 : 0.14);
          arena.triggerHazardVisual(h);
          audio.playHazardHit(h.type);
          if (player.hp > 0) audio.playPlayerHurt(dmg, { hazard: true });
          hud.triggerBloodSplatter(0.65);
          spawnSparks(
            new THREE.Vector3(player.pos.x, 0.75, player.pos.z),
            isSpikes ? 0xff4b4b : 0xff7b24,
            14
          );
          hud.logCombatEvent(
            isSpikes ? `▲ Spike Trap → You -${dmg} HP` : `🔥 Burning Embers → You -${dmg} HP`,
            'incoming'
          );
          if (player.hp <= 0) {
            if (gameState.practiceMode) {
              player.hp = player.maxHp;
              hud.logCombatEvent('✦ Practice Arena: Hazard fatal hit prevented', 'special');
            } else {
              triggerPlayerDeath(isSpikes ? 'Iron Spike Trap' : 'Burning Embers');
            }
          }
          break;
        }
      }
    }

    // 2. Check Enemies walking over hazard zones
    for (const enemy of enemyManager.getAliveEnemies()) {
      if (enemy.hazardCooldown > 0) continue;
      for (const h of arena.hazards) {
        if (h.ringRef && h.ringRef.riseProgress < 0.8) continue;
        const dx = enemy.root.position.x - h.x;
        const dz = enemy.root.position.z - h.z;
        const hitR = h.radius + enemy.radius * 0.45;
        if (dx * dx + dz * dz <= hitR * hitR) {
          const isSpikes = h.type === 'spikes';
          const dmg = isSpikes ? 22 : 18;
          enemy.hazardCooldown = isSpikes ? 0.85 : 0.7;
          const dist = Math.hypot(dx, dz);
          const knockDir = new THREE.Vector3(
            dist > 0.001 ? dx / dist : 0,
            0,
            dist > 0.001 ? dz / dist : 1
          );
          const dealt = enemyManager.applyDamage(
            enemy,
            dmg,
            knockDir,
            isSpikes ? 0.22 : 0.12,
            isSpikes ? 6 : 3
          );
          arena.triggerHazardVisual(h);
          audio.playHazardHit(h.type);
          tmpVfxOrigin.set(enemy.root.position.x, 0.85 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, isSpikes ? 0xe0e8ff : 0xff7b24, 10);
          hud.logCombatEvent(
            isSpikes
              ? `▲ Spike Trap → ${enemy.name} -${dealt} HP`
              : `🔥 Burning Embers → ${enemy.name} -${dealt} HP`,
            'outgoing'
          );

          if (enemy.justEnteredPhase2) {
            enemy.justEnteredPhase2 = false;
            camState.shake = Math.max(camState.shake, 0.32);
            hud.showBanner(`PHASE II — ${enemy.name.toUpperCase()} UNLEASHED`);
            hud.logCombatEvent(`☠ PHASE II: ${enemy.name} Dark Aura Awakens!`, 'incoming');
            spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss', { priority: true });
          }

          if (enemy.state === 'dead') {
            finishKill(enemy, false);
          }
          break;
        }
      }
    }
  }

  // Melee, both spells and terrain kills share the same loot and record path.
  function finishKill(enemy, shatter) {
    gameState.kills++;
    if (!gameState.practiceMode) {
      notifyAchievements(runRecords.recordKill({
        isBoss: Boolean(enemy.isBoss),
        assetKey: enemy.assetKey,
        wave: encounters.open ? null : gameState.wave,
        mapId: arena.getWorldMap(),
      }));
    }
    const { meterGain, purseGain } = grantSoulAndCurrency(killReward(enemy));
    audio.playEnemyDeath(enemy);
    hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
    if (shatter) triggerSoulShatter(enemy.root.position, enemy.scale, enemy.isBoss);
    if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
    hud.logCombatEvent(`☠ Slain ${enemy.name} (+${meterGain} Soul, +${purseGain} ◈)`, 'system');
    handleEliteOrBossKill(enemy);
    if (enemy.assetKey === 'regent') hud.showBanner('THE HIGH SEAT FALLS', 3600);
    if (encounters.open && !gameState.practiceMode && gate.defeated(enemy)) {
      audio.playTowerUnlock();
      hud.showBanner('THORNWATCH TOWER UNSEALED', 3600);
      hud.logCombatEvent('The guard has fallen. Approach the castle door to enter.', 'special');
    }
  }

  function handleEliteOrBossKill(enemy) {
    if (!enemy || (!enemy.isElite && !enemy.isBoss)) return;
    if (player.estusCharges < player.maxEstus) {
      player.estusCharges += 1;
    }
    if (gameState.practiceMode) {
      hud.logCombatEvent(`✦ ${enemy.name} vanquished (+1 Estus Charge)`, 'special');
      return;
    }
    const drop = armory.grantEliteDrop({
      wave: enemy.level,
      isBoss: Boolean(enemy.isBoss),
      affixId: enemy.eliteAffix || '',
    });
    audio.playEliteDrop();
    syncEquipmentStatsAndVisuals();
    tmpVfxOrigin.set(enemy.root.position.x, 1.35 * enemy.scale, enemy.root.position.z);
    spawnSparks(tmpVfxOrigin, enemy.eliteColorHex || 0xffd25a, 24, { priority: true });
    if (drop?.message) {
      const icon = drop.kind === 'weapon' || drop.kind === 'armor' ? '⚔' : drop.kind === 'temper' ? '✦' : '◈';
      hud.showLoot(enemy.isBoss ? 'Boss spoils' : 'Elite spoils', drop.message);
      hud.logCombatEvent(`${icon} ${enemy.name} dropped: ${drop.message} (+1 Estus)`, 'special');
    }
  }

  function isPlayerBehindEnemy(enemy) {
    const dx = player.pos.x - enemy.root.position.x;
    const dz = player.pos.z - enemy.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) return false;
    const enemyFwdX = Math.sin(enemy.facingYaw);
    const enemyFwdZ = Math.cos(enemy.facingYaw);
    const dotBack = enemyFwdX * (dx / dist) + enemyFwdZ * (dz / dist);
    return dotBack <= -0.42;
  }

  function resolvePlayerStrikeHits(strike) {
    const forwardX = Math.sin(player.facingYaw);
    const forwardZ = Math.cos(player.facingYaw);
    const isHeavyAttack = Boolean(strike.isHeavy) || strike.step >= 3 || strike.stagger >= 0.45;
    const isDashStrike = strike === SPECIAL_STRIKES.dash || strike.name === SPECIAL_STRIKES.dash.name;
    const effectiveRange = strike.range + (derivedStats.reachBonus || 0);

    for (const enemy of enemyManager.getAliveEnemies()) {
      if (player.hitEnemiesThisSwing.has(enemy.id)) continue;

      const dx = enemy.root.position.x - player.pos.x;
      const dz = enemy.root.position.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > effectiveRange + enemy.radius) continue;

      const nx = dist > 0.001 ? dx / dist : forwardX;
      const nz = dist > 0.001 ? dz / dist : forwardZ;
      const dot = forwardX * nx + forwardZ * nz;

      if (dot >= strike.arcDot || dist < 1.2) {
        player.hitEnemiesThisSwing.add(enemy.id);
        const wasStaggered = enemy.state === 'staggered';
        const isRiposte = enemy.riposteVulnerable;
        const isBackstab = !isRiposte && isPlayerBehindEnemy(enemy);
        const isWeaponCrit =
          !isRiposte && !isBackstab && Math.random() < (derivedStats.critBonus || 0);

        const baseScaledDmg = strikePower(strike, derivedStats, isHeavyAttack);
        const isSunderStrike = Boolean(strike.isSunder);
        const staggerShatterMult = isHeavyAttack && wasStaggered && !isRiposte ? 1.25 : 1.0;

        const hitDamage = isRiposte
          ? Math.round(baseScaledDmg * 2.05)
          : isBackstab
            ? Math.round(baseScaledDmg * 1.65 * staggerShatterMult)
            : isWeaponCrit
              ? Math.round(baseScaledDmg * CRITICAL_FACTOR * staggerShatterMult)
              : Math.round(baseScaledDmg * staggerShatterMult);

        const hitStagger =
          (isBackstab ? Math.max(strike.stagger, 0.7) : strike.stagger) *
          (derivedStats.staggerMult || 1.0);
        const hitStaggerTier = strike.staggerTier || (isSunderStrike ? 'sunder' : isHeavyAttack ? 'heavy' : '');

        const knockDir = new THREE.Vector3(nx, 0, nz);
        const dmgDealt = enemyManager.applyDamage(
          enemy,
          hitDamage,
          knockDir,
          hitStagger,
          strike.stunGain || 0,
          hitStaggerTier
        );
        if (isHeavyAttack) {
          player.heavyHitCountThisSwing += 1;
        }

        recordPracticeHit({
          dmg: dmgDealt,
          label: isRiposte
            ? `${dmgDealt} RIPOSTE`
            : isBackstab
              ? `${dmgDealt} BACKSTAB`
              : `${dmgDealt} (S${strike.step})`,
          comboStep: strike.step,
          isCrit: isRiposte || isBackstab,
        });

        if (derivedStats.lifestealOnHit > 0) {
          player.hp = Math.min(player.maxHp, player.hp + derivedStats.lifestealOnHit);
        }

        if (isRiposte) {
          enemyManager.consumeRiposte(enemy);
        }

        if (wasStaggered) {
          audio.playShatter();
          hud.triggerWhiteFlash(isSunderStrike ? 0.11 : 0.09);
          const shatterImpact = computeHeavyImpactShake({
            isSunder: isSunderStrike,
            chargeRatio: strike.chargeRatio ?? (isSunderStrike ? 1 : 0.5),
            hitCount: Math.max(1, player.heavyHitCountThisSwing),
            isExhausted: Boolean(strike.isExhaustedHeavy),
            isStaggerBreak: true,
            isRiposte,
          });
          triggerCombatImpact(shatterImpact);
          tmpVfxOrigin.set(enemy.root.position.x, 1.2 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, isSunderStrike ? 0xffaa62 : 0xf2fbff, isSunderStrike ? 26 : 22);
          if (isHeavyAttack && !isRiposte) {
            hud.logCombatEvent(
              `✦ STAGGER SHATTER! ${strike.name} → ${enemy.name} -${dmgDealt} HP`,
              'critical'
            );
          }
        }

        const soulBase =
          (strike.step === 5 ? 20 : 10 + strike.step * 2) +
          (isRiposte ? 14 : isBackstab ? 8 : isWeaponCrit ? 4 : 0);
        grantSoulAndCurrency({ meterBase: soulBase, purseBonus: 0 });

        // Soul Absorption Passive Trait: light attack combos & Dash-Strike opener return % of maxSoul to SOUL METER
        if (!isHeavyAttack) {
          player.lightComboHits += 1;
          const isChainedLight = isDashStrike || strike.step === 2 || player.lightComboHits >= 2;
          let absorbPct = isDashStrike
            ? 0.06
            : isChainedLight
              ? SOUL_ABSORPTION_COMBO_PCT
              : SOUL_ABSORPTION_BASE_PCT;
          if (enemy.isBoss) {
            absorbPct += SOUL_ABSORPTION_BOSS_BONUS_PCT;
          }
          const absorbedSoul = Math.max(
            1,
            Math.round(player.maxSoul * absorbPct * (derivedStats.soulGainMult || 1.0))
          );
          const pctLabel = Math.round(absorbPct * 100);
          player.soul = Math.min(player.maxSoul, player.soul + absorbedSoul);
          hud.triggerSoulAbsorptionFeedback({
            pct: pctLabel,
            amount: absorbedSoul,
            isBoss: enemy.isBoss,
          });
          // Stage 1: 3D Soul-Siphon tether linking the struck enemy to the player's weapon blade
          soulSiphon.spawn({
            enemy,
            enemyScale: enemy.scale,
            isCombo: isChainedLight,
            isBoss: enemy.isBoss,
          });
          // Stage 2: Energy wisps surge from the weapon blade up into the HUD Soul Meter
          if (player.hitEnemiesThisSwing.size <= VFX_LIMITS.maxBurstEventsPerFrame) {
            knight.getBladeWorldPosition(tmpSiphonBladePos);
            hud.triggerSoulCollectionParticles(
              tmpSiphonBladePos,
              1.0,
              camera,
              enemy.isBoss,
              isChainedLight ? 5 : 4,
              { delayOffset: 0.14, useExactY: true }
            );
          }
          if (player.hitEnemiesThisSwing.size <= 1) {
            spawnSparks(tmpSiphonBladePos, 0x62e8ff, isChainedLight ? 7 : 5);
          }
          hud.logCombatEvent(
            `✧ Soul Absorption: +${absorbedSoul} Soul (${pctLabel}% · ${isChainedLight ? 'Light Combo' : 'Light Strike'}${enemy.isBoss ? ' vs Boss' : ''})`,
            'special'
          );
        }

        if (isRiposte) {
          audio.playCriticalHit(dmgDealt);
          camState.shake = Math.max(camState.shake, 0.34);
          tmpVfxOrigin.set(enemy.root.position.x, 1.25 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xffe14d, 34, { priority: true });
          hud.logCombatEvent(
            `★ CRITICAL RIPOSTE! Strike ${strike.step}/5 → ${enemy.name} -${dmgDealt} HP`,
            'critical'
          );
        } else if (isBackstab) {
          audio.playCriticalHit(dmgDealt);
          camState.shake = Math.max(camState.shake, 0.22);
          tmpVfxOrigin.set(enemy.root.position.x, 1.18 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xff66e5, 24);
          hud.logCombatEvent(
            `★ CRITICAL BACKSTAB! Strike ${strike.step}/5 → ${enemy.name} -${dmgDealt} HP`,
            'critical'
          );
        } else if (isWeaponCrit) {
          audio.playCriticalHit(dmgDealt);
          triggerCombatImpact({
            hitstop: 0.042,
            shake: 0.13,
            fov: 0.8,
            rumbleStrong: 0.28,
            rumbleWeak: 0.2,
            rumbleMs: 75,
          });
          tmpVfxOrigin.set(enemy.root.position.x, 1.15 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xffb838, 20);
          hud.logCombatEvent(
            `★ WEAPON CRIT! Strike ${strike.step}/5 → ${enemy.name} -${dmgDealt} HP`,
            'critical'
          );
        } else {
          audio.playHit(strike.step, isHeavyAttack, dmgDealt);
          if (isHeavyAttack) {
            triggerCombatImpact(
              computeHeavyImpactShake({
                isSunder: isSunderStrike,
                chargeRatio: strike.chargeRatio ?? (strike.step === 5 ? 1 : 0.5),
                hitCount: Math.max(1, player.heavyHitCountThisSwing),
                isExhausted: Boolean(strike.isExhaustedHeavy),
                isStaggerBreak: Boolean(enemy.justBecameRiposteVulnerable),
              })
            );
          } else {
            triggerCombatImpact({
              hitstop: strike.step >= 4 ? 0.036 : 0.02,
              shake: 0.045 + strike.step * 0.02,
              fov: strike.step === 5 ? 0.75 : 0.22 + strike.step * 0.06,
              rumbleStrong: 0.1 + strike.step * 0.04,
              rumbleWeak: 0.08 + strike.step * 0.02,
              rumbleMs: 45 + strike.step * 8,
            });
          }
          tmpVfxOrigin.set(enemy.root.position.x, 1.1 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, strike.slashColor, isSunderStrike ? 20 : 12 + strike.step * 2);
          const isFinisher = strike.step === 5 || isSunderStrike;
          hud.logCombatEvent(
            `⚔ Strike ${strike.step}/5 (${strike.name}) → ${enemy.name} -${dmgDealt} HP`,
            isFinisher ? 'finisher' : 'outgoing'
          );
        }

        if (enemy.justBecameRiposteVulnerable) {
          enemy.justBecameRiposteVulnerable = false;
          enemy.justStaggered = false;
          audio.playRiposteOpen();
          triggerCombatImpact({
            hitstop: 0.056,
            shake: 0.24,
            shakeVertical: 0.22,
            shakeRoll: 0.022,
            fov: 1.35,
            rumbleStrong: 0.52,
            rumbleWeak: 0.35,
            rumbleMs: 120,
          });
          tmpVfxOrigin.set(enemy.root.position.x, 1.35 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xffe45e, 28, { priority: true });
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        } else if (enemy.justStaggered) {
          enemy.justStaggered = false;
          const isSunderTier = enemy.staggerTier === 'sunder';
          triggerCombatImpact({
            shake: isSunderTier ? 0.16 : 0.11,
            shakeVertical: isSunderTier ? 0.18 : 0.07,
            shakeRoll: isSunderTier ? 0.015 : 0.006,
            fov: isSunderTier ? 0.72 : 0.45,
            rumbleStrong: isSunderTier ? 0.3 : 0.14,
            rumbleWeak: isSunderTier ? 0.22 : 0.18,
            rumbleMs: isSunderTier ? 85 : 55,
          });
          hud.logCombatEvent(
            isSunderTier
              ? `⚡ Sunder-staggered ${enemy.name}!`
              : `⚡ Staggered ${enemy.name}!`,
            'system'
          );
        }

        if (enemy.justEnteredPhase2) {
          enemy.justEnteredPhase2 = false;
          camState.shake = Math.max(camState.shake, 0.32);
          hud.showBanner(`PHASE II — ${enemy.name.toUpperCase()} UNLEASHED`);
          hud.logCombatEvent(`☠ PHASE II: ${enemy.name} Dark Aura Awakens!`, 'incoming');
          spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss', { priority: true });
        }

        if (enemy.justPracticeBroken) {
          enemy.justPracticeBroken = false;
          audio.playShatter();
          tmpVfxOrigin.set(enemy.root.position.x, 1.2 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0x72f4ff, 24);
          if (isHeavyAttack) {
            triggerSoulShatter(enemy.root.position, enemy.scale, enemy.isBoss);
          }
          hud.logCombatEvent(`✦ ${enemy.name} broken! HP replenished for training`, 'special');
        } else if (enemy.state === 'dead') {
          finishKill(enemy, isHeavyAttack);
        }
      }
    }
  }

  function resolveSoulSpecialHits() {
    if (player.specialSkillCast === 'lance') {
      const lanceStats = getScaledLanceStats(derivedStats);
      const fwdX = Math.sin(player.facingYaw);
      const fwdZ = Math.cos(player.facingYaw);
      triggerKnightShockwave(0x38f2d8, 0.56, true, { priority: true });
      camState.shake = Math.max(camState.shake, 0.24);
      for (let d = 1.2; d <= lanceStats.range; d += 1.35) {
        tmpVfxOrigin.set(player.pos.x + fwdX * d, 1.15, player.pos.z + fwdZ * d);
        spawnSparks(tmpVfxOrigin, 0x38f2d8, 8);
        spawnSpectralParticles(tmpVfxOrigin, 0.75, 6, 'soul');
      }

      let hitCount = 0;
      for (const enemy of enemyManager.getAliveEnemies()) {
        const dx = enemy.root.position.x - player.pos.x;
        const dz = enemy.root.position.z - player.pos.z;
        const along = dx * fwdX + dz * fwdZ;
        if (along < -0.4 || along > lanceStats.range + enemy.radius) continue;
        const perp = Math.abs(dx * -fwdZ + dz * fwdX);
        if (perp > 1.65 + enemy.radius * 0.55) continue;

        hitCount++;
        const wasStaggered = enemy.state === 'staggered';
        const isRiposte = enemy.riposteVulnerable;
        const isCritical = !isRiposte && isPlayerBehindEnemy(enemy);
        const finalDmg = isRiposte
          ? Math.round(lanceStats.damage * 1.75)
          : isCritical
            ? Math.round(lanceStats.damage * 1.5)
            : lanceStats.damage;
        const dmg = enemyManager.applyDamage(
          enemy,
          finalDmg,
          new THREE.Vector3(fwdX, 0, fwdZ),
          0.85 * (derivedStats.staggerMult || 1.0),
          38
        );
        recordPracticeHit({
          dmg,
          label: `${dmg} LANCE`,
          isCrit: isRiposte || isCritical,
        });
        if (wasStaggered) {
          audio.playShatter();
          hud.triggerWhiteFlash(0.08);
        }
        if (isRiposte) enemyManager.consumeRiposte(enemy);
        tmpVfxOrigin.set(enemy.root.position.x, 1.2 * enemy.scale, enemy.root.position.z);
        spawnSparks(tmpVfxOrigin, 0x52fff0, hitCount <= 2 ? 14 : 6);
        hud.logCombatEvent(
          isRiposte || isCritical
            ? `★ CRITICAL SOUL LANCE! → ${enemy.name} -${dmg} HP`
            : `✧ Soul Lance → ${enemy.name} -${dmg} HP`,
          isRiposte || isCritical ? 'critical' : 'special'
        );

        if (enemy.justBecameRiposteVulnerable) {
          enemy.justBecameRiposteVulnerable = false;
          enemy.justStaggered = false;
          audio.playRiposteOpen();
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        } else if (enemy.justStaggered) {
          enemy.justStaggered = false;
        }
        if (enemy.justEnteredPhase2) {
          enemy.justEnteredPhase2 = false;
          camState.shake = Math.max(camState.shake, 0.32);
          hud.showBanner(`PHASE II — ${enemy.name.toUpperCase()} UNLEASHED`);
          spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss', { priority: true });
        }

        if (enemy.justPracticeBroken) {
          enemy.justPracticeBroken = false;
          audio.playShatter();
          triggerSoulShatter(enemy.root.position, enemy.scale, enemy.isBoss);
          hud.logCombatEvent(`✦ ${enemy.name} broken! HP replenished for training`, 'special');
        } else if (enemy.state === 'dead') {
          finishKill(enemy, true);
        }
      }
      if (hitCount === 0) {
        hud.logCombatEvent('✧ Soul Lance fired (-30 Soul)', 'special');
      }
      return;
    }

    const magicMult = derivedStats.magicPowerMult || 1.0;
    const specialDamage = Math.round(
      (56 * magicMult + (derivedStats.weaponDamageBonus || 0) * 0.55) *
        (derivedStats.heavyDamageMult || 1.0)
    );
    const specialRange = 4.4 + (derivedStats.reachBonus || 0) * 0.6;
    triggerKnightShockwave(0x52e0ff, 0.55, true, { priority: true });
    camState.shake = 0.28;
    // Spawn lingering spectral particles across the Soul Cleave area that slowly drift up and dissipate
    spawnSpectralParticles(player.pos, specialRange * 0.92, 54, 'soul', { priority: true });
    // Compact radial burst of Soul sparks expanding around player
    spawnRadialSparks(player.pos, 1.15, 0x70ecff, 14);

    let hitCount = 0;
    for (const enemy of enemyManager.getAliveEnemies()) {
      const dx = enemy.root.position.x - player.pos.x;
      const dz = enemy.root.position.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= specialRange + enemy.radius) {
        hitCount++;
        const wasStaggered = enemy.state === 'staggered';
        const isRiposte = enemy.riposteVulnerable;
        const isCritical = !isRiposte && isPlayerBehindEnemy(enemy);
        const finalDmg = isRiposte
          ? Math.round(specialDamage * 1.75)
          : isCritical
            ? Math.round(specialDamage * 1.55)
            : specialDamage;
        const nx = dist > 0.001 ? dx / dist : 0;
        const nz = dist > 0.001 ? dz / dist : 1;
        const dmg = enemyManager.applyDamage(
          enemy,
          finalDmg,
          new THREE.Vector3(nx, 0, nz),
          0.95 * (derivedStats.staggerMult || 1.0)
        );
        recordPracticeHit({
          dmg,
          label: `${dmg} CLEAVE`,
          isCrit: isRiposte || isCritical,
        });
        if (wasStaggered) {
          audio.playShatter();
          hud.triggerWhiteFlash(0.09);
          tmpVfxOrigin.set(enemy.root.position.x, 1.2 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xf2fbff, hitCount <= 2 ? 14 : 6);
        }
        if (isRiposte) {
          enemyManager.consumeRiposte(enemy);
          audio.playCriticalHit(dmg);
          tmpVfxOrigin.set(enemy.root.position.x, 1.25 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xffe14d, hitCount <= 2 ? 18 : 8);
          hud.logCombatEvent(
            `★ CRITICAL RIPOSTE CLEAVE! → ${enemy.name} -${dmg} HP`,
            'critical'
          );
        } else if (isCritical) {
          audio.playCriticalHit(dmg);
          tmpVfxOrigin.set(enemy.root.position.x, 1.2, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xff66e5, hitCount <= 2 ? 15 : 7);
          hud.logCombatEvent(
            `★ CRITICAL SOUL CLEAVE! → ${enemy.name} -${dmg} HP`,
            'critical'
          );
        } else {
          tmpVfxOrigin.set(enemy.root.position.x, 1.15, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0x66e6ff, hitCount <= 2 ? 10 : 5);
          hud.logCombatEvent(
            `✧ Soul Cleave → ${enemy.name} -${dmg} HP`,
            'special'
          );
        }
        if (enemy.justBecameRiposteVulnerable) {
          enemy.justBecameRiposteVulnerable = false;
          enemy.justStaggered = false;
          audio.playRiposteOpen();
          camState.shake = Math.max(camState.shake, 0.28);
          tmpVfxOrigin.set(enemy.root.position.x, 1.35 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0xffe45e, 28, { priority: true });
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        } else if (enemy.justStaggered) {
          enemy.justStaggered = false;
          camState.shake = Math.max(camState.shake, 0.18);
        }
        if (enemy.justEnteredPhase2) {
          enemy.justEnteredPhase2 = false;
          camState.shake = Math.max(camState.shake, 0.32);
          hud.showBanner(`PHASE II — ${enemy.name.toUpperCase()} UNLEASHED`);
          hud.logCombatEvent(`☠ PHASE II: ${enemy.name} Dark Aura Awakens!`, 'incoming');
          spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss', { priority: true });
        }
        if (enemy.justPracticeBroken) {
          enemy.justPracticeBroken = false;
          audio.playShatter();
          tmpVfxOrigin.set(enemy.root.position.x, 1.2 * enemy.scale, enemy.root.position.z);
          spawnSparks(tmpVfxOrigin, 0x72f4ff, 24);
          triggerSoulShatter(enemy.root.position, enemy.scale, enemy.isBoss);
          hud.logCombatEvent(`✦ ${enemy.name} broken! HP replenished for training`, 'special');
        } else if (enemy.state === 'dead') {
          finishKill(enemy, true);
        }
      }
    }
    if (hitCount === 0) {
      hud.logCombatEvent('✧ Soul Cleave unleashed (-35 Soul)', 'special');
    }
  }

  // -------------------------------------------------------------------------
  // 7. MAIN ANIMATION LOOP
  // -------------------------------------------------------------------------
  let elapsed = 0;
  let parryImpactTimer = 0;
  const parryImpactDuration = 0.38;
  let parrySlowMoTimer = 0;
  const parrySlowMoDuration = 0.26;
  const parryImpactWorldPos = new THREE.Vector3();
  const tmpParryEnemyPos = new THREE.Vector3();
  const tmpParryProj = new THREE.Vector3();
  const tmpDesiredLook = new THREE.Vector3();
  const tmpLockedLook = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const bladePosition = out => knight.getBladeWorldPosition(out);

  // The menus are DOM overlays. Keep polling input, but leave the last scene
  // on screen until the viewport, equipment or graphics settings change.
  function pauseScene() {
    if (!pausedFrame) {
      pausedFrame = true;
      audio.setTimeScale(0);
      audio.updateSpatialAudio(0, elapsed, { playerPos: player.pos, camYaw: camState.yaw, paused: true });
      audio.updateMusic(0, { paused: true });
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (modelEditor?.isOpen?.() || transitionInFlight) {
      if (gameState.started) pauseScene();
      lastTime = now;
      return;
    }
    vfxBudget.beginFrame(now);
    frameSparkSpawns = 0;
    frameSpectralSpawns = 0;
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) * 0.001));
    lastTime = now;

    gamepadState = gamepad.poll();
    hud.setGamepadState({
      usePlayStationPrompts: gamepad.shouldShowPlayStationPrompts(),
    });

    if (gamepadState.connected && !transitionInFlight) {
      const wasInDialog = gameState.paused || gameState.dead || modelEditor?.isOpen();
      if (wasInDialog) {
        if (gamepadState.back || gamepadState.menu) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
        } else {
          hud.navigateGamepad(gamepadState, rawDt);
        }
      } else if (gamepadState.menu || gamepadState.records) {
        gameState.paused = true;
        safeExitPointerLock();
        hud.setPlayerMenuVisible(true, gamepadState.records ? 'records' : 'stats');
      } else if (preparation.active && gamepadState.lockOn) {
        advanceToNextWave();
      } else {
        if (gamepadState.attack) triggerMainAttack();
        if (gamepadState.dashStrike) triggerDashStrike();
        if (gamepadState.justPressedHeavy) startHeavyCharge();
        if (gamepadState.justReleasedHeavy) releaseHeavyCharge();
        if (gamepadState.roll) triggerRoll();
        if (gamepadState.skill) triggerSoulSpecial();
        if (gamepadState.estus) triggerEstusFlask();
        if (gamepadState.cycleSkillLeft || gamepadState.cycleSkillRight) cycleActiveSkill();
        if (gamepadState.lockOn) toggleLockOn();
        if (gamepadState.sanctuary) returnToBonfire();
        if (gamepadState.interact) interact();
        if (Math.abs(gamepadState.lookX) > 0.01) {
          camState.yaw -= gamepadState.lookX * 2.8 * rawDt;
        }
        if (Math.abs(gamepadState.lookY) > 0.01) {
          camState.pitch = THREE.MathUtils.clamp(
            camState.pitch + gamepadState.lookY * 1.9 * rawDt,
            0.08,
            0.92
          );
        }
      }
    }

    // The title overlay has its own illustration. Warmup renders on demand.
    if (!gameState.started || transitionInFlight) return;
    if (gameState.paused) {
      pauseScene();
      if (redrawPending) composer.render();
      redrawPending = false;
      return;
    }
    pausedFrame = false;
    redrawPending = false;

    let timeScale = 1.0;
    if (!gameState.paused && !gameState.dead && parrySlowMoTimer > 0) {
      parrySlowMoTimer = Math.max(0, parrySlowMoTimer - rawDt);
      const slowP = 1 - parrySlowMoTimer / parrySlowMoDuration;
      timeScale =
        slowP < 0.28
          ? 0.14
          : THREE.MathUtils.lerp(0.14, 1.0, THREE.MathUtils.smoothstep(slowP, 0.28, 1.0));
    }
    if (!gameState.paused && !gameState.dead && hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      timeScale = Math.min(timeScale, 0.08);
    }
    audio.setTimeScale(timeScale);
    const dt = rawDt * timeScale;
    elapsed += dt;
    if (!gameState.paused && !gameState.dead && !gameState.practiceMode && !transitionInFlight) {
      if (!preparation.active) {
        if (!encounters.open) waveCombatSec += rawDt;
        runRecords.tickRun(rawDt, { mapId: arena.getWorldMap(), wave: gameState.wave });
      }
      if (encounters.tick(dt, player.pos, gate.inside || isPlayerInSafeArea(), camState.lockedEnemy)) {
        advanceToNextWave();
        return;
      }
    }

    arena.update(elapsed, dt, player.pos);

    // Update Spark Particles
    let sparkUpdated = false;
    let liveSparks = 0;
    for (let i = 0; activeSparkCount && i < sparkCount; i++) {
      if (sparkAges[i] > 0) {
        sparkUpdated = true;
        sparkAges[i] -= dt;
        sparkPositions[i * 3] += sparkVelocities[i].x * dt;
        sparkPositions[i * 3 + 1] += sparkVelocities[i].y * dt;
        sparkPositions[i * 3 + 2] += sparkVelocities[i].z * dt;
        sparkVelocities[i].y -= 12.0 * dt;
        if (sparkAges[i] <= 0) {
          sparkPositions[i * 3 + 1] = -999;
        } else {
          liveSparks++;
        }
      }
    }
    activeSparkCount = liveSparks;
    if (sparkUpdated) {
      sparkGeo.attributes.position.needsUpdate = true;
    }

    // Update Lingering Spectral Particles (Soul Cleave & Boss Dark Aura wisps)
    let spectralUpdated = false;
    let liveSpectral = 0;
    for (let i = 0; activeSpectralCount && i < spectralCount; i++) {
      const d = spectralData[i];
      if (d.age < d.life && spectralPositions[i * 3 + 1] > -100) {
        spectralUpdated = true;
        d.age += dt;
        if (d.age >= d.life) {
          spectralPositions[i * 3 + 1] = -999;
          spectralColors[i * 3] = 0;
          spectralColors[i * 3 + 1] = 0;
          spectralColors[i * 3 + 2] = 0;
          continue;
        }
        liveSpectral++;
        const t = d.age / d.life;
        const fade = Math.pow(1 - t, 1.45);
        // Decelerate horizontal burst, drift upward with gentle sinusoidal sway
        d.vx *= Math.pow(0.18, dt);
        d.vz *= Math.pow(0.18, dt);
        spectralPositions[i * 3] += (d.vx + Math.sin(elapsed * 2.4 + d.seed) * 0.22) * dt;
        spectralPositions[i * 3 + 1] += d.vy * dt;
        spectralPositions[i * 3 + 2] += (d.vz + Math.cos(elapsed * 2.1 + d.seed) * 0.22) * dt;
        spectralColors[i * 3] = d.baseR * fade;
        spectralColors[i * 3 + 1] = d.baseG * fade;
        spectralColors[i * 3 + 2] = d.baseB * fade;
      }
    }
    activeSpectralCount = liveSpectral;
    if (spectralUpdated) {
      spectralGeo.attributes.position.needsUpdate = true;
      spectralGeo.attributes.color.needsUpdate = true;
    }

    // Update 3D Soul Shatter expanding ring wave
    if (shatterRingTimer > 0) {
      shatterRingTimer = Math.max(0, shatterRingTimer - dt);
      const p = 1 - shatterRingTimer / shatterRingDuration;
      shatterRingMesh.scale.setScalar(1 + p * 6.5);
      shatterRingMat.opacity = (1 - p) * 0.92;
      if (shatterRingTimer <= 0) {
        shatterRingMesh.visible = false;
      }
    }

    // Animate Soul Echo spectral remnant & emit subtle wisps
    soulEchoMesh.update(elapsed, dt);
    if (soulEchoState.active && Math.random() < 0.14) {
      spawnSpectralParticles(soulEchoMesh.root.position, 0.65, 1, 'soul');
    }

    if (!gameState.paused && !gameState.dead) {
      if (player.soulShatterTimer > 0) {
        player.soulShatterTimer = Math.max(0, player.soulShatterTimer - dt);
      }
      if (player.speedBuffTimer > 0) {
        player.speedBuffTimer = Math.max(0, player.speedBuffTimer - dt);
        if (player.moveSpeed > 0.5 && Math.random() < 0.28) {
          spawnSparks(new THREE.Vector3(player.pos.x, 0.45, player.pos.z), 0x5ef7b8, 1);
        }
      }
      if (player.defenseBuffTimer > 0) {
        player.defenseBuffTimer = Math.max(0, player.defenseBuffTimer - dt);
      }

      if (gameState.practiceMode && practiceState.infResources) {
        player.soul = Math.min(player.maxSoul, player.soul + 45 * dt);
        player.hp = Math.min(player.maxHp, player.hp + 15 * dt);
      }

      // Optional arrow-key camera orbit fallback when not using mouse lock
      if (keys.has('ArrowLeft')) camState.yaw += 2.2 * dt;
      if (keys.has('ArrowRight')) camState.yaw -= 2.2 * dt;
      if (keys.has('ArrowUp')) camState.pitch = Math.max(0.08, camState.pitch - 1.4 * dt);
      if (keys.has('ArrowDown')) camState.pitch = Math.min(0.92, camState.pitch + 1.4 * dt);

      if (player.postRollTimer > 0) {
        player.postRollTimer = Math.max(0, player.postRollTimer - dt);
      }

      // Update Shield Block hold state (LeftShift OR Right Mouse Button OR PlayStation L1/L2) & exact Parry initiation time
      const holdingBlock = keys.has('ShiftLeft') || mouseRightDown || gamepadState.holdingBlock;
      player.isBlocking =
        holdingBlock &&
        !player.isRolling &&
        !player.isAttacking &&
        !player.isChargingHeavy &&
        !player.isSpecial &&
        !player.isDrinkingEstus;
      if (player.isBlocking && !player.wasBlocking) {
        player.blockStartTime = elapsed;
        markPracticeDrill('block');
      }
      player.wasBlocking = player.isBlocking;

      // Regenerate Stamina when not rolling, charging heavy, or in heavy-exhaustion recovery delay
      if (player.staminaRegenDelay > 0) {
        player.staminaRegenDelay = Math.max(0, player.staminaRegenDelay - dt);
      }
      const activeSpeedStats = speedStatsForGear;
      if (!player.isRolling && !player.isChargingHeavy && player.staminaRegenDelay <= 0) {
        const speedStamMult = player.speedBuffTimer > 0 ? activeSpeedStats.staminaMult : 1.0;
        const practiceStamMult =
          gameState.practiceMode && practiceState.infResources ? 2.4 : 1.0;
        const regenRate =
          (player.isBlocking ? 12 : 30) *
          (derivedStats.staminaRegenMult || 1.0) *
          speedStamMult *
          practiceStamMult;
        player.stamina = Math.min(player.maxStamina, player.stamina + regenRate * dt);
      }

      if (player.hurtTimer > 0) {
        player.hurtTimer = Math.max(0, player.hurtTimer - dt);
      }

      // Combo Chain Window Decay (if player delays too long, sequence resets to Strike 1!)
      if (!player.isAttacking && !player.isChargingHeavy && player.comboWindowTimer > 0) {
        player.comboWindowTimer = Math.max(0, player.comboWindowTimer - dt);
        if (player.comboWindowTimer === 0) {
          player.comboStep = 0;
          player.lightComboHits = 0;
        }
      }

      // Cancel resting if player moves, blocks, rolls, or attacks
      const hasMoveInput = keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD');
      if (
        player.isResting &&
        (hasMoveInput || holdingBlock || player.isRolling || player.isAttacking || player.isChargingHeavy || player.isSpecial || player.isDrinkingEstus)
      ) {
        player.isResting = false;
        player.restTimer = 0;
      }

      // Player Movement / Rest / Estus / Roll / Heavy Charge / Attack State Machine
      const stepX = player.pos.x;
      const stepZ = player.pos.z;
      let currentSpeed = 0;
      if (player.isResting) {
        player.restTimer += dt;
        if (Math.random() < 0.35) {
          spawnSparks(new THREE.Vector3(arena.bonfirePos.x, 0.45, arena.bonfirePos.z), 0xffa838, 1);
        }
        if (player.restTimer >= player.restDuration) {
          player.isResting = false;
          player.restTimer = 0;
          player.hp = player.maxHp;
          player.soul = player.maxSoul;
          player.stamina = player.maxStamina;
          player.estusCharges = player.maxEstus;
          audio.playBonfireRest();
          triggerKnightShockwave(0xffb84d, 0.48);
          spawnSparks(new THREE.Vector3(player.pos.x, 1.1, player.pos.z), 0xffd27a, 18);
          hud.logCombatEvent(
            `🔥 Rested at Bonfire — Vitality, Soul & Estus (${player.estusCharges}/${player.maxEstus}) Refilled`,
            'system'
          );
        }
      } else if (player.isDrinkingEstus) {
        player.drinkTimer += dt;
        const dp = player.drinkTimer / player.drinkDuration;
        const moveVec = computeDesiredMoveVector();
        if (moveVec.lengthSq() > 0.001) {
          const drinkSpeed = 2.35 * (derivedStats.moveSpeedMult || 1.0);
          currentSpeed = drinkSpeed;
          player.pos.addScaledVector(moveVec, drinkSpeed * dt);
          const targetYaw = Math.atan2(moveVec.x, moveVec.z);
          player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 10);
        }
        if (!player.didEstusHeal && dp >= 0.42) {
          player.didEstusHeal = true;
          const healAmt = Math.max(45, Math.round(player.maxHp * 0.45));
          const prevHp = player.hp;
          player.hp = Math.min(player.maxHp, player.hp + healAmt);
          const restored = Math.max(1, Math.round(player.hp - prevHp));
          triggerKnightShockwave(0xffb838, 0.44, false);
          spawnSparks(new THREE.Vector3(player.pos.x, 1.12, player.pos.z), 0xffc854, 14);
          hud.logCombatEvent(
            `⚗ Estus Flask restored +${restored} HP (${player.estusCharges}/${player.maxEstus} left)`,
            'special'
          );
        }
        if (player.drinkTimer >= player.drinkDuration) {
          player.isDrinkingEstus = false;
        }
      } else if (player.isRolling) {
        const rollMult = player.speedBuffTimer > 0 ? activeSpeedStats.rollMult : 1.0;
        player.rollTimer += dt * rollMult;
        const rollSpeed =
          9.4 * rollMult * (1 - 0.35 * (player.rollTimer / player.rollDuration));
        player.pos.addScaledVector(player.rollDir, rollSpeed * dt);
        if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
          const targetYaw = Math.atan2(
            camState.lockedEnemy.root.position.x - player.pos.x,
            camState.lockedEnemy.root.position.z - player.pos.z
          );
          player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 14);
        }
        updateLocalRollAxes();
        if (player.rollTimer >= player.rollDuration) {
          player.isRolling = false;
          player.postRollTimer = 0.34;
        }
      } else if (player.isChargingHeavy) {
        const chargeRate = player.heavyChargeComboBoost ? 1.35 : 1.0;
        player.heavyChargeTimer += dt * chargeRate;
        const cp = Math.min(1, player.heavyChargeTimer / player.heavyChargeDuration);

        // Non-linear continuous stamina consumption curve during charge hold
        let staminaExhausted = false;
        if (!(gameState.practiceMode && practiceState.infResources)) {
          const drainRate = getHeavyChargeDrainRate(cp, {
            comboBoost: player.heavyChargeComboBoost,
          });
          player.stamina = Math.max(0, player.stamina - drainRate * dt);
          if (player.stamina <= 0.05) {
            staminaExhausted = true;
          }
        }

        // Subtle escalating blade coil tremor past the Sunder threshold
        if (cp >= HEAVY_SUNDER_THRESHOLD) {
          camState.shake = Math.max(camState.shake, 0.018 + (cp - HEAVY_SUNDER_THRESHOLD) * 0.09);
        }

        if (cp >= 0.45 && player.heavyPulseStage < 1) {
          player.heavyPulseStage = 1;
          audio.playHeavyChargePulse(cp);
        } else if (cp >= HEAVY_SUNDER_THRESHOLD && player.heavyPulseStage < 2) {
          player.heavyPulseStage = 2;
          audio.playHeavyChargePulse(cp, true);
          spawnSparks(new THREE.Vector3(player.pos.x, 1.15, player.pos.z), 0xff9f38, 10);
          triggerCombatImpact({
            shake: 0.08,
            shakeVertical: 0.06,
            rumbleWeak: 0.16,
            rumbleMs: 55,
          });
        }
        const moveVec = computeDesiredMoveVector();
        if (moveVec.lengthSq() > 0.001) {
          const chargeWalkSpeed = 2.1 * (derivedStats.moveSpeedMult || 1.0);
          currentSpeed = chargeWalkSpeed;
          player.pos.addScaledVector(moveVec, chargeWalkSpeed * dt);
          if (!(camState.lockedEnemy && camState.lockedEnemy.state !== 'dead')) {
            const targetYaw = Math.atan2(moveVec.x, moveVec.z);
            player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 8);
          }
        }
        if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
          const targetYaw = Math.atan2(
            camState.lockedEnemy.root.position.x - player.pos.x,
            camState.lockedEnemy.root.position.z - player.pos.z
          );
          player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 10);
        }
        if (staminaExhausted) {
          heavyMouseDown = false;
          releaseHeavyCharge({ exhausted: true });
        } else if (player.heavyChargeTimer >= player.heavyChargeDuration * HEAVY_OVERCHARGE_LIMIT) {
          heavyMouseDown = false;
          releaseHeavyCharge();
        }
      } else if (player.isSpecial) {
        player.specialTimer += dt;
        const p = player.specialTimer / player.specialDuration;
        if (!player.didSpecialHit && p >= 0.35) {
          player.didSpecialHit = true;
          resolveSoulSpecialHits();
        }
        if (player.specialTimer >= player.specialDuration) {
          player.isSpecial = false;
        }
      } else if (player.isAttacking) {
        player.attackTimer += dt;
        const strike = player.activeSpecialStrike || COMBO_STRIKES[player.comboStep - 1];
        const p = player.attackTimer / player.attackDuration;

        if (player.attackSound && player.attackTimer >= player.attackSound.at) {
          audio.playAttack(player.attackSound);
          player.attackSound = null;
        }

        // Forward lunge during early swing
        if (p < 0.45) {
          const fx = Math.sin(player.facingYaw);
          const fz = Math.cos(player.facingYaw);
          player.pos.x += fx * strike.lungeSpeed * dt;
          player.pos.z += fz * strike.lungeSpeed * dt;
        }

        // Active hit window
        if (p >= strike.hitStart && p <= strike.hitEnd) {
          resolvePlayerStrikeHits(strike);
        }

        // Strike 5 / Heavy / Charged Sunder shockwave & ground-slam shake (fires once per swing)
        if ((strike.step === 5 || strike.isHeavy) && !player.didHeavySlamVfx && p >= 0.54) {
          player.didHeavySlamVfx = true;
          const isSunderSlam = Boolean(strike.isSunder);
          knight.triggerShockwave(
            isSunderSlam ? 0xff5a22 : strike.isHeavy ? 0xff7a2e : 0xff6b2b,
            isSunderSlam ? 0.52 : strike.isHeavy ? 0.42 : 0.36
          );
          const slamImpact = computeHeavyImpactShake({
            isSunder: isSunderSlam,
            isSlamImpact: true,
            chargeRatio: strike.chargeRatio ?? (strike.step === 5 ? 0.85 : 0.45),
            isExhausted: Boolean(strike.isExhaustedHeavy),
          });
          triggerCombatImpact(slamImpact);
          const fx = Math.sin(player.facingYaw);
          const fz = Math.cos(player.facingYaw);
          tmpVfxOrigin.set(player.pos.x + fx * 1.75, 0.22, player.pos.z + fz * 1.75);
          spawnSparks(
            tmpVfxOrigin,
            isSunderSlam ? 0xff7a2e : 0xffbe5c,
            isSunderSlam ? 20 : 10,
            { priority: isSunderSlam }
          );
        }

        if (player.attackTimer >= player.attackDuration) {
          player.isAttacking = false;
          player.activeSpecialStrike = null;
          player.didHeavySlamVfx = false;
          player.heavyHitCountThisSwing = 0;
          player.comboWindowTimer = COMBO_WINDOW_SEC;
          if (player.bufferedAttack) {
            startNextComboStrike();
          }
        }
      } else {
        // Free WASD locomotion
        const moveVec = computeDesiredMoveVector();
        if (moveVec.lengthSq() > 0.001) {
          const speedMult = player.speedBuffTimer > 0 ? activeSpeedStats.moveMult : 1.0;
          const maxSpd =
            (player.isBlocking ? 3.5 : 5.6) * (derivedStats.moveSpeedMult || 1.0) * speedMult;
          currentSpeed = maxSpd;
          player.pos.addScaledVector(moveVec, maxSpd * dt);

          if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
            const targetYaw = Math.atan2(
              camState.lockedEnemy.root.position.x - player.pos.x,
              camState.lockedEnemy.root.position.z - player.pos.z
            );
            player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 12);
          } else {
            const targetYaw = Math.atan2(moveVec.x, moveVec.z);
            player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 13);
          }
        } else if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
          const targetYaw = Math.atan2(
            camState.lockedEnemy.root.position.x - player.pos.x,
            camState.lockedEnemy.root.position.z - player.pos.z
          );
          player.facingYaw = lerpAngle(player.facingYaw, targetYaw, dt * 8);
        }
      }

      player.moveSpeed = currentSpeed;
      if (gate.inside) gate.constrain(player.pos);
      else resolveArenaBounds(player.pos, 0.48, arena);

      audio.updateFootsteps(
        currentSpeed > 0 ? Math.min(currentSpeed * dt, Math.hypot(player.pos.x - stepX, player.pos.z - stepZ)) : 0,
        player.isBlocking, currentSpeed
      );

      // Resolve a final hit before the ward can reset a cleared wave.
      beginPreparation();

      // Bonfire Safe Area Check & Current-Wave Reset on Entry (disabled during Practice Mode)
      const inSafeArea = !gameState.practiceMode && isPlayerInSafeArea();
      arena.setSafeAreaActive(inSafeArea);
      hud.updateSafeAreaBadge(inSafeArea);
      if (!preparation.active && inSafeArea && !player.wasInSafeArea) {
        const currentWaveProgressed = !encounters.open && enemyManager.hasWaveProgressed();
        camState.lockedEnemy = null;
        if (currentWaveProgressed && !transitionInFlight) {
          player.wasInSafeArea = true;
          resetCurrentWaveAtSafeArea();
        }
      }
      player.wasInSafeArea = inSafeArea;

      // Bonfire, Soul Echo & Citadel Sanctuary NPC Proximity Check
      const nearSoulEcho = !gameState.practiceMode && isPlayerNearSoulEcho();
      const nearNpc = findNearestNpc();
      const inBonfireZone = !gameState.practiceMode && isPlayerInBonfireZone();
      arena.setBonfireZoneActive(inBonfireZone && !nearSoulEcho && !nearNpc, player.isResting);
      arena.setActiveNpcHighlight(nearNpc ? nearNpc.id : null);
      hud.updateBonfirePrompt({
        inZone: inBonfireZone && !nearSoulEcho && !nearNpc,
        isResting: player.isResting,
        restProgress: player.isResting ? player.restTimer / player.restDuration : 0,
      });
      hud.updateSoulEchoPrompt({
        visible: nearSoulEcho && !player.isResting,
        label: `RETRIEVE SOUL ECHO (+${soulEchoState.soul} SOUL · +${soulEchoState.kills} SLAIN)`,
      });
      const door = atTowerDoor();
      hud.updateNpcInteractPrompt(door ? {
        available: gate.unlocked,
        visible: !nearSoulEcho,
        label: gate.inside ? 'EXIT TOWER' : gate.unlocked ? 'ENTER TOWER' : 'TOWER SEALED',
        role: gate.unlocked ? 'Thornwatch Road' : encounters.hasGuardZone
          ? 'Defeat the entrance guard' : 'Enable a boss zone by the entrance in the spawn editor',
      } : {
        available: preparation.trading,
        visible: Boolean(nearNpc) && !nearSoulEcho && !player.isResting,
        label: preparation.trading ? `SPEAK TO ${nearNpc?.name.toUpperCase()}` : 'TRADE BETWEEN WAVES',
        role: nearNpc ? `${nearNpc.title} · ${nearNpc.role}` : '',
      });

      // Update Enemies
      enemyManager.update(
        dt,
        elapsed,
        player.pos,
        camera.position,
        handleEnemyStrikePlayer,
        inSafeArea
      );

      // Evaluate Spike Traps & Burning Ember Pits for both Player & Enemies
      if (!gate.inside && !preparation.active) resolveHazardDamage(dt);
      beginPreparation();
    }

    hud.updatePreparation(preparation.active, preparation.seconds, gameState.wave, isPlayerInSafeArea());

    // Sync Winged Husar 3D Model Transform & Procedural Animation
    const rollProgress = player.isRolling ? player.rollTimer / player.rollDuration : 0;
    let iFrameIntensity = 0;
    if (player.isRolling && rollProgress <= 0.78) {
      iFrameIntensity = rollProgress < 0.62 ? 1.0 : Math.max(0, 1.0 - (rollProgress - 0.62) / 0.16);
    }

    // Drive screen-space Chromatic Aberration shader pass during dodge roll i-frames
    const currCa = chromaticPass.uniforms.uIntensity.value;
    const caRate = iFrameIntensity > currCa ? 26 : 16;
    const nextCa = THREE.MathUtils.lerp(currCa, iFrameIntensity, Math.min(1, dt * caRate));
    chromaticPass.uniforms.uIntensity.value = nextCa < 0.002 && iFrameIntensity === 0 ? 0 : nextCa;
    chromaticPass.uniforms.uTime.value = elapsed;

    const blockHeldSec = elapsed - player.blockStartTime;
    const isParryWindow =
      !gameState.paused &&
      !gameState.dead &&
      player.isBlocking &&
      blockHeldSec <= PARRY_WINDOW_SEC;
    const parryWindowProgress = isParryWindow
      ? Math.max(0, Math.min(1, blockHeldSec / PARRY_WINDOW_SEC))
      : 0;

    const heavyChargeProgress = player.isChargingHeavy
      ? Math.max(0, Math.min(1, player.heavyChargeTimer / player.heavyChargeDuration))
      : 0;
    const isDashStrikeActive =
      player.isAttacking &&
      Boolean(
        player.activeSpecialStrike &&
          player.activeSpecialStrike.name === SPECIAL_STRIKES.dash.name
      );
    const isHeavyStrikeActive =
      player.isAttacking && Boolean(player.activeSpecialStrike?.isHeavy);

    knight.root.position.copy(player.pos);
    knight.root.rotation.y = player.facingYaw;
    knight.updateAnimation(dt, {
      moveSpeed: player.moveSpeed,
      isBlocking: player.isBlocking,
      isParryWindow,
      parryProgress: parryWindowProgress,
      isDead: gameState.dead,
      restProgress: player.restTimer / player.restDuration,
      isRolling: player.isRolling,
      rollProgress,
      rollLocalFwd: player.rollLocalFwd,
      rollLocalRight: player.rollLocalRight,
      iFrameIntensity,
      isAttacking: player.isAttacking || player.isChargingHeavy,
      comboStep: player.isChargingHeavy ? 5 : player.comboStep || 1,
      attackProgress: player.isChargingHeavy
        ? 0.06 + heavyChargeProgress * 0.26
        : player.isAttacking
          ? player.attackTimer / player.attackDuration
          : 0,
      isChargingHeavy: player.isChargingHeavy,
      heavyChargeProgress,
      isDashStrike: isDashStrikeActive,
      isHeavyStrike: isHeavyStrikeActive,
      isSpecial: player.isSpecial,
      specialProgress: player.isSpecial ? player.specialTimer / player.specialDuration : 0,
      isResting: player.isResting,
      isDrinkingEstus: player.isDrinkingEstus,
      drinkProgress: player.isDrinkingEstus ? player.drinkTimer / player.drinkDuration : 0,
      hurtTimer: player.hurtTimer,
      speedBuffActive: player.speedBuffTimer > 0,
      defenseBuffActive: player.defenseBuffTimer > 0,
      elapsed,
    });

    // Update 3D Soul-Siphon Tethers linking struck enemies to the player's weapon blade
    soulSiphon.update(dt, elapsed, bladePosition);

    // Update 3rd-Person Camera (with Lock-On framing & Impact Shake)
    if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
      const toEnemyX = camState.lockedEnemy.root.position.x - player.pos.x;
      const toEnemyZ = camState.lockedEnemy.root.position.z - player.pos.z;
      const desiredCamYaw = Math.atan2(-toEnemyX, -toEnemyZ);
      camState.yaw = lerpAngle(camState.yaw, desiredCamYaw, dt * 6.5);
    }

    const horizDist = Math.cos(camState.pitch) * camState.distance;
    const vertDist = Math.sin(camState.pitch) * camState.distance;
    desiredCamPos.set(
      player.pos.x + Math.sin(camState.yaw) * horizDist,
      player.pos.y + 1.45 + vertDist,
      player.pos.z + Math.cos(camState.yaw) * horizDist
    );

    if (gate.inside) gate.constrainCamera(player.pos, desiredCamPos);

    // Keep camera inside outer walls
    const camR = Math.hypot(desiredCamPos.x, desiredCamPos.z);
    if (camR > arena.arenaRadius - 0.3) {
      const s = (arena.arenaRadius - 0.3) / camR;
      desiredCamPos.x *= s;
      desiredCamPos.z *= s;
    }

    camState.pos.lerp(desiredCamPos, Math.min(1, dt * 14));
    tmpDesiredLook.set(player.pos.x, player.pos.y + 1.32, player.pos.z);
    if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
      tmpLockedLook.set(
        camState.lockedEnemy.root.position.x,
        1.15 * camState.lockedEnemy.scale,
        camState.lockedEnemy.root.position.z
      );
      tmpDesiredLook.lerp(tmpLockedLook, 0.28);
    }
    camState.lookAt.lerp(tmpDesiredLook, Math.min(1, dt * 16));

    camera.position.copy(camState.pos);
    if (camState.shake > 0.002 || camState.shakeVertical > 0.002) {
      camState.shakePhase += rawDt * 44;
      if (camState.shake > 0.002) {
        camera.position.x += Math.sin(camState.shakePhase * 1.13) * camState.shake * 0.72;
        camera.position.y += Math.cos(camState.shakePhase * 1.67) * camState.shake * 0.52;
        camState.shake *= Math.pow(0.0008, rawDt);
        if (camState.shake <= 0.002) camState.shake = 0;
      }
      if (camState.shakeVertical > 0.002) {
        camera.position.y -= Math.cos(camState.shakePhase * 0.92) * camState.shakeVertical * 0.85;
        camState.shakeVertical *= Math.pow(0.00045, rawDt);
        if (camState.shakeVertical <= 0.002) camState.shakeVertical = 0;
      }
    }
    if (camState.fovPunch > 0.01) {
      camera.fov = BASE_CAMERA_FOV + camState.fovPunch;
      camera.updateProjectionMatrix();
      camState.fovPunch *= Math.pow(0.0006, rawDt);
      if (camState.fovPunch <= 0.01) {
        camState.fovPunch = 0;
        camera.fov = BASE_CAMERA_FOV;
        camera.updateProjectionMatrix();
      }
    }
    camera.lookAt(camState.lookAt);
    if (camState.shakeRoll > 0.0004) {
      camera.rotation.z +=
        Math.sin(camState.shakePhase * 0.78) * camState.shakeRoll * camState.shakeRollSign;
      camState.shakeRoll *= Math.pow(0.0004, rawDt);
      if (camState.shakeRoll <= 0.0004) camState.shakeRoll = 0;
    }

    // Update Radial Parry Impact screen-space shockwave shader anchored at impact point
    if (parryImpactTimer > 0 && !gameState.paused && !gameState.dead) {
      parryImpactTimer = Math.max(0, parryImpactTimer - rawDt);
      const p = 1 - parryImpactTimer / parryImpactDuration;
      tmpParryProj.copy(parryImpactWorldPos).project(camera);
      if (tmpParryProj.z <= 1) {
        parryImpactPass.uniforms.uCenter.value.set(
          Math.max(0.06, Math.min(0.94, tmpParryProj.x * 0.5 + 0.5)),
          Math.max(0.06, Math.min(0.94, tmpParryProj.y * 0.5 + 0.5))
        );
      }
      parryImpactPass.uniforms.uAspect.value = window.innerWidth / Math.max(1, window.innerHeight);
      parryImpactPass.uniforms.uProgress.value = p;
      parryImpactPass.uniforms.uIntensity.value = Math.pow(1 - p, 1.35);
    } else if (parryImpactPass.uniforms.uIntensity.value > 0) {
      parryImpactPass.uniforms.uIntensity.value = 0;
    }

    // Update HUD Elements
    const aliveEnemies = enemyManager.getAliveEnemies();
    const drills = gameState.practiceMode ? Object.values(practiceState.drills) : null;
    const practiceDrillsDone = drills ? drills.filter(Boolean).length : 0;
    const practiceDrillsTotal = drills?.length || 8;
    const activeSkill = ACTIVE_SKILLS[player.activeSkillId] || ACTIVE_SKILLS.offensive;
    const hudSpeedPct = Math.round(
      ((speedStatsForGear.moveMult || 1.35) - 1) * 100
    );
    const hudDefensePct = Math.round(
      (defenseStatsForGear.mitigation || 0.42) * 100
    );
    hud.updateVitals({
      hp: player.hp,
      maxHp: player.maxHp,
      soul: player.soul,
      maxSoul: player.maxSoul,
      soulCost: activeSkill.cost,
      activeSkillId: activeSkill.id,
      activeSkillCosts: ACTIVE_SKILL_COSTS,
      casting: player.isSpecial ? player.specialSkillCast : null,
      castProgress: player.isSpecial ? player.specialTimer / player.specialDuration : 0,
      speedBuffTimer: player.speedBuffTimer,
      speedBuffPct: hudSpeedPct,
      defenseBuffTimer: player.defenseBuffTimer,
      defenseBuffPct: hudDefensePct,
      practiceMode: gameState.practiceMode,
      stamina: player.stamina,
      maxStamina: player.maxStamina,
      rollMinStamina: ROLL_MIN_STAMINA,
      wave: gameState.wave,
      mode: gameState.mode,
      aliveEnemiesCount: aliveEnemies.length,
      practiceDrillsDone,
      practiceDrillsTotal,
      soulsBalance: derivedStats.soulsBalance,
      soulShatterTimer: player.soulShatterTimer,
      estusCharges: player.estusCharges,
      maxEstus: player.maxEstus,
      isDrinkingEstus: player.isDrinkingEstus,
    });
    hud.updatePracticeHud({
      active: gameState.practiceMode,
      ...practiceState,
    });

    const activeStrike =
      player.activeSpecialStrike ||
      (player.comboStep > 0 ? COMBO_STRIKES[player.comboStep - 1] : null);
    hud.updateCombo({
      step: player.comboStep,
      name: activeStrike ? activeStrike.name : '',
      windowRatio: player.isAttacking
        ? 1.0
        : Math.max(0, player.comboWindowTimer / COMBO_WINDOW_SEC),
      active: player.comboStep > 0 && (player.isAttacking || player.comboWindowTimer > 0),
    });
    hud.updateHeavyCharge({
      active: player.isChargingHeavy && !gameState.paused && !gameState.dead,
      progress: heavyChargeProgress,
      sunderReady: heavyChargeProgress >= HEAVY_SUNDER_THRESHOLD,
      comboBoost: player.heavyChargeComboBoost,
      lowStamina:
        player.isChargingHeavy &&
        !(gameState.practiceMode && practiceState.infResources) &&
        player.stamina <= player.maxStamina * 0.25,
      overcharged: heavyChargeProgress >= 0.98,
    });

    const activeBoss = enemyManager.getActiveBoss();
    if (activeBoss?.phase2 && Math.random() < 0.38) {
      spawnSpectralParticles(activeBoss.root.position, 1.15, 1, 'abyss');
    }
    hud.updateBossBar(activeBoss);
    hud.updateLockOnReticle(camState.lockedEnemy, camera);
    hud.updateParryWindow({
      active: isParryWindow,
      progress: parryWindowProgress,
    });

    hud.updateMinimap({
      playerPos: player.pos,
      playerYaw: player.facingYaw,
      camYaw: camState.yaw,
      visualRadius: arena.getVisualRadius(),
      baseRadius: arena.baseRadius,
      radiusStep: arena.radiusStepPerWave,
      fullMapRadius: arena.fullMapRadius,
      wave: gameState.wave,
      obstacles: arena.obstacles,
      hazards: arena.hazards,
      enemies: aliveEnemies,
      bonfirePos: arena.bonfirePos,
      safeAreaRadius: arena.safeAreaRadius,
      sanctuaryPos: arena.sanctuaryPos,
      sanctuaryRadius: arena.sanctuaryRadius,
      npcs: arena.npcs,
      soulEcho: soulEchoState,
      mapId: arena.getWorldMap(),
      elapsed,
    });

    audio.updateSpatialAudio(dt, elapsed, {
      insideTower: gate.inside,
      playerPos: player.pos,
      camYaw: camState.yaw,
      arena,
      enemies: aliveEnemies,
      paused: gameState.paused || gameState.dead,
    });

    const inSafeAreaAudio = !gameState.practiceMode && isPlayerInSafeArea();
    audio.updateMusic(rawDt, {
      inCombat: aliveEnemies.length > 0 && !inSafeAreaAudio && !gameState.practiceMode,
      bossActive: Boolean(activeBoss),
      bossPhase2: Boolean(activeBoss?.phase2),
      inSafeArea: inSafeAreaAudio,
      paused: gameState.paused,
      dead: gameState.dead,
    });

    composer.render();
  }

  requestAnimationFrame(animate);
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}

initHusarSouls();
