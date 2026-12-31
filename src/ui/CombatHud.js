import * as THREE from '../engine/index.js';
import { WORLD_MAPS, worldMapId } from '../scene/WorldMaps.js';

const BESTIARY_DEFEATS_STORAGE_KEY = 'husar_souls_bestiary_defeats_v1';

const BESTIARY_ENTRIES = {
  'Hollow Cultist': {
    rank: 'ASH CITADEL ZEALOT',
    isBoss: false,
    masteryTarget: 25,
    weakness: 'Backstab Criticals (1.65x), Shield Parries (1.55s Stagger), Heavy Combo Strikes 3-5',
    lore: 'Once devout wardens of the Ash Spire, their flesh withered into parchment as they drank cinder-ash to outlive the fading flame.',
  },
  'Hollow Elder': {
    rank: 'ASH CITADEL ELDER',
    isBoss: false,
    masteryTarget: 25,
    weakness: 'Dodge the two-handed lunge and strike during the long recovery.',
    lore: 'The oldest wardens still wear the robes in which they were buried. Their hands rise together in a final gesture of prayer.',
  },
  'Arch-Hollow Prelate': {
    rank: 'CITADEL BOSS · PHASE II AT 50% HP',
    isBoss: true,
    masteryTarget: 5,
    weakness: 'Heavy Attacks & Parries break Stun Gauge for Critical Riposte (2.05x), Soul Cleave [E], Rear Backstabs',
    lore: 'First Choir-Master of the Hollow Cult. Below half vitality he unseals an abyssal blood-shroud that hastens every strike.',
  },
};

