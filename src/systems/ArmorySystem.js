const ARMORY_STORAGE_KEY = 'husar_souls_armory_v1';

export const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Mythic'];

export const RARITY_COLORS = {
  Common: '#b8b2a6',
  Uncommon: '#5ce08e',
  Rare: '#56cfff',
  Epic: '#c77dff',
  Mythic: '#ffb838',
};

export const ARMOR_SLOTS = ['head', 'chest', 'shield', 'hands', 'legs'];

export const ARMOR_SLOT_LABELS = {
  head: 'Helm',
  chest: 'Armor',
  shield: 'Shield',
  hands: 'Gauntlets',
  legs: 'Greaves',
};

const STARTER_ARMOR_BY_SLOT = {
  head: 'iron_szyszak',
  chest: 'ash_cuirass',
  shield: 'oak_buckler',
  hands: 'worn_vambraces',
  legs: 'iron_greaves',
};

export const WEAPON_TEMPLATES = [
  {
    id: 'iron_saber',
    name: 'Iron Husar Saber',
    tier: 1,
    rarity: 'Common',
    cost: 0,
    baseDamage: 0,
    magicPower: 0.0,
    reachBonus: 0.0,
    critBonus: 0.04,
    staggerMult: 1.0,
    soulMult: 1.0,
    bladeScale: 1.0,
    bladeColor: 0xd8e0ec,
    bladeEmissive: 0x1a2230,
    desc: 'Balanced curved cavalry szabla of the Winged Husars.',
  },
  {
    id: 'cinder_claymore',
    name: 'Cinderbrand Saber',
    tier: 1,
    rarity: 'Uncommon',
    cost: 90,
    baseDamage: 5,
    magicPower: 0.08,
    reachBonus: 0.1,
    critBonus: 0.07,
    staggerMult: 1.1,
    soulMult: 1.0,
    bladeScale: 1.07,
    bladeColor: 0xe6c1a3,
    bladeEmissive: 0x6b220c,
    desc: 'Quenched in citadel ash; reliable early-wave blade (+8% Magic Power).',
  },
  {
    id: 'vanguard_halberd',
    name: 'Vanguard Estoc',
    tier: 2,
    rarity: 'Rare',
    cost: 180,
    baseDamage: 11,
    magicPower: 0.1,
    reachBonus: 0.26,
    critBonus: 0.15,
    staggerMult: 1.16,
    soulMult: 1.05,
    bladeScale: 1.16,
    bladeColor: 0xc8e4ff,
    bladeEmissive: 0x224a78,
    desc: 'Long armor-piercing dueling blade (+15% Crit, +0.26m Reach).',
  },
  {
    id: 'astral_szabla',
    name: 'Astral Moon-Szabla',
    tier: 2,
    rarity: 'Rare',
    cost: 210,
    baseDamage: 9,
    magicPower: 0.28,
    reachBonus: 0.16,
    critBonus: 0.1,
    staggerMult: 1.1,
    soulMult: 1.25,
    bladeScale: 1.12,
    bladeColor: 0x9cf0ff,
    bladeEmissive: 0x1e6b8f,
    desc: 'Arcane spirit conduit (+28% Magic Power, +25% Soul Rate).',
  },
  {
    id: 'abyssal_executioner',
    name: 'Abyssal Executioner',
    tier: 3,
    rarity: 'Epic',
    cost: 340,
    baseDamage: 19,
    magicPower: 0.12,
    reachBonus: 0.32,
    critBonus: 0.18,
    staggerMult: 1.32,
    soulMult: 1.12,
    bladeScale: 1.24,
    bladeColor: 0xd9a7bc,
    bladeEmissive: 0x701032,
    desc: 'Heavy execution blade built to shatter poise & stagger bosses.',
  },
  {
    id: 'winged_sovereign',
    name: 'Winged Sovereign Blade',
    tier: 4,
    rarity: 'Epic',
    cost: 520,
    baseDamage: 26,
    magicPower: 0.26,
    reachBonus: 0.4,
    critBonus: 0.22,
    staggerMult: 1.36,
    soulMult: 1.25,
    bladeScale: 1.32,
    bladeColor: 0xffe49e,
    bladeEmissive: 0x8f5614,
    desc: 'Masterwork golden-steel reliquary balancing martial might & Magic Power.',
  },
  {
    id: 'ascended_seraph',
    name: 'Ascended Seraph Relic',
    tier: 5,
    rarity: 'Mythic',
    cost: 950,
    baseDamage: 36,
    magicPower: 0.38,
    reachBonus: 0.5,
    critBonus: 0.28,
    staggerMult: 1.45,
    soulMult: 1.38,
    bladeScale: 1.42,
    bladeColor: 0xfff5d6,
    bladeEmissive: 0xd98a1a,
    desc: 'Mythic pinnacle forged via Tier-4 fusion (+36 ATK, +38% Magic Power).',
  },
];

