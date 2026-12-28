'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parseItem } = require('../src/core/parser');
const T = require('../src/core/aitriage');
const items = require('./fixtures/craft-items.json').map((x) => parseItem(x.text));
const find = (name, n = 0) => items.filter((i) => i.name === name)[n];

const low = (extra) => parseItem(`Item Class: Rings\nRarity: Rare\nBad Loop\nUnset Ring\n--------\nItem Level: 82\n--------\n{ Prefix Modifier "Hale" (Tier: 13) — Life }\n+12(10-19) to maximum Life\n{ Suffix Modifier "of the Brute" (Tier: 8) — Attribute }\n+6(5-8) to Strength\n${extra}`);

test('craft check: every sample item finds its mod list, and every mod in it', () => {
  for (const it of items) {
    const f = T.facts(it);
    assert.ok(f.page, it.name);
    for (const m of f.mods) assert.ok(m.fams.length, `${it.name}: ${m.text}`);
  }
});

test('craft check: armour picks its list by its defences', () => {
  assert.equal(T.pageFor(find('Rage Cloak')), 'Body_Armours_dex');
  assert.equal(T.pageFor(find('Sorrow Hold')), 'Gloves_dex_int');
  assert.equal(T.pageFor({ itemClass: 'Targes', raw: '' }), 'Bucklers');
  assert.equal(T.pageFor({ itemClass: 'Waystones', raw: '' }), null);
});

test('craft check: the tiers worked out from the list agree with the game', () => {
  for (const it of items) for (const m of T.modsOf(it)) {
    const r = T.facts(it).mods.find((x) => x.text === m.text);
    if (r.of) assert.equal(r.tier, m.tier, `${it.name}: ${m.text}`);
  }
});

test('craft check: only open sides, and never a kind of mod the item already has', () => {
  const f = T.facts(find('Ghoul Gnarl')); // 1 prefix (mana), 3 suffixes
  assert.deepEqual(f.open, { prefix: 2, suffix: 0 });
  assert.ok(f.canRoll.length);
  assert.ok(f.canRoll.every((x) => x.type === 'p'));
  assert.ok(!f.canRoll.some((x) => /^\+\([\d-]+\) to maximum Mana$/.test(x.best)));
  assert.equal(f.bone, 'Preserved Jawbone');
});

test('craft check: odds add up to 100, and unknown weights get none', () => {
  const ring = T.facts(low('')).canRoll;
  const sum = ring.reduce((a, x) => a + (x.chance || 0), 0);
  assert.ok(Math.abs(sum - 100) < 3, String(sum));
  const wand = T.facts(find('Ghoul Gnarl'));
  assert.ok(wand.unknownWeights);
  assert.ok(wand.canRoll.some((x) => x.chance == null));
  assert.match(T.describe(find('Ghoul Gnarl'), {}), /at most /);
});

test('craft check: a desecrated item can\'t be desecrated again', () => {
  const f = T.facts(find('Victory Song', 1));
  assert.ok(f.hasDesecrated);
  assert.equal(f.bone, null);
  assert.equal(f.wells.length, 0);
});

test('craft check: clear cases need no request', () => {
  assert.equal(T.instant(low('--------\nCorrupted'), 'poe2').verdict, 'vendor');
  assert.equal(T.instant(low(''), 'poe2'), null); // open slots: worth asking
  for (const it of items) assert.equal(T.instant(it, 'poe2'), null, it.name);
  assert.match(T.instant(low(''), 'poe1').error, /Path of Exile 2/);
  assert.equal(T.instant(parseItem('Item Class: Rings\nRarity: Unique\nX\nGold Ring\n--------\nItem Level: 80'), 'poe2').verdict, 'price');
  assert.match(T.instant(parseItem('Item Class: Rings\nRarity: Rare\nX\nGold Ring\n--------\nItem Level: 80\n--------\n+12 to maximum Life'), 'poe2').error, /prefixes and suffixes/);
  assert.match(T.instant(low('{ Prefix Modifier "Veiled" }\nDesecrated Prefix'), 'poe2').error, /Well of Souls/);
});

