import { element, attributes, pct, itemTooltip } from './GearView.js';
import { RARITY_ORDER } from '../systems/ArmorySystem.js';
import { createItemIcon, createRuneIcon } from './RpgIcons.js';

const categories = {
  items: ['Weapons', 'Armor'],
  shop: ['Weapons', 'Armor', 'Sell'],
  enchant: ['Upgrade', 'Infuse rune', 'Roll prefix'],
  merge: ['Keep', 'Sacrifice'],
};

function comparison(item, reference, title) {
  const box = element('div', 'gear-comparison');
  const current = item.uid === reference.uid && item.fullName === reference.fullName &&
    attributes[item.kind].every(([,key]) => item[key] === reference[key]);
  box.append(element('p', 'gear-note', current ? 'Item attributes' : title));
  if (!current) {
    const labels = element('div', 'gear-stat gear-columns');
    labels.append(element('span', '', 'Attribute'), element('span', '', 'Before'), element('span', '', 'After'));
    box.append(labels);
  }
  for (const [label, key, format = String] of attributes[item.kind]) {
    const a = reference[key] || 0, b = item[key] || 0;
    if (!a && !b) continue;
    const row = element('div', 'gear-stat');
    row.append(element('span', '', label), element('span', '', current ? '' : format(a)),
      element('strong', b > a ? 'gain' : b < a ? 'loss' : '',
        (b > a ? '▲ ' : b < a ? '▼ ' : '') + format(b)));
    box.append(row);
  }
  return box;
}

