import { bosses, bossKeyForWave } from '../scene/BossProfiles.js';
import * as THREE from '../engine/index.js';
import { WORLD_MAPS, worldMapId } from '../scene/WorldMaps.js';
import {
  createItemIcon,
  createRuneIcon,
  createSkillIcon,
  createNpcIcon,
  createUiIcon,
} from './RpgIcons.js';
import { VFX_LIMITS, createVfxEventBudget } from '../systems/VfxBudget.js';
import { formatRunDuration } from '../systems/RunRecords.js';
import { PLAYSTATION_PROMPTS } from '../systems/GamepadInput.js';

const BESTIARY_DEFEATS_STORAGE_KEY = 'husar_souls_bestiary_defeats_v1';
const ONBOARDING_DISMISSED_STORAGE_KEY = 'husar_souls_onboarding_dismissed_v1';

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
  'Cinder Colossus': {
    rank: 'CITADEL BOSS · PHASE II AT 50% HP',
    isBoss: true,
    masteryTarget: 5,
    weakness: 'Roll past the descending fists and punish the long recovery. Expect a faster slam below half health.',
    lore: 'The citadel smiths sealed their last furnace inside a walking suit of basalt. Each blow opens fresh cracks in its shell.',
  },
  'Arch-Hollow Prelate': {
    rank: 'CITADEL BOSS · PHASE II AT 50% HP',
    isBoss: true,
    masteryTarget: 5,
    weakness: 'Heavy Attacks & Parries break Stun Gauge for Critical Riposte (2.05x), Soul Cleave [E], Rear Backstabs',
    lore: 'First Choir-Master of the Hollow Cult. Below half vitality he unseals an abyssal blood-shroud that hastens every strike.',
  },
};

const ENEMY_NAME_PATTERN = /(Arch-Hollow Prelate|Cinder Colossus|Hollow Cultist|Hollow Elder)/g;

