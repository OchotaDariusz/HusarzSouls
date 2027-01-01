const RECORDS_STORAGE_KEY = 'husar_souls_records_v1';
const MAX_RUN_HISTORY = 15;

export const ACHIEVEMENT_DEFINITIONS = [
  {
    id: 'first_blood',
    title: 'First Blood',
    description: 'Slay your first enemy in live combat.',
    target: 1,
    metric: 'totalKills',
    tier: 'bronze',
  },
  {
    id: 'wave_breaker',
    title: 'Wave Breaker',
    description: 'Clear Wave 1 and advance to Wave 2.',
    target: 2,
    metric: 'bestWave',
    tier: 'bronze',
  },
  {
    id: 'iron_ward',
    title: 'Iron Ward',
    description: 'Land 5 timed shield parries.',
    target: 5,
    metric: 'totalParries',
    tier: 'silver',
  },
  {
    id: 'prelate_slayer',
    title: 'Prelate Slayer',
    description: 'Defeat the Arch-Hollow Prelate boss.',
    target: 1,
    metric: 'totalPrelateKills',
    tier: 'gold',
  },
  {
    id: 'legion_bane',
    title: 'Legion Bane',
    description: 'Slay 25 Hollows across all runs.',
    target: 25,
    metric: 'totalKills',
    tier: 'silver',
  },
  {
    id: 'ash_survivor',
    title: 'Ash Survivor',
    description: 'Survive until Wave 4 in a single run.',
    target: 4,
    metric: 'bestWave',
    tier: 'gold',
  },
  {
    id: 'master_parrier',
    title: 'Master Duelist',
    description: 'Land 20 timed shield parries.',
    target: 20,
    metric: 'totalParries',
    tier: 'gold',
  },
  {
    id: 'century_of_ash',
    title: 'Century of Ash',
    description: 'Slay 100 Hollows across all runs.',
    target: 100,
    metric: 'totalKills',
    tier: 'mythic',
  },
];

function createDefaultState() {
  return {
    totals: {
      runs: 0,
      totalKills: 0,
      totalBossKills: 0,
      totalPrelateKills: 0,
      totalParries: 0,
      totalWavesCleared: 0,
      totalSkillsUsed: 0,
      totalPlayTimeSec: 0,
    },
    records: {
      bestWave: 1,
      bestRunKills: 0,
      bestRunParries: 0,
      longestRunSec: 0,
      fastestWave1Sec: null,
      bestWaveMap: 'citadel',
    },
    unlocked: {},
    runs: [],
  };
}

