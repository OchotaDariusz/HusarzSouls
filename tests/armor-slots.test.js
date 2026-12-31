import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMOR_SLOTS,
  createArmorySystem,
} from '../src/systems/ArmorySystem.js';

function withMockLocalStorage(initialMap, fn) {
  const store = new Map(Object.entries(initialMap || {}));
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    return fn(store);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

test('ArmorySystem initializes a full 5-slot armor set and migrates legacy single-armor saves', () => {
  withMockLocalStorage({}, () => {
    const armory = createArmorySystem();
    const snap = armory.getStateSnapshot();
    assert.deepEqual(snap.armorSlots, ARMOR_SLOTS);
    assert.equal(snap.armors.length, 5);
    for (const slot of ARMOR_SLOTS) {
      const eqUid = snap.equippedArmorUids[slot];
      assert.ok(eqUid, `missing equipped uid for slot ${slot}`);
      const piece = snap.armors.find((a) => a.uid === eqUid);
      assert.ok(piece && piece.slot === slot);
    }
    assert.equal(snap.equippedArmorUid, snap.equippedArmorUids.chest);
  });

  // Legacy save with only a single upgraded chest piece
  const legacySave = JSON.stringify({
    soulsBalance: 500,
    weapons: [{ uid: 'wpn_starter', templateId: 'iron_saber', enchantLevel: 2 }],
    armors: [{ uid: 'arm_legacy_chest', templateId: 'tempered_husar_plate', enchantLevel: 1 }],
    equippedWeaponUid: 'wpn_starter',
    equippedArmorUid: 'arm_legacy_chest',
  });

  withMockLocalStorage({ husar_souls_armory_v1: legacySave }, () => {
    const armory = createArmorySystem();
    const snap = armory.getStateSnapshot();
    assert.equal(snap.equippedArmorUids.chest, 'arm_legacy_chest');
    assert.equal(snap.equippedArmorUid, 'arm_legacy_chest');
    for (const slot of ARMOR_SLOTS) {
      assert.ok(
        snap.armors.some((a) => a.uid === snap.equippedArmorUids[slot] && a.slot === slot),
        `expected migrated piece for ${slot}`
      );
    }
  });
});

test('Knight can equip Helm, Chest, Shield, Gauntlets, and Greaves simultaneously and stack stats/visuals', () => {
  withMockLocalStorage({}, () => {
    const armory = createArmorySystem();
    armory.addSouls(2500);

    const starterDerived = armory.getDerivedStats();
    const buyHelm = armory.buyArmor('winged_sallet');
    const buyChest = armory.buyArmor('tempered_husar_plate');
    const buyShield = armory.buyArmor('husar_targe');
    const buyHands = armory.buyArmor('duelist_gauntlets');
    const buyLegs = armory.buyArmor('scout_boots');

    assert.ok(buyHelm.ok && buyChest.ok && buyShield.ok && buyHands.ok && buyLegs.ok);

    const snap = armory.getStateSnapshot();
    assert.equal(snap.equippedArmorUids.head, buyHelm.item.uid);
    assert.equal(snap.equippedArmorUids.chest, buyChest.item.uid);
    assert.equal(snap.equippedArmorUids.shield, buyShield.item.uid);
    assert.equal(snap.equippedArmorUids.hands, buyHands.item.uid);
    assert.equal(snap.equippedArmorUids.legs, buyLegs.item.uid);
    assert.equal(snap.equippedArmorUid, buyChest.item.uid);

    const derived = armory.getDerivedStats();
    assert.equal(derived.equippedArmorPieces.length, 5);
    assert.ok(derived.bonusMaxHp > buyChest.item.bonusHp);
    assert.ok(derived.bonusMaxStamina > buyChest.item.bonusStamina);
    assert.ok(derived.armorReduction > buyChest.item.mitigation);
    assert.ok(derived.armorReduction <= 0.62);
    assert.ok(derived.weaponDamageBonus > starterDerived.weaponDamageBonus); // Gauntlets +ATK
    assert.equal(derived.visuals.helmColor, buyHelm.item.template.helmColor);
    assert.equal(derived.visuals.shieldColor, buyShield.item.template.shieldColor);
    assert.equal(derived.visuals.shieldScale, buyShield.item.template.shieldScale);
    assert.equal(derived.visuals.gauntletColor, buyHands.item.template.gauntletColor);
    assert.equal(derived.visuals.greaveColor, buyLegs.item.template.greaveColor);
    assert.equal(derived.visuals.steelColor, buyChest.item.template.steelColor);

    // Selling any equipped piece is blocked
    assert.equal(armory.sellItem(buyHelm.item.uid).ok, false);
    assert.equal(armory.sellItem(buyShield.item.uid).ok, false);
    assert.equal(armory.sellItem(buyHands.item.uid).ok, false);
    assert.equal(armory.sellItem(buyLegs.item.uid).ok, false);

    // Selling an unequipped starter piece succeeds (spare exists)
    const starterHelm = snap.armors.find((a) => a.templateId === 'iron_szyszak');
    assert.equal(armory.sellItem(starterHelm.uid).ok, true);

    // Re-equipping another slot leaves shield/helm/chest/legs untouched
    const starterHands = snap.armors.find((a) => a.templateId === 'worn_vambraces');
    assert.equal(armory.equipItem(starterHands.uid).ok, true);
    const afterSwap = armory.getStateSnapshot();
    assert.equal(afterSwap.equippedArmorUids.hands, starterHands.uid);
    assert.equal(afterSwap.equippedArmorUids.head, buyHelm.item.uid);
    assert.equal(afterSwap.equippedArmorUids.shield, buyShield.item.uid);
    assert.equal(afterSwap.equippedArmorUids.chest, buyChest.item.uid);
    assert.equal(afterSwap.equippedArmorUids.legs, buyLegs.item.uid);
  });
});

test('Non-chest armor slots support enchantment, rune infusion, and prefix gambling', () => {
  withMockLocalStorage({}, () => {
    const armory = createArmorySystem();
    armory.addSouls(1200);
    const shield = armory.buyArmor('iron_kite_shield').item;
    const up = armory.enchantUpgrade(shield.uid);
    assert.equal(up.ok, true);
    assert.equal(up.item.slot, 'shield');
    assert.equal(up.item.enchantLevel, 1);

    const infused = armory.infuseRune(shield.uid, 'astral_rune');
    assert.equal(infused.ok, true);
    assert.equal(infused.item.runeId, 'astral_rune');

    const rolled = armory.gamblePrefix(shield.uid, true);
    assert.equal(rolled.ok, true);
    assert.ok(rolled.item.prefix);
  });
});