export const ARMOR_TEMPLATES = [
  // ---- CHEST ARMOR (body) ----
  {
    id: 'ash_cuirass',
    slot: 'chest',
    name: 'Ash-Worn Cuirass',
    tier: 1,
    rarity: 'Common',
    cost: 0,
    bonusHp: 0,
    bonusStamina: 0,
    mitigation: 0.0,
    magicPower: 0.0,
    staminaRegenMult: 1.0,
    moveSpeedMult: 1.0,
    hazardResist: 0.0,
    soulMult: 1.0,
    steelColor: 0x525866,
    brassColor: 0xc99a45,
    cloakColor: 0x7b1822,
    desc: 'Standard medium iron cuirass worn into the Ash Citadel.',
  },
  {
    id: 'bastion_brigandine',
    slot: 'chest',
    name: 'Brigandine of the Bastion',
    tier: 1,
    rarity: 'Uncommon',
    cost: 95,
    bonusHp: 25,
    bonusStamina: 18,
    mitigation: 0.08,
    magicPower: 0.06,
    staminaRegenMult: 1.14,
    moveSpeedMult: 1.06,
    hazardResist: 0.08,
    soulMult: 1.02,
    steelColor: 0x625a52,
    brassColor: 0xd49c48,
    cloakColor: 0x58241c,
    desc: 'Light skirmisher harness boosting dodge speed (+6%) and Stamina regen.',
  },
  {
    id: 'tempered_husar_plate',
    slot: 'chest',
    name: 'Tempered Husar Plate',
    tier: 2,
    rarity: 'Rare',
    cost: 195,
    bonusHp: 65,
    bonusStamina: 12,
    mitigation: 0.18,
    magicPower: 0.08,
    staminaRegenMult: 0.94,
    moveSpeedMult: 0.96,
    hazardResist: 0.16,
    soulMult: 1.06,
    steelColor: 0x8693a8,
    brassColor: 0xe8bd66,
    cloakColor: 0x941628,
    desc: 'Heavy winged plate: high Vitality & 18% DEF, slight weight penalty (-4% SPD).',
  },
  {
    id: 'cinder_ward_mantle',
    slot: 'chest',
    name: 'Cinder-Ward Mantle',
    tier: 3,
    rarity: 'Epic',
    cost: 315,
    bonusHp: 85,
    bonusStamina: 24,
    mitigation: 0.22,
    magicPower: 0.2,
    staminaRegenMult: 1.08,
    moveSpeedMult: 1.02,
    hazardResist: 0.45,
    soulMult: 1.16,
    steelColor: 0x3b2c32,
    brassColor: 0xff8b42,
    cloakColor: 0xb52b18,
    desc: 'Battlemage carapace (+20% Magic Power, +45% Trap/Ember Ward).',
  },
  {
    id: 'sovereign_aegis',
    slot: 'chest',
    name: 'Sovereign Winged Aegis',
    tier: 4,
    rarity: 'Mythic',
    cost: 490,
    bonusHp: 125,
    bonusStamina: 32,
    mitigation: 0.3,
    magicPower: 0.28,
    staminaRegenMult: 1.12,
    moveSpeedMult: 1.03,
    hazardResist: 0.42,
    soulMult: 1.25,
    steelColor: 0xbec7d6,
    brassColor: 0xffd76b,
    cloakColor: 0x1e4d6b,
    desc: 'Mythic sovereign regalia amplifying Vitality, DEF, Magic Power & Soul harvest.',
  },

  // ---- HEAD (helms & crowns) ----
  {
    id: 'iron_szyszak',
    slot: 'head',
    name: 'Iron Szyszak Helm',
    tier: 1,
    rarity: 'Common',
    cost: 0,
    bonusHp: 0,
    bonusStamina: 0,
    mitigation: 0.0,
    magicPower: 0.0,
    staminaRegenMult: 1.0,
    moveSpeedMult: 1.0,
    hazardResist: 0.0,
    soulMult: 1.0,
    helmColor: 0x565c6a,
    crestColor: 0x7b1822,
    desc: 'Standard lobster-tail cavalry helmet worn by Husar recruits.',
  },
  {
    id: 'winged_sallet',
    slot: 'head',
    name: 'Winged Vanguard Sallet',
    tier: 1,
    rarity: 'Uncommon',
    cost: 70,
    bonusHp: 18,
    bonusStamina: 8,
    mitigation: 0.04,
    magicPower: 0.05,
    staminaRegenMult: 1.04,
    moveSpeedMult: 1.02,
    hazardResist: 0.06,
    soulMult: 1.04,
    helmColor: 0x7f8ca0,
    crestColor: 0xc22a38,
    desc: 'Swept steel sallet granting nimble poise and sharper focus.',
  },
  {
    id: 'cinder_barbute',
    slot: 'head',
    name: 'Cinder-Forged Barbute',
    tier: 2,
    rarity: 'Rare',
    cost: 145,
    bonusHp: 34,
    bonusStamina: 10,
    mitigation: 0.07,
    magicPower: 0.08,
    staminaRegenMult: 1.02,
    moveSpeedMult: 1.0,
    hazardResist: 0.16,
    soulMult: 1.06,
    helmColor: 0x45353a,
    crestColor: 0xe66524,
    desc: 'Smoked citadel visor tempered against flame and embers.',
  },
  {
    id: 'astral_diadem',
    slot: 'head',
    name: 'Astral Soul-Diadem',
    tier: 3,
    rarity: 'Epic',
    cost: 255,
    bonusHp: 42,
    bonusStamina: 16,
    mitigation: 0.08,
    magicPower: 0.18,
    staminaRegenMult: 1.06,
    moveSpeedMult: 1.02,
    hazardResist: 0.12,
    soulMult: 1.14,
    helmColor: 0x6b8aa6,
    crestColor: 0x52dcff,
    desc: 'Rune-etched battle circlet amplifying Soul arts and harvest.',
  },
  {
    id: 'sovereign_crown',
    slot: 'head',
    name: 'Sovereign War-Crown',
    tier: 4,
    rarity: 'Mythic',
    cost: 410,
    bonusHp: 64,
    bonusStamina: 20,
    mitigation: 0.12,
    magicPower: 0.2,
    staminaRegenMult: 1.08,
    moveSpeedMult: 1.02,
    hazardResist: 0.18,
    soulMult: 1.18,
    helmColor: 0xd9c28c,
    crestColor: 0xffd75e,
    desc: 'Gilded helm of the immortal captain, radiating stalwart command.',
  },

  // ---- SHIELD (off-hand defense) ----
  {
    id: 'oak_buckler',
    slot: 'shield',
    name: 'Ashwood Buckler',
    tier: 1,
    rarity: 'Common',
    cost: 0,
    bonusHp: 0,
    bonusStamina: 0,
    mitigation: 0.0,
    magicPower: 0.0,
    staminaRegenMult: 1.0,
    moveSpeedMult: 1.0,
    hazardResist: 0.0,
    soulMult: 1.0,
    shieldColor: 0x3b2f26,
    shieldRimColor: 0xb88f48,
    shieldScale: 0.96,
    desc: 'Iron-rimmed timber shield suited for swift parries.',
  },
  {
    id: 'iron_kite_shield',
    slot: 'shield',
    name: 'Iron Kite Shield',
    tier: 1,
    rarity: 'Uncommon',
    cost: 80,
    bonusHp: 22,
    bonusStamina: 8,
    mitigation: 0.05,
    magicPower: 0.0,
    staminaRegenMult: 1.0,
    moveSpeedMult: 0.99,
    hazardResist: 0.08,
    soulMult: 1.02,
    shieldColor: 0x454d5b,
    shieldRimColor: 0xd4a852,
    shieldScale: 1.03,
    desc: 'Tall reinforced kite shield deflecting heavy sweeping blows.',
  },
  {
    id: 'husar_targe',
    slot: 'shield',
    name: 'Winged Husar Targe',
    tier: 2,
    rarity: 'Rare',
    cost: 165,
    bonusHp: 38,
    bonusStamina: 14,
    mitigation: 0.09,
    magicPower: 0.04,
    staminaRegenMult: 1.02,
    moveSpeedMult: 1.0,
    hazardResist: 0.14,
    soulMult: 1.04,
    shieldColor: 0x6f1f2b,
    shieldRimColor: 0xebc366,
    shieldScale: 1.06,
    desc: 'Heraldic crimson targe prized by royal cavalry duelists.',
  },
  {
    id: 'cinder_tower_shield',
    slot: 'shield',
    name: 'Cinder-Bastion Greatshield',
    tier: 3,
    rarity: 'Epic',
    cost: 285,
    bonusHp: 58,
    bonusStamina: 16,
    mitigation: 0.13,
    magicPower: 0.06,
    staminaRegenMult: 0.97,
    moveSpeedMult: 0.98,
    hazardResist: 0.24,
    soulMult: 1.06,
    shieldColor: 0x2f252a,
    shieldRimColor: 0xff823c,
    shieldScale: 1.12,
    desc: 'Massive ember-warded bulwark built to weather boss slams.',
  },
  {
    id: 'seraph_aegis_shield',
    slot: 'shield',
    name: 'Seraphic Mirror Aegis',
    tier: 4,
    rarity: 'Mythic',
    cost: 440,
    bonusHp: 74,
    bonusStamina: 22,
    mitigation: 0.16,
    magicPower: 0.16,
    staminaRegenMult: 1.06,
    moveSpeedMult: 1.01,
    hazardResist: 0.28,
    soulMult: 1.12,
    shieldColor: 0x264863,
    shieldRimColor: 0xffe07d,
    shieldScale: 1.1,
    desc: 'Radiant mirrored shield weaving arcane ward into every parry.',
  },

  // ---- HANDS (gauntlets & vambraces) ----
  {
    id: 'worn_vambraces',
    slot: 'hands',
    name: 'Worn Steel Vambraces',
    tier: 1,
    rarity: 'Common',
    cost: 0,
    bonusHp: 0,
    bonusStamina: 0,
    bonusAttack: 0,
    mitigation: 0.0,
    magicPower: 0.0,
    staminaRegenMult: 1.0,
    moveSpeedMult: 1.0,
    hazardResist: 0.0,
    soulMult: 1.0,
    gauntletColor: 0x525866,
    desc: 'Riveted forearm plates offering dependable grip and poise.',
  },
  {
    id: 'brigandine_gloves',
    slot: 'hands',
    name: 'Skirmisher Leather Gloves',
    tier: 1,
    rarity: 'Uncommon',
    cost: 65,
    bonusHp: 12,
    bonusStamina: 10,
    bonusAttack: 2,
    mitigation: 0.02,
    magicPower: 0.02,
    staminaRegenMult: 1.06,
    moveSpeedMult: 1.01,
    hazardResist: 0.04,
    soulMult: 1.02,
    gauntletColor: 0x6c5442,
    desc: 'Supple riding gloves that lighten heavy swing recovery.',
  },
  {
    id: 'duelist_gauntlets',
    slot: 'hands',
    name: 'Vanguard Duelist Gauntlets',
    tier: 2,
    rarity: 'Rare',
    cost: 135,
    bonusHp: 22,
    bonusStamina: 14,
    bonusAttack: 4,
    mitigation: 0.04,
    magicPower: 0.04,
    staminaRegenMult: 1.06,
    moveSpeedMult: 1.01,
    hazardResist: 0.06,
    soulMult: 1.04,
    gauntletColor: 0x8999b0,
    desc: 'Articulated cavalry gauntlets adding crisp power to strikes.',
  },
  {
    id: 'ember_fists',
    slot: 'hands',
    name: 'Ember-Bound Gauntlets',
    tier: 3,
    rarity: 'Epic',
    cost: 245,
    bonusHp: 32,
    bonusStamina: 18,
    bonusAttack: 7,
    mitigation: 0.06,
    magicPower: 0.1,
    staminaRegenMult: 1.08,
    moveSpeedMult: 1.01,
    hazardResist: 0.18,
    soulMult: 1.08,
    gauntletColor: 0x4f302c,
    desc: 'Furnace-forged gauntlets radiating blistering strike force.',
  },
  {
    id: 'sovereign_gauntlets',
    slot: 'hands',
    name: 'Sovereign War-Gauntlets',
    tier: 4,
    rarity: 'Mythic',
    cost: 385,
    bonusHp: 46,
    bonusStamina: 24,
    bonusAttack: 11,
    mitigation: 0.09,
    magicPower: 0.14,
    staminaRegenMult: 1.1,
    moveSpeedMult: 1.02,
    hazardResist: 0.16,
    soulMult: 1.1,
    gauntletColor: 0xd0be8c,
    desc: 'Masterwork gilded gauntlets elevating every blade strike.',
  },

  // ---- LEGS (greaves & boots) ----
  {
    id: 'iron_greaves',
    slot: 'legs',
    name: 'Iron Riding Greaves',
    tier: 1,
    rarity: 'Common',
    cost: 0,
    bonusHp: 0,
    bonusStamina: 0,
    mitigation: 0.0,
    magicPower: 0.0,
    staminaRegenMult: 1.0,
    moveSpeedMult: 1.0,
    hazardResist: 0.0,
    soulMult: 1.0,
    greaveColor: 0x4e5462,
    desc: 'Standard plated shinguards built for enduring marches.',
  },
  {
    id: 'scout_boots',
    slot: 'legs',
    name: 'Outrider Stride Boots',
    tier: 1,
    rarity: 'Uncommon',
    cost: 65,
    bonusHp: 14,
    bonusStamina: 12,
    mitigation: 0.02,
    magicPower: 0.0,
    staminaRegenMult: 1.08,
    moveSpeedMult: 1.05,
    hazardResist: 0.06,
    soulMult: 1.02,
    greaveColor: 0x5c4c3f,
    desc: 'Agile buckled boots boosting sprint pace and dodge recovery.',
  },
  {
    id: 'husar_cuisse',
    slot: 'legs',
    name: 'Tempered Husar Greaves',
    tier: 2,
    rarity: 'Rare',
    cost: 140,
    bonusHp: 30,
    bonusStamina: 14,
    mitigation: 0.05,
    magicPower: 0.02,
    staminaRegenMult: 1.04,
    moveSpeedMult: 1.02,
    hazardResist: 0.14,
    soulMult: 1.04,
    greaveColor: 0x7c8a9e,
    desc: 'Layered cuisse and steel greaves shrugging off floor hazards.',
  },
  {
    id: 'ashwalker_sabatons',
    slot: 'legs',
    name: 'Ashwalker Sabatons',
    tier: 3,
    rarity: 'Epic',
    cost: 250,
    bonusHp: 42,
    bonusStamina: 20,
    mitigation: 0.07,
    magicPower: 0.08,
    staminaRegenMult: 1.1,
    moveSpeedMult: 1.06,
    hazardResist: 0.28,
    soulMult: 1.08,
    greaveColor: 0x3b3138,
    desc: 'Ember-shod sabatons built to glide swiftly across burning ground.',
  },
  {
    id: 'sovereign_greaves',
    slot: 'legs',
    name: 'Sovereign Stride Greaves',
    tier: 4,
    rarity: 'Mythic',
    cost: 390,
    bonusHp: 56,
    bonusStamina: 26,
    mitigation: 0.1,
    magicPower: 0.12,
    staminaRegenMult: 1.14,
    moveSpeedMult: 1.08,
    hazardResist: 0.26,
    soulMult: 1.12,
    greaveColor: 0xc2b698,
    desc: 'Gilded winged greaves lending effortless speed and iron poise.',
  },
];

