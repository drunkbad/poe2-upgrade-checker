'use strict';

// PoE2 1.0 trap weapons (item class "Traps", two-handed, trade category weapon.trap)
const test = require('node:test');
const assert = require('node:assert');
const { parseItem } = require('../src/core/parser');
const { slotForClass, isTwoHanded } = require('../src/core/slots');

const TRAP = `Item Class: Traps
Rarity: Rare
Gloom Snare
Clay Trap
--------
Trap
Physical Damage: 12-20 (augmented)
Critical Hit Chance: 10.00%
Attacks per Second: 1.75
--------
Requires: Level 5, 9 Dex, 9 Int
--------
Item Level: 12
--------
Grants Skill: Shrapnel Trap
--------
35% increased Physical Damage
+12 to maximum Life`;

test('traps: a trap is a two-handed weapon', () => {
  assert.strictEqual(slotForClass('Traps'), 'Weapon');
  assert.strictEqual(isTwoHanded('Traps'), true);
});

test('traps: a copied trap parses as a weapon with its mods', () => {
  const it = parseItem(TRAP);
  assert.ok(it, 'parsed');
  assert.strictEqual(it.itemClass, 'Traps');
  assert.strictEqual(it.baseType, 'Clay Trap');
  assert.strictEqual(it.slot, 'Weapon');
  assert.strictEqual(it.twoHanded, true);
  assert.strictEqual(it.stats['# to maximum Life'], 12);
  assert.strictEqual(it.stats['[Weapon] Physical DPS'], 28);
  const typeLine = it.lines.find((l) => l.text === 'Trap');
  assert.ok(typeLine && typeLine.tag === 'info', 'weapon type line is not a mod');
});
