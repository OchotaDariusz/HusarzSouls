import test from 'node:test';
import assert from 'node:assert/strict';
import { createGamepadInput, PLAYSTATION_PROMPTS } from '../src/systems/GamepadInput.js';

function makePad({ axes = [0, 0, 0, 0], pressed = [] } = {}) {
  const buttons = Array.from({ length: 18 }, (_, i) => ({
    pressed: pressed.includes(i),
    value: pressed.includes(i) ? 1 : 0,
  }));
  return { id: 'DualSense Wireless Controller', connected: true, axes, buttons };
}

test('GamepadInput applies deadzones, edge-triggers buttons, holds block, and exposes PlayStation prompts', () => {
  let currentPad = null;
  const gp = createGamepadInput({ getGamepads: () => (currentPad ? [currentPad] : []) });

  // Disconnected state
  let s = gp.poll();
  assert.equal(s.connected, false);
  assert.equal(gp.shouldShowPlayStationPrompts(), false);
  assert.equal(PLAYSTATION_PROMPTS.confirm, 'Cross');
  assert.equal(PLAYSTATION_PROMPTS.roll, 'Circle');
  assert.equal(PLAYSTATION_PROMPTS.skill, 'Triangle');
  assert.equal(PLAYSTATION_PROMPTS.attack, 'R1 / Square');

  // Inside deadzone stays zero
  currentPad = makePad({ axes: [0.08, -0.05, 0.04, 0.02] });
  s = gp.poll();
  assert.equal(s.connected, true);
  assert.equal(s.moveX, 0);
  assert.equal(s.moveY, 0);
  assert.equal(s.lookX, 0);
  assert.equal(s.lookY, 0);

  // Full forward left-stick + attack (R1=5) + block (L1=4) pressed
  currentPad = makePad({ axes: [0, -1, 0.8, 0], pressed: [4, 5, 1] });
  s = gp.poll();
  assert.ok(s.moveY > 0.95);
  assert.ok(s.lookX > 0.65);
  assert.equal(s.attack, true);
  assert.equal(s.roll, true);
  assert.equal(s.holdingBlock, true);
  assert.equal(s.justPressedBlock, true);
  assert.equal(gp.shouldShowPlayStationPrompts(), true);

  // Holding same buttons on next frame does NOT re-fire edge triggers
  s = gp.poll();
  assert.equal(s.attack, false);
  assert.equal(s.roll, false);
  assert.equal(s.holdingBlock, true);
  assert.equal(s.justPressedBlock, false);

  // Switching to keyboard hides prompts until pad is used again
  currentPad = null;
  gp.poll();
  gp.markKeyboardUsed();
  assert.equal(gp.shouldShowPlayStationPrompts(), false);
});
