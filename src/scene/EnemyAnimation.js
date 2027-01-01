import { AnimationMixer, LoopOnce, LoopRepeat, MathUtils } from '../engine/index.js';

// The strike clip reaches full extension on this fraction of the damage window.
export const STRIKE_CONTACT = 0.32;
export const DEATH_DURATION = 0.75;
export const RISE_DURATION = 2.4;
export const AWAKEN_DURATION = 1.4;
export const HIT_DURATION = 0.16;

export function createEnemyAnimation(model, clips) {
  const mixer = new AnimationMixer(model);
  function action(...keywords) {
    for (const keyword of keywords) {
      const clip = clips.find(c => c.name.toLowerCase().includes(keyword));
      if (clip) return mixer.clipAction(clip);
    }
    return null;
  }

  const idle = action('idle', 'stand') || mixer.clipAction(clips[0]);
  const walk = action('walk', 'shamble');
  const run = action('run', 'chase', 'move');
  const windup = action('windup', 'anticipation');
  const strike = action('strike', 'attack', 'slash', 'swing');
  const recover = action('recover');
  const seated = action('seated');
  const rise = action('rise');
  const awaken = action('awaken');
  const slam = {
    windup: action('novawindup'), strike: action('novastrike'), recover: action('novarecover'),
  };
  const hit = action('hit', 'hurt', 'flinch');
  const stagger = action('stagger', 'stun') || hit;
  const vulnerable = action('vulnerable', 'dazed', 'kneel') || stagger;
  const death = action('death', 'die', 'dead');
  let current = null;

  // The engine's fade methods are stubs. Blend from the last displayed pose
  // so an interruption doesn't snap the model or leave two actions running.
  const pose = [];
  model.traverse(node => {
    if (node.isBone) pose.push({ node, q: node.quaternion.clone(), p: node.position.clone() });
  });
  const blendDuration = 0.08;
  let blend = 0;
  function play(next, dt, progress = null, speed = 1) {
    next ||= idle;
    if (current !== next) {
      blend = current && next !== strike && next !== slam.strike ? blendDuration : 0;
      for (const { node, q, p } of pose) {
        q.copy(node.quaternion);
        p.copy(node.position);
      }
      current?.stop();
      current = next.reset().play();
    }
    if (progress === null) {
      current.setLoop(LoopRepeat);
      current.timeScale = speed;
    } else {
      current.setLoop(LoopOnce);
      current.timeScale = 0;
      current.time = MathUtils.clamp(progress, 0, 1) * current.getClip().duration;
    }
    mixer.update(dt);
    blend = Math.max(0, blend - dt);
    if (blend > 0) {
      for (const { node, q, p } of pose) {
        node.quaternion.slerp(q, blend / blendDuration);
        node.position.lerp(p, blend / blendDuration);
      }
    }
  }

  function update(e, dt, moveSpeed) {
    const phase = duration => 1 - e.stateTimer / duration;
    if (e.state === 'dead') {
      const progress = 1 - e.deathTimer / DEATH_DURATION;
      if (!death) e.customModelPivot.rotation.x = -progress * Math.PI / 2;
      return play(death, dt, progress);
    }
    if (e.state === 'seated') return play(seated, dt);
    if (e.state === 'rising') return play(rise, dt, phase(RISE_DURATION));
    if (e.state === 'awakening') return play(awaken, dt, phase(AWAKEN_DURATION));
    if (e.phase2 && slam[e.state]) return play(slam[e.state], dt, phase(e[e.state + 'Duration']));
    if (e.riposteVulnerable) return play(vulnerable, dt, phase(e.staggerDuration));
    if (e.state === 'staggered') return play(stagger, dt, phase(e.staggerDuration));
    if (e.state === 'windup') {
      // Uploaded models may supply a single attack instead of separate clips.
      return play(windup || strike, dt, phase(e.windupDuration) * (windup ? 1 : 0.5));
    }
    if (e.state === 'strike') {
      const t = phase(e.strikeDuration);
      return play(strike, dt, windup ? t : 0.5 + t * 0.5);
    }
    if (hit && e.hitFlashTimer > 0) return play(hit, dt, 1 - e.hitFlashTimer / HIT_DURATION);
    if (recover && e.state === 'recover') return play(recover, dt, phase(e.recoverDuration));
    if (moveSpeed > 0.05 && (walk || run)) {
      const walking = walk && (!run || moveSpeed < 2.3);
      return play(walking ? walk : run, dt, null, moveSpeed / (walking ? 1.6 : 2.8));
    }
    play(idle, dt);
  }

  current = idle.play();
  return { mixer, update, get activeAction() { return current; } };
}