test('craft check: a corrupted item with a good mod is still asked about', () => {
  assert.equal(T.instant(low('{ Suffix Modifier "of Nirvana" (Tier: 1) — Mana }\n67(60-69)% increased Mana Regeneration Rate\n--------\nCorrupted'), 'poe2'), null);
});

test('craft check: the request leaves out price notes and carries nothing about the player', () => {
  const it = parseItem(`${find('Rage Cloak').raw}\n--------\nNote: ~b/o 5 divine`);
  const r = T.request(it, { 'Greater Exalted Orb': 6.04 }, 'claude-opus-5-6');
  const text = r.messages[0].content;
  assert.doesNotMatch(text, /~b\/o/);
  assert.match(text, /Greater Exalted Orb 6/);
  assert.deepEqual(Object.keys(r).sort(), ['betas', 'fallbacks', 'max_tokens', 'messages', 'model', 'output_config', 'system']);
  const h = T.request(it, {}, 'claude-haiku-5-5');
  assert.equal(h.model, 'claude-haiku-5-5');
  assert.ok(!h.fallbacks && !h.betas);
  assert.equal(T.request(it, {}, 'something-else').model, T.DEFAULT_MODEL);
});

const reply = (o, stop) => ({ stop_reason: stop || 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o) }] });
test('craft check: the answer is checked before it is shown', () => {
  const a = { verdict: 'craft', reason: 'Two strong mods.', good_mods: ['a'], steps: ['1', '2', '3', '4'], confidence: 'high' };
  const it = find('Ghoul Gnarl');
  assert.equal(T.readAnswer(reply(a), it).steps.length, 3);
  assert.deepEqual(T.readAnswer(reply({ ...a, verdict: 'vendor' }), it).steps, []);
  // the game's rules win: a corrupted item is never "craft"
  assert.equal(T.readAnswer(reply(a), low('--------\nCorrupted')).verdict, 'price');
  assert.throws(() => T.readAnswer(reply({ ...a, verdict: 'keep' }), it), /couldn't be read/);
  assert.throws(() => T.readAnswer(reply('{"verdict":'), it), /couldn't be read/);
  assert.throws(() => T.readAnswer(reply(a, 'max_tokens'), it), /cut off/);
  assert.throws(() => T.readAnswer(reply(a, 'refusal'), it), /declined/);
});

test('craft check: cost from the token counts', () => {
  assert.equal(T.cost({ input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6 }, 'claude-opus-5-6'), 24.2);
  assert.equal(T.cost({ input_tokens: 1 }, 'other'), null);
});

test('craft check: the API key stays out of the settings (pages and backups see those)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'aitriage.js'), 'utf8');
  assert.match(src, /safeStorage\.encryptString\(key\)/);
  assert.doesNotMatch(src, /setSetting\('[^']*[kK]ey[^']*',\s*key/);
  assert.ok(!require('../src/core/settable').settable('aiTriageModel'));
});

test('craft check: a magic item counts the slots it has once it is rare', () => {
  const it = low('');
  const magic = parseItem(it.raw.replace('Rarity: Rare', 'Rarity: Magic').replace('Bad Loop\n', ''));
  assert.equal(T.instant(magic, 'poe2'), null); // 1 prefix, 1 suffix: full as magic, not as rare
  assert.deepEqual(T.facts(magic).open, { prefix: 2, suffix: 2 });
  assert.match(T.describe(magic, {}), /once a Regal Orb makes it rare/);
});

test('craft check: below item level 35 the odds are for a plain Exalted Orb', () => {
  const it = parseItem(low('').raw.replace('Item Level: 82', 'Item Level: 20'));
  assert.match(T.describe(it, {}), /What an Exalted Orb can add/);
  assert.ok(T.facts(it).canRoll.some((x) => x.tiers > 1));
});

test('craft check: a rare jewel has two prefixes and two suffixes', () => {
  assert.deepEqual(T.facts(parseItem('Item Class: Jewels\nRarity: Rare\nX\nRuby\n--------\nItem Level: 82\n--------\n{ Prefix Modifier "A" (Tier: 1) }\n10% increased Fire Damage')).open, { prefix: 1, suffix: 2 });
  assert.match(T.SYSTEM, /rare jewels 2 and 2/);
});