export function createCombatHud({
  onStart,
  onRespawn,
  onToggleMute,
  onOpenMenu,
  onOpenPlayerMenu,
  onClosePlayerMenu,
  getPlayerMenuState,
  onEquipPlayerItem,
  onReturnToTitle,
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
  isModelEditorOpen,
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
  vfxBudget = null,
}) {
  const hudVfxBudget = vfxBudget || createVfxEventBudget();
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
  const goalPillEl = document.getElementById('hud-goal-pill');
  const wavePillEl = document.getElementById('hud-wave-pill');
  const deathsPillEl = document.getElementById('hud-deaths-pill');
  const deathsCountEl = document.getElementById('hud-deaths-count');
  const screenFlashEl = document.getElementById('screen-flash-overlay');
  const parryBorderEl = document.getElementById('parry-window-border');
  const parryCrosshairEl = document.getElementById('parry-crosshair-cue');
  const statusBarsEl = document.querySelector('.hud-status-bars');
  let wasParryVisualActive = false;

  // Populate inline SVG icons inside skill slot chips
  for (const iconSlot of document.querySelectorAll('.skill-chip-icon[data-skill-icon]')) {
    const skId = iconSlot.dataset.skillIcon || 'offensive';
    iconSlot.innerHTML = '';
    iconSlot.appendChild(createSkillIcon(skId, null, 'rpg-svg-icon skill-chip-svg'));
  }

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

  const heavyChargeWidgetEl = document.getElementById('heavy-charge-widget');
  const heavyChargeLabelEl = document.getElementById('heavy-charge-label');
  const heavyChargePctEl = document.getElementById('heavy-charge-pct');
  const heavyChargeFillEl = document.getElementById('heavy-charge-fill');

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
  const sanctuaryModalTitleEl = document.getElementById('sanctuary-modal-title');
  const sanctuarySoulsValueEl = document.getElementById('sanctuary-souls-value');
  const sanctuaryStatsStripEl = document.getElementById('sanctuary-stats-strip');
  const sanctuaryTabBtns = Array.from(document.querySelectorAll('.sanctuary-tab'));
  const sanctuaryFeedbackEl = document.getElementById('sanctuary-feedback');
  const sanctuaryBodyEl = document.getElementById('sanctuary-body');

  for (const tabBtn of sanctuaryTabBtns) {
    const iconWrap = tabBtn.querySelector('.sanctuary-tab-icon');
    if (iconWrap && tabBtn.dataset.npcIcon) {
      iconWrap.innerHTML = '';
      iconWrap.appendChild(createNpcIcon(tabBtn.dataset.npcIcon, null, 'rpg-svg-icon'));
    }
  }

  const playerMenuModalEl = document.getElementById('player-menu-modal');
  const btnClosePlayerMenuEl = document.getElementById('btn-close-player-menu');
  const playerMenuWaveBadgeEl = document.getElementById('player-menu-wave-badge');
  const playerMenuSoulsValueEl = document.getElementById('player-menu-souls-value');
  const playerMenuTabBtns = Array.from(document.querySelectorAll('.player-menu-tab'));
  const playerMenuBodyEl = document.getElementById('player-menu-body');

  for (const tabBtn of playerMenuTabBtns) {
    const iconWrap = tabBtn.querySelector('.player-menu-tab-icon');
    if (iconWrap && tabBtn.dataset.uiIcon) {
      iconWrap.innerHTML = '';
      iconWrap.appendChild(createUiIcon(tabBtn.dataset.uiIcon, null, 'rpg-svg-icon'));
    }
  }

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
  const settingHudScaleEl = document.getElementById('setting-hud-scale');
  const settingHudScaleValueEl = document.getElementById('setting-hud-scale-value');
  const settingHudOpacityEl = document.getElementById('setting-hud-opacity');
  const settingHudOpacityValueEl = document.getElementById('setting-hud-opacity-value');
  const btnResetHudSettingsEl = document.getElementById('btn-reset-hud-settings');
  const btnWelcomeRecordsEl = document.getElementById('btn-welcome-records');
  const btnDeathRecordsEl = document.getElementById('btn-death-records');
  const achievementToastStackEl = document.getElementById('achievement-toast-stack');
  const onboardingTipEl = document.getElementById('hud-onboarding-tip');
  const btnDismissOnboardingEl = document.getElementById('btn-dismiss-onboarding');
  const gamepadBadgeEl = document.getElementById('hud-gamepad-badge');
  const controlsStripEl = document.getElementById('hud-controls-strip');

  const hudRootEl = document.getElementById('hud-root');
  const modelEditorModalEl = document.getElementById('model-editor-modal');
  const MODAL_OVERLAY_LIST = [
    modelEditorModalEl,
    settingsModalEl,
    deathSummaryModalEl,
    assetModalEl,
    sanctuaryModalEl,
    playerMenuModalEl,
    deathOverlayEl,
    welcomeOverlayEl,
  ].filter(Boolean);
  const MODAL_OVERLAY_SET = new Set(MODAL_OVERLAY_LIST);
  const HUD_BG_CHILDREN = hudRootEl
    ? Array.from(hudRootEl.children).filter((el) => !MODAL_OVERLAY_SET.has(el))
    : [];
  const previousFocusByModal = new WeakMap();
  let lastTopModalEl = null;

  function isOverlayVisible(el) {
    if (!el) return false;
    if (el === modelEditorModalEl && typeof isModelEditorOpen === 'function') {
      return Boolean(isModelEditorOpen()) || !el.classList.contains('hidden');
    }
    return !el.classList.contains('hidden');
  }

  function getTopActiveModalEl() {
    for (const el of MODAL_OVERLAY_LIST) {
      if (isOverlayVisible(el)) return el;
    }
    return null;
  }

  function getFocusableInside(container) {
    if (!container) return [];
    const selector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');
    return Array.from(container.querySelectorAll(selector)).filter((el) => {
      if (el.closest('.hidden')) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      return el.offsetParent !== null || el.getClientRects().length > 0;
    });
  }

  function syncModalAccessibilityState({ restoreFocus = true } = {}) {
    const topModal = getTopActiveModalEl();
    if (topModal) {
      for (const bg of HUD_BG_CHILDREN) {
        bg.inert = true;
        bg.setAttribute('aria-hidden', 'true');
      }
      for (const ov of MODAL_OVERLAY_LIST) {
        if (ov === topModal) {
          ov.inert = false;
          ov.removeAttribute('aria-hidden');
        } else {
          ov.inert = true;
          ov.setAttribute('aria-hidden', 'true');
        }
      }

      if (topModal !== lastTopModalEl) {
        const activeEl = document.activeElement;
        if (
          activeEl &&
          activeEl !== document.body &&
          !topModal.contains(activeEl) &&
          !MODAL_OVERLAY_SET.has(activeEl)
        ) {
          previousFocusByModal.set(topModal, activeEl);
        }
        const preferred =
          topModal.querySelector('.welcome-start-btn, .asset-close-btn') ||
          getFocusableInside(topModal)[0];
        if (preferred && typeof preferred.focus === 'function') {
          try {
            preferred.focus({ preventScroll: true });
          } catch (_err) {
            preferred.focus();
          }
        }
      }
    } else {
      for (const bg of HUD_BG_CHILDREN) {
        bg.inert = false;
        bg.removeAttribute('aria-hidden');
      }
      for (const ov of MODAL_OVERLAY_LIST) {
        ov.inert = false;
        ov.removeAttribute('aria-hidden');
      }
      if (lastTopModalEl && restoreFocus) {
        const prev = previousFocusByModal.get(lastTopModalEl);
        if (prev && prev.isConnected && !prev.closest('.hidden') && typeof prev.focus === 'function') {
          try {
            prev.focus({ preventScroll: true });
          } catch (_err) {
            prev.focus();
          }
        } else if (document.activeElement && MODAL_OVERLAY_SET.has(document.activeElement.closest?.('.asset-modal-overlay, .welcome-dialog-overlay, .death-overlay'))) {
          document.activeElement.blur?.();
        }
      }
    }
    lastTopModalEl = topModal;
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Tab') return;
      const topModal = getTopActiveModalEl();
      if (!topModal) return;
      const focusables = getFocusableInside(topModal);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;
      if (!current || !topModal.contains(current)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
        return;
      }
      if (e.shiftKey) {
        if (current === first || current === topModal) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (current === last) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    },
    true
  );

  let bannerTimeout = null;
  const MAX_LOG_ENTRIES = VFX_LIMITS.maxHudLogEventsPerFrame;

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
  btnOpenMenu?.addEventListener('click', () => {
    if (onOpenPlayerMenu) {
      onOpenPlayerMenu('stats');
      setPlayerMenuVisible(true, 'stats');
    } else {
      onOpenMenu?.();
    }
  });
  goalPillEl?.addEventListener('click', () => {
    if (onOpenPlayerMenu) {
      onOpenPlayerMenu('quests');
      setPlayerMenuVisible(true, 'quests');
    }
  });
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
        item.key.startsWith('enemy:') ||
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
    syncModalAccessibilityState({ restoreFocus: !visible });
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
      val === 'player' || val?.startsWith('enemy:') || val === 'world:shape'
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
    syncModalAccessibilityState({ restoreFocus: !visible });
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
  let activeVesperaMode = 'upgrade'; // 'upgrade' | 'rune' | 'gamble'
  let selectedEnchantUid = '';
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

  function fmtSignedNum(val, suffix = '') {
    if (!val) return '';
    return `${val > 0 ? '+' : ''}${val}${suffix}`;
  }

  function buildWeaponCompareDeltas(cand, equipped) {
    if (!cand || !equipped) return [];
    const candAtk = cand.totalBonusDamage ?? cand.baseDamage ?? 0;
    const eqAtk = equipped.totalBonusDamage ?? 0;
    const candMag = Math.round(((cand.magicBonus ?? cand.magicPower ?? 0) - (equipped.magicBonus || 0)) * 100);
    const candCrit = Math.round(((cand.critBonus || 0) - (equipped.critBonus || 0)) * 100);
    const candReach = Number(((cand.reachBonus || 0) - (equipped.reachBonus || 0)).toFixed(2));
    const candSoul = Math.round(((cand.soulMult || 1) - (equipped.soulMult || 1)) * 100);

    const deltas = [];
    const atkD = candAtk - eqAtk;
    if (atkD !== 0) deltas.push({ label: `${fmtSignedNum(atkD)} ATK`, dir: atkD > 0 ? 'pos' : 'neg' });
    if (candMag !== 0) deltas.push({ label: `${fmtSignedNum(candMag, '%')} MAG`, dir: candMag > 0 ? 'pos' : 'neg' });
    if (candCrit !== 0) deltas.push({ label: `${fmtSignedNum(candCrit, '%')} CRIT`, dir: candCrit > 0 ? 'pos' : 'neg' });
    if (candReach !== 0) deltas.push({ label: `${fmtSignedNum(candReach, 'm')} REACH`, dir: candReach > 0 ? 'pos' : 'neg' });
    if (candSoul !== 0) deltas.push({ label: `${fmtSignedNum(candSoul, '%')} SOUL`, dir: candSoul > 0 ? 'pos' : 'neg' });
    return deltas;
  }

  function buildArmorCompareDeltas(cand, equipped) {
    if (!cand || !equipped) return [];
    const hpD = (cand.bonusHp || 0) - (equipped.bonusHp || 0);
    const stamD = (cand.bonusStamina || 0) - (equipped.bonusStamina || 0);
    const defD = Math.round(((cand.mitigation || 0) - (equipped.mitigation || 0)) * 100);
    const magD = Math.round(((cand.magicBonus ?? cand.magicPower ?? 0) - (equipped.magicBonus || 0)) * 100);
    const spdD = Math.round(((cand.moveSpeedMult || 1) - (equipped.moveSpeedMult || 1)) * 100);
    const wardD = Math.round(((cand.hazardResist || 0) - (equipped.hazardResist || 0)) * 100);

    const deltas = [];
    if (hpD !== 0) deltas.push({ label: `${fmtSignedNum(hpD)} HP`, dir: hpD > 0 ? 'pos' : 'neg' });
    if (stamD !== 0) deltas.push({ label: `${fmtSignedNum(stamD)} STAM`, dir: stamD > 0 ? 'pos' : 'neg' });
    if (defD !== 0) deltas.push({ label: `${fmtSignedNum(defD, '%')} DEF`, dir: defD > 0 ? 'pos' : 'neg' });
    if (magD !== 0) deltas.push({ label: `${fmtSignedNum(magD, '%')} MAG`, dir: magD > 0 ? 'pos' : 'neg' });
    if (spdD !== 0) deltas.push({ label: `${fmtSignedNum(spdD, '%')} SPD`, dir: spdD > 0 ? 'pos' : 'neg' });
    if (wardD !== 0) deltas.push({ label: `${fmtSignedNum(wardD, '%')} WARD`, dir: wardD > 0 ? 'pos' : 'neg' });
    return deltas;
  }

  function renderDeltaBadges(deltas, equippedSameText = 'Matches currently equipped') {
    const wrap = document.createElement('div');
    wrap.className = 'rpg-compare-deltas';
    if (!deltas || deltas.length === 0) {
      const eq = document.createElement('span');
      eq.className = 'rpg-delta-pill is-eq';
      eq.textContent = equippedSameText;
      wrap.appendChild(eq);
      return wrap;
    }
    for (const d of deltas) {
      const pill = document.createElement('span');
      pill.className = `rpg-delta-pill is-${d.dir}`;
      pill.textContent = d.label;
      wrap.appendChild(pill);
    }
    return wrap;
  }

  function createIconFrame(svgNode, rarityColor = '#c9933e', extraClass = '') {
    const frame = document.createElement('div');
    frame.className = `rpg-item-icon-frame${extraClass ? ` ${extraClass}` : ''}`;
    frame.style.borderColor = rarityColor;
    frame.style.color = rarityColor;
    frame.appendChild(svgNode);
    return frame;
  }

  function buildNpcRoleBanner(npcId, name, title, serviceSummary, affectedSummary) {
    const banner = document.createElement('div');
    banner.className = 'npc-role-banner';
    banner.appendChild(createIconFrame(createNpcIcon(npcId, null, 'rpg-svg-icon'), '#fce196', 'is-npc'));
    const copy = document.createElement('div');
    copy.className = 'npc-role-copy';
    const heading = document.createElement('div');
    heading.className = 'npc-role-title';
    heading.textContent = `${name} · ${title}`;
    const desc = document.createElement('div');
    desc.className = 'npc-role-desc';
    desc.textContent = serviceSummary;
    const affects = document.createElement('div');
    affects.className = 'npc-role-affects';
    affects.textContent = `AFFECTS: ${affectedSummary}`;
    copy.appendChild(heading);
    copy.appendChild(desc);
    copy.appendChild(affects);
    banner.appendChild(copy);
    return banner;
  }

  function buildStatSummaryTags(item) {
    const fmtSignedPct = (v) => {
      const n = Math.round((v || 0) * 100);
      return n >= 0 ? `+${n}%` : `${n}%`;
    };
    const statTags =
      item.kind === 'weapon'
        ? [
            `+${item.totalBonusDamage} ATK`,
            `+${Math.round((item.magicBonus || 0) * 100)}% MAG`,
            `+${Math.round((item.critBonus || 0) * 100)}% CRIT`,
            `STAGGER ×${item.staggerMult}`,
            `SOUL ×${item.soulMult}`,
          ]
        : [
            `+${item.bonusHp} HP`,
            `+${item.bonusStamina} STAM`,
            `DEF ${Math.round((item.mitigation || 0) * 100)}%`,
            `+${Math.round((item.magicBonus || 0) * 100)}% MAG`,
            `${fmtSignedPct((item.moveSpeedMult || 1) - 1)} SPD`,
            `WARD -${Math.round((item.hazardResist || 0) * 100)}%`,
          ];
    if (item.rune) statTags.push(`RUNE: ${item.rune.name}`);
    if (item.prefix) statTags.push(`PREFIX: ${item.prefix.name}`);
    return statTags;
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

    const effectiveTab = activeSanctuaryTab === 'gamble' ? 'enchant' : activeSanctuaryTab;
    const tabEyebrows = {
      shop: 'HALVAR THE ARMORER · SANCTUARY MERCHANT',
      enchant: 'VESPERA THE RUNESMITH · ARCANE ENHANCEMENT',
      merge: 'TORIN THE FORGEMASTER · CITADEL ANVIL',
    };
    const tabTitles = {
      shop: 'HALVAR · ARMORY & WEAPONS',
      enchant: 'VESPERA · ENCHANT, RUNES & PREFIX',
      merge: 'TORIN · MERGE FORGE',
    };
    if (sanctuaryEyebrowEl) {
      sanctuaryEyebrowEl.textContent = tabEyebrows[effectiveTab] || 'CITADEL SANCTUARY BAZAAR';
    }
    if (sanctuaryModalTitleEl) {
      sanctuaryModalTitleEl.textContent = tabTitles[effectiveTab] || 'SANCTUARY SERVICES';
    }

    for (const tabBtn of sanctuaryTabBtns) {
      const active = tabBtn.dataset.tab === effectiveTab;
      tabBtn.classList.toggle('is-active', active);
      tabBtn.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    if (sanctuaryStatsStripEl) {
      sanctuaryStatsStripEl.innerHTML = '';
      const chips = [
        ['WEAPON', derived.weapon.fullName],
        ['ARMOR', derived.armor.fullName],
        ['ATK', `+${derived.weaponDamageBonus}`],
        ['MAGIC', `${derived.magicPowerPct || Math.round((derived.magicPowerMult || 1) * 100)}%`],
        ['VIT', `${120 + derived.bonusMaxHp} HP`],
        ['DEF', `${Math.round(derived.armorReduction * 100)}%`],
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

    if (effectiveTab === 'shop') {
      sanctuaryBodyEl.appendChild(
        buildNpcRoleBanner(
          'halvar',
          'HALVAR',
          'ARMORY & WEAPONS MERCHANT',
          'Sells new Weapons and Armor sets (equips immediately on purchase while keeping older gear) and buys back unequipped spares. Equip or compare owned gear anytime in Player Menu → Items [I].',
          'New Weapons & Armor for purchase · Unequipped spare items for sale'
        )
      );

      // 1. Halvar's Weapons for Sale
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'WEAPONS FOR SALE',
          `Compared directly against your equipped ${derived.weapon.fullName}`
        )
      );
      const wGrid = document.createElement('div');
      wGrid.className = 'sanctuary-grid';
      for (const tpl of snapshot.weaponCatalog) {
        const rarityColor = rarityColors[tpl.rarity] || '#d8d0c4';
        const card = document.createElement('div');
        card.className = 'sanctuary-item-card';

        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const leftHead = document.createElement('div');
        leftHead.className = 'sanctuary-item-title-row';
        leftHead.appendChild(createIconFrame(createItemIcon({ templateId: tpl.id, kind: 'weapon' }), rarityColor));
        const titleStack = document.createElement('div');
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = tpl.name;
        const ownedCount = snapshot.weapons.filter((w) => w.templateId === tpl.id).length;
        const subMeta = document.createElement('div');
        subMeta.className = 'sanctuary-item-owned-tag';
        subMeta.textContent = ownedCount > 0 ? `Owned ×${ownedCount} (can fuse at Torin)` : 'Not yet owned';
        titleStack.appendChild(nameEl);
        titleStack.appendChild(subMeta);
        leftHead.appendChild(titleStack);

        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rarityColor;
        badge.textContent = `${tpl.rarity.toUpperCase()} · T${tpl.tier}`;
        head.appendChild(leftHead);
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

        card.appendChild(
          renderDeltaBadges(
            buildWeaponCompareDeltas(tpl, derived.weapon),
            'Matches equipped weapon base'
          )
        );

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        const canAfford = snapshot.soulsBalance >= tpl.cost;
        const outcomeHint = document.createElement('span');
        outcomeHint.className = 'sanctuary-outcome-hint';
        outcomeHint.textContent = canAfford
          ? `Equips now · Purse: ${snapshot.soulsBalance - tpl.cost} ◈`
          : `Need ${tpl.cost - snapshot.soulsBalance} more ◈`;
        actions.appendChild(outcomeHint);
        actions.appendChild(
          makeSanctuaryBtn(
            `BUY · ${tpl.cost} ◈`,
            '',
            () => runAction('buyWeapon', { templateId: tpl.id }),
            !canAfford
          )
        );
        card.appendChild(actions);
        wGrid.appendChild(card);
      }
      sanctuaryBodyEl.appendChild(wGrid);

      // 2. Halvar's Armor Sets for Sale
      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          'ARMOR SETS FOR SALE',
          `Compared directly against your equipped ${derived.armor.fullName}`
        )
      );
      const aGrid = document.createElement('div');
      aGrid.className = 'sanctuary-grid';
      for (const tpl of snapshot.armorCatalog) {
        const rarityColor = rarityColors[tpl.rarity] || '#d8d0c4';
        const card = document.createElement('div');
        card.className = 'sanctuary-item-card';

        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const leftHead = document.createElement('div');
        leftHead.className = 'sanctuary-item-title-row';
        leftHead.appendChild(createIconFrame(createItemIcon({ templateId: tpl.id, kind: 'armor' }), rarityColor));
        const titleStack = document.createElement('div');
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = tpl.name;
        const ownedCount = snapshot.armors.filter((a) => a.templateId === tpl.id).length;
        const subMeta = document.createElement('div');
        subMeta.className = 'sanctuary-item-owned-tag';
        subMeta.textContent = ownedCount > 0 ? `Owned ×${ownedCount}` : 'Not yet owned';
        titleStack.appendChild(nameEl);
        titleStack.appendChild(subMeta);
        leftHead.appendChild(titleStack);

        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rarityColor;
        badge.textContent = `${tpl.rarity.toUpperCase()} · T${tpl.tier}`;
        head.appendChild(leftHead);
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
          `WARD -${Math.round(tpl.hazardResist * 100)}%`,
        ].forEach((tag) => {
          const s = document.createElement('span');
          s.textContent = tag;
          statsRow.appendChild(s);
        });
        card.appendChild(statsRow);

        card.appendChild(
          renderDeltaBadges(
            buildArmorCompareDeltas(tpl, derived.armor),
            'Matches equipped armor base'
          )
        );

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        const canAfford = snapshot.soulsBalance >= tpl.cost;
        const outcomeHint = document.createElement('span');
        outcomeHint.className = 'sanctuary-outcome-hint';
        outcomeHint.textContent = canAfford
          ? `Equips now · Purse: ${snapshot.soulsBalance - tpl.cost} ◈`
          : `Need ${tpl.cost - snapshot.soulsBalance} more ◈`;
        actions.appendChild(outcomeHint);
        actions.appendChild(
          makeSanctuaryBtn(
            `BUY · ${tpl.cost} ◈`,
            '',
            () => runAction('buyArmor', { templateId: tpl.id }),
            !canAfford
          )
        );
        card.appendChild(actions);
        aGrid.appendChild(card);
      }
      sanctuaryBodyEl.appendChild(aGrid);

      // 3. Sell Unequipped Spares (owned equip/compare lives in Player Menu -> Items)
      const spareItems = allOwned.filter(
        (item) => item.uid !== snapshot.equippedWeaponUid && item.uid !== snapshot.equippedArmorUid
      );
      if (spareItems.length > 0) {
        sanctuaryBodyEl.appendChild(
          makeSectionHeader(
            'SELL UNEQUIPPED SPARES',
            'Sell spare gear for Souls (Equip or compare your arsenal in Player Menu → Items)'
          )
        );
        const sellGrid = document.createElement('div');
        sellGrid.className = 'sanctuary-grid';
        for (const spare of spareItems) {
          const rCol = rarityColors[spare.displayRarity] || '#d8d0c4';
          const sCard = document.createElement('div');
          sCard.className = 'sanctuary-item-card';
          const sHead = document.createElement('div');
          sHead.className = 'sanctuary-item-head';
          const leftHead = document.createElement('div');
          leftHead.className = 'sanctuary-item-title-row';
          leftHead.appendChild(createIconFrame(createItemIcon(spare), rCol));
          const sName = document.createElement('div');
          sName.className = 'sanctuary-item-name';
          sName.textContent = spare.fullName;
          leftHead.appendChild(sName);
          const sBadge = document.createElement('span');
          sBadge.className = 'sanctuary-rarity-badge';
          sBadge.style.color = rCol;
          sBadge.textContent = `${spare.displayRarity.toUpperCase()} · T${spare.tier}`;
          sHead.appendChild(leftHead);
          sHead.appendChild(sBadge);
          sCard.appendChild(sHead);

          const sActions = document.createElement('div');
          sActions.className = 'sanctuary-item-actions';
          const hint = document.createElement('span');
          hint.className = 'sanctuary-outcome-hint';
          hint.textContent = `Purse after sale: ${snapshot.soulsBalance + spare.sellValue} ◈`;
          sActions.appendChild(hint);
          sActions.appendChild(
            makeSanctuaryBtn(`SELL (+${spare.sellValue} ◈)`, 'is-muted', () =>
              runAction('sell', { uid: spare.uid })
            )
          );
          sCard.appendChild(sActions);
          sellGrid.appendChild(sCard);
        }
        sanctuaryBodyEl.appendChild(sellGrid);
      }
    } else if (effectiveTab === 'enchant') {
      sanctuaryBodyEl.appendChild(
        buildNpcRoleBanner(
          'vespera',
          'VESPERA',
          'RUNESMITH & ENCHANTER',
          'Upgrades Weapon (+10 max) and Armor (+5 max) levels, infuses one Elemental Rune per item, and rolls Bonus Prefixes on the Citadel Loom.',
          'Any owned Weapon or Armor in your inventory'
        )
      );

      sanctuaryBodyEl.appendChild(
        makeSectionHeader(
          '1 · CHOOSE AFFECTED ITEM',
          'Click any owned Weapon or Armor to preview exact enhancement results'
        )
      );

      const pickerGrid = document.createElement('div');
      pickerGrid.className = 'vespera-item-picker';
      for (const item of allOwned) {
        const isSel = item.uid === selectedEnchantUid;
        const isEq =
          item.uid === snapshot.equippedWeaponUid || item.uid === snapshot.equippedArmorUid;
        const rCol = rarityColors[item.displayRarity] || '#d8d0c4';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `vespera-picker-card${isSel ? ' is-selected' : ''}`;
        btn.appendChild(createIconFrame(createItemIcon(item), rCol));
        const copy = document.createElement('div');
        copy.className = 'vespera-picker-copy';
        const n = document.createElement('div');
        n.className = 'vespera-picker-name';
        n.textContent = item.fullName;
        const m = document.createElement('div');
        m.className = 'vespera-picker-meta';
        m.textContent = `${item.kind.toUpperCase()} · T${item.tier}${isEq ? ' · EQUIPPED' : ''}${
          item.rune ? ` · ${item.rune.name}` : ''
        }`;
        copy.appendChild(n);
        copy.appendChild(m);
        btn.appendChild(copy);
        btn.addEventListener('click', () => {
          selectedEnchantUid = item.uid;
          renderSanctuaryModal();
        });
        pickerGrid.appendChild(btn);
      }
      sanctuaryBodyEl.appendChild(pickerGrid);

      const modeRow = document.createElement('div');
      modeRow.className = 'vespera-mode-row';
      const modes = [
        { id: 'upgrade', label: 'UPGRADE (+LEVEL)', ui: 'enchant' },
        { id: 'rune', label: 'INFUSE RUNE', ui: 'skills' },
        { id: 'gamble', label: 'PREFIX GAMBLE', ui: 'gamble' },
      ];
      for (const m of modes) {
        const mBtn = document.createElement('button');
        mBtn.type = 'button';
        mBtn.className = `vespera-mode-btn${activeVesperaMode === m.id ? ' is-active' : ''}`;
        mBtn.appendChild(createUiIcon(m.ui, null, 'rpg-svg-icon'));
        const txt = document.createElement('span');
        txt.textContent = m.label;
        mBtn.appendChild(txt);
        mBtn.addEventListener('click', () => {
          activeVesperaMode = m.id;
          renderSanctuaryModal();
        });
        modeRow.appendChild(mBtn);
      }
      sanctuaryBodyEl.appendChild(modeRow);

      const selectedItem = allOwned.find((i) => i.uid === selectedEnchantUid) || allOwned[0];
      if (selectedItem) {
        const rCol = rarityColors[selectedItem.displayRarity] || '#d8d0c4';

        if (activeVesperaMode === 'upgrade') {
          const maxLv = selectedItem.kind === 'weapon' ? 10 : 5;
          const cost = helpers.getEnchantCost(selectedItem);
          const chance = Math.round(helpers.getEnchantSuccessChance(selectedItem) * 100);
          const atMax = selectedItem.enchantLevel >= maxLv;

          const previewBox = document.createElement('div');
          previewBox.className = 'sanctuary-merge-preview';
          const head = document.createElement('div');
          head.className = 'sanctuary-item-head';
          const leftHead = document.createElement('div');
          leftHead.className = 'sanctuary-item-title-row';
          leftHead.appendChild(createIconFrame(createItemIcon(selectedItem), rCol));
          const title = document.createElement('div');
          title.className = 'sanctuary-item-name';
          title.textContent = atMax
            ? `${selectedItem.fullName} (MAX +${maxLv})`
            : `${selectedItem.fullName} → +${selectedItem.enchantLevel + 1}`;
          leftHead.appendChild(title);
          const chanceBadge = document.createElement('span');
          chanceBadge.className = 'sanctuary-rarity-badge';
          chanceBadge.style.color = atMax ? '#ffe28a' : '#72f0ff';
          chanceBadge.textContent = atMax ? 'MAX LEVEL' : `${chance}% SUCCESS · SAFE ON FAIL`;
          head.appendChild(leftHead);
          head.appendChild(chanceBadge);
          previewBox.appendChild(head);

          // Exact Before -> After stat comparison
          const beforeAfter = document.createElement('div');
          beforeAfter.className = 'before-after-grid';
          const bCol = document.createElement('div');
          bCol.className = 'before-after-box';
          bCol.innerHTML = `<div class="before-after-label">BEFORE (+${selectedItem.enchantLevel})</div>`;
          const bVal = document.createElement('div');
          bVal.className = 'before-after-stats';
          bVal.textContent =
            selectedItem.kind === 'weapon'
              ? `+${selectedItem.totalBonusDamage} ATK · +${Math.round((selectedItem.magicBonus || 0) * 100)}% MAG`
              : `+${selectedItem.bonusHp} HP · +${selectedItem.bonusStamina} STAM · ${Math.round((selectedItem.mitigation || 0) * 100)}% DEF · +${Math.round((selectedItem.magicBonus || 0) * 100)}% MAG`;
          bCol.appendChild(bVal);

          const aCol = document.createElement('div');
          aCol.className = 'before-after-box is-after';
          aCol.innerHTML = `<div class="before-after-label">ON SUCCESS (+${Math.min(maxLv, selectedItem.enchantLevel + 1)})</div>`;
          const aVal = document.createElement('div');
          aVal.className = 'before-after-stats';
          if (atMax) {
            aVal.textContent = 'Maximum enhancement reached';
          } else if (selectedItem.kind === 'weapon') {
            const gainAtk = 3 + Math.round((selectedItem.dmgPct || 0) * 3 * 0.65);
            aVal.textContent = `+${selectedItem.totalBonusDamage + gainAtk} ATK (+${gainAtk}) · +${Math.round(((selectedItem.magicBonus || 0) + 0.02) * 100)}% MAG (+2%)`;
          } else {
            const nextMit = Math.min(44, Math.round(((selectedItem.mitigation || 0) + 0.02) * 100));
            aVal.textContent = `+${selectedItem.bonusHp + 12} HP (+12) · +${selectedItem.bonusStamina + 4} STAM (+4) · ${nextMit}% DEF · +${Math.round(((selectedItem.magicBonus || 0) + 0.015) * 100)}% MAG`;
          }
          aCol.appendChild(aVal);
          beforeAfter.appendChild(bCol);
          beforeAfter.appendChild(aCol);
          previewBox.appendChild(beforeAfter);

          const actions = document.createElement('div');
          actions.className = 'sanctuary-item-actions';
          const canAfford = snapshot.soulsBalance >= cost;
          const purseHint = document.createElement('span');
          purseHint.className = 'sanctuary-outcome-hint';
          purseHint.textContent = atMax
            ? 'No further upgrades available'
            : canAfford
              ? `Purse after: ${snapshot.soulsBalance - cost} ◈ · Item never breaks on fail`
              : `Need ${cost - snapshot.soulsBalance} more ◈`;
          actions.appendChild(purseHint);
          actions.appendChild(
            makeSanctuaryBtn(
              atMax ? `MAXED (+${maxLv})` : `ENCHANT TO +${selectedItem.enchantLevel + 1} · ${cost} ◈`,
              'is-cyan',
              () => runAction('enchantUpgrade', { uid: selectedItem.uid }),
              atMax || !canAfford
            )
          );
          previewBox.appendChild(actions);
          sanctuaryBodyEl.appendChild(previewBox);
        } else if (activeVesperaMode === 'rune') {
          sanctuaryBodyEl.appendChild(
            makeSectionHeader(
              `INFUSE RUNE INTO ${selectedItem.fullName.toUpperCase()}`,
              selectedItem.rune
                ? `Active Rune: ${selectedItem.rune.name} (infusing a new rune replaces it)`
                : 'Select an Elemental Rune below to see the exact stat change'
            )
          );
          const rGrid = document.createElement('div');
          rGrid.className = 'sanctuary-rune-grid';
          for (const rune of snapshot.runes) {
            const isBound = selectedItem.runeId === rune.id;
            const rCard = document.createElement('div');
            rCard.className = `sanctuary-item-card${isBound ? ' is-equipped' : ''}`;

            const rHead = document.createElement('div');
            rHead.className = 'sanctuary-item-head';
            const rLeft = document.createElement('div');
            rLeft.className = 'sanctuary-item-title-row';
            rLeft.appendChild(createIconFrame(createRuneIcon(rune.id, rune.cssColor), rune.cssColor));
            const rName = document.createElement('div');
            rName.className = 'sanctuary-item-name';
            rName.style.color = rune.cssColor;
            rName.textContent = rune.name;
            rLeft.appendChild(rName);
            const rTag = document.createElement('span');
            rTag.className = 'sanctuary-rarity-badge';
            rTag.style.color = rune.cssColor;
            rTag.textContent = isBound ? 'BOUND' : `${rune.cost} ◈`;
            rHead.appendChild(rLeft);
            rHead.appendChild(rTag);
            rCard.appendChild(rHead);

            const rDesc = document.createElement('div');
            rDesc.className = 'sanctuary-item-desc';
            rDesc.textContent = rune.desc;
            rCard.appendChild(rDesc);

            // Exact preview for this specific item
            const previewOutcome = document.createElement('div');
            previewOutcome.className = 'sanctuary-item-stats';
            const curRuneBonusStat =
              selectedItem.kind === 'weapon'
                ? selectedItem.rune?.bonusDmg || 0
                : selectedItem.rune?.bonusHp || 0;
            const newRuneBonusStat =
              selectedItem.kind === 'weapon' ? rune.bonusDmg : rune.bonusHp;
            const curStat =
              selectedItem.kind === 'weapon'
                ? selectedItem.totalBonusDamage
                : selectedItem.bonusHp;
            const nextStat = curStat - curRuneBonusStat + newRuneBonusStat;
            const nextMag = Math.round(
              ((selectedItem.magicBonus || 0) -
                (selectedItem.rune?.magicBonus || 0) +
                (rune.magicBonus || 0)) *
                100
            );
            const statLabel = selectedItem.kind === 'weapon' ? 'ATK' : 'HP';
            const tags = [
              `RESULT ${statLabel}: +${nextStat}`,
              `RESULT MAG: +${nextMag}%`,
            ];
            if (selectedItem.rune && !isBound) {
              tags.push(`REPLACES ${selectedItem.rune.name.toUpperCase()}`);
            }
            for (const t of tags) {
              const sp = document.createElement('span');
              sp.textContent = t;
              previewOutcome.appendChild(sp);
            }
            rCard.appendChild(previewOutcome);

            const rActions = document.createElement('div');
            rActions.className = 'sanctuary-item-actions';
            const canAfford = snapshot.soulsBalance >= rune.cost;
            const hint = document.createElement('span');
            hint.className = 'sanctuary-outcome-hint';
            hint.textContent = isBound
              ? 'Currently active on this item'
              : canAfford
                ? `Purse after: ${snapshot.soulsBalance - rune.cost} ◈`
                : `Need ${rune.cost - snapshot.soulsBalance} more ◈`;
            rActions.appendChild(hint);
            rActions.appendChild(
              makeSanctuaryBtn(
                isBound ? 'ACTIVE RUNE' : `INFUSE · ${rune.cost} ◈`,
                'is-cyan',
                () => runAction('infuseRune', { uid: selectedItem.uid, runeId: rune.id }),
                isBound || !canAfford
              )
            );
            rCard.appendChild(rActions);
            rGrid.appendChild(rCard);
          }
          sanctuaryBodyEl.appendChild(rGrid);
        } else {
          // Prefix Gamble Mode
          const currentBox = document.createElement('div');
          currentBox.className = 'sanctuary-merge-preview';
          const cHead = document.createElement('div');
          cHead.className = 'sanctuary-item-head';
          const cLeft = document.createElement('div');
          cLeft.className = 'sanctuary-item-title-row';
          cLeft.appendChild(createIconFrame(createItemIcon(selectedItem), rCol));
          const cName = document.createElement('div');
          cName.className = 'sanctuary-item-name';
          cName.textContent = selectedItem.fullName;
          cLeft.appendChild(cName);
          const cBadge = document.createElement('span');
          cBadge.className = 'sanctuary-rarity-badge';
          const pRarity = selectedItem.prefix?.rarity || 'None';
          cBadge.style.color = rarityColors[pRarity] || '#9e9484';
          cBadge.textContent = selectedItem.prefix
            ? `CURRENT PREFIX: ${selectedItem.prefix.name.toUpperCase()} (${pRarity})`
            : 'NO PREFIX YET';
          cHead.appendChild(cLeft);
          cHead.appendChild(cBadge);
          currentBox.appendChild(cHead);
          const cNote = document.createElement('div');
          cNote.className = 'sanctuary-item-desc';
          cNote.textContent = selectedItem.prefix
            ? `Rolling replaces your current "${selectedItem.prefix.name}" prefix on this ${selectedItem.kind}.`
            : `Adds a random ${selectedItem.kind} bonus prefix without altering enchant level or bound rune.`;
          currentBox.appendChild(cNote);
          sanctuaryBodyEl.appendChild(currentBox);

          const gCards = document.createElement('div');
          gCards.className = 'sanctuary-gamble-cards';
          const tiers = [
            {
              title: 'STANDARD FATE ROLL',
              badge: '60 ◈ · COMMON–MYTHIC',
              color: '#56cfff',
              cost: 60,
              highStakes: false,
              desc:
                selectedItem.kind === 'weapon'
                  ? 'Rolls Heavy, Keen, Soul-Reaping, Savage, Executioner, Bloodthirsty, Astral-Forged, or Godslayer.'
                  : 'Rolls Sturdy, Fleet-Footed, Stalwart, Soul-Anchored, Cinder-Ward, Seraphic, or Immortal.',
            },
            {
              title: 'HIGH-STAKES ASTRAL ROLL',
              badge: '130 ◈ · RARE+ GUARANTEED',
              color: '#ffb838',
              cost: 130,
              highStakes: true,
              desc:
                selectedItem.kind === 'weapon'
                  ? "Guarantees Rare, Epic, or Mythic prefix (Executioner's, Bloodthirsty, Astral-Forged, Godslayer's)."
                  : "Guarantees Rare, Epic, or Mythic prefix (Cinder-Ward, Seraphic, Immortal's).",
            },
          ];

          for (const t of tiers) {
            const gc = document.createElement('div');
            gc.className = 'sanctuary-item-card';
            const gh = document.createElement('div');
            gh.className = 'sanctuary-item-head';
            const gLeft = document.createElement('div');
            gLeft.className = 'sanctuary-item-title-row';
            gLeft.appendChild(createIconFrame(createUiIcon('gamble', t.color), t.color));
            const gn = document.createElement('div');
            gn.className = 'sanctuary-item-name';
            gn.textContent = t.title;
            gLeft.appendChild(gn);
            const gb = document.createElement('span');
            gb.className = 'sanctuary-rarity-badge';
            gb.style.color = t.color;
            gb.textContent = t.badge;
            gh.appendChild(gLeft);
            gh.appendChild(gb);
            gc.appendChild(gh);

            const gd = document.createElement('div');
            gd.className = 'sanctuary-item-desc';
            gd.textContent = t.desc;
            gc.appendChild(gd);

            const ga = document.createElement('div');
            ga.className = 'sanctuary-item-actions';
            const canAfford = snapshot.soulsBalance >= t.cost;
            const hint = document.createElement('span');
            hint.className = 'sanctuary-outcome-hint';
            hint.textContent = canAfford
              ? `Purse after: ${snapshot.soulsBalance - t.cost} ◈`
              : `Need ${t.cost - snapshot.soulsBalance} more ◈`;
            ga.appendChild(hint);
            ga.appendChild(
              makeSanctuaryBtn(
                `ROLL PREFIX · ${t.cost} ◈`,
                t.highStakes ? '' : 'is-cyan',
                () => runAction('gamblePrefix', { uid: selectedItem.uid, highStakes: t.highStakes }),
                !canAfford
              )
            );
            gc.appendChild(ga);
            gCards.appendChild(gc);
          }
          sanctuaryBodyEl.appendChild(gCards);
        }
      }
    } else if (effectiveTab === 'merge') {
      sanctuaryBodyEl.appendChild(
        buildNpcRoleBanner(
          'torin',
          'TORIN',
          'ANVIL FORGEMASTER',
          'Fuses two Weapons into one stronger weapon. Same-tier weapons ascend to the next Tier; higher-tier merges boost ATK, Enchant Level, and keep the highest-rarity Prefix and Rune.',
          'Weapons only (requires at least 2 Weapons · Sacrifice weapon is consumed)'
        )
      );

      if (snapshot.weapons.length < 2) {
        const emptyMsg = document.createElement('div');
        emptyMsg.className = 'sanctuary-merge-preview';
        emptyMsg.textContent =
          'You currently hold only 1 Weapon. Buy a second weapon from Halvar so Torin can forge a merge.';
        sanctuaryBodyEl.appendChild(emptyMsg);
      } else {
        const layout = document.createElement('div');
        layout.className = 'sanctuary-merge-layout';

        const pPanel = document.createElement('div');
        pPanel.className = 'sanctuary-item-card';
        const pLabel = document.createElement('div');
        pLabel.className = 'asset-panel-title';
        pLabel.textContent = '1 · PRIMARY WEAPON (KEPT & UPGRADED)';
        pPanel.appendChild(pLabel);

        const pList = document.createElement('div');
        pList.className = 'torin-weapon-list';
        for (const w of snapshot.weapons) {
          const isSel = w.uid === selectedMergePrimaryUid;
          const rCol = rarityColors[w.displayRarity] || '#d8d0c4';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `vespera-picker-card${isSel ? ' is-selected' : ''}`;
          btn.appendChild(createIconFrame(createItemIcon(w), rCol));
          const copy = document.createElement('div');
          copy.className = 'vespera-picker-copy';
          copy.innerHTML = `<div class="vespera-picker-name">${w.fullName}</div><div class="vespera-picker-meta">T${w.tier} · +${w.totalBonusDamage} ATK · +${Math.round((w.magicBonus || 0) * 100)}% MAG</div>`;
          btn.appendChild(copy);
          btn.addEventListener('click', () => {
            selectedMergePrimaryUid = w.uid;
            if (selectedMergeSacrificeUid === w.uid) {
              const alt = snapshot.weapons.find((x) => x.uid !== w.uid);
              selectedMergeSacrificeUid = alt ? alt.uid : '';
            }
            renderSanctuaryModal();
          });
          pList.appendChild(btn);
        }
        pPanel.appendChild(pList);
        layout.appendChild(pPanel);

        const sPanel = document.createElement('div');
        sPanel.className = 'sanctuary-item-card';
        const sLabel = document.createElement('div');
        sLabel.className = 'asset-panel-title is-danger';
        sLabel.textContent = '2 · SACRIFICE WEAPON (CONSUMED ON MERGE)';
        sPanel.appendChild(sLabel);

        const sList = document.createElement('div');
        sList.className = 'torin-weapon-list';
        for (const w of snapshot.weapons) {
          if (w.uid === selectedMergePrimaryUid) continue;
          const isSel = w.uid === selectedMergeSacrificeUid;
          const rCol = rarityColors[w.displayRarity] || '#d8d0c4';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `vespera-picker-card is-sacrifice${isSel ? ' is-selected' : ''}`;
          btn.appendChild(createIconFrame(createItemIcon(w), rCol));
          const copy = document.createElement('div');
          copy.className = 'vespera-picker-copy';
          copy.innerHTML = `<div class="vespera-picker-name">${w.fullName}</div><div class="vespera-picker-meta">T${w.tier} · +${w.totalBonusDamage} ATK · CONSUMED</div>`;
          btn.appendChild(copy);
          btn.addEventListener('click', () => {
            selectedMergeSacrificeUid = w.uid;
            renderSanctuaryModal();
          });
          sList.appendChild(btn);
        }
        sPanel.appendChild(sList);
        layout.appendChild(sPanel);

        sanctuaryBodyEl.appendChild(layout);

        const primaryObj = snapshot.weapons.find((w) => w.uid === selectedMergePrimaryUid);
        const preview = helpers.getMergePreview(selectedMergePrimaryUid, selectedMergeSacrificeUid);
        if (preview && preview.ok) {
          const p = preview.preview;
          const rCol = rarityColors[p.displayRarity] || '#ffb838';
          const box = document.createElement('div');
          box.className = 'sanctuary-merge-preview';

          const head = document.createElement('div');
          head.className = 'sanctuary-item-head';
          const leftHead = document.createElement('div');
          leftHead.className = 'sanctuary-item-title-row';
          leftHead.appendChild(createIconFrame(createItemIcon(p), rCol));
          const nameEl = document.createElement('div');
          nameEl.className = 'sanctuary-item-name';
          nameEl.textContent = `RESULT: ${p.fullName}`;
          leftHead.appendChild(nameEl);
          const badge = document.createElement('span');
          badge.className = 'sanctuary-rarity-badge';
          badge.style.color = rCol;
          badge.textContent = preview.ascended
            ? `ASCENDED TO TIER ${p.tier}!`
            : `${p.displayRarity.toUpperCase()} · TIER ${p.tier}`;
          head.appendChild(leftHead);
          head.appendChild(badge);
          box.appendChild(head);

          if (primaryObj) {
            box.appendChild(
              renderDeltaBadges(
                buildWeaponCompareDeltas(p, primaryObj),
                'Retains primary base stats'
              )
            );
          }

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
          const canAfford = snapshot.soulsBalance >= preview.cost;
          const hint = document.createElement('span');
          hint.className = 'sanctuary-outcome-hint';
          hint.textContent = canAfford
            ? `Purse after: ${snapshot.soulsBalance - preview.cost} ◈ · Sacrifice item will be consumed`
            : `Need ${preview.cost - snapshot.soulsBalance} more ◈`;
          actions.appendChild(hint);
          actions.appendChild(
            makeSanctuaryBtn(
              `FORGE & MERGE · ${preview.cost} ◈`,
              '',
              () =>
                runAction('mergeWeapons', {
                  primaryUid: selectedMergePrimaryUid,
                  sacrificeUid: selectedMergeSacrificeUid,
                }),
              !canAfford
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
      if (initialTab === 'gamble') {
        activeSanctuaryTab = 'enchant';
        activeVesperaMode = 'gamble';
      } else {
        activeSanctuaryTab = initialTab;
        if (initialTab === 'enchant' && activeVesperaMode === 'gamble') {
          activeVesperaMode = 'upgrade';
        }
      }
    }
    sanctuaryModalEl.classList.toggle('hidden', !visible);
    if (visible) {
      setSanctuaryFeedback('');
      renderSanctuaryModal();
    }
    syncModalAccessibilityState({ restoreFocus: !visible });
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

  // -------------------------------------------------------------------------
  // PLAYER MENU (STATS / ITEMS / SKILLS / QUESTS / MENU)
  // -------------------------------------------------------------------------
  let activePlayerMenuTab = 'stats';
  let playerMenuFeedback = '';

  function makeMenuKpi(label, val, accentClass = '') {
    const box = document.createElement('div');
    box.className = 'rpg-stat-box';
    const l = document.createElement('div');
    l.className = 'rpg-stat-label';
    l.textContent = label;
    const v = document.createElement('div');
    v.className = `rpg-stat-val${accentClass ? ` ${accentClass}` : ''}`;
    v.textContent = String(val);
    box.appendChild(l);
    box.appendChild(v);
    return box;
  }

  function renderPlayerMenu() {
    if (!playerMenuBodyEl || !getPlayerMenuState) return;
    const data = getPlayerMenuState();
    if (!data) return;

    const {
      snapshot,
      derived,
      gameState: gs,
      player: pl,
      aliveEnemies = [],
      activeBoss = null,
      soulEchoState,
      practiceState,
      skillStats,
    } = data;
    const rarityColors = snapshot.rarityColors || {};

    if (playerMenuSoulsValueEl) {
      playerMenuSoulsValueEl.textContent = String(snapshot.soulsBalance);
    }
    if (playerMenuWaveBadgeEl) {
      playerMenuWaveBadgeEl.textContent = gs.practiceMode
        ? 'PRACTICE ARENA'
        : `WAVE ${gs.wave} · ${aliveEnemies.length} LEFT`;
    }
    for (const tabBtn of playerMenuTabBtns) {
      const active = tabBtn.dataset.menuTab === activePlayerMenuTab;
      tabBtn.classList.toggle('is-active', active);
      tabBtn.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    playerMenuBodyEl.innerHTML = '';

    if (playerMenuFeedback) {
      const fb = document.createElement('div');
      fb.className = 'sanctuary-feedback';
      fb.textContent = playerMenuFeedback;
      playerMenuBodyEl.appendChild(fb);
    }

    if (activePlayerMenuTab === 'stats') {
      playerMenuBodyEl.appendChild(
        makeSectionHeader('EQUIPPED LOADOUT', 'Active weapon and armor shaping your Husar combat profile')
      );
      const eqRow = document.createElement('div');
      eqRow.className = 'sanctuary-grid';
      for (const eq of [derived.weapon, derived.armor]) {
        const rCol = rarityColors[eq.displayRarity] || '#d8d0c4';
        const card = document.createElement('div');
        card.className = 'sanctuary-item-card is-equipped';
        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const left = document.createElement('div');
        left.className = 'sanctuary-item-title-row';
        left.appendChild(createIconFrame(createItemIcon(eq), rCol));
        const copy = document.createElement('div');
        copy.innerHTML = `<div class="sanctuary-item-owned-tag">${eq.kind === 'weapon' ? 'MAIN WEAPON' : 'ARMOR SET'}</div><div class="sanctuary-item-name">${eq.fullName}</div>`;
        left.appendChild(copy);
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rCol;
        badge.textContent = `${eq.displayRarity.toUpperCase()} · T${eq.tier}`;
        head.appendChild(left);
        head.appendChild(badge);
        card.appendChild(head);

        const sRow = document.createElement('div');
        sRow.className = 'sanctuary-item-stats';
        for (const t of buildStatSummaryTags(eq)) {
          const sp = document.createElement('span');
          sp.textContent = t;
          sRow.appendChild(sp);
        }
        card.appendChild(sRow);
        eqRow.appendChild(card);
      }
      playerMenuBodyEl.appendChild(eqRow);

      playerMenuBodyEl.appendChild(
        makeSectionHeader('VITALS & DEFENSE', 'Survivability, poise mitigation & mobility')
      );
      const vitGrid = document.createElement('div');
      vitGrid.className = 'rpg-stats-grid';
      vitGrid.appendChild(makeMenuKpi('VITALITY', `${Math.ceil(pl.hp)} / ${pl.maxHp}`, 'is-hp'));
      vitGrid.appendChild(makeMenuKpi('STAMINA', `${Math.floor(pl.stamina)} / ${pl.maxStamina}`, 'is-stam'));
      vitGrid.appendChild(makeMenuKpi('ESTUS FLASK', `${pl.estusCharges} / ${pl.maxEstus}`, 'is-gold'));
      vitGrid.appendChild(makeMenuKpi('ARMOR MITIGATION', `${Math.round(derived.armorReduction * 100)}%`));
      vitGrid.appendChild(makeMenuKpi('HAZARD WARD', `-${Math.round((derived.hazardResist || 0) * 100)}%`));
      vitGrid.appendChild(makeMenuKpi('MOVE SPEED', `${Math.round((derived.moveSpeedMult || 1) * 100)}%`));
      vitGrid.appendChild(makeMenuKpi('STAMINA REGEN', `${Math.round((derived.staminaRegenMult || 1) * 100)}%`));
      playerMenuBodyEl.appendChild(vitGrid);

      playerMenuBodyEl.appendChild(
        makeSectionHeader('OFFENSE & SOUL ARTS', 'Blade power, criticals, magic scaling & run progress')
      );
      const offGrid = document.createElement('div');
      offGrid.className = 'rpg-stats-grid';
      offGrid.appendChild(makeMenuKpi('WEAPON ATK BONUS', `+${derived.weaponDamageBonus}`, 'is-gold'));
      offGrid.appendChild(makeMenuKpi('MAGIC POWER', `${derived.magicPowerPct || Math.round((derived.magicPowerMult || 1) * 100)}%`, 'is-soul'));
      offGrid.appendChild(makeMenuKpi('CRIT CHANCE BONUS', `+${Math.round((derived.critBonus || 0) * 100)}%`));
      offGrid.appendChild(makeMenuKpi('STAGGER MULT', `×${derived.staggerMult}`));
      offGrid.appendChild(makeMenuKpi('REACH BONUS', `+${Number(derived.reachBonus || 0).toFixed(2)}m`));
      offGrid.appendChild(makeMenuKpi('SOUL GAIN RATE', `${Math.round((derived.soulGainMult || 1) * 100)}%`, 'is-soul'));
      offGrid.appendChild(makeMenuKpi('SOULS PURSE', `${snapshot.soulsBalance} ◈`, 'is-soul'));
      offGrid.appendChild(makeMenuKpi('SLAIN THIS RUN', `${gs.kills}`));
      offGrid.appendChild(makeMenuKpi('TOTAL DEATHS', `${gs.deaths}`));
      playerMenuBodyEl.appendChild(offGrid);
    } else if (activePlayerMenuTab === 'items') {
      playerMenuBodyEl.appendChild(
        makeSectionHeader(
          'WEAPONS INVENTORY',
          `Compare owned weapons against ${derived.weapon.fullName} and equip directly`
        )
      );
      const wGrid = document.createElement('div');
      wGrid.className = 'sanctuary-grid';
      for (const w of snapshot.weapons) {
        const isEq = w.uid === snapshot.equippedWeaponUid;
        const rCol = rarityColors[w.displayRarity] || '#d8d0c4';
        const card = document.createElement('div');
        card.className = `sanctuary-item-card${isEq ? ' is-equipped' : ''}`;
        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const left = document.createElement('div');
        left.className = 'sanctuary-item-title-row';
        left.appendChild(createIconFrame(createItemIcon(w), rCol));
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = w.fullName;
        left.appendChild(nameEl);
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rCol;
        badge.textContent = `${w.displayRarity.toUpperCase()} · T${w.tier}`;
        head.appendChild(left);
        head.appendChild(badge);
        card.appendChild(head);

        const sRow = document.createElement('div');
        sRow.className = 'sanctuary-item-stats';
        for (const t of buildStatSummaryTags(w)) {
          const sp = document.createElement('span');
          sp.textContent = t;
          sRow.appendChild(sp);
        }
        card.appendChild(sRow);

        if (!isEq) {
          card.appendChild(
            renderDeltaBadges(
              buildWeaponCompareDeltas(w, derived.weapon),
              'Same stats as equipped'
            )
          );
        }

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        actions.appendChild(
          makeSanctuaryBtn(
            isEq ? 'EQUIPPED' : 'EQUIP WEAPON',
            isEq ? 'is-cyan' : '',
            () => {
              const res = onEquipPlayerItem?.(w.uid);
              playerMenuFeedback = res?.message || `Equipped ${w.fullName}`;
              renderPlayerMenu();
            },
            isEq
          )
        );
        card.appendChild(actions);
        wGrid.appendChild(card);
      }
      playerMenuBodyEl.appendChild(wGrid);

      playerMenuBodyEl.appendChild(
        makeSectionHeader(
          'ARMOR SETS INVENTORY',
          `Compare owned armor against ${derived.armor.fullName} and equip directly`
        )
      );
      const aGrid = document.createElement('div');
      aGrid.className = 'sanctuary-grid';
      for (const a of snapshot.armors) {
        const isEq = a.uid === snapshot.equippedArmorUid;
        const rCol = rarityColors[a.displayRarity] || '#d8d0c4';
        const card = document.createElement('div');
        card.className = `sanctuary-item-card${isEq ? ' is-equipped' : ''}`;
        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const left = document.createElement('div');
        left.className = 'sanctuary-item-title-row';
        left.appendChild(createIconFrame(createItemIcon(a), rCol));
        const nameEl = document.createElement('div');
        nameEl.className = 'sanctuary-item-name';
        nameEl.textContent = a.fullName;
        left.appendChild(nameEl);
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = rCol;
        badge.textContent = `${a.displayRarity.toUpperCase()} · T${a.tier}`;
        head.appendChild(left);
        head.appendChild(badge);
        card.appendChild(head);

        const sRow = document.createElement('div');
        sRow.className = 'sanctuary-item-stats';
        for (const t of buildStatSummaryTags(a)) {
          const sp = document.createElement('span');
          sp.textContent = t;
          sRow.appendChild(sp);
        }
        card.appendChild(sRow);

        if (!isEq) {
          card.appendChild(
            renderDeltaBadges(
              buildArmorCompareDeltas(a, derived.armor),
              'Same stats as equipped'
            )
          );
        }

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        actions.appendChild(
          makeSanctuaryBtn(
            isEq ? 'EQUIPPED' : 'EQUIP ARMOR',
            isEq ? 'is-cyan' : '',
            () => {
              const res = onEquipPlayerItem?.(a.uid);
              playerMenuFeedback = res?.message || `Equipped ${a.fullName}`;
              renderPlayerMenu();
            },
            isEq
          )
        );
        card.appendChild(actions);
        aGrid.appendChild(card);
      }
      playerMenuBodyEl.appendChild(aGrid);

      const shopShortcut = document.createElement('div');
      shopShortcut.className = 'rpg-inline-cta';
      shopShortcut.innerHTML = '<span>Want to buy new gear, bind Runes, or forge Weapon Merges?</span>';
      shopShortcut.appendChild(
        makeSanctuaryBtn('OPEN SANCTUARY [B]', '', () => {
          setPlayerMenuVisible(false);
          openSanctuaryFromUi('shop');
        })
      );
      playerMenuBodyEl.appendChild(shopShortcut);
    } else if (activePlayerMenuTab === 'skills') {
      playerMenuBodyEl.appendChild(
        makeSectionHeader(
          'ACTIVE SOUL SKILLS (PRESS [E] TO CAST)',
          `Current Soul Meter: ${Math.floor(pl.soul)} / ${pl.maxSoul} · Magic Power: ${derived.magicPowerPct || Math.round((derived.magicPowerMult || 1) * 100)}%`
        )
      );

      const skillCards = [
        {
          id: 'offensive',
          key: '1',
          name: 'SOUL CLEAVE',
          cost: 35,
          color: '#72eeff',
          desc: 'Sweeping radial blade wave that damages, staggers, and shatters nearby foes. Scales with Magic Power, Weapon ATK & Heavy Bonus.',
          stats: [
            `DAMAGE: ${skillStats?.offensive?.damage ?? 56}`,
            `RADIUS: ${(skillStats?.offensive?.range ?? 4.4).toFixed(1)}m`,
            `BACKSTAB ×1.55 / RIPOSTE ×1.75`,
          ],
        },
        {
          id: 'speedup',
          key: '2',
          name: 'QUICKSILVER RUSH',
          cost: 25,
          color: '#5ef7b8',
          desc: 'Surges movement, melee combo cadence, dodge roll speed, and Stamina regeneration. Duration & haste scale with Magic Power.',
          stats: [
            `MOVE +${Math.round(((skillStats?.speedup?.moveMult ?? 1.35) - 1) * 100)}%`,
            `ATTACK +${Math.round(((skillStats?.speedup?.atkMult ?? 1.22) - 1) * 100)}%`,
            `STAM REGEN +${Math.round(((skillStats?.speedup?.staminaMult ?? 1.35) - 1) * 100)}%`,
            `DURATION ${skillStats?.speedup?.duration ?? 7}s`,
          ],
        },
        {
          id: 'defense',
          key: '3',
          name: 'AEGIS BASTION',
          cost: 30,
          color: '#ffd25a',
          desc: 'Raises an arcane poise ward reducing incoming damage and shielding from hit stagger. Mitigation & duration scale with Magic Power.',
          stats: [
            `MITIGATION -${Math.round((skillStats?.defense?.mitigation ?? 0.42) * 100)}%`,
            `POISE WARD ACTIVE`,
            `DURATION ${skillStats?.defense?.duration ?? 7}s`,
          ],
        },
        {
          id: 'lance',
          key: '4',
          name: 'SOUL LANCE',
          cost: 30,
          color: '#38f2d8',
          desc: 'Fires a piercing spectral lance beam forward that impales every foe in its path with high stagger and stun break. Scales with Magic Power & Weapon ATK.',
          stats: [
            `DAMAGE: ${skillStats?.lance?.damage ?? 50}`,
            `RANGE: ${(skillStats?.lance?.range ?? 7.4).toFixed(1)}m LINE`,
            `PIERCES ALL FOES · +38 STUN`,
          ],
        },
      ];

      const skGrid = document.createElement('div');
      skGrid.className = 'rpg-skills-grid';
      for (const sk of skillCards) {
        const isEq = pl.activeSkillId === sk.id;
        const canCast = pl.soul >= sk.cost;
        const card = document.createElement('div');
        card.className = `sanctuary-item-card rpg-skill-card${isEq ? ' is-equipped' : ''}`;
        const head = document.createElement('div');
        head.className = 'sanctuary-item-head';
        const left = document.createElement('div');
        left.className = 'sanctuary-item-title-row';
        left.appendChild(createIconFrame(createSkillIcon(sk.id, sk.color), sk.color));
        const copy = document.createElement('div');
        copy.innerHTML = `<div class="sanctuary-item-owned-tag">HOTKEY [${sk.key}] · COST ${sk.cost} SOUL</div><div class="sanctuary-item-name">${sk.name}</div>`;
        left.appendChild(copy);
        const badge = document.createElement('span');
        badge.className = 'sanctuary-rarity-badge';
        badge.style.color = isEq ? sk.color : canCast ? '#9af0ff' : '#9e9484';
        badge.textContent = isEq ? 'EQUIPPED' : canCast ? 'READY' : 'LOW SOUL';
        head.appendChild(left);
        head.appendChild(badge);
        card.appendChild(head);

        const desc = document.createElement('div');
        desc.className = 'sanctuary-item-desc';
        desc.textContent = sk.desc;
        card.appendChild(desc);

        const sRow = document.createElement('div');
        sRow.className = 'sanctuary-item-stats';
        for (const t of sk.stats) {
          const sp = document.createElement('span');
          sp.textContent = t;
          sRow.appendChild(sp);
        }
        card.appendChild(sRow);

        const actions = document.createElement('div');
        actions.className = 'sanctuary-item-actions';
        actions.appendChild(
          makeSanctuaryBtn(
            isEq ? 'ACTIVE SKILL' : `EQUIP [${sk.key}]`,
            isEq ? 'is-cyan' : '',
            () => {
              onSelectSkill?.(sk.id);
              playerMenuFeedback = `Equipped ${sk.name} (${sk.cost} Soul) [E]`;
              renderPlayerMenu();
            },
            isEq
          )
        );
        card.appendChild(actions);
        skGrid.appendChild(card);
      }
      playerMenuBodyEl.appendChild(skGrid);

      playerMenuBodyEl.appendChild(
        makeSectionHeader('PASSIVE SOUL ARTS', 'Always active during combat')
      );
      const pGrid = document.createElement('div');
      pGrid.className = 'sanctuary-grid';
      const passives = [
        {
          id: 'absorption',
          name: 'SOUL ABSORPTION',
          color: '#72eeff',
          desc: 'Landing Light Combo strikes (1–2) restores 4%–7% Soul Meter (+2% bonus vs Bosses).',
        },
        {
          id: 'offensive',
          name: 'SOUL SHATTER',
          color: '#ffd57a',
          desc: 'Slaying a foe with Heavy Attacks (Strikes 3–5) or Soul Cleave grants ×1.65 Soul & Purse rate for 10s.',
        },
      ];
      for (const ps of passives) {
        const pc = document.createElement('div');
        pc.className = 'sanctuary-item-card';
        const pHead = document.createElement('div');
        pHead.className = 'sanctuary-item-head';
        const pLeft = document.createElement('div');
        pLeft.className = 'sanctuary-item-title-row';
        pLeft.appendChild(createIconFrame(createSkillIcon(ps.id, ps.color), ps.color));
        const pName = document.createElement('div');
        pName.className = 'sanctuary-item-name';
        pName.textContent = ps.name;
        pLeft.appendChild(pName);
        pHead.appendChild(pLeft);
        pc.appendChild(pHead);
        const pDesc = document.createElement('div');
        pDesc.className = 'sanctuary-item-desc';
        pDesc.textContent = ps.desc;
        pc.appendChild(pDesc);
        pGrid.appendChild(pc);
      }
      playerMenuBodyEl.appendChild(pGrid);
    } else if (activePlayerMenuTab === 'quests') {
      if (gs.practiceMode) {
        const drillDefs = [
          ['combo5', '5-Hit Combo Chain'],
          ['roll', '8-Way Dodge Roll [SPACE]'],
          ['block', 'Shield Block [L-SHIFT / RMB]'],
          ['parry', 'Timed Parry Clang'],
          ['crit', 'Backstab / Riposte Critical'],
          ['offensive', 'Soul Cleave [1] + [E]'],
          ['speedup', 'Quicksilver Rush [2] + [E]'],
          ['defense', 'Aegis Bastion [3] + [E]'],
          ['lance', 'Soul Lance [4] + [E]'],
        ];
        const doneCount = drillDefs.filter(([k]) => practiceState?.drills?.[k]).length;
        playerMenuBodyEl.appendChild(
          makeSectionHeader(
            'CURRENT OBJECTIVE · PRACTICE ARENA',
            `Master combat drills without losing wave progress (${doneCount} / ${drillDefs.length} completed)`
          )
        );
        const qCard = document.createElement('div');
        qCard.className = 'rpg-quest-card is-primary';
        qCard.innerHTML = `<div class="rpg-quest-title">PRACTICE ARENA · ${doneCount}/${drillDefs.length} DRILLS COMPLETE</div><div class="rpg-quest-sub">Last Hit: ${practiceState?.lastHitLabel || '—'} · Combo Dmg: ${practiceState?.comboDmg || 0} · Parries: ${practiceState?.parries || 0}</div>`;
        const dList = document.createElement('div');
        dList.className = 'rpg-drill-grid';
        for (const [k, label] of drillDefs) {
          const ok = Boolean(practiceState?.drills?.[k]);
          const row = document.createElement('div');
          row.className = `rpg-drill-row${ok ? ' is-done' : ''}`;
          row.textContent = `${ok ? '✓' : '○'} ${label}`;
          dList.appendChild(row);
        }
        qCard.appendChild(dList);
        playerMenuBodyEl.appendChild(qCard);
      } else {
        const leftCount = aliveEnemies.length;
        const leftLabel = leftCount === 1 ? '1 enemy left' : `${leftCount} enemies left`;
        const primaryGoal =
          leftCount > 0 ? `Clear Wave ${gs.wave} · ${leftLabel}` : `Wave ${gs.wave} Cleared · Next wave approaching`;

        playerMenuBodyEl.appendChild(
          makeSectionHeader(
            'CURRENT WAVE OBJECTIVE',
            'Defeat every foe in the active wave to unlock wave rewards and arena expansion'
          )
        );

        const qCard = document.createElement('div');
        qCard.className = 'rpg-quest-card is-primary';
        const qHead = document.createElement('div');
        qHead.className = 'sanctuary-item-head';
        const qTitle = document.createElement('div');
        qTitle.className = 'rpg-quest-title';
        qTitle.textContent = primaryGoal;
        const qBadge = document.createElement('span');
        qBadge.className = 'sanctuary-rarity-badge';
        qBadge.style.color = activeBoss ? '#ff8fd2' : '#fce196';
        qBadge.textContent = activeBoss ? `BOSS: ${activeBoss.name.toUpperCase()}` : `WAVE ${gs.wave}`;
        qHead.appendChild(qTitle);
        qHead.appendChild(qBadge);
        qCard.appendChild(qHead);

        // Live enemy breakdown
        const counts = new Map();
        for (const en of aliveEnemies) {
          const n = en.name || 'Hollow Cultist';
          counts.set(n, (counts.get(n) || 0) + 1);
        }
        const breakdown = Array.from(counts.entries())
          .map(([n, c]) => `${c}× ${n}`)
          .join(' · ');
        const qSub = document.createElement('div');
        qSub.className = 'rpg-quest-sub';
        qSub.textContent =
          leftCount > 0
            ? `Remaining foes: ${breakdown}`
            : 'Stand ready — next Ash Legion wave arrives momentarily.';
        qCard.appendChild(qSub);

        const nextWave = gs.wave + 1;
        const rewardsRow = document.createElement('div');
        rewardsRow.className = 'sanctuary-item-stats';
        [
          `REWARD: +32% MAX HP HEAL`,
          `+1 ESTUS (UP TO MAX)`,
          `+20 SOUL METER`,
          `+${Math.round(32 + nextWave * 10)} BASE ◈`,
          `WAVE ${nextWave} BOSS: ${bosses[bossKeyForWave(nextWave)].name.toUpperCase()}`,
        ].forEach((tag) => {
          const sp = document.createElement('span');
          sp.textContent = tag;
          rewardsRow.appendChild(sp);
        });
        qCard.appendChild(rewardsRow);
        playerMenuBodyEl.appendChild(qCard);

        playerMenuBodyEl.appendChild(
          makeSectionHeader('FIELD GOALS & SAFE AREA RULES', 'Active world conditions this run')
        );
        const subGrid = document.createElement('div');
        subGrid.className = 'sanctuary-grid';

        if (soulEchoState?.active) {
          const echoCard = document.createElement('div');
          echoCard.className = 'rpg-quest-card is-echo';
          echoCard.innerHTML = `<div class="rpg-quest-title">RECOVER SOUL ECHO</div><div class="rpg-quest-sub">Press [F] near your fallen spectral remnant to reclaim +${soulEchoState.soul} Soul and +${soulEchoState.kills} Slain.</div>`;
          subGrid.appendChild(echoCard);
        }

        const safeCard = document.createElement('div');
        safeCard.className = 'rpg-quest-card';
        safeCard.innerHTML = `<div class="rpg-quest-title">BONFIRE &amp; SANCTUARY ACCESS</div><div class="rpg-quest-sub">Press [F] at the Bonfire to refill HP, Soul &amp; Estus. Note: entering the Bonfire Safe Area after damaging foes resets Wave ${gs.wave}; press [B] anytime to access Sanctuary NPCs without resetting wave progress.</div>`;
        subGrid.appendChild(safeCard);
        playerMenuBodyEl.appendChild(subGrid);
      }

      playerMenuBodyEl.appendChild(
        makeSectionHeader('RUN LEDGER (SEPARATE FROM CURRENT OBJECTIVE)', 'Lifetime & current run totals')
      );
      const ledgerGrid = document.createElement('div');
      ledgerGrid.className = 'rpg-stats-grid';
      ledgerGrid.appendChild(makeMenuKpi('SLAIN THIS RUN', gs.kills, 'is-gold'));
      ledgerGrid.appendChild(makeMenuKpi('CURRENT WAVE', gs.practiceMode ? 'PRACTICE' : `WAVE ${gs.wave}`));
      ledgerGrid.appendChild(makeMenuKpi('SOULS PURSE', `${snapshot.soulsBalance} ◈`, 'is-soul'));
      ledgerGrid.appendChild(makeMenuKpi('TOTAL DEATHS', gs.deaths));
      playerMenuBodyEl.appendChild(ledgerGrid);
    } else if (activePlayerMenuTab === 'records') {
      const rec = data.runRecords || {
        totals: { runs: 0, totalKills: 0, totalBossKills: 0, totalParries: 0, totalWavesCleared: 0, totalPlayTimeSec: 0 },
        records: { bestWave: 1, bestRunKills: 0, bestRunParries: 0, longestRunSec: 0, fastestWave1Sec: null, bestWaveMap: 'citadel' },
        achievements: [],
        unlockedCount: 0,
        totalAchievements: 0,
        runs: [],
        activeRun: { wave: gs.wave, kills: gs.kills, parries: 0, bossKills: 0, durationSec: 0, mapId: 'citadel' },
      };

      playerMenuBodyEl.appendChild(
        makeSectionHeader('ALL-TIME RECORDS & RUN LEDGER', 'Saved locally across sessions — live runs update automatically')
      );

      const recKpiGrid = document.createElement('div');
      recKpiGrid.className = 'rpg-stats-grid records-kpi-grid';
      recKpiGrid.appendChild(makeMenuKpi('BEST WAVE', `WAVE ${rec.records.bestWave}`, 'is-gold'));
      recKpiGrid.appendChild(makeMenuKpi('BEST RUN SLAIN', rec.records.bestRunKills, 'is-gold'));
      recKpiGrid.appendChild(makeMenuKpi('LIFETIME KILLS', rec.totals.totalKills));
      recKpiGrid.appendChild(makeMenuKpi('BOSSES SLAIN', rec.totals.totalBossKills, 'is-soul'));
      recKpiGrid.appendChild(makeMenuKpi('TOTAL PARRIES', rec.totals.totalParries));
      recKpiGrid.appendChild(makeMenuKpi('RUNS LOGGED', rec.totals.runs));
      playerMenuBodyEl.appendChild(recKpiGrid);

      const subRecordsRow = document.createElement('div');
      subRecordsRow.className = 'records-sub-strip';
      const fastestText =
        rec.records.fastestWave1Sec != null ? formatRunDuration(rec.records.fastestWave1Sec) : '—';
      const longestText =
        rec.records.longestRunSec > 0 ? formatRunDuration(rec.records.longestRunSec) : '—';
      const playTimeText = formatRunDuration(rec.totals.totalPlayTimeSec || 0);
      subRecordsRow.innerHTML = `
        <span class="records-sub-pill">FASTEST WAVE 1: <strong>${fastestText}</strong></span>
        <span class="records-sub-pill">LONGEST RUN: <strong>${longestText}</strong></span>
        <span class="records-sub-pill">BEST PARRIES / RUN: <strong>${rec.records.bestRunParries}</strong></span>
        <span class="records-sub-pill">TIME IN COMBAT: <strong>${playTimeText}</strong></span>
      `;
      playerMenuBodyEl.appendChild(subRecordsRow);

      playerMenuBodyEl.appendChild(
        makeSectionHeader(
          `ACHIEVEMENTS & MILESTONES (${rec.unlockedCount} / ${rec.totalAchievements})`,
          'Earn milestones through combat mastery, parries, boss kills & wave progression'
        )
      );

      const achGrid = document.createElement('div');
      achGrid.className = 'records-ach-grid';
      for (const ach of rec.achievements) {
        const card = document.createElement('div');
        card.className = `records-ach-card is-tier-${ach.tier}${ach.unlocked ? ' is-unlocked' : ''}`;
        const iconFrame = createIconFrame(
          createUiIcon('records', null, 'rpg-svg-icon'),
          ach.unlocked ? '#fce196' : '#5f574b',
          'is-ach'
        );
        const body = document.createElement('div');
        body.className = 'records-ach-body';
        const topRow = document.createElement('div');
        topRow.className = 'records-ach-top';
        const titleEl = document.createElement('span');
        titleEl.className = 'records-ach-title';
        titleEl.textContent = ach.title;
        const badgeEl = document.createElement('span');
        badgeEl.className = `records-ach-badge${ach.unlocked ? ' is-done' : ''}`;
        badgeEl.textContent = ach.unlocked ? 'UNLOCKED' : `${ach.progress} / ${ach.target}`;
        topRow.appendChild(titleEl);
        topRow.appendChild(badgeEl);

        const descEl = document.createElement('div');
        descEl.className = 'records-ach-desc';
        descEl.textContent = ach.description;

        const barTrack = document.createElement('div');
        barTrack.className = 'records-ach-track';
        const barFill = document.createElement('div');
        barFill.className = 'records-ach-fill';
        barFill.style.width = `${ach.pct}%`;
        barTrack.appendChild(barFill);

        body.appendChild(topRow);
        body.appendChild(descEl);
        body.appendChild(barTrack);
        card.appendChild(iconFrame);
        card.appendChild(body);
        achGrid.appendChild(card);
      }
      playerMenuBodyEl.appendChild(achGrid);

      playerMenuBodyEl.appendChild(
        makeSectionHeader('RECENT RUN HISTORY', 'Last 15 fallen runs sorted newest first')
      );

      if (gs.started && !gs.practiceMode && !gs.dead) {
        const activeBanner = document.createElement('div');
        activeBanner.className = 'records-active-run-banner';
        const activeMapName = WORLD_MAPS[worldMapId(rec.activeRun.mapId)]?.name || 'Ash Citadel';
        activeBanner.innerHTML = `
          <span class="records-live-dot"></span>
          <span><strong>CURRENT RUN</strong> · ${activeMapName} · Wave ${gs.wave} · ${gs.kills} Slain · ${rec.activeRun.parries || 0} Parries · ${formatRunDuration(rec.activeRun.durationSec || 0)}</span>
        `;
        playerMenuBodyEl.appendChild(activeBanner);
      }

      const historyList = document.createElement('div');
      historyList.className = 'records-run-list';
      if (!rec.runs || rec.runs.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'asset-log-empty';
        empty.textContent = 'No completed runs logged yet. Enter the arena and test your steel!';
        historyList.appendChild(empty);
      } else {
        for (const run of rec.runs) {
          const row = document.createElement('div');
          row.className = 'records-run-row';
          const mapName = WORLD_MAPS[worldMapId(run.mapId)]?.name || 'Ash Citadel';
          const dateStr = new Date(run.timestamp).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          });
          row.innerHTML = `
            <span class="records-run-wave">W${run.wave}</span>
            <span class="records-run-main">
              <strong>${mapName}</strong>
              <span class="records-run-meta">Fell to ${run.cause} · ${dateStr}</span>
            </span>
            <span class="records-run-stat">${run.kills} SLAIN</span>
            <span class="records-run-stat">${run.parries} PARRY</span>
            <span class="records-run-time">${formatRunDuration(run.durationSec)}</span>
          `;
          historyList.appendChild(row);
        }
      }
      playerMenuBodyEl.appendChild(historyList);
    } else if (activePlayerMenuTab === 'menu') {
      playerMenuBodyEl.appendChild(
        makeSectionHeader('SYSTEM & REALM COMMANDS', 'Manage game screens, Sanctuary services, and studio tools')
      );
      const menuGrid = document.createElement('div');
      menuGrid.className = 'rpg-menu-actions-grid';

      const actions = [
        {
          title: 'RESUME BATTLE',
          sub: 'Close Player Menu and return directly to the arena',
          cls: 'is-cyan',
          onClick: () => {
            setPlayerMenuVisible(false);
            onClosePlayerMenu?.();
          },
        },
        {
          title: gs.practiceMode ? 'EXIT PRACTICE ARENA' : 'ENTER PRACTICE ARENA',
          sub: gs.practiceMode
            ? 'Return to live Citadel combat waves'
            : 'Train combos, parries & skills against selectable targets',
          cls: '',
          onClick: () => {
            setPlayerMenuVisible(false);
            onClosePlayerMenu?.();
            if (gs.practiceMode) onExitPractice?.();
            else onEnterPractice?.();
          },
        },
        {
          title: 'OPEN SANCTUARY NPCs [B]',
          sub: 'Visit Halvar (Armory), Vespera (Enchant/Runes/Prefix) & Torin (Merge)',
          cls: '',
          onClick: () => {
            setPlayerMenuVisible(false);
            openSanctuaryFromUi('shop');
          },
        },
        {
          title: 'SETTINGS & WORLD MAP',
          sub: 'Switch realm (Ash Citadel / Highland Wilds / Caldera Depths), audio & graphics',
          cls: '',
          onClick: () => {
            setPlayerMenuVisible(false);
            openSettingsFromUi();
          },
        },
        {
          title: 'RECORDS & ACHIEVEMENTS [L]',
          sub: 'All-time best waves, run history, parries & milestone progress',
          cls: '',
          onClick: () => {
            activePlayerMenuTab = 'records';
            playerMenuFeedback = '';
            renderPlayerMenu();
          },
        },
        {
          title: 'DEATH SUMMARY & BESTIARY',
          sub: 'View demise history, top threats & enemy mastery progress',
          cls: '',
          onClick: () => {
            setPlayerMenuVisible(false);
            openDeathSummary();
          },
        },
        {
          title: 'ATTACH MODELS & TEXTURES',
          sub: 'Load custom .glb/.gltf/.obj models or PBR textures',
          cls: '',
          onClick: () => {
            setPlayerMenuVisible(false);
            onOpenAssets?.();
            setAssetModalVisible(true);
          },
        },
        {
          title: '3D MODEL ASSET EDITOR',
          sub: 'Inspect, auto-rig & adjust 3D character or world slots',
          cls: '',
          onClick: () => {
            setPlayerMenuVisible(false);
            onOpenModelEditor?.('player');
          },
        },
        {
          title: 'START / CONTROLS SCREEN',
          sub: 'Open the main title card & full keyboard/mouse control guide',
          cls: 'is-muted',
          onClick: () => {
            setPlayerMenuVisible(false);
            onReturnToTitle?.();
          },
        },
      ];

      for (const act of actions) {
        const card = document.createElement('div');
        card.className = 'sanctuary-item-card';
        const t = document.createElement('div');
        t.className = 'sanctuary-item-name';
        t.textContent = act.title;
        const s = document.createElement('div');
        s.className = 'sanctuary-item-desc';
        s.textContent = act.sub;
        const btnWrap = document.createElement('div');
        btnWrap.className = 'sanctuary-item-actions';
        btnWrap.appendChild(makeSanctuaryBtn(act.title, act.cls, act.onClick));
        card.appendChild(t);
        card.appendChild(s);
        card.appendChild(btnWrap);
        menuGrid.appendChild(card);
      }
      playerMenuBodyEl.appendChild(menuGrid);
    }
  }

  function setPlayerMenuVisible(visible, initialTab = null) {
    if (!playerMenuModalEl) return;
    if (visible && initialTab) {
      activePlayerMenuTab = initialTab;
    }
    if (visible) {
      playerMenuFeedback = '';
    }
    playerMenuModalEl.classList.toggle('hidden', !visible);
    if (visible) {
      renderPlayerMenu();
    }
    syncModalAccessibilityState({ restoreFocus: !visible });
  }

  function isPlayerMenuOpen() {
    return Boolean(playerMenuModalEl && !playerMenuModalEl.classList.contains('hidden'));
  }

  function getActivePlayerMenuTab() {
    return activePlayerMenuTab;
  }

  btnClosePlayerMenuEl?.addEventListener('click', () => {
    setPlayerMenuVisible(false);
    onClosePlayerMenu?.();
  });
  for (const tabBtn of playerMenuTabBtns) {
    tabBtn.addEventListener('click', () => {
      activePlayerMenuTab = tabBtn.dataset.menuTab || 'stats';
      playerMenuFeedback = '';
      renderPlayerMenu();
    });
  }

  function applyHudDisplaySettings(scale = 1, opacity = 1) {
    const safeScale = Math.max(0.75, Math.min(1.25, Number(scale) || 1));
    const safeOpacity = Math.max(0.35, Math.min(1, Number(opacity) || 1));
    if (hudRootEl) {
      hudRootEl.style.setProperty('--hud-scale', String(safeScale));
      hudRootEl.style.setProperty('--hud-opacity', String(safeOpacity));
    }
    if (settingHudScaleEl) settingHudScaleEl.value = String(safeScale);
    if (settingHudScaleValueEl) {
      settingHudScaleValueEl.textContent = `${Math.round(safeScale * 100)}%`;
    }
    if (settingHudOpacityEl) settingHudOpacityEl.value = String(safeOpacity);
    if (settingHudOpacityValueEl) {
      settingHudOpacityValueEl.textContent = `${Math.round(safeOpacity * 100)}%`;
    }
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

    applyHudDisplaySettings(s.hudScale ?? 1, s.hudOpacity ?? 1);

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
    syncModalAccessibilityState({ restoreFocus: !visible });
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
  settingHudScaleEl?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    const next = onChangeSettings?.({ hudScale: val });
    applyHudDisplaySettings(next?.hudScale ?? val, next?.hudOpacity ?? (settingHudOpacityEl?.value || 1));
  });
  settingHudOpacityEl?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    const next = onChangeSettings?.({ hudOpacity: val });
    applyHudDisplaySettings(next?.hudScale ?? (settingHudScaleEl?.value || 1), next?.hudOpacity ?? val);
  });
  btnResetHudSettingsEl?.addEventListener('click', () => {
    const next = onChangeSettings?.({ hudScale: 1.0, hudOpacity: 1.0 });
    syncSettingsUi(next);
  });

  const openRecordsFromUi = () => {
    onOpenPlayerMenu?.();
    setPlayerMenuVisible(true, 'records');
  };
  btnWelcomeRecordsEl?.addEventListener('click', openRecordsFromUi);
  btnDeathRecordsEl?.addEventListener('click', openRecordsFromUi);

  function isOnboardingDismissed() {
    try {
      return localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY) === '1';
    } catch (_err) {
      return false;
    }
  }

  function dismissOnboardingTip() {
    if (onboardingTipEl) onboardingTipEl.classList.add('hidden');
    try {
      localStorage.setItem(ONBOARDING_DISMISSED_STORAGE_KEY, '1');
    } catch (_err) {
      // Ignore storage errors
    }
  }
  btnDismissOnboardingEl?.addEventListener('click', dismissOnboardingTip);

  function showAchievementToast(achievement) {
    if (!achievementToastStackEl || !achievement) return;
    const toast = document.createElement('div');
    toast.className = `achievement-toast is-tier-${achievement.tier || 'bronze'}`;
    const iconWrap = document.createElement('div');
    iconWrap.className = 'achievement-toast-icon';
    iconWrap.appendChild(createUiIcon('records', '#fce196', 'rpg-svg-icon'));
    const copy = document.createElement('div');
    copy.className = 'achievement-toast-copy';
    const eyebrow = document.createElement('div');
    eyebrow.className = 'achievement-toast-eyebrow';
    eyebrow.textContent = 'MILESTONE UNLOCKED';
    const title = document.createElement('div');
    title.className = 'achievement-toast-title';
    title.textContent = achievement.title || 'Achievement';
    const desc = document.createElement('div');
    desc.className = 'achievement-toast-desc';
    desc.textContent = achievement.description || '';
    copy.appendChild(eyebrow);
    copy.appendChild(title);
    copy.appendChild(desc);
    toast.appendChild(iconWrap);
    toast.appendChild(copy);
    achievementToastStackEl.appendChild(toast);

    while (achievementToastStackEl.children.length > 3) {
      achievementToastStackEl.removeChild(achievementToastStackEl.firstElementChild);
    }

    requestAnimationFrame(() => toast.classList.add('is-visible'));
    window.setTimeout(() => {
      toast.classList.remove('is-visible');
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 340);
    }, 4200);
  }

  function setGamepadState({ connected = false, usePlayStationPrompts = false } = {}) {
    if (gamepadBadgeEl) {
      gamepadBadgeEl.classList.toggle('hidden', !connected);
    }
    if (!controlsStripEl) return;
    const mode = usePlayStationPrompts ? 'ps' : 'kb';
    if (controlsStripEl.dataset.inputMode === mode) return;
    controlsStripEl.dataset.inputMode = mode;
    if (mode === 'ps') {
      controlsStripEl.innerHTML = `
        <span><kbd>${PLAYSTATION_PROMPTS.move}</kbd> Move</span>
        <span><kbd>${PLAYSTATION_PROMPTS.camera}</kbd> Camera</span>
        <span><kbd>${PLAYSTATION_PROMPTS.roll}</kbd> Roll</span>
        <span><kbd>${PLAYSTATION_PROMPTS.block}</kbd> Block / Parry</span>
        <span><kbd>${PLAYSTATION_PROMPTS.attack}</kbd> Combo</span>
        <span><kbd>${PLAYSTATION_PROMPTS.heavyAttack}</kbd> Heavy</span>
        <span><kbd>${PLAYSTATION_PROMPTS.dashStrike}</kbd> Dash-Strike</span>
        <span><kbd>${PLAYSTATION_PROMPTS.skill}</kbd> Skill</span>
        <span><kbd>${PLAYSTATION_PROMPTS.estus}</kbd> Estus</span>
        <span><kbd>${PLAYSTATION_PROMPTS.cycleSkill}</kbd> Swap Skill</span>
        <span><kbd>${PLAYSTATION_PROMPTS.lockOn}</kbd> Lock-On</span>
        <span><kbd>${PLAYSTATION_PROMPTS.menu}</kbd> Menu</span>
      `;
    } else {
      controlsStripEl.innerHTML = `
        <span><kbd>WASD</kbd> Move</span>
        <span><kbd>SPACE</kbd> Roll</span>
        <span><kbd>L-SHIFT</kbd> / <kbd>RMB</kbd> Block / Parry</span>
        <span><kbd>LMB</kbd> 5-Hit Combo</span>
        <span><kbd>V</kbd> / <kbd>Shift+LMB</kbd> Heavy (Hold)</span>
        <span><kbd>SPACE→LMB</kbd> / <kbd>G</kbd> Dash-Strike</span>
        <span><kbd>E</kbd> Active Skill</span>
        <span><kbd>H</kbd> Estus</span>
        <span><kbd>R</kbd> / <kbd>1-4</kbd> Swap Skill</span>
        <span><kbd>F</kbd> Bonfire / NPC</span>
        <span><kbd>Q</kbd> Lock-On</span>
      `;
    }
  }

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
    if (onboardingTipEl) {
      if (visible) {
        onboardingTipEl.classList.add('hidden');
      } else if (!isOnboardingDismissed()) {
        onboardingTipEl.classList.remove('hidden');
      }
    }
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
    syncModalAccessibilityState({ restoreFocus: !visible });
  }

  function setDeathVisible(visible, wave = 1, kills = 0) {
    if (!deathOverlayEl) return;
    deathOverlayEl.classList.toggle('hidden', !visible);
    if (deathStatsEl) {
      deathStatsEl.textContent = `WAVE ${wave} · ${kills} HOLLOW${kills === 1 ? '' : 'S'} SLAIN`;
    }
    syncModalAccessibilityState({ restoreFocus: !visible });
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
    activeSkillCosts = { offensive: 35, speedup: 25, defense: 30, lance: 30 },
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
    aliveEnemiesCount = 0,
    practiceDrillsDone = 0,
    practiceDrillsTotal = 9,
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
      soulReadyBadgeEl.classList.toggle('is-lance', activeSkillId === 'lance');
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

    if (goalPillEl) {
      goalPillEl.textContent = practiceMode
        ? `PRACTICE · ${practiceDrillsDone}/${practiceDrillsTotal} DRILLS`
        : aliveEnemiesCount > 0
          ? `WAVE ${wave} · ${aliveEnemiesCount} LEFT`
          : `WAVE ${wave} · CLEARED`;
    }

    if (wavePillEl) {
      wavePillEl.textContent = `SLAIN ${kills}`;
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

  function updateHeavyCharge({
    active = false,
    progress = 0,
    sunderReady = false,
    comboBoost = false,
    lowStamina = false,
    overcharged = false,
  } = {}) {
    if (!heavyChargeWidgetEl) return;
    if (!active) {
      heavyChargeWidgetEl.classList.add('hidden');
      heavyChargeWidgetEl.classList.remove('is-sunder-ready', 'is-low-stamina', 'is-overcharged');
      return;
    }
    heavyChargeWidgetEl.classList.remove('hidden');
    heavyChargeWidgetEl.classList.toggle('is-sunder-ready', Boolean(sunderReady));
    heavyChargeWidgetEl.classList.toggle('is-low-stamina', Boolean(lowStamina));
    heavyChargeWidgetEl.classList.toggle('is-overcharged', Boolean(overcharged));
    const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
    if (heavyChargeLabelEl) {
      heavyChargeLabelEl.textContent = lowStamina
        ? sunderReady
          ? 'LAST BREATH SUNDER'
          : 'STAMINA LOW'
        : overcharged
          ? 'OVERCHARGED SUNDER'
          : sunderReady
            ? 'SUNDER SLAM READY'
            : comboBoost
              ? 'COMBO HEAVY CHARGE'
              : 'CHARGING HEAVY';
    }
    if (heavyChargePctEl) heavyChargePctEl.textContent = `${pct}%`;
    if (heavyChargeFillEl) heavyChargeFillEl.style.width = `${pct}%`;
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
    const slainMatch = textStr.match(/Slain\s+(Arch-Hollow Prelate|Cinder Colossus|Hollow Cultist|Hollow Elder)\b/i);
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
    const isPriorityLog = type === 'critical' || type === 'system';
    if (!hudVfxBudget.tryConsumeLogEvent({ priority: isPriorityLog })) return;

    const entry = document.createElement('div');
    entry.className = `combat-log-entry is-${type}`;

    let fadeTimer = null;
    let removeTimer = null;
    let hovered = false;

    function cancelTimers() {
      if (fadeTimer) {
        clearTimeout(fadeTimer);
        fadeTimer = null;
      }
      if (removeTimer) {
        clearTimeout(removeTimer);
        removeTimer = null;
      }
    }
    entry._cancelTimers = cancelTimers;

    function scheduleDecay() {
      cancelTimers();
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
          cancelTimers();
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
      if (oldest) {
        oldest._cancelTimers?.();
        combatLogEl.removeChild(oldest);
      }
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

  const MAX_BLOOD_DROPS = VFX_LIMITS.maxHudBloodDrops;
  let lastBloodSplatterMs = 0;

  function triggerBloodSplatter(intensity = 1.0) {
    if (!bloodCtx || !bloodCanvas) return;
    const w = bloodCanvas.width;
    const h = bloodCanvas.height;
    bloodEdgeAlpha = Math.min(1.0, Math.max(bloodEdgeAlpha, 0.72 * intensity));

    const nowMs = performance.now();
    const canSpawnDrops =
      !(nowMs - lastBloodSplatterMs < 85 && bloodDrops.length >= 10) &&
      hudVfxBudget.tryConsumeHudEvent({ priority: true });

    if (canSpawnDrops) {
      const available = Math.max(0, MAX_BLOOD_DROPS - bloodDrops.length);
      if (available > 0) {
        lastBloodSplatterMs = nowMs;
        const loadScale = bloodDrops.length > 10 ? 0.5 : 1.0;
        const rawCount = Math.round((16 + 10 * intensity) * loadScale);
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
      }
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
  const MAX_SOUL_PARTICLES = VFX_LIMITS.maxHudSoulParticles;
  let lastSoulCollectBurstMs = 0;
  let lastSoulAbsorbUiMs = 0;
  let cachedSoulRect = null;
  let cachedSoulRectMs = 0;
  const soulOrbStampCache = new Map();
  let soulArrivalFlareStamp = null;
  let soulFxRunning = false;
  let soulFxLastTs = 0;
  let soulAbsorbTimer = null;
  let soulConsumeTimer = null;
  const tmpConsumeWorld = new THREE.Vector3();

  function getSoulMeterTargetRect(nowMs = performance.now()) {
    if (!cachedSoulRect || nowMs - cachedSoulRectMs > 120) {
      const rect = (soulTrackEl || soulContainerEl)?.getBoundingClientRect();
      if (rect && rect.width > 0) {
        cachedSoulRect = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
      }
      cachedSoulRectMs = nowMs;
    }
    return cachedSoulRect;
  }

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
    cachedSoulRect = null;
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
    const nowMs = performance.now();
    if (!isBoss && nowMs - lastSoulAbsorbUiMs < 55) return;
    lastSoulAbsorbUiMs = nowMs;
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
    const targetRect = getSoulMeterTargetRect(ts);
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
    if (!hudVfxBudget.tryConsumeHudEvent({ priority: true })) return;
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
    const room = Math.max(0, MAX_SOUL_PARTICLES - soulParticles.length);
    if (room < baseCount) {
      soulParticles.splice(0, Math.min(soulParticles.length, baseCount - room));
    }
    const count = Math.min(baseCount, Math.max(0, MAX_SOUL_PARTICLES - soulParticles.length));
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
    if (!hudVfxBudget.tryConsumeHudEvent({ priority: isBoss })) return;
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

    const targetRect = getSoulMeterTargetRect(nowMs);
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
    if (!hudVfxBudget.tryConsumeHudEvent({ priority: true })) return;

    const w = soulFxCanvas.width;
    const h = soulFxCanvas.height;
    const meterRect = getSoulMeterTargetRect();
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
    let available = Math.max(0, MAX_SOUL_PARTICLES - soulParticles.length);
    if (available < 6) {
      const needed = Math.min(6 - available, soulParticles.length);
      soulParticles.splice(0, needed);
      available = Math.max(0, MAX_SOUL_PARTICLES - soulParticles.length);
    }
    const count = Math.min(baseCount, available);
    if (count <= 0) return;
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
    const radiusPx = Math.min(cx, cy) - 8;

    // Auto-scale smoothly so both the expanding discovered boundary and outer shrouded frontier remain clear
    const viewRadius = Math.min(fullMapRadius + 6, Math.max(baseRadius * 1.44, visualRadius * 1.2));
    const scale = radiusPx / viewRadius;
    const discoveredPx = Math.min(radiusPx, visualRadius * scale);

    minimapCtx.clearRect(0, 0, w, h);

    minimapCtx.save();
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    minimapCtx.clip();

    // 1. Deep obsidian outer shroud (high contrast against bright 3D arenas)
    minimapCtx.fillStyle =
      mapId === 'highlands'
        ? 'rgba(8, 15, 13, 0.90)'
        : mapId === 'volcano'
          ? 'rgba(14, 8, 9, 0.92)'
          : 'rgba(8, 8, 12, 0.91)';
    minimapCtx.fillRect(0, 0, w, h);

    // Subtle full-world horizon ring inside the shroud
    const fullHorizonPx = fullMapRadius * scale;
    if (fullHorizonPx <= radiusPx) {
      minimapCtx.strokeStyle = 'rgba(196, 168, 120, 0.22)';
      minimapCtx.lineWidth = 1.2;
      minimapCtx.setLineDash([5, 6]);
      minimapCtx.beginPath();
      minimapCtx.arc(cx, cy, fullHorizonPx, 0, Math.PI * 2);
      minimapCtx.stroke();
      minimapCtx.setLineDash([]);
    }

    // 2. Discovered playable floor disc (tinted per map for instant orientation)
    const floorGrad = minimapCtx.createRadialGradient(cx, cy, 6, cx, cy, Math.max(10, discoveredPx));
    if (mapId === 'volcano') {
      floorGrad.addColorStop(0, 'rgba(66, 28, 32, 0.96)');
      floorGrad.addColorStop(0.68, 'rgba(92, 30, 22, 0.92)');
      floorGrad.addColorStop(1, 'rgba(164, 52, 22, 0.88)');
    } else if (mapId === 'highlands') {
      floorGrad.addColorStop(0, 'rgba(30, 56, 40, 0.96)');
      floorGrad.addColorStop(0.62, 'rgba(26, 52, 34, 0.93)');
      floorGrad.addColorStop(1, 'rgba(18, 38, 24, 0.90)');
    } else {
      floorGrad.addColorStop(0, 'rgba(36, 32, 42, 0.96)');
      floorGrad.addColorStop(0.62, 'rgba(24, 23, 30, 0.94)');
      floorGrad.addColorStop(1, 'rgba(16, 18, 24, 0.92)');
    }
    minimapCtx.fillStyle = floorGrad;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx, 0, Math.PI * 2);
    minimapCtx.fill();

    // 3. Astrolabe cardinal crosshairs & concentric range rings
    minimapCtx.strokeStyle = 'rgba(218, 178, 108, 0.14)';
    minimapCtx.lineWidth = 1;
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx - radiusPx, cy);
    minimapCtx.lineTo(cx + radiusPx, cy);
    minimapCtx.moveTo(cx, cy - radiusPx);
    minimapCtx.lineTo(cx, cy + radiusPx);
    minimapCtx.stroke();

    // Diagonal faint bearing hairlines
    const diagSpan = radiusPx * Math.SQRT1_2;
    minimapCtx.strokeStyle = 'rgba(218, 178, 108, 0.07)';
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx - diagSpan, cy - diagSpan);
    minimapCtx.lineTo(cx + diagSpan, cy + diagSpan);
    minimapCtx.moveTo(cx + diagSpan, cy - diagSpan);
    minimapCtx.lineTo(cx - diagSpan, cy + diagSpan);
    minimapCtx.stroke();

    // Inner combat ring reference
    minimapCtx.strokeStyle = 'rgba(220, 184, 118, 0.18)';
    minimapCtx.lineWidth = 1.1;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, 15.5 * scale, 0, Math.PI * 2);
    minimapCtx.stroke();

    const maxRings = Math.max(1, wave);
    for (let rIdx = 1; rIdx < maxRings; rIdx++) {
      const wr = (baseRadius + (rIdx - 1) * radiusStep) * scale;
      if (wr < discoveredPx - 1) {
        minimapCtx.strokeStyle = 'rgba(208, 162, 88, 0.28)';
        minimapCtx.lineWidth = 1.1;
        minimapCtx.setLineDash([4, 5]);
        minimapCtx.beginPath();
        minimapCtx.arc(cx, cy, wr, 0, Math.PI * 2);
        minimapCtx.stroke();
        minimapCtx.setLineDash([]);
      }
    }

    // 8 radial causeway lines in expanded rings
    if (visualRadius > baseRadius + 0.5) {
      minimapCtx.strokeStyle = 'rgba(224, 206, 176, 0.18)';
      minimapCtx.lineWidth = 2.6;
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

    // 4. Discovered Arena Obstacles (beveled stone pillars, canopy trees, glowing braziers/monoliths)
    for (const obs of obstacles) {
      if (obs.kind === 'bonfire') continue;
      if (Math.hypot(obs.x, obs.z) > visualRadius + 1.0) continue;
      const ox = cx - obs.x * scale;
      const oy = cy - obs.z * scale;
      const r = Math.max(2.6, Math.min(5.8, obs.radius * scale));

      if (obs.kind === 'tree') {
        minimapCtx.fillStyle = 'rgba(18, 42, 24, 0.85)';
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r * 1.32, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.fillStyle = 'rgba(76, 176, 98, 0.88)';
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r * 1.05, 0, Math.PI * 2);
        minimapCtx.fill();
      } else if (obs.kind === 'monolith' || obs.kind === 'brazier') {
        const isBrazier = obs.kind === 'brazier';
        minimapCtx.fillStyle = isBrazier ? 'rgba(255, 168, 66, 0.94)' : 'rgba(96, 224, 248, 0.92)';
        minimapCtx.strokeStyle = 'rgba(12, 10, 14, 0.9)';
        minimapCtx.lineWidth = 1.4;
        minimapCtx.beginPath();
        minimapCtx.arc(ox, oy, r, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.stroke();
      } else {
        const side = r * 1.85;
        minimapCtx.fillStyle = 'rgba(196, 184, 164, 0.78)';
        minimapCtx.strokeStyle = 'rgba(14, 12, 16, 0.92)';
        minimapCtx.lineWidth = 1.4;
        minimapCtx.fillRect(ox - side * 0.5, oy - side * 0.5, side, side);
        minimapCtx.strokeRect(ox - side * 0.5, oy - side * 0.5, side, side);
      }
    }

    // 5. Hazard Zones (Burning Embers & Spike Traps)
    for (const hz of hazards) {
      if (hz.ringRef && hz.ringRef.riseProgress < 0.45) continue;
      const hx = cx - hz.x * scale;
      const hy = cy - hz.z * scale;
      const hr = Math.max(4.0, hz.radius * scale);

      if (hz.type === 'embers') {
        minimapCtx.fillStyle = 'rgba(255, 112, 32, 0.34)';
        minimapCtx.strokeStyle = 'rgba(255, 174, 78, 0.94)';
        minimapCtx.lineWidth = 1.6;
        minimapCtx.setLineDash([3, 2.5]);
        minimapCtx.beginPath();
        minimapCtx.arc(hx, hy, hr, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.stroke();
        minimapCtx.setLineDash([]);
      } else {
        minimapCtx.fillStyle = 'rgba(220, 44, 58, 0.48)';
        minimapCtx.strokeStyle = 'rgba(255, 118, 126, 0.95)';
        minimapCtx.lineWidth = 1.5;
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
      Math.max(2, discoveredPx - 7),
      cx,
      cy,
      discoveredPx + 6
    );
    frontierGlow.addColorStop(0, 'rgba(232, 174, 86, 0)');
    frontierGlow.addColorStop(0.55, 'rgba(232, 174, 86, 0.42)');
    frontierGlow.addColorStop(1, 'rgba(232, 174, 86, 0)');
    minimapCtx.fillStyle = frontierGlow;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx + 6, 0, Math.PI * 2);
    minimapCtx.fill();

    minimapCtx.strokeStyle = 'rgba(240, 194, 108, 0.94)';
    minimapCtx.lineWidth = 2.4;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, discoveredPx, 0, Math.PI * 2);
    minimapCtx.stroke();

    // 7. Central Bonfire Safe Area Ward & North Citadel Sanctuary Ward
    if (bonfirePos) {
      const bx = cx - bonfirePos.x * scale;
      const by = cy - bonfirePos.z * scale;
      const safeR = Math.max(6, safeAreaRadius * scale);
      minimapCtx.fillStyle = 'rgba(64, 214, 152, 0.16)';
      minimapCtx.strokeStyle = 'rgba(104, 245, 186, 0.85)';
      minimapCtx.lineWidth = 1.6;
      minimapCtx.beginPath();
      minimapCtx.arc(bx, by, safeR, 0, Math.PI * 2);
      minimapCtx.fill();
      minimapCtx.stroke();

      // Warm pulsing bonfire flame silhouette
      const flamePulse = 1 + Math.sin(elapsed * 6.2) * 0.12;
      minimapCtx.save();
      minimapCtx.translate(bx, by);
      minimapCtx.scale(flamePulse, flamePulse);
      minimapCtx.shadowColor = 'rgba(255, 168, 52, 0.95)';
      minimapCtx.shadowBlur = 9;
      minimapCtx.fillStyle = '#ff9c38';
      minimapCtx.strokeStyle = '#1b0d06';
      minimapCtx.lineWidth = 1.2;
      minimapCtx.beginPath();
      minimapCtx.moveTo(0, -7.2);
      minimapCtx.quadraticCurveTo(6.0, -1.2, 4.4, 3.8);
      minimapCtx.quadraticCurveTo(0, 7.0, -4.4, 3.8);
      minimapCtx.quadraticCurveTo(-6.0, -1.2, 0, -7.2);
      minimapCtx.closePath();
      minimapCtx.fill();
      minimapCtx.stroke();
      minimapCtx.shadowBlur = 0;
      minimapCtx.fillStyle = '#fff0a8';
      minimapCtx.beginPath();
      minimapCtx.moveTo(0, -3.2);
      minimapCtx.quadraticCurveTo(2.4, 0.2, 1.8, 2.8);
      minimapCtx.quadraticCurveTo(0, 4.1, -1.8, 2.8);
      minimapCtx.quadraticCurveTo(-2.4, 0.2, 0, -3.2);
      minimapCtx.closePath();
      minimapCtx.fill();
      minimapCtx.restore();
    }

    if (sanctuaryPos) {
      const sx = cx - sanctuaryPos.x * scale;
      const sy = cy - sanctuaryPos.z * scale;
      const sr = Math.max(6, sanctuaryRadius * scale);
      minimapCtx.fillStyle = 'rgba(244, 189, 92, 0.12)';
      minimapCtx.strokeStyle = 'rgba(244, 198, 108, 0.80)';
      minimapCtx.lineWidth = 1.4;
      minimapCtx.setLineDash([4, 3]);
      minimapCtx.beginPath();
      minimapCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      minimapCtx.fill();
      minimapCtx.stroke();
      minimapCtx.setLineDash([]);
    }

    if (Array.isArray(npcs) && npcs.length > 0) {
      for (const npc of npcs) {
        const nx = cx - npc.x * scale;
        const ny = cy - npc.z * scale;
        const npcColor =
          npc.id === 'vespera' ? '#6ef2ff' : npc.id === 'torin' ? '#ff9d4a' : '#ffdf78';
        minimapCtx.save();
        minimapCtx.fillStyle = npcColor;
        minimapCtx.strokeStyle = 'rgba(10, 8, 12, 0.96)';
        minimapCtx.lineWidth = 1.8;
        minimapCtx.beginPath();
        minimapCtx.moveTo(nx, ny - 4.8);
        minimapCtx.lineTo(nx + 4.4, ny);
        minimapCtx.lineTo(nx, ny + 4.8);
        minimapCtx.lineTo(nx - 4.4, ny);
        minimapCtx.closePath();
        minimapCtx.fill();
        minimapCtx.stroke();
        minimapCtx.fillStyle = '#fffdf5';
        minimapCtx.beginPath();
        minimapCtx.arc(nx, ny, 1.3, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.restore();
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
        minimapCtx.lineWidth = 2.6;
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
        minimapCtx.lineWidth = 7;
        minimapCtx.beginPath();
        minimapCtx.moveTo(ex, ey);
        minimapCtx.lineTo(px, py);
        minimapCtx.stroke();

        // Crisp glowing core path
        minimapCtx.shadowBlur = 7;
        minimapCtx.strokeStyle = pathGrad;
        minimapCtx.lineWidth = 2.6;
        minimapCtx.beginPath();
        minimapCtx.moveTo(ex, ey);
        minimapCtx.lineTo(px, py);
        minimapCtx.stroke();

        // Flowing directional energy stream scrolling from player -> death location
        minimapCtx.shadowBlur = 4;
        minimapCtx.strokeStyle = 'rgba(220, 254, 255, 0.9)';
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
          minimapCtx.arc(mx, my, 2.1, 0, Math.PI * 2);
          minimapCtx.fill();
        }
        minimapCtx.restore();
      }

      // Glowing Death Beacon & Backed Distance Pill (clamped inside rim if outside zoom range)
      const relEx = ex - cx;
      const relEy = ey - cy;
      const centerDist = Math.hypot(relEx, relEy);
      const maxBeaconR = radiusPx - 14;
      const isOffRim = centerDist > maxBeaconR;
      const bxDraw = isOffRim ? cx + (relEx / centerDist) * maxBeaconR : ex;
      const byDraw = isOffRim ? cy + (relEy / centerDist) * maxBeaconR : ey;

      const pulse = 6.2 + Math.sin(elapsed * 5) * 1.8;
      minimapCtx.save();
      minimapCtx.shadowColor = 'rgba(98, 238, 255, 0.95)';
      minimapCtx.shadowBlur = 10;
      minimapCtx.strokeStyle = 'rgba(116, 240, 255, 0.92)';
      minimapCtx.lineWidth = 1.9;
      minimapCtx.beginPath();
      minimapCtx.arc(bxDraw, byDraw, pulse, 0, Math.PI * 2);
      minimapCtx.stroke();

      minimapCtx.fillStyle = '#d4fcff';
      minimapCtx.strokeStyle = '#07222b';
      minimapCtx.lineWidth = 1.4;
      minimapCtx.beginPath();
      minimapCtx.moveTo(bxDraw, byDraw - 5.2);
      minimapCtx.lineTo(bxDraw + 4.4, byDraw);
      minimapCtx.lineTo(bxDraw, byDraw + 5.2);
      minimapCtx.lineTo(bxDraw - 4.4, byDraw);
      minimapCtx.closePath();
      minimapCtx.fill();
      minimapCtx.stroke();
      minimapCtx.shadowBlur = 0;

      if (worldDist >= 3.5) {
        const distLabel = `${Math.round(worldDist)}m`;
        minimapCtx.font = 'bold 10.5px "JetBrains Mono", monospace';
        minimapCtx.textAlign = 'center';
        minimapCtx.textBaseline = 'middle';
        const pillW = minimapCtx.measureText(distLabel).width + 10;
        const pillH = 15;
        const labelY = byDraw < cy - radiusPx * 0.56 ? byDraw + pulse + 12 : byDraw - pulse - 11;
        const clampedX = Math.max(cx - radiusPx + pillW * 0.65, Math.min(cx + radiusPx - pillW * 0.65, bxDraw));
        minimapCtx.fillStyle = 'rgba(6, 16, 24, 0.92)';
        minimapCtx.strokeStyle = 'rgba(110, 232, 255, 0.72)';
        minimapCtx.lineWidth = 1.2;
        minimapCtx.fillRect(clampedX - pillW * 0.5, labelY - pillH * 0.5, pillW, pillH);
        minimapCtx.strokeRect(clampedX - pillW * 0.5, labelY - pillH * 0.5, pillW, pillH);
        minimapCtx.fillStyle = '#c8faff';
        minimapCtx.fillText(distLabel, clampedX, labelY + 0.5);
      }
      minimapCtx.restore();
    } else if (activeSoulEchoTrailKey !== null) {
      activeSoulEchoTrailKey = null;
      soulEchoReturnBreadcrumbs.length = 0;
    }

    // 9. Alive Enemies (high-contrast dark-rimmed crimson pips + crowned boss diamond)
    for (const enemy of enemies) {
      if (!enemy || enemy.state === 'dead') continue;
      const ex = cx - enemy.root.position.x * scale;
      const ey = cy - enemy.root.position.z * scale;
      if (enemy.isBoss) {
        const bossPulse = 7.4 + Math.sin(elapsed * 4.5) * 1.1;
        minimapCtx.save();
        minimapCtx.strokeStyle = 'rgba(255, 212, 108, 0.52)';
        minimapCtx.lineWidth = 1.5;
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, bossPulse, 0, Math.PI * 2);
        minimapCtx.stroke();

        minimapCtx.fillStyle = '#e82236';
        minimapCtx.strokeStyle = '#ffe58d';
        minimapCtx.lineWidth = 2.1;
        minimapCtx.beginPath();
        minimapCtx.moveTo(ex, ey - 7.6);
        minimapCtx.lineTo(ex + 6.8, ey);
        minimapCtx.lineTo(ex, ey + 7.6);
        minimapCtx.lineTo(ex - 6.8, ey);
        minimapCtx.closePath();
        minimapCtx.fill();
        minimapCtx.stroke();

        minimapCtx.fillStyle = '#fff1b8';
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, 2.0, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.restore();
      } else {
        minimapCtx.fillStyle = '#f23c4c';
        minimapCtx.strokeStyle = 'rgba(14, 8, 10, 0.96)';
        minimapCtx.lineWidth = 1.8;
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, 4.3, 0, Math.PI * 2);
        minimapCtx.fill();
        minimapCtx.stroke();

        minimapCtx.fillStyle = '#ff9ea6';
        minimapCtx.beginPath();
        minimapCtx.arc(ex - 0.8, ey - 0.8, 1.25, 0, Math.PI * 2);
        minimapCtx.fill();
      }
    }

    // 10. Player Position, Camera Look Cone & Facing Chevron
    const camAngle = Math.atan2(Math.sin(camYaw), -Math.cos(camYaw));
    minimapCtx.save();
    minimapCtx.translate(px, py);
    minimapCtx.rotate(camAngle);
    const fovGrad = minimapCtx.createRadialGradient(0, 0, 2, 0, 0, 44);
    fovGrad.addColorStop(0, 'rgba(255, 232, 168, 0.34)');
    fovGrad.addColorStop(0.65, 'rgba(255, 214, 132, 0.12)');
    fovGrad.addColorStop(1, 'rgba(255, 214, 132, 0)');
    minimapCtx.fillStyle = fovGrad;
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, 0);
    minimapCtx.arc(0, 0, 44, -Math.PI * 0.5 - 0.44, -Math.PI * 0.5 + 0.44);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.restore();

    // Player directional chevron
    minimapCtx.save();
    minimapCtx.translate(px, py);
    minimapCtx.rotate(-playerYaw);
    minimapCtx.fillStyle = '#fff6dc';
    minimapCtx.strokeStyle = '#120c08';
    minimapCtx.lineWidth = 2.4;
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, -8.8);
    minimapCtx.lineTo(6.4, 6.2);
    minimapCtx.lineTo(0, 2.8);
    minimapCtx.lineTo(-6.4, 6.2);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.stroke();
    minimapCtx.restore();

    // 11. Subtle inner glass vignette so the bezel feels recessed
    const vignette = minimapCtx.createRadialGradient(cx, cy, radiusPx * 0.62, cx, cy, radiusPx);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.46)');
    minimapCtx.fillStyle = vignette;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    minimapCtx.fill();

    minimapCtx.restore();

    // 12. 32 Graduated Brass Astrolabe Bezel Ticks (major 90°, medium 45°, minor 11.25°)
    for (let t = 0; t < 32; t++) {
      const ta = (t / 32) * Math.PI * 2;
      const isMajor = t % 8 === 0;
      const isMed = !isMajor && t % 4 === 0;
      const len = isMajor ? 8 : isMed ? 5.5 : 3.2;
      minimapCtx.strokeStyle = isMajor
        ? 'rgba(252, 224, 150, 0.85)'
        : isMed
          ? 'rgba(218, 174, 96, 0.58)'
          : 'rgba(201, 147, 62, 0.34)';
      minimapCtx.lineWidth = isMajor ? 2.0 : isMed ? 1.5 : 1.0;
      minimapCtx.beginPath();
      minimapCtx.moveTo(cx + Math.cos(ta) * (radiusPx - len), cy + Math.sin(ta) * (radiusPx - len));
      minimapCtx.lineTo(cx + Math.cos(ta) * radiusPx, cy + Math.sin(ta) * radiusPx);
      minimapCtx.stroke();
    }

    // Crisp inner gold bezel ring stroke
    minimapCtx.strokeStyle = 'rgba(220, 176, 98, 0.65)';
    minimapCtx.lineWidth = 1.6;
    minimapCtx.beginPath();
    minimapCtx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    minimapCtx.stroke();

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
    updateHeavyCharge,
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
    getVfxStats: () => ({
      ...hudVfxBudget.getStats(),
      hudSoulParticles: soulParticles.length,
      hudBloodDrops: bloodDrops.length,
    }),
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
    setPlayerMenuVisible,
    isPlayerMenuOpen,
    getActivePlayerMenuTab,
    renderPlayerMenu,
    setSettingsModalVisible,
    isSettingsModalOpen,
    syncSettingsUi,
    setGamepadState,
    showAchievementToast,
    dismissOnboardingTip,
    syncModalAccessibilityState,
    getTopActiveModalEl,
  };
}
