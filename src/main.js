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
import { createCombatAudio } from './audio/CombatAudio.js';
import { createCombatHud } from './ui/CombatHud.js';
import { createGameAssetManager } from './assets/GameAssetManager.js';

const SOUL_SPECIAL_COST = 35;
const COMBO_WINDOW_SEC = 1.15;
const PARRY_WINDOW_SEC = 0.22;
const SOUL_ECHO_INTERACT_RADIUS = 2.5;
const SOUL_ECHO_STORAGE_KEY = 'husar_souls_echo_v1';
const DEATHS_STORAGE_KEY = 'husar_souls_deaths_v1';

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
  composer.addPass(new OutputPass());

  // -------------------------------------------------------------------------
  // 2. ARENA, WINGED HUSAR PLAYER, ENEMY MANAGER & AUDIO
  // -------------------------------------------------------------------------
  const arena = buildCitadelArena(scene);
  const knight = buildHusarKnight(scene);
  const enemyManager = createCultistEnemyManager(scene, arena);
  const soulEchoMesh = buildSoulEcho(scene);
  const audio = createCombatAudio();
  let assetManager = null;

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

    // Roll
    isRolling: false,
    rollTimer: 0,
    rollDuration: 0.44,
    rollDir: new THREE.Vector3(0, 0, 1),

    // Shield Block & Parry timing
    isBlocking: false,
    wasBlocking: false,
    blockStartTime: -10,

    // 5-Hit Chained Combo
    isAttacking: false,
    comboStep: 0, // 1..5 when active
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

    // Bonfire Rest
    isResting: false,
    restTimer: 0,
    restDuration: 1.5,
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
  // 4. HUD SETUP
  // -------------------------------------------------------------------------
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
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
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
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    },
    onCloseAssets: () => {
      if (gameState.started && !gameState.dead) {
        const welcomeOpen = !document
          .getElementById('welcome-dialog-overlay')
          ?.classList.contains('hidden');
        if (!welcomeOpen) {
          gameState.paused = false;
        }
      }
    },
    onAttachAssetFiles: (files, target) => assetManager?.attachFiles(files, target) || [],
    onResetAssetSlot: (target) => {
      assetManager?.resetSlot(target);
      hud.logCombatEvent(`↺ Reset asset slot: ${target}`, 'system');
    },
    getAssetSlotsState: () => assetManager?.getSlotsState() || [],
  });
  hud.updateDeaths(gameState.deaths);

  assetManager = createGameAssetManager({
    renderer,
    arena,
    knight,
    enemyManager,
    onLog: (msg, type) => hud.logCombatEvent(msg, type),
  });
  assetManager.loadManifest('./assets/asset-manifest.json').then(() => {
    hud.renderAssetSlots();
  });

  function startOrResumeGame() {
    gameState.paused = false;
    hud.setWelcomeVisible(false);
    if (!gameState.started) {
      gameState.started = true;
      arena.setWaveExpansion(1);
      enemyManager.spawnWave(1);
      hud.showBanner('WAVE 1 — THE HOLLOW CULT');
      hud.logCombatEvent('Entered Ash Citadel · Wave 1 Begins', 'system');
      if (soulEchoState.active) {
        hud.logCombatEvent('✧ Your Soul Echo awaits in the arena', 'special');
      }
    }
    try {
      renderer.domElement.requestPointerLock?.();
    } catch (_e) {
      // Optional pointer lock
    }
  }

  function resetRun() {
    gameState.dead = false;
    gameState.paused = false;
    gameState.wave = 1;
    gameState.kills = 0;
    gameState.waveClearTimer = 0;

    player.pos.set(0, 0, -3.2);
    player.facingYaw = 0;
    player.hp = player.maxHp;
    player.soul = soulEchoState.active ? 15 : 40;
    player.stamina = player.maxStamina;
    player.isRolling = false;
    player.isAttacking = false;
    player.isSpecial = false;
    player.isBlocking = false;
    player.wasBlocking = false;
    player.comboStep = 0;
    player.comboWindowTimer = 0;
    player.bufferedAttack = false;
    player.hurtTimer = 0;
    player.hazardCooldown = 0;
    player.isResting = false;
    player.restTimer = 0;

    camState.yaw = Math.PI;
    camState.pitch = 0.34;
    camState.lockedEnemy = null;
    chromaticPass.uniforms.uIntensity.value = 0;

    hud.setDeathVisible(false);
    arena.setWaveExpansion(1);
    enemyManager.spawnWave(1);
    if (soulEchoState.active) {
      const clamped = new THREE.Vector3(soulEchoState.x, 0, soulEchoState.z);
      resolveArenaBounds(clamped, 1.0, arena);
      soulEchoState.x = clamped.x;
      soulEchoState.z = clamped.z;
      soulEchoMesh.showAt(clamped, soulEchoState.yaw);
      hud.showBanner('RISEN AT BONFIRE — RETRIEVE YOUR SOUL ECHO');
      hud.logCombatEvent('Risen at Bonfire · Seek your Soul Echo!', 'special');
    } else {
      hud.showBanner('WAVE 1 — THE HOLLOW CULT');
      hud.logCombatEvent('Risen at the Bonfire', 'system');
    }

    try {
      renderer.domElement.requestPointerLock?.();
    } catch (_e) {
      // Optional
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

  function triggerRoll() {
    if (gameState.paused || gameState.dead || player.isRolling || player.isSpecial) return;
    if (player.stamina < 12) {
      camState.shake = Math.max(camState.shake, 0.24);
      hud.triggerStaminaDepletedFlash();
      audio.playStaminaDepleted();
      return;
    }

    player.stamina = Math.max(0, player.stamina - 22);
    player.isRolling = true;
    player.rollTimer = 0;
    player.isAttacking = false;
    player.isBlocking = false;
    player.bufferedAttack = false;

    const moveDir = computeDesiredMoveVector();
    if (moveDir.lengthSq() > 0.01) {
      player.rollDir.copy(moveDir).normalize();
      player.facingYaw = Math.atan2(player.rollDir.x, player.rollDir.z);
    } else {
      player.rollDir.set(Math.sin(player.facingYaw), 0, Math.cos(player.facingYaw));
    }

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

    player.soul = Math.max(0, player.soul - SOUL_SPECIAL_COST);
    player.isSpecial = true;
    player.specialTimer = 0;
    player.didSpecialHit = false;
    player.isBlocking = false;
    player.comboStep = 0;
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
    spawnSparks(new THREE.Vector3(player.pos.x, 1.15, player.pos.z), 0x62e8ff, 20);
  }

  function isPlayerInBonfireZone() {
    const dx = player.pos.x - arena.bonfirePos.x;
    const dz = player.pos.z - arena.bonfirePos.z;
    return dx * dx + dz * dz <= arena.bonfireRestRadius * arena.bonfireRestRadius;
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
    if (e.code === 'Enter') {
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

    if (e.code === 'Escape') {
      if (hud.isAssetModalOpen()) {
        hud.setAssetModalVisible(false);
        if (gameState.started && !gameState.dead) {
          const welcomeOpen = !document
            .getElementById('welcome-dialog-overlay')
            ?.classList.contains('hidden');
          if (!welcomeOpen) gameState.paused = false;
        }
        return;
      }
      if (!gameState.dead && gameState.started) {
        gameState.paused = !gameState.paused;
        hud.setWelcomeVisible(gameState.paused, 'RESUME BATTLE');
        if (gameState.paused && document.pointerLockElement) {
          document.exitPointerLock();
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
        if (isPlayerNearSoulEcho()) {
          triggerRetrieveSoulEcho();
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

    if (!document.pointerLockElement && renderer.domElement.requestPointerLock) {
      try {
        renderer.domElement.requestPointerLock();
      } catch (_err) {
        // Ignore
      }
    }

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
    hud.setLockHint(document.pointerLockElement === renderer.domElement);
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

  function computeDesiredMoveVector() {
    tmpCamFwd.set(-Math.sin(camState.yaw), 0, -Math.cos(camState.yaw)).normalize();
    tmpCamRight.crossVectors(tmpCamFwd, tmpUp).normalize();
    tmpDesiredMove.set(0, 0, 0);

    if (keys.has('KeyW')) tmpDesiredMove.add(tmpCamFwd);
    if (keys.has('KeyS')) tmpDesiredMove.sub(tmpCamFwd);
    if (keys.has('KeyD')) tmpDesiredMove.add(tmpCamRight);
    if (keys.has('KeyA')) tmpDesiredMove.sub(tmpCamRight);

    if (tmpDesiredMove.lengthSq() > 0.001) {
      tmpDesiredMove.normalize();
    }
    return tmpDesiredMove;
  }

  function handleEnemyStrikePlayer(enemy) {
    if (gameState.dead || gameState.paused) return;

    // Invulnerability frames during first 78% of dodge roll!
    if (player.isRolling && player.rollTimer / player.rollDuration <= 0.78) {
      hud.logCombatEvent(`💨 Dodged ${enemy.name}`, 'blocked');
      return;
    }

    const nowSec = performance.now() * 0.001;
    const rawDamage = enemy.attackDamage;

    // Check Shield Block & Precise Parry Timing Window (Left Shift or Right Mouse Button)
    if (player.isBlocking) {
      const heldDuration = nowSec - player.blockStartTime;
      const isParry = heldDuration <= PARRY_WINDOW_SEC;

      if (isParry) {
        audio.playParryClang();
        player.soul = Math.min(player.maxSoul, player.soul + 20);
        camState.shake = Math.max(camState.shake, 0.24);
        knight.triggerShockwave(0xffe066, 0.38, false);
        spawnSparks(
          new THREE.Vector3(player.pos.x, 1.2, player.pos.z),
          0xffe680,
          28
        );
        // Stagger attacker on parry
        const pushDir = new THREE.Vector3(
          enemy.root.position.x - player.pos.x,
          0,
          enemy.root.position.z - player.pos.z
        ).normalize();
        enemyManager.applyDamage(enemy, 0, pushDir, 1.55);
        hud.showBanner('PARRY!', 780);
        hud.logCombatEvent(`⚔ PARRY CLANG! ${enemy.name} staggered (+20 Soul)`, 'parry');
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

      // Standard Shield Block mitigates 85% incoming damage
      const blockedAmt = Math.round(rawDamage * 0.85);
      const chipDmg = Math.max(1, rawDamage - blockedAmt);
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
      player.hp = Math.max(0, player.hp - rawDamage);
      player.hurtTimer = 0.28;
      camState.shake = 0.22;
      audio.playPlayerHurt();
      hud.triggerBloodSplatter(Math.min(1.25, 0.75 + rawDamage / 35));
      spawnSparks(
        new THREE.Vector3(player.pos.x, 1.05, player.pos.z),
        0xff3b48,
        12
      );
      hud.logCombatEvent(`🩸 ${enemy.name} → You -${rawDamage} HP`, 'incoming');
    }

    if (player.hp <= 0 && !gameState.dead) {
      triggerPlayerDeath();
    }
  }

  function triggerPlayerDeath() {
    if (gameState.dead) return;
    gameState.dead = true;
    gameState.deaths += 1;
    saveDeathsCount(gameState.deaths);
    hud.updateDeaths(gameState.deaths, true);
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
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  function resolveHazardDamage(dt) {
    if (!arena.hazards || arena.hazards.length === 0) return;

    if (player.hazardCooldown > 0) {
      player.hazardCooldown = Math.max(0, player.hazardCooldown - dt);
    }

    const rollProgress = player.isRolling ? player.rollTimer / player.rollDuration : 0;
    const playerHasIFrames = player.isRolling && rollProgress <= 0.72;

    // 1. Check Player walking over hazard zones
    if (!gameState.dead && !player.isResting && !playerHasIFrames && player.hazardCooldown <= 0) {
      for (const h of arena.hazards) {
        if (h.ringRef && h.ringRef.riseProgress < 0.8) continue;
        const dx = player.pos.x - h.x;
        const dz = player.pos.z - h.z;
        const hitR = h.radius + 0.25;
        if (dx * dx + dz * dz <= hitR * hitR) {
          const isSpikes = h.type === 'spikes';
          const dmg = isSpikes ? 14 : 12;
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
            triggerPlayerDeath();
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
            const killSoul = enemy.isBoss ? 25 : 10;
            player.soul = Math.min(player.maxSoul, player.soul + killSoul);
            audio.playEnemyDeath();
            hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
            if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
            hud.logCombatEvent(`☠ Slain ${enemy.name} (+${killSoul} Soul)`, 'system');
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

    for (const enemy of enemyManager.getAliveEnemies()) {
      if (player.hitEnemiesThisSwing.has(enemy.id)) continue;

      const dx = enemy.root.position.x - player.pos.x;
      const dz = enemy.root.position.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > strike.range + enemy.radius) continue;

      const nx = dist > 0.001 ? dx / dist : forwardX;
      const nz = dist > 0.001 ? dz / dist : forwardZ;
      const dot = forwardX * nx + forwardZ * nz;

      if (dot >= strike.arcDot || dist < 1.2) {
        player.hitEnemiesThisSwing.add(enemy.id);
        const wasStaggered = enemy.state === 'staggered';
        const isRiposte = enemy.riposteVulnerable;
        const isCritical = !isRiposte && isPlayerBehindEnemy(enemy);
        const hitDamage = isRiposte
          ? Math.round(strike.damage * 2.15)
          : isCritical
            ? Math.round(strike.damage * 1.75)
            : strike.damage;
        const hitStagger = isCritical ? Math.max(strike.stagger, 0.7) : strike.stagger;

        const knockDir = new THREE.Vector3(nx, 0, nz);
        const dmgDealt = enemyManager.applyDamage(
          enemy,
          hitDamage,
          knockDir,
          hitStagger
        );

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

        const soulGain =
          (strike.step === 5 ? 20 : 10 + strike.step * 2) +
          (isRiposte ? 14 : isCritical ? 8 : 0);
        player.soul = Math.min(player.maxSoul, player.soul + soulGain);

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
        } else if (isCritical) {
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
          const killSoul = enemy.isBoss ? 25 : 10;
          player.soul = Math.min(player.maxSoul, player.soul + killSoul);
          audio.playEnemyDeath();
          hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
          if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
          hud.logCombatEvent(`☠ Slain ${enemy.name} (+${killSoul} Soul)`, 'system');
        }
      }
    }
  }

  function resolveSoulSpecialHits() {
    const specialDamage = 68;
    const specialRange = 4.4;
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
          0.95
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
          const killSoul = enemy.isBoss ? 25 : 10;
          player.soul = Math.min(player.maxSoul, player.soul + killSoul);
          audio.playEnemyDeath();
          hud.triggerSoulCollectionParticles(enemy.root.position, enemy.scale, camera, enemy.isBoss);
          if (camState.lockedEnemy === enemy) camState.lockedEnemy = null;
          hud.logCombatEvent(`☠ Slain ${enemy.name} (+${killSoul} Soul)`, 'system');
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

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;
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
        const regenRate = player.isBlocking ? 14 : 34;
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
          const maxSpd = player.isBlocking ? 3.5 : 5.6;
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

      // Bonfire Interaction Zone & Soul Echo Retrieval Check
      const nearSoulEcho = isPlayerNearSoulEcho();
      const inBonfireZone = isPlayerInBonfireZone();
      arena.setBonfireZoneActive(inBonfireZone && !nearSoulEcho, player.isResting);
      hud.updateBonfirePrompt({
        inZone: inBonfireZone && !nearSoulEcho,
        isResting: player.isResting,
        restProgress: player.isResting ? player.restTimer / player.restDuration : 0,
      });
      hud.updateSoulEchoPrompt({
        visible: nearSoulEcho && !player.isResting,
        label: `RETRIEVE SOUL ECHO (+${soulEchoState.soul} SOUL · +${soulEchoState.kills} SLAIN)`,
      });

      // Update Enemies
      enemyManager.update(dt, elapsed, player.pos, camera.position, handleEnemyStrikePlayer);

      // Evaluate Spike Traps & Burning Ember Pits for both Player & Enemies
      resolveHazardDamage(dt);

      // Wave progression check
      if (gameState.started && enemyManager.getAliveEnemies().length === 0) {
        gameState.waveClearTimer += dt;
        if (gameState.waveClearTimer > 1.8) {
          gameState.waveClearTimer = 0;
          gameState.wave++;
          // Restore a small amount of HP & Soul on wave clear
          player.hp = Math.min(player.maxHp, player.hp + 35);
          player.soul = Math.min(player.maxSoul, player.soul + 20);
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
          const msg =
            gameState.wave === 2
              ? 'WAVE 2 — CITADEL EXPANDS · ARCH-HOLLOW PRELATE'
              : `WAVE ${gameState.wave} — CITADEL EXPANDS · THE ASH LEGION`;
          hud.showBanner(msg);
          hud.logCombatEvent(`Wave ${gameState.wave} Started (+35 HP, +20 Soul)`, 'system');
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

    // Update HUD Elements
    hud.updateVitals({
      hp: player.hp,
      maxHp: player.maxHp,
      soul: player.soul,
      maxSoul: player.maxSoul,
      soulCost: SOUL_SPECIAL_COST,
      stamina: player.stamina,
      maxStamina: player.maxStamina,
      wave: gameState.wave,
      kills: gameState.kills,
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
      soulEcho: soulEchoState,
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
