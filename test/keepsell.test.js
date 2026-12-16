'use strict';
const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/core/keepsell');

const base = (over) => ({ ok: true, unit: 'ex', ui: { divineRate: 300 }, item: { rarity: 'Rare', name: 'Doom Grip', itemClass: 'Gloves' }, verdict: 'downgrade', ...over });

test('keepsell: upgrades are equipped, risky ones kept', () => {
  assert.strictEqual(K.advise(base({ verdict: 'upgrade' })).action, 'equip');
  assert.strictEqual(K.advise(base({ verdict: 'risky' })).action, 'keep');
  assert.strictEqual(K.advise(base({ verdict: 'upgrade', isEquipped: true })), null);
});
test('keepsell: not an upgrade: sell or vendor by price', () => {
  assert.strictEqual(K.advise(base({ worthEx: 40 })).action, 'sell');
  assert.strictEqual(K.advise(base({ worthEx: 2 })).action, 'vendor');
  assert.match(K.advise(base({ worthEx: 600 })).text, /2 div/);
  assert.strictEqual(K.advise(base({})).action, 'check');
  assert.strictEqual(K.advise(base({ item: { rarity: 'Magic' } })).action, 'vendor');
  assert.strictEqual(K.advise(base({ pobPending: true })), null);
  assert.strictEqual(K.advise(base({ verdict: 'unjudged' })), null);
});
test('keepsell: poe.ninja prices, and PoE1 chaos without a divine rate', () => {
  const u = { rarity: 'Unique', name: 'Headhunter', itemClass: 'Belts' };
  assert.strictEqual(K.advise(base({ item: u, ninja: { eachDiv: 0.5, unit: 'ex' } })).action, 'sell');
  assert.strictEqual(K.advise(base({ item: u, unit: 'chaos', ui: {}, ninja: { each: 1, unit: 'chaos' } })).action, 'vendor');
  assert.strictEqual(K.advise(base({ item: u, unit: 'chaos', ui: {}, ninja: { each: 7, unit: 'chaos' } })).action, 'sell');
  assert.strictEqual(K.advise(base({ item: u })).action, 'check');
  // currency gets no advice
  assert.strictEqual(K.advise({ ok: true, kind: 'price', unit: 'ex', item: { itemClass: 'Stackable Currency' }, ninja: { each: 1, unit: 'ex' } }), null);
});

test('keepsell: a stack is valued whole; unjudged PoE1 flasks get no advice', () => {
  const card = { ok: true, kind: 'price', unit: 'chaos', ui: {}, item: { rarity: 'Normal', itemClass: 'Divination Cards', name: 'Rain of Chaos' }, ninja: { each: 1, unit: 'chaos', stack: 10 } };
  assert.strictEqual(K.advise(card).action, 'sell');
  assert.strictEqual(K.advise({ ...card, ninja: { each: 1, unit: 'chaos', stack: 2 } }).action, 'vendor');
  assert.strictEqual(K.advise(base({ verdict: 'new', item: { rarity: 'Magic', slot: 'Flask' } })), null);
  assert.strictEqual(K.advise(base({ verdict: 'upgrade', item: { rarity: 'Magic', slot: 'Flask' }, pob: {} })).action, 'equip');
});

test('a gem better than the one in your build is a keep', () => {
  const ks = require('../src/core/keepsell.js');
  const r = { ok: true, kind: 'price', item: { name: 'Perforate', itemClass: 'Skill Gems', rarity: 'Gem' }, ninja: { each: 1, unit: 'chaos' },
    gem: { hits: [{ group: 'Perforate', level: 20, quality: 20, newLevel: 21, newQuality: 20, verdict: 'upgrade' }] } };
  assert.equal(ks.advise(r).action, 'keep');
  r.gem.hits[0].verdict = 'same';
  assert.notEqual((ks.advise(r) || {}).action, 'keep');
});

test('sell note: a little under poe.ninja, divines when worth one', () => {
  const n = require('../src/core/ninja.js');
  assert.equal(n.sellNote({ total: 900, totalDiv: 4.3, unit: 'chaos', stack: 1 }).note, '~price 4 divine');
  assert.equal(n.sellNote({ total: 150, totalDiv: 0.8, unit: 'chaos', stack: 1 }).note, '~price 143 chaos');
  assert.equal(n.sellNote({ total: 12, totalDiv: 0.05, unit: 'ex', stack: 20 }).note, '~price 11 exalted');
  assert.equal(n.sellNote({ total: 0.4, totalDiv: 0.001, unit: 'ex', stack: 1 }), null);
});

