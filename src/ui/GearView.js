export function element(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

export const pct = n => Math.round(n * 100) + '%';
export const attributes = {
  weapon: [
    ['Attack bonus', 'totalBonusDamage'], ['Magic', 'magicBonus', pct],
    ['Critical chance', 'critBonus', pct], ['Extra reach', 'reachBonus', n => n.toFixed(2) + ' m'],
    ['Stagger', 'staggerMult', pct], ['Heavy bonus', 'heavyBonus', pct],
    ['Life steal', 'lifesteal'], ['Soul gain', 'soulMult', pct],
  ],
  armor: [
    ['Vitality bonus', 'bonusHp'], ['Stamina bonus', 'bonusStamina'],
    ['Attack bonus', 'bonusAttack'],
    ['Defense', 'mitigation', pct], ['Magic', 'magicBonus', pct],
    ['Movement', 'moveSpeedMult', pct], ['Stamina recovery', 'staminaRegenMult', pct],
    ['Hazard resistance', 'hazardResist', pct], ['Soul gain', 'soulMult', pct],
  ],
};

export function itemTooltip(item) {
  const lines = attributes[item.kind].filter(([,key]) => item[key])
    .map(([label, key, format = String]) => label + ' · ' + format(item[key]));
  return [item.fullName, item.template?.desc, ...lines, item.rune?.name].filter(Boolean).join('\n');
}
