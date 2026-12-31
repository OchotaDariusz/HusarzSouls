import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationClip, Bone, GLTFLoader, Group, Mesh, Vector3, VectorKeyframeTrack } from '../src/engine/index.js';
import { createKnightAnimation } from '../src/scene/KnightAnimation.js';
import { COMBO_STRIKES } from '../src/scene/HusarKnightBuilder.js';

function setup() {
  const parent = new Group();
  parent.position.set(7, 0, 3);
  parent.rotation.y = 1.2;
  const model = new Group();
  model.scale.setScalar(2);
  const sword = new Group();
  const shield = new Group();
  parent.add(model, sword, shield);
  const hand = new Bone();
  hand.name = 'Hand';
  model.add(hand);
  const socket = new Group();
  socket.name = 'SwordGrip';
  socket.position.z = 0.1;
  hand.add(socket);
  const brace = new Group();
  brace.name = 'ShieldGrip';
  model.add(brace);
  const names = ['Idle', 'Guard', 'GuardWalk', 'Run', 'Hit', 'Parry', 'Rest', 'Drink', 'SoulCleave', 'Death', 'Roll'];
  const clips = names.map(name => new AnimationClip(name, 1));
  for (const { step, duration } of COMBO_STRIKES) {
    clips.push(new AnimationClip('Attack' + step, duration, [
      new VectorKeyframeTrack('Hand.position', [0, duration], [0, 0, 0, step, 0, 0]),
    ]));
  }
  return { animation: createKnightAnimation(model, clips, sword, shield), sword, shield };
}

test('all five combo clips and the weapon socket follow normalized game time', () => {
  const { animation, sword } = setup();
  for (const { step, hitStart } of COMBO_STRIKES) {
    animation.update(0.08, { isAttacking: true, comboStep: step, attackProgress: hitStart });
    assert.equal(animation.clip.name, 'Attack' + step);
    assert.ok(Math.abs(sword.position.x - 2 * step * hitStart) < 1e-5);
    assert.ok(Math.abs(sword.position.z - 0.2) < 1e-5);
    assert.equal(sword.scale.x, 1);
  }
});

test('guard, roll, consumables, death and respawn supersede locomotion', () => {
  const { animation, shield } = setup();
  function check(name, state) {
    animation.update(0.1, { moveSpeed: 5.6, ...state });
    assert.equal(animation.clip.name, name);
    assert.equal(animation.mixer._activeActions.size, 1);
  }
  check('Run', {});
  check('Parry', { isBlocking: true, isParryWindow: true, parryProgress: 0.5 });
  check('GuardWalk', { isBlocking: true });
  check('Guard', { isBlocking: true, moveSpeed: 0 });
  check('SoulCleave', { isSpecial: true, specialProgress: 0.35 });
  check('Roll', { isAttacking: true, isRolling: true, rollProgress: 0.5 });
  check('Drink', { isDrinkingEstus: true, drinkProgress: 0.35 });
  assert.equal(shield.visible, false);
  check('Rest', { isResting: true, restProgress: 0.5 });
  assert.equal(shield.visible, true);
  check('Hit', { hurtTimer: 0.18 });
  check('Death', { isDead: true, isAttacking: true });
  check('Idle', { moveSpeed: 0 });
});

for (const variant of ['modelUrl', 'maleModelUrl']) {
  test(`the shipped knight rig (${variant}) drives the cape, weapons and flask in game`, async () => {
    const assets = new URL('../public/', import.meta.url);
    const { player } = JSON.parse(await readFile(new URL('assets/asset-manifest.json', assets)));
    const bytes = await readFile(new URL(player[variant], assets));
    const { scene, animations } = await new GLTFLoader()._parseBuffer(Uint8Array.from(bytes).buffer);
    const parent = new Group();
    const sword = new Group(), shield = new Group(), flask = new Group();
    scene.scale.setScalar(player.targetHeight);
    parent.add(scene, sword, shield, flask);
    const animation = createKnightAnimation(scene, animations, sword, shield, flask);
    const names = new Set(animations.map(clip => clip.name));
    for (const name of ['Idle', 'Run', 'GuardWalk', 'Guard', 'Parry', 'SoulCleave', 'Hit', 'Death', 'Roll', 'Rest', 'Drink']) {
      assert.ok(names.has(name), name);
    }
    assert.ok(scene.getObjectByName('Cape').isBone);
    assert.ok(scene.getObjectByName('Hem').isBone);
    animation.update(0.15, {});
    const idleTip = new Vector3(0, 0, 1.28).applyQuaternion(sword.quaternion).add(sword.position);
    for (const { step, duration, hitStart, hitEnd } of COMBO_STRIKES) {
      animation.update(0.1, { isAttacking: true, comboStep: step, attackProgress: (hitStart + hitEnd) / 2 });
      assert.equal(animation.clip.name, 'Attack' + step);
      assert.ok(Math.abs(animation.clip.duration - duration) < 1e-5);
      const tip = new Vector3(0, 0, 1.28).applyQuaternion(sword.quaternion).add(sword.position);
      assert.ok(tip.distanceTo(idleTip) > 0.5, 'blade must swing during strike ' + step);
    }
    animation.update(0.1, { isDrinkingEstus: true, drinkProgress: 0.5 });
    assert.ok(flask.visible && !shield.visible);
    assert.ok(flask.position.y > 1.4);
    animation.update(1.2, { isDead: true });
    assert.ok(!flask.visible && shield.visible);
    const fallen = sword.position.clone();
    animation.update(0.5, { isDead: true });
    assert.ok(sword.position.distanceTo(fallen) < 1e-5);
    animation.update(0.15, {});
    assert.ok(sword.position.distanceTo(fallen) > 0.5);
  });
}

test('replacing equipment geometry after first render preserves the live PlayCanvas instance', () => {
  const instance = {};
  const newBlade = {};
  const blade = new Mesh({ getPlayCanvasMesh: () => newBlade }, { toPlayCanvasMaterial: () => ({}) });
  blade._pcMeshInstance = instance;
  const render = {
    get meshInstances() { return [instance]; },
    set meshInstances(value) {
      // PlayCanvas destroys all previously registered instances in this setter.
      assert.fail('reassigned the live mesh instance');
    },
  };
  blade._syncComponent({ graphicsDevice: {} }, { render });
  assert.equal(instance.mesh, newBlade);
});