// All views use stable instance IDs. Comparing or browsing a row never commits it.
export function mountGearPanel(root, mode, read, commit, refreshPurse, initialItem) {
  const host = element('div', 'gear-panel');
  root.append(host);
  let tab = initialItem?.kind === 'armor' ? 1 : 0;
  let slotFilter = initialItem?.slot || 'all', selection = initialItem?.uid || '';
  let order = 'Default';
  let keep = '', runeId = '', highStakes = false;
  let confirming = false;
  let notice = '', failed = false;
  let scroll = 0;

  function render(focusKey) {
    const { snapshot: s, derived, helpers } = read();
    refreshPurse?.(s.soulsBalance);
    const owned = [...s.weapons, ...s.armors];
    const armorSlots = s.armorSlots || ['head', 'chest', 'shield', 'hands', 'legs'];
    const slotLabels = s.armorSlotLabels || {
      head: 'Helm',
      chest: 'Armor',
      shield: 'Shield',
      hands: 'Gauntlets',
      legs: 'Greaves',
    };
    const equippedArmorUidSet = new Set(
      Object.values(s.equippedArmorUids || { chest: s.equippedArmorUid })
    );
    const equipped = item => item.uid === s.equippedWeaponUid || equippedArmorUidSet.has(item.uid);
    const getReferenceForItem = item =>
      item.kind === 'weapon'
        ? derived.weapon
        : derived.armorSet?.[item.slot || 'chest'] || derived.armor;
    const shop = mode === 'shop', forge = mode === 'merge', magic = mode === 'enchant';
    const sell = shop && tab === 2;
    const buying = shop && !sell;
    const primary = s.weapons.find(w => w.uid === keep);
    const kind = tab === 0 ? 'weapon' : 'armor';
    const showSlotFilter = (mode === 'items' && tab === 1) || (buying && tab === 1);
    const filterBySlot = items =>
      showSlotFilter && slotFilter !== 'all'
        ? items.filter(it => (it.slot || it.template?.slot || 'chest') === slotFilter)
        : items;
    const rows = buying
      ? filterBySlot(s[kind + 'Catalog'].map(t => helpers.getCatalogItem(kind, t.id)))
      : forge ? s.weapons.filter(w => !tab || w.uid !== keep)
      : magic || sell ? owned : filterBySlot(s[kind + 's']);
    const sorted = [...rows];
    if (order === 'Tier') sorted.sort((a,b) => b.tier - a.tier);
    if (order === 'Name') sorted.sort((a,b) => a.fullName.localeCompare(b.fullName));
    if (order === 'Rarity') sorted.sort((a,b) => RARITY_ORDER.indexOf(b.displayRarity) - RARITY_ORDER.indexOf(a.displayRarity));
    const selected = sorted.find(row => row.uid === selection) ||
      (forge && tab ? null : sorted.find(equipped) || sorted[0]);
    selection = selected?.uid || '';
    if (forge && !tab) keep = selection;
    const filters = element('div', 'gear-filters');
    const list = element('div', 'gear-list');
    const detail = element('div', 'gear-detail');
    const content = element('div', 'gear-content');
    const footer = element('div', 'gear-footer');
    const feedback = element('div', 'gear-notice', notice);
    feedback.classList.toggle('is-error', failed);
    feedback.setAttribute('role', failed ? 'alert' : 'status');
    detail.append(content, footer);
    host.replaceChildren(filters, list, detail);

    function button(key, title, action, active, disabled = false) {
      const btn = element('button', 'gear-button', title);
      btn.type = 'button';
      btn.dataset.gearKey = key;
      if (active !== undefined) btn.setAttribute('aria-pressed', String(active));
      btn.disabled = disabled;
      btn.onclick = () => {
        scroll = list.scrollTop;
        confirming = false;
        notice = '';
        action();
        render(key);
      };
      return btn;
    }

    categories[mode].forEach((label, index) => {
      const btn = button('tab-' + index, label, () => {
        tab = index;
        selection = forge && !index ? keep : magic ? selection : '';
        scroll = 0;
      }, tab === index, forge && index === 1 && s.weapons.length < 2);
      filters.append(btn);
    });
    filters.append(element('span', 'gear-count', rows.length + (rows.length === 1 ? ' item' : ' items')));
    if (mode === 'items') filters.append(element('span', 'gear-hint', 'Trade with merchants at the bonfire'));

    const sort = element('select', 'gear-button gear-sort');
    sort.setAttribute('aria-label', 'Sort items');
    sort.dataset.gearKey = 'sort';
    for (const name of ['Default', 'Tier', 'Rarity', 'Name']) {
      sort.add(new Option('Sort · ' + name, name, false, name === order));
    }
    sort.onchange = () => {
      order = sort.value;
      scroll = 0;
      confirming = false;
      render('sort');
      list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
    };
    filters.append(sort);

    if (showSlotFilter) {
      const slotRow = element('div', 'gear-slot-filters');
      slotRow.append(button('slot-all', 'All', () => { slotFilter = 'all'; selection = ''; scroll = 0; }, slotFilter === 'all'));
      for (const slot of armorSlots) {
        slotRow.append(button('slot-' + slot, slotLabels[slot] || slot, () => {
          slotFilter = slot;
          selection = '';
          scroll = 0;
        }, slotFilter === slot));
      }
      filters.append(slotRow);
    }

    for (const item of sorted) {
      const btn = button(item.uid, '', () => { selection = item.uid; }, item === selected);
      btn.classList.add('gear-row');
      btn.title = itemTooltip(item);
      const info = element('span', 'gear-row-copy');
      const slotBadge = item.kind === 'armor' ? `${slotLabels[item.slot] || 'Armor'}  ·  ` : '';
      const tag = equipped(item) ? 'Equipped' : buying && owned.some(o => o.templateId === item.templateId) ? 'Owned' : '';
      info.append(element('strong', '', item.fullName), element('small', '', slotBadge + [tag, item.displayRarity, 'Tier ' + item.tier].filter(Boolean).join(' · ')));
      btn.style.setProperty('--rarity', s.rarityColors[item.displayRarity]);
      btn.append(createItemIcon(item), info);
      if (item.rune) {
        const rune = element('span', 'gear-rune');
        rune.title = item.rune.name;
        rune.append(createRuneIcon(item.rune.id, item.rune.cssColor));
        btn.append(rune);
      }
      if (shop) btn.append(element('span', 'gear-price', (sell ? '+' + item.sellValue : item.template.cost) + ' ◈'));
      list.append(btn);
    }
    list.onkeydown = e => {
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const direction = e.key === 'ArrowDown' ? 1 : -1;
      const row = sorted[Array.from(list.children).indexOf(e.target.closest('button')) + direction];
      if (row) {
        scroll = list.scrollTop;
        selection = row.uid;
        confirming = false;
        notice = '';
        render(selection);
      }
    };
    if (selected) {
      const item = selected;
      const ref = getReferenceForItem(item);
      const heading = element('div', 'gear-heading');
      const title = element('div', '');
      const slotTag = item.kind === 'armor' ? (slotLabels[item.slot] || 'Armor') + ' · ' : 'Weapon · ';
      const status = equipped(item) ? 'Equipped · ' : '';
      title.append(element('small', '', slotTag + status + item.displayRarity + ' · Tier ' + item.tier),
        element('h3', '', item.fullName));
      heading.append(createItemIcon(item), title);
      heading.style.setProperty('--rarity', s.rarityColors[item.displayRarity]);
      content.append(heading);
      if (mode === 'items' && item.template.desc) content.append(element('p', 'gear-note', item.template.desc));
      if (item.rune || item.prefix) content.append(element('p', 'gear-note',
        [item.prefix?.name, item.rune?.name].filter(Boolean).join(' · ')));
      const uid = item.uid;
      let action, payload = { uid }, cost = 0, label, warning = '', blocked = '';
      let target = item, before = ref, compareTitle = 'Equipped · ' + ref.fullName;
      if (buying) {
        action = item.kind === 'weapon' ? 'buyWeapon' : 'buyArmor';
        payload = { templateId: item.templateId };
        cost = item.template.cost;
        label = item.kind === 'armor' ? `Buy & equip (${slotLabels[item.slot] || 'Armor'})` : 'Buy & equip';
        content.append(element('p', 'gear-note', item.template.desc));
      } else if (sell) {
        action = 'sell';
        label = 'Sell';
        cost = -item.sellValue;
        warning = 'Sell ' + item.fullName + ' permanently?';
        if (equipped(item)) {
          const pieceName = item.kind === 'armor' ? (slotLabels[item.slot] || 'armor').toLowerCase() : 'weapon';
          blocked = `Equip another ${pieceName} before selling this one.`;
        }
      } else if (magic) {
        before = item;
        compareTitle = 'Current → After';
        if (tab === 0) {
          action = 'enchantUpgrade';
          const max = item.kind === 'weapon' ? 10 : 5;
          if (item.enchantLevel >= max) blocked = 'Maximum level reached';
          const chance = helpers.getEnchantSuccessChance(item);
          cost = helpers.getEnchantCost(item);
          label = blocked ? 'Fully upgraded' : 'Upgrade to +' + (item.enchantLevel + 1);
          if (blocked) cost = 0;
          target = blocked ? item : helpers.previewEnhancement(uid);
          if (!blocked) content.append(element('p', 'gear-note', pct(chance) + ' success' +
            (chance < 1 ? ' · Failure costs ' + cost + ' Souls. Gear stays intact.' : '')));
        } else if (tab === 1) {
          const rune = s.runes.find(r => r.id === runeId) || s.runes[0];
          const choices = element('div', 'gear-choices');
          for (const r of s.runes) {
            const btn = button(r.id, r.name, () => { runeId = r.id; }, r === rune);
            btn.prepend(createRuneIcon(r.id, r.cssColor));
            choices.append(btn);
          }
          content.append(choices);
          action = 'infuseRune';
          payload.runeId = rune.id;
          label = 'Infuse';
          cost = rune.cost;
          target = helpers.previewEnhancement(uid, rune.id);
          if (item.runeId === rune.id) blocked = 'Rune already applied';
          else if (item.rune) warning = 'Replace ' + item.rune.name + ' with ' + rune.name + '?';
        } else {
          const choices = element('div', 'gear-choices');
          choices.append(button('normal', 'Any rarity', () => { highStakes = false; }, !highStakes),
            button('rare', 'Rare or better', () => { highStakes = true; }, highStakes));
          content.append(choices, element('p', 'gear-note', 'Roll a random prefix. Existing bonuses may change.'));
          action = 'gamblePrefix';
          payload.highStakes = highStakes;
          cost = helpers.getPrefixCost(highStakes);
          label = 'Roll prefix';
          if (item.prefix) warning = 'Replace ' + item.prefix.name + ' with a random prefix?';
          target = null;
        }
      } else if (forge && tab === 1) {
        const preview = helpers.getMergePreview(keep, uid);
        if (!preview.ok) blocked = preview.error;
        action = 'mergeWeapons';
        payload = { primaryUid: keep, sacrificeUid: uid };
        label = 'Merge';
        cost = preview.cost || 0;
        before = primary;
        target = preview.preview;
        warning = 'Consume ' + item.fullName + (equipped(item) ? ' (equipped)' : '') + '? This cannot be undone.';
        compareTitle = 'Keep · ' + primary.fullName + (equipped(primary) ? ' (equipped)' : '');
        if (target) content.append(element('h3', 'gear-result', 'Result · ' + target.fullName),
          element('p', 'gear-note', (target.rune?.name || 'No rune') + ' · ' + (target.prefix?.name || 'No prefix')));
      } else if (forge) {
        label = 'Choose sacrifice';
        if (s.weapons.length < 2) blocked = 'Buy a second weapon from Halvar to merge.';
      } else {
        action = 'equip';
        label = equipped(item) ? 'Equipped' : 'Equip';
        if (equipped(item)) blocked = 'Select another item to swap.';
      }
      if (target) content.append(comparison(target, before, compareTitle));
      const shortfall = cost - s.soulsBalance;
      if (!blocked && shortfall > 0) blocked = 'Need ' + shortfall + ' more Souls';
      if (notice) footer.append(feedback);
      if (warning && (!blocked || forge)) footer.append(element('p', 'gear-warning', warning));
      const bar = element('div', 'gear-actions');
      if (confirming) bar.append(button('cancel', 'Cancel', () => {}));
      else bar.append(element('span', '', blocked || (cost ? 'Balance after · ' + (s.soulsBalance - cost) + ' ◈' : '')));
      const confirmNow = confirming;
      const submit = button('submit', (confirming ? 'Confirm ' + label.toLowerCase() : label) +
        (cost ? ' · ' + (cost < 0 ? '+' : '') + Math.abs(cost) + ' ◈' : ''), () => {
        if (!action) { tab = 1; selection = ''; scroll = 0; return; }
        if (warning && !confirmNow) { confirming = true; return; }
        const result = commit(action, payload);
        failed = !result.ok;
        notice = result.ok ? result.message : result.error;
        if (result.ok && forge) { tab = 0; selection = keep; }
      }, undefined, !!blocked);
      submit.classList.add('gear-submit');
      bar.append(submit);
      footer.append(bar);
    } else if (!sorted.length) {
      const filter = slotFilter === 'all' ? categories[mode][tab] : slotLabels[slotFilter];
      content.append(element('p', 'gear-note', 'No items in ' + filter + '. ' +
        (slotFilter !== 'all' ? 'Choose All to clear the slot filter.' : 'Select another category.')));
    } else {
      content.append(element('h3', 'gear-result', 'Keeping ' + primary.fullName),
        element('p', 'gear-note', 'Choose a different weapon from the list. The sacrifice is permanently consumed.'));
    }
    list.scrollTop = scroll;
    if (focusKey) {
      const key = confirming ? 'cancel' : focusKey === 'submit' ? selection : focusKey;
      const next = [...host.querySelectorAll('[data-gear-key]')].find(btn => btn.dataset.gearKey === key && !btn.disabled);
      (next || list.querySelector('button') || filters.firstChild).focus({ preventScroll: true });
      document.activeElement.scrollIntoView({ block: 'nearest' });
    }
  }
  render(initialItem?.uid);
}
