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
  onOpenAssets,
  onCloseAssets,
  onAttachAssetFiles,
  onResetAssetSlot,
  getAssetSlotsState,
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
  const screenFlashEl = document.getElementById('screen-flash-overlay');
  const parryBorderEl = document.getElementById('parry-window-border');
  const parryCrosshairEl = document.getElementById('parry-crosshair-cue');
  const statusBarsEl = document.querySelector('.hud-status-bars');
  let wasParryVisualActive = false;

  const minimapCanvas = document.getElementById('hud-minimap-canvas');
  const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  const minimapRadiusEl = document.getElementById('hud-minimap-radius');
  let lastMinimapRadiusLabel = '';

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

  const btnOpenAssets = document.getElementById('btn-open-assets');
  const btnWelcomeAssets = document.getElementById('btn-welcome-assets');
  const assetModalEl = document.getElementById('asset-loader-modal');
  const btnCloseAssets = document.getElementById('btn-close-assets');
  const assetTargetSelectEl = document.getElementById('asset-target-select');
  const assetDropzoneEl = document.getElementById('asset-dropzone');
  const assetFileInputEl = document.getElementById('asset-file-input');
  const btnBrowseAssets = document.getElementById('btn-browse-assets');
  const assetSlotsListEl = document.getElementById('asset-slots-list');
  const assetMatchLogEl = document.getElementById('asset-match-log');

  let bannerTimeout = null;
  const MAX_LOG_ENTRIES = 8;

  btnWelcomeStart?.addEventListener('click', () => onStart?.());
  btnRespawn?.addEventListener('click', () => onRespawn?.());
  btnOpenMenu?.addEventListener('click', () => onOpenMenu?.());
  btnMute?.addEventListener('click', () => onToggleMute?.());
  btnRestBonfireEl?.addEventListener('click', () => onBonfireRest?.());
  btnRetrieveEchoEl?.addEventListener('click', () => onRetrieveEcho?.());

  function renderAssetSlots() {
    if (!assetSlotsListEl || !getAssetSlotsState) return;
    const list = getAssetSlotsState();
    assetSlotsListEl.innerHTML = '';
    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'asset-slot-item';

      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'asset-slot-name';
      title.textContent = item.label;
      const status = document.createElement('div');
      status.className = `asset-slot-status${item.activeName ? ' is-custom' : ''}`;
      status.textContent = item.activeName ? `Custom: ${item.activeName}` : 'Procedural / Default';
      info.appendChild(title);
      info.appendChild(status);
      row.appendChild(info);

      if (item.activeName) {
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'asset-slot-reset';
        resetBtn.textContent = 'RESET';
        resetBtn.addEventListener('click', () => {
          onResetAssetSlot?.(item.key);
          renderAssetSlots();
        });
        row.appendChild(resetBtn);
      }

      assetSlotsListEl.appendChild(row);
    }
  }

  function setAssetModalVisible(visible) {
    if (!assetModalEl) return;
    assetModalEl.classList.toggle('hidden', !visible);
    if (visible) {
      renderAssetSlots();
    }
  }

  function isAssetModalOpen() {
    return Boolean(assetModalEl && !assetModalEl.classList.contains('hidden'));
  }

  async function handleIncomingAssetFiles(fileList) {
    if (!fileList || fileList.length === 0 || !onAttachAssetFiles) return;
    const target = assetTargetSelectEl?.value || 'auto';
    const results = await onAttachAssetFiles(fileList, target);
    renderAssetSlots();
    if (assetMatchLogEl && Array.isArray(results) && results.length > 0) {
      if (assetMatchLogEl.querySelector('.asset-log-empty')) {
        assetMatchLogEl.innerHTML = '';
      }
      for (const r of results) {
        const div = document.createElement('div');
        div.className = 'asset-log-item';
        const fileStrong = document.createElement('strong');
        fileStrong.textContent = r.fileName;
        div.appendChild(fileStrong);
        div.appendChild(document.createTextNode(` → ${r.target} [${r.slot}] (${r.status})`));
        assetMatchLogEl.prepend(div);
      }
    }
  }

  btnOpenAssets?.addEventListener('click', () => {
    onOpenAssets?.();
    setAssetModalVisible(true);
  });
  btnWelcomeAssets?.addEventListener('click', () => {
    onOpenAssets?.();
    setAssetModalVisible(true);
  });
  btnCloseAssets?.addEventListener('click', () => {
    setAssetModalVisible(false);
    onCloseAssets?.();
  });
  btnBrowseAssets?.addEventListener('click', () => assetFileInputEl?.click());
  assetFileInputEl?.addEventListener('change', (e) => {
    handleIncomingAssetFiles(e.target.files);
    e.target.value = '';
  });
  assetDropzoneEl?.addEventListener('dragover', (e) => {
    e.preventDefault();
    assetDropzoneEl.classList.add('is-dragover');
  });
  assetDropzoneEl?.addEventListener('dragleave', () => {
    assetDropzoneEl.classList.remove('is-dragover');
  });
  assetDropzoneEl?.addEventListener('drop', (e) => {
    e.preventDefault();
    assetDropzoneEl.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) {
      handleIncomingAssetFiles(e.dataTransfer.files);
    }
  });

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

  let whiteFlashTimer = null;
  function triggerWhiteFlash(intensity = 0.28) {
    if (!screenFlashEl) return;
    screenFlashEl.style.transition = 'none';
    screenFlashEl.style.opacity = String(Math.max(0.08, Math.min(0.45, intensity)));
    void screenFlashEl.offsetWidth;
    screenFlashEl.style.transition = 'opacity 0.22s ease-out';
    screenFlashEl.style.opacity = '0';
    if (whiteFlashTimer) clearTimeout(whiteFlashTimer);
    whiteFlashTimer = setTimeout(() => {
      screenFlashEl.style.opacity = '0';
    }, 240);
  }

  // Screen-Space Soul Collection Particles (Slain Enemy -> Top-Left SOUL METER)
  const soulFxCanvas = document.getElementById('soul-fx-canvas');
  const soulFxCtx = soulFxCanvas ? soulFxCanvas.getContext('2d') : null;
  const soulParticles = [];
  let soulFxRunning = false;
  let soulFxLastTs = 0;
  let soulAbsorbTimer = null;

  function resizeSoulFxCanvas() {
    if (!soulFxCanvas) return;
    soulFxCanvas.width = window.innerWidth;
    soulFxCanvas.height = window.innerHeight;
  }
  resizeSoulFxCanvas();
  window.addEventListener('resize', resizeSoulFxCanvas);

  function pulseSoulMeterAbsorb() {
    if (!soulContainerEl) return;
    soulContainerEl.classList.add('is-absorbing');
    if (soulAbsorbTimer) clearTimeout(soulAbsorbTimer);
    soulAbsorbTimer = setTimeout(() => {
      soulContainerEl.classList.remove('is-absorbing');
    }, 260);
  }

  function renderSoulFxFrame(ts) {
    if (!soulFxCtx || !soulFxCanvas) {
      soulFxRunning = false;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (ts - soulFxLastTs) * 0.001));
    soulFxLastTs = ts;

    const w = soulFxCanvas.width;
    const h = soulFxCanvas.height;
    soulFxCtx.clearRect(0, 0, w, h);

    // Resolve live target coordinates inside the top-left SOUL METER bar
    const targetRect = (soulTrackEl || soulContainerEl)?.getBoundingClientRect();
    const targetX = targetRect ? targetRect.left + targetRect.width * 0.55 : 150;
    const targetY = targetRect ? targetRect.top + targetRect.height * 0.5 : 88;

    soulFxCtx.save();
    soulFxCtx.globalCompositeOperation = 'lighter';

    for (let i = soulParticles.length - 1; i >= 0; i--) {
      const p = soulParticles[i];
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }

      p.age += dt;
      const t = Math.min(1, p.age / p.dur);
      // Smooth ease-in-out acceleration into the Soul Meter
      const u = t < 0.35 ? 2.2 * t * t : 1 - Math.pow(-1.54 * t + 1.54, 2) * 0.65;
      const eased = Math.max(0, Math.min(1, t * t * (3 - 2 * t)));
      const oneMinus = 1 - eased;

      const x =
        oneMinus * oneMinus * p.sx +
        2 * oneMinus * eased * p.cx +
        eased * eased * targetX;
      const y =
        oneMinus * oneMinus * p.sy +
        2 * oneMinus * eased * p.cy +
        eased * eased * targetY;

      p.trail.push({ x, y });
      if (p.trail.length > 7) p.trail.shift();

      const alpha = (t < 0.14 ? t / 0.14 : t > 0.86 ? (1 - t) / 0.14 : 1) * (0.85 + 0.15 * u);

      // Draw luminous tail trail
      if (p.trail.length >= 2) {
        for (let k = 1; k < p.trail.length; k++) {
          const prev = p.trail[k - 1];
          const curr = p.trail[k];
          const frac = k / p.trail.length;
          soulFxCtx.strokeStyle = p.color;
          soulFxCtx.globalAlpha = Math.max(0, alpha * frac * 0.52);
          soulFxCtx.lineWidth = Math.max(1, p.size * frac * 0.85);
          soulFxCtx.beginPath();
          soulFxCtx.moveTo(prev.x, prev.y);
          soulFxCtx.lineTo(curr.x, curr.y);
          soulFxCtx.stroke();
        }
      }

      // Draw glowing soul orb core
      const radius = p.size * (1.25 - eased * 0.4);
      const grad = soulFxCtx.createRadialGradient(x, y, 0, x, y, radius * 2.6);
      grad.addColorStop(0, 'rgba(235, 252, 255, 1)');
      grad.addColorStop(0.35, p.color);
      grad.addColorStop(1, 'rgba(56, 200, 255, 0)');
      soulFxCtx.globalAlpha = Math.max(0, alpha);
      soulFxCtx.fillStyle = grad;
      soulFxCtx.beginPath();
      soulFxCtx.arc(x, y, radius * 2.6, 0, Math.PI * 2);
      soulFxCtx.fill();

      if (t >= 1) {
        soulParticles.splice(i, 1);
        pulseSoulMeterAbsorb();
      }
    }

    soulFxCtx.restore();

    if (soulParticles.length > 0) {
      requestAnimationFrame(renderSoulFxFrame);
    } else {
      soulFxCtx.clearRect(0, 0, w, h);
      soulFxRunning = false;
    }
  }

  function triggerSoulCollectionParticles(worldPos, enemyScale = 1, camera = null, isBoss = false) {
    if (!soulFxCtx || !soulFxCanvas || !worldPos || !camera) return;
    tmpProj.set(worldPos.x, 1.15 * enemyScale, worldPos.z);
    tmpProj.project(camera);

    const w = soulFxCanvas.width;
    const h = soulFxCanvas.height;
    let startX = (tmpProj.x * 0.5 + 0.5) * w;
    let startY = (-tmpProj.y * 0.5 + 0.5) * h;
    if (tmpProj.z > 1) {
      startX = w * 0.5;
      startY = h * 0.65;
    } else {
      startX = Math.max(40, Math.min(w - 40, startX));
      startY = Math.max(40, Math.min(h - 40, startY));
    }

    const targetRect = (soulTrackEl || soulContainerEl)?.getBoundingClientRect();
    const targetX = targetRect ? targetRect.left + targetRect.width * 0.55 : 150;
    const targetY = targetRect ? targetRect.top + targetRect.height * 0.5 : 88;

    const count = isBoss ? 24 : 14;
    const palette = ['#54e8ff', '#8ef4ff', '#38c8ff', '#9c7dff'];
    for (let i = 0; i < count; i++) {
      const burstAngle = Math.random() * Math.PI * 2;
      const burstDist = (32 + Math.random() * 88) * (isBoss ? 1.35 : 1.0);
      const sx = startX + Math.cos(burstAngle) * 14;
      const sy = startY + Math.sin(burstAngle) * 14;
      const midX = (sx + targetX) * 0.5 + Math.cos(burstAngle) * burstDist;
      const midY = (sy + targetY) * 0.5 + Math.sin(burstAngle) * burstDist + 35;

      soulParticles.push({
        sx,
        sy,
        cx: midX,
        cy: midY,
        age: 0,
        delay: (i / count) * 0.18 + Math.random() * 0.04,
        dur: 0.55 + Math.random() * 0.32,
        size: (isBoss ? 5.2 : 4.2) + Math.random() * 2.8,
        color: palette[i % palette.length],
        trail: [],
      });
    }

    if (!soulFxRunning) {
      soulFxRunning = true;
      soulFxLastTs = performance.now();
      requestAnimationFrame(renderSoulFxFrame);
    }
  }

  function updateMinimap({
    playerPos,
    playerYaw = 0,
    camYaw = Math.PI,
    visualRadius = 21.5,
    baseRadius = 21.5,
    radiusStep = 7.5,
    fullMapRadius = 68,
    wave = 1,
    obstacles = [],
    hazards = [],
    enemies = [],
    bonfirePos = { x: 0, z: 0 },
    soulEcho = null,
    elapsed = 0,
  }) {
    if (!minimapCtx || !minimapCanvas || !playerPos) return;

    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radiusPx = Math.min(cx, cy) - 6;

    // Auto-scale smoothly so both the expanding discovered boundary and outer shrouded frontier remain clear
    const viewRadius = Math.min(fullMapRadius + 6, Math.max(baseRadius * 1.44, visualRadius * 1.2));
    const scale = radiusPx / viewRadius;
    const discoveredPx = Math.min(radiusPx, visualRadius * scale);

    minimapCtx.clearRect(0, 0, w, h);

    minimapCtx.save();
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    minimapCtx.clip();

    // 1. Undiscovered shrouded outer territory
    minimapCtx.fillStyle = 'rgba(6, 7, 12, 0.42)';
    minimapCtx.fillRect(0, 0, w, h);

    // Subtle full-world horizon ring inside the shroud
    const fullHorizonPx = fullMapRadius * scale;
    if (fullHorizonPx <= radiusPx) {
      minimapCtx.strokeStyle = 'rgba(130, 145, 175, 0.16)';
      minimapCtx.lineWidth = 1;
      minimapCtx.setLineDash([4, 6]);
      minimapCtx.beginPath();
      minimapCtx.arc(cx, cy, fullHorizonPx, 0, Math.PI * 2);
      minimapCtx.stroke();
      minimapCtx.setLineDash([]);
    }

    // 2. Discovered playable citadel floor disc
    const floorGrad = minimapCtx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(8, discoveredPx));
    floorGrad.addColorStop(0, 'rgba(34, 30, 36, 0.52)');
    floorGrad.addColorStop(0.58, 'rgba(22, 26, 28, 0.46)');
    floorGrad.addColorStop(1, 'rgba(20, 34, 24, 0.42)');
    minimapCtx.fillStyle = floorGrad;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx, 0, Math.PI * 2);
    minimapCtx.fill();

    // 3. Subtle crosshairs & unlocked wave threshold rings
    minimapCtx.strokeStyle = 'rgba(210, 184, 134, 0.14)';
    minimapCtx.lineWidth = 1;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, 11.5 * scale, 0, Math.PI * 2);
    minimapCtx.stroke();

    const maxRings = Math.max(1, wave);
    for (let rIdx = 1; rIdx < maxRings; rIdx++) {
      const wr = (baseRadius + (rIdx - 1) * radiusStep) * scale;
      if (wr < discoveredPx - 1) {
        minimapCtx.strokeStyle = 'rgba(196, 152, 82, 0.22)';
        minimapCtx.setLineDash([3, 4]);
        minimapCtx.beginPath();
        minimapCtx.arc(cx, cy, wr, 0, Math.PI * 2);
        minimapCtx.stroke();
        minimapCtx.setLineDash([]);
      }
    }

    // 8 radial causeway lines in expanded rings
    if (visualRadius > baseRadius + 0.5) {
      minimapCtx.strokeStyle = 'rgba(205, 190, 165, 0.18)';
      minimapCtx.lineWidth = 2.2;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const dx = -Math.cos(a);
        const dy = -Math.sin(a);
        minimapCtx.beginPath();
        minimapCtx.moveTo(cx + dx * (baseRadius * scale), cy + dy * (baseRadius * scale));
        minimapCtx.lineTo(cx + dx * discoveredPx, cy + dy * discoveredPx);
        minimapCtx.stroke();
      }
    }

    // 4. Discovered Arena Obstacles (pillars, trees, rocks, shrines)
    for (const obs of obstacles) {
      if (obs.kind === 'bonfire') continue;
      if (Math.hypot(obs.x, obs.z) > visualRadius + 1.0) continue;
      const ox = cx - obs.x * scale;
      const oy = cy - obs.z * scale;
      const r = Math.max(2.1, Math.min(4.6, obs.radius * scale));

      if (obs.kind === 'tree') {
        minimapCtx.fillStyle = 'rgba(72, 162, 88, 0.78)';
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r * 1.15, 0, Math.PI * 2);
        minimapCtx.fill();
      } else if (obs.kind === 'monolith' || obs.kind === 'brazier') {
        minimapCtx.fillStyle =
          obs.kind === 'brazier' ? 'rgba(255, 160, 64, 0.85)' : 'rgba(98, 210, 238, 0.82)';
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r, 0, Math.PI * 2);
        minimapCtx.fill();
      } else {
        minimapCtx.fillStyle = 'rgba(176, 166, 152, 0.65)';
        minimapCtx.fillRect(ox - r * 0.85, oy - r * 0.85, r * 1.7, r * 1.7);
      }
    }

    // 5. Hazard Zones (Burning Embers & Spike Traps)
    for (const hz of hazards) {
      if (hz.ringRef && hz.ringRef.riseProgress < 0.45) continue;
      const hx = cx - hz.x * scale;
      const hy = cy - hz.z * scale;
      const hr = Math.max(3.2, hz.radius * scale);

      if (hz.type === 'embers') {
        minimapCtx.fillStyle = 'rgba(255, 110, 32, 0.36)';
        minimapCtx.strokeStyle = 'rgba(255, 156, 68, 0.88)';
        minimapCtx.lineWidth = 1.4;
        minimapCtx.beginPath();
        minimapCtx.arc(hx, hy, hr, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.stroke();
      } else {
        minimapCtx.fillStyle = 'rgba(220, 48, 60, 0.42)';
        minimapCtx.strokeStyle = 'rgba(240, 92, 102, 0.88)';
        minimapCtx.lineWidth = 1.3;
        minimapCtx.beginPath();
        minimapCtx.moveTo(hx, hy - hr);
        minimapCtx.lineTo(hx + hr, hy);
        minimapCtx.lineTo(hx, hy + hr);
        minimapCtx.lineTo(hx - hr, hy);
        minimapCtx.closePath();
        minimapCtx.fill();
        minimapCtx.stroke();
      }
    }

    // 6. Active Discovered Boundary Frontier Ring
    const frontierGlow = minimapCtx.createRadialGradient(
      cx,
      cy,
      Math.max(2, discoveredPx - 6),
      cx,
      cy,
      discoveredPx + 5
    );
    frontierGlow.addColorStop(0, 'rgba(232, 174, 86, 0)');
    frontierGlow.addColorStop(0.55, 'rgba(232, 174, 86, 0.35)');
    frontierGlow.addColorStop(1, 'rgba(232, 174, 86, 0)');
    minimapCtx.fillStyle = frontierGlow;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx + 5, 0, Math.PI * 2);
    minimapCtx.fill();

    minimapCtx.strokeStyle = 'rgba(236, 188, 104, 0.9)';
    minimapCtx.lineWidth = 2.2;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx, 0, Math.PI * 2);
    minimapCtx.stroke();

    // 7. Central Bonfire Hearth
    if (bonfirePos) {
      const bx = cx - bonfirePos.x * scale;
      const by = cy - bonfirePos.z * scale;
      minimapCtx.fillStyle = '#ffb347';
      minimapCtx.beginPath();
      minimapCtx.moveTo(bx, by - 5.5);
      minimapCtx.lineTo(bx + 4.5, by);
      minimapCtx.lineTo(bx, by + 5.5);
      minimapCtx.lineTo(bx - 4.5, by);
      minimapCtx.closePath();
      minimapCtx.fill();
    }

    // 8. Soul Echo Beacon (if active)
    if (soulEcho && soulEcho.active) {
      const ex = cx - soulEcho.x * scale;
      const ey = cy - soulEcho.z * scale;
      const pulse = 5 + Math.sin(elapsed * 5) * 1.5;
      minimapCtx.strokeStyle = 'rgba(98, 232, 255, 0.85)';
      minimapCtx.lineWidth = 1.6;
      minimapCtx.beginPath();
      minimapCtx.arc(ex, ey, pulse, 0, Math.PI * 2);
      minimapCtx.stroke();

      minimapCtx.fillStyle = '#8ef4ff';
      minimapCtx.beginPath();
      minimapCtx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // 9. Alive Enemies
    for (const enemy of enemies) {
      if (!enemy || enemy.state === 'dead') continue;
      const ex = cx - enemy.root.position.x * scale;
      const ey = cy - enemy.root.position.z * scale;
      if (enemy.isBoss) {
        minimapCtx.fillStyle = '#ff384c';
        minimapCtx.strokeStyle = '#ffe17a';
        minimapCtx.lineWidth = 1.8;
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, 5.2, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.stroke();
      } else {
        minimapCtx.fillStyle = '#e8434e';
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, 3.4, 0, Math.PI * 2);
        minimapCtx.fill();
      }
    }

    // 10. Player Position, Camera Look Cone & Facing Chevron
    const px = cx - playerPos.x * scale;
    const py = cy - playerPos.z * scale;

    // Camera view cone
    const camAngle = Math.atan2(Math.sin(camYaw), -Math.cos(camYaw));
    minimapCtx.save();
    minimapCtx.translate(px, py);
    minimapCtx.rotate(camAngle);
    const fovGrad = minimapCtx.createRadialGradient(0, 0, 2, 0, 0, 34);
    fovGrad.addColorStop(0, 'rgba(255, 234, 178, 0.28)');
    fovGrad.addColorStop(1, 'rgba(255, 234, 178, 0)');
    minimapCtx.fillStyle = fovGrad;
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, 0);
    minimapCtx.arc(0, 0, 34, -Math.PI * 0.5 - 0.45, -Math.PI * 0.5 + 0.45);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.restore();

    // Player directional chevron
    minimapCtx.save();
    minimapCtx.translate(px, py);
    minimapCtx.rotate(-playerYaw);
    minimapCtx.fillStyle = '#fff5d6';
    minimapCtx.strokeStyle = '#18110c';
    minimapCtx.lineWidth = 1.8;
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, -7.5);
    minimapCtx.lineTo(5.6, 5.5);
    minimapCtx.lineTo(0, 2.4);
    minimapCtx.lineTo(-5.6, 5.5);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.stroke();
    minimapCtx.restore();

    minimapCtx.restore();

    // Crisp inner compass ticks
    minimapCtx.strokeStyle = 'rgba(206, 162, 92, 0.36)';
    minimapCtx.lineWidth = 1.2;
    for (let t = 0; t < 8; t++) {
      const ta = (t / 8) * Math.PI * 2;
      const innerT = t % 2 === 0 ? radiusPx - 5 : radiusPx - 3;
      minimapCtx.beginPath();
      minimapCtx.moveTo(cx + Math.cos(ta) * innerT, cy + Math.sin(ta) * innerT);
      minimapCtx.lineTo(cx + Math.cos(ta) * radiusPx, cy + Math.sin(ta) * radiusPx);
      minimapCtx.stroke();
    }

    if (minimapRadiusEl) {
      const nextText = `R ${Math.round(visualRadius)}M`;
      if (nextText !== lastMinimapRadiusLabel) {
        lastMinimapRadiusLabel = nextText;
        minimapRadiusEl.textContent = nextText;
      }
    }
  }

  function updateParryWindow({ active = false, progress = 0 }) {
    if (active) {
      const clamped = Math.max(0, Math.min(1, progress));
      if (!wasParryVisualActive) {
        if (parryBorderEl) {
          parryBorderEl.classList.remove('is-active');
          void parryBorderEl.offsetWidth;
          parryBorderEl.classList.add('is-active');
        }
        parryCrosshairEl?.classList.add('is-active');
        lockonReticleEl?.classList.add('is-parry-window');
        statusBarsEl?.classList.add('is-parry-window');
      }
      parryCrosshairEl?.style.setProperty('--parry-progress', clamped.toFixed(3));
      wasParryVisualActive = true;
    } else if (wasParryVisualActive) {
      parryBorderEl?.classList.remove('is-active');
      parryCrosshairEl?.classList.remove('is-active');
      lockonReticleEl?.classList.remove('is-parry-window');
      statusBarsEl?.classList.remove('is-parry-window');
      wasParryVisualActive = false;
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
    updateParryWindow,
    updateMinimap,
    logCombatEvent,
    triggerBloodSplatter,
    triggerWhiteFlash,
    triggerSoulCollectionParticles,
    triggerStaminaDepletedFlash,
    updateBonfirePrompt,
    updateSoulEchoPrompt,
    setAssetModalVisible,
    isAssetModalOpen,
    renderAssetSlots,
  };
}
