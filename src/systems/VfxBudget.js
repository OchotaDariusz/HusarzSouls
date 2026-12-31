// Shared VFX and transient event limits to keep combat stable under heavy enemy density.

export const VFX_LIMITS = Object.freeze({
  maxEventsPerFrame: 12,
  maxBurstEventsPerFrame: 4,
  maxSparksPerFrame: 32,
  maxSpectralPerFrame: 68,
  maxHudVfxEventsPerFrame: 8,
  maxHudLogEventsPerFrame: 8,
  maxHudSoulParticles: 36,
  maxHudBloodDrops: 26,
  maxActiveEnemyVfxRings: 24,
  maxSoundEventsPerFrame: 10,
});

export function createVfxEventBudget(customLimits = {}) {
  const limits = { ...VFX_LIMITS, ...customLimits };

  let windowStartMs = 0;
  let frameEvents = 0;
  let frameBurstEvents = 0;
  let frameSparks = 0;
  let frameSpectral = 0;
  let frameHudEvents = 0;
  let frameLogEvents = 0;
  let frameSoundEvents = 0;
  const lastSoundByTag = new Map();

  function beginFrame(nowMs = performance.now()) {
    windowStartMs = nowMs;
    frameEvents = 0;
    frameBurstEvents = 0;
    frameSparks = 0;
    frameSpectral = 0;
    frameHudEvents = 0;
    frameLogEvents = 0;
    frameSoundEvents = 0;
  }

  function syncWindow(nowMs) {
    if (nowMs - windowStartMs >= 16) {
      beginFrame(nowMs);
    }
  }

  function tryConsumeEvent({ weight = 1, burst = false, priority = false } = {}, nowMs = performance.now()) {
    syncWindow(nowMs);
    const safeWeight = Math.max(1, Math.floor(weight));
    const maxAllowed = priority ? limits.maxEventsPerFrame + 2 : limits.maxEventsPerFrame;
    if (frameEvents + safeWeight > maxAllowed) {
      return false;
    }
    if (burst) {
      const maxBursts = priority ? limits.maxBurstEventsPerFrame + 1 : limits.maxBurstEventsPerFrame;
      if (frameBurstEvents >= maxBursts) {
        return false;
      }
      frameBurstEvents += 1;
    }
    frameEvents += safeWeight;
    return true;
  }

  function reserveParticles(kind, requested, nowMs = performance.now()) {
    syncWindow(nowMs);
    const count = Math.max(0, Math.floor(requested));
    if (count === 0) return 0;
    if (kind === 'spectral') {
      const remaining = Math.max(0, limits.maxSpectralPerFrame - frameSpectral);
      const granted = Math.min(count, remaining);
      frameSpectral += granted;
      return granted;
    }
    const remaining = Math.max(0, limits.maxSparksPerFrame - frameSparks);
    const granted = Math.min(count, remaining);
    frameSparks += granted;
    return granted;
  }

  function tryConsumeHudEvent({ priority = false } = {}, nowMs = performance.now()) {
    syncWindow(nowMs);
    const maxAllowed = priority ? limits.maxHudVfxEventsPerFrame + 2 : limits.maxHudVfxEventsPerFrame;
    if (frameHudEvents >= maxAllowed) {
      return false;
    }
    frameHudEvents += 1;
    return true;
  }

  function tryConsumeLogEvent({ priority = false } = {}, nowMs = performance.now()) {
    syncWindow(nowMs);
    const maxAllowed = priority ? limits.maxHudLogEventsPerFrame + 3 : limits.maxHudLogEventsPerFrame;
    if (frameLogEvents >= maxAllowed) {
      return false;
    }
    frameLogEvents += 1;
    return true;
  }

  function tryConsumeSoundEvent(tag, minIntervalMs = 36, nowMs = performance.now()) {
    syncWindow(nowMs);
    if (frameSoundEvents >= limits.maxSoundEventsPerFrame) {
      return false;
    }
    if (tag) {
      const prevMs = lastSoundByTag.get(tag) ?? -Infinity;
      if (nowMs - prevMs < minIntervalMs) {
        return false;
      }
      lastSoundByTag.set(tag, nowMs);
    }
    frameSoundEvents += 1;
    return true;
  }

  function getStats() {
    return {
      limits,
      frameEvents,
      frameBurstEvents,
      frameSparks,
      frameSpectral,
      frameHudEvents,
      frameLogEvents,
      frameSoundEvents,
    };
  }

  return {
    limits,
    beginFrame,
    tryConsumeEvent,
    reserveParticles,
    tryConsumeHudEvent,
    tryConsumeLogEvent,
    tryConsumeSoundEvent,
    getStats,
  };
}
