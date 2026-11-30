import * as THREE from 'three';

const ASSET_BASE = import.meta.env.BASE_URL || './';
const SPRITE_PATHS = {
  front: `${ASSET_BASE}assets/aistudio/ChatGPT_Image_Sep_26__2026__06_24_34_PM-6_8ea8376b.png`,
  back: `${ASSET_BASE}assets/aistudio/ChatGPT_Image_Sep_26__2026__06_24_34_PM-5_164d8b6f.png`,
  side: `${ASSET_BASE}assets/aistudio/ChatGPT_Image_Sep_26__2026__06_24_33_PM-4_5b30998c.png`,
};

function chromaKeyImageToTexture(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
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
      // Smoothly transition alpha between excessGreen 24..72
      const t = Math.min(1, (excessGreen - 24) / 48);
      data[i + 3] = Math.round(data[i + 3] * (1 - t));
      // Despill green on semi-transparent fringe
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

function loadChromaTexture(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      resolve(chromaKeyImageToTexture(img));
    };
    img.onerror = () => {
      // Fallback procedural silhouette if image fails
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
      resolve(tex);
    };
    img.src = url;
  });
}

export function createCultistEnemyManager(scene, arena) {
  const enemies = [];
  let nextEnemyId = 1;
  let textures = { front: null, back: null, side: null };
  let texturesReady = false;

  const texturesPromise = Promise.all([
    loadChromaTexture(SPRITE_PATHS.front),
    loadChromaTexture(SPRITE_PATHS.back),
    loadChromaTexture(SPRITE_PATHS.side),
  ]).then(([front, back, side]) => {
    textures = { front, back, side };
    texturesReady = true;
    for (const enemy of enemies) {
      enemy.billboardMat.map = textures.front;
      enemy.billboardMat.needsUpdate = true;
    }
  });

  // Shared geometries for world-space floating HP bars & telegraph rings
  const shadowGeo = new THREE.CircleGeometry(0.56, 18);
  const billboardGeo = new THREE.PlaneGeometry(1.55, 2.08);
  billboardGeo.translate(0, 1.04, 0);

  const slashArcGeo = new THREE.RingGeometry(0.65, 1.75, 22, 1, -Math.PI * 0.4, Math.PI * 0.8);
  slashArcGeo.rotateX(-Math.PI / 2);

  function createEnemy({ x, z, isBoss = false, wave = 1 }) {
    const scale = isBoss ? 1.42 : 1.0 + Math.random() * 0.08;
    const maxHp = isBoss ? 220 + (wave - 1) * 55 : 70 + (wave - 1) * 18;
    const attackDamage = isBoss ? 26 + (wave - 1) * 4 : 15 + (wave - 1) * 3;
    const name = isBoss ? 'Arch-Hollow Prelate' : 'Hollow Cultist';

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

    // Attack Telegraph Ring at Feet (glows bright crimson during enemy windup)
    const telegraphMat = new THREE.MeshBasicMaterial({
      color: 0xff2b38,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68 * scale, 0.85 * scale, 24),
      telegraphMat
    );
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 0.03;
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
    const staggerRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.32 * scale, 0.46 * scale, 20),
      staggerRingMat
    );
    staggerRingMesh.rotation.x = -Math.PI / 2;
    staggerRingMesh.position.y = 2.08 * scale;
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
      bossAuraRingMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.75 * scale, 1.55 * scale, 32),
        bossAuraRingMat
      );
      bossAuraRingMesh.rotation.x = -Math.PI / 2;
      bossAuraRingMesh.position.y = 0.025;
      root.add(bossAuraRingMesh);

      bossAuraShroudMat = new THREE.MeshBasicMaterial({
        color: 0x1a0414,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bossAuraShroudMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55 * scale, 1.05 * scale, 2.25 * scale, 18, 1, true),
        bossAuraShroudMat
      );
      bossAuraShroudMesh.position.y = 1.12 * scale;
      root.add(bossAuraShroudMesh);
    }

    // Floating 3D HP Bar above non-boss enemies
    let hpFillMesh = null;
    let hpGroup = null;
    if (!isBoss) {
      hpGroup = new THREE.Group();
      hpGroup.position.y = 2.28 * scale;
      const bg = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 0.09),
        new THREE.MeshBasicMaterial({ color: 0x100c12, transparent: true, opacity: 0.82 })
      );
      hpFillMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.88, 0.06),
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
      maxStun: 100,
      stun: 0,
      stunDecayDelay: 0,
      riposteVulnerable: false,
      riposteDuration: 3.2,
      riposteTimer: 0,
      justBecameRiposteVulnerable: false,
      phase2: false,
      justEnteredPhase2: false,
      windupDuration: isBoss ? 0.68 : 0.58,
      strikeDuration: 0.24,
      recoverDuration: isBoss ? 0.85 : 1.05,
      didStrikeDamage: false,
      hitFlashTimer: 0,
      deathTimer: 0,
      knockVel: new THREE.Vector3(),
      strafeSign: Math.random() > 0.5 ? 1 : -1,
      root,
      billboardMesh,
      billboardMat,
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

    enemies.push(enemy);
    return enemy;
  }

  function clearAllEnemies() {
    while (enemies.length > 0) {
      const e = enemies.pop();
      scene.remove(e.root);
      e.billboardMat.dispose();
    }
  }

  function spawnWave(waveNum) {
    clearAllEnemies();
    const count = waveNum >= 3 ? 2 + Math.min(3, waveNum - 2) : 2 + waveNum;
    const spawnRadius = 11.5;

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + waveNum * 0.7;
      const sx = Math.cos(angle) * spawnRadius;
      const sz = Math.sin(angle) * spawnRadius;
      createEnemy({ x: sx, z: sz, isBoss: false, wave: waveNum });
    }

    // Spawn Arch-Hollow Prelate Boss on Wave 2+ (or Wave 3+, let's spawn Boss on Wave 2 & every wave from 2 onward!)
    if (waveNum >= 2) {
      createEnemy({ x: 0, z: 12.5, isBoss: true, wave: waveNum });
    }
  }

  function applyDamage(enemy, amount, knockDir, staggerTime = 0.25, stunAmount = 0) {
    if (enemy.state === 'dead') return 0;
    const dmg = amount <= 0 ? 0 : Math.max(1, Math.round(amount));
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = 0.16;

    if (knockDir) {
      const knockScale = enemy.isBoss ? 3.2 : 5.6;
      enemy.knockVel.copy(knockDir).multiplyScalar(knockScale);
    }

    if (enemy.hp <= 0) {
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
      enemy.moveSpeed *= 1.38;
      enemy.windupDuration *= 0.64;
      enemy.strikeDuration *= 0.82;
      enemy.recoverDuration *= 0.55;
      enemy.attackDamage = Math.round(enemy.attackDamage * 1.25);
      enemy.enemySlashMat.color.setHex(0xd9145a);
      enemy.enemySlashMesh.scale.setScalar(enemy.scale * 1.18);
    }

    // Boss Stun Gauge buildup from heavy attacks (staggerTime >= 0.45)
    if (enemy.isBoss && !enemy.riposteVulnerable) {
      const stunGain =
        stunAmount > 0
          ? stunAmount
          : staggerTime >= 0.45
            ? Math.round(20 + staggerTime * 30)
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

  function update(dt, elapsed, playerPos, cameraPos, onEnemyStrikePlayer) {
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
          scene.remove(e.root);
          e.billboardMat.dispose();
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
          (e.riposteVulnerable ? 1.24 : 1.0) + 0.14 * Math.sin(elapsed * 14)
        );
        if (e.stateTimer <= 0) {
          e.billboardMesh.rotation.z = 0;
          e.billboardMesh.rotation.x = 0;
          e.billboardMesh.position.y = 0;
          e.staggerRingMat.opacity = 0;
          e.state = 'chase';
        }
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
          if (dist <= e.attackRange + 0.55) {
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

      // Arena & Pillar Collisions
      resolveArenaBounds(e.root.position, e.radius, arena);

      // Update Directional Sprite Billboard Orientation & Texture Selection (Front / Back / Left / Right)
      tmpToCam.set(
        cameraPos.x - e.root.position.x,
        0,
        cameraPos.z - e.root.position.z
      ).normalize();

      const billboardYaw = Math.atan2(tmpToCam.x, tmpToCam.z);
      e.billboardMesh.rotation.y = billboardYaw;

      if (texturesReady) {
        tmpForward.set(Math.sin(e.facingYaw), 0, Math.cos(e.facingYaw));
        const forwardDot = tmpForward.dot(tmpToCam);
        const crossY = tmpForward.x * tmpToCam.z - tmpForward.z * tmpToCam.x;

        let nextTex = textures.front;
        let flipX = 1;
        if (forwardDot > 0.55) {
          nextTex = textures.front;
          flipX = 1;
        } else if (forwardDot < -0.55) {
          nextTex = textures.back;
          flipX = 1;
        } else {
          nextTex = textures.side;
          flipX = crossY > 0 ? -1 : 1;
        }

        if (e.billboardMat.map !== nextTex) {
          e.billboardMat.map = nextTex;
          e.billboardMat.needsUpdate = true;
        }
        e.billboardMesh.scale.set(flipX * e.scale, e.scale, e.scale);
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

  function getAliveEnemies() {
    return enemies.filter((e) => e.state !== 'dead');
  }

  function getActiveBoss() {
    return enemies.find((e) => e.isBoss && e.state !== 'dead') || null;
  }

  return {
    enemies,
    texturesPromise,
    spawnWave,
    applyDamage,
    consumeRiposte,
    update,
    getAliveEnemies,
    getActiveBoss,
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
