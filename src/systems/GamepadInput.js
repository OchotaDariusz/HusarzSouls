export const PLAYSTATION_PROMPTS = Object.freeze({
  move: 'L-Stick',
  camera: 'R-Stick',
  attack: 'R1 / Square',
  heavyAttack: 'R2 (Hold)',
  dashStrike: 'Circle→R1 / L3',
  block: 'L1 / L2',
  roll: 'Circle',
  skill: 'Triangle',
  estus: 'D-Up',
  cycleSkill: 'D-L/R',
  interact: 'Cross',
  lockOn: 'R3',
  sanctuary: 'D-Down',
  menu: 'Options',
  records: 'Share',
  confirm: 'Cross',
  back: 'Circle',
});

const MOVE_DEADZONE = 0.16;
const LOOK_DEADZONE = 0.14;
const TRIGGER_THRESHOLD = 0.35;

function applyRadialDeadzone(x, y, deadzone) {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  // Subtle squared blend for fine low-speed control
  const curved = scaled * (0.65 + 0.35 * scaled);
  return {
    x: (x / mag) * curved,
    y: (y / mag) * curved,
  };
}

function isPressed(pad, idx) {
  const btn = pad?.buttons?.[idx];
  if (!btn) return false;
  if (typeof btn === 'object') {
    return Boolean(btn.pressed || (typeof btn.value === 'number' && btn.value > TRIGGER_THRESHOLD));
  }
  return Boolean(btn);
}

/**
 * Polls the Web Gamepad API with standard PlayStation (DualSense / DualShock) layout.
 * Designed to be pure/injectable for unit testing.
 */
export function createGamepadInput({
  getGamepads = () =>
    typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
      ? navigator.getGamepads()
      : [],
} = {}) {
  let connected = false;
  let controllerId = '';
  let activeSlot = -1;
  let lastActionFromGamepad = false;
  const prevPressed = new Map();

  function pickPad() {
    let pads = [];
    try {
      pads = getGamepads() || [];
    } catch (_err) {
      pads = [];
    }
    if (activeSlot >= 0 && pads[activeSlot]?.connected) {
      return pads[activeSlot];
    }
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]?.connected) {
        activeSlot = i;
        return pads[i];
      }
    }
    activeSlot = -1;
    return null;
  }

  function consumeEdge(key, nowPressed) {
    const was = Boolean(prevPressed.get(key));
    prevPressed.set(key, nowPressed);
    return nowPressed && !was;
  }

  function poll() {
    const pad = pickPad();
    if (!pad) {
      if (connected) {
        connected = false;
        controllerId = '';
        prevPressed.clear();
      }
      return {
        connected: false,
        controllerId: '',
        moveX: 0,
        moveY: 0,
        lookX: 0,
        lookY: 0,
        holdingBlock: false,
        justPressedBlock: false,
        attack: false,
        holdingHeavy: false,
        justPressedHeavy: false,
        justReleasedHeavy: false,
        dashStrike: false,
        roll: false,
        skill: false,
        estus: false,
        interact: false,
        cycleSkillLeft: false,
        cycleSkillRight: false,
        lockOn: false,
        sanctuary: false,
        menu: false,
        records: false,
        confirm: false,
        back: false,
      };
    }

    connected = true;
    controllerId = String(pad.id || 'PlayStation Controller');

    const axes = pad.axes || [];
    const moveVec = applyRadialDeadzone(axes[0] || 0, axes[1] || 0, MOVE_DEADZONE);
    const lookVec = applyRadialDeadzone(axes[2] || 0, axes[3] || 0, LOOK_DEADZONE);

    // Standard mapping (DualSense / DualShock 4):
    // 0: Cross, 1: Circle, 2: Square, 3: Triangle
    // 4: L1, 5: R1, 6: L2, 7: R2
    // 8: Share/Create, 9: Options, 10: L3, 11: R3
    // 12: D-Up, 13: D-Down, 14: D-Left, 15: D-Right, 17: Touchpad
    const cross = isPressed(pad, 0);
    const circle = isPressed(pad, 1);
    const square = isPressed(pad, 2);
    const triangle = isPressed(pad, 3);
    const l1 = isPressed(pad, 4);
    const r1 = isPressed(pad, 5);
    const l2 = isPressed(pad, 6);
    const r2 = isPressed(pad, 7);
    const share = isPressed(pad, 8) || isPressed(pad, 17);
    const options = isPressed(pad, 9);
    const l3 = isPressed(pad, 10);
    const r3 = isPressed(pad, 11);
    const dUp = isPressed(pad, 12);
    const dDown = isPressed(pad, 13);
    const dLeft = isPressed(pad, 14);
    const dRight = isPressed(pad, 15);

    const holdingBlock = l1 || l2;
    const attackHold = r1 || square;
    const heavyHold = r2;
    const wasHeavy = Boolean(prevPressed.get('heavy'));
    const justPressedHeavy = heavyHold && !wasHeavy;
    const justReleasedHeavy = !heavyHold && wasHeavy;
    prevPressed.set('heavy', heavyHold);

    const result = {
      connected: true,
      controllerId,
      moveX: moveVec.x,
      moveY: moveVec.y === 0 ? 0 : -moveVec.y, // Forward on stick is negative Y axis -> positive forward
      lookX: lookVec.x,
      lookY: lookVec.y,
      holdingBlock,
      justPressedBlock: consumeEdge('block', holdingBlock),
      attack: consumeEdge('attack', attackHold),
      holdingHeavy: heavyHold,
      justPressedHeavy,
      justReleasedHeavy,
      dashStrike: consumeEdge('l3', l3),
      roll: consumeEdge('roll', circle),
      skill: consumeEdge('skill', triangle),
      estus: consumeEdge('estus', dUp),
      interact: consumeEdge('interact', cross),
      cycleSkillLeft: consumeEdge('dLeft', dLeft),
      cycleSkillRight: consumeEdge('dRight', dRight),
      lockOn: consumeEdge('r3', r3),
      sanctuary: consumeEdge('dDown', dDown),
      menu: consumeEdge('options', options),
      records: consumeEdge('share', share),
      confirm: consumeEdge('confirm', cross),
      back: consumeEdge('back', circle),
    };

    if (
      Math.abs(result.moveX) > 0.01 ||
      Math.abs(result.moveY) > 0.01 ||
      Math.abs(result.lookX) > 0.01 ||
      Math.abs(result.lookY) > 0.01 ||
      holdingBlock ||
      attackHold ||
      heavyHold ||
      cross ||
      circle ||
      triangle ||
      l3 ||
      dUp ||
      dDown ||
      dLeft ||
      dRight ||
      r3 ||
      options ||
      share
    ) {
      lastActionFromGamepad = true;
    }

    return result;
  }

  function rumble({ strong = 0.2, weak = 0.15, durationMs = 75 } = {}) {
    const pad = pickPad();
    const actuator = pad?.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return false;
    try {
      const promise = actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(20, Math.min(350, durationMs)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
        weakMagnitude: Math.max(0, Math.min(1, weak)),
      });
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  function isConnected() {
    return connected;
  }

  function markKeyboardUsed() {
    lastActionFromGamepad = false;
  }

  function shouldShowPlayStationPrompts() {
    return connected || lastActionFromGamepad;
  }

  return {
    poll,
    rumble,
    isConnected,
    markKeyboardUsed,
    shouldShowPlayStationPrompts,
  };
}