export const RUNE_ENCHANTS = [
  {
    id: 'ember_rune',
    name: 'Ember Rune',
    cost: 75,
    colorHex: 0xff6b2b,
    cssColor: '#ff8a4d',
    bonusDmg: 5,
    bonusHp: 20,
    magicBonus: 0.06,
    staggerMult: 1.1,
    soulBonus: 0.0,
    lifesteal: 0,
    desc: '+5 ATK (or +20 HP on armor), +6% Magic Power & +10% Stagger.',
  },
  {
    id: 'astral_rune',
    name: 'Astral Soul Rune',
    cost: 90,
    colorHex: 0x56e2ff,
    cssColor: '#72eeff',
    bonusDmg: 3,
    bonusHp: 14,
    magicBonus: 0.2,
    staggerMult: 1.04,
    soulBonus: 0.2,
    lifesteal: 0,
    desc: '+20% Magic Power, +20% Soul Rate & +3 ATK (or +14 HP).',
  },
  {
    id: 'storm_rune',
    name: 'Stormbreaker Rune',
    cost: 100,
    colorHex: 0xffe066,
    cssColor: '#ffe378',
    bonusDmg: 4,
    bonusHp: 16,
    magicBonus: 0.1,
    staggerMult: 1.22,
    soulBonus: 0.08,
    lifesteal: 0,
    desc: '+22% Stagger Break, +10% Magic Power, +4 ATK & +8% Soul Rate.',
  },
  {
    id: 'blood_rune',
    name: 'Bloodletter Rune',
    cost: 115,
    colorHex: 0xff385e,
    cssColor: '#ff6682',
    bonusDmg: 4,
    bonusHp: 22,
    magicBonus: 0.08,
    staggerMult: 1.06,
    soulBonus: 0.05,
    lifesteal: 2,
    desc: 'Drains +2 HP per melee hit, +8% Magic Power (+4 ATK / +22 HP).',
  },
];

