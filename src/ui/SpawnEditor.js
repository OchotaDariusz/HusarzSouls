import { downloadBlob } from '../assets/DownloadBlob.js';
import { openSpawnBackup } from '../systems/SpawnBackup.js';
import { exportAllMaps, importAllMaps, exportSpawnCollection, exportSpawnLayout, importSpawnCollection, importSpawnLayout } from '../systems/SpawnLayoutFile.js';
import { WORLD_MAPS } from '../scene/WorldMaps.js';
import {
  CLEARANCE, ENEMY_TYPES, GUARD_RADIUS, MAX_INTERVAL, MAX_POPULATION, MAX_ZONES, gatePost, guardZone, spawnSettings,
} from '../systems/SpawnZones.js';
import { createSpawnMap } from './SpawnMap.js';
import { createSpawnPresetControls } from './SpawnPresetControls.js';

/** Restore an invalid field before normalization can discard a zone with a missing coordinate. */
export function commitSpawnNumber(input, owner, key) {
  if (!input.validity.valid) {
    const message = input.validationMessage;
    input.value = owner[key];
    return message;
  }
  owner[key] = input.valueAsNumber;
  return '';
}

export function createSpawnEditor(modal, options, resize) {
  const toggle = modal?.querySelector('#me-spawns');
  if (!toggle || !options) return { active: false, leave: () => true };
  const { arena, player, spawnStore, onSave } = options;
  const get = id => modal.querySelector('#sz-' + id);
  const panel = modal.querySelector('#spawn-editor');
  const plan = get('plan'), form = get('form'), list = get('list'), fields = get('fields');
  const inputs = [...fields.querySelectorAll('input[name]')];
  let drawMap;
  let draft, selected, radius, dragging;
  let dirty = false;
  let usingBuiltIn = false;
  let revision = 0;
  const status = (message, error = false) => {
    get('status').classList.toggle('is-error', error);
    get('status').textContent = message;
  };
  const presets = createSpawnPresetControls(panel, {
    getDraft() {
      if (!form.reportValidity()) return null;
      revision++; // A pending JSON read must not change the draft while naming a snapshot.
      return draft;
    },
    loadDraft: replaceDraft,
    status,
  });
  function showDefault() {
    get('default-label').textContent = spawnStore.hasDefault ? 'Map default · Personal' : 'Map default · Built-in';
    get('restore').hidden = !spawnStore.hasDefault;
  }
  const current = () => draft.zones.find(zone => zone.id === selected);
  const field = name => form.elements.namedItem(name);
  const choices = Object.entries(ENEMY_TYPES).map(([type, name]) => {
    const label = document.createElement('label');
    label.className = 'sz-check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = type;
    label.append(input, name);
    get('types').append(label);
    return input;
  });
  field('interval').max = MAX_INTERVAL;
  get('limit').max = field('limit').max = MAX_POPULATION;

  function draw() {
    drawMap(draft, selected);
    const active = draft.zones.filter(z => z.enabled);
    const limit = Math.min(draft.limit, active.reduce((sum, z) => sum + z.limit, 0));
    const summary = get('summary');
    summary.textContent = !draft.custom ? 'Automatic encounters · up to 5 enemies. Saved zones are inactive.'
      : !limit ? 'No enemies will spawn on this map.'
      : `${active.length} active ${active.length === 1 ? 'zone' : 'zones'} · up to ${limit} living enemies.`;
    const zone = current();
    if (zone?.enabled && draft.custom && Math.hypot(zone.x - arena.safeAreaPos.x, zone.z - arena.safeAreaPos.z)
        + zone.radius <= arena.safeAreaRadius + CLEARANCE.ward) {
      summary.textContent += ' This zone is inside the ward. Move or enlarge it to allow spawns.';
    }
    if (arena.getWorldMap() === 'tower' && draft.custom) {
      const post = guardZone(draft);
      summary.textContent += post ? ' Tower guard in zone ' + post.id + '.'
        : ` Tower sealed. Enable a boss-only zone within ${GUARD_RADIUS} m of (${gatePost.x}, ${gatePost.z}) and allow at least one enemy.`;
    }
  }

  function render() {
    const zone = current();
    get('custom').checked = draft.custom;
    get('limit').value = draft.limit;
    get('add').disabled = draft.zones.length >= MAX_ZONES;
    list.replaceChildren(...draft.zones.map(z => new Option(
      `#${z.id} · ${z.types.length === 1 ? ENEMY_TYPES[z.type] : z.types.length + ' enemy types'}${z.enabled ? '' : ' (off)'}`, z.id)));
    fields.disabled = list.disabled = !zone;
    fields.hidden = !zone;
    if (zone) {
      list.value = selected;
      for (const input of choices) input.checked = zone.types.includes(input.value);
      for (const input of inputs) {
        if (input.type === 'checkbox') input.checked = zone.enabled;
        else input.value = zone[input.name];
      }
    } else list.add(new Option('No zones yet', ''));
    draw();
  }

  function normalizeDraft() {
    revision++;
    dirty = true;
    usingBuiltIn = false;
    status('Unsaved changes');
    draft = spawnSettings(draft, radius);
  }

  function change() {
    normalizeDraft();
    render();
  }

  function add(x, z) {
    if (draft.zones.length >= MAX_ZONES) return;
    selected = 1;
    while (current()) selected++;
    draft.custom = true;
    draft.zones.push({ id: selected, type: 'cultist', x, z });
    change();
  }

  get('add').onclick = () => {
    const angle = draft.zones.length * 2.4;
    add(Math.round(26 * Math.cos(angle)), Math.round(26 * Math.sin(angle)));
  };
  get('remove').onclick = () => {
    draft.zones = draft.zones.filter(z => z.id !== selected);
    selected = draft.zones[0]?.id;
    change();
  };
  function replaceDraft(settings, message, builtIn = false) {
    if (dirty && !window.confirm('Replace your unapplied draft? Saved presets will stay available.')) return;
    revision++;
    draft = settings;
    selected = draft.zones[0]?.id;
    dirty = true;
    usingBuiltIn = builtIn;
    render();
    status(message);
  }

  get('reset').onclick = () => {
    replaceDraft(spawnStore.readDefault(), 'Default loaded. Apply to use it.', !spawnStore.hasDefault);
  };

  get('import').onclick = () => get('file').click();
  get('import-collection').onclick = () => get('collection-file').click();
  get('import-all').onclick = () => get('all-file').click();
  get('all-file').onchange = get('file').onchange = get('collection-file').onchange = async ({ target: fileInput }) => {
    const allMaps = fileInput === get('all-file');
    const collection = fileInput === get('collection-file');
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const map = arena.getWorldMap();
    // Discard a late read after editing, leaving the workspace or selecting another file.
    const request = ++revision;
    try {
      const read = collection ? importSpawnCollection : importSpawnLayout;
      const layout = allMaps ? await importAllMaps(file, arena) : await read(file, map, radius);
      if (request !== revision || presets.busy || map !== arena.getWorldMap()) return;
      if (collection || allMaps) {
        const onImported = () => {
          revision++;
          usingBuiltIn = usingBuiltIn && !spawnStore.hasDefault;
          showDefault();
        };
        if (allMaps) presets.confirmBackup(openSpawnBackup(arena, spawnStore), layout, radius, onImported);
        else presets.confirmImport(layout, spawnStore, onImported);
        return;
      }
      replaceDraft(layout, 'Imported draft. Review before applying.');
    } catch (error) {
      if (request === revision) status(error.message, true);
    }
  };

  get('export-all').onclick = () => {
    try {
      const json = exportAllMaps(openSpawnBackup(arena, spawnStore).maps, arena);
      downloadBlob(new Blob([json], { type: 'application/json' }), 'husar-souls-all-map-presets.json');
      status('Exported presets and defaults for all maps.');
    } catch (error) {
      status(error.message, true);
    }
  };
  get('export-collection').onclick = () => {
    const map = arena.getWorldMap();
    try {
      const json = exportSpawnCollection(map, presets.snapshot(spawnStore), radius);
      downloadBlob(new Blob([json], { type: 'application/json' }), 'husar-souls-' + map + '-presets.json');
      status('Exported saved presets and map default.');
    } catch (error) {
      status(error.message, true);
    }
  };
  get('export').onclick = () => {
    if (!form.reportValidity()) return;
    const map = arena.getWorldMap();
    try {
      const json = exportSpawnLayout(map, draft, radius);
      downloadBlob(new Blob([json], { type: 'application/json' }), 'husar-souls-' + map + '-spawns.json');
      status(dirty ? 'Draft exported. Changes are still unsaved.' : 'Layout exported.');
    } catch (error) {
      status(error.message, true);
    }
  };
  list.onchange = () => { selected = Number(list.value); render(); };
  get('custom').onchange = e => { draft.custom = e.target.checked; change(); };
  function changeNumber(input, owner, key) {
    const error = commitSpawnNumber(input, owner, key);
    if (error) status(error, true);
    else change();
  }
  get('limit').onchange = e => changeNumber(e.target, draft, 'limit');
  fields.onchange = ({ target }) => {
    if (choices.includes(target)) {
      const types = choices.filter(input => input.checked).map(input => input.value);
      if (!types.length) {
        target.checked = true;
        status('Choose another enemy type before removing the last one.', true);
        return;
      }
      current().types = types;
      change();
      return;
    }
    if (target.type === 'number') return changeNumber(target, current(), target.name);
    current()[target.name] = target.type === 'checkbox' ? target.checked : target.value;
    change();
  };
  function apply(asDefault = false) {
    revision++;
    const restore = usingBuiltIn && !asDefault;
    const saved = restore ? spawnStore.restoreBuiltIn() : spawnStore.save(draft, { asDefault });
    onSave();
    dirty = false;
    usingBuiltIn = restore;
    showDefault();
    if (!saved) status('Applied for this session only. Storage unavailable.', true);
    else if (asDefault) status('Applied and saved as this map’s default.');
    else status(restore ? 'Built-in layout restored.' : 'Applied and saved on this device.');
  }

  form.onsubmit = event => {
    event.preventDefault();
    apply();
  };
  get('make-default').onclick = () => {
    if (!form.reportValidity()) return;
    const name = WORLD_MAPS[arena.getWorldMap()].name;
    if (spawnStore.hasDefault && !window.confirm(`Apply this layout and replace the saved default for ${name}?`)) return;
    apply(true);
  };
  get('restore').onclick = () => {
    const name = WORLD_MAPS[arena.getWorldMap()].name;
    if (!window.confirm(`Restore the original ${name} layout now? This removes your saved default, active layout and any unsaved edits for this map.`)) return;
    usingBuiltIn = true;
    apply();
    draft = spawnStore.read();
    selected = draft.zones[0]?.id;
    render();
  };

  function point(event) {
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(plan.getScreenCTM().inverse());
    return { x: Math.round(x), z: Math.round(y) };
  }
  plan.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    // Commit a focused number field before rendering a new selection.
    if (form.contains(document.activeElement)) document.activeElement.blur();
    const { x, z } = point(event);
    const marker = event.target.closest('[data-zone]');
    if (marker) {
      selected = Number(marker.dataset.zone);
      render();
    } else {
      if (Math.hypot(x, z) > radius || get('add').disabled) return;
      add(x, z);
    }
    dragging = { id: event.pointerId, dx: current().x - x, dz: current().z - z };
    plan.setPointerCapture(event.pointerId);
  };
  plan.onpointermove = event => {
    if (dragging?.id !== event.pointerId || !current()) return;
    const { x, z } = point(event);
    const zone = current();
    zone.x = x + dragging.dx;
    zone.z = z + dragging.dz;
    normalizeDraft();
    field('x').value = current().x;
    field('z').value = current().z;
    draw();
  };
  plan.onlostpointercapture = () => { dragging = null; };

  function show(active) {
    modal.classList.toggle('editing-spawns', active);
    panel.hidden = !active;
    modal.querySelector('#me-workspace-name').textContent = active ? 'Open World · Spawn zones' : '3D Model Editor';
    toggle.textContent = active ? 'BACK TO MODEL' : 'SPAWN ZONES';
    toggle.setAttribute('aria-expanded', String(active));
    modal.querySelector('.me-modal-card').scrollTop = 0;
  }
  function leave() {
    if (panel.hidden) return true;
    if (dirty && !window.confirm('Discard your unapplied draft? Saved presets will stay available.')) return false;
    revision++;
    show(false);
    resize();
    return true;
  }
  toggle.onclick = () => {
    if (!panel.hidden) return leave();
    radius = arena.getWaveRadius(20);
    const edge = Math.floor(radius - CLEARANCE.wall);
    field('radius').max = edge;
    field('x').max = field('z').max = edge;
    field('x').min = field('z').min = -edge;
    drawMap = createSpawnMap(plan, arena, player, radius);
    get('hazard-key').hidden = arena.getWorldMap() === 'tower';
    get('guard-key').hidden = arena.getWorldMap() !== 'tower';
    get('title').textContent = WORLD_MAPS[arena.getWorldMap()].name + ' · Open World';
    draft = spawnStore.read();
    selected = draft.zones[0]?.id;
    dirty = false;
    usingBuiltIn = spawnStore.prepopulate && !spawnStore.hasDefault;
    showDefault();
    status('JSON files · All maps, current map or draft.');
    presets.open(arena.getWorldMap(), radius);
    show(true);
    render();
  };
  return { get active() { return !panel.hidden; }, leave };
}
