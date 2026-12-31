const DEFAULT_TIPS = [
  'Raise your shield right before impact for a crisp Parry and massive stagger.',
  'Heavy Combo Strikes (3–5) that slay enemies trigger Soul Shatter (+75% Soul rate for 10s).',
  'The bonfire ward protects you from attacks. In Waves, returning after dealing damage resets the current wave.',
  'Visit the North Citadel Sanctuary to buy gear, enchant runes, gamble prefixes, or merge blades.',
  'Switch between Ash Citadel, Highland Wilds and Caldera Depths in Game Settings.',
  'In the 3D Model Editor, use Match Attached / Rig to align custom character orientation and scale.',
];

function nextPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createLoadingScreen() {
  const overlayEl = document.getElementById('loading-screen-overlay');
  const cardEl = document.getElementById('loading-screen-card');
  const eyebrowEl = document.getElementById('loading-screen-eyebrow');
  const titleEl = document.getElementById('loading-screen-title');
  const statusEl = document.getElementById('loading-screen-status');
  const pctEl = document.getElementById('loading-screen-pct');
  const barFillEl = document.getElementById('loading-screen-bar-fill');
  const barTrackEl = overlayEl?.querySelector('.loading-bar-track');
  const tipEl = document.getElementById('loading-screen-tip');

  let activeDepth = 0;
  let hideTimer = null;
  let tipCursor = Math.floor(Math.random() * DEFAULT_TIPS.length);

  function setTheme(theme = 'gold') {
    if (!cardEl) return;
    cardEl.classList.remove('theme-gold', 'theme-emerald', 'theme-cyan');
    if (theme === 'emerald') cardEl.classList.add('theme-emerald');
    else if (theme === 'cyan') cardEl.classList.add('theme-cyan');
    else cardEl.classList.add('theme-gold');
  }

  function update({ eyebrow, title, status, progress, tip, theme } = {}) {
    if (theme) setTheme(theme);
    if (eyebrowEl && eyebrow !== undefined) eyebrowEl.textContent = eyebrow;
    if (titleEl && title !== undefined) titleEl.textContent = title;
    if (statusEl && status !== undefined) statusEl.textContent = status;
    if (tipEl && tip !== undefined) tipEl.textContent = tip;

    if (progress === null) {
      barTrackEl?.classList.add('is-indeterminate');
      if (barFillEl) barFillEl.style.transform = '';
      if (pctEl) pctEl.textContent = '...';
    } else if (typeof progress === 'number' && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(100, Math.round(progress)));
      barTrackEl?.classList.remove('is-indeterminate');
      if (barFillEl) barFillEl.style.transform = `scaleX(${clamped / 100})`;
      if (pctEl) pctEl.textContent = `${clamped}%`;
    }
  }

  function show(options = {}) {
    if (!overlayEl) return;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }

    const pickedTip = options.tip || DEFAULT_TIPS[tipCursor % DEFAULT_TIPS.length];
    tipCursor += 1;

    update({
      eyebrow: options.eyebrow || 'LOADING',
      title: options.title || 'PREPARING REALM',
      status: options.status || 'Initializing scene & shaders...',
      progress: options.progress !== undefined ? options.progress : null,
      tip: pickedTip,
      theme: options.theme || 'gold',
    });

    overlayEl.classList.remove('hidden', 'is-leaving');
    overlayEl.setAttribute('aria-hidden', 'false');
  }

  function hide(immediate = false) {
    if (!overlayEl) return;
    if (immediate) {
      overlayEl.classList.add('hidden');
      overlayEl.classList.remove('is-leaving');
      overlayEl.setAttribute('aria-hidden', 'true');
      return;
    }
    overlayEl.classList.add('is-leaving');
    overlayEl.setAttribute('aria-hidden', 'true');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (activeDepth <= 0) {
        overlayEl.classList.add('hidden');
        overlayEl.classList.remove('is-leaving');
      }
      hideTimer = null;
    }, 220);
  }

  async function runTask(options = {}, taskFn) {
    activeDepth += 1;
    const isOuter = activeDepth === 1;
    const minDurationMs = Math.max(0, Number(options.minDurationMs ?? 320));
    const startedAt = performance.now();

    if (isOuter) {
      show(options);
      await nextPaint();
    } else {
      update({
        eyebrow: options.eyebrow,
        title: options.title,
        status: options.status,
        progress: options.progress,
        theme: options.theme,
      });
    }

    try {
      const result = await taskFn((patch) => update(patch));
      if (isOuter) {
        update({ progress: 100 });
        const elapsed = performance.now() - startedAt;
        if (elapsed < minDurationMs) {
          await waitMs(minDurationMs - elapsed);
        }
      }
      return result;
    } finally {
      activeDepth = Math.max(0, activeDepth - 1);
      if (activeDepth === 0) {
        hide(false);
      }
    }
  }

  return {
    show,
    update,
    hide,
    runTask,
    isVisible: () => Boolean(overlayEl && !overlayEl.classList.contains('hidden')),
  };
}
