import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { buildCitadelArena } from './scene/CitadelArenaBuilder.js';
import { buildHusarKnight, COMBO_STRIKES } from './scene/HusarKnightBuilder.js';
import { createCultistEnemyManager, resolveArenaBounds } from './scene/CultistEnemyManager.js';
import { buildSoulEcho } from './scene/SoulEchoBuilder.js';
import { createSoulSiphonTether } from './scene/SoulSiphonTether.js';
import { createCombatAudio } from './audio/CombatAudio.js';
import { createCombatHud } from './ui/CombatHud.js';
import { createModelAssetEditor } from './ui/ModelAssetEditor.js';
import { createLoadingScreen } from './ui/LoadingScreen.js';
import { createGameAssetManager } from './assets/GameAssetManager.js';
import { createVfxPreloader } from './assets/VfxPreloader.js';
import { createArmorySystem } from './systems/ArmorySystem.js';

const SOUL_SPECIAL_COST = 35;
const ROLL_MIN_STAMINA = 12;
const ROLL_STAMINA_COST = 22;
const COMBO_WINDOW_SEC = 1.15;
const PARRY_WINDOW_SEC = 0.22;
const SOUL_SHATTER_DURATION = 10.0;
const SOUL_SHATTER_RATE_MULT = 1.75;
const SOUL_ABSORPTION_BASE_PCT = 0.04; // 4% of maxSoul on Light Strike 1
const SOUL_ABSORPTION_COMBO_PCT = 0.07; // 7% of maxSoul on Light Strike 2 combo chain
const SOUL_ABSORPTION_BOSS_BONUS_PCT = 0.02; // +2% vs Bosses for longer encounters
const SOUL_ECHO_INTERACT_RADIUS = 2.5;
const SOUL_ECHO_STORAGE_KEY = 'husar_souls_echo_v1';
const DEATHS_STORAGE_KEY = 'husar_souls_deaths_v1';
const DEATH_HISTORY_STORAGE_KEY = 'husar_souls_death_history_v1';
const SETTINGS_STORAGE_KEY = 'husar_souls_settings_v1';
const MAX_RECENT_DEATHS = 25;

