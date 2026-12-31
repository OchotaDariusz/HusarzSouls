const services = {
  halvar: ['buyWeapon', 'buyArmor', 'sell'],
  vespera: ['enchantUpgrade', 'infuseRune', 'gamblePrefix'],
  torin: ['mergeWeapons'],
};

export const BREAK_SECONDS = 60;

// A cleared wave remains current until the countdown or an explicit departure.
export function createWaveBreak({ freeTrade = () => false } = {}) {
  let remaining = null;
  let merchant = null;
  const trading = () => remaining !== null || freeTrade();

  function reset() {
    remaining = null;
    merchant = null;
  }

  return {
    get trading() { return trading(); },
    get active() { return remaining !== null; },
    get seconds() { return Math.ceil(remaining ?? 0); },
    begin() {
      if (remaining !== null) return false;
      remaining = BREAK_SECONDS;
      return true;
    },
    visit(id) {
      if (!trading() || merchant || !Object.hasOwn(services, id)) return false;
      merchant = id;
      return true;
    },
    canTrade(id, action) {
      return trading() && merchant !== null && merchant === id && services[id].includes(action);
    },
    leave() { merchant = null; },
    tick(seconds) {
      if (remaining === null || merchant) return false;
      remaining = Math.max(0, remaining - seconds);
      return remaining === 0;
    },
    depart() {
      if (remaining === null || merchant) return false;
      reset();
      return true;
    },
    reset,
  };
}
