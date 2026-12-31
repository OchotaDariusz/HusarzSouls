import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunRecords, formatRunDuration } from '../src/systems/RunRecords.js';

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