export const WEAPON_PREFIXES = [
  { id: 'heavy', name: 'Heavy', rarity: 'Common', weight: 22, dmgPct: 0.08, magicBonus: 0, critBonus: 0.02, soulBonus: 0, staggerBonus: 0.12, reachBonus: 0, lifesteal: 0, heavyBonus: 0.08 },
  { id: 'keen', name: 'Keen', rarity: 'Common', weight: 22, dmgPct: 0.06, magicBonus: 0.04, critBonus: 0.12, soulBonus: 0, staggerBonus: 0.04, reachBonus: 0.05, lifesteal: 0, heavyBonus: 0 },
  { id: 'soulbound', name: 'Soul-Reaping', rarity: 'Uncommon', weight: 16, dmgPct: 0.09, magicBonus: 0.14, critBonus: 0.04, soulBonus: 0.18, staggerBonus: 0.05, reachBonus: 0.05, lifesteal: 0, heavyBonus: 0.06 },
  { id: 'savage', name: 'Savage', rarity: 'Uncommon', weight: 16, dmgPct: 0.14, magicBonus: 0.04, critBonus: 0.07, soulBonus: 0, staggerBonus: 0.1, reachBonus: 0.05, lifesteal: 0, heavyBonus: 0.1 },
  { id: 'executioner', name: "Executioner's", rarity: 'Rare', weight: 10, dmgPct: 0.16, magicBonus: 0.08, critBonus: 0.14, soulBonus: 0.06, staggerBonus: 0.16, reachBonus: 0.08, lifesteal: 0, heavyBonus: 0.2 },
  { id: 'vampiric', name: 'Bloodthirsty', rarity: 'Rare', weight: 9, dmgPct: 0.13, magicBonus: 0.1, critBonus: 0.08, soulBonus: 0.08, staggerBonus: 0.08, reachBonus: 0.05, lifesteal: 3, heavyBonus: 0.08 },
  { id: 'astral_forged', name: 'Astral-Forged', rarity: 'Epic', weight: 6, dmgPct: 0.18, magicBonus: 0.22, critBonus: 0.12, soulBonus: 0.24, staggerBonus: 0.14, reachBonus: 0.14, lifesteal: 1, heavyBonus: 0.15 },
  { id: 'godslayer', name: "Godslayer's", rarity: 'Mythic', weight: 3, dmgPct: 0.26, magicBonus: 0.18, critBonus: 0.2, soulBonus: 0.18, staggerBonus: 0.22, reachBonus: 0.18, lifesteal: 3, heavyBonus: 0.24 },
];

export const ARMOR_PREFIXES = [
  { id: 'sturdy', name: 'Sturdy', rarity: 'Common', weight: 22, hpBonus: 16, magicBonus: 0, mitigationBonus: 0.03, regenBonus: 0.04, speedBonus: 0, soulBonus: 0, hazardBonus: 0.05 },
  { id: 'swift', name: 'Fleet-Footed', rarity: 'Common', weight: 20, hpBonus: 10, magicBonus: 0.04, mitigationBonus: 0.02, regenBonus: 0.12, speedBonus: 0.07, soulBonus: 0, hazardBonus: 0 },
  { id: 'stalwart', name: 'Stalwart', rarity: 'Uncommon', weight: 16, hpBonus: 28, magicBonus: 0.04, mitigationBonus: 0.06, regenBonus: 0.06, speedBonus: 0.01, soulBonus: 0, hazardBonus: 0.08 },
  { id: 'anchored', name: 'Soul-Anchored', rarity: 'Uncommon', weight: 15, hpBonus: 20, magicBonus: 0.14, mitigationBonus: 0.04, regenBonus: 0.08, speedBonus: 0.03, soulBonus: 0.18, hazardBonus: 0.08 },
  { id: 'emberward', name: 'Cinder-Ward', rarity: 'Rare', weight: 10, hpBonus: 36, magicBonus: 0.12, mitigationBonus: 0.07, regenBonus: 0.1, speedBonus: 0.03, soulBonus: 0.08, hazardBonus: 0.2 },
  { id: 'winged_wind', name: 'Seraphic', rarity: 'Epic', weight: 6, hpBonus: 48, magicBonus: 0.18, mitigationBonus: 0.09, regenBonus: 0.18, speedBonus: 0.08, soulBonus: 0.15, hazardBonus: 0.14 },
  { id: 'immortal', name: "Immortal's", rarity: 'Mythic', weight: 3, hpBonus: 68, magicBonus: 0.22, mitigationBonus: 0.12, regenBonus: 0.22, speedBonus: 0.1, soulBonus: 0.24, hazardBonus: 0.22 },
];

function getWeaponTemplate(id) {
  return WEAPON_TEMPLATES.find((w) => w.id === id) || WEAPON_TEMPLATES[0];
}

function getArmorTemplate(id) {
  return ARMOR_TEMPLATES.find((a) => a.id === id) || ARMOR_TEMPLATES[0];
}

function getRuneById(id) {
  return id ? RUNE_ENCHANTS.find((r) => r.id === id) || null : null;
}

function rollWeightedPrefix(pool, minRarityIndex = 0) {
  const filtered = pool.filter((p) => RARITY_ORDER.indexOf(p.rarity) >= minRarityIndex);
  const candidates = filtered.length > 0 ? filtered : pool;
  const totalWeight = candidates.reduce((acc, p) => acc + p.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const p of candidates) {
    roll -= p.weight;
    if (roll <= 0) return { ...p };
  }
  return { ...candidates[candidates.length - 1] };
}

