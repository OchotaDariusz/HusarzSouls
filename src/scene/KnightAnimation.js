import { AnimationMixer, LoopOnce, LoopRepeat, MathUtils, Matrix4, Vector3 } from '../engine/index.js';

// These sockets are authored on the knight rig. Other imported characters
// continue to use the generic animation and equipment fallback.
export function createKnightAnimation(model, clips, sword, shield, flask) {
  const grip = model.getObjectByName('SwordGrip');
  const bottle = model.getObjectByName('FlaskGrip');
  const brace = model.getObjectByName('ShieldGrip');
  if (!grip || !brace) return null;

  const mixer = new AnimationMixer(model);
  const actions = new Map(clips.map(clip => [clip.name, mixer.clipAction(clip)]));
  if (!actions.has('Idle')) return null;
  const from = [];
  model.traverse(node => {
    if (node.isBone || node === grip || node === brace || node === bottle) {
      from.push({ node, rotation: node.quaternion.clone(), position: node.position.clone() });
    }
  });

  // Preserve the game's equipment scale even when the GLB was normalized at load.
  const inverse = new Matrix4();
  const local = new Matrix4();
  const scale = new Vector3();
  const offset = new Vector3();
  function align(socket, equipment) {
    local.multiplyMatrices(inverse, socket.matrixWorld);
    local.decompose(equipment.position, equipment.quaternion, scale);
  }

  let active;
  let blend = 0;
  let transition = 0;
  function play(name, dt, progress = null, speed = 1) {
    const next = actions.get(name) || actions.get('Idle');
    if (next !== active) {
      // Short transitions into attacks keep the first contact frame precise.
      transition = progress === null ? 0.12 : 0.055;
      blend = active ? transition : 0;
      for (const { node, rotation, position } of from) {
        rotation.copy(node.quaternion);
        position.copy(node.position);
      }
      active?.stop();
      active = next.reset().play();
    }
    if (progress === null) {
      active.setLoop(LoopRepeat);
      active.timeScale = speed;
    } else {
      active.setLoop(LoopOnce);
      active.timeScale = 0;
      active.time = active.getClip().duration * MathUtils.clamp(progress, 0, 1);
    }
    mixer.update(dt);
    blend = Math.max(0, blend - dt);
    if (blend) {
      for (const { node, rotation, position } of from) {
        node.quaternion.slerp(rotation, blend / transition);
        node.position.lerp(position, blend / transition);
      }
    }
  }

  let deathTime = 0;
  function update(dt, state) {
    const moving = state.moveSpeed > 0.25;
    if (!state.isDead) deathTime = 0;
    if (state.isDead) {
      deathTime += dt;
      play('Death', dt, deathTime / (actions.get('Death')?.getClip().duration || 1));
    } else if (state.isRolling) {
      play('Roll', dt, state.rollProgress);
    } else if (state.isDrinkingEstus) {
      play('Drink', dt, state.drinkProgress);
    } else if (state.isResting) {
      play('Rest', dt, state.restProgress);
    } else if (state.isSpecial) {
      play('SoulCleave', dt, state.specialProgress);
    } else if (state.isAttacking) {
      play('Attack' + state.comboStep, dt, state.attackProgress);
    } else if (state.isParryWindow) {
      play('Parry', dt, state.parryProgress);
    } else if (state.isBlocking) {
      play(moving ? 'GuardWalk' : 'Guard', dt, null, moving ? state.moveSpeed / 3.5 : 1);
    } else if (state.hurtTimer > 0) {
      play('Hit', dt, 1 - state.hurtTimer / 0.28);
    } else if (moving) {
      play('Run', dt, null, state.moveSpeed / 5.6);
    } else {
      play('Idle', dt);
    }

    model.updateWorldMatrix(true, true);
    inverse.copy(model.parent.matrixWorld).invert();
    align(grip, sword);
    align(brace, shield);
    // Keep the shield face beyond the gauntlet as the forearm twists.
    shield.position.add(offset.set(-0.115, -0.02, 0).applyQuaternion(shield.quaternion));
    const drinking = active === actions.get('Drink');
    shield.visible = !drinking;
    if (flask) {
      flask.visible = drinking && Boolean(bottle);
      if (flask.visible) align(bottle, flask);
    }
  }
  return { update, mixer, get clip() { return active?.getClip(); } };
}
