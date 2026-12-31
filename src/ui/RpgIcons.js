/**
 * Inline SVG visual cues for Husar Souls items, runes, skills, NPCs, and RPG tabs.
 * Uses DOM node creation (createElementNS) so no unsafe HTML injection is required.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      node.setAttribute(k, String(v));
    }
  }
  return node;
}

function buildSvg(viewBox = '0 0 24 24', className = 'rpg-svg-icon', color = null) {
  const svg = svgEl('svg', {
    viewBox,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: className,
  });
  if (color) svg.style.color = color;
  return svg;
}

export function createWeaponIcon(templateId, color = null, className = 'rpg-svg-icon') {
  const svg = buildSvg('0 0 24 24', className, color);
  switch (templateId) {
    case 'cinder_claymore': {
      // Flaming curved saber
      svg.appendChild(svgEl('path', { d: 'M19 3c-2.5 5-6 9.5-11 13l-2-2C9.5 9.5 14 5.5 19 3z', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M5 19l3-3M4.5 15.5l4 4M3.5 20.5l2-2' }));
      svg.appendChild(svgEl('path', { d: 'M15.5 6.5c1.5-.8 2.8-.2 3.2 1.2' }));
      break;
    }
    case 'vanguard_halberd': {
      // Slender piercing estoc / rapier
      svg.appendChild(svgEl('path', { d: 'M20 4L7.5 16.5' }));
      svg.appendChild(svgEl('path', { d: 'M20 4l-3.2 1.2-9.5 9.5' }));
      svg.appendChild(svgEl('path', { d: 'M6 14c1.2 1.2 2.8 2.8 4 4M4 20l3-3' }));
      svg.appendChild(svgEl('circle', { cx: '4', cy: '20', r: '1.1', fill: 'currentColor' }));
      break;
    }
    case 'astral_szabla': {
      // Crescent moon astral szabla
      svg.appendChild(svgEl('path', { d: 'M19.5 3.5c-4 2.2-8.5 7-11.5 12.2l1.8 1.8c5.2-3 8.8-8.2 9.7-14z', fill: 'currentColor', 'fill-opacity': '0.22' }));
      svg.appendChild(svgEl('path', { d: 'M5.5 15.5l3 3M4 20l2.5-2.5' }));
      svg.appendChild(svgEl('path', { d: 'M7 5l.8 1.8L9.6 7.5 7.8 8.2 7 10l-.8-1.8L4.4 7.5l1.8-.7z', fill: 'currentColor', stroke: 'none' }));
      break;
    }
    case 'abyssal_executioner': {
      // Broad heavy executioner blade
      svg.appendChild(svgEl('path', { d: 'M18.5 3.5l2 2-10 10.5-3-3L18.5 3.5z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M14 8l2 2M5.5 14.5l4 4M3.5 20.5l3-3' }));
      break;
    }
    case 'winged_sovereign': {
      // Winged royal blade
      svg.appendChild(svgEl('path', { d: 'M19.5 3.5l-10 11.5-2.2-2.2L19.5 3.5z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M5 13c1.6.2 3.2 1 4.2 2.2 1.2 1 2 2.6 2.2 4.2' }));
      svg.appendChild(svgEl('path', { d: 'M3.8 20.2l3.4-3.4M10.5 7.5l-3.5-1.5 1.5 3.5' }));
      break;
    }
    case 'ascended_seraph': {
      // Radiant mythic seraph relic blade
      svg.appendChild(svgEl('path', { d: 'M12 2l2.3 10.5L12 16l-2.3-3.5L12 2z', fill: 'currentColor', 'fill-opacity': '0.28' }));
      svg.appendChild(svgEl('path', { d: 'M6.5 14.5h11M12 16v5.5M9.5 21.5h5' }));
      svg.appendChild(svgEl('path', { d: 'M4.5 8.5c2 0 3.5 1.4 4.2 3.2M19.5 8.5c-2 0-3.5 1.4-4.2 3.2' }));
      break;
    }
    case 'iron_saber':
    default: {
      // Classic curved Husar szabla
      svg.appendChild(svgEl('path', { d: 'M19 4c-3.2 2.4-7.4 6.8-10.8 11.5l1.6 1.6C14.5 13.7 17.8 9 19 4z', fill: 'currentColor', 'fill-opacity': '0.18' }));
      svg.appendChild(svgEl('path', { d: 'M6 15l3 3M4 20l2.8-2.8' }));
      break;
    }
  }
  return svg;
}

function inferArmorSlot(templateId) {
  if (!templateId) return 'chest';
  if (/(szyszak|sallet|barbute|diadem|crown|helm)/.test(templateId)) return 'head';
  if (/(buckler|shield|targe|greatshield)/.test(templateId)) return 'shield';
  if (/(vambrace|glove|gauntlet|fist)/.test(templateId)) return 'hands';
  if (/(greave|boot|cuisse|sabaton)/.test(templateId)) return 'legs';
  return 'chest';
}

export function createArmorIcon(templateId, color = null, className = 'rpg-svg-icon', slotOverride = null) {
  const svg = buildSvg('0 0 24 24', className, color);
  const slot = slotOverride || inferArmorSlot(templateId);

  if (slot === 'head') {
    if (templateId === 'sovereign_crown') {
      svg.appendChild(svgEl('path', { d: 'M4 17l1.5-9 4 4L12 6l2.5 6 4-4L20 17H4z', fill: 'currentColor', 'fill-opacity': '0.26' }));
      svg.appendChild(svgEl('path', { d: 'M4 19h16' }));
    } else if (templateId === 'astral_diadem') {
      svg.appendChild(svgEl('path', { d: 'M4 16c1.5-5 4.5-8 8-8s6.5 3 8 8', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M12 4l2 4-2 4-2-4 2-4z', fill: 'currentColor', 'fill-opacity': '0.32' }));
      svg.appendChild(svgEl('path', { d: 'M4 16h16' }));
    } else {
      // Crested Szyszak / Sallet / Barbute helm
      svg.appendChild(svgEl('path', { d: 'M5 14c0-4.5 3.1-8 7-8s7 3.5 7 8v3l-4 2-3-2-3 2-4-2v-3z', fill: 'currentColor', 'fill-opacity': '0.22' }));
      svg.appendChild(svgEl('path', { d: 'M12 3v3M8 13h8M12 13v4' }));
    }
    return svg;
  }

  if (slot === 'shield') {
    if (templateId === 'oak_buckler') {
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '7.5', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '2.2', fill: 'currentColor', 'fill-opacity': '0.45' }));
    } else if (templateId === 'cinder_tower_shield') {
      svg.appendChild(svgEl('path', { d: 'M5.5 4h13v11L12 20.5 5.5 15V4z', fill: 'currentColor', 'fill-opacity': '0.26' }));
      svg.appendChild(svgEl('path', { d: 'M12 7v10M8 10.5h8' }));
    } else {
      svg.appendChild(svgEl('path', { d: 'M12 3l7 2.8v5.8c0 4.5-3 7.8-7 9.4-4-1.6-7-4.9-7-9.4V5.8L12 3z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M12 7v10M8.5 10.5h7' }));
    }
    return svg;
  }

  if (slot === 'hands') {
    // Gauntlet / armored glove
    svg.appendChild(svgEl('path', { d: 'M7 11V6.5a1.5 1.5 0 0 1 3 0V10M10 9V5.5a1.5 1.5 0 0 1 3 0V10M13 9.5V6.5a1.5 1.5 0 0 1 3 0V12l2-1.2a1.4 1.4 0 0 1 1.7 2.2l-3.2 4.6a4 4 0 0 1-3.3 1.9H10a4 4 0 0 1-4-4V12a1.5 1.5 0 0 1 1-1z', fill: 'currentColor', 'fill-opacity': '0.22' }));
    svg.appendChild(svgEl('path', { d: 'M7.5 15h8' }));
    return svg;
  }

  if (slot === 'legs') {
    // Plated greaves / boots
    svg.appendChild(svgEl('path', { d: 'M7 4h4v12l2 2.5v1.5H5.5v-2L7 16V4zM13.5 4h4v12l2 2.5v1.5H12v-2l1.5-2V4z', fill: 'currentColor', 'fill-opacity': '0.22' }));
    svg.appendChild(svgEl('path', { d: 'M7 10h4M13.5 10h4' }));
    return svg;
  }

  switch (templateId) {
    case 'bastion_brigandine': {
      // Agile studded brigandine vest
      svg.appendChild(svgEl('path', { d: 'M7 4l2.5 1.5h5L17 4l2.5 3.5-2 2.5v9.5L12 21l-5.5-1.5V10L4.5 7.5 7 4z', fill: 'currentColor', 'fill-opacity': '0.16' }));
      svg.appendChild(svgEl('path', { d: 'M12 6v14M9.5 9.5h5M9.5 13.5h5' }));
      break;
    }
    case 'tempered_husar_plate': {
      // Heavy winged pauldrons & breastplate
      svg.appendChild(svgEl('path', { d: 'M3.5 7.5L7 4l3 1.8h4L17 4l3.5 3.5-2.5 3.5v8L12 21l-6-2v-8L3.5 7.5z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M8 10.5l4 2.5 4-2.5M12 13v8' }));
      break;
    }
    case 'cinder_ward_mantle': {
      // Battlemage hooded mantle & ward sigil
      svg.appendChild(svgEl('path', { d: 'M12 3l4.5 4 3.5 11.5L12 21l-8-2.5L7.5 7 12 3z', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M12 8.5l2.5 3.5-2.5 3.5-2.5-3.5 2.5-3.5z' }));
      break;
    }
    case 'sovereign_aegis': {
      // Winged Sovereign Aegis crest & cuirass
      svg.appendChild(svgEl('path', { d: 'M4 5.5l4-2 4 2 4-2 4 2-2 10.5L12 21l-6-5L4 5.5z', fill: 'currentColor', 'fill-opacity': '0.26' }));
      svg.appendChild(svgEl('path', { d: 'M8.5 9.5L12 7.5l3.5 2M12 7.5V18M9 13h6' }));
      break;
    }
    case 'ash_cuirass':
    default: {
      // Standard Husar iron cuirass
      svg.appendChild(svgEl('path', { d: 'M7 4l2.5 1.8h5L17 4l2 3.5-1.8 2.5V18L12 20.5 6.8 18V10L5 7.5 7 4z', fill: 'currentColor', 'fill-opacity': '0.16' }));
      svg.appendChild(svgEl('path', { d: 'M8.5 11.5h7' }));
      break;
    }
  }
  return svg;
}

export function createItemIcon(item, className = 'rpg-svg-icon') {
  if (!item) return createWeaponIcon('iron_saber', null, className);
  const templateId = item.templateId || item.id;
  const inferredSlot = item.slot || item.template?.slot || inferArmorSlot(templateId);
  const isArmor =
    item.kind === 'armor' ||
    inferredSlot !== 'chest' ||
    /(cuirass|brigandine|plate|mantle|aegis)/.test(templateId || '');
  const color = item.rune?.cssColor || null;
  return isArmor
    ? createArmorIcon(templateId, color, className, inferredSlot)
    : createWeaponIcon(templateId, color, className);
}

export function createRuneIcon(runeId, color = null, className = 'rpg-svg-icon') {
  const svg = buildSvg('0 0 24 24', className, color);
  switch (runeId) {
    case 'ember_rune': {
      svg.appendChild(svgEl('path', { d: 'M12 3c2.8 3.2 5 6.2 5 9.8A5 5 0 1 1 7 12.8c0-1.8.8-3.6 2-5.1.2 1.6 1.2 2.6 2.3 2.8-.4-2.5.1-5.2.7-7.5z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      break;
    }
    case 'astral_rune': {
      svg.appendChild(svgEl('path', { d: 'M12 2.5l2.2 6.6L21 11.5l-6.8 2.4L12 20.5l-2.2-6.6L3 11.5l6.8-2.4L12 2.5z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '11.5', r: '2.2' }));
      break;
    }
    case 'storm_rune': {
      svg.appendChild(svgEl('path', { d: 'M13.5 2.5L6.5 13h5l-1 8.5L17.5 11h-5l1-8.5z', fill: 'currentColor', 'fill-opacity': '0.26' }));
      break;
    }
    case 'blood_rune': {
      svg.appendChild(svgEl('path', { d: 'M12 3.2C9.5 7.4 6.5 10.7 6.5 14.5a5.5 5.5 0 1 0 11 0c0-3.8-3-7.1-5.5-11.3z', fill: 'currentColor', 'fill-opacity': '0.26' }));
      svg.appendChild(svgEl('path', { d: 'M9.8 14.5a2.4 2.4 0 0 0 2.2 2.2' }));
      break;
    }
    default: {
      svg.appendChild(svgEl('polygon', { points: '12 3 19 12 12 21 5 12', fill: 'currentColor', 'fill-opacity': '0.2' }));
      break;
    }
  }
  return svg;
}

export function createSkillIcon(skillId, color = null, className = 'rpg-svg-icon') {
  const svg = buildSvg('0 0 24 24', className, color);
  switch (skillId) {
    case 'speedup': {
      // Quicksilver winged bolt
      svg.appendChild(svgEl('path', { d: 'M14 2.5L6.5 13h5.2L10.3 21.5 18 10.8h-5.2L14 2.5z', fill: 'currentColor', 'fill-opacity': '0.25' }));
      svg.appendChild(svgEl('path', { d: 'M3 8h3.5M2.5 12h2.5' }));
      break;
    }
    case 'defense': {
      // Aegis Bastion shield
      svg.appendChild(svgEl('path', { d: 'M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6L12 3z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M12 7v9M8.5 11.5h7' }));
      break;
    }
    case 'absorption': {
      // Soul Absorption spiral / diamond
      svg.appendChild(svgEl('path', { d: 'M12 3l6 9-6 9-6-9 6-9z', fill: 'currentColor', 'fill-opacity': '0.22' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '2.4' }));
      break;
    }
    case 'lance': {
      // Piercing Soul Lance spear thrust
      svg.appendChild(svgEl('path', { d: 'M20 4l-4.5 9.5-5-5L20 4z', fill: 'currentColor', 'fill-opacity': '0.28' }));
      svg.appendChild(svgEl('path', { d: 'M4 20l9-9M7.5 13.5l3 3M11 7l1.8 1.8' }));
      break;
    }
    case 'offensive':
    default: {
      // Soul Cleave crescent blade wave
      svg.appendChild(svgEl('path', { d: 'M4.5 16.5C8.5 9.5 14 5.5 20.5 4.5c-2 5.8-6.5 10.8-13 13.8l-3-1.8z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M4 19.5c5.5 1 11.5-.8 16-5.2' }));
      break;
    }
  }
  return svg;
}

export function createNpcIcon(npcId, color = null, className = 'rpg-svg-icon') {
  const svg = buildSvg('0 0 24 24', className, color);
  switch (npcId) {
    case 'vespera': {
      // Crystal Runesmith orb & crescent spire
      svg.appendChild(svgEl('circle', { cx: '12', cy: '10', r: '5', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M12 2.5v2M12 15v6.5M8.5 21.5h7M6 7.5L4.5 6M18 7.5L19.5 6' }));
      break;
    }
    case 'torin': {
      // Forgemaster anvil & hammer
      svg.appendChild(svgEl('path', { d: 'M4 10h14l2.5 2.5-3.5 1.5v3h2v2.5H5V17h2v-3L4 12.5V10z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M9 6.5h6l1 2H8l1-2zM12 4v2.5' }));
      break;
    }
    case 'halvar':
    default: {
      // Armorer sword & shield crest
      svg.appendChild(svgEl('path', { d: 'M12 3.5l6.5 2.6v4.8c0 4-2.8 7.3-6.5 8.6-3.7-1.3-6.5-4.6-6.5-8.6V6.1L12 3.5z', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M9.5 13.5l5-5M13 8.5h1.5V10' }));
      break;
    }
  }
  return svg;
}

export function createUiIcon(kind, color = null, className = 'rpg-svg-icon') {
  const svg = buildSvg('0 0 24 24', className, color);
  switch (kind) {
    case 'stats': {
      svg.appendChild(svgEl('path', { d: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6' }));
      break;
    }
    case 'items': {
      svg.appendChild(svgEl('path', { d: 'M6 7h12l1.5 13h-15L6 7z', fill: 'currentColor', 'fill-opacity': '0.18' }));
      svg.appendChild(svgEl('path', { d: 'M9 7V5.5a3 3 0 0 1 6 0V7M9 12h6' }));
      break;
    }
    case 'skills': {
      svg.appendChild(svgEl('path', { d: 'M12 2.5l2.4 6.1L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2.5z', fill: 'currentColor', 'fill-opacity': '0.22' }));
      break;
    }
    case 'quests': {
      svg.appendChild(svgEl('path', { d: 'M6.5 4h11a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 17.5 20h-11A1.5 1.5 0 0 1 5 18.5v-13A1.5 1.5 0 0 1 6.5 4z', fill: 'currentColor', 'fill-opacity': '0.16' }));
      svg.appendChild(svgEl('path', { d: 'M8.5 9h7M8.5 13h7M8.5 16.5h4.5' }));
      break;
    }
    case 'records': {
      svg.appendChild(svgEl('path', { d: 'M8 4h8v5a4 4 0 0 1-8 0V4z', fill: 'currentColor', 'fill-opacity': '0.2' }));
      svg.appendChild(svgEl('path', { d: 'M8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4' }));
      break;
    }
    case 'menu': {
      svg.appendChild(svgEl('path', { d: 'M4 7h16M4 12h16M4 17h16' }));
      break;
    }
    case 'gamble': {
      svg.appendChild(svgEl('rect', { x: '4', y: '4', width: '16', height: '16', rx: '2', fill: 'currentColor', 'fill-opacity': '0.16' }));
      svg.appendChild(svgEl('circle', { cx: '9', cy: '9', r: '1.1', fill: 'currentColor' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '1.1', fill: 'currentColor' }));
      svg.appendChild(svgEl('circle', { cx: '15', cy: '15', r: '1.1', fill: 'currentColor' }));
      break;
    }
    case 'enchant': {
      svg.appendChild(svgEl('path', { d: 'M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z', fill: 'currentColor', 'fill-opacity': '0.24' }));
      svg.appendChild(svgEl('path', { d: 'M18.5 15.5l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z', fill: 'currentColor', stroke: 'none' }));
      break;
    }
    case 'souls':
    default: {
      svg.appendChild(svgEl('polygon', { points: '12 2.5 19.5 12 12 21.5 4.5 12', fill: 'currentColor', 'fill-opacity': '0.22' }));
      break;
    }
  }
  return svg;
}
