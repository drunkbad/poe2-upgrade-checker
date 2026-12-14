'use strict';

// Every PoE2 1.0 gear item class must get a slot, a trade category and a price kind.
// Class names: the "Class ==" lists in NeverSink's 1.0.0 filter (Dec 2026); the shield split is in the
// 1.0 patch notes. Path of Building types: src/Data/Bases at the pinned PoB2 commit.
const test = require('node:test');
const assert = require('node:assert');
const { slotForClass, isTwoHanded } = require('../src/core/slots');
const { categoryFor } = require('../src/core/trade/stats');
const lootfilter = require('../src/core/lootfilter');

// class -> [slot, two-handed]
const POE2_GEAR = {
  'Helmets': ['Helmet', false], 'Body Armours': ['Body Armour', false], 'Gloves': ['Gloves', false], 'Boots': ['Boots', false],
  'Belts': ['Belt', false], 'Amulets': ['Amulet', false], 'Rings': ['Ring', false], 'Jewels': ['Jewel', false],
  'Charms': ['Charm', false], 'Life Flasks': ['Life Flask', false], 'Mana Flasks': ['Mana Flask', false],
  'Tower Shields': ['Offhand', false], 'Crest Shields': ['Offhand', false], 'Targes': ['Offhand', false],
  'Bucklers': ['Offhand', false], 'Foci': ['Offhand', false], 'Quivers': ['Offhand', false],
  'One Hand Maces': ['Weapon', false], 'One Hand Swords': ['Weapon', false], 'Daggers': ['Weapon', false],
  'Spears': ['Weapon', false], 'Sceptres': ['Weapon', false], 'Wands': ['Weapon', false],
  'Two Hand Maces': ['Weapon', true], 'Two Hand Swords': ['Weapon', true], 'Quarterstaves': ['Weapon', true],
  'Staves': ['Weapon', true], 'Talismans': ['Weapon', true], 'Crossbows': ['Weapon', true], 'Traps': ['Weapon', true],
  'Fishing Rods': ['Weapon', true],
};
// 1.0 classes that are not gear the app compares
const NOT_GEAR = ['Coin', 'Augment', 'Stackable Currency', 'Waystones', 'Skill Gems', 'Support Gems', 'Omen', 'Tablet', 'Wombgifts'];

for (const [cls, [slot, two]] of Object.entries(POE2_GEAR)) {
  test(`1.0 class ${cls}: slot ${slot}${two ? ', two-handed' : ''}, has a trade category`, () => {
    assert.strictEqual(slotForClass(cls), slot);
    if (slot === 'Weapon') assert.strictEqual(isTwoHanded(cls), two);
    assert.ok(categoryFor(cls, null), `no trade category for ${cls}`);
  });
}

test('1.0 classes that are not gear get no slot', () => {
  for (const cls of NOT_GEAR) assert.strictEqual(slotForClass(cls), null, cls);
});

test('PoE2 loot filter never names the old Shields class', () => {
  const plan = [{ slot: 'Offhand', cls: 'Shields', bases: ['Tawhoan Tower Shield'], better: [], affixes: ['Virile', 'of Tzteosh'] }];
  const { text } = lootfilter.build(plan, { game: 'poe2', name: 'test' });
  assert.ok(/Class == "Tower Shields" "Crest Shields" "Targes"/.test(text), text);
  assert.ok(!/"Shields"/.test(text));
});