export function createArmorySystem() {
  let nextUid = 100;

  function makeUid(prefix) {
    nextUid += 1;
    return `${prefix}_${Date.now().toString(36)}_${nextUid}`;
  }

  function createWeaponInstance(templateId, overrides = {}) {
    const tpl = getWeaponTemplate(templateId);
    return {
      uid: overrides.uid || makeUid('wpn'),
      kind: 'weapon',
      templateId: tpl.id,
      tier: overrides.tier ?? tpl.tier,
      enchantLevel: overrides.enchantLevel ?? 0,
      mergeBonusDmg: overrides.mergeBonusDmg ?? 0,
      mergeRank: overrides.mergeRank ?? 0,
      runeId: overrides.runeId ?? null,
      prefix: overrides.prefix ? { ...overrides.prefix } : null,
    };
  }

  function createArmorInstance(templateId, overrides = {}) {
    const tpl = getArmorTemplate(templateId);
    return {
      uid: overrides.uid || makeUid('arm'),
      kind: 'armor',
      slot: tpl.slot || 'chest',
      templateId: tpl.id,
      tier: overrides.tier ?? tpl.tier,
      enchantLevel: overrides.enchantLevel ?? 0,
      runeId: overrides.runeId ?? null,
      prefix: overrides.prefix ? { ...overrides.prefix } : null,
    };
  }

  function createDefaultState() {
    const starterWeapon = createWeaponInstance('iron_saber', { uid: 'wpn_starter' });
    const armors = [];
    const equippedArmorUids = {};
    for (const slot of ARMOR_SLOTS) {
      const uid = slot === 'chest' ? 'arm_starter' : `arm_starter_${slot}`;
      const piece = createArmorInstance(STARTER_ARMOR_BY_SLOT[slot], { uid });
      armors.push(piece);
      equippedArmorUids[slot] = piece.uid;
    }
    return {
      soulsBalance: 120,
      weapons: [starterWeapon],
      armors,
      equippedWeaponUid: starterWeapon.uid,
      equippedArmorUids,
      equippedArmorUid: equippedArmorUids.chest,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(ARMORY_STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.weapons) || parsed.weapons.length === 0) {
        return createDefaultState();
      }
      const weapons = parsed.weapons.map((w) => createWeaponInstance(w.templateId, w));
      const armors =
        Array.isArray(parsed.armors) && parsed.armors.length > 0
          ? parsed.armors.map((a) => createArmorInstance(a.templateId, a))
          : [];

      // Ensure every armor slot has at least its free starter piece for seamless migration
      const rawEquipped = parsed.equippedArmorUids && typeof parsed.equippedArmorUids === 'object'
        ? parsed.equippedArmorUids
        : {};
      const equippedArmorUids = {};
      for (const slot of ARMOR_SLOTS) {
        let slotItems = armors.filter((a) => a.slot === slot);
        if (slotItems.length === 0) {
          const starter = createArmorInstance(STARTER_ARMOR_BY_SLOT[slot], {
            uid: slot === 'chest' ? 'arm_starter' : `arm_starter_${slot}`,
          });
          armors.push(starter);
          slotItems = [starter];
        }
        const preferredUid = slot === 'chest'
          ? rawEquipped.chest || parsed.equippedArmorUid
          : rawEquipped[slot];
        equippedArmorUids[slot] = slotItems.some((a) => a.uid === preferredUid)
          ? preferredUid
          : slotItems[0].uid;
      }

      const equippedWeaponUid = weapons.some((w) => w.uid === parsed.equippedWeaponUid)
        ? parsed.equippedWeaponUid
        : weapons[0].uid;
      return {
        soulsBalance: Math.max(0, Math.floor(Number(parsed.soulsBalance) || 0)),
        weapons,
        armors,
        equippedWeaponUid,
        equippedArmorUids,
        equippedArmorUid: equippedArmorUids.chest,
      };
    } catch (_err) {
      return createDefaultState();
    }
  }

  const state = loadState();

  function saveState() {
    try {
      localStorage.setItem(ARMORY_STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage quota issues
    }
  }

  function getWeaponDisplay(weapon) {
    const tpl = getWeaponTemplate(weapon.templateId);
    const rune = getRuneById(weapon.runeId);
    const pfx = weapon.prefix;
    const flatAttack =
      tpl.baseDamage + weapon.enchantLevel * 3 + (weapon.mergeBonusDmg || 0) + (rune?.bonusDmg || 0);
    const dmgPct = pfx ? pfx.dmgPct : 0;
    const prefixFlat = Math.round((16 + flatAttack * 0.65) * dmgPct);
    const totalBonusDamage = flatAttack + prefixFlat;
    const magicBonus = Number(
      (
        (tpl.magicPower || 0) +
        weapon.enchantLevel * 0.02 +
        (rune?.magicBonus || 0) +
        (pfx?.magicBonus || 0)
      ).toFixed(2)
    );
    const critBonus = Number((tpl.critBonus + (pfx?.critBonus || 0)).toFixed(2));
    const heavyBonus = Number(((pfx?.heavyBonus || 0) + (weapon.mergeRank || 0) * 0.04).toFixed(2));
    const reachBonus = Number((tpl.reachBonus + (pfx?.reachBonus || 0)).toFixed(2));
    const staggerMult = Number(
      (tpl.staggerMult * (rune?.staggerMult || 1) + (pfx?.staggerBonus || 0)).toFixed(2)
    );
    const soulMult = Number((tpl.soulMult + (rune?.soulBonus || 0) + (pfx?.soulBonus || 0)).toFixed(2));
    const lifesteal = (rune?.lifesteal || 0) + (pfx?.lifesteal || 0);

    const prefixTitle = pfx ? `${pfx.name} ` : '';
    const enchantTag = weapon.enchantLevel > 0 ? ` +${weapon.enchantLevel}` : '';
    const mergeTag = weapon.mergeRank > 0 ? ` [★${weapon.mergeRank}]` : '';
    const displayRarity = pfx && RARITY_ORDER.indexOf(pfx.rarity) > RARITY_ORDER.indexOf(tpl.rarity)
      ? pfx.rarity
      : weapon.tier >= 5
        ? 'Mythic'
        : tpl.rarity;

    return {
      ...weapon,
      template: tpl,
      rune,
      fullName: `${prefixTitle}${tpl.name}${enchantTag}${mergeTag}`,
      displayRarity,
      totalBonusDamage,
      magicBonus,
      dmgPct,
      critBonus,
      heavyBonus,
      reachBonus,
      staggerMult,
      soulMult,
      lifesteal,
      sellValue: Math.max(
        20,
        Math.round((tpl.cost * 0.45) + weapon.enchantLevel * 18 + (weapon.mergeRank || 0) * 28)
      ),
    };
  }

  function getArmorDisplay(armor) {
    const tpl = getArmorTemplate(armor.templateId);
    const slot = tpl.slot || 'chest';
    const rune = getRuneById(armor.runeId);
    const pfx = armor.prefix;
    const isChest = slot === 'chest';
    const hpPerLvl = isChest ? 12 : 6;
    const stamPerLvl = isChest ? 4 : 2;
    const mitPerLvl = isChest ? 0.02 : 0.01;
    const magicPerLvl = isChest ? 0.015 : 0.01;
    const bonusHp = tpl.bonusHp + armor.enchantLevel * hpPerLvl + (rune?.bonusHp || 0) + (pfx?.hpBonus || 0);
    const bonusStamina = tpl.bonusStamina + armor.enchantLevel * stamPerLvl;
    const bonusAttack = (tpl.bonusAttack || 0) + (slot === 'hands' ? armor.enchantLevel * 1 : 0);
    const mitigation = Math.min(
      isChest ? 0.44 : 0.25,
      Number((tpl.mitigation + armor.enchantLevel * mitPerLvl + (pfx?.mitigationBonus || 0)).toFixed(2))
    );
    const magicBonus = Number(
      (
        (tpl.magicPower || 0) +
        armor.enchantLevel * magicPerLvl +
        (rune?.magicBonus || 0) +
        (pfx?.magicBonus || 0)
      ).toFixed(2)
    );
    const staminaRegenMult = Number((tpl.staminaRegenMult + (pfx?.regenBonus || 0)).toFixed(2));
    const moveSpeedMult = Number((tpl.moveSpeedMult + (pfx?.speedBonus || 0)).toFixed(2));
    const hazardResist = Math.min(0.75, Number((tpl.hazardResist + (pfx?.hazardBonus || 0)).toFixed(2)));
    const soulMult = Number((tpl.soulMult + (rune?.soulBonus || 0) + (pfx?.soulBonus || 0)).toFixed(2));

    const prefixTitle = pfx ? `${pfx.name} ` : '';
    const enchantTag = armor.enchantLevel > 0 ? ` +${armor.enchantLevel}` : '';
    const displayRarity = pfx && RARITY_ORDER.indexOf(pfx.rarity) > RARITY_ORDER.indexOf(tpl.rarity)
      ? pfx.rarity
      : tpl.rarity;

    return {
      ...armor,
      slot,
      slotLabel: ARMOR_SLOT_LABELS[slot] || 'Armor',
      template: tpl,
      rune,
      fullName: `${prefixTitle}${tpl.name}${enchantTag}`,
      displayRarity,
      bonusHp,
      bonusStamina,
      bonusAttack,
      mitigation,
      magicBonus,
      staminaRegenMult,
      moveSpeedMult,
      hazardResist,
      soulMult,
      sellValue: Math.max(20, Math.round(tpl.cost * 0.45 + armor.enchantLevel * 18)),
    };
  }

  function findOwnedItem(uid) {
    const w = state.weapons.find((x) => x.uid === uid);
    if (w) return { kind: 'weapon', item: w, display: getWeaponDisplay(w) };
    const a = state.armors.find((x) => x.uid === uid);
    if (a) return { kind: 'armor', item: a, display: getArmorDisplay(a) };
    return null;
  }

  function isArmorUidEquipped(uid) {
    return ARMOR_SLOTS.some((slot) => state.equippedArmorUids[slot] === uid);
  }

  function getEquippedWeapon() {
    const raw = state.weapons.find((w) => w.uid === state.equippedWeaponUid) || state.weapons[0];
    return getWeaponDisplay(raw);
  }

  function getEquippedArmor(slot = 'chest') {
    const targetSlot = ARMOR_SLOTS.includes(slot) ? slot : 'chest';
    const uid = state.equippedArmorUids[targetSlot];
    const raw =
      state.armors.find((a) => a.uid === uid) ||
      state.armors.find((a) => a.slot === targetSlot) ||
      state.armors[0];
    return getArmorDisplay(raw);
  }

  function getEquippedArmorSet() {
    const set = {};
    for (const slot of ARMOR_SLOTS) {
      set[slot] = getEquippedArmor(slot);
    }
    return set;
  }

  function getDerivedStats() {
    const w = getEquippedWeapon();
    const armorSet = getEquippedArmorSet();
    const equippedArmorPieces = ARMOR_SLOTS.map((slot) => armorSet[slot]);
    const chest = armorSet.chest;
    const head = armorSet.head;
    const shield = armorSet.shield;
    const hands = armorSet.hands;
    const legs = armorSet.legs;

    let bonusMaxHp = 0;
    let bonusMaxStamina = 0;
    let armorAttackBonus = 0;
    let armorReduction = 0;
    let armorMagicBonus = 0;
    let regenDelta = 0;
    let speedDelta = 0;
    let hazardResist = 0;
    let soulDelta = 0;

    for (const piece of equippedArmorPieces) {
      bonusMaxHp += piece.bonusHp || 0;
      bonusMaxStamina += piece.bonusStamina || 0;
      armorAttackBonus += piece.bonusAttack || 0;
      armorReduction += piece.mitigation || 0;
      armorMagicBonus += piece.magicBonus || 0;
      regenDelta += (piece.staminaRegenMult || 1.0) - 1.0;
      speedDelta += (piece.moveSpeedMult || 1.0) - 1.0;
      hazardResist += piece.hazardResist || 0;
      soulDelta += (piece.soulMult || 1.0) - 1.0;
    }

    const armorSoulMult = Math.max(1.0, 1.0 + soulDelta);
    const magicPowerMult = Number((1.0 + (w.magicBonus || 0) + armorMagicBonus).toFixed(2));
    return {
      weapon: w,
      armor: chest,
      armorSet,
      equippedArmorPieces,
      soulsBalance: state.soulsBalance,
      weaponDamageBonus: w.totalBonusDamage + armorAttackBonus,
      weaponDamageMult: 1.0,
      magicPowerMult,
      magicPowerPct: Math.round(magicPowerMult * 100),
      heavyDamageMult: 1 + w.heavyBonus,
      critBonus: w.critBonus,
      reachBonus: w.reachBonus,
      staggerMult: w.staggerMult,
      lifestealOnHit: w.lifesteal,
      bonusMaxHp,
      bonusMaxStamina,
      armorReduction: Math.min(0.62, Number(armorReduction.toFixed(2))),
      staminaRegenMult: Math.max(0.75, Number((1.0 + regenDelta).toFixed(2))),
      moveSpeedMult: Math.max(0.8, Number((1.0 + speedDelta).toFixed(2))),
      hazardResist: Math.min(0.85, Number(hazardResist.toFixed(2))),
      soulGainMult: Number((w.soulMult * armorSoulMult).toFixed(2)),
      visuals: {
        bladeColor: w.rune ? w.rune.colorHex : w.template.bladeColor,
        bladeEmissive: w.rune ? w.rune.colorHex : w.template.bladeEmissive,
        bladeScale: w.template.bladeScale + (w.mergeRank || 0) * 0.04,
        steelColor: chest.template.steelColor,
        brassColor: chest.template.brassColor,
        cloakColor: chest.template.cloakColor,
        helmColor: head.template.helmColor ?? chest.template.steelColor,
        crestColor: head.template.crestColor ?? chest.template.cloakColor,
        shieldColor: shield.template.shieldColor ?? 0x252730,
        shieldRimColor: shield.template.shieldRimColor ?? chest.template.brassColor,
        shieldScale: shield.template.shieldScale ?? 1.0,
        gauntletColor: hands.template.gauntletColor ?? chest.template.steelColor,
        greaveColor: legs.template.greaveColor ?? chest.template.steelColor,
        enchantGlow: Math.min(1.5, 0.25 + w.enchantLevel * 0.1 + (w.rune ? 0.45 : 0)),
      },
    };
  }

  function addSouls(amount) {
    const delta = Math.max(0, Math.round(amount));
    if (delta <= 0) return state.soulsBalance;
    state.soulsBalance += delta;
    saveState();
    return state.soulsBalance;
  }

  function buyWeapon(templateId) {
    const tpl = getWeaponTemplate(templateId);
    if (!tpl || tpl.cost <= 0) return { ok: false, error: 'Weapon not available for purchase.' };
    if (state.soulsBalance < tpl.cost) {
      return { ok: false, error: `Need ${tpl.cost} Souls (you have ${state.soulsBalance}).` };
    }
    state.soulsBalance -= tpl.cost;
    const inst = createWeaponInstance(tpl.id);
    state.weapons.push(inst);
    state.equippedWeaponUid = inst.uid;
    saveState();
    return {
      ok: true,
      item: getWeaponDisplay(inst),
      message: `Purchased & equipped ${tpl.name}!`,
    };
  }

  function buyArmor(templateId) {
    const tpl = getArmorTemplate(templateId);
    if (!tpl || tpl.cost <= 0) return { ok: false, error: 'Armor not available for purchase.' };
    if (state.soulsBalance < tpl.cost) {
      return { ok: false, error: `Need ${tpl.cost} Souls (you have ${state.soulsBalance}).` };
    }
    state.soulsBalance -= tpl.cost;
    const inst = createArmorInstance(tpl.id);
    const slot = inst.slot || 'chest';
    state.armors.push(inst);
    state.equippedArmorUids[slot] = inst.uid;
    if (slot === 'chest') state.equippedArmorUid = inst.uid;
    saveState();
    return {
      ok: true,
      item: getArmorDisplay(inst),
      message: `Purchased & equipped ${tpl.name} (${ARMOR_SLOT_LABELS[slot]})!`,
    };
  }

  function equipItem(uid) {
    const found = findOwnedItem(uid);
    if (!found) return { ok: false, error: 'Item not found.' };
    if (found.kind === 'weapon') {
      state.equippedWeaponUid = uid;
    } else {
      const slot = found.item.slot || 'chest';
      state.equippedArmorUids[slot] = uid;
      if (slot === 'chest') state.equippedArmorUid = uid;
    }
    saveState();
    return { ok: true, item: found.display, message: `Equipped ${found.display.fullName}` };
  }

  function sellItem(uid) {
    const found = findOwnedItem(uid);
    if (!found) return { ok: false, error: 'Item not found.' };
    if (uid === state.equippedWeaponUid || isArmorUidEquipped(uid)) {
      return { ok: false, error: 'Cannot sell an equipped item. Equip another first.' };
    }
    const list = found.kind === 'weapon' ? state.weapons : state.armors;
    if (found.kind === 'weapon' && list.length <= 1) {
      return { ok: false, error: 'Must retain at least one weapon.' };
    }
    if (found.kind === 'armor') {
      const slot = found.item.slot || 'chest';
      if (list.filter((a) => (a.slot || 'chest') === slot).length <= 1) {
        return { ok: false, error: `Must retain at least one ${ARMOR_SLOT_LABELS[slot].toLowerCase()} piece.` };
      }
    }
    const idx = list.findIndex((x) => x.uid === uid);
    if (idx === -1) return { ok: false, error: 'Item not found.' };
    list.splice(idx, 1);
    const refund = found.display.sellValue;
    state.soulsBalance += refund;
    saveState();
    return { ok: true, refund, message: `Sold ${found.display.fullName} (+${refund} Souls)` };
  }

  function getEnchantCost(item) {
    return 45 + item.enchantLevel * 28;
  }

  function getEnchantSuccessChance(item) {
    if (item.enchantLevel < 4) return 1.0;
    return Math.max(0.55, 1.0 - (item.enchantLevel - 3) * 0.08);
  }

  function enchantUpgrade(uid) {
    const found = findOwnedItem(uid);
    if (!found) return { ok: false, error: 'Select an item to enchant.' };
    const maxLevel = found.kind === 'weapon' ? 10 : 5;
    if (found.item.enchantLevel >= maxLevel) {
      return { ok: false, error: `Already at maximum enchantment (+${maxLevel}).` };
    }
    const cost = getEnchantCost(found.item);
    if (state.soulsBalance < cost) {
      return { ok: false, error: `Need ${cost} Souls to enchant.` };
    }
    state.soulsBalance -= cost;
    const chance = getEnchantSuccessChance(found.item);
    const succeeded = Math.random() <= chance;
    if (succeeded) {
      found.item.enchantLevel += 1;
    }
    saveState();
    const updated = found.kind === 'weapon' ? getWeaponDisplay(found.item) : getArmorDisplay(found.item);
    return {
      ok: true,
      succeeded,
      item: updated,
      message: succeeded
        ? `Enchantment succeeded! ${updated.fullName}`
        : `Arcane surge fizzled (${Math.round(chance * 100)}% chance) — item preserved intact.`,
    };
  }

  function infuseRune(uid, runeId) {
    const found = findOwnedItem(uid);
    const rune = getRuneById(runeId);
    if (!found || !rune) return { ok: false, error: 'Select a valid item and rune.' };
    if (found.item.runeId === rune.id) {
      return { ok: false, error: `${rune.name} is already infused into this item.` };
    }
    if (state.soulsBalance < rune.cost) {
      return { ok: false, error: `Need ${rune.cost} Souls to infuse ${rune.name}.` };
    }
    state.soulsBalance -= rune.cost;
    found.item.runeId = rune.id;
    saveState();
    const updated = found.kind === 'weapon' ? getWeaponDisplay(found.item) : getArmorDisplay(found.item);
    return {
      ok: true,
      item: updated,
      rune,
      message: `Infused ${rune.name} into ${updated.fullName}!`,
    };
  }

  function getPrefixCost(highStakes) {
    return highStakes ? 130 : 60;
  }

  function gamblePrefix(uid, highStakes = false) {
    const found = findOwnedItem(uid);
    if (!found) return { ok: false, error: 'Select an item to gamble a prefix.' };
    const cost = getPrefixCost(highStakes);
    if (state.soulsBalance < cost) {
      return { ok: false, error: `Need ${cost} Souls to gamble a prefix.` };
    }
    state.soulsBalance -= cost;
    const pool = found.kind === 'weapon' ? WEAPON_PREFIXES : ARMOR_PREFIXES;
    const nextPrefix = rollWeightedPrefix(pool, highStakes ? 2 : 0); // highStakes guarantees Rare+
    found.item.prefix = nextPrefix;
    saveState();
    const updated = found.kind === 'weapon' ? getWeaponDisplay(found.item) : getArmorDisplay(found.item);
    return {
      ok: true,
      item: updated,
      prefix: nextPrefix,
      message: `Gambled [${nextPrefix.rarity}] ${nextPrefix.name} → ${updated.fullName}!`,
    };
  }

  function computeMergedOutcome(primaryRaw, sacrificeRaw) {
    const pTpl = getWeaponTemplate(primaryRaw.templateId);
    const sTpl = getWeaponTemplate(sacrificeRaw.templateId);

    const sameTier = pTpl.tier === sTpl.tier;
    const nextTier = sameTier ? Math.min(5, pTpl.tier + 1) : Math.max(pTpl.tier, sTpl.tier);

    let resultTemplate = pTpl;
    if (sameTier && pTpl.tier < 5) {
      // Ascend to the next tier template!
      const tierCandidates = WEAPON_TEMPLATES.filter((w) => w.tier === nextTier);
      if (tierCandidates.length > 0) {
        resultTemplate = tierCandidates[Math.min(tierCandidates.length - 1, (primaryRaw.mergeRank || 0) % tierCandidates.length)];
      }
    } else if (sTpl.tier > pTpl.tier) {
      resultTemplate = sTpl;
    }

    const bestEnchant = Math.min(
      10,
      Math.max(primaryRaw.enchantLevel, sacrificeRaw.enchantLevel) + (sameTier ? 1 : 1)
    );
    const nextMergeRank = Math.min(4, (primaryRaw.mergeRank || 0) + 1);
    const mergeBonusDmg = (primaryRaw.mergeBonusDmg || 0) + (sameTier ? 3 : 4);

    // Keep whichever prefix has higher rarity
    let bestPrefix = primaryRaw.prefix ? { ...primaryRaw.prefix } : null;
    if (sacrificeRaw.prefix) {
      const pIdx = bestPrefix ? RARITY_ORDER.indexOf(bestPrefix.rarity) : -1;
      const sIdx = RARITY_ORDER.indexOf(sacrificeRaw.prefix.rarity);
      if (sIdx > pIdx) bestPrefix = { ...sacrificeRaw.prefix };
    }

    const bestRune = primaryRaw.runeId || sacrificeRaw.runeId || null;
    const cost = 85 + Math.max(pTpl.tier, sTpl.tier) * 40;

    const previewInstance = createWeaponInstance(resultTemplate.id, {
      uid: primaryRaw.uid,
      tier: resultTemplate.tier,
      enchantLevel: bestEnchant,
      mergeBonusDmg,
      mergeRank: nextMergeRank,
      runeId: bestRune,
      prefix: bestPrefix,
    });

    return {
      cost,
      ascended: resultTemplate.id !== pTpl.id || resultTemplate.tier > pTpl.tier,
      preview: getWeaponDisplay(previewInstance),
      instanceData: previewInstance,
    };
  }

  function getMergePreview(primaryUid, sacrificeUid) {
    if (!primaryUid || !sacrificeUid || primaryUid === sacrificeUid) {
      return { ok: false, error: 'Select two different weapons to merge.' };
    }
    const primary = state.weapons.find((w) => w.uid === primaryUid);
    const sacrifice = state.weapons.find((w) => w.uid === sacrificeUid);
    if (!primary || !sacrifice) {
      return { ok: false, error: 'Both selected weapons must exist in your armory.' };
    }
    const outcome = computeMergedOutcome(primary, sacrifice);
    return { ok: true, ...outcome };
  }

  function mergeWeapons(primaryUid, sacrificeUid) {
    const check = getMergePreview(primaryUid, sacrificeUid);
    if (!check.ok) return check;
    if (state.soulsBalance < check.cost) {
      return { ok: false, error: `Need ${check.cost} Souls to forge & merge.` };
    }
    const pIdx = state.weapons.findIndex((w) => w.uid === primaryUid);
    const sIdx = state.weapons.findIndex((w) => w.uid === sacrificeUid);
    if (pIdx === -1 || sIdx === -1) return { ok: false, error: 'Weapon missing.' };

    state.soulsBalance -= check.cost;
    state.weapons[pIdx] = check.instanceData;
    state.weapons.splice(sIdx, 1);
    if (state.equippedWeaponUid === sacrificeUid || state.equippedWeaponUid === primaryUid) {
      state.equippedWeaponUid = check.instanceData.uid;
    }
    saveState();

    const mergedDisplay = getWeaponDisplay(check.instanceData);
    return {
      ok: true,
      ascended: check.ascended,
      item: mergedDisplay,
      message: check.ascended
        ? `ASCENDED FORGE! Crafted ${mergedDisplay.fullName}!`
        : `Forged Masterwork Upgrade → ${mergedDisplay.fullName}!`,
    };
  }

  function grantEliteDrop({ wave = 1, isBoss = false, affixId = 'crimson' } = {}) {
    const rollTierMax = Math.min(5, Math.max(1, Math.floor((wave + (isBoss ? 2 : 1)) / 2) + 1));
    const minRarityIdx = isBoss ? 2 : affixId === 'gilded' ? 2 : 1; // Rare+ for boss/gilded, Uncommon+ for elites

    // Prefer granting an unowned weapon/armor upgrade within tier window; otherwise upgrade equipped weapon or award bonus Souls
    const ownedWeaponIds = new Set(state.weapons.map((w) => w.templateId));
    const ownedArmorIds = new Set(state.armors.map((a) => a.templateId));
    const weaponCandidates = WEAPON_TEMPLATES.filter(
      (w) => w.cost > 0 && w.tier <= rollTierMax && !ownedWeaponIds.has(w.id)
    );
    const armorCandidates = ARMOR_TEMPLATES.filter(
      (a) => a.cost > 0 && a.tier <= rollTierMax && !ownedArmorIds.has(a.id)
    );

    const dropGearRoll = Math.random();
    if ((weaponCandidates.length > 0 || armorCandidates.length > 0) && dropGearRoll < (isBoss ? 0.85 : 0.68)) {
      const pickWeapon =
        weaponCandidates.length > 0 && (armorCandidates.length === 0 || Math.random() < 0.6);
      if (pickWeapon) {
        const tpl = weaponCandidates[Math.floor(Math.random() * weaponCandidates.length)];
        const prefix = rollWeightedPrefix(WEAPON_PREFIXES, minRarityIdx);
        const inst = createWeaponInstance(tpl.id, { prefix });
        const bonusSouls = isBoss ? 35 : 18;
        state.weapons.push(inst);
        state.soulsBalance += bonusSouls;
        saveState();
        const display = getWeaponDisplay(inst);
        return {
          kind: 'weapon',
          item: display,
          bonusSouls,
          message: `Found ${display.fullName} (Added to Items)`,
        };
      } else {
        const tpl = armorCandidates[Math.floor(Math.random() * armorCandidates.length)];
        const prefix = rollWeightedPrefix(ARMOR_PREFIXES, minRarityIdx);
        const inst = createArmorInstance(tpl.id, { prefix });
        const bonusSouls = isBoss ? 35 : 18;
        state.armors.push(inst);
        state.soulsBalance += bonusSouls;
        saveState();
        const display = getArmorDisplay(inst);
        return {
          kind: 'armor',
          item: display,
          bonusSouls,
          message: `Found ${display.fullName} (Added to Items)`,
        };
      }
    }

    // Fallback: Runic Tempering Shard (+1 free enchant on equipped weapon if under +10) or Relic Prefix upgrade
    const eqWeapon = state.weapons.find((w) => w.uid === state.equippedWeaponUid) || state.weapons[0];
    if (eqWeapon && eqWeapon.enchantLevel < 10) {
      eqWeapon.enchantLevel += 1;
      if (!eqWeapon.prefix) {
        eqWeapon.prefix = rollWeightedPrefix(WEAPON_PREFIXES, minRarityIdx);
      }
      const bonusSouls = (isBoss ? 65 : 34) + wave * 6;
      state.soulsBalance += bonusSouls;
      saveState();
      const display = getWeaponDisplay(eqWeapon);
      return {
        kind: 'temper',
        item: display,
        bonusSouls,
        message: `Runic Tempering Shard tempered ${display.fullName} (+${bonusSouls} ◈)`,
      };
    }

    const bonusSouls = (isBoss ? 95 : 52) + wave * 10;
    state.soulsBalance += bonusSouls;
    saveState();
    return {
      kind: 'cache',
      item: null,
      bonusSouls,
      message: `Soul Relic Cache (+${bonusSouls} ◈)`,
    };
  }

  return {
    getStateSnapshot: () => ({
      soulsBalance: state.soulsBalance,
      weapons: state.weapons.map(getWeaponDisplay),
      armors: state.armors.map(getArmorDisplay),
      equippedWeaponUid: state.equippedWeaponUid,
      equippedArmorUid: state.equippedArmorUids.chest,
      equippedArmorUids: { ...state.equippedArmorUids },
      armorSlots: ARMOR_SLOTS,
      armorSlotLabels: ARMOR_SLOT_LABELS,
      weaponCatalog: WEAPON_TEMPLATES.filter((w) => w.cost > 0 && w.tier <= 4),
      armorCatalog: ARMOR_TEMPLATES.filter((a) => a.cost > 0),
      runes: RUNE_ENCHANTS,
      rarityColors: RARITY_COLORS,
    }),
    getDerivedStats,
    getCatalogItem(kind, templateId) {
      const options = { uid: 'catalog-' + templateId };
      return kind === 'weapon'
        ? getWeaponDisplay(createWeaponInstance(templateId, options))
        : getArmorDisplay(createArmorInstance(templateId, options));
    },
    previewEnhancement(uid, runeId = null) {
      const found = findOwnedItem(uid);
      if (!found) return null;
      const item = { ...found.item };
      if (runeId) item.runeId = runeId;
      else item.enchantLevel++;
      return found.kind === 'weapon' ? getWeaponDisplay(item) : getArmorDisplay(item);
    },
    getPrefixCost,
    getEnchantCost,
    getEnchantSuccessChance,
    addSouls,
    buyWeapon,
    buyArmor,
    equipItem,
    sellItem,
    enchantUpgrade,
    infuseRune,
    gamblePrefix,
    getMergePreview,
    mergeWeapons,
    grantEliteDrop,
  };
}