function loadGameSettings() {
  const defaults = {
    worldMap: 'citadel',
    bloomEnabled: true,
    shadowQuality: 'high',
  };
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      worldMap: parsed?.worldMap === 'highlands' ? 'highlands' : 'citadel',
      bloomEnabled: parsed?.bloomEnabled !== false,
      shadowQuality: parsed?.shadowQuality === 'balanced' ? 'balanced' : 'high',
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
        worldMap: settings.worldMap === 'highlands' ? 'highlands' : 'citadel',
        bloomEnabled: settings.bloomEnabled !== false,
        shadowQuality: settings.shadowQuality === 'balanced' ? 'balanced' : 'high',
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

function initHusarSouls() {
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.0));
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
  const enemyManager = createCultistEnemyManager(scene, arena);
  const soulEchoMesh = buildSoulEcho(scene);
  const soulSiphon = createSoulSiphonTether(scene);
  const tmpSiphonBladePos = new THREE.Vector3();
  const audio = createCombatAudio();
  const armory = createArmorySystem();
  let derivedStats = armory.getDerivedStats();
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
  function spawnSparks(origin, colorHex = 0xffd27a, count = 14) {
    sparkMat.color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % sparkCount;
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
  function spawnSpectralParticles(center, radius, count = 85, palette = 'soul') {
    for (let i = 0; i < count; i++) {
      const idx = spectralCursor;
      spectralCursor = (spectralCursor + 1) % spectralCount;
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      spectralPositions[idx * 3] = center.x + Math.cos(angle) * r;
      spectralPositions[idx * 3 + 1] = 0.25 + Math.random() * 1.15;
      spectralPositions[idx * 3 + 2] = center.z + Math.sin(angle) * r;

      const d = spectralData[idx];
      const outSpeed = 0.6 + Math.random() * 2.1;
      d.vx = Math.cos(angle) * outSpeed;
      d.vy = 0.42 + Math.random() * 0.78;
      d.vz = Math.sin(angle) * outSpeed;
      d.age = 0;
      d.life = 1.7 + Math.random() * 1.3;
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
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_DEATHS) : [];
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

  const gameState = {
    started: false,
    paused: true,
    dead: false,
    wave: 1,
    kills: 0,
    deaths: loadDeathsCount(),
    waveClearTimer: 0,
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

    // 8-Directional Roll
    isRolling: false,
    rollTimer: 0,
    rollDuration: 0.42,
    rollDir: new THREE.Vector3(0, 0, 1),
    rollLocalFwd: 1,
    rollLocalRight: 0,

    // Shield Block & Parry timing
    isBlocking: false,
    wasBlocking: false,
    blockStartTime: -10,

    // 5-Hit Chained Combo & Soul Absorption passive tracking
    isAttacking: false,
    comboStep: 0, // 1..5 when active
    lightComboHits: 0,
    attackTimer: 0,
    attackDuration: 0.36,
    hitEnemiesThisSwing: new Set(),
    comboWindowTimer: 0,
    bufferedAttack: false,

    // Special Soul Cleave
    isSpecial: false,
    specialTimer: 0,
    specialDuration: 0.52,
    didSpecialHit: false,

    // Hurt stagger
    hurtTimer: 0,
    hazardCooldown: 0,

    // Soul Shatter Buff (heavy-attack kill triggers particle burst + 10s 1.75x soul collection rate)
    soulShatterTimer: 0,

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

  function saveSoulEcho() {
    try {
      localStorage.setItem(SOUL_ECHO_STORAGE_KEY, JSON.stringify(soulEchoState));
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
      localStorage.removeItem(SOUL_ECHO_STORAGE_KEY);
    } catch (_err) {
      // Ignore
    }
  }

  function loadSoulEcho() {
    try {
      const raw = localStorage.getItem(SOUL_ECHO_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.active) {
        soulEchoState.active = true;
        soulEchoState.x = Number(parsed.x) || 0;
        soulEchoState.z = Number(parsed.z) || 0;
        soulEchoState.yaw = Number(parsed.yaw) || 0;
        soulEchoState.wave = Math.max(1, Number(parsed.wave) || 1);
        soulEchoState.kills = Math.max(0, Number(parsed.kills) || 0);
        soulEchoState.soul = Math.max(0, Number(parsed.soul) || 0);
        const clamped = new THREE.Vector3(soulEchoState.x, 0, soulEchoState.z);
        resolveArenaBounds(clamped, 1.0, arena);
        soulEchoState.x = clamped.x;
        soulEchoState.z = clamped.z;
        soulEchoMesh.showAt(clamped, soulEchoState.yaw);
      }
    } catch (_err) {
      // Ignore malformed storage
    }
  }
  loadSoulEcho();

  // Third-person camera state
  const camState = {
    yaw: Math.PI, // behind player at -Z looking toward +Z
    pitch: 0.34,
    distance: 5.4,
    pos: new THREE.Vector3(0, 2.8, -8.5),
    lookAt: new THREE.Vector3(0, 1.3, 0),
    shake: 0,
    lockedEnemy: null,
  };

  // -------------------------------------------------------------------------
  // 4. LOADING OVERLAY & HUD SETUP
  // -------------------------------------------------------------------------
  const loadingScreen = createLoadingScreen();
  let transitionInFlight = false;

  const hud = createCombatHud({
    onStart: () => {
      audio.unlock();
      if (audio.isMuted()) {
        const muted = audio.setMuted(false);
        hud.setMuteState(muted);
      }
      startOrResumeGame();
    },
    onRespawn: () => {
      audio.unlock();
      resetRun();
    },
    onToggleMute: () => {
      const next = audio.setMuted(!audio.isMuted());
      hud.setMuteState(next);
    },
    onOpenMenu: () => {
      if (gameState.dead) return;
      gameState.paused = true;
      hud.setWelcomeVisible(true, 'RESUME BATTLE');
      safeExitPointerLock();
    },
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
    onAttachAssetFiles: (files, target) => assetManager?.attachFiles(files, target) || [],
    onExportAssetSlot: (target) =>
      assetManager?.exportModel(target) || { ok: false, error: 'Asset manager unavailable.' },
    onResetAssetSlot: (target) => {
      assetManager?.resetSlot(target);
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
    onOpenSanctuary: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
    },
    onCloseSanctuary: () => {
      resumeIfNoModalOpen();
    },
    onInteractNpc: () => {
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
      let res = null;
      if (action === 'buyWeapon') {
        res = armory.buyWeapon(payload.templateId);
        if (res.ok) audio.playSanctuaryPurchase();
      } else if (action === 'buyArmor') {
        res = armory.buyArmor(payload.templateId);
        if (res.ok) audio.playSanctuaryPurchase();
      } else if (action === 'equip') {
        res = armory.equipItem(payload.uid);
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
    loadingScreen,
  });
  hud.updateDeaths(gameState.deaths);
  hud.syncSettingsUi(getSettingsState());

  function getSettingsState() {
    return {
      worldMap: settings.worldMap,
      audioEnabled: !audio.isMuted(),
      bloomEnabled: settings.bloomEnabled,
      shadowQuality: settings.shadowQuality,
    };
  }

  async function switchWorldMapWithLoading(nextMap) {
    if (transitionInFlight) return;
    transitionInFlight = true;
    const isHighlands = nextMap === 'highlands';
    const realmTitle = isHighlands ? 'Highland Wilds' : 'Ash Citadel';
    const prevPaused = gameState.paused;
    if (!gameState.dead) {
      gameState.paused = true;
    }
    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'REALM TRANSITION',
          title: `SHIFTING TO ${realmTitle.toUpperCase()}`,
          status: isHighlands
            ? 'Raising mountain peaks, pine groves & grass meadows...'
            : 'Assembling Ash Citadel battlements & rune monoliths...',
          progress: 18,
          theme: isHighlands ? 'emerald' : 'gold',
          minDurationMs: 420,
        },
        async (update) => {
          arena.setWorldMap(nextMap);
          update({
            progress: 58,
            status: 'Compiling realm lighting, fog & foliage shaders...',
          });
          renderer.compile(scene, camera);
          composer.render();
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
    if ('worldMap' in partial) {
      const nextMap = partial.worldMap === 'highlands' ? 'highlands' : 'citadel';
      if (nextMap !== settings.worldMap) {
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
      hud.setMuteState(muted);
    }
    saveGameSettings(settings);
    return getSettingsState();
  }

  function syncEquipmentStatsAndVisuals() {
    const prevMaxHp = player.maxHp;
    const prevMaxStamina = player.maxStamina;
    derivedStats = armory.getDerivedStats();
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
        !hud.isSettingsModalOpen() &&
        !modelEditor?.isOpen()
      ) {
        gameState.paused = false;
      }
    }
  }

  function grantSoulAndCurrency({ meterBase = 0, purseBonus = 0 } = {}) {
    const shatterMult = player.soulShatterTimer > 0 ? SOUL_SHATTER_RATE_MULT : 1.0;
    const totalMult = shatterMult * (derivedStats.soulGainMult || 1.0);
    const meterGain = Math.round(meterBase * totalMult);
    const purseGain = Math.round((meterBase + purseBonus) * totalMult);
    if (meterGain > 0) {
      player.soul = Math.min(player.maxSoul, player.soul + meterGain);
    }
    if (purseGain > 0) {
      armory.addSouls(purseGain);
      derivedStats.soulsBalance = armory.getDerivedStats().soulsBalance;
    }
    return { meterGain, purseGain, totalMult };
  }

  function triggerSoulShatter(worldPos, enemyScale = 1, isBoss = false) {
    player.soulShatterTimer = SOUL_SHATTER_DURATION;
    audio.playSoulShatter();
    hud.triggerWhiteFlash(0.24);
    camState.shake = Math.max(camState.shake, isBoss ? 0.34 : 0.24);

    // 3D Explosion of Particles + Expanding Shatter Shockwave Ring
    const burstOrigin = new THREE.Vector3(worldPos.x, 1.15 * enemyScale, worldPos.z);
    spawnSpectralParticles(worldPos, isBoss ? 3.2 : 2.35, isBoss ? 95 : 64, 'soul');
    spawnSparks(burstOrigin, 0x72f4ff, isBoss ? 38 : 26);
    spawnSparks(burstOrigin, 0xffe074, isBoss ? 24 : 16);
    hud.triggerSoulCollectionParticles(worldPos, enemyScale, camera, true);

    shatterRingMesh.position.set(worldPos.x, 0.24, worldPos.z);
    shatterRingMesh.scale.setScalar(1.0);
    shatterRingMat.opacity = 0.95;
    shatterRingMesh.visible = true;
    shatterRingTimer = shatterRingDuration;

    hud.showBanner('✦ SOUL SHATTER — +75% SOUL RATE FOR 10s!', 2100);
    hud.logCombatEvent(
      '✦ SOUL SHATTER! Heavy Kill erupted (+75% Soul Collection Rate for 10s)',
      'special'
    );
  }

  function findNearestNpc() {
    if (!arena.npcs || arena.npcs.length === 0) return null;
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

  function openSanctuaryForNpc(npc = null) {
    if (gameState.dead) return;
    gameState.paused = true;
    safeExitPointerLock();
    hud.setSanctuaryModalVisible(true, npc ? npc.defaultTab : null);
  }

  assetManager = createGameAssetManager({
    renderer,
    arena,
    knight,
    enemyManager,
    onLog: (msg, type) => hud.logCombatEvent(msg, type),
  });
  modelEditor = createModelAssetEditor({
    assetManager,
    loadingScreen,
    onOpen: () => {
      if (!gameState.dead) {
        gameState.paused = true;
      }
      safeExitPointerLock();
    },
    onClose: () => {
      resumeIfNoModalOpen();
    },
    onApplied: () => {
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
  });
  vfxPreloader.run((status) => {
    lastPreloaderStatus = status;
    hud.updatePreloader(status);
  });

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

  async function startOrResumeGame() {
    if (transitionInFlight) return;
    if (gameState.started) {
      gameState.paused = false;
      hud.setWelcomeVisible(false);
      tryRequestPointerLock();
      return;
    }

    transitionInFlight = true;
    const isHighlands = arena.getWorldMap() === 'highlands';
    const mapLabel = isHighlands ? 'Highland Wilds' : 'Ash Citadel';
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
          if (!vfxPreloader.isCompleted()) {
            await vfxPreloader.run((status) => {
              lastPreloaderStatus = status;
              hud.updatePreloader(status);
              update({
                progress: Math.min(72, Math.max(14, Math.round(status.progress * 0.72))),
                status: status.label,
              });
            });
          }
          update({ progress: 78, status: 'Spawning Wave 1 · The Hollow Cult...' });
          gameState.started = true;
          arena.setWaveExpansion(1);
          enemyManager.spawnWave(1);
          update({ progress: 92, status: 'Compiling world & combat VFX shaders...' });
          renderer.compile(scene, camera);
          composer.render();
          hud.setWelcomeVisible(false);
          gameState.paused = false;
        }
      );
      hud.showBanner('WAVE 1 — THE HOLLOW CULT');
      hud.logCombatEvent(`Entered ${mapLabel} · Wave 1 Begins`, 'system');
      if (soulEchoState.active) {
        hud.logCombatEvent('✧ Your Soul Echo awaits in the arena', 'special');
      }
    } finally {
      transitionInFlight = false;
    }
  }

  async function resetRun() {
    if (transitionInFlight) return;
    transitionInFlight = true;
    try {
      await loadingScreen.runTask(
        {
          eyebrow: 'BONFIRE RESPAWN',
          title: 'REKINDLING THE BONFIRE',
          status: 'Restoring Husar knight & resetting citadel wave...',
          progress: 24,
          theme: 'gold',
          minDurationMs: 380,
        },
        async (update) => {
          gameState.dead = false;
          gameState.paused = true;
          gameState.wave = 1;
          gameState.kills = 0;
          gameState.waveClearTimer = 0;

          player.pos.set(0, 0, -3.2);
          player.facingYaw = 0;
          player.hp = player.maxHp;
          player.soul = soulEchoState.active ? 15 : 40;
          player.stamina = player.maxStamina;
          player.isRolling = false;
          player.rollLocalFwd = 1;
          player.rollLocalRight = 0;
          player.isAttacking = false;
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
          player.isResting = false;
          player.restTimer = 0;
          player.wasInSafeArea = true;
          soulSiphon.clear();
          arena.setSafeAreaActive(true);
          hud.updateSafeAreaBadge(true);
          syncEquipmentStatsAndVisuals();

          camState.yaw = Math.PI;
          camState.pitch = 0.34;
          camState.lockedEnemy = null;
          chromaticPass.uniforms.uIntensity.value = 0;
          parryImpactPass.uniforms.uIntensity.value = 0;
          parryImpactTimer = 0;
          parrySlowMoTimer = 0;

          update({ progress: 65, status: 'Spawning Wave 1 & Soul Echo marker...' });
          hud.setDeathVisible(false);
          arena.setWaveExpansion(1);
          enemyManager.spawnWave(1);
          if (soulEchoState.active) {
            const clamped = new THREE.Vector3(soulEchoState.x, 0, soulEchoState.z);
            resolveArenaBounds(clamped, 1.0, arena);
            soulEchoState.x = clamped.x;
            soulEchoState.z = clamped.z;
            soulEchoMesh.showAt(clamped, soulEchoState.yaw);
          }

          update({ progress: 92, status: 'Warming realm lighting & shaders...' });
          renderer.compile(scene, camera);
          composer.render();
          gameState.paused = false;
        }
      );
      if (soulEchoState.active) {
        hud.showBanner('RISEN AT BONFIRE — RETRIEVE YOUR SOUL ECHO');
        hud.logCombatEvent('Risen at Bonfire · Seek your Soul Echo!', 'special');
      } else {
        hud.showBanner('WAVE 1 — THE HOLLOW CULT');
        hud.logCombatEvent('Risen at the Bonfire', 'system');
      }
    } finally {
      transitionInFlight = false;
    }
  }

  // -------------------------------------------------------------------------
  // 5. INPUT HANDLING (WASD, SPACE, L-SHIFT/RMB, R-SHIFT/LMB, E, Q)
  // -------------------------------------------------------------------------
  const keys = new Set();
  let mouseRightDown = false;

  function triggerMainAttack() {
    if (gameState.paused || gameState.dead || player.isRolling || player.isSpecial) return;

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
    player.isBlocking = false;
    player.comboStep = nextStep;
    if (nextStep >= 3) {
      player.lightComboHits = 0;
    }
    player.attackTimer = 0;
    player.attackDuration = strike.duration;
    player.hitEnemiesThisSwing.clear();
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

    audio.playSwing(nextStep);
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
    if (gameState.paused || gameState.dead || player.isRolling || player.isSpecial) return;
    if (player.stamina < ROLL_MIN_STAMINA) {
      camState.shake = Math.max(camState.shake, 0.24);
      hud.triggerStaminaDepletedFlash();
      audio.playStaminaDepleted();
      return;
    }

    player.stamina = Math.max(0, player.stamina - ROLL_STAMINA_COST);
    player.isRolling = true;
    player.rollTimer = 0;
    player.isAttacking = false;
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

    audio.playRoll();
    spawnSparks(new THREE.Vector3(player.pos.x, 0.2, player.pos.z), 0xaa9988, 10);
  }

  function triggerSoulSpecial() {
    if (gameState.paused || gameState.dead || player.isRolling || player.isAttacking || player.isSpecial) {
      return;
    }
    if (player.soul < SOUL_SPECIAL_COST) {
      hud.logCombatEvent(`Need ${SOUL_SPECIAL_COST} Soul for Soul Cleave`, 'system');
      return;
    }

    const soulRatioBeforeSpend = Math.max(0.2, Math.min(1, player.soul / player.maxSoul));
    player.soul = Math.max(0, player.soul - SOUL_SPECIAL_COST);
    player.isSpecial = true;
    player.specialTimer = 0;
    player.didSpecialHit = false;
    player.isBlocking = false;
    player.comboStep = 0;
    player.lightComboHits = 0;
    player.comboWindowTimer = 0;

    const target =
      camState.lockedEnemy && camState.lockedEnemy.state !== 'dead'
        ? camState.lockedEnemy
        : findNearestEnemy(6.0);
    if (target) {
      player.facingYaw = Math.atan2(
        target.root.position.x - player.pos.x,
        target.root.position.z - player.pos.z
      );
    }

    audio.playSoulSpecial();
    knight.triggerSoulConsumption(player.specialDuration);
    hud.triggerSoulConsumptionParticles(
      (outVec) => knight.getBladeWorldPosition(outVec),
      camera,
      soulRatioBeforeSpend
    );
    spawnSparks(new THREE.Vector3(player.pos.x, 1.15, player.pos.z), 0x62e8ff, 20);
  }

  function isPlayerInBonfireZone() {
    const dx = player.pos.x - arena.bonfirePos.x;
    const dz = player.pos.z - arena.bonfirePos.z;
    return dx * dx + dz * dz <= arena.bonfireRestRadius * arena.bonfireRestRadius;
  }

  function isPlayerInSafeArea() {
    const dx = player.pos.x - arena.safeAreaPos.x;
    const dz = player.pos.z - arena.safeAreaPos.z;
    const r = arena.safeAreaRadius || 4.6;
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

    if (restoredWave > gameState.wave) {
      gameState.wave = restoredWave;
      gameState.waveClearTimer = 0;
      camState.lockedEnemy = null;
      const expanded = arena.setWaveExpansion(gameState.wave);
      if (expanded) {
        audio.playArenaExpand();
        camState.shake = Math.max(camState.shake, 0.24);
      }
      enemyManager.spawnWave(gameState.wave);
      hud.showBanner(`SOUL ECHO RETRIEVED · WAVE ${gameState.wave} RESTORED`, 2800);
    } else {
      hud.showBanner('SOUL ECHO RETRIEVED', 2400);
    }

    const waveMsg = restoredWave > 1 ? `, Wave ${restoredWave}` : '';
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
    const tag = e.target?.tagName;
    const isTypingInField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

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
        resumeIfNoModalOpen();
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
      if (!gameState.dead && gameState.started) {
        gameState.paused = !gameState.paused;
        hud.setWelcomeVisible(gameState.paused, 'RESUME BATTLE');
        if (gameState.paused) {
          safeExitPointerLock();
        }
        return;
      }
    }

    if (isTypingInField) {
      return;
    }

    if (e.code === 'Enter') {
      if (
        hud.isDeathSummaryModalOpen() ||
        hud.isAssetModalOpen() ||
        hud.isSanctuaryModalOpen() ||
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
      if (gameState.paused) {
        e.preventDefault();
        audio.unlock();
        if (audio.isMuted()) {
          hud.setMuteState(audio.setMuted(false));
        }
        startOrResumeGame();
        return;
      }
    }

    if (e.code === 'KeyB' && !e.repeat && !gameState.dead) {
      if (
        !hud.isAssetModalOpen() &&
        !hud.isDeathSummaryModalOpen() &&
        !hud.isSettingsModalOpen() &&
        !modelEditor?.isOpen()
      ) {
        audio.unlock();
        if (hud.isSanctuaryModalOpen()) {
          hud.setSanctuaryModalVisible(false);
          resumeIfNoModalOpen();
        } else {
          openSanctuaryForNpc(findNearestNpc());
        }
        return;
      }
    }

    if (e.code === 'KeyM') {
      hud.setMuteState(audio.setMuted(!audio.isMuted()));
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
    } else if (e.code === 'ShiftLeft') {
      if (!e.repeat) player.blockStartTime = performance.now() * 0.001;
    } else if (e.code === 'KeyE') {
      if (!e.repeat) triggerSoulSpecial();
    } else if (e.code === 'KeyF') {
      if (!e.repeat) {
        const nearNpc = findNearestNpc();
        if (isPlayerNearSoulEcho()) {
          triggerRetrieveSoulEcho();
        } else if (nearNpc) {
          openSanctuaryForNpc(nearNpc);
        } else {
          triggerBonfireRest();
        }
      }
    } else if (e.code === 'KeyQ' || e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) toggleLockOn();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mouseRightDown = false;
  });

  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  renderer.domElement.addEventListener('mousedown', (e) => {
    audio.unlock();
    if (gameState.paused || gameState.dead) return;

    tryRequestPointerLock();

    if (e.button === 0) {
      // Left Mouse Button -> Main Attack / 5-Hit Combo
      triggerMainAttack();
    } else if (e.button === 2) {
      // Right Mouse Button Hold -> Shield Block
      mouseRightDown = true;
      player.blockStartTime = performance.now() * 0.001;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) {
      mouseRightDown = false;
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
    hud.setLockHint(isLocked);
  });

  document.addEventListener('pointerlockerror', () => {
    lastPointerLockExitMs = performance.now();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  // -------------------------------------------------------------------------
  // 6. MOVEMENT & COMBAT RESOLUTION
  // -------------------------------------------------------------------------
  const tmpCamFwd = new THREE.Vector3();
  const tmpCamRight = new THREE.Vector3();
  const tmpDesiredMove = new THREE.Vector3();
  const tmpUp = new THREE.Vector3(0, 1, 0);

  function computeEightWayMoveVector() {
    const fwdInput = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const rightInput = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    tmpDesiredMove.set(0, 0, 0);
    if (fwdInput === 0 && rightInput === 0) {
      return tmpDesiredMove;
    }
    tmpCamFwd.set(-Math.sin(camState.yaw), 0, -Math.cos(camState.yaw)).normalize();
    tmpCamRight.crossVectors(tmpCamFwd, tmpUp).normalize();
    tmpDesiredMove.addScaledVector(tmpCamFwd, fwdInput);
    tmpDesiredMove.addScaledVector(tmpCamRight, rightInput);
    if (tmpDesiredMove.lengthSq() > 0.001) {
      tmpDesiredMove.normalize();
    }
    return tmpDesiredMove;
  }

  function computeDesiredMoveVector() {
    return computeEightWayMoveVector();
  }

  function handleEnemyStrikePlayer(enemy) {
    if (gameState.dead || gameState.paused || isPlayerInSafeArea()) return;

    // Invulnerability frames during first 78% of dodge roll!
    if (player.isRolling && player.rollTimer / player.rollDuration <= 0.78) {
      hud.logCombatEvent(`💨 Dodged ${enemy.name}`, 'blocked');
      return;
    }

    const nowSec = performance.now() * 0.001;
    const rawDamage = enemy.attackDamage;
    const mitigatedIncoming = Math.max(
      1,
      Math.round(rawDamage * (1 - (derivedStats.armorReduction || 0)))
    );

    // Check Shield Block & Precise Parry Timing Window (Left Shift or Right Mouse Button)
    if (player.isBlocking) {
      const heldDuration = nowSec - player.blockStartTime;
      const isParry = heldDuration <= PARRY_WINDOW_SEC;

      if (isParry) {
        audio.playParryClang();
        const parrySoul = grantSoulAndCurrency({ meterBase: 20, purseBonus: 6 });
        camState.shake = Math.max(camState.shake, 0.28);
        knight.triggerShockwave(0xffe066, 0.38, false);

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

        spawnSparks(parryImpactWorldPos, 0xfff0a0, 34);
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
        if (enemy.justBecameRiposteVulnerable) {
          enemy.justBecameRiposteVulnerable = false;
          enemy.justStaggered = false;
          audio.playRiposteOpen();
          camState.shake = Math.max(camState.shake, 0.28);
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 1.35 * enemy.scale, enemy.root.position.z),
            0xffe45e,
            28
          );
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        }
        return;
      }

      // Standard Shield Block mitigates 85% incoming damage (after armor mitigation)
      const blockedAmt = Math.round(mitigatedIncoming * 0.85);
      const chipDmg = Math.max(1, mitigatedIncoming - blockedAmt);
      player.stamina = Math.max(0, player.stamina - 14);
      player.hp = Math.max(0, player.hp - chipDmg);
      audio.playBlock(false);
      camState.shake = 0.09;
      spawnSparks(
        new THREE.Vector3(player.pos.x, 1.1, player.pos.z),
        0xffd27a,
        12
      );
      hud.logCombatEvent(
        `🛡 Blocked ${enemy.name} → You -${chipDmg} HP (${blockedAmt} blocked)`,
        'blocked'
      );
    } else {
      // Unblocked incoming hit
      player.hp = Math.max(0, player.hp - mitigatedIncoming);
      player.hurtTimer = 0.28;
      camState.shake = 0.22;
      audio.playPlayerHurt();
      hud.triggerBloodSplatter(Math.min(1.25, 0.75 + mitigatedIncoming / 35));
      spawnSparks(
        new THREE.Vector3(player.pos.x, 1.05, player.pos.z),
        0xff3b48,
        12
      );
      hud.logCombatEvent(`🩸 ${enemy.name} → You -${mitigatedIncoming} HP`, 'incoming');
    }

    if (player.hp <= 0 && !gameState.dead) {
      triggerPlayerDeath(enemy.name || 'Hollow Cultist');
    }
  }

  function triggerPlayerDeath(cause = 'Hollow Cultist') {
    if (gameState.dead) return;
    gameState.dead = true;
    gameState.deaths += 1;
    saveDeathsCount(gameState.deaths);
    deathHistory.unshift({
      wave: gameState.wave,
      kills: gameState.kills,
      cause: String(cause || 'Hollow Cultist'),
      timestamp: Date.now(),
    });
    if (deathHistory.length > MAX_RECENT_DEATHS) {
      deathHistory.length = MAX_RECENT_DEATHS;
    }
    saveDeathHistory(deathHistory);
    hud.updateDeaths(gameState.deaths, true);
    if (hud.isDeathSummaryModalOpen()) {
      hud.renderDeathSummary({ totalDeaths: gameState.deaths, recentDeaths: deathHistory });
    }
    // Leave Soul Echo spectral remnant with lost progression at exact demise location
    soulEchoState.active = true;
    soulEchoState.x = player.pos.x;
    soulEchoState.z = player.pos.z;
    soulEchoState.yaw = player.facingYaw;
    soulEchoState.wave = gameState.wave;
    soulEchoState.kills = gameState.kills;
    soulEchoState.soul = Math.max(25, Math.floor(player.soul));
    saveSoulEcho();
    soulEchoMesh.showAt(player.pos, player.facingYaw);
    spawnSpectralParticles(player.pos, 1.4, 38, 'soul');
    hud.logCombatEvent(
      `✧ Soul Echo left behind (Wave ${soulEchoState.wave} · ${soulEchoState.kills} Slain · ${soulEchoState.soul} Soul)`,
      'special'
    );
    hud.updateSoulEchoPrompt({ visible: false });
    hud.setDeathVisible(true, gameState.wave, gameState.kills);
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
          const rawHazardDmg = isSpikes ? 14 : 12;
          const dmg = Math.max(1, Math.round(rawHazardDmg * (1 - (derivedStats.hazardResist || 0))));
          player.hazardCooldown = isSpikes ? 0.85 : 0.65;
          player.hp = Math.max(0, player.hp - dmg);
          player.hurtTimer = 0.22;
          camState.shake = Math.max(camState.shake, isSpikes ? 0.2 : 0.14);
          arena.triggerHazardVisual(h);
          audio.playHazardHit(h.type);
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
            triggerPlayerDeath(isSpikes ? 'Iron Spike Trap' : 'Burning Embers');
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
          const dmg = isSpikes ? 20 : 16;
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
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 0.85 * enemy.scale, enemy.root.position.z),
            isSpikes ? 0xe0e8ff : 0xff7b24,
            14
          );
          hud.logCombatEvent(
            isSpikes
              ? `▲ Spike Trap → ${enemy.name} -${dealt} HP`
              : `🔥 Burning Embers → ${enemy.name} -${dealt} HP`,
            'outgoing'
          );

          if (enemy.justEnteredPhase2) {
            enemy.justEnteredPhase2 = false;
            audio.playBossPhase2();
            camState.shake = Math.max(camState.shake, 0.32);
            hud.showBanner('PHASE II — ARCH-HOLLOW UNLEASHED');
            hud.logCombatEvent(`☠ PHASE II: ${enemy.name} Dark Aura Awakens!`, 'incoming');
            spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss');
          }

          if (enemy.state === 'dead') {
            gameState.kills++;
            const killGrant = grantSoulAndCurrency({
              meterBase: enemy.isBoss ? 25 : 10,
              purseBonus: enemy.isBoss ? 45 : 12,
            });
            audio.playEnemyDeath();
            hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
            if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
            hud.logCombatEvent(
              `☠ Slain ${enemy.name} (+${killGrant.meterGain} Soul, +${killGrant.purseGain} ◈)`,
              'system'
            );
          }
          break;
        }
      }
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
    const isHeavyAttack = strike.step >= 3 || strike.stagger >= 0.45;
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

        const baseScaledDmg =
          (strike.damage + (derivedStats.weaponDamageBonus || 0)) *
          (derivedStats.weaponDamageMult || 1.0) *
          (isHeavyAttack ? derivedStats.heavyDamageMult || 1.0 : 1.0);

        const hitDamage = isRiposte
          ? Math.round(baseScaledDmg * 2.15)
          : isBackstab
            ? Math.round(baseScaledDmg * 1.75)
            : isWeaponCrit
              ? Math.round(baseScaledDmg * 1.45)
              : Math.round(baseScaledDmg);

        const hitStagger =
          (isBackstab ? Math.max(strike.stagger, 0.7) : strike.stagger) *
          (derivedStats.staggerMult || 1.0);

        const knockDir = new THREE.Vector3(nx, 0, nz);
        const dmgDealt = enemyManager.applyDamage(
          enemy,
          hitDamage,
          knockDir,
          hitStagger
        );

        if (derivedStats.lifestealOnHit > 0) {
          player.hp = Math.min(player.maxHp, player.hp + derivedStats.lifestealOnHit);
        }

        if (isRiposte) {
          enemyManager.consumeRiposte(enemy);
        }

        if (wasStaggered) {
          audio.playShatter();
          hud.triggerWhiteFlash(0.28);
          camState.shake = Math.max(camState.shake, 0.2);
          spawnSparks(
            new THREE.Vector3(
              enemy.root.position.x,
              1.2 * enemy.scale,
              enemy.root.position.z
            ),
            0xf2fbff,
            22
          );
        }

        const soulBase =
          (strike.step === 5 ? 20 : 10 + strike.step * 2) +
          (isRiposte ? 14 : isBackstab ? 8 : isWeaponCrit ? 4 : 0);
        grantSoulAndCurrency({ meterBase: soulBase, purseBonus: 0 });

        // Soul Absorption Passive Trait: light attack combos return % of maxSoul to SOUL METER
        if (!isHeavyAttack) {
          player.lightComboHits += 1;
          const isChainedLight = strike.step === 2 || player.lightComboHits >= 2;
          let absorbPct = isChainedLight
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
          knight.getBladeWorldPosition(tmpSiphonBladePos);
          hud.triggerSoulCollectionParticles(
            tmpSiphonBladePos,
            1.0,
            camera,
            enemy.isBoss,
            isChainedLight ? 7 : 5,
            { delayOffset: 0.14, useExactY: true }
          );
          spawnSparks(tmpSiphonBladePos, 0x62e8ff, isChainedLight ? 10 : 6);
          hud.logCombatEvent(
            `✧ Soul Absorption: +${absorbedSoul} Soul (${pctLabel}% · ${isChainedLight ? 'Light Combo' : 'Light Strike'}${enemy.isBoss ? ' vs Boss' : ''})`,
            'special'
          );
        }

        if (isRiposte) {
          audio.playCriticalHit();
          camState.shake = Math.max(camState.shake, 0.34);
          spawnSparks(
            new THREE.Vector3(
              enemy.root.position.x,
              1.25 * enemy.scale,
              enemy.root.position.z
            ),
            0xffe14d,
            34
          );
          hud.logCombatEvent(
            `★ CRITICAL RIPOSTE! Strike ${strike.step}/5 → ${enemy.name} -${dmgDealt} HP`,
            'critical'
          );
        } else if (isBackstab) {
          audio.playCriticalHit();
          camState.shake = Math.max(camState.shake, 0.22);
          spawnSparks(
            new THREE.Vector3(
              enemy.root.position.x,
              1.18 * enemy.scale,
              enemy.root.position.z
            ),
            0xff66e5,
            24
          );
          hud.logCombatEvent(
            `★ CRITICAL BACKSTAB! Strike ${strike.step}/5 → ${enemy.name} -${dmgDealt} HP`,
            'critical'
          );
        } else if (isWeaponCrit) {
          audio.playCriticalHit();
          camState.shake = Math.max(camState.shake, 0.16);
          spawnSparks(
            new THREE.Vector3(
              enemy.root.position.x,
              1.15 * enemy.scale,
              enemy.root.position.z
            ),
            0xffb838,
            20
          );
          hud.logCombatEvent(
            `★ WEAPON CRIT! Strike ${strike.step}/5 → ${enemy.name} -${dmgDealt} HP`,
            'critical'
          );
        } else {
          audio.playHit(strike.step, strike.step >= 4);
          camState.shake = Math.max(camState.shake, 0.06 + strike.step * 0.028);
          spawnSparks(
            new THREE.Vector3(
              enemy.root.position.x,
              1.1 * enemy.scale,
              enemy.root.position.z
            ),
            strike.slashColor,
            12 + strike.step * 2
          );
          const isFinisher = strike.step === 5;
          hud.logCombatEvent(
            `⚔ Strike ${strike.step}/5 (${strike.name}) → ${enemy.name} -${dmgDealt} HP`,
            isFinisher ? 'finisher' : 'outgoing'
          );
        }

        if (enemy.justBecameRiposteVulnerable) {
          enemy.justBecameRiposteVulnerable = false;
          enemy.justStaggered = false;
          audio.playRiposteOpen();
          camState.shake = Math.max(camState.shake, 0.28);
          spawnSparks(
            new THREE.Vector3(
              enemy.root.position.x,
              1.35 * enemy.scale,
              enemy.root.position.z
            ),
            0xffe45e,
            28
          );
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        } else if (enemy.justStaggered) {
          enemy.justStaggered = false;
          camState.shake = Math.max(camState.shake, 0.14);
          hud.logCombatEvent(`⚡ Staggered ${enemy.name}!`, 'system');
        }

        if (enemy.justEnteredPhase2) {
          enemy.justEnteredPhase2 = false;
          audio.playBossPhase2();
          camState.shake = Math.max(camState.shake, 0.32);
          hud.showBanner('PHASE II — ARCH-HOLLOW UNLEASHED');
          hud.logCombatEvent(`☠ PHASE II: ${enemy.name} Dark Aura Awakens!`, 'incoming');
          spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss');
        }

        if (enemy.state === 'dead') {
          gameState.kills++;
          const killGrant = grantSoulAndCurrency({
            meterBase: enemy.isBoss ? 25 : 10,
            purseBonus: enemy.isBoss ? 50 : 14,
          });
          audio.playEnemyDeath();
          hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
          if (isHeavyAttack) {
            triggerSoulShatter(enemy.root.position, enemy.scale, enemy.isBoss);
          }
          if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
          hud.logCombatEvent(
            `☠ Slain ${enemy.name} (+${killGrant.meterGain} Soul, +${killGrant.purseGain} ◈)`,
            'system'
          );
        }
      }
    }
  }

  function resolveSoulSpecialHits() {
    const specialDamage = Math.round(
      (68 + (derivedStats.weaponDamageBonus || 0) * 0.85) *
        (derivedStats.weaponDamageMult || 1.0) *
        (derivedStats.heavyDamageMult || 1.0)
    );
    const specialRange = 4.4 + (derivedStats.reachBonus || 0) * 0.6;
    knight.triggerShockwave(0x52e0ff, 0.55, true);
    camState.shake = 0.28;
    // Spawn lingering spectral particles across the Soul Cleave area that slowly drift up and dissipate
    spawnSpectralParticles(player.pos, specialRange * 0.92, 90, 'soul');
    // Radial burst of Soul sparks expanding around player
    for (let a = 0; a < 12; a++) {
      const theta = (a / 12) * Math.PI * 2;
      spawnSparks(
        new THREE.Vector3(
          player.pos.x + Math.cos(theta) * 1.15,
          1.05,
          player.pos.z + Math.sin(theta) * 1.15
        ),
        0x70ecff,
        3
      );
    }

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
          ? Math.round(specialDamage * 1.8)
          : isCritical
            ? Math.round(specialDamage * 1.65)
            : specialDamage;
        const nx = dist > 0.001 ? dx / dist : 0;
        const nz = dist > 0.001 ? dz / dist : 1;
        const dmg = enemyManager.applyDamage(
          enemy,
          finalDmg,
          new THREE.Vector3(nx, 0, nz),
          0.95 * (derivedStats.staggerMult || 1.0)
        );
        if (wasStaggered) {
          audio.playShatter();
          hud.triggerWhiteFlash(0.28);
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 1.2 * enemy.scale, enemy.root.position.z),
            0xf2fbff,
            22
          );
        }
        if (isRiposte) {
          enemyManager.consumeRiposte(enemy);
          audio.playCriticalHit();
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 1.25 * enemy.scale, enemy.root.position.z),
            0xffe14d,
            32
          );
          hud.logCombatEvent(
            `★ CRITICAL RIPOSTE CLEAVE! → ${enemy.name} -${dmg} HP`,
            'critical'
          );
        } else if (isCritical) {
          audio.playCriticalHit();
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 1.2, enemy.root.position.z),
            0xff66e5,
            26
          );
          hud.logCombatEvent(
            `★ CRITICAL SOUL CLEAVE! → ${enemy.name} -${dmg} HP`,
            'critical'
          );
        } else {
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 1.15, enemy.root.position.z),
            0x66e6ff,
            20
          );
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
          spawnSparks(
            new THREE.Vector3(enemy.root.position.x, 1.35 * enemy.scale, enemy.root.position.z),
            0xffe45e,
            28
          );
          hud.showBanner('STUN BROKEN — CRITICAL RIPOSTE OPEN!', 2200);
          hud.logCombatEvent(`✦ STUN BROKEN! ${enemy.name} vulnerable to Riposte!`, 'critical');
        } else if (enemy.justStaggered) {
          enemy.justStaggered = false;
          camState.shake = Math.max(camState.shake, 0.18);
        }
        if (enemy.justEnteredPhase2) {
          enemy.justEnteredPhase2 = false;
          audio.playBossPhase2();
          camState.shake = Math.max(camState.shake, 0.32);
          hud.showBanner('PHASE II — ARCH-HOLLOW UNLEASHED');
          hud.logCombatEvent(`☠ PHASE II: ${enemy.name} Dark Aura Awakens!`, 'incoming');
          spawnSpectralParticles(enemy.root.position, 2.4, 48, 'abyss');
        }
        if (enemy.state === 'dead') {
          gameState.kills++;
          const killGrant = grantSoulAndCurrency({
            meterBase: enemy.isBoss ? 25 : 10,
            purseBonus: enemy.isBoss ? 50 : 14,
          });
          audio.playEnemyDeath();
          hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
          triggerSoulShatter(enemy.root.position, enemy.scale, enemy.isBoss);
          if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
          hud.logCombatEvent(
            `☠ Slain ${enemy.name} (+${killGrant.meterGain} Soul, +${killGrant.purseGain} ◈)`,
            'system'
          );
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
  let lastTime = performance.now();
  let elapsed = 0;
  let parryImpactTimer = 0;
  const parryImpactDuration = 0.38;
  let parrySlowMoTimer = 0;
  const parrySlowMoDuration = 0.26;
  const parryImpactWorldPos = new THREE.Vector3();
  const tmpParryEnemyPos = new THREE.Vector3();
  const tmpParryProj = new THREE.Vector3();

  function animate(now) {
    requestAnimationFrame(animate);
    const rawDt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;

    let timeScale = 1.0;
    if (!gameState.paused && !gameState.dead && parrySlowMoTimer > 0) {
      parrySlowMoTimer = Math.max(0, parrySlowMoTimer - rawDt);
      const slowP = 1 - parrySlowMoTimer / parrySlowMoDuration;
      timeScale =
        slowP < 0.28
          ? 0.14
          : THREE.MathUtils.lerp(0.14, 1.0, THREE.MathUtils.smoothstep(slowP, 0.28, 1.0));
    }
    const dt = rawDt * timeScale;
    elapsed += dt;

    arena.update(elapsed, dt);

    // Update Spark Particles
    for (let i = 0; i < sparkCount; i++) {
      if (sparkAges[i] > 0) {
        sparkAges[i] -= dt;
        sparkPositions[i * 3] += sparkVelocities[i].x * dt;
        sparkPositions[i * 3 + 1] += sparkVelocities[i].y * dt;
        sparkPositions[i * 3 + 2] += sparkVelocities[i].z * dt;
        sparkVelocities[i].y -= 12.0 * dt;
        if (sparkAges[i] <= 0) {
          sparkPositions[i * 3 + 1] = -999;
        }
      }
    }
    sparkGeo.attributes.position.needsUpdate = true;

    // Update Lingering Spectral Particles (Soul Cleave & Boss Dark Aura wisps)
    let spectralUpdated = false;
    for (let i = 0; i < spectralCount; i++) {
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

    // Emit subtle rising abyssal wisps from active Boss in Phase 2
    const activeBoss = enemyManager.getActiveBoss();
    if (activeBoss && activeBoss.phase2 && Math.random() < 0.38) {
      spawnSpectralParticles(activeBoss.root.position, 1.15, 1, 'abyss');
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

      // Optional arrow-key camera orbit fallback when not using mouse lock
      if (keys.has('ArrowLeft')) camState.yaw += 2.2 * dt;
      if (keys.has('ArrowRight')) camState.yaw -= 2.2 * dt;
      if (keys.has('ArrowUp')) camState.pitch = Math.max(0.08, camState.pitch - 1.4 * dt);
      if (keys.has('ArrowDown')) camState.pitch = Math.min(0.92, camState.pitch + 1.4 * dt);

      // Update Shield Block hold state (LeftShift OR Right Mouse Button) & exact Parry initiation time
      const holdingBlock = keys.has('ShiftLeft') || mouseRightDown;
      player.isBlocking =
        holdingBlock && !player.isRolling && !player.isAttacking && !player.isSpecial;
      if (player.isBlocking && !player.wasBlocking) {
        player.blockStartTime = performance.now() * 0.001;
      }
      player.wasBlocking = player.isBlocking;

      // Regenerate Stamina when not rolling
      if (!player.isRolling) {
        const regenRate = (player.isBlocking ? 14 : 34) * (derivedStats.staminaRegenMult || 1.0);
        player.stamina = Math.min(player.maxStamina, player.stamina + regenRate * dt);
      }

      if (player.hurtTimer > 0) {
        player.hurtTimer = Math.max(0, player.hurtTimer - dt);
      }

      // Combo Chain Window Decay (if player delays too long, sequence resets to Strike 1!)
      if (!player.isAttacking && player.comboWindowTimer > 0) {
        player.comboWindowTimer = Math.max(0, player.comboWindowTimer - dt);
        if (player.comboWindowTimer === 0) {
          player.comboStep = 0;
          player.lightComboHits = 0;
        }
      }

      // Cancel resting if player moves, blocks, rolls, or attacks
      const hasMoveInput = keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD');
      if (player.isResting && (hasMoveInput || holdingBlock || player.isRolling || player.isAttacking || player.isSpecial)) {
        player.isResting = false;
        player.restTimer = 0;
      }

      // Player Movement / Rest / Roll / Attack State Machine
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
          audio.playBonfireRest();
          knight.triggerShockwave(0xffb84d, 0.48);
          spawnSparks(new THREE.Vector3(player.pos.x, 1.1, player.pos.z), 0xffd27a, 22);
          hud.logCombatEvent('🔥 Rested at Bonfire — Vitality & Soul Restored', 'system');
        }
      } else if (player.isRolling) {
        player.rollTimer += dt;
        const rollSpeed = 9.4 * (1 - 0.35 * (player.rollTimer / player.rollDuration));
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
        const strike = COMBO_STRIKES[player.comboStep - 1];
        const p = player.attackTimer / player.attackDuration;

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

        // Strike 5 shockwave on slam impact
        if (strike.step === 5 && p >= 0.54 && p <= 0.62) {
          knight.triggerShockwave(0xff6b2b, 0.36);
        }

        if (player.attackTimer >= player.attackDuration) {
          player.isAttacking = false;
          player.comboWindowTimer = COMBO_WINDOW_SEC;
          if (player.bufferedAttack) {
            startNextComboStrike();
          }
        }
      } else {
        // Free WASD locomotion
        const moveVec = computeDesiredMoveVector();
        if (moveVec.lengthSq() > 0.001) {
          const maxSpd =
            (player.isBlocking ? 3.5 : 5.6) * (derivedStats.moveSpeedMult || 1.0);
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
      resolveArenaBounds(player.pos, 0.48, arena);

      // Bonfire Safe Area Check & Wave Reset on Entry
      const inSafeArea = isPlayerInSafeArea();
      arena.setSafeAreaActive(inSafeArea);
      hud.updateSafeAreaBadge(inSafeArea);
      if (inSafeArea && !player.wasInSafeArea) {
        const hadWaveProgress = gameState.started && (gameState.wave > 1 || enemyManager.hasWaveProgressed());
        gameState.wave = 1;
        gameState.waveClearTimer = 0;
        camState.lockedEnemy = null;
        if (hadWaveProgress) {
          arena.setWaveExpansion(1);
          enemyManager.spawnWave(1);
          audio.playSafeAreaReset();
          hud.showBanner('BONFIRE SAFE AREA — WAVE RESET TO WAVE 1', 2600);
          hud.logCombatEvent('✦ Entered Bonfire Safe Area — Wave reset to Wave 1', 'special');
        }
      }
      player.wasInSafeArea = inSafeArea;

      // Bonfire, Soul Echo & Citadel Sanctuary NPC Proximity Check
      const nearSoulEcho = isPlayerNearSoulEcho();
      const nearNpc = findNearestNpc();
      const inBonfireZone = isPlayerInBonfireZone();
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
      hud.updateNpcInteractPrompt({
        visible: Boolean(nearNpc) && !nearSoulEcho && !player.isResting,
        label: nearNpc ? `SPEAK TO ${nearNpc.name.toUpperCase()}` : '',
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
      resolveHazardDamage(dt);

      // Wave progression check
      if (gameState.started && enemyManager.getAliveEnemies().length === 0) {
        gameState.waveClearTimer += dt;
        if (gameState.waveClearTimer > 1.8) {
          gameState.waveClearTimer = 0;
          gameState.wave++;
          // Restore HP & grant Soul + Purse reward on wave clear
          player.hp = Math.min(player.maxHp, player.hp + 35);
          const waveGrant = grantSoulAndCurrency({
            meterBase: 20,
            purseBonus: 28 + gameState.wave * 8,
          });
          const expanded = arena.setWaveExpansion(gameState.wave);
          if (expanded) {
            audio.playArenaExpand();
            camState.shake = Math.max(camState.shake, 0.28);
            const newRadius = Math.round(arena.getWaveRadius(gameState.wave));
            hud.logCombatEvent(
              `⛩ Arena Expanded! New routes & ruins revealed (Radius ${newRadius}m)`,
              'special'
            );
          }
          enemyManager.spawnWave(gameState.wave);
          const realmLabel =
            arena.getWorldMap() === 'highlands' ? 'HIGHLANDS EXPAND' : 'CITADEL EXPANDS';
          const msg =
            gameState.wave === 2
              ? `WAVE 2 — ${realmLabel} · ARCH-HOLLOW PRELATE`
              : `WAVE ${gameState.wave} — ${realmLabel} · THE ASH LEGION`;
          hud.showBanner(msg);
          hud.logCombatEvent(
            `Wave ${gameState.wave} Started (+35 HP, +${waveGrant.meterGain} Soul, +${waveGrant.purseGain} ◈)`,
            'system'
          );
        }
      }
    }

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

    const nowAnimSec = performance.now() * 0.001;
    const blockHeldSec = nowAnimSec - player.blockStartTime;
    const isParryWindow =
      !gameState.paused &&
      !gameState.dead &&
      player.isBlocking &&
      blockHeldSec <= PARRY_WINDOW_SEC;
    const parryWindowProgress = isParryWindow
      ? Math.max(0, Math.min(1, blockHeldSec / PARRY_WINDOW_SEC))
      : 0;

    knight.root.position.copy(player.pos);
    knight.root.rotation.y = player.facingYaw;
    knight.updateAnimation(dt, {
      moveSpeed: player.moveSpeed,
      isBlocking: player.isBlocking,
      isParryWindow,
      isRolling: player.isRolling,
      rollProgress,
      rollLocalFwd: player.rollLocalFwd,
      rollLocalRight: player.rollLocalRight,
      iFrameIntensity,
      isAttacking: player.isAttacking,
      comboStep: player.comboStep || 1,
      attackProgress: player.isAttacking ? player.attackTimer / player.attackDuration : 0,
      isSpecial: player.isSpecial,
      specialProgress: player.isSpecial ? player.specialTimer / player.specialDuration : 0,
      isResting: player.isResting,
      hurtTimer: player.hurtTimer,
      elapsed,
    });

    // Update 3D Soul-Siphon Tethers linking struck enemies to the player's weapon blade
    soulSiphon.update(dt, elapsed, (outVec) => knight.getBladeWorldPosition(outVec));

    // Update 3rd-Person Camera (with Lock-On framing & Impact Shake)
    if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
      const toEnemyX = camState.lockedEnemy.root.position.x - player.pos.x;
      const toEnemyZ = camState.lockedEnemy.root.position.z - player.pos.z;
      const desiredCamYaw = Math.atan2(-toEnemyX, -toEnemyZ);
      camState.yaw = lerpAngle(camState.yaw, desiredCamYaw, dt * 6.5);
    }

    const horizDist = Math.cos(camState.pitch) * camState.distance;
    const vertDist = Math.sin(camState.pitch) * camState.distance;
    const desiredCamPos = new THREE.Vector3(
      player.pos.x + Math.sin(camState.yaw) * horizDist,
      player.pos.y + 1.45 + vertDist,
      player.pos.z + Math.cos(camState.yaw) * horizDist
    );

    // Keep camera inside outer walls
    const camR = Math.hypot(desiredCamPos.x, desiredCamPos.z);
    if (camR > arena.arenaRadius - 0.3) {
      const s = (arena.arenaRadius - 0.3) / camR;
      desiredCamPos.x *= s;
      desiredCamPos.z *= s;
    }

    camState.pos.lerp(desiredCamPos, Math.min(1, dt * 14));
    const desiredLook = new THREE.Vector3(player.pos.x, player.pos.y + 1.32, player.pos.z);
    if (camState.lockedEnemy && camState.lockedEnemy.state !== 'dead') {
      desiredLook.lerp(
        new THREE.Vector3(
          camState.lockedEnemy.root.position.x,
          1.15 * camState.lockedEnemy.scale,
          camState.lockedEnemy.root.position.z
        ),
        0.28
      );
    }
    camState.lookAt.lerp(desiredLook, Math.min(1, dt * 16));

    camera.position.copy(camState.pos);
    if (camState.shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * camState.shake;
      camera.position.y += (Math.random() - 0.5) * camState.shake;
      camState.shake *= Math.pow(0.001, dt);
    }
    camera.lookAt(camState.lookAt);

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
    hud.updateVitals({
      hp: player.hp,
      maxHp: player.maxHp,
      soul: player.soul,
      maxSoul: player.maxSoul,
      soulCost: SOUL_SPECIAL_COST,
      stamina: player.stamina,
      maxStamina: player.maxStamina,
      rollMinStamina: ROLL_MIN_STAMINA,
      wave: gameState.wave,
      kills: gameState.kills,
      soulsBalance: derivedStats.soulsBalance,
      soulShatterTimer: player.soulShatterTimer,
    });

    const activeStrike = player.comboStep > 0 ? COMBO_STRIKES[player.comboStep - 1] : null;
    hud.updateCombo({
      step: player.comboStep,
      name: activeStrike ? activeStrike.name : '',
      windowRatio: player.isAttacking
        ? 1.0
        : Math.max(0, player.comboWindowTimer / COMBO_WINDOW_SEC),
      active: player.comboStep > 0 && (player.isAttacking || player.comboWindowTimer > 0),
    });

    hud.updateBossBar(enemyManager.getActiveBoss());
    hud.updateLockOnReticle(camState.lockedEnemy, camera);
    hud.updateParryWindow({
      active: isParryWindow,
      progress: parryWindowProgress,
    });

    const aliveEnemies = enemyManager.getAliveEnemies();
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
      soulEcho: soulEchoState,
      mapId: arena.getWorldMap(),
      elapsed,
    });

    audio.updateSpatialAudio(dt, elapsed, {
      playerPos: player.pos,
      camYaw: camState.yaw,
      arena,
      enemies: aliveEnemies,
      paused: gameState.paused || gameState.dead,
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
