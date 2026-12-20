'use strict';

const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/core/lootfilter');

const core2 = { primary: 'divine', rates: { exalted: 300, chaos: 20 } };
const line = (name, baseType, primaryValue, more = {}) => ({ name, baseType, primaryValue, listingCount: 20, ...more });

test('unique tiers: each base in the step of its most valuable unique, highest first', () => {
  const tiers = F.uniqueTiers([{ core: core2, lines: [
    line('Temporalis', 'Silk Robe', 900), line('Cheap Robe', 'Silk Robe', 0.01),
    line('Pragmatism', 'Maji Platemail', 2), line('Mid', 'Iron Cuirass', 0.3), line('Low', 'Leather Vest', 0.06),
    line('Junk', 'Rusted Cuirass', 0.01),
  ] }], 'poe2');
  assert.deepStrictEqual(tiers.map((t) => [t.min, t.bases.map((b) => b.base)]), [
    [5, ['Silk Robe']], [1, ['Maji Platemail']], [0.25, ['Iron Cuirass']], [0.05, ['Leather Vest']],
  ]);
  assert.strictEqual(tiers[0].bases[0].name, 'Temporalis');
});

test('unique tiers: few listings, corrupted, 5/6-links and Runemastered bases are left out', () => {
  const tiers = F.uniqueTiers([{ core: core2, lines: [
    line('Few', 'Silk Robe', 50, { listingCount: 3 }), line('Corrupt', 'Iron Cuirass', 50, { corrupted: true }),
    line('Linked', 'Plate Vest', 50, { links: 6 }), line('Rune', 'Runemastered Explorer Armour', 50),
  ] }], 'poe2');
  assert.deepStrictEqual(tiers, []);
});

test('unique tiers: PoE1 lines priced in divines', () => {
  const tiers = F.uniqueTiers([{ lines: [{ name: 'Headhunter', baseType: 'Leather Belt', chaosValue: 20000, divineValue: 100, count: 30 }, { name: 'Goldrim', baseType: 'Leather Cap', chaosValue: 1, divineValue: 0.005, count: 50 }] }], 'poe1');
  assert.deepStrictEqual(tiers.map((t) => [t.min, t.bases.map((b) => b.base)]), [[5, ['Leather Belt']]]);
  assert.ok(F.tierTypes('poe1').includes('UniqueAccessory') && F.tierTypes('poe1').includes('UniqueTincture') && !F.tierTypes('poe2').includes('UniqueTablets'));
});

test('unique tiers: written after the build\'s own uniques, louder at the top, and prices stay out of the signature', () => {
  const valueTiers = F.uniqueTiers([{ core: core2, lines: [line('Temporalis', 'Silk Robe', 900), line('Low', 'Leather Vest', 0.06)] }], 'poe2');
  const opts = { game: 'poe2', uniques: [{ name: 'Wanted', base: 'Wanted Base' }], valueTiers, prices: { league: 'Test', when: '2026-12-20' } };
  const s = F.build([], opts);
  assert.strictEqual(s.tierBases, 2);
  assert.strictEqual(s.blocks, 3);
  const t = s.text;
  assert.ok(t.indexOf('"Wanted Base"') < t.indexOf('"Silk Robe"') && t.indexOf('"Silk Robe"') < t.indexOf('"Leather Vest"'));
  assert.match(t, /poe\.ninja, Test, 2026-12-20/);
  assert.match(t, /Temporalis 900 div/);
  const top = t.slice(t.indexOf('"Silk Robe"'), t.indexOf('"Leather Vest"'));
  assert.match(top, /PlayEffect Red/);
  assert.doesNotMatch(t.slice(t.indexOf('"Leather Vest"')), /PlayEffect|PlayAlertSound/);
  assert.strictEqual(F.signature([], opts), F.signature([], { ...opts, valueTiers: [], prices: null }));
});
