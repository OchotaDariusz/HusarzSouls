import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunRecords, formatRunDuration, normalizeDeathHistory, normalizeSoulEcho } from '../src/systems/RunRecords.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('RunRecords tracks kills, parries, bosses, waves, history cap, and unlocks each milestone once', () => {
  let clock = 1000;
  const storage = createMemoryStorage();
  const records = createRunRecords({ storage, now: () => clock });

  records.startRun({ mapId: 'citadel', wave: 1 });
  records.tickRun(12.4, { mapId: 'citadel', wave: 1 });

  const firstKillUnlocks = records.recordKill({ isBoss: false, wave: 1, mapId: 'citadel' });
  assert.deepEqual(
    firstKillUnlocks.map((a) => a.id),
    ['first_blood']
  );

  // Subsequent kills do not re-unlock First Blood
  const secondKillUnlocks = records.recordKill({ isBoss: false, wave: 1, mapId: 'citadel' });
  assert.equal(secondKillUnlocks.length, 0);

  const waveUnlocks = records.recordWaveCleared({
    clearedWave: 1,
    nextWave: 2,
    mapId: 'citadel',
    waveDurationSec: 28.5,
  });
  assert.deepEqual(
    waveUnlocks.map((a) => a.id),
    ['wave_breaker']
  );

  const bossUnlocks = records.recordKill({ isBoss: true, wave: 2, mapId: 'citadel' });
  assert.deepEqual(
    bossUnlocks.map((a) => a.id),
    ['prelate_slayer']
  );

  for (let i = 0; i < 4; i++) {
    assert.equal(records.recordParry({ wave: 2 }).length, 0);
  }
  const fifthParryUnlocks = records.recordParry({ wave: 2 });
  assert.deepEqual(
    fifthParryUnlocks.map((a) => a.id),
    ['iron_ward']
  );

  // End 18 runs to verify history cap at 15
  for (let r = 0; r < 18; r++) {
    clock += 5000;
    records.recordRunEnd({
      wave: r % 3 === 0 ? 3 : 2,
      kills: r + 1,
      cause: 'Hollow Cultist',
      mapId: 'highlands',
      durationSec: 40 + r,
    });
  }

  const snap = records.getSnapshot();
  assert.equal(snap.runs.length, 15);
  assert.equal(snap.records.bestWave, 3);
  assert.equal(snap.records.bestRunKills, 18);
  assert.equal(snap.records.fastestWave1Sec, 28.5);
  assert.equal(snap.totals.totalBossKills, 1);
  assert.equal(snap.totals.totalParries, 5);
  assert.equal(snap.unlockedCount, 4);

  // Reload from same storage to confirm persistence
  const reloaded = createRunRecords({ storage, now: () => clock });
  const reloadedSnap = reloaded.getSnapshot();
  assert.equal(reloadedSnap.totals.totalKills, 3);
  assert.equal(reloadedSnap.records.bestWave, 3);
  assert.equal(reloadedSnap.unlockedCount, 4);
  assert.equal(formatRunDuration(125.9), '2:05');
});

test('only Prelate kills grant Prelate Slayer and legacy unlocks remain credited', () => {
  const storage = createMemoryStorage();
  const records = createRunRecords({ storage, now: () => 1234 });
  records.startRun({ mode: 'open' });
  for (const assetKey of ['colossus', 'regent']) {
    assert.ok(!records.recordKill({ isBoss: true, assetKey }).some(a => a.id === 'prelate_slayer'));
  }
  assert.equal(records.getSnapshot().totals.totalBossKills, 2);
  const loaded = createRunRecords({ storage, now: () => 2345 });
  assert.deepEqual(loaded.recordKill({ isBoss: true, assetKey: 'boss' }).map(a => a.id), ['prelate_slayer']);
  const key = 'husar_souls_records_v1';
  const legacy = JSON.parse(storage.getItem(key));
  delete legacy.totals.totalPrelateKills;
  storage.setItem(key, JSON.stringify(legacy));
  const achievement = createRunRecords({ storage }).getSnapshot().achievements.find(a => a.id === 'prelate_slayer');
  assert.equal(achievement.unlockedAt, 2345);
  assert.equal(achievement.pct, 100);
});

test('run progress works in memory when the browser denies storage access', t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('Storage disabled'); },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const records = createRunRecords();
  records.startRun();
  records.recordKill();
  assert.equal(records.getSnapshot().totals.totalKills, 1);
});

test('corrupt death entries and non-finite echo data cannot invalidate a run', () => {
  const history = normalizeDeathHistory([null, [], 42, { kills: '4', wave: '3' }, { mode: 'open' }, {}], 2);
  assert.deepEqual(history.map(d => [d.mode, d.wave, d.kills]), [['waves', 3, 4], ['open', 1, 0]]);
  assert.deepEqual(normalizeDeathHistory(null, 2), []);
  assert.equal(normalizeSoulEcho({ active: false }), null);
  const echo = normalizeSoulEcho({
    active: true, x: 'Infinity', z: '-23.5', yaw: 2.4, wave: '1e500', kills: -7, soul: '37',
  });
  assert.deepEqual(echo, { active: true, x: 0, z: -23.5, yaw: 2.4, wave: 1, kills: 0, soul: 37 });
  assert.equal(formatRunDuration('Infinity'), '0:00');
});
