import { planSpawnMerge } from '../systems/SpawnCollectionMerge.js';
import { WORLD_MAPS } from '../scene/WorldMaps.js';
import { ENEMY_TYPES } from '../systems/SpawnZones.js';

function describe(settings) {
  if (!settings) return 'Built-in default';
  const rules = settings.custom ? 'Map limit ' + settings.limit : 'Automatic encounters';
  const zones = settings.zones.map(zone => {
    const enemies = zone.types.map(type => ENEMY_TYPES[type]).join(', ');
    return `#${zone.id} ${zone.enabled ? '' : '(off) '}${enemies} · (${zone.x}, ${zone.z}) · radius ${zone.radius} m · every ${zone.interval} s · limit ${zone.limit}`;
  });
  return [rules, ...zones].join('\n');
}

/** Build controls from the validated file. Defer all writes until confirmation. */
export function createMergeReview(root, local, incoming, confirm) {
  const plan = planSpawnMerge(local, incoming);
  function select(parent, text, options) {
    const label = document.createElement('label');
    const control = document.createElement('select');
    label.append(text, control);
    for (const [value, name] of options) control.add(new Option(name, value));
    parent.append(label);
    return control;
  }
  const mode = select(root, 'Import mode', [['merge', 'Merge with saved presets'], ['replace', 'Replace entire collection']]);
  if (!confirm) mode.add(new Option('Skip this map', 'skip'));
  const summary = document.createElement('p');
  summary.setAttribute('aria-live', 'polite');
  const decisions = document.createElement('div');
  root.append(summary, decisions);

  function conflict(label, saved, imported, copyName) {
    const row = document.createElement('div');
    const options = [['local', 'Keep saved'], ['incoming', 'Use imported']];
    if (copyName) options.push(['both', 'Keep both']);
    else {
      options[0][1] += saved ? ' · Personal' : ' · Built-in';
      options[1][1] += imported ? ' · Personal' : ' · Built-in';
    }
    const control = select(row, label, options);
    if (copyName) {
      const hint = document.createElement('p');
      hint.textContent = 'Keep both adds “' + copyName + '”.';
      row.append(hint);
    }
    const details = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = 'Compare settings';
    details.append(title);
    for (const [source, settings] of [['Saved', saved], ['Imported', imported]]) {
      const description = document.createElement('p');
      description.textContent = source + ' · ' + describe(settings);
      details.append(description);
    }
    row.append(details);
    decisions.append(row);
    return control;
  }

  const defaultChoice = plan.defaultConflict && conflict('Map default', local.mapDefault, incoming.mapDefault);
  const controls = plan.conflicts.map(({ existing, incoming, copyName }) =>
    [existing.name, conflict(existing.name, existing.settings, incoming.settings, copyName)]);

  mode.onchange = () => {
    const replace = mode.value === 'replace';
    decisions.hidden = replace || mode.value === 'skip';
    if (confirm) {
      confirm.textContent = replace ? 'Replace' : 'Merge';
      confirm.classList.toggle('is-destructive', replace);
    }
    if (mode.value === 'skip') {
      summary.textContent = 'Saved presets and default will stay unchanged.';
      return;
    }
    summary.textContent = replace
      ? `Remove all ${local.presets.length} saved presets and import ${incoming.presets.length} with the file’s ${incoming.mapDefault ? 'personal' : 'built-in'} default. This cannot be undone.`
      : `${plan.added} new · ${plan.identical} identical · ${controls.length} name conflicts. ${plan.defaultConflict ? 'Defaults differ.' : 'Defaults match.'}`;
  };
  mode.onchange();
  return () => mode.value === 'skip' ? null : mode.value === 'replace' ? incoming
    : plan.resolve(new Map(controls.map(([name, control]) => [name, control.value])), defaultChoice ? defaultChoice.value : 'local');
}

/** One independent review per map, always in the game's map order. */
export function createBackupReview(root, local, incoming, confirm) {
  const modes = new Map();
  const reviews = local.map(map => {
    const file = incoming.find(item => item.mapId === map.mapId);
    const group = document.createElement('fieldset');
    const title = document.createElement('legend');
    title.textContent = WORLD_MAPS[map.mapId].name;
    group.append(title);
    root.append(group);
    const resolve = createMergeReview(group, map, file);
    const mode = group.querySelector('select');
    modes.set(title.textContent, mode);
    mode.addEventListener('change', updateSummary);
    return [map.mapId, resolve];
  });
  const summary = document.createElement('p');
  summary.setAttribute('aria-live', 'polite');
  root.append(summary);
  function updateSummary() {
    const replacements = [...modes].filter(([, mode]) => mode.value === 'replace').map(([name]) => name);
    const count = [...modes.values()].filter(mode => mode.value !== 'skip').length;
    summary.textContent = count ? `Selected ${count} of ${modes.size} maps.` : 'All maps skipped. Choose a map or cancel.';
    if (replacements.length) summary.textContent += ' Replacing all presets and defaults on ' + replacements.join(', ') + '.';
    confirm.classList.toggle('is-destructive', replacements.length > 0);
  }
  updateSummary();
  return () => {
    const decisions = new Map();
    for (const [id, resolve] of reviews) {
      const result = resolve();
      if (result) decisions.set(id, result);
    }
    if (!decisions.size) throw new Error('All maps are skipped. Select a map to import or cancel.');
    return decisions;
  };
}