// issue #14: EQUIP / KEEP / CRAFT / SELL / VENDOR / CHECK
const open = (p, s) => ({ known: true, openPrefix: p, openSuffix: s });
const rare = (over) => ({ rarity: 'Rare', name: 'Doom Grip', itemClass: 'Gloves', affixes: open(0, 0), ...over });
test('actions: an upgrade you can wear is EQUIP; set II says so', () => {
  assert.strictEqual(K.advise(base({ verdict: 'upgrade' })).action, 'equip');
  assert.strictEqual(K.advise(base({ verdict: 'small' })).action, 'equip');
  assert.strictEqual(K.advise(base({ verdict: 'new' })).action, 'equip');
  assert.strictEqual(K.advise(base({ verdict: 'upgrade', targetSlot: 'Weapon 2' })).text, 'in weapon set II');
});
test('actions: an upgrade you can\'t wear yet, or a risky one, is KEEP', () => {
  const lvl = K.advise(base({ verdict: 'upgrade', charLevel: 50, item: rare({ requiredLevel: 61 }) }));
  assert.deepStrictEqual([lvl.action, lvl.text], ['keep', "you can wear it at level 61 (you're 50)"]);
  assert.strictEqual(K.advise(base({ verdict: 'upgrade', charLevel: 65, item: rare({ requiredLevel: 61 }) })).action, 'equip');
  const dex = K.advise(base({ verdict: 'upgrade', pob: { breaks: ['Not enough Dexterity to use your gear (70 of 90)'] } }));
  assert.deepStrictEqual([dex.action, dex.text], ['keep', 'you need 90 Dexterity to use it (you have 70)']);
  assert.strictEqual(K.advise(base({ verdict: 'risky' })).action, 'keep');
});
test('actions: CRAFT for a close, open, uncorrupted rare base', () => {
  const near = { replacing: ['Old Grip'], pob: { dps: { pct: -4 }, ehp: { pct: 2 } } };
  const c = K.advise(base({ ...near, item: rare({ affixes: open(1, 2) }) }));
  assert.deepStrictEqual([c.action, c.text], ['craft', '1 open prefix, 2 open suffixes – try an Exalted Orb']);
  assert.notStrictEqual(K.advise(base({ ...near, item: rare({ affixes: open(1, 2), corrupted: true }) })).action, 'craft');
  assert.notStrictEqual(K.advise(base({ ...near, item: rare({ affixes: open(0, 0) }) })).action, 'craft');
  assert.notStrictEqual(K.advise(base({ ...near, item: rare({ affixes: open(1, 2), mirrored: true }) })).action, 'craft');
  assert.notStrictEqual(K.advise(base({ ...near, item: rare({ affixes: open(1, 2), unmodifiable: true }) })).action, 'craft');
  assert.notStrictEqual(K.advise(base({ replacing: ['Old Grip'], pob: { dps: { pct: -15 } }, item: rare({ affixes: open(1, 0) }) })).action, 'craft');
  assert.notStrictEqual(K.advise(base({ ...near, item: { ...rare({ affixes: open(1, 0) }), rarity: 'Magic' } })).action, 'craft');
  // gear score: within 10% of yours
  const gs = (mine, yours) => K.advise(base({ replacing: ['Old Grip'], gear: { score: mine }, gearEquipped: { score: yours }, item: rare({ affixes: open(0, 1) }) })).action;
  assert.strictEqual(gs(46, 50), 'craft');
  assert.notStrictEqual(gs(40, 50), 'craft');
});
test('actions: the order EQUIP > KEEP > CRAFT > SELL > CHECK > VENDOR, and the price line over a divine', () => {
  const craftAndRich = K.advise(base({ replacing: ['Old Grip'], pob: { dps: { pct: -2 } }, worthEx: 900, item: rare({ affixes: open(1, 0) }) }));
  assert.deepStrictEqual([craftAndRich.action, craftAndRich.also], ['craft', 'also sells for about 3 div']);
  const up = K.advise(base({ verdict: 'upgrade', worthEx: 900, item: rare({ affixes: open(1, 0) }) }));
  assert.deepStrictEqual([up.action, up.also], ['equip', 'also sells for about 3 div']);
  assert.strictEqual(K.advise(base({ verdict: 'upgrade', worthEx: 100 })).also, undefined); // under a divine: no line
  assert.strictEqual(K.advise(base({ worthEx: 40 })).action, 'sell');
  assert.strictEqual(K.advise(base({})).action, 'check');
  assert.strictEqual(K.advise(base({ worthEx: 2 })).action, 'vendor');
});