function finiteNumber(value, fallback = 0) {
  if (typeof value !== 'number' && typeof value !== 'string') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizePositiveInt(value, fallback = 0) {
  const num = Math.floor(finiteNumber(value, fallback));
  return Number.isSafeInteger(num) && num >= 0 ? num : fallback;
}

/** Keep valid legacy entries, in newest-first order, even if a neighbouring entry is corrupt. */
export function normalizeDeathHistory(raw, limit) {
  if (!Array.isArray(raw)) return [];
  const history = [];
  for (const entry of raw) {
    if (history.length >= limit) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    history.push({
      mode: entry.mode === 'open' ? 'open' : 'waves',
      wave: Math.max(1, normalizePositiveInt(entry.wave, 1)),
      kills: normalizePositiveInt(entry.kills),
      cause: typeof entry.cause === 'string' && entry.cause ? entry.cause : 'Hollow Cultist',
      timestamp: normalizePositiveInt(entry.timestamp),
    });
  }
  return history;
}

/** Read the persisted echo before using its coordinates or restoring a wave. */
export function normalizeSoulEcho(raw) {
  if (raw?.active !== true) return null;
  return {
    active: true,
    x: finiteNumber(raw.x),
    z: finiteNumber(raw.z),
    yaw: finiteNumber(raw.yaw),
    wave: Math.max(1, normalizePositiveInt(raw.wave, 1)),
    kills: normalizePositiveInt(raw.kills),
    soul: normalizePositiveInt(raw.soul),
  };
}

function normalizeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;

  const t = raw.totals || {};
  base.totals.runs = normalizePositiveInt(t.runs);
  base.totals.totalKills = normalizePositiveInt(t.totalKills);
  base.totals.totalBossKills = normalizePositiveInt(t.totalBossKills);
  base.totals.totalParries = normalizePositiveInt(t.totalParries);
  base.totals.totalWavesCleared = normalizePositiveInt(t.totalWavesCleared);
  base.totals.totalSkillsUsed = normalizePositiveInt(t.totalSkillsUsed);
  base.totals.totalPlayTimeSec = Math.max(0, finiteNumber(t.totalPlayTimeSec));

  const r = raw.records || {};
  base.records.bestWave = Math.max(1, normalizePositiveInt(r.bestWave, 1));
  base.records.bestRunKills = normalizePositiveInt(r.bestRunKills);
  base.records.bestRunParries = normalizePositiveInt(r.bestRunParries);
  base.records.longestRunSec = Math.max(0, finiteNumber(r.longestRunSec));
  base.records.fastestWave1Sec =
    Number.isFinite(Number(r.fastestWave1Sec)) && Number(r.fastestWave1Sec) > 0
      ? Number(r.fastestWave1Sec)
      : null;
  base.records.bestWaveMap =
    typeof r.bestWaveMap === 'string' && r.bestWaveMap ? r.bestWaveMap : 'citadel';

  if (raw.unlocked && typeof raw.unlocked === 'object') {
    for (const def of ACHIEVEMENT_DEFINITIONS) {
      const ts = Number(raw.unlocked[def.id]);
      if (Number.isFinite(ts) && ts > 0) {
        base.unlocked[def.id] = ts;
      }
    }
  }

  // Legacy saves recorded a single boss counter. Preserve awarded achievements
  // without guessing that every historical boss was a Prelate.
  base.totals.totalPrelateKills = normalizePositiveInt(t.totalPrelateKills, base.unlocked.prelate_slayer ? 1 : 0);

  if (Array.isArray(raw.runs)) {
    base.runs = raw.runs
      .filter((entry) => entry && typeof entry === 'object')
      .slice(0, MAX_RUN_HISTORY)
      .map((entry) => ({
        timestamp: normalizePositiveInt(entry.timestamp, Date.now()),
        mode: entry.mode === 'open' ? 'open' : 'waves',
        mapId: typeof entry.mapId === 'string' && entry.mapId ? entry.mapId : 'citadel',
        wave: Math.max(1, normalizePositiveInt(entry.wave, 1)),
        kills: normalizePositiveInt(entry.kills),
        bossKills: normalizePositiveInt(entry.bossKills),
        parries: normalizePositiveInt(entry.parries),
        durationSec: Math.max(0, finiteNumber(entry.durationSec)),
        cause: typeof entry.cause === 'string' && entry.cause ? entry.cause : 'Hollow Cultist',
      }));
  }

  return base;
}