const ENEMY_NAME_PATTERN = /(Arch-Hollow Prelate|Hollow Cultist|Hollow Elder)/g;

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
  onExportAssetSlot,
  onResetAssetSlot,
  getAssetSlotsState,
  onOpenDeathSummary,
  onCloseDeathSummary,
  getDeathSummaryData,
  onOpenSanctuary,
  onCloseSanctuary,
  onInteractNpc,
  getSanctuaryState,
  onSanctuaryAction,
  onOpenModelEditor,
  onEditAssetSlot,
  onOpenSettings,
  onCloseSettings,
  onChangeSettings,
  getSettingsState,
  onSelectSkill,
  onCycleSkill,
  onUseEstus,
  onEnterPractice,
  onExitPractice,
  onPracticePreset,
  onTogglePracticeAi,
  onTogglePracticeInf,
  onResetPractice,
  onRefillPractice,
  loadingScreen,
}) {
  const hpFillEl = document.getElementById('hud-hp-fill');
  const hpTrailEl = document.getElementById('hud-hp-trail');
  const hpTextEl = document.getElementById('hud-hp-text');

  const soulContainerEl = document.getElementById('soul-meter-container');
  const soulTrackEl = soulContainerEl?.querySelector('.soul-track');
  const soulFillEl = document.getElementById('hud-soul-fill');
  const soulTrailEl = document.getElementById('hud-soul-trail');
  const soulTextEl = document.getElementById('hud-soul-text');
  const soulThresholdTickEl = document.getElementById('soul-threshold-tick');
  const soulReadyBadgeEl = document.getElementById('soul-ready-badge');
  const skillSlotChips = Array.from(document.querySelectorAll('.skill-slot-chip'));
  const btnCycleSkillEl = document.getElementById('btn-cycle-skill');
  const soulAbsorptionBadgeEl = document.getElementById('soul-absorption-badge');
  const soulAbsorptionValueEl = document.getElementById('soul-absorption-value');
  let soulAbsorptionUiTimer = null;
  const soulShatterBuffEl = document.getElementById('soul-shatter-buff');
  const soulShatterTimerEl = document.getElementById('soul-shatter-timer');
  const speedBuffPillEl = document.getElementById('speed-buff-pill');
  const speedBuffLabelEl = speedBuffPillEl?.querySelector('.skill-buff-label');
  const speedBuffTimerEl = document.getElementById('speed-buff-timer');
  const defenseBuffPillEl = document.getElementById('defense-buff-pill');
  const defenseBuffLabelEl = defenseBuffPillEl?.querySelector('.skill-buff-label');
  const defenseBuffTimerEl = document.getElementById('defense-buff-timer');
  const soulsBalanceEl = document.getElementById('hud-souls-balance');
  const soulsPillEl = document.getElementById('hud-souls-pill');
  const btnEstusFlaskEl = document.getElementById('btn-estus-flask');
  const estusChargesEl = document.getElementById('hud-estus-charges');
  const safeAreaBadgeEl = document.getElementById('safe-area-badge');

  const staminaContainerEl = document.getElementById('stamina-meter-container');
  const staminaFillEl = document.getElementById('hud-stamina-fill');
  const staminaTextEl = document.getElementById('hud-stamina-text');
  const staminaTrackEl = document.querySelector('.stamina-track');
  const staminaThresholdTickEl = document.getElementById('stamina-threshold-tick');
  const staminaRollAlertEl = document.getElementById('stamina-roll-alert');
  let isStaminaFlashActive = false;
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
  const bestiaryProgressTextEl = document.getElementById('bestiary-card-progress-text');
  const bestiaryProgressFillEl = document.getElementById('bestiary-card-progress-fill');

  const deathSummaryModalEl = document.getElementById('death-summary-modal');
  const btnCloseDeathSummaryEl = document.getElementById('btn-close-death-summary');
  const btnWelcomeDeathsEl = document.getElementById('btn-welcome-deaths');
  const btnDeathSummaryEl = document.getElementById('btn-death-summary');
  const summaryTotalDeathsEl = document.getElementById('summary-total-deaths');
  const summaryHighestWaveEl = document.getElementById('summary-highest-wave');
  const summaryAvgWaveEl = document.getElementById('summary-avg-wave');
  const summaryBestKillsEl = document.getElementById('summary-best-kills');
  const summaryTopCausesEl = document.getElementById('summary-top-causes');
  const summaryRecentListEl = document.getElementById('summary-recent-list');
  const summaryBestiaryListEl = document.getElementById('summary-bestiary-list');

  function loadBestiaryDefeats() {
    const base = Object.fromEntries(Object.keys(BESTIARY_ENTRIES).map(name => [name, 0]));
    try {
      const raw = localStorage.getItem(BESTIARY_DEFEATS_STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      for (const key of Object.keys(BESTIARY_ENTRIES)) {
        const val = Number(parsed?.[key]);
        if (Number.isFinite(val) && val > 0) base[key] = Math.floor(val);
      }
    } catch (_err) {
      // Ignore storage errors
    }
    return base;
  }

  function saveBestiaryDefeats() {
    try {
      localStorage.setItem(BESTIARY_DEFEATS_STORAGE_KEY, JSON.stringify(bestiaryDefeats));
    } catch (_err) {
      // Ignore storage errors
    }
  }

  const bestiaryDefeats = loadBestiaryDefeats();

  function getBestiaryEntryProgress(enemyKey) {
    const info = BESTIARY_ENTRIES[enemyKey];
    const target = info?.masteryTarget || 10;
    const defeated = bestiaryDefeats[enemyKey] || 0;
    const pct = Math.min(100, Math.round((defeated / target) * 100));
    return { defeated, target, pct };
  }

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

  const npcInteractWidgetEl = document.getElementById('npc-interact-widget');
  const btnInteractNpcEl = document.getElementById('btn-interact-npc');
  const npcInteractLabelEl = document.getElementById('npc-interact-label');
  const npcInteractRoleEl = document.getElementById('npc-interact-role');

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
  const btnWelcomePractice = document.getElementById('btn-welcome-practice');
  const btnOpenPractice = document.getElementById('btn-open-practice');
  const btnOpenMenu = document.getElementById('btn-open-menu');

  const practicePanelEl = document.getElementById('practice-hud-panel');
  const btnPracticeCollapseEl = document.getElementById('btn-practice-collapse');
  const btnPracticeExitEl = document.getElementById('btn-practice-exit');
  const practicePresetBtns = Array.from(document.querySelectorAll('[data-practice-preset]'));
  const btnPracticeAiEl = document.getElementById('btn-practice-ai');
  const practiceAiStateEl = document.getElementById('practice-ai-state');
  const btnPracticeInfEl = document.getElementById('btn-practice-inf');
  const practiceInfStateEl = document.getElementById('practice-inf-state');
  const btnPracticeResetEl = document.getElementById('btn-practice-reset');
  const btnPracticeRefillEl = document.getElementById('btn-practice-refill');
  const practiceLastHitEl = document.getElementById('practice-last-hit');
  const practiceComboDmgEl = document.getElementById('practice-combo-dmg');
  const practiceParryCountEl = document.getElementById('practice-parry-count');
  const practiceChecklistWrapEl = document.getElementById('practice-checklist-wrap');
  const practiceCheckItems = Array.from(document.querySelectorAll('.practice-check-item[data-drill]'));
  const practiceComboPips = Array.from(document.querySelectorAll('#practice-combo-pips i'));

  const deathOverlayEl = document.getElementById('death-overlay');
  const deathStatsEl = document.getElementById('death-stats');
  const btnRespawn = document.getElementById('btn-respawn');

  const btnMute = document.getElementById('btn-mute-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');

  const btnOpenAssets = document.getElementById('btn-open-assets');
  const btnWelcomeAssets = document.getElementById('btn-welcome-assets');
  const btnOpenModelEditor = document.getElementById('btn-open-model-editor');
  const btnWelcomeModelEditor = document.getElementById('btn-welcome-model-editor');
  const btnAssetsOpenEditor = document.getElementById('btn-assets-open-editor');
  const assetModalEl = document.getElementById('asset-loader-modal');
  const btnCloseAssets = document.getElementById('btn-close-assets');
  const assetTargetSelectEl = document.getElementById('asset-target-select');
  const assetDropzoneEl = document.getElementById('asset-dropzone');
  const assetFileInputEl = document.getElementById('asset-file-input');
  const btnBrowseAssets = document.getElementById('btn-browse-assets');
  const assetSlotsListEl = document.getElementById('asset-slots-list');
  const assetMatchLogEl = document.getElementById('asset-match-log');

  const btnOpenSanctuary = document.getElementById('btn-open-sanctuary');
  const btnWelcomeSanctuary = document.getElementById('btn-welcome-sanctuary');
  const sanctuaryModalEl = document.getElementById('sanctuary-modal');
  const btnCloseSanctuary = document.getElementById('btn-close-sanctuary');
  const sanctuaryEyebrowEl = document.getElementById('sanctuary-npc-eyebrow');
  const sanctuarySoulsValueEl = document.getElementById('sanctuary-souls-value');
  const sanctuaryStatsStripEl = document.getElementById('sanctuary-stats-strip');
  const sanctuaryTabBtns = Array.from(document.querySelectorAll('.sanctuary-tab'));
  const sanctuaryFeedbackEl = document.getElementById('sanctuary-feedback');
  const sanctuaryBodyEl = document.getElementById('sanctuary-body');

  // Preloader UI & Game Settings Modal Elements
  const preloaderBoxEl = document.getElementById('preloader-status-box');
  const preloaderTextEl = document.getElementById('preloader-status-text');
  const preloaderPctEl = document.getElementById('preloader-pct');
  const preloaderBarFillEl = document.getElementById('preloader-bar-fill');
  const welcomeMapCards = Array.from(document.querySelectorAll('.welcome-map-card'));

  const settingsModalEl = document.getElementById('settings-modal');
  const btnOpenSettingsEl = document.getElementById('btn-open-settings');
  const btnWelcomeSettingsEl = document.getElementById('btn-welcome-settings');
  const btnCloseSettingsEl = document.getElementById('btn-close-settings');
  const settingsMapCards = Array.from(document.querySelectorAll('[data-settings-map]'));
  const settingAudioEnabledEl = document.getElementById('setting-audio-enabled');
  const settingAudioLabelEl = document.getElementById('setting-audio-label');
  const settingBloomEnabledEl = document.getElementById('setting-bloom-enabled');
  const settingBloomLabelEl = document.getElementById('setting-bloom-label');
  const settingShadowQualityEl = document.getElementById('setting-shadow-quality');

  let bannerTimeout = null;
  const MAX_LOG_ENTRIES = 8;

  btnWelcomeStart?.addEventListener('click', () => onStart?.());
  btnWelcomePractice?.addEventListener('click', () => onEnterPractice?.());
  btnOpenPractice?.addEventListener('click', () => {
    if (btnOpenPractice.classList.contains('is-active')) {
      onExitPractice?.();
    } else {
      onEnterPractice?.();
    }
  });
  btnPracticeExitEl?.addEventListener('click', () => onExitPractice?.());
  btnPracticeCollapseEl?.addEventListener('click', () => {
    const collapsed = practiceChecklistWrapEl?.classList.toggle('is-collapsed');
    if (btnPracticeCollapseEl) {
      btnPracticeCollapseEl.textContent = collapsed ? '▸' : '▾';
    }
  });
  for (const btn of practicePresetBtns) {
    btn.addEventListener('click', () => {
      onPracticePreset?.(btn.dataset.practicePreset || 'dummy');
    });
  }
  btnPracticeAiEl?.addEventListener('click', () => onTogglePracticeAi?.());
  btnPracticeInfEl?.addEventListener('click', () => onTogglePracticeInf?.());
  btnPracticeResetEl?.addEventListener('click', () => onResetPractice?.());
  btnPracticeRefillEl?.addEventListener('click', () => onRefillPractice?.());

  for (const chip of skillSlotChips) {
    chip.addEventListener('click', () => {
      onSelectSkill?.(chip.dataset.skillId || 'offensive');
    });
  }
  btnCycleSkillEl?.addEventListener('click', () => onCycleSkill?.());
  btnEstusFlaskEl?.addEventListener('click', () => onUseEstus?.());

  btnRespawn?.addEventListener('click', () => onRespawn?.());
  btnOpenMenu?.addEventListener('click', () => onOpenMenu?.());
  btnMute?.addEventListener('click', () => onToggleMute?.());
  btnRestBonfireEl?.addEventListener('click', () => onBonfireRest?.());
  btnRetrieveEchoEl?.addEventListener('click', () => onRetrieveEcho?.());
  btnInteractNpcEl?.addEventListener('click', () => onInteractNpc?.());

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
      if (item.skeletonSummary) {
        const skelBadge = document.createElement('div');
        skelBadge.className = 'asset-slot-skeleton';
        skelBadge.textContent = item.skeletonSummary;
        info.appendChild(skelBadge);
      }
      row.appendChild(info);

      const isModelSlot =
        item.key === 'player' ||
        item.key === 'enemy:cultist' ||
        item.key === 'enemy:elder' ||
        item.key === 'enemy:boss' ||
        item.key === 'world:shape';

      if (item.activeName || isModelSlot) {
        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'asset-slot-actions';

        if (isModelSlot && onEditAssetSlot) {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'asset-slot-edit';
          editBtn.textContent = 'EDIT 3D';
          editBtn.title = 'Open this slot in the 3D Model Asset Editor & Auto-Rigger';
          editBtn.addEventListener('click', () => {
            setAssetModalVisible(false);
            onEditAssetSlot(item.key);
          });
          actionsWrap.appendChild(editBtn);
        }

        if (item.hasModel && onExportAssetSlot) {
          const exportBtn = document.createElement('button');
          exportBtn.type = 'button';
          exportBtn.className = 'asset-slot-export';
          exportBtn.textContent = 'EXPORT .GLB';
          exportBtn.title = 'Export this attached 3D model as a binary .glb file';
          exportBtn.addEventListener('click', async () => {
            exportBtn.disabled = true;
            exportBtn.textContent = 'EXPORTING...';
            try {
              const res = await onExportAssetSlot(item.key);
              if (assetMatchLogEl && res) {
                if (assetMatchLogEl.querySelector('.asset-log-empty')) {
                  assetMatchLogEl.innerHTML = '';
                }
                const div = document.createElement('div');
                div.className = 'asset-log-item';
                const strong = document.createElement('strong');
                strong.textContent = res.ok ? res.fileName : item.key;
                div.appendChild(strong);
                div.appendChild(
                  document.createTextNode(
                    res.ok
                      ? ` → exported (${Math.max(1, Math.round((res.bytes || 0) / 1024))} KB)`
                      : ` → export failed (${res.error || 'unknown error'})`
                  )
                );
                assetMatchLogEl.prepend(div);
              }
            } finally {
              exportBtn.disabled = false;
              exportBtn.textContent = 'EXPORT .GLB';
            }
          });
          actionsWrap.appendChild(exportBtn);
        }

        if (item.activeName) {
          const resetBtn = document.createElement('button');
          resetBtn.type = 'button';
          resetBtn.className = 'asset-slot-reset';
          resetBtn.textContent = 'RESET';
          resetBtn.addEventListener('click', () => {
            onResetAssetSlot?.(item.key);
            renderAssetSlots();
          });
          actionsWrap.appendChild(resetBtn);
        }
        row.appendChild(actionsWrap);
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
    const files = Array.from(fileList || []);
    if (files.length === 0 || !onAttachAssetFiles) return;
    const target = assetTargetSelectEl?.value || 'auto';
    const runAttach = async (update) => {
      update?.({ progress: 25, status: `Parsing ${files.length} file(s)...` });
      let results;
      try {
        results = await onAttachAssetFiles(files, target);
      } catch (error) {
        results = [{ fileName: files[0].name, target, slot: 'import', status: error.message || 'Import failed' }];
      }
      update?.({ progress: 85, status: 'Refreshing asset slots & rig summaries...' });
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
      return results;
    };

    if (loadingScreen?.runTask) {
      await loadingScreen.runTask(
        {
          eyebrow: 'EXTERNAL ASSET LOADER',
          title: 'ATTACHING 3D ASSETS',
          status: 'Reading model & texture files...',
          progress: 12,
          theme: 'cyan',
          minDurationMs: 240,
        },
        runAttach
      );
    } else {
      await runAttach();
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
  btnOpenModelEditor?.addEventListener('click', () => onOpenModelEditor?.('player'));
  btnWelcomeModelEditor?.addEventListener('click', () => onOpenModelEditor?.('player'));
  btnAssetsOpenEditor?.addEventListener('click', () => {
    setAssetModalVisible(false);
    const val = assetTargetSelectEl?.value;
    const target =
      val === 'player' || val === 'enemy:cultist' || val === 'enemy:elder' || val === 'enemy:boss' || val === 'world:shape'
        ? val
        : 'player';
    onOpenModelEditor?.(target);
  });
  btnCloseAssets?.addEventListener('click', () => {
    setAssetModalVisible(false);
    onCloseAssets?.();
  });
  btnBrowseAssets?.addEventListener('click', () => assetFileInputEl?.click());
  assetFileInputEl?.addEventListener('change', (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (selectedFiles.length > 0) {
      handleIncomingAssetFiles(selectedFiles);
    }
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
    const droppedFiles = Array.from(e.dataTransfer?.files || []);
    if (droppedFiles.length > 0) {
      handleIncomingAssetFiles(droppedFiles);
    }
  });

  function renderDeathSummary(summaryData) {
    const data = summaryData || getDeathSummaryData?.() || { totalDeaths: 0, recentDeaths: [] };
    const recent = Array.isArray(data.recentDeaths) ? data.recentDeaths : [];
    const totalDeaths = Math.max(recent.length, Number(data.totalDeaths) || 0);

    if (summaryTotalDeathsEl) summaryTotalDeathsEl.textContent = String(totalDeaths);

    if (recent.length > 0) {
      let maxWave = 0;
      let sumWave = 0;
      let maxKills = 0;
      const causeMap = new Map();

      recent.forEach((d, idx) => {
        const w = Math.max(1, Number(d.wave) || 1);
        const k = Math.max(0, Number(d.kills) || 0);
        const cause = String(d.cause || 'Hollow Cultist');
        if (w > maxWave) maxWave = w;
        if (k > maxKills) maxKills = k;
        sumWave += w;

        const existing = causeMap.get(cause) || { cause, count: 0, latestIdx: idx };
        existing.count += 1;
        existing.latestIdx = Math.min(existing.latestIdx, idx);
        causeMap.set(cause, existing);
      });

      if (summaryHighestWaveEl) summaryHighestWaveEl.textContent = `WAVE ${maxWave}`;
      if (summaryAvgWaveEl) summaryAvgWaveEl.textContent = (sumWave / recent.length).toFixed(1);
      if (summaryBestKillsEl) summaryBestKillsEl.textContent = String(maxKills);

      if (summaryTopCausesEl) {
        summaryTopCausesEl.innerHTML = '';
        const topThree = Array.from(causeMap.values())
          .sort((a, b) => b.count - a.count || a.latestIdx - b.latestIdx)
          .slice(0, 3);

        topThree.forEach((item, rankIdx) => {
          const sharePct = Math.round((item.count / recent.length) * 100);
          const row = document.createElement('div');
          row.className = 'death-cause-row';

          const top = document.createElement('div');
          top.className = 'death-cause-top';

          const left = document.createElement('div');
          const rankSpan = document.createElement('span');
          rankSpan.className = 'death-cause-rank';
          rankSpan.textContent = `#${rankIdx + 1}`;
          const nameSpan = document.createElement('span');
          nameSpan.className = 'death-cause-name';
          nameSpan.textContent = item.cause;
          left.appendChild(rankSpan);
          left.appendChild(nameSpan);

          const meta = document.createElement('span');
          meta.className = 'death-cause-meta';
          meta.textContent = `${item.count} ${item.count === 1 ? 'demise' : 'demises'} (${sharePct}%)`;

          top.appendChild(left);
          top.appendChild(meta);
          row.appendChild(top);

          const track = document.createElement('div');
          track.className = 'death-cause-bar-track';
          const fill = document.createElement('div');
          fill.className = 'death-cause-bar-fill';
          fill.style.width = `${Math.max(8, sharePct)}%`;
          track.appendChild(fill);
          row.appendChild(track);

          summaryTopCausesEl.appendChild(row);
        });
      }

      if (summaryRecentListEl) {
        summaryRecentListEl.innerHTML = '';
        for (const entry of recent.slice(0, 10)) {
          const row = document.createElement('div');
          row.className = 'recent-death-row';

          const left = document.createElement('span');
          left.className = 'recent-death-wave';
          left.textContent = `WAVE ${Math.max(1, Number(entry.wave) || 1)} · ${Math.max(0, Number(entry.kills) || 0)} SLAIN`;

          const right = document.createElement('span');
          right.className = 'recent-death-cause';
          right.textContent = `Slain by ${entry.cause || 'Hollow Cultist'}`;

          row.appendChild(left);
          row.appendChild(right);
          summaryRecentListEl.appendChild(row);
        }
      }
    } else {
      if (summaryHighestWaveEl) summaryHighestWaveEl.textContent = '—';
      if (summaryAvgWaveEl) summaryAvgWaveEl.textContent = '—';
      if (summaryBestKillsEl) summaryBestKillsEl.textContent = '—';
      if (summaryTopCausesEl) {
        summaryTopCausesEl.innerHTML = '<div class="asset-log-empty">No recent deaths recorded yet.</div>';
      }
      if (summaryRecentListEl) {
        summaryRecentListEl.innerHTML = '<div class="asset-log-empty">Stand fast, Husar — no demises logged.</div>';
      }
    }

    if (summaryBestiaryListEl) {
      summaryBestiaryListEl.innerHTML = '';
      for (const [enemyName, info] of Object.entries(BESTIARY_ENTRIES)) {
        const prog = getBestiaryEntryProgress(enemyName);
        const card = document.createElement('div');
        card.className = `summary-bestiary-item${info.isBoss ? ' is-boss' : ''}`;

        const head = document.createElement('div');
        head.className = 'summary-bestiary-head';
        const title = document.createElement('span');
        title.className = 'summary-bestiary-name';
        title.textContent = enemyName;
        const pctEl = document.createElement('span');
        pctEl.className = 'summary-bestiary-pct';
        pctEl.textContent = `${prog.pct}%`;
        head.appendChild(title);
        head.appendChild(pctEl);
        card.appendChild(head);

        const track = document.createElement('div');
        track.className = 'bestiary-progress-track';
        const fill = document.createElement('div');
        fill.className = 'bestiary-progress-fill';
        fill.style.width = `${prog.pct}%`;
        if (info.isBoss) {
          fill.style.background = 'linear-gradient(90deg, #981d5c 0%, #ff7ad4 100%)';
        }
        track.appendChild(fill);
        card.appendChild(track);

        const sub = document.createElement('div');
        sub.className = 'summary-bestiary-sub';
        sub.textContent = `${prog.defeated} / ${prog.target} defeated in combat log`;
        card.appendChild(sub);

        summaryBestiaryListEl.appendChild(card);
      }
    }
  }

  function setDeathSummaryModalVisible(visible) {
    if (!deathSummaryModalEl) return;
    deathSummaryModalEl.classList.toggle('hidden', !visible);
    if (visible) {
      renderDeathSummary();
    }
  }

  function isDeathSummaryModalOpen() {
    return Boolean(deathSummaryModalEl && !deathSummaryModalEl.classList.contains('hidden'));
  }

  function openDeathSummary() {
    onOpenDeathSummary?.();
    setDeathSummaryModalVisible(true);
  }

  deathsPillEl?.addEventListener('click', openDeathSummary);
  btnWelcomeDeathsEl?.addEventListener('click', openDeathSummary);
  btnDeathSummaryEl?.addEventListener('click', openDeathSummary);
  btnCloseDeathSummaryEl?.addEventListener('click', () => {
    setDeathSummaryModalVisible(false);
    onCloseDeathSummary?.();
  });

  let activeSanctuaryTab = 'shop';
  let selectedEnchantUid = '';
  let selectedGambleUid = '';
  let selectedMergePrimaryUid = '';
  let selectedMergeSacrificeUid = '';
  let sanctuaryFeedbackTimer = null;

  function setSanctuaryFeedback(message, tone = 'info') {
    if (!sanctuaryFeedbackEl) return;
    if (!message) {
      sanctuaryFeedbackEl.classList.add('hidden');
      sanctuaryFeedbackEl.textContent = '';
      return;
    }
    sanctuaryFeedbackEl.classList.remove('hidden', 'is-error', 'is-gold');
    if (tone === 'error') sanctuaryFeedbackEl.classList.add('is-error');
    else if (tone === 'gold') sanctuaryFeedbackEl.classList.add('is-gold');
    sanctuaryFeedbackEl.textContent = message;
    if (sanctuaryFeedbackTimer) clearTimeout(sanctuaryFeedbackTimer);
    sanctuaryFeedbackTimer = setTimeout(() => {
      sanctuaryFeedbackEl.classList.add('hidden');
    }, 4500);
  }

  function makeSanctuaryBtn(label, className, onClick, disabled = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sanctuary-action-btn${className ? ` ${className}` : ''}`;
    btn.textContent = label;
    btn.disabled = Boolean(disabled);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function makeSectionHeader(titleText, subText) {
    const head = document.createElement('div');
    head.className = 'sanctuary-section-head';
    const title = document.createElement('div');
    title.className = 'sanctuary-section-title';
    title.textContent = titleText;
    const sub = document.createElement('div');
    sub.className = 'sanctuary-section-sub';
    sub.textContent = subText;
    head.appendChild(title);
    head.appendChild(sub);
    return head;
  }

  function renderSanctuaryModal() {
    if (!sanctuaryBodyEl || !getSanctuaryState) return;
    const data = getSanctuaryState();
    if (!data) return;

    const { snapshot, derived, helpers } = data;
    const rarityColors = snapshot.rarityColors || {};

    if (sanctuarySoulsValueEl) {
      sanctuarySoulsValueEl.textContent = String(snapshot.soulsBalance);
    }

    const tabEyebrows = {
      shop: 'HALVAR THE ARMORER · WEAPONS & ARMORY SHOP',
      enchant: 'VESPERA THE RUNESMITH · ITEM ENCHANTING & RUNES',
      gamble: 'VESPERA THE RUNESMITH · PREFIX GAMBLING',
      merge: 'TORIN THE FORGEMASTER · ANVIL WEAPON MERGING',
    };
    if (sanctuaryEyebrowEl) {
      sanctuaryEyebrowEl.textContent = tabEyebrows[activeSanctuaryTab] || 'CITADEL SANCTUARY BAZAAR';
    }

    for (const tabBtn of sanctuaryTabBtns) {
      tabBtn.classList.toggle('is-active', tabBtn.dataset.tab === activeSanctuaryTab);
    }

    if (sanctuaryStatsStripEl) {
      sanctuaryStatsStripEl.innerHTML = '';
      const chips = [
        ['WEAPON', derived.weapon.fullName],
        ['ATK', `+${derived.weaponDamageBonus}`],
        ['MAGIC POWER', `${derived.magicPowerPct || Math.round((derived.magicPowerMult || 1) * 100)}%`],
        ['VITALITY', `${120 + derived.bonusMaxHp} HP`],
        ['STAMINA', `${100 + derived.bonusMaxStamina}`],
        ['DEF', `${Math.round(derived.armorReduction * 100)}% MIT`],
        ['SOUL RATE', `${Math.round(derived.soulGainMult * 100)}%`],
      ];
      for (const [k, v] of chips) {
        const chip = document.createElement('div');
        chip.className = 'sanctuary-stat-chip';
        chip.appendChild(document.createTextNode(`${k}: `));
        const strong = document.createElement('strong');
        strong.textContent = String(v);
        chip.appendChild(strong);
        sanctuaryStatsStripEl.appendChild(chip);
      }
    }

    const allOwned = [...snapshot.weapons, ...snapshot.armors];
    if (!allOwned.some((i) => i.uid === selectedEnchantUid)) {
      selectedEnchantUid = snapshot.equippedWeaponUid || allOwned[0]?.uid || '';
    }
    if (!allOwned.some((i) => i.uid === selectedGambleUid)) {
      selectedGambleUid = snapshot.equippedWeaponUid || allOwned[0]?.uid || '';
    }
    if (!snapshot.weapons.some((w) => w.uid === selectedMergePrimaryUid)) {
      selectedMergePrimaryUid = snapshot.equippedWeaponUid || snapshot.weapons[0]?.uid || '';
    }
    if (
      !snapshot.weapons.some((w) => w.uid === selectedMergeSacrificeUid) ||
      selectedMergeSacrificeUid === selectedMergePrimaryUid
    ) {
      const alt = snapshot.weapons.find((w) => w.uid !== selectedMergePrimaryUid);
      selectedMergeSacrificeUid = alt ? alt.uid : '';
    }

    sanctuaryBodyEl.innerHTML = '';

    const runAction = (action, payload) => {
      if (!onSanctuaryAction) return;
      const res = onSanctuaryAction(action, payload);
      if (res) {
        if (res.ok) {
          setSanctuaryFeedback(res.message || 'Done.', res.ascended ? 'gold' : 'info');
        } else {
          setSanctuaryFeedback(res.error || 'Action failed.', 'error');
        }
      }
      renderSanctuaryModal();
    };

    if (activeSanctuaryTab === 'shop') {
      // 1. Owned Armory & Weapons Inventory
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'YOUR ARMORY & EQUIPPED GEAR',
          'Equip owned weapons & armor or sell spares for Souls'
        )
      );
      const ownedGrid = document.createElement('div');
      ownedGrid.className = 'sanctuary-grid';

      for (const item of allOwned) {
        const isEquipped =
          item.uid === snapshot.equippedWeaponUid || item.uid === snapshot.equippedArmorUid;
        const card = document.createElement('div');
        card.className = `sanctuary-item-card${isEquipped ? ' is-equipped' : ''}`;

        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = item.fullName;
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rarityColors[item.displayRarity] || '#d8d0c4';
        badge.textContent = `${item.displayRarity.toUpperCase()} · T${item.tier}`;
        head.appendChild(nameEl);
        head.appendChild(badge);
        card.appendChild(head);

        const statsRow = document.createElement('div');
        statsRow.className = 'sanctuary-item-stats';
        const fmtSignedPct = (v) => {
          const n = Math.round((v || 0) * 100);
          return n >= 0 ? `+${n}%` : `${n}%`;
        };
        const statTags =
          item.kind === 'weapon'
            ? [
                `+${item.totalBonusDamage} ATK`,
                `+${Math.round((item.magicBonus || 0) * 100)}% MAG`,
                `+${Math.round(item.critBonus * 100)}% CRIT`,
                `STAGGER ×${item.staggerMult}`,
                `SOUL ×${item.soulMult}`,
              ]
            : [
                `+${item.bonusHp} HP`,
                `+${item.bonusStamina} STAM`,
                `DEF ${Math.round(item.mitigation * 100)}%`,
                `+${Math.round((item.magicBonus || 0) * 100)}% MAG`,
                `${fmtSignedPct((item.moveSpeedMult || 1) - 1)} SPD`,
                `HAZARD -${Math.round(item.hazardResist * 100)}%`,
              ];
        if (item.rune) statTags.push(`RUNE: ${item.rune.name}`);
        for (const tag of statTags) {
          const s = document.createElement('span');
          s.textContent = tag;
          statsRow.appendChild(s);
        }
        card.appendChild(statsRow);

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        actions.appendChild(
          makeSanctuaryBtn(
            isEquipped ? 'EQUIPPED' : 'EQUIP',
            isEquipped ? 'is-cyan' : '',
            () => runAction('equip', { uid: item.uid }),
            isEquipped
          )
        );
        if (!isEquipped) {
          actions.appendChild(
            makeSanctuaryBtn(
              `SELL (+${item.sellValue})`,
              'is-muted',
              () => runAction('sell', { uid: item.uid })
            )
          );
        }
        card.appendChild(actions);
        ownedGrid.appendChild(card);
      }
      sanctuaryBodyEl.appendChild(ownedGrid);

      // 2. Halvar's Weapons for Sale
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'WEAPONS FOR SALE',
          'Buy blades directly or purchase duplicates to fuse at Torin’s Anvil'
        )
      );
      const wGrid = document.createElement('div');
      wGrid.className = 'sanctuary-grid';
      for (const tpl of snapshot.weaponCatalog) {
        const card = document.createElement('div');
        card.className = 'sanctuary-item-card';

        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = tpl.name;
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rarityColors[tpl.rarity] || '#d8d0c4';
        badge.textContent = `${tpl.rarity.toUpperCase()} · T${tpl.tier}`;
        head.appendChild(nameEl);
        head.appendChild(badge);
        card.appendChild(head);

        const desc = document.createElement('div');
        desc.className = 'sanctuary-item-desc';
        desc.textContent = tpl.desc;
        card.appendChild(desc);

        const statsRow = document.createElement('div');
        statsRow.className = 'sanctuary-item-stats';
        [
          `+${tpl.baseDamage} ATK`,
          `+${Math.round((tpl.magicPower || 0) * 100)}% MAG`,
          `+${Math.round(tpl.critBonus * 100)}% CRIT`,
          `+${tpl.reachBonus.toFixed(2)}M REACH`,
          `SOUL ×${tpl.soulMult}`,
        ].forEach((tag) => {
          const s = document.createElement('span');
          s.textContent = tag;
          statsRow.appendChild(s);
        });
        card.appendChild(statsRow);

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        const canAfford = snapshot.soulsBalance >= tpl.cost;
        actions.appendChild(
          makeSanctuaryBtn(
            `BUY · ${tpl.cost} SOULS`,
            '',
            () => runAction('buyWeapon', { templateId: tpl.id }),
            !canAfford
          )
        );
        card.appendChild(actions);
        wGrid.appendChild(card);
      }
      sanctuaryBodyEl.appendChild(wGrid);

      // 3. Halvar's Armor Sets for Sale
      sanctuaryBodyEl.appendChild(
        makeSectionHeader('ARMORY SETS FOR SALE', 'Reinforce your Husar cuirass, stamina & hazard ward')
      );
      const aGrid = document.createElement('div');
      aGrid.className = 'sanctuary-grid';
      for (const tpl of snapshot.armorCatalog) {
        const card = document.createElement('div');
        card.className = 'sanctuary-item-card';

        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = tpl.name;
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rarityColors[tpl.rarity] || '#d8d0c4';
        badge.textContent = `${tpl.rarity.toUpperCase()} · T${tpl.tier}`;
        head.appendChild(nameEl);
        head.appendChild(badge);
        card.appendChild(head);

        const desc = document.createElement('div');
        desc.className = 'sanctuary-item-desc';
        desc.textContent = tpl.desc;
        card.appendChild(desc);

        const spdDelta = Math.round((tpl.moveSpeedMult - 1) * 100);
        const statsRow = document.createElement('div');
        statsRow.className = 'sanctuary-item-stats';
        [
          `+${tpl.bonusHp} HP`,
          `+${tpl.bonusStamina} STAM`,
          `DEF ${Math.round(tpl.mitigation * 100)}%`,
          `+${Math.round((tpl.magicPower || 0) * 100)}% MAG`,
          `${spdDelta >= 0 ? '+' : ''}${spdDelta}% SPD`,
          `HAZARD -${Math.round(tpl.hazardResist * 100)}%`,
        ].forEach((tag) => {
          const s = document.createElement('span');
          s.textContent = tag;
          statsRow.appendChild(s);
        });
        card.appendChild(statsRow);

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        const canAfford = snapshot.soulsBalance >= tpl.cost;
        actions.appendChild(
          makeSanctuaryBtn(
            `BUY · ${tpl.cost} SOULS`,
            '',
            () => runAction('buyArmor', { templateId: tpl.id }),
            !canAfford
          )
        );
        card.appendChild(actions);
        aGrid.appendChild(card);
      }
      sanctuaryBodyEl.appendChild(aGrid);
    } else if (activeSanctuaryTab === 'enchant') {
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'SELECT ITEM TO ENCHANT',
          'Raise weapon (+10) or armor (+5) level and bind an elemental rune'
        )
      );
      const selectRow = document.createElement('div');
      selectRow.className = 'sanctuary-select-row';
      const select = document.createElement('select');
      select.className = 'sanctuary-select';
      for (const item of allOwned) {
        const opt = document.createElement('option');
        opt.value = item.uid;
        opt.textContent = `[${item.kind.toUpperCase()}] ${item.fullName}`;
        opt.selected = item.uid === selectedEnchantUid;
        select.appendChild(opt);
      }
      select.addEventListener('change', (e) => {
        selectedEnchantUid = e.target.value;
        renderSanctuaryModal();
      });
      selectRow.appendChild(select);
      sanctuaryBodyEl.appendChild(selectRow);

      const selectedItem = allOwned.find((i) => i.uid === selectedEnchantUid) || allOwned[0];
      if (selectedItem) {
        const maxLv = selectedItem.kind === 'weapon' ? 10 : 5;
        const cost = helpers.getEnchantCost(selectedItem);
        const chance = Math.round(helpers.getEnchantSuccessChance(selectedItem) * 100);
        const atMax = selectedItem.enchantLevel >= maxLv;

        const upgCard = document.createElement('div');
        upgCard.className = 'sanctuary-merge-preview';
        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const title = document.createElement('div');
        title.className = 'sanctuary-item-name';
        title.textContent = `${selectedItem.fullName} → +${Math.min(maxLv, selectedItem.enchantLevel + 1)}`;
        const chanceBadge = document.createElement('span');
        chanceBadge.className = 'sanctuary-rarity-badge';
        chanceBadge.style.color = '#72f0ff';
        chanceBadge.textContent = atMax ? 'MAX LEVEL' : `${chance}% SUCCESS`;
        head.appendChild(title);
        head.appendChild(chanceBadge);
        upgCard.appendChild(head);

        const desc = document.createElement('div');
        desc.className = 'sanctuary-item-desc';
        desc.textContent =
          selectedItem.kind === 'weapon'
            ? 'Each enchant level grants +3 base ATK, +2% Magic Power, and intensifies blade arcane glow.'
            : 'Each armor enchant grants +12 Max HP, +4 Stamina, +2% DEF Mitigation, and +1.5% Magic Power.';
        upgCard.appendChild(desc);

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        actions.appendChild(
          makeSanctuaryBtn(
            atMax ? `MAXED (+${maxLv})` : `ENCHANT TO +${selectedItem.enchantLevel + 1} · ${cost} SOULS`,
            'is-cyan',
            () => runAction('enchantUpgrade', { uid: selectedItem.uid }),
            atMax || snapshot.soulsBalance < cost
          )
        );
        upgCard.appendChild(actions);
        sanctuaryBodyEl.appendChild(upgCard);

        sanctuaryBodyEl.appendChild(
          makeSectionHeader('INFUSE ELEMENTAL RUNE', 'Bind an arcane rune into the selected gear')
        );
        const rGrid = document.createElement('div');
        rGrid.className = 'sanctuary-rune-grid';
        for (const rune of snapshot.runes) {
          const isBound = selectedItem.runeId === rune.id;
          const rCard = document.createElement('div');
          rCard.className = `sanctuary-item-card${isBound ? ' is-equipped' : ''}`;

          const rHead = document.createElement('div');
          rHead.className = 'sanctuary-item-head';
          const rName = document.createElement('div');
          rName.className = 'sanctuary-item-name';
          rName.style.color = rune.cssColor;
          rName.textContent = rune.name;
          const rTag = document.createElement('span');
          rTag.className = 'sanctuary-rarity-badge';
          rTag.style.color = rune.cssColor;
          rTag.textContent = isBound ? 'BOUND' : `${rune.cost} SOULS`;
          rHead.appendChild(rName);
          rHead.appendChild(rTag);
          rCard.appendChild(rHead);

          const rDesc = document.createElement('div');
          rDesc.className = 'sanctuary-item-desc';
          rDesc.textContent = rune.desc;
          rCard.appendChild(rDesc);

          const rActions = document.createElement('div');
          rActions.className = 'sanctuary-item-actions';
          rActions.appendChild(
            makeSanctuaryBtn(
              isBound ? 'ACTIVE RUNE' : `INFUSE · ${rune.cost} SOULS`,
              'is-cyan',
              () => runAction('infuseRune', { uid: selectedItem.uid, runeId: rune.id }),
              isBound || snapshot.soulsBalance < rune.cost
            )
          );
          rCard.appendChild(rActions);
          rGrid.appendChild(rCard);
        }
        sanctuaryBodyEl.appendChild(rGrid);
      }
    } else if (activeSanctuaryTab === 'gamble') {
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'GAMBLE BONUS PREFIX',
          'Spin the Citadel Loom for Common → Mythic bonus modifiers on weapons or armor'
        )
      );
      const selectRow = document.createElement('div');
      selectRow.className = 'sanctuary-select-row';
      const select = document.createElement('select');
      select.className = 'sanctuary-select';
      for (const item of allOwned) {
        const opt = document.createElement('option');
        opt.value = item.uid;
        opt.textContent = `[${item.kind.toUpperCase()}] ${item.fullName}`;
        opt.selected = item.uid === selectedGambleUid;
        select.appendChild(opt);
      }
      select.addEventListener('change', (e) => {
        selectedGambleUid = e.target.value;
        renderSanctuaryModal();
      });
      selectRow.appendChild(select);
      sanctuaryBodyEl.appendChild(selectRow);

      const targetItem = allOwned.find((i) => i.uid === selectedGambleUid) || allOwned[0];
      if (targetItem) {
        const currentBox = document.createElement('div');
        currentBox.className = 'sanctuary-merge-preview';
        const cHead = document.createElement('div');
        cHead.className = 'sanctuary-item-head';
        const cName = document.createElement('div');
        cName.className = 'sanctuary-item-name';
        cName.textContent = targetItem.fullName;
        const cBadge = document.createElement('span');
        cBadge.className = 'sanctuary-rarity-badge';
        const pRarity = targetItem.prefix?.rarity || 'None';
        cBadge.style.color = rarityColors[pRarity] || '#9e9484';
        cBadge.textContent = targetItem.prefix
          ? `PREFIX: ${targetItem.prefix.name.toUpperCase()} (${pRarity})`
          : 'NO PREFIX YET';
        cHead.appendChild(cName);
        cHead.appendChild(cBadge);
        currentBox.appendChild(cHead);
        sanctuaryBodyEl.appendChild(currentBox);

        const gCards = document.createElement('div');
        gCards.className = 'sanctuary-gamble-cards';

        const tiers = [
          {
            title: 'STANDARD FATE ROLL',
            badge: '60 SOULS',
            color: '#56cfff',
            cost: 60,
            highStakes: false,
            desc: 'Rolls any prefix (Common to Mythic). Grants bonus ATK/Crit/Soul Rate or HP/Speed/Mitigation.',
          },
          {
            title: 'HIGH-STAKES ASTRAL ROLL',
            badge: '130 SOULS · RARE+ GUARANTEED',
            color: '#ffb838',
            cost: 130,
            highStakes: true,
            desc: "Guarantees Rare, Epic, or Mythic prefix (Godslayer's, Astral-Forged, Immortal's, Seraphic).",
          },
        ];

        for (const t of tiers) {
          const gc = document.createElement('div');
          gc.className = 'sanctuary-item-card';
          const gh = document.createElement('div');
          gh.className = 'sanctuary-item-head';
          const gn = document.createElement('div');
          gn.className = 'sanctuary-item-name';
          gn.textContent = t.title;
          const gb = document.createElement('span');
          gb.className = 'sanctuary-rarity-badge';
          gb.style.color = t.color;
          gb.textContent = t.badge;
          gh.appendChild(gn);
          gh.appendChild(gb);
          gc.appendChild(gh);

          const gd = document.createElement('div');
          gd.className = 'sanctuary-item-desc';
          gd.textContent = t.desc;
          gc.appendChild(gd);

          const ga = document.createElement('div');
          ga.className = 'sanctuary-item-actions';
          ga.appendChild(
            makeSanctuaryBtn(
              `ROLL PREFIX · ${t.cost} SOULS`,
              t.highStakes ? '' : 'is-cyan',
              () => runAction('gamblePrefix', { uid: targetItem.uid, highStakes: t.highStakes }),
              snapshot.soulsBalance < t.cost
            )
          );
          gc.appendChild(ga);
          gCards.appendChild(gc);
        }
        sanctuaryBodyEl.appendChild(gCards);
      }
    } else if (activeSanctuaryTab === 'merge') {
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'TORIN’S ANVIL · WEAPON MERGE',
          'Fuse two weapons together: same-tier merges ascend to a higher Tier; higher rank boosts ATK & Enchant'
        )
      );

      if (snapshot.weapons.length < 2) {
        const emptyMsg = document.createElement('div');
        emptyMsg.className = 'sanctuary-merge-preview';
        emptyMsg.textContent =
          'You need at least 2 weapons in your Armory to perform a merge. Purchase another weapon from Halvar first!';
        sanctuaryBodyEl.appendChild(emptyMsg);
      } else {
        const layout = document.createElement('div');
        layout.className = 'sanctuary-merge-layout';

        const pPanel = document.createElement('div');
        pPanel.className = 'sanctuary-item-card';
        const pLabel = document.createElement('div');
        pLabel.className = 'asset-panel-title';
        pLabel.textContent = 'PRIMARY WEAPON (BASE)';
        const pSel = document.createElement('select');
        pSel.className = 'sanctuary-select';
        for (const w of snapshot.weapons) {
          const opt = document.createElement('option');
          opt.value = w.uid;
          opt.textContent = `${w.fullName} (T${w.tier} · +${w.totalBonusDamage} ATK)`;
          opt.selected = w.uid === selectedMergePrimaryUid;
          pSel.appendChild(opt);
        }
        pSel.addEventListener('change', (e) => {
          selectedMergePrimaryUid = e.target.value;
          renderSanctuaryModal();
        });
        pPanel.appendChild(pLabel);
        pPanel.appendChild(pSel);
        layout.appendChild(pPanel);

        const sPanel = document.createElement('div');
        sPanel.className = 'sanctuary-item-card';
        const sLabel = document.createElement('div');
        sLabel.className = 'asset-panel-title';
        sLabel.textContent = 'SACRIFICE CATALYST (CONSUMED)';
        const sSel = document.createElement('select');
        sSel.className = 'sanctuary-select';
        for (const w of snapshot.weapons) {
          if (w.uid === selectedMergePrimaryUid) continue;
          const opt = document.createElement('option');
          opt.value = w.uid;
          opt.textContent = `${w.fullName} (T${w.tier} · +${w.totalBonusDamage} ATK)`;
          opt.selected = w.uid === selectedMergeSacrificeUid;
          sSel.appendChild(opt);
        }
        sSel.addEventListener('change', (e) => {
          selectedMergeSacrificeUid = e.target.value;
          renderSanctuaryModal();
        });
        sPanel.appendChild(sLabel);
        sPanel.appendChild(sSel);
        layout.appendChild(sPanel);

        sanctuaryBodyEl.appendChild(layout);

        const preview = helpers.getMergePreview(selectedMergePrimaryUid, selectedMergeSacrificeUid);
        if (preview && preview.ok) {
          const p = preview.preview;
          const box = document.createElement('div');
          box.className = 'sanctuary-merge-preview';

          const head = document.createElement('div');
          head.className = 'sanctuary-item-head';
          const nameEl = document.createElement('div');
          nameEl.className = 'sanctuary-item-name';
          nameEl.textContent = `RESULT: ${p.fullName}`;
          const badge = document.createElement('span');
          badge.className = 'sanctuary-rarity-badge';
          badge.style.color = rarityColors[p.displayRarity] || '#ffb838';
          badge.textContent = preview.ascended
            ? `ASCENDED TIER ${p.tier}!`
            : `${p.displayRarity.toUpperCase()} · T${p.tier}`;
          head.appendChild(nameEl);
          head.appendChild(badge);
          box.appendChild(head);

          const stats = document.createElement('div');
          stats.className = 'sanctuary-item-stats';
          [
            `+${p.totalBonusDamage} ATK`,
            `+${Math.round((p.magicBonus || 0) * 100)}% MAG`,
            `ENCHANT +${p.enchantLevel}`,
            `CRIT +${Math.round(p.critBonus * 100)}%`,
            `SOUL ×${p.soulMult}`,
            p.prefix ? `PREFIX: ${p.prefix.name}` : 'NO PREFIX',
            p.rune ? `RUNE: ${p.rune.name}` : 'NO RUNE',
          ].forEach((tag) => {
            const s = document.createElement('span');
            s.textContent = tag;
            stats.appendChild(s);
          });
          box.appendChild(stats);

          const actions = document.createElement('div');
          actions.className = 'sanctuary-item-actions';
          actions.appendChild(
            makeSanctuaryBtn(
              `FORGE & MERGE WEAPONS · ${preview.cost} SOULS`,
              '',
              () =>
                runAction('mergeWeapons', {
                  primaryUid: selectedMergePrimaryUid,
                  sacrificeUid: selectedMergeSacrificeUid,
                }),
              snapshot.soulsBalance < preview.cost
            )
          );
          box.appendChild(actions);
          sanctuaryBodyEl.appendChild(box);
        }
      }
    }
  }

  function setSanctuaryModalVisible(visible, initialTab = null) {
    if (!sanctuaryModalEl) return;
    if (visible && initialTab) {
      activeSanctuaryTab = initialTab;
    }
    sanctuaryModalEl.classList.toggle('hidden', !visible);
    if (visible) {
      setSanctuaryFeedback('');
      renderSanctuaryModal();
    }
  }

  function isSanctuaryModalOpen() {
    return Boolean(sanctuaryModalEl && !sanctuaryModalEl.classList.contains('hidden'));
  }

  const openSanctuaryFromUi = (tab = null) => {
    onOpenSanctuary?.();
    setSanctuaryModalVisible(true, tab);
  };
  btnOpenSanctuary?.addEventListener('click', () => openSanctuaryFromUi());
  btnWelcomeSanctuary?.addEventListener('click', () => openSanctuaryFromUi());
  soulsPillEl?.addEventListener('click', () => openSanctuaryFromUi());
  btnCloseSanctuary?.addEventListener('click', () => {
    setSanctuaryModalVisible(false);
    onCloseSanctuary?.();
  });
  for (const tabBtn of sanctuaryTabBtns) {
    tabBtn.addEventListener('click', () => {
      activeSanctuaryTab = tabBtn.dataset.tab || 'shop';
      renderSanctuaryModal();
    });
  }

  function syncSettingsUi(settings = null) {
    const s = settings || getSettingsState?.() || {};
    const mapId = worldMapId(s.worldMap);
    for (const card of welcomeMapCards) {
      card.classList.toggle('is-active', card.dataset.mapChoice === mapId);
    }
    for (const card of settingsMapCards) {
      card.classList.toggle('is-active', card.dataset.settingsMap === mapId);
    }
    const audioEnabled = Boolean(s.audioEnabled);
    if (settingAudioEnabledEl) settingAudioEnabledEl.checked = audioEnabled;
    if (settingAudioLabelEl) settingAudioLabelEl.textContent = audioEnabled ? 'ENABLED' : 'MUTED';

    const bloomEnabled = s.bloomEnabled !== false;
    if (settingBloomEnabledEl) settingBloomEnabledEl.checked = bloomEnabled;
    if (settingBloomLabelEl) settingBloomLabelEl.textContent = bloomEnabled ? 'ENABLED' : 'OFF';

    if (settingShadowQualityEl && s.shadowQuality) {
      settingShadowQualityEl.value = s.shadowQuality;
    }

    const startText = document.getElementById('welcome-start-text');
    if (startText && startText.textContent.startsWith('ENTER')) {
      startText.textContent = WORLD_MAPS[mapId].enter;
    }
  }

  function setSettingsModalVisible(visible) {
    if (!settingsModalEl) return;
    settingsModalEl.classList.toggle('hidden', !visible);
    if (visible) {
      syncSettingsUi();
    }
  }

  function isSettingsModalOpen() {
    return Boolean(settingsModalEl && !settingsModalEl.classList.contains('hidden'));
  }

  const openSettingsFromUi = () => {
    onOpenSettings?.();
    setSettingsModalVisible(true);
  };
  btnOpenSettingsEl?.addEventListener('click', openSettingsFromUi);
  btnWelcomeSettingsEl?.addEventListener('click', openSettingsFromUi);
  btnCloseSettingsEl?.addEventListener('click', () => {
    setSettingsModalVisible(false);
    onCloseSettings?.();
  });

  for (const card of welcomeMapCards) {
    card.addEventListener('click', () => {
      const next = onChangeSettings?.({ worldMap: card.dataset.mapChoice || 'citadel' });
      syncSettingsUi(next);
    });
  }
  for (const card of settingsMapCards) {
    card.addEventListener('click', () => {
      const next = onChangeSettings?.({ worldMap: card.dataset.settingsMap || 'citadel' });
      syncSettingsUi(next);
    });
  }
  settingAudioEnabledEl?.addEventListener('change', (e) => {
    const next = onChangeSettings?.({ audioEnabled: Boolean(e.target.checked) });
    syncSettingsUi(next);
  });
  settingBloomEnabledEl?.addEventListener('change', (e) => {
    const next = onChangeSettings?.({ bloomEnabled: Boolean(e.target.checked) });
    syncSettingsUi(next);
  });
  settingShadowQualityEl?.addEventListener('change', (e) => {
    const next = onChangeSettings?.({ shadowQuality: e.target.value });
    syncSettingsUi(next);
  });

  function updatePreloader({ progress = 0, label = '', done = false } = {}) {
    const pct = Math.max(0, Math.min(100, Math.round(progress)));
    if (preloaderTextEl && label) preloaderTextEl.textContent = label;
    if (preloaderPctEl) preloaderPctEl.textContent = `${pct}%`;
    if (preloaderBarFillEl) preloaderBarFillEl.style.width = `${pct}%`;
    preloaderBoxEl?.classList.toggle('is-ready', Boolean(done));
  }

  function updateSafeAreaBadge(inSafeArea) {
    safeAreaBadgeEl?.classList.toggle('hidden', !inSafeArea);
  }

  function setWelcomeVisible(visible, buttonLabel = null) {
    if (!welcomeOverlayEl) return;
    welcomeOverlayEl.classList.toggle('hidden', !visible);
    const startText = document.getElementById('welcome-start-text');
    if (startText) {
      if (buttonLabel) {
        startText.textContent = buttonLabel;
      } else {
        const s = getSettingsState?.();
        startText.textContent = WORLD_MAPS[worldMapId(s?.worldMap)].enter;
      }
    }
    if (visible) {
      syncSettingsUi();
    }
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
    syncSettingsUi();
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

  function updateVitals({
    hp,
    maxHp,
    soul,
    maxSoul,
    soulCost,
    activeSkillId = 'offensive',
    activeSkillShort = 'CLEAVE',
    activeSkillCosts = { offensive: 35, speedup: 25, defense: 30 },
    speedBuffTimer = 0,
    speedBuffPct = 35,
    defenseBuffTimer = 0,
    defenseBuffPct = 42,
    practiceMode = false,
    stamina,
    maxStamina,
    rollMinStamina = 14,
    wave,
    kills,
    soulsBalance = 0,
    soulShatterTimer = 0,
    estusCharges = 3,
    maxEstus = 3,
    isDrinkingEstus = false,
  }) {
    const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    if (hpFillEl) hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    if (hpTrailEl) hpTrailEl.style.width = `${hpPct.toFixed(1)}%`;
    if (hpTextEl) hpTextEl.textContent = `${Math.ceil(hp)} / ${maxHp}`;

    const soulPct = Math.max(0, Math.min(100, (soul / maxSoul) * 100));
    if (soulFillEl) soulFillEl.style.width = `${soulPct.toFixed(1)}%`;
    if (soulTrailEl) soulTrailEl.style.width = `${soulPct.toFixed(1)}%`;
    if (soulTextEl) soulTextEl.textContent = `${Math.floor(soul)} / ${maxSoul}`;
    if (soulTrackEl) soulTrackEl.setAttribute('aria-valuenow', String(Math.floor(soul)));
    if (soulThresholdTickEl && maxSoul > 0) {
      const tickPct = Math.max(5, Math.min(95, (soulCost / maxSoul) * 100));
      soulThresholdTickEl.style.left = `${tickPct.toFixed(1)}%`;
      soulThresholdTickEl.title = `Active Skill Cost (${soulCost} Soul)`;
    }
    const ready = soul >= soulCost;
    soulContainerEl?.classList.toggle('is-charged', ready);
    if (soulReadyBadgeEl) {
      soulReadyBadgeEl.classList.toggle('hidden', !ready);
      soulReadyBadgeEl.classList.toggle('is-speed', activeSkillId === 'speedup');
      soulReadyBadgeEl.classList.toggle('is-defense', activeSkillId === 'defense');
      soulReadyBadgeEl.textContent = `${activeSkillShort} [E] READY`;
    }

    for (const chip of skillSlotChips) {
      const id = chip.dataset.skillId || 'offensive';
      const cost = activeSkillCosts[id] ?? soulCost;
      chip.classList.toggle('is-selected', id === activeSkillId);
      chip.classList.toggle('is-affordable', soul >= cost);
    }

    const shattered = soulShatterTimer > 0;
    soulContainerEl?.classList.toggle('is-shattered', shattered);
    soulShatterBuffEl?.classList.toggle('hidden', !shattered);
    if (shattered && soulShatterTimerEl) {
      soulShatterTimerEl.textContent = `${soulShatterTimer.toFixed(1)}s`;
    }

    const speedActive = speedBuffTimer > 0;
    speedBuffPillEl?.classList.toggle('hidden', !speedActive);
    if (speedActive) {
      if (speedBuffLabelEl) speedBuffLabelEl.textContent = `⚡ QUICKSILVER RUSH +${speedBuffPct}% SPD`;
      if (speedBuffTimerEl) speedBuffTimerEl.textContent = `${speedBuffTimer.toFixed(1)}s`;
    }

    const defenseActive = defenseBuffTimer > 0;
    defenseBuffPillEl?.classList.toggle('hidden', !defenseActive);
    if (defenseActive) {
      if (defenseBuffLabelEl) defenseBuffLabelEl.textContent = `🛡 AEGIS BASTION -${defenseBuffPct}% DMG`;
      if (defenseBuffTimerEl) defenseBuffTimerEl.textContent = `${defenseBuffTimer.toFixed(1)}s`;
    }

    if (soulsBalanceEl) {
      soulsBalanceEl.textContent = String(Math.max(0, Math.floor(soulsBalance)));
    }

    const stamPct = Math.max(0, Math.min(100, (stamina / maxStamina) * 100));
    if (staminaFillEl) staminaFillEl.style.width = `${stamPct.toFixed(1)}%`;
    if (staminaTextEl) staminaTextEl.textContent = `${Math.floor(stamina)} / ${maxStamina}`;
    if (staminaTrackEl) staminaTrackEl.setAttribute('aria-valuenow', String(Math.floor(stamina)));
    if (staminaThresholdTickEl && maxStamina > 0) {
      const threshPct = Math.max(2, Math.min(95, (rollMinStamina / maxStamina) * 100));
      staminaThresholdTickEl.style.left = `${threshPct.toFixed(1)}%`;
    }
    const rollUnavailable = stamina < rollMinStamina;
    staminaContainerEl?.classList.toggle('is-roll-unavailable', rollUnavailable);
    if (staminaRollAlertEl && !isStaminaFlashActive) {
      staminaRollAlertEl.classList.toggle('hidden', !rollUnavailable);
      if (rollUnavailable) {
        staminaRollAlertEl.textContent = '! LOW STAMINA · NO ROLL';
      }
    }

    if (wavePillEl) {
      wavePillEl.textContent = practiceMode
        ? 'PRACTICE ARENA · TRAINING'
        : `WAVE ${wave} · SLAIN ${kills}`;
    }

    if (estusChargesEl) {
      estusChargesEl.textContent = `${Math.max(0, Math.floor(estusCharges))}/${Math.max(1, Math.floor(maxEstus))}`;
    }
    if (btnEstusFlaskEl) {
      btnEstusFlaskEl.classList.toggle('is-empty', estusCharges <= 0);
      btnEstusFlaskEl.classList.toggle('is-drinking', Boolean(isDrinkingEstus));
    }
  }

  function updatePracticeHud({
    active = false,
    preset = 'dummy',
    aiActive = false,
    infResources = true,
    lastHitLabel = '—',
    comboDmg = 0,
    parries = 0,
    comboStepsMask = 0,
    drills = {},
  } = {}) {
    practicePanelEl?.classList.toggle('hidden', !active);
    if (btnOpenPractice) {
      btnOpenPractice.classList.toggle('is-active', Boolean(active));
      btnOpenPractice.textContent = active ? 'EXIT PRACTICE' : 'PRACTICE';
    }
    if (!active) return;

    for (const btn of practicePresetBtns) {
      btn.classList.toggle('is-active', (btn.dataset.practicePreset || 'dummy') === preset);
    }
    if (btnPracticeAiEl) {
      btnPracticeAiEl.classList.toggle('is-on', Boolean(aiActive));
    }
    if (practiceAiStateEl) {
      practiceAiStateEl.textContent = aiActive ? 'ON' : 'OFF';
    }
    if (btnPracticeInfEl) {
      btnPracticeInfEl.classList.toggle('is-on', Boolean(infResources));
    }
    if (practiceInfStateEl) {
      practiceInfStateEl.textContent = infResources ? 'ON' : 'OFF';
    }
    if (practiceLastHitEl) {
      practiceLastHitEl.textContent = lastHitLabel || '—';
    }
    if (practiceComboDmgEl) {
      practiceComboDmgEl.textContent = String(Math.max(0, Math.round(comboDmg)));
    }
    if (practiceParryCountEl) {
      practiceParryCountEl.textContent = String(Math.max(0, Math.floor(parries)));
    }
    for (let i = 0; i < practiceComboPips.length; i++) {
      const lit = (comboStepsMask & (1 << i)) !== 0;
      practiceComboPips[i].classList.toggle('is-lit', lit);
    }
    for (const item of practiceCheckItems) {
      const key = item.dataset.drill;
      const done = Boolean(key && drills[key]);
      item.classList.toggle('is-done', done);
      const box = item.querySelector('.practice-check-box');
      if (box) box.textContent = done ? '✓' : '○';
    }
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

    const prog = getBestiaryEntryProgress(enemyKey);
    if (bestiaryProgressTextEl) {
      bestiaryProgressTextEl.textContent = `${prog.defeated} / ${prog.target} SLAIN · ${prog.pct}%`;
    }
    if (bestiaryProgressFillEl) {
      bestiaryProgressFillEl.style.width = `${prog.pct}%`;
    }

    bestiaryTooltipEl.classList.toggle('is-boss', Boolean(info.isBoss));
    bestiaryTooltipEl.classList.remove('hidden');

    const rect = anchorEl.getBoundingClientRect();
    const cardW = bestiaryTooltipEl.offsetWidth || 288;
    const cardH = bestiaryTooltipEl.offsetHeight || 190;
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
    const textStr = String(text || '');
    const slainMatch = textStr.match(/Slain\s+(Arch-Hollow Prelate|Hollow Cultist|Hollow Elder)\b/i);
    if (slainMatch) {
      const matchedKey = Object.keys(BESTIARY_ENTRIES).find(
        (k) => k.toLowerCase() === slainMatch[1].toLowerCase()
      );
      if (matchedKey) {
        bestiaryDefeats[matchedKey] = (bestiaryDefeats[matchedKey] || 0) + 1;
        saveBestiaryDefeats();
        if (isDeathSummaryModalOpen()) {
          renderDeathSummary();
        }
      }
    }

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
  let cachedBloodVignette = null;
  let cachedBloodVignetteW = 0;
  let cachedBloodVignetteH = 0;

  function buildBloodVignetteStamp(w, h) {
    const safeW = Math.max(256, Math.round(w * 0.5));
    const safeH = Math.max(256, Math.round(h * 0.5));
    const off = document.createElement('canvas');
    off.width = safeW;
    off.height = safeH;
    const octx = off.getContext('2d');
    if (octx) {
      const grad = octx.createRadialGradient(
        safeW * 0.5,
        safeH * 0.5,
        Math.min(safeW, safeH) * 0.28,
        safeW * 0.5,
        safeH * 0.5,
        Math.max(safeW, safeH) * 0.72
      );
      grad.addColorStop(0, 'rgba(130, 8, 16, 0)');
      grad.addColorStop(0.68, 'rgba(145, 10, 18, 0.38)');
      grad.addColorStop(1, 'rgba(110, 4, 10, 0.78)');
      octx.fillStyle = grad;
      octx.fillRect(0, 0, safeW, safeH);
    }
    cachedBloodVignette = off;
    cachedBloodVignetteW = w;
    cachedBloodVignetteH = h;
    return off;
  }

  function resizeBloodCanvas() {
    if (!bloodCanvas) return;
    bloodCanvas.width = window.innerWidth;
    bloodCanvas.height = window.innerHeight;
    cachedBloodVignette = null;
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

    // Peripheral crimson damage vignette flash (uses pre-rendered offscreen stamp)
    if (bloodEdgeAlpha > 0.005) {
      if (!cachedBloodVignette || cachedBloodVignetteW !== w || cachedBloodVignetteH !== h) {
        buildBloodVignetteStamp(w, h);
      }
      if (cachedBloodVignette) {
        bloodCtx.save();
        bloodCtx.globalAlpha = Math.max(0, Math.min(1, bloodEdgeAlpha));
        bloodCtx.drawImage(cachedBloodVignette, 0, 0, w, h);
        bloodCtx.restore();
      }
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

  const MAX_BLOOD_DROPS = 26;

  function triggerBloodSplatter(intensity = 1.0) {
    if (!bloodCtx || !bloodCanvas) return;
    const w = bloodCanvas.width;
    const h = bloodCanvas.height;
    bloodEdgeAlpha = Math.min(1.0, Math.max(bloodEdgeAlpha, 0.72 * intensity));

    const loadScale = bloodDrops.length > 10 ? 0.5 : 1.0;
    const rawCount = Math.round((16 + 10 * intensity) * loadScale);
    const available = Math.max(4, MAX_BLOOD_DROPS - bloodDrops.length);
    const dropCount = Math.min(rawCount, available);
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

  function updateNpcInteractPrompt({ visible, label, role }) {
    if (!npcInteractWidgetEl) return;
    npcInteractWidgetEl.classList.toggle('hidden', !visible);
    if (!visible) return;
    if (npcInteractLabelEl && label) npcInteractLabelEl.textContent = label;
    if (npcInteractRoleEl && role) npcInteractRoleEl.textContent = role;
  }

  let staminaFlashTimer = null;
  function triggerStaminaDepletedFlash() {
    if (!staminaTrackEl) return;
    isStaminaFlashActive = true;
    staminaTrackEl.classList.remove('is-depleted-flash');
    void staminaTrackEl.offsetWidth;
    staminaTrackEl.classList.add('is-depleted-flash');

    if (staminaRollAlertEl) {
      staminaRollAlertEl.textContent = '! NO STAMINA · ROLL UNAVAILABLE';
      staminaRollAlertEl.classList.remove('hidden', 'is-flashing');
      void staminaRollAlertEl.offsetWidth;
      staminaRollAlertEl.classList.add('is-flashing');
    }

    if (staminaFlashTimer) clearTimeout(staminaFlashTimer);
    staminaFlashTimer = setTimeout(() => {
      isStaminaFlashActive = false;
      staminaTrackEl.classList.remove('is-depleted-flash');
      if (staminaRollAlertEl) {
        staminaRollAlertEl.classList.remove('is-flashing');
        const stillLow = staminaContainerEl?.classList.contains('is-roll-unavailable');
        staminaRollAlertEl.classList.toggle('hidden', !stillLow);
        if (stillLow) {
          staminaRollAlertEl.textContent = '! LOW STAMINA · NO ROLL';
        }
      }
    }, 780);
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

  let estusFlashTimer = null;
  function triggerEstusEmptyFlash() {
    if (!btnEstusFlaskEl) return;
    btnEstusFlaskEl.classList.remove('is-empty-flash');
    void btnEstusFlaskEl.offsetWidth;
    btnEstusFlaskEl.classList.add('is-empty-flash');
    if (estusFlashTimer) clearTimeout(estusFlashTimer);
    estusFlashTimer = setTimeout(() => {
      btnEstusFlaskEl.classList.remove('is-empty-flash');
    }, 420);
  }

  let whiteFlashTimer = null;
  let lastWhiteFlashMs = 0;
  function triggerWhiteFlash(intensity = 0.28) {
    if (!screenFlashEl) return;
    const nowMs = performance.now();
    if (nowMs - lastWhiteFlashMs < 140) return;
    lastWhiteFlashMs = nowMs;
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
  const MAX_SOUL_PARTICLES = 36;
  let lastSoulCollectBurstMs = 0;
  const soulOrbStampCache = new Map();
  let soulArrivalFlareStamp = null;
  let soulFxRunning = false;
  let soulFxLastTs = 0;
  let soulAbsorbTimer = null;
  let soulConsumeTimer = null;
  const tmpConsumeWorld = new THREE.Vector3();

  function getSoulOrbStamp(color) {
    let stamp = soulOrbStampCache.get(color);
    if (stamp) return stamp;
    const size = 64;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (octx) {
      const half = size * 0.5;
      const grad = octx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, 'rgba(242, 254, 255, 1)');
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, 'rgba(56, 200, 255, 0)');
      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
    }
    soulOrbStampCache.set(color, off);
    return off;
  }

  function getSoulFlareStamp() {
    if (soulArrivalFlareStamp) return soulArrivalFlareStamp;
    const size = 64;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (octx) {
      const half = size * 0.5;
      const flareGrad = octx.createRadialGradient(half, half, 0, half, half, half);
      flareGrad.addColorStop(0, 'rgba(235, 253, 255, 0.85)');
      flareGrad.addColorStop(0.5, 'rgba(92, 232, 255, 0.35)');
      flareGrad.addColorStop(1, 'rgba(92, 232, 255, 0)');
      octx.fillStyle = flareGrad;
      octx.fillRect(0, 0, size, size);
    }
    soulArrivalFlareStamp = off;
    return off;
  }

  function preloadVfxCaches() {
    [
      '#54e8ff',
      '#8ef4ff',
      '#38c8ff',
      '#9c7dff',
      '#7ef2ff',
      '#ffffff',
      '#a985ff',
      '#ffe87a',
      '#ffb838',
    ].forEach((hex) => getSoulOrbStamp(hex));
    getSoulFlareStamp();
    if (bloodCanvas) {
      buildBloodVignetteStamp(bloodCanvas.width, bloodCanvas.height);
    }
  }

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

  function triggerSoulAbsorptionFeedback({ pct = 4, amount = 4, isBoss = false } = {}) {
    pulseSoulMeterAbsorb();
    if (!soulAbsorptionBadgeEl) return;
    soulAbsorptionBadgeEl.classList.add('is-triggered');
    if (soulAbsorptionValueEl) {
      soulAbsorptionValueEl.textContent = `+${pct}% (+${amount} SOUL${isBoss ? ' · BOSS' : ''})`;
    }
    if (soulAbsorptionUiTimer) clearTimeout(soulAbsorptionUiTimer);
    soulAbsorptionUiTimer = setTimeout(() => {
      soulAbsorptionBadgeEl.classList.remove('is-triggered');
      if (soulAbsorptionValueEl) {
        soulAbsorptionValueEl.textContent = 'LIGHT COMBO +4–9%';
      }
    }, 1150);
  }

  function pulseSoulMeterConsume() {
    if (!soulContainerEl) return;
    soulContainerEl.classList.add('is-consuming');
    if (soulConsumeTimer) clearTimeout(soulConsumeTimer);
    soulConsumeTimer = setTimeout(() => {
      soulContainerEl.classList.remove('is-consuming');
    }, 440);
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

    // Resolve live target coordinates inside the top-left SOUL METER bar (for 'collect' particles)
    const targetRect = (soulTrackEl || soulContainerEl)?.getBoundingClientRect();
    const meterTargetX = targetRect ? targetRect.left + targetRect.width * 0.55 : 150;
    const meterTargetY = targetRect ? targetRect.top + targetRect.height * 0.5 : 88;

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

      if (p.mode === 'parry') {
        const drag = Math.pow(0.06, dt);
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 6) p.trail.shift();

        const alpha = (1 - t) * (1 - t * 0.5);
        if (p.trail.length >= 2 && soulParticles.length <= 20) {
          for (let k = 1; k < p.trail.length; k++) {
            const prev = p.trail[k - 1];
            const curr = p.trail[k];
            const frac = k / p.trail.length;
            soulFxCtx.strokeStyle = p.color;
            soulFxCtx.globalAlpha = Math.max(0, alpha * frac * 0.78);
            soulFxCtx.lineWidth = Math.max(1.2, p.size * frac * 0.95);
            soulFxCtx.beginPath();
            soulFxCtx.moveTo(prev.x, prev.y);
            soulFxCtx.lineTo(curr.x, curr.y);
            soulFxCtx.stroke();
          }
        }
        const drawR = p.size * (1.35 - t * 0.55) * 2.4;
        const orbStamp = getSoulOrbStamp(p.color);
        soulFxCtx.globalAlpha = Math.max(0, alpha);
        soulFxCtx.drawImage(orbStamp, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2);

        if (t >= 1) {
          soulParticles.splice(i, 1);
        }
        continue;
      }

      const u = t < 0.35 ? 2.2 * t * t : 1 - Math.pow(-1.54 * t + 1.54, 2) * 0.65;
      const eased =
        p.mode === 'consume'
          ? Math.max(0, Math.min(1, t * t * (2.6 - 1.6 * t)))
          : Math.max(0, Math.min(1, t * t * (3 - 2 * t)));
      const oneMinus = 1 - eased;

      let destX = meterTargetX;
      let destY = meterTargetY;
      let ctrlX = p.cx;
      let ctrlY = p.cy;

      if (p.mode === 'consume') {
        if (typeof p.getTargetWorldPos === 'function' && p.camera) {
          p.getTargetWorldPos(tmpConsumeWorld);
          tmpProj.copy(tmpConsumeWorld).project(p.camera);
          if (tmpProj.z <= 1) {
            p.lastDestX = Math.max(30, Math.min(w - 30, (tmpProj.x * 0.5 + 0.5) * w));
            p.lastDestY = Math.max(30, Math.min(h - 30, (-tmpProj.y * 0.5 + 0.5) * h));
          }
        }
        destX = p.lastDestX ?? w * 0.5;
        destY = p.lastDestY ?? h * 0.54;
        ctrlX = (p.sx + destX) * 0.5 + p.arcOffsetX;
        ctrlY = (p.sy + destY) * 0.5 + p.arcOffsetY;
      }

      const x =
        oneMinus * oneMinus * p.sx +
        2 * oneMinus * eased * ctrlX +
        eased * eased * destX;
      const y =
        oneMinus * oneMinus * p.sy +
        2 * oneMinus * eased * ctrlY +
        eased * eased * destY;

      p.trail.push({ x, y });
      if (p.trail.length > (p.mode === 'consume' ? 9 : 7)) p.trail.shift();

      const alpha = (t < 0.14 ? t / 0.14 : t > 0.86 ? (1 - t) / 0.14 : 1) * (0.85 + 0.15 * u);

      // Draw luminous tail trail (skipped under heavy particle bursts to avoid Canvas2D stutter)
      if (p.trail.length >= 2 && soulParticles.length <= 20) {
        for (let k = 1; k < p.trail.length; k++) {
          const prev = p.trail[k - 1];
          const curr = p.trail[k];
          const frac = k / p.trail.length;
          soulFxCtx.strokeStyle = p.color;
          soulFxCtx.globalAlpha = Math.max(0, alpha * frac * (p.mode === 'consume' ? 0.68 : 0.52));
          soulFxCtx.lineWidth = Math.max(1, p.size * frac * 0.9);
          soulFxCtx.beginPath();
          soulFxCtx.moveTo(prev.x, prev.y);
          soulFxCtx.lineTo(curr.x, curr.y);
          soulFxCtx.stroke();
        }
      }

      // Draw glowing soul orb core using pre-rendered offscreen Canvas2D stamp
      const radius = p.size * (p.mode === 'consume' ? 1.3 - eased * 0.45 : 1.25 - eased * 0.4);
      const drawR = radius * 2.6;
      const orbStamp = getSoulOrbStamp(p.color);
      soulFxCtx.globalAlpha = Math.max(0, alpha);
      soulFxCtx.drawImage(orbStamp, x - drawR, y - drawR, drawR * 2, drawR * 2);

      if (t >= 1) {
        if (p.mode === 'consume') {
          const flareStamp = getSoulFlareStamp();
          soulFxCtx.globalAlpha = 0.65;
          soulFxCtx.drawImage(flareStamp, destX - 18, destY - 18, 36, 36);
        } else {
          pulseSoulMeterAbsorb();
        }
        soulParticles.splice(i, 1);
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

  function triggerParryImpactBurst(worldPos, camera = null) {
    if (!soulFxCtx || !soulFxCanvas || !worldPos || !camera) return;
    tmpProj.copy(worldPos).project(camera);

    const w = soulFxCanvas.width;
    const h = soulFxCanvas.height;
    let startX = w * 0.5;
    let startY = h * 0.5;
    if (tmpProj.z <= 1) {
      startX = Math.max(40, Math.min(w - 40, (tmpProj.x * 0.5 + 0.5) * w));
      startY = Math.max(40, Math.min(h - 40, (-tmpProj.y * 0.5 + 0.5) * h));
    }

    const palette = ['#ffffff', '#ffe87a', '#ffb838', '#fff4b8'];
    const baseCount = soulParticles.length > 14 ? 12 : 22;
    const room = MAX_SOUL_PARTICLES - soulParticles.length;
    if (room < baseCount) {
      soulParticles.splice(0, Math.min(soulParticles.length, baseCount - room));
    }
    const count = Math.min(baseCount, MAX_SOUL_PARTICLES);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const speed = 420 + Math.random() * 520;
      soulParticles.push({
        mode: 'parry',
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        delay: 0,
        dur: 0.24 + Math.random() * 0.16,
        size: 3.4 + Math.random() * 2.8,
        color: palette[i % palette.length],
        trail: [{ x: startX, y: startY }],
      });
    }

    if (!soulFxRunning) {
      soulFxRunning = true;
      soulFxLastTs = performance.now();
      requestAnimationFrame(renderSoulFxFrame);
    }
  }

  function triggerSoulCollectionParticles(
    worldPos,
    enemyScale = 1,
    camera = null,
    isBoss = false,
    countOverride = null,
    { delayOffset = 0, useExactY = false } = {}
  ) {
    if (!soulFxCtx || !soulFxCanvas || !worldPos || !camera) return;
    const nowMs = performance.now();
    const isOverlappingBurst = nowMs - lastSoulCollectBurstMs < 95 && soulParticles.length >= 6;
    if (isOverlappingBurst && soulParticles.length >= MAX_SOUL_PARTICLES - 2) {
      return;
    }
    lastSoulCollectBurstMs = nowMs;

    tmpProj.set(worldPos.x, useExactY ? worldPos.y : 1.15 * enemyScale, worldPos.z);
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

    let count =
      typeof countOverride === 'number' && countOverride > 0
        ? countOverride
        : isBoss
          ? 20
          : 12;
    if (isOverlappingBurst) {
      count = Math.max(2, Math.round(count * 0.35));
    } else if (soulParticles.length > 14) {
      count = Math.max(3, Math.round(count * 0.55));
    }
    const available = Math.max(0, MAX_SOUL_PARTICLES - soulParticles.length);
    count = Math.min(count, available);
    if (count <= 0) return;

    const palette = ['#54e8ff', '#8ef4ff', '#38c8ff', '#9c7dff'];
    for (let i = 0; i < count; i++) {
      const burstAngle = Math.random() * Math.PI * 2;
      const burstDist = (32 + Math.random() * 88) * (isBoss ? 1.35 : 1.0);
      const sx = startX + Math.cos(burstAngle) * 14;
      const sy = startY + Math.sin(burstAngle) * 14;
      const midX = (sx + targetX) * 0.5 + Math.cos(burstAngle) * burstDist;
      const midY = (sy + targetY) * 0.5 + Math.sin(burstAngle) * burstDist + 35;

      soulParticles.push({
        mode: 'collect',
        sx,
        sy,
        cx: midX,
        cy: midY,
        age: 0,
        delay: delayOffset + (i / count) * 0.18 + Math.random() * 0.04,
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

  function triggerSoulConsumptionParticles(getTargetWorldPos, camera = null, meterFillRatio = 0.6) {
    if (!soulFxCtx || !soulFxCanvas || !camera || typeof getTargetWorldPos !== 'function') return;

    const w = soulFxCanvas.width;
    const h = soulFxCanvas.height;
    const meterRect = (soulTrackEl || soulContainerEl)?.getBoundingClientRect();
    const barLeft = meterRect ? meterRect.left : 90;
    const barWidth = meterRect ? meterRect.width : 190;
    const barY = meterRect ? meterRect.top + meterRect.height * 0.5 : 88;
    const fillSpan = Math.max(0.18, Math.min(1, meterFillRatio));

    getTargetWorldPos(tmpConsumeWorld);
    tmpProj.copy(tmpConsumeWorld).project(camera);
    const initDestX =
      tmpProj.z <= 1 ? Math.max(30, Math.min(w - 30, (tmpProj.x * 0.5 + 0.5) * w)) : w * 0.5;
    const initDestY =
      tmpProj.z <= 1 ? Math.max(30, Math.min(h - 30, (-tmpProj.y * 0.5 + 0.5) * h)) : h * 0.54;

    pulseSoulMeterConsume();

    const baseCount = soulParticles.length > 14 ? 12 : 22;
    const available = Math.max(6, MAX_SOUL_PARTICLES - soulParticles.length);
    const count = Math.min(baseCount, available);
    const palette = ['#7ef2ff', '#ffffff', '#38c8ff', '#a985ff'];
    for (let i = 0; i < count; i++) {
      const frac = i / Math.max(1, count - 1);
      const sx = barLeft + barWidth * fillSpan * (0.12 + frac * 0.86) + (Math.random() - 0.5) * 8;
      const sy = barY + (Math.random() - 0.5) * 10;
      const arcSpread = (Math.random() - 0.45) * 130;

      soulParticles.push({
        mode: 'consume',
        sx,
        sy,
        cx: (sx + initDestX) * 0.5,
        cy: (sy + initDestY) * 0.5,
        arcOffsetX: arcSpread - 45,
        arcOffsetY: -65 + (Math.random() - 0.5) * 90,
        getTargetWorldPos,
        camera,
        lastDestX: initDestX,
        lastDestY: initDestY,
        age: 0,
        delay: (i / count) * 0.14 + Math.random() * 0.02,
        dur: 0.24 + Math.random() * 0.14,
        size: 3.8 + Math.random() * 2.6,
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

  let activeSoulEchoTrailKey = null;
  const soulEchoReturnBreadcrumbs = [];

  function updateMinimap({
    playerPos,
    playerYaw = 0,
    camYaw = Math.PI,
    visualRadius = 34.0,
    baseRadius = 34.0,
    radiusStep = 8.0,
    fullMapRadius = 92,
    wave = 1,
    obstacles = [],
    hazards = [],
    enemies = [],
    bonfirePos = { x: 0, z: 0 },
    safeAreaRadius = 9.0,
    sanctuaryPos = null,
    sanctuaryRadius = 8.65,
    npcs = [],
    mapId = 'citadel',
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
    minimapCtx.fillStyle = mapId === 'highlands' ? 'rgba(14, 24, 20, 0.5)' : 'rgba(6, 7, 12, 0.42)';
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

    // 2. Discovered playable floor disc
    const floorGrad = minimapCtx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(8, discoveredPx));
    if (mapId === 'volcano') {
      floorGrad.addColorStop(0, 'rgba(58, 25, 30, 0.64)');
      floorGrad.addColorStop(0.7, 'rgba(94, 29, 19, 0.55)');
      floorGrad.addColorStop(1, 'rgba(199, 61, 18, 0.64)');
    } else if (mapId === 'highlands') {
      floorGrad.addColorStop(0, 'rgba(34, 62, 40, 0.62)');
      floorGrad.addColorStop(0.58, 'rgba(30, 68, 36, 0.54)');
      floorGrad.addColorStop(1, 'rgba(22, 54, 28, 0.48)');
    } else {
      floorGrad.addColorStop(0, 'rgba(34, 30, 36, 0.52)');
      floorGrad.addColorStop(0.58, 'rgba(22, 26, 28, 0.46)');
      floorGrad.addColorStop(1, 'rgba(20, 34, 24, 0.42)');
    }
    minimapCtx.fillStyle = floorGrad;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx, 0, Math.PI * 2);
    minimapCtx.fill();

    // 3. Subtle crosshairs & unlocked wave threshold rings
    minimapCtx.strokeStyle = 'rgba(210, 184, 134, 0.14)';
    minimapCtx.lineWidth = 1;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, 15.5 * scale, 0, Math.PI * 2);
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

    // 7. Central Bonfire Safe Area Ward & North Citadel Sanctuary Ward
    if (bonfirePos) {
      const bx = cx - bonfirePos.x * scale;
      const by = cy - bonfirePos.z * scale;
      const safeR = Math.max(5, safeAreaRadius * scale);
      minimapCtx.fillStyle = 'rgba(69, 216, 156, 0.14)';
      minimapCtx.strokeStyle = 'rgba(98, 242, 180, 0.78)';
      minimapCtx.lineWidth = 1.4;
      minimapCtx.beginPath();
      minimapCtx.arc(bx, by, safeR, 0, Math.PI * 2);
      minimapCtx.fill();
      minimapCtx.stroke();

      minimapCtx.fillStyle = '#ffb347';
      minimapCtx.beginPath();
      minimapCtx.moveTo(bx, by - 5.5);
      minimapCtx.lineTo(bx + 4.5, by);
      minimapCtx.lineTo(bx, by + 5.5);
      minimapCtx.lineTo(bx - 4.5, by);
      minimapCtx.closePath();
      minimapCtx.fill();
    }

    if (sanctuaryPos) {
      const sx = cx - sanctuaryPos.x * scale;
      const sy = cy - sanctuaryPos.z * scale;
      const sr = Math.max(5, sanctuaryRadius * scale);
      minimapCtx.fillStyle = 'rgba(244, 189, 92, 0.12)';
      minimapCtx.strokeStyle = 'rgba(244, 189, 92, 0.72)';
      minimapCtx.lineWidth = 1.25;
      minimapCtx.beginPath();
      minimapCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      minimapCtx.fill();
      minimapCtx.stroke();
    }

    if (Array.isArray(npcs) && npcs.length > 0) {
      for (const npc of npcs) {
        const nx = cx - npc.x * scale;
        const ny = cy - npc.z * scale;
        minimapCtx.fillStyle =
          npc.id === 'vespera' ? '#70eeff' : npc.id === 'torin' ? '#ff9848' : '#ffd876';
        minimapCtx.beginPath();
        minimapCtx.arc(nx, ny, 2.7, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.strokeStyle = 'rgba(12, 10, 8, 0.85)';
        minimapCtx.lineWidth = 1;
        minimapCtx.stroke();
      }
    }

    const px = cx - playerPos.x * scale;
    const py = cy - playerPos.z * scale;

    // 8. Soul Echo Beacon & Glowing Persistent Navigation Trail (last death -> player position)
    if (soulEcho && soulEcho.active) {
      const echoKey = `${Number(soulEcho.x).toFixed(2)},${Number(soulEcho.z).toFixed(2)},${soulEcho.wave || 1},${soulEcho.soul || 0}`;
      if (activeSoulEchoTrailKey !== echoKey) {
        activeSoulEchoTrailKey = echoKey;
        soulEchoReturnBreadcrumbs.length = 0;
        soulEchoReturnBreadcrumbs.push({ x: playerPos.x, z: playerPos.z });
      } else {
        const lastCrumb = soulEchoReturnBreadcrumbs[soulEchoReturnBreadcrumbs.length - 1];
        if (!lastCrumb || Math.hypot(playerPos.x - lastCrumb.x, playerPos.z - lastCrumb.z) >= 2.0) {
          soulEchoReturnBreadcrumbs.push({ x: playerPos.x, z: playerPos.z });
          if (soulEchoReturnBreadcrumbs.length > 90) {
            soulEchoReturnBreadcrumbs.shift();
          }
        }
      }

      const ex = cx - soulEcho.x * scale;
      const ey = cy - soulEcho.z * scale;
      const trailDx = px - ex;
      const trailDy = py - ey;
      const trailPxDist = Math.hypot(trailDx, trailDy);
      const worldDist = Math.hypot(playerPos.x - soulEcho.x, playerPos.z - soulEcho.z);

      // Subtle persistent wake along the player's return steps while hunting Soul Echo
      if (soulEchoReturnBreadcrumbs.length >= 2) {
        minimapCtx.save();
        minimapCtx.lineCap = 'round';
        minimapCtx.lineJoin = 'round';
        minimapCtx.shadowColor = 'rgba(78, 224, 255, 0.55)';
        minimapCtx.shadowBlur = 7;
        minimapCtx.strokeStyle = 'rgba(92, 226, 255, 0.24)';
        minimapCtx.lineWidth = 2.4;
        minimapCtx.beginPath();
        for (let i = 0; i < soulEchoReturnBreadcrumbs.length; i++) {
          const pt = soulEchoReturnBreadcrumbs[i];
          const bx = cx - pt.x * scale;
          const by = cy - pt.z * scale;
          if (i === 0) minimapCtx.moveTo(bx, by);
          else minimapCtx.lineTo(bx, by);
        }
        minimapCtx.lineTo(px, py);
        minimapCtx.stroke();
        minimapCtx.restore();
      }

      // Glowing persistent navigational path linking last death location -> current player position
      if (trailPxDist > 2.5) {
        const breath = 0.78 + 0.22 * Math.sin(elapsed * 3.8);
        const pathGrad = minimapCtx.createLinearGradient(ex, ey, px, py);
        pathGrad.addColorStop(0, `rgba(176, 252, 255, ${(0.95 * breath).toFixed(3)})`);
        pathGrad.addColorStop(0.5, `rgba(88, 232, 255, ${(0.82 * breath).toFixed(3)})`);
        pathGrad.addColorStop(1, `rgba(110, 240, 255, ${(0.55 * breath).toFixed(3)})`);

        minimapCtx.save();
        minimapCtx.lineCap = 'round';

        // Outer soft luminous spectral aura
        minimapCtx.shadowColor = 'rgba(72, 228, 255, 0.9)';
        minimapCtx.shadowBlur = 13;
        minimapCtx.strokeStyle = `rgba(62, 218, 255, ${(0.24 * breath).toFixed(3)})`;
        minimapCtx.lineWidth = 6.5;
        minimapCtx.beginPath();
        minimapCtx.moveTo(ex, ey);
        minimapCtx.lineTo(px, py);
        minimapCtx.stroke();

        // Crisp glowing core path
        minimapCtx.shadowBlur = 7;
        minimapCtx.strokeStyle = pathGrad;
        minimapCtx.lineWidth = 2.4;
        minimapCtx.beginPath();
        minimapCtx.moveTo(ex, ey);
        minimapCtx.lineTo(px, py);
        minimapCtx.stroke();

        // Flowing directional energy stream scrolling from player -> death location
        minimapCtx.shadowBlur = 4;
        minimapCtx.strokeStyle = 'rgba(220, 254, 255, 0.88)';
        minimapCtx.lineWidth = 1.6;
        minimapCtx.setLineDash([5, 9]);
        minimapCtx.lineDashOffset = elapsed * 24;
        minimapCtx.beginPath();
        minimapCtx.moveTo(ex, ey);
        minimapCtx.lineTo(px, py);
        minimapCtx.stroke();
        minimapCtx.setLineDash([]);

        // Traveling luminous spirit motes moving along the trail toward the Soul Echo
        const moteCount = Math.max(2, Math.min(5, Math.floor(trailPxDist / 22)));
        for (let m = 0; m < moteCount; m++) {
          const u = ((elapsed * 0.55 + m / moteCount) % 1 + 1) % 1;
          const mx = px + (ex - px) * u;
          const my = py + (ey - py) * u;
          const moteAlpha = Math.sin(u * Math.PI) * 0.92;
          minimapCtx.fillStyle = `rgba(218, 255, 255, ${moteAlpha.toFixed(3)})`;
          minimapCtx.beginPath();
          minimapCtx.arc(mx, my, 1.9, 0, Math.PI * 2);
          minimapCtx.fill();
        }
        minimapCtx.restore();
      }

      // Glowing Death Beacon & Distance Label (clamped inside rim if outside zoom range)
      const relEx = ex - cx;
      const relEy = ey - cy;
      const centerDist = Math.hypot(relEx, relEy);
      const maxBeaconR = radiusPx - 11;
      const isOffRim = centerDist > maxBeaconR;
      const bxDraw = isOffRim ? cx + (relEx / centerDist) * maxBeaconR : ex;
      const byDraw = isOffRim ? cy + (relEy / centerDist) * maxBeaconR : ey;

      const pulse = 5.4 + Math.sin(elapsed * 5) * 1.6;
      minimapCtx.save();
      minimapCtx.shadowColor = 'rgba(98, 238, 255, 0.95)';
      minimapCtx.shadowBlur = 10;
      minimapCtx.strokeStyle = 'rgba(116, 240, 255, 0.9)';
      minimapCtx.lineWidth = 1.7;
      minimapCtx.beginPath();
      minimapCtx.arc(bxDraw, byDraw, pulse, 0, Math.PI * 2);
      minimapCtx.stroke();

      minimapCtx.fillStyle = '#c4fbff';
      minimapCtx.beginPath();
      minimapCtx.moveTo(bxDraw, byDraw - 4.4);
      minimapCtx.lineTo(bxDraw + 3.8, byDraw);
      minimapCtx.lineTo(bxDraw, byDraw + 4.4);
      minimapCtx.lineTo(bxDraw - 3.8, byDraw);
      minimapCtx.closePath();
      minimapCtx.fill();

      if (worldDist >= 3.5) {
        minimapCtx.shadowBlur = 4;
        minimapCtx.font = 'bold 8.5px "JetBrains Mono", monospace';
        minimapCtx.textAlign = 'center';
        minimapCtx.fillStyle = '#bff8ff';
        const labelY = byDraw < cy - radiusPx * 0.65 ? byDraw + pulse + 10 : byDraw - pulse - 3.5;
        minimapCtx.fillText(`${Math.round(worldDist)}m`, bxDraw, labelY);
      }
      minimapCtx.restore();
    } else if (activeSoulEchoTrailKey !== null) {
      activeSoulEchoTrailKey = null;
      soulEchoReturnBreadcrumbs.length = 0;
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
    updatePracticeHud,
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
    triggerSoulConsumptionParticles,
    triggerSoulAbsorptionFeedback,
    triggerParryImpactBurst,
    triggerStaminaDepletedFlash,
    triggerEstusEmptyFlash,
    getActiveVfxCount: () => soulParticles.length + bloodDrops.length,
    updateBonfirePrompt,
    updateSoulEchoPrompt,
    updateNpcInteractPrompt,
    updateSafeAreaBadge,
    updatePreloader,
    preloadVfxCaches,
    setAssetModalVisible,
    isAssetModalOpen,
    renderAssetSlots,
    setDeathSummaryModalVisible,
    isDeathSummaryModalOpen,
    renderDeathSummary,
    setSanctuaryModalVisible,
    isSanctuaryModalOpen,
    renderSanctuaryModal,
    setSanctuaryFeedback,
    setSettingsModalVisible,
    isSettingsModalOpen,
    syncSettingsUi,
  };
}
