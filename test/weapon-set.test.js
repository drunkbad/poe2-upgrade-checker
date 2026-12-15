'use strict';

// A weapon is compared with the weapon set that holds the same kind of item: a trap with the trap in
// weapon set II, not with the daggers in set I.
const test = require('node:test');
const assert = require('node:assert');
const { parseItem } = require('../src/core/parser');
const { compare, weaponSet } = require('../src/core/scorer');

const weapon = (cls, base, mods) => parseItem(`Item Class: ${cls}\nRarity: Rare\nTest ${base}\n${base}\n--------\nItem Level: 50\n--------\n${mods.join('\n')}`);
const dagger = weapon('Daggers', 'Obsidian Dagger', ['+20 to Dexterity']);
const offDagger = weapon('Daggers', 'Glass Shank', ['+10 to Dexterity']);
const trap = weapon('Traps', 'Clay Trap', ['+15 to Dexterity']);
const newTrap = weapon('Traps', 'Clay Trap', ['+30 to Dexterity']);
const newDagger = weapon('Daggers', 'Obsidian Dagger', ['+30 to Dexterity']);
const W = { dex: 1 };

test('a trap is compared with the trap in weapon set II', () => {
  const eq = { Weapon: dagger, Offhand: offDagger, 'Weapon 2': trap };
  assert.equal(weaponSet(newTrap, eq), 2);
  const r = compare(newTrap, eq, { '# to Dexterity': 1 });
  assert.equal(r.targetSlot, 'Weapon 2');
  assert.deepStrictEqual(r.replacing, [trap.name]);
  assert.ok(r.notes.some((n) => /weapon set II/.test(n)));
});

test('a dagger stays on weapon set I', () => {
  const eq = { Weapon: dagger, Offhand: offDagger, 'Weapon 2': trap };
  assert.equal(weaponSet(newDagger, eq), 1);
  assert.equal(compare(newDagger, eq, W).targetSlot, 'Weapon');
});

test('set I wins when both sets hold the same kind, or set II is empty', () => {
  assert.equal(compare(newTrap, { Weapon: trap, 'Weapon 2': trap }, W).targetSlot, 'Weapon');
  assert.equal(compare(newTrap, { Weapon: dagger }, W).targetSlot, 'Weapon');
});

test('two-handed in set II: compared with set II weapon + offhand', () => {
  const twoTrap = { ...newTrap, twoHanded: true };
  const r = compare(twoTrap, { Weapon: dagger, Offhand: offDagger, 'Weapon 2': trap, 'Offhand 2': offDagger }, W);
  assert.equal(r.targetSlot, 'Weapon 2');
  assert.deepStrictEqual(r.replacing, [trap.name, offDagger.name]);
});

test('an item already saved in set II shows as equipped', () => {
  const quiver = weapon('Quivers', 'Broadhead Quiver', ['+10 to Dexterity']);
  const r = compare(weapon('Quivers', 'Broadhead Quiver', ['+10 to Dexterity']), { Weapon: dagger, Offhand: offDagger, 'Offhand 2': quiver }, W);
  assert.equal(r.targetSlot, 'Offhand 2');
  assert.equal(r.isEquipped, true);
  const r2 = compare(weapon('Traps', 'Clay Trap', ['+15 to Dexterity']), { Weapon: dagger, 'Weapon 2': trap }, W);
  assert.equal(r2.isEquipped, true);
});
