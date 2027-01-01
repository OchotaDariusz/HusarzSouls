import { planSpawnMerge } from '../systems/SpawnCollectionMerge.js';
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
    decisions.hidden = replace;
    confirm.textContent = replace ? 'Replace' : 'Merge';
    confirm.classList.toggle('is-destructive', replace);
    summary.textContent = replace
      ? `Remove all ${local.presets.length} saved presets and import ${incoming.presets.length} with the file’s ${incoming.mapDefault ? 'personal' : 'built-in'} default. This cannot be undone.`
      : `${plan.added} new · ${plan.identical} identical · ${controls.length} name conflicts. ${plan.defaultConflict ? 'Defaults differ.' : 'Defaults match.'}`;
  };
  mode.onchange();
  return () => mode.value === 'replace' ? incoming
    : plan.resolve(new Map(controls.map(([name, control]) => [name, control.value])), defaultChoice ? defaultChoice.value : 'local');
}
