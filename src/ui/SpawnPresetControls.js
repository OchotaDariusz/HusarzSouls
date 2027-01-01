import { createBackupReview, createMergeReview } from './SpawnMergeReview.js';
import { openSpawnPresets, PRESET_NAME_LIMIT } from '../systems/SpawnPresets.js';
import { WORLD_MAPS } from '../scene/WorldMaps.js';

/** Presets exchange detached drafts with the editor. Only the editor can apply one to a run. */
export function createSpawnPresetControls(panel, { getDraft, loadDraft, status }) {
  const get = id => panel.querySelector('#sz-preset-' + id);
  const list = panel.querySelector('#sz-presets');
  const dialog = get('dialog'), input = get('name'), error = get('error');
  let presets, currentMap;

  function describe() {
    get('actions').hidden = !list.value;
    if (!list.value) return;
    const { custom, zones, limit } = presets.load(list.value);
    const enabled = zones.filter(zone => zone.enabled).length;
    const count = zones.length + (zones.length === 1 ? ' zone' : ' zones');
    const rules = custom ? `${count} · ${enabled} enabled · Map limit ${limit}`
      : `Automatic encounters · ${count} inactive`;
    get('info').textContent = list.value + ' · ' + rules;
  }

  function refresh(selected = '') {
    const names = presets?.names() ?? [];
    const label = !presets ? 'Presets unavailable' : names.length ? `Map presets (${names.length})` : 'No presets yet';
    list.replaceChildren(new Option(label, ''), ...names.map(name => new Option(name, name)));
    list.disabled = !names.length;
    get('save').disabled = !presets;
    panel.querySelector('#sz-import-collection').disabled = !presets;
    panel.querySelector('#sz-export-collection').disabled = !presets;
    list.value = selected;
    describe();
  }

  list.onchange = describe;
  get('load').onclick = () => loadDraft(presets.load(list.value), 'Preset loaded. Apply to use it.');

  // Let the browser dismiss just the naming or confirmation dialog on Escape.
  dialog.onkeydown = event => {
    if (event.key === 'Escape') event.stopPropagation();
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    get('form').onsubmit = null;
    get('review').replaceChildren();
  };
  get('cancel').onclick = () => dialog.close();
  input.oninput = () => { error.hidden = true; };

  function ask({ title, detail, button, initialName, review, submit, success, destructive = false, allMaps = false }) {
    const naming = initialName !== undefined;
    get('map').textContent = allMaps ? 'All battlegrounds' : WORLD_MAPS[currentMap].name;
    get('title').textContent = title;
    get('detail').textContent = detail;
    get('confirm').textContent = button;
    get('confirm').classList.toggle('is-destructive', destructive);
    const container = get('review');
    container.hidden = !review;
    container.replaceChildren();
    const resolve = review?.(container, get('confirm'));
    get('label').hidden = input.disabled = !naming;
    input.value = initialName ?? '';
    error.hidden = true;
    get('form').onsubmit = event => {
      event.preventDefault();
      let selected;
      try {
        selected = submit(resolve ? resolve() : input.value);
      } catch (reason) {
        error.textContent = reason.message;
        error.hidden = false;
        if (naming) input.focus();
        return;
      }
      dialog.close();
      refresh(selected);
      (list.disabled ? get('save') : list).focus();
      status(typeof success === 'function' ? success() : success);
    };
    dialog.showModal();
    if (naming) {
      input.focus();
      input.select();
    } else if (review) container.querySelector('select').focus();
    else get('cancel').focus();
    dialog.scrollTop = 0;
  }

  get('save').onclick = () => {
    const draft = getDraft();
    if (!draft) return;
    ask({
      title: 'Save preset', button: 'Save preset', initialName: '',
      detail: `Keep a copy of this draft on this device. Choose a unique name up to ${PRESET_NAME_LIMIT} characters.`,
      submit: name => presets.save(name, draft),
      success: 'Preset saved on this device.',
    });
  };
  get('rename').onclick = () => {
    const name = list.value;
    ask({
      title: 'Rename preset', button: 'Rename', initialName: name,
      detail: `Choose a new name for “${name}” up to ${PRESET_NAME_LIMIT} characters.`,
      submit: newName => presets.rename(name, newName),
      success: 'Preset renamed.',
    });
  };
  get('update').onclick = () => {
    const name = list.value, draft = getDraft();
    if (!draft) return;
    ask({
      title: 'Update preset?', button: 'Update',
      detail: `Replace “${name}” with the current draft? The previous version will be lost.`,
      submit: () => presets.update(name, draft),
      success: 'Preset updated.',
    });
  };
  get('delete').onclick = () => {
    const name = list.value;
    ask({
      title: 'Delete preset?', button: 'Delete', destructive: true,
      detail: `Permanently delete “${name}”? Your draft, applied layout and map default will stay intact.`,
      submit: () => presets.delete(name),
      success: 'Preset deleted.',
    });
  };

  function open(mapId, radius) {
    currentMap = mapId;
    try {
      presets = openSpawnPresets(mapId, radius);
      if (presets.skipped) status('Some damaged or duplicate presets were skipped.', true);
    } catch (reason) {
      presets = null;
      status(reason.message, true);
    }
    refresh();
  }

  return {
    open,
    snapshot: store => presets.snapshot(store),
    get busy() { return dialog.open; },
    confirmBackup(backup, incoming, radius, onImported) {
      let count;
      ask({
        title: 'Review map collections', button: 'Import', allMaps: true,
        detail: 'Choose Merge, Replace or Skip for each map. Replacement removes local presets and uses the file’s default. Active encounters and your draft stay unchanged.',
        review: (root, confirm) => createBackupReview(root, backup.maps, incoming, confirm),
        submit(decisions) {
          const changed = backup.commit(decisions);
          count = changed.length;
          if (!changed.includes(currentMap)) return list.value;
          presets = openSpawnPresets(currentMap, radius);
          onImported();
        },
        success: () => count ? `Updated ${count} map${count === 1 ? '' : 's'}. Draft unchanged.` : 'No changes needed.',
      });
    },
    confirmImport(data, store, onImported) {
      // Preserve the recovery path for collections with unreadable records.
      if (presets.skipped) {
        ask({
          title: 'Replace damaged collection?', button: 'Replace', destructive: true,
          detail: 'Damaged presets prevent merging. Replace all saved presets and the map default with this file?',
          submit() {
            presets.replaceCollection(data, store);
            onImported();
          },
          success: 'Collection replaced.',
        });
        return;
      }
      const local = presets.snapshot(store);
      ask({
        title: 'Review collection', button: 'Merge',
        detail: 'Your draft and active encounters stay unchanged. Choose which saved settings to keep.',
        review: (root, confirm) => createMergeReview(root, local, data, confirm),
        submit(collection) {
          presets.replaceCollection(collection, store);
          onImported();
        },
        success: 'Collection imported. Load a preset or the default to review it.',
      });
    },
  };
}
