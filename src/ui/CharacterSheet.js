import { combatProfile } from '../systems/CombatProfile.js';
import { createItemIcon } from './RpgIcons.js';
import { element, itemTooltip } from './GearView.js';

function amount(value, unit, delta = false) {
  const n = Number((value * (unit === '%' ? 100 : 1)).toFixed(2));
  if (delta && !n) return '—';
  return (delta && n > 0 ? '+' : '') + n + unit;
}

export function characterSheet(data, inspect) {
  const { derived, snapshot, player, skillStats, gameState, practiceState, firstStrike } = data;
  const sheet = element('section', 'character-sheet');
  const loadout = element('div', 'loadout');
  loadout.append(element('h3', '', 'Worn equipment'));
  for (const piece of [derived.weapon, ...derived.equippedArmorPieces]) {
    const button = element('button', 'gear-button worn-item');
    button.type = 'button';
    button.style.setProperty('--rarity', snapshot.rarityColors[piece.displayRarity]);
    const copy = element('span', '');
    copy.append(element('small', '', (piece.slotLabel || 'Main hand') + ' · ' + piece.displayRarity + ' · T' + piece.tier),
      element('strong', '', piece.fullName));
    button.append(createItemIcon(piece), copy, element('span', '', '›'));
    button.title = itemTooltip(piece);
    button.onclick = () => inspect(piece);
    loadout.append(button);
  }
  loadout.append(element('p', 'gear-note', 'Select a slot to compare replacements.'));
  const ledger = element('div', 'ledger');
  const resources = element('div', 'sheet-resources');
  for (const [label, current, max] of [
    ['Vitality', Math.ceil(player.hp), player.maxHp], ['Soul', Math.floor(player.soul), player.maxSoul],
    ['Stamina', Math.floor(player.stamina), player.maxStamina], ['Estus', player.estusCharges, player.maxEstus],
  ]) {
    const item = element('div', '');
    item.append(element('small', '', label), element('strong', '', current + ' / ' + max));
    resources.append(item);
  }
  ledger.append(resources);
  const boost = gameState.practiceMode && practiceState.infResources;
  const effects = [
    ['Quicksilver Rush', player.speedBuffTimer], ['Aegis Bastion', player.defenseBuffTimer],
    ['Soul Shatter', player.soulShatterTimer],
  ].filter(([,time]) => time > 0).map(([name,time]) => name + ' · ' + time.toFixed(1) + 's');
  if (boost) effects.push('Practice recovery');
  if (effects.length) ledger.append(element('p', 'sheet-effects', effects.join('   /   ')));
  const table = element('table', 'profile-table');
  const header = table.createTHead().insertRow();
  for (const text of ['Attribute', 'Base', 'Gear', 'Effects', 'Total']) header.append(element('th', '', text));
  const body = table.createTBody();
  for (const [name, base, worn, final = worn, unit = ''] of combatProfile(firstStrike, derived, player, skillStats, boost)) {
    const row = body.insertRow();
    row.append(element('th', '', name), element('td', '', amount(base, unit)),
      element('td', '', amount(worn - base, unit, true)),
      element('td', '', amount(final - worn, unit, true)), element('td', '', amount(final, unit)));
  }
  for (const row of body.rows) {
    for (let i = 1; i < row.cells.length; i++) row.cells[i].dataset.column = header.cells[i].textContent;
  }
  ledger.append(table, element('p', 'gear-note', 'Gear and effects show changes after caps. Percentage changes are in points.'),
    element('strong', '', 'Slain this run · ' + gameState.kills + '     /     Total deaths · ' + gameState.deaths));
  sheet.append(loadout, ledger);
  return sheet;
}