export function formatRunDuration(seconds) {
  const safe = Math.max(0, Math.floor(finiteNumber(seconds)));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function createRunRecords({ storage = null, now = () => Date.now() } = {}) {
  // Access to the storage property itself can throw for a sandboxed origin.
  let resolvedStorage = storage;
  if (!resolvedStorage) {
    try { resolvedStorage = globalThis.localStorage; } catch { /* Session only */ }
  }

  function load() {
    if (!resolvedStorage) return createDefaultState();
    try {
      const raw = resolvedStorage.getItem(RECORDS_STORAGE_KEY);
      if (!raw) return createDefaultState();
      return normalizeState(JSON.parse(raw));
    } catch (_err) {
      return createDefaultState();
    }
  }

  function save() {
    if (!resolvedStorage) return;
    try {
      resolvedStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore quota / privacy mode storage errors
    }
  }

  const state = load();
  const activeRun = {
    mode: 'waves',
    startedAtMs: 0,
    durationSec: 0,
    kills: 0,
    bossKills: 0,
    parries: 0,
    wave: 1,
    mapId: 'citadel',
  };

  function getMetricValue(metric) {
    switch (metric) {
      case 'totalKills':
        return state.totals.totalKills;
      case 'totalPrelateKills':
        return state.totals.totalPrelateKills;
      case 'totalParries':
        return state.totals.totalParries;
      case 'bestWave':
        return state.records.bestWave;
      default:
        return 0;
    }
  }

  function evaluateAchievements() {
    const newlyUnlocked = [];
    for (const def of ACHIEVEMENT_DEFINITIONS) {
      if (state.unlocked[def.id]) continue;
      if (getMetricValue(def.metric) >= def.target) {
        const unlockedAt = now();
        state.unlocked[def.id] = unlockedAt;
        newlyUnlocked.push({ ...def, unlockedAt });
      }
    }
    return newlyUnlocked;
  }

  function startRun({ mapId = 'citadel', wave = 1, mode = 'waves' } = {}) {
    activeRun.mode = mode;
    activeRun.startedAtMs = now();
    activeRun.durationSec = 0;
    activeRun.kills = 0;
    activeRun.bossKills = 0;
    activeRun.parries = 0;
    activeRun.wave = Math.max(1, normalizePositiveInt(wave, 1));
    activeRun.mapId = mapId || 'citadel';
  }

  function tickRun(dt, { mapId = null, wave = null } = {}) {
    const safeDt = Math.max(0, Math.min(2.0, Number(dt) || 0));
    activeRun.durationSec += safeDt;
    state.totals.totalPlayTimeSec += safeDt;
    if (mapId) activeRun.mapId = mapId;
    if (activeRun.mode !== 'open' && wave != null) {
      activeRun.wave = Math.max(1, normalizePositiveInt(wave, activeRun.wave));
    }
  }

  // 'boss' is the original Prelate asset key and the default for legacy callers.
  function recordKill({ isBoss = false, assetKey = 'boss', wave = null, mapId = null } = {}) {
    state.totals.totalKills += 1;
    activeRun.kills += 1;
    if (isBoss) {
      state.totals.totalBossKills += 1;
      if (assetKey === 'boss') state.totals.totalPrelateKills += 1;
      activeRun.bossKills += 1;
    }
    if (activeRun.mode !== 'open' && wave != null) {
      const w = Math.max(1, normalizePositiveInt(wave, activeRun.wave));
      activeRun.wave = Math.max(activeRun.wave, w);
      if (w > state.records.bestWave) {
        state.records.bestWave = w;
        state.records.bestWaveMap = mapId || activeRun.mapId || 'citadel';
      }
    }
    if (activeRun.kills > state.records.bestRunKills) {
      state.records.bestRunKills = activeRun.kills;
    }
    const unlocked = evaluateAchievements();
    save();
    return unlocked;
  }

  function recordParry({ wave = null } = {}) {
    state.totals.totalParries += 1;
    activeRun.parries += 1;
    if (activeRun.mode !== 'open' && wave != null) {
      activeRun.wave = Math.max(activeRun.wave, Math.max(1, normalizePositiveInt(wave, 1)));
    }
    if (activeRun.parries > state.records.bestRunParries) {
      state.records.bestRunParries = activeRun.parries;
    }
    const unlocked = evaluateAchievements();
    save();
    return unlocked;
  }

  function recordSkillUsed() {
    state.totals.totalSkillsUsed += 1;
    save();
  }

  function recordWaveReached(wave, mapId) {
    if (activeRun.mode === 'open') return [];
    const reached = Math.max(1, normalizePositiveInt(wave, activeRun.wave));
    activeRun.wave = Math.max(activeRun.wave, reached);
    activeRun.mapId = mapId || activeRun.mapId;
    if (reached <= state.records.bestWave) return [];
    state.records.bestWave = reached;
    state.records.bestWaveMap = activeRun.mapId;
    const unlocked = evaluateAchievements();
    save();
    return unlocked;
  }

  function recordWaveCleared({ clearedWave = 1, nextWave = clearedWave, mapId = 'citadel', waveDurationSec = null } = {}) {
    if (activeRun.mode === 'open') return [];
    state.totals.totalWavesCleared += 1;
    const nw = Math.max(1, normalizePositiveInt(nextWave, clearedWave));
    activeRun.wave = Math.max(activeRun.wave, nw);
    activeRun.mapId = mapId || activeRun.mapId;
    if (nw > state.records.bestWave) {
      state.records.bestWave = nw;
      state.records.bestWaveMap = mapId || activeRun.mapId || 'citadel';
    }
    if (clearedWave === 1 && Number.isFinite(waveDurationSec) && waveDurationSec > 0) {
      if (state.records.fastestWave1Sec === null || waveDurationSec < state.records.fastestWave1Sec) {
        state.records.fastestWave1Sec = Number(waveDurationSec.toFixed(1));
      }
    }
    const unlocked = evaluateAchievements();
    save();
    return unlocked;
  }

  function recordRunEnd({
    wave = null,
    kills = null,
    cause = 'Hollow Cultist',
    mapId = null,
    durationSec = null,
  } = {}) {
    const finalWave = Math.max(1, normalizePositiveInt(wave ?? activeRun.wave, 1));
    const finalKills = normalizePositiveInt(kills ?? activeRun.kills, 0);
    const finalDuration =
      durationSec != null && Number.isFinite(Number(durationSec))
        ? Math.max(0, Number(durationSec))
        : activeRun.durationSec;
    const finalMap = mapId || activeRun.mapId || 'citadel';

    state.totals.runs += 1;
    if (activeRun.mode !== 'open' && finalWave > state.records.bestWave) {
      state.records.bestWave = finalWave;
      state.records.bestWaveMap = finalMap;
    }
    if (finalKills > state.records.bestRunKills) {
      state.records.bestRunKills = finalKills;
    }
    if (activeRun.parries > state.records.bestRunParries) {
      state.records.bestRunParries = activeRun.parries;
    }
    if (finalDuration > state.records.longestRunSec) {
      state.records.longestRunSec = Number(finalDuration.toFixed(1));
    }

    state.runs.unshift({
      timestamp: now(),
      mode: activeRun.mode,
      mapId: finalMap,
      wave: finalWave,
      kills: finalKills,
      bossKills: activeRun.bossKills,
      parries: activeRun.parries,
      durationSec: Number(finalDuration.toFixed(1)),
      cause: String(cause || 'Hollow Cultist'),
    });
    if (state.runs.length > MAX_RUN_HISTORY) {
      state.runs.length = MAX_RUN_HISTORY;
    }

    const unlocked = evaluateAchievements();
    save();
    return unlocked;
  }

  function getSnapshot({ currentRun = null } = {}) {
    const achievements = ACHIEVEMENT_DEFINITIONS.map((def) => {
      const value = getMetricValue(def.metric);
      const unlockedAt = state.unlocked[def.id] || null;
      return {
        ...def,
        progress: Math.min(def.target, value),
        rawProgress: value,
        pct: Math.max(0, Math.min(100, Math.round((value / def.target) * 100))),
        unlocked: Boolean(unlockedAt),
        unlockedAt,
      };
    });

    const unlockedCount = achievements.filter((a) => a.unlocked).length;

    return {
      totals: { ...state.totals },
      records: { ...state.records },
      runs: state.runs.map((r) => ({ ...r })),
      achievements,
      unlockedCount,
      totalAchievements: achievements.length,
      activeRun: currentRun
        ? {
            mode: activeRun.mode,
            wave: Math.max(1, normalizePositiveInt(currentRun.wave, activeRun.wave)),
            kills: normalizePositiveInt(currentRun.kills, activeRun.kills),
            bossKills: activeRun.bossKills,
            parries: activeRun.parries,
            durationSec: activeRun.durationSec,
            mapId: currentRun.mapId || activeRun.mapId,
          }
        : { ...activeRun },
    };
  }

  return {
    startRun,
    tickRun,
    recordKill,
    recordParry,
    recordSkillUsed,
    recordWaveReached,
    recordWaveCleared,
    recordRunEnd,
    getSnapshot,
  };
}
