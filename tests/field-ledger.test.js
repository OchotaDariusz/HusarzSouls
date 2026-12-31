import test from 'node:test';
import assert from 'node:assert/strict';
import { battlegroundArt } from '../src/ui/BattlegroundArt.js';
import { WORLD_MAPS } from '../src/scene/WorldMaps.js';
import { meter, skillView } from '../src/ui/Vitals.js';

test('each map has a distinct, deterministic, self-contained engraving', () => {
  const maps = Object.keys(WORLD_MAPS);
  const scenes = maps.map(battlegroundArt);
  assert.equal(new Set(scenes).size, maps.length);
  for (const [i, svg] of scenes.entries()) {
    assert.equal(svg, battlegroundArt(maps[i]));
    assert.match(svg, /^<svg .*aria-hidden="true">/);
    assert.doesNotMatch(svg, /NaN|undefined|https?:|<script/);
  }
});

test('meters clamp both layers and track changing equipment maxima', () => {
  const fill = { style: {} }, trail = { style: {} };
  const update = meter(null, fill, trail, null);
  for (const [value, max, expected] of [[30, 120, .25], [30, 150, .2], [180, 150, 1], [-10, 150, 0]]) {
    update(value, max);
    assert.equal(fill.style.transform, 'scaleX(' + expected + ')');
    assert.equal(fill.style.transform, trail.style.transform);
  }
});

test('cast indicator follows the casting skill independently of the selected slot', () => {
  const props = new Map(), label = { textContent: 'Lance' };
  const update = skillView({
    dataset: { skillId: 'lance' }, querySelector: () => label,
    getAttribute: name => props.get(name), setAttribute: (name, value) => props.set(name, value),
    classList: { toggle: (name, value) => props.set(name, value) },
    style: { setProperty: (name, value) => props.set(name, value) },
  });
  update('offensive', 30, 8, 'lance', .36);
  assert.equal(props.get('--cast'), '0.36');
  assert.equal(props.get('is-selected'), false);
  assert.equal(props.get('is-affordable'), false);
  update('lance', 30, 30, null, 0);
  assert.equal(props.get('--cast'), '0');
  assert.equal(props.get('aria-pressed'), 'true');
  assert.equal(props.get('is-affordable'), true);
});
