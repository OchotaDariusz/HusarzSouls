import * as THREE from 'three';

const BESTIARY_ENTRIES = {
  'Hollow Cultist': {
    rank: 'ASH CITADEL ZEALOT',
    isBoss: false,
    weakness: 'Backstab Criticals (1.75x), Shield Parries (1.55s Stagger), Heavy Combo Strikes 3-5',
    lore: 'Once devout wardens of the Ash Spire, their flesh withered into parchment as they drank cinder-ash to outlive the fading flame.',
  },
  'Arch-Hollow Prelate': {
    rank: 'CITADEL BOSS · PHASE II AT 50% HP',
    isBoss: true,
    weakness: 'Heavy Attacks & Parries break Stun Gauge for Critical Riposte (2.15x), Soul Cleave [E], Rear Backstabs',
    lore: 'First Choir-Master of the Hollow Cult. Below half vitality he unseals an abyssal blood-shroud that hastens every strike.',
  },
};

const ENEMY_NAME_PATTERN = /(Arch-Hollow Prelate|Hollow Cultist)/g;

export function createCombatHud({
  onStart,
  onRespawn,
  onToggleMute,
  onOpenMenu,
  onBonfireRest,
  onRetrieveEcho,
}) {
  const hpFillEl = document.getElementById('hud-hp-fill');
  const hpTrailEl = document.getElementById('hud-hp-trail');
  const hpTextEl = document.getElementById('hud-hp-text');

  const soulContainerEl = document.getElementById('soul-meter-container');
  const soulTrackEl = soulContainerEl?.querySelector('.soul-track');
  const soulFillEl = document.getElementById('hud-soul-fill');
  const soulTrailEl = document.getElementById('hud-soul-trail');
  const soulTextEl = document.getElementById('hud-soul-text');
  const soulReadyBadgeEl = document.getElementById('soul-ready-badge');

  const staminaFillEl = document.getElementById('hud-stamina-fill');
  const staminaTrackEl = document.querySelector('.stamina-track');
  const wavePillEl = document.getElementById('hud-wave-pill');
  const deathsPillEl = document.getElementById('hud-deaths-pill');
  const deathsCountEl = document.getElementById('hud-deaths-count');

  const combatLogEl = document.getElementById('combat-log-overlay');
  const bestiaryTooltipEl = document.getElementById('bestiary-tooltip-card');
  const bestiaryRankEl = document.getElementById('bestiary-card-rank');
  const bestiaryTitleEl = document.getElementById('bestiary-card-title');
  const bestiaryWeaknessEl = document.getElementById('bestiary-card-weakness');
  const bestiaryLoreEl = document.getElementById('bestiary-card-lore');

  const comboWidgetEl = document.getElementById('combo-chain-widget');
  const comboHitCountEl = document.getElementById('combo-hit-count');
  const comboHitNameEl = document.getElementById('combo-hit-name');
  const comboWindowFillEl = document.getElementById('combo-window-fill');

  const bonfireInteractWidgetEl = document.getElementById('bonfire-interact-widget');
  const btnRestBonfireEl = document.getElementById('btn-rest-bonfire');
  const bonfireRestWrapEl = document.getElementById('bonfire-rest-progress-wrap');
  const bonfireRestFillEl = document.getElementById('bonfire-rest-fill');

  const soulEchoWidgetEl = document.getElementById('soul-echo-interact-widget');
  const btnRetrieveEchoEl = document.getElementById('btn-retrieve-echo');
  const soulEchoPromptTextEl = document.getElementById('soul-echo-prompt-text');

  const bossHpContainerEl = document.getElementById('boss-hp-container');
  const bossNameLabelEl = document.getElementById('boss-name-label');
  const bossHpValueEl = document.getElementById('boss-hp-value');
  const bossHpFillEl = document.getElementById('boss-hp-fill');
  const bossHpTrailEl = document.getElementById('boss-hp-trail');
  const bossStunLabelEl = document.getElementById('boss-stun-label');
  const bossStunValueEl = document.getElementById('boss-stun-value');
  const bossStunFillEl = document.getElementById('boss-stun-fill');
  const bossStunTrackEl = bossHpContainerEl?.querySelector('.boss-stun-track');

  const bannerEl = document.getElementById('hud-banner-msg');
  const lockonReticleEl = document.getElementById('lockon-reticle');
  const lockHintEl = document.getElementById('hud-lock-hint');

  const welcomeOverlayEl = document.getElementById('welcome-dialog-overlay');
  const btnWelcomeStart = document.getElementById('btn-welcome-start');
  const btnOpenMenu = document.getElementById('btn-open-menu');

  const deathOverlayEl = document.getElementById('death-overlay');
  const deathStatsEl = document.getElementById('death-stats');
  const btnRespawn = document.getElementById('btn-respawn');

  const btnMute = document.getElementById('btn-mute-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');

  let bannerTimeout = null;
  const MAX_LOG_ENTRIES = 8;

  btnWelcomeStart?.addEventListener('click', () => onStart?.());
  btnRespawn?.addEventListener('click', () => onRespawn?.());
  btnOpenMenu?.addEventListener('click', () => onOpenMenu?.());
  btnMute?.addEventListener('click', () => onToggleMute?.());
  btnRestBonfireEl?.addEventListener('click', () => onBonfireRest?.());
  btnRetrieveEchoEl?.addEventListener('click', () => onRetrieveEcho?.());

  function setWelcomeVisible(visible, buttonLabel = 'ENTER THE CITADEL') {
    if (!welcomeOverlayEl) return;
    welcomeOverlayEl.classList.toggle('hidden', !visible);
    const startText = document.getElementById('welcome-start-text');
    if (startText) startText.textContent = buttonLabel;
  }

  function setDeathVisible(visible, wave = 1, kills = 0) {
    if (!deathOverlayEl) return;
    deathOverlayEl.classList.toggle('hidden', !visible);
    if (deathStatsEl) {
      deathStatsEl.textContent = `WAVE ${wave} · ${kills} HOLLOW${kills === 1 ? '' : 'S'} SLAIN`;
    }
  }

  function setMuteState(muted) {
    if (!btnMute) return;
    btnMute.classList.toggle('is-muted', muted);
    iconSoundOn?.classList.toggle('hidden', muted);
    iconSoundOff?.classList.toggle('hidden', !muted);
  }

  function setLockHint(isPointerLocked) {
    if (isPointerLocked) hideBestiaryTooltip();
    if (!lockHintEl) return;
    lockHintEl.textContent = isPointerLocked
      ? 'MOUSE LOOK ACTIVE · [Q] TARGET · [ESC] MENU'
      : 'CLICK ARENA TO LOCK MOUSE · [Q] TARGET';
  }

  function showBanner(text, durationMs = 2600) {
    if (!bannerEl) return;
    bannerEl.textContent = text;
    bannerEl.classList.remove('hidden');
    if (bannerTimeout) clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => {
      bannerEl.classList.add('hidden');
    }, durationMs);
  }

  function updateVitals({ hp, maxHp, soul, maxSoul, soulCost, stamina, maxStamina, wave, kills }) {
    const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    if (hpFillEl) hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    if (hpTrailEl) hpTrailEl.style.width = `${hpPct.toFixed(1)}%`;
    if (hpTextEl) hpTextEl.textContent = `${Math.ceil(hp)} / ${maxHp}`;

    const soulPct = Math.max(0, Math.min(100, (soul / maxSoul) * 100));
    if (soulFillEl) soulFillEl.style.width = `${soulPct.toFixed(1)}%`;
    if (soulTrailEl) soulTrailEl.style.width = `${soulPct.toFixed(1)}%`;
    if (soulTextEl) soulTextEl.textContent = `${Math.floor(soul)} / ${maxSoul}`;
    if (soulTrackEl) soulTrackEl.setAttribute('aria-valuenow', String(Math.floor(soul)));
    const ready = soul >= soulCost;
    soulContainerEl?.classList.toggle('is-charged', ready);
    soulReadyBadgeEl?.classList.toggle('hidden', !ready);

    const stamPct = Math.max(0, Math.min(100, (stamina / maxStamina) * 100));
    if (staminaFillEl) staminaFillEl.style.width = `${stamPct.toFixed(1)}%`;

    if (wavePillEl) wavePillEl.textContent = `WAVE ${wave} · SLAIN ${kills}`;
  }

  function updateCombo({ step, name, windowRatio, active }) {
    if (!comboWidgetEl) return;
    if (!active || step <= 0) {
      comboWidgetEl.classList.add('hidden');
      return;
    }
    comboWidgetEl.classList.remove('hidden');
    if (comboHitCountEl) comboHitCountEl.textContent = `STRIKE ${step}/5`;
    if (comboHitNameEl) comboHitNameEl.textContent = name;
    if (comboWindowFillEl) {
      comboWindowFillEl.style.width = `${Math.max(0, Math.min(100, windowRatio * 100)).toFixed(1)}%`;
    }
  }

  function updateBossBar(boss) {
    if (!bossHpContainerEl) return;
    if (!boss || boss.state === 'dead') {
      bossHpContainerEl.classList.add('hidden');
      bossHpContainerEl.classList.remove('is-phase2', 'is-riposte-ready');
      return;
    }
    bossHpContainerEl.classList.remove('hidden');
    bossHpContainerEl.classList.toggle('is-phase2', Boolean(boss.phase2));
    const isRiposteReady = Boolean(boss.riposteVulnerable);
    bossHpContainerEl.classList.toggle('is-riposte-ready', isRiposteReady);

    const pct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
    if (bossNameLabelEl) {
      bossNameLabelEl.textContent = boss.phase2
        ? `${boss.name.toUpperCase()} · PHASE II`
        : boss.name.toUpperCase();
    }
    if (bossHpValueEl) bossHpValueEl.textContent = `${Math.ceil(boss.hp)} / ${boss.maxHp}`;
    if (bossHpFillEl) bossHpFillEl.style.width = `${pct.toFixed(1)}%`;
    if (bossHpTrailEl) bossHpTrailEl.style.width = `${pct.toFixed(1)}%`;

    const stunPct = isRiposteReady
      ? Math.max(0, Math.min(100, (boss.riposteTimer / Math.max(0.01, boss.riposteDuration)) * 100))
      : Math.max(0, Math.min(100, ((boss.stun || 0) / Math.max(1, boss.maxStun || 100)) * 100));
    if (bossStunFillEl) bossStunFillEl.style.width = `${stunPct.toFixed(1)}%`;
    if (bossStunTrackEl) bossStunTrackEl.setAttribute('aria-valuenow', String(Math.round(stunPct)));
    if (bossStunLabelEl) {
      bossStunLabelEl.textContent = isRiposteReady
        ? 'VULNERABLE · CRITICAL RIPOSTE!'
        : 'STUN GAUGE';
    }
    if (bossStunValueEl) {
      bossStunValueEl.textContent = isRiposteReady
        ? `${Math.max(0, boss.riposteTimer).toFixed(1)}s`
        : `${Math.round(stunPct)}%`;
    }
  }

  const tmpProj = new THREE.Vector3();

  function updateLockOnReticle(lockedEnemy, camera) {
    if (!lockonReticleEl) return;
    if (!lockedEnemy || lockedEnemy.state === 'dead') {
      lockonReticleEl.classList.add('hidden');
      return;
    }
    tmpProj.set(
      lockedEnemy.root.position.x,
      1.15 * lockedEnemy.scale,
      lockedEnemy.root.position.z
    );
    tmpProj.project(camera);
    if (tmpProj.z > 1) {
      lockonReticleEl.classList.add('hidden');
      return;
    }
    const x = (tmpProj.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-tmpProj.y * 0.5 + 0.5) * window.innerHeight;
    lockonReticleEl.classList.remove('hidden');
    lockonReticleEl.style.left = `${x}px`;
    lockonReticleEl.style.top = `${y}px`;
  }

  function showBestiaryTooltip(enemyKey, anchorEl) {
    if (!bestiaryTooltipEl) return;
    const info = BESTIARY_ENTRIES[enemyKey];
    if (!info) return;

    if (bestiaryRankEl) bestiaryRankEl.textContent = info.rank;
    if (bestiaryTitleEl) bestiaryTitleEl.textContent = enemyKey;
    if (bestiaryWeaknessEl) bestiaryWeaknessEl.textContent = info.weakness;
    if (bestiaryLoreEl) bestiaryLoreEl.textContent = info.lore;

    bestiaryTooltipEl.classList.toggle('is-boss', Boolean(info.isBoss));
    bestiaryTooltipEl.classList.remove('hidden');

    const rect = anchorEl.getBoundingClientRect();
    const cardW = bestiaryTooltipEl.offsetWidth || 288;
    const cardH = bestiaryTooltipEl.offsetHeight || 160;
    const left = Math.max(12, Math.min(window.innerWidth - cardW - 14, rect.left - cardW * 0.45));
    const top = Math.min(window.innerHeight - cardH - 14, rect.bottom + 8);
    bestiaryTooltipEl.style.left = `${Math.round(left)}px`;
    bestiaryTooltipEl.style.top = `${Math.round(top)}px`;
  }

  function hideBestiaryTooltip() {
    if (!bestiaryTooltipEl) return;
    bestiaryTooltipEl.classList.add('hidden');
  }

  /**
   * Logs an incoming or outgoing combat event into the top-right transparent fading overlay.
   * @param {string} text
   * @param {'outgoing'|'finisher'|'special'|'incoming'|'blocked'|'parry'|'critical'|'system'} type
   */
  function logCombatEvent(text, type = 'outgoing') {
    if (!combatLogEl) return;
    const entry = document.createElement('div');
    entry.className = `combat-log-entry is-${type}`;

    let fadeTimer = null;
    let removeTimer = null;
    let hovered = false;

    function scheduleDecay() {
      if (fadeTimer) clearTimeout(fadeTimer);
      if (removeTimer) clearTimeout(removeTimer);
      fadeTimer = setTimeout(() => {
        if (!hovered) entry.classList.add('is-fading');
      }, 3200);
      removeTimer = setTimeout(() => {
        if (!hovered && entry.parentNode === combatLogEl) {
          combatLogEl.removeChild(entry);
        }
      }, 4350);
    }

    const parts = String(text).split(ENEMY_NAME_PATTERN);
    for (const part of parts) {
      if (!part) continue;
      if (BESTIARY_ENTRIES[part]) {
        const span = document.createElement('span');
        span.className = 'bestiary-enemy-ref';
        span.textContent = part;
        span.addEventListener('mouseenter', () => {
          hovered = true;
          if (fadeTimer) clearTimeout(fadeTimer);
          if (removeTimer) clearTimeout(removeTimer);
          entry.classList.remove('is-fading');
          showBestiaryTooltip(part, span);
        });
        span.addEventListener('mouseleave', () => {
          hovered = false;
          hideBestiaryTooltip();
          scheduleDecay();
        });
        entry.appendChild(span);
      } else {
        entry.appendChild(document.createTextNode(part));
      }
    }

    combatLogEl.appendChild(entry);

    while (combatLogEl.children.length > MAX_LOG_ENTRIES) {
      const oldest = combatLogEl.firstChild;
      if (oldest) combatLogEl.removeChild(oldest);
    }

    scheduleDecay();
  }

  // Screen-Space Blood Splatter Overlay Canvas
  const bloodCanvas = document.getElementById('blood-splatter-canvas');
  const bloodCtx = bloodCanvas ? bloodCanvas.getContext('2d') : null;
  const bloodDrops = [];
  let bloodEdgeAlpha = 0;
  let bloodAnimRunning = false;
  let bloodLastTs = 0;

  function resizeBloodCanvas() {
    if (!bloodCanvas) return;
    bloodCanvas.width = window.innerWidth;
    bloodCanvas.height = window.innerHeight;
  }
  resizeBloodCanvas();
  window.addEventListener('resize', resizeBloodCanvas);

  function renderBloodSplatterFrame(ts) {
    if (!bloodCtx || !bloodCanvas) {
      bloodAnimRunning = false;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (ts - bloodLastTs) * 0.001));
    bloodLastTs = ts;

    const w = bloodCanvas.width;
    const h = bloodCanvas.height;
    bloodCtx.clearRect(0, 0, w, h);

    // Peripheral crimson damage vignette flash
    if (bloodEdgeAlpha > 0.005) {
      const grad = bloodCtx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.28,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      grad.addColorStop(0, 'rgba(130, 8, 16, 0)');
      grad.addColorStop(0.68, `rgba(145, 10, 18, ${(bloodEdgeAlpha * 0.38).toFixed(3)})`);
      grad.addColorStop(1, `rgba(110, 4, 10, ${(bloodEdgeAlpha * 0.78).toFixed(3)})`);
      bloodCtx.fillStyle = grad;
      bloodCtx.fillRect(0, 0, w, h);
      bloodEdgeAlpha = Math.max(0, bloodEdgeAlpha - dt * 1.45);
    }

    // Organic crimson droplets & streaks
    for (let i = bloodDrops.length - 1; i >= 0; i--) {
      const d = bloodDrops[i];
      d.age += dt;
      if (d.age >= d.life) {
        bloodDrops.splice(i, 1);
        continue;
      }
      const p = d.age / d.life;
      const alpha = (p < 0.12 ? p / 0.12 : 1 - (p - 0.12) / 0.88) * d.maxAlpha;

      // Subtle gravity drip
      d.y += d.dripSpeed * dt;
      d.trailLen += d.dripSpeed * dt * 0.55;

      bloodCtx.save();
      bloodCtx.globalAlpha = Math.max(0, alpha);
      bloodCtx.fillStyle = d.color;

      // Main splatter blob
      bloodCtx.beginPath();
      bloodCtx.ellipse(d.x, d.y, d.rx, d.ry, d.rot, 0, Math.PI * 2);
      bloodCtx.fill();

      // Drip streak below droplet
      if (d.trailLen > 2) {
        bloodCtx.beginPath();
        bloodCtx.moveTo(d.x - d.rx * 0.35, d.y);
        bloodCtx.lineTo(d.x + d.rx * 0.35, d.y);
        bloodCtx.lineTo(d.x, d.y + d.trailLen);
        bloodCtx.closePath();
        bloodCtx.fill();
      }
      bloodCtx.restore();
    }

    if (bloodEdgeAlpha > 0.005 || bloodDrops.length > 0) {
      requestAnimationFrame(renderBloodSplatterFrame);
    } else {
      bloodCtx.clearRect(0, 0, w, h);
      bloodAnimRunning = false;
    }
  }

  function triggerBloodSplatter(intensity = 1.0) {
    if (!bloodCtx || !bloodCanvas) return;
    const w = bloodCanvas.width;
    const h = bloodCanvas.height;
    bloodEdgeAlpha = Math.min(1.0, Math.max(bloodEdgeAlpha, 0.72 * intensity));

    const dropCount = Math.round(18 + 12 * intensity);
    const colors = ['#780912', '#9e0e1a', '#59040b', '#ba1824'];
    for (let i = 0; i < dropCount; i++) {
      // Bias droplets toward screen perimeter so center vision stays legible
      const angle = Math.random() * Math.PI * 2;
      const edgeDist = 0.56 + Math.random() * 0.44;
      const cx = w * 0.5 + Math.cos(angle) * w * 0.48 * edgeDist;
      const cy = h * 0.5 + Math.sin(angle) * h * 0.48 * edgeDist;
      const size = (6 + Math.random() * 20) * (0.75 + 0.35 * intensity);

      bloodDrops.push({
        x: cx,
        y: cy,
        rx: size * (0.7 + Math.random() * 0.6),
        ry: size * (0.7 + Math.random() * 0.6),
        rot: Math.random() * Math.PI,
        dripSpeed: 12 + Math.random() * 38,
        trailLen: Math.random() * 14,
        life: 0.75 + Math.random() * 0.55,
        age: 0,
        maxAlpha: 0.52 + Math.random() * 0.32,
        color: colors[i % colors.length],
      });
    }

    if (!bloodAnimRunning) {
      bloodAnimRunning = true;
      bloodLastTs = performance.now();
      requestAnimationFrame(renderBloodSplatterFrame);
    }
  }

  function updateBonfirePrompt({ inZone, isResting, restProgress }) {
    if (!bonfireInteractWidgetEl) return;
    const show = inZone || isResting;
    bonfireInteractWidgetEl.classList.toggle('hidden', !show);
    if (!show) return;

    btnRestBonfireEl?.classList.toggle('hidden', isResting);
    bonfireRestWrapEl?.classList.toggle('hidden', !isResting);
    if (isResting && bonfireRestFillEl) {
      bonfireRestFillEl.style.width = `${Math.max(0, Math.min(100, restProgress * 100)).toFixed(1)}%`;
    }
  }

  function updateSoulEchoPrompt({ visible, label }) {
    if (!soulEchoWidgetEl) return;
    soulEchoWidgetEl.classList.toggle('hidden', !visible);
    if (visible && soulEchoPromptTextEl && label) {
      soulEchoPromptTextEl.textContent = label;
    }
  }

  let staminaFlashTimer = null;
  function triggerStaminaDepletedFlash() {
    if (!staminaTrackEl) return;
    staminaTrackEl.classList.remove('is-depleted-flash');
    void staminaTrackEl.offsetWidth;
    staminaTrackEl.classList.add('is-depleted-flash');
    if (staminaFlashTimer) clearTimeout(staminaFlashTimer);
    staminaFlashTimer = setTimeout(() => {
      staminaTrackEl.classList.remove('is-depleted-flash');
    }, 480);
  }

  let deathsBumpTimer = null;
  function updateDeaths(count, bumped = false) {
    if (deathsCountEl) {
      deathsCountEl.textContent = String(Math.max(0, Math.floor(count)));
    }
    if (bumped && deathsPillEl) {
      deathsPillEl.classList.remove('is-bumped');
      void deathsPillEl.offsetWidth;
      deathsPillEl.classList.add('is-bumped');
      if (deathsBumpTimer) clearTimeout(deathsBumpTimer);
      deathsBumpTimer = setTimeout(() => {
        deathsPillEl.classList.remove('is-bumped');
      }, 650);
    }
  }

  return {
    setWelcomeVisible,
    setDeathVisible,
    setMuteState,
    setLockHint,
    showBanner,
    updateVitals,
    updateDeaths,
    updateCombo,
    updateBossBar,
    updateLockOnReticle,
    logCombatEvent,
    triggerBloodSplatter,
    triggerStaminaDepletedFlash,
    updateBonfirePrompt,
    updateSoulEchoPrompt,
  };
}
