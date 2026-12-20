'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseItem } = require('../src/core/parser');
const M = require('../src/core/modbreak');

const JEWEL = 'Item Class: Jewels\nRarity: Rare\nStorm Spark\nRuby\n--------\nItem Level: 84\n--------\n7% increased maximum Life\n+15% to Fire Resistance\n14% increased Global Physical Damage\n';
const RELIC = 'Item Class: Relics\nRarity: Magic\nAbiding Vase Relic of the Sekhemas\n--------\nItem Level: 70\n--------\n+12% to Honour Resistance (implicit)\n--------\n8% increased Movement Speed in Trials\n';
const RING = 'Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\nRequires: Level 40\n--------\nItem Level: 80\n--------\n+30% to Fire Resistance (implicit)\n--------\n+40 to maximum Life\n+30% to Fire Resistance\n';

test('modbreak: a jewel has one copy per mod, each without that line', () => {
  const v = M.variants(parseItem(JEWEL));
  assert.deepStrictEqual(v.map((x) => x.text), ['7% increased maximum Life', '+15% to Fire Resistance', '14% increased Global Physical Damage']);
  for (const x of v) {
    assert.doesNotMatch(x.raw, new RegExp(x.text.replace(/[+%]/g, '\\$&')));
    assert.match(x.raw, /^Item Class: Jewels$/m);
    assert.strictEqual(x.raw.split('\n').length, parseItem(JEWEL).raw.split('\n').length - 1);
  }
});

test('modbreak: implicits count, properties and requirements do not', () => {
  const lines = M.modLines(parseItem(RING));
  assert.deepStrictEqual(lines.map((l) => l.tag), ['implicit', 'explicit', 'explicit']);
  const relic = M.modLines(parseItem(RELIC));
  assert.deepStrictEqual(relic.map((l) => l.text), ['+12% to Honour Resistance (implicit)', '8% increased Movement Speed in Trials']);
});

test('modbreak: two lines with the same words: only one is taken out', () => {
  const it = parseItem(RING);
  const v = M.variants(it);
  const implicit = v.find((x) => x.tag === 'implicit');
  assert.ok(implicit);
  assert.match(implicit.raw, /^\+30% to Fire Resistance$/m); // the explicit copy stays
  assert.doesNotMatch(implicit.raw, /\(implicit\)/);
  assert.strictEqual(M.withoutLine(it.raw, 'not on the item'), null);
});

test('modbreak: what a line is worth is the whole item minus the item without it', () => {
  const before = { CombinedDPS: 1000, TotalEHP: 10000, Life: 2000, FireResist: 75, FireResistTotal: 80, ColdResist: 60, ColdResistTotal: 60 };
  const full = { CombinedDPS: 1100, TotalEHP: 10500, Life: 2100, FireResist: 75, FireResistTotal: 95, ColdResist: 70, ColdResistTotal: 70 };
  const noFire = { ...full, FireResist: 75, FireResistTotal: 80 }; // all over the cap
  const noCold = { ...full, ColdResist: 60, ColdResistTotal: 60, TotalEHP: 10200 };
  const noDmg = { ...full, CombinedDPS: 1000 };
  const fire = M.contribution(before, full, noFire);
  assert.deepStrictEqual(fire, { res: [{ el: 'Fire', total: 15, counts: 0 }] });
  const cold = M.contribution(before, full, noCold);
  assert.strictEqual(cold.ehp, 3);
  assert.deepStrictEqual(cold.res, [{ el: 'Cold', total: 10, counts: 10 }]);
  assert.strictEqual(M.contribution(before, full, noDmg).dps, 10);
  assert.deepStrictEqual(M.contribution(before, full, full), {});
});

test('modbreak: minion builds are measured on minion damage', () => {
  const before = { CombinedDPS: 10, MinionDPS: 5000 };
  const c = M.contribution(before, { CombinedDPS: 10, MinionDPS: 5500 }, { CombinedDPS: 10, MinionDPS: 5000 });
  assert.strictEqual(c.dps, 10);
  assert.strictEqual(c.minion, true);
});

test('modbreak: rows mark lines that change nothing and copies that failed', () => {
  const lines = [{ text: 'a', tag: 'explicit' }, { text: 'b', tag: 'explicit' }, { text: 'c', tag: 'explicit' }];
  const before = { CombinedDPS: 100 }; const full = { CombinedDPS: 120 };
  const rows = M.breakdown(lines, before, full, [{ CombinedDPS: 100 }, { CombinedDPS: 120 }, null]);
  assert.strictEqual(rows[0].worth.dps, 20);
  assert.strictEqual(rows[1].none, true);
  assert.strictEqual(rows[2].failed, true);
});

test('modbreak: advanced copy: a mod goes with its header, a hybrid mod keeps it for its other line', () => {
  const ADV = 'Item Class: Jewels\nRarity: Rare\nStorm Spark\nRuby\n--------\nItem Level: 84\n--------\n{ Prefix Modifier "Hale" (Tier: 2) — Life }\n7(6-8)% increased maximum Life\n{ Suffix Modifier "of the Kiln" (Tier: 3) — Fire, Resistance }\n+15(13-17)% to Fire Resistance\n{ Prefix Modifier "Hybrid" (Tier: 1) — Damage }\n10(8-12)% increased Global Physical Damage\n+20(15-25) to Accuracy Rating\n';
  const v = M.variants(parseItem(ADV));
  assert.strictEqual(v.length, 4);
  const life = v.find((x) => /Life/.test(x.text));
  assert.doesNotMatch(life.raw, /Hale/);
  assert.match(life.raw, /of the Kiln/);
  const fire = v.find((x) => /Fire/.test(x.text));
  assert.doesNotMatch(fire.raw, /of the Kiln/);
  const phys = v.find((x) => /Physical/.test(x.text));
  assert.match(phys.raw, /"Hybrid"[^\n]*\n\+20\(15-25\) to Accuracy Rating/);
  const acc = v.find((x) => /Accuracy/.test(x.text));
  assert.match(acc.raw, /"Hybrid"[^\n]*\n10\(8-12\)% increased Global Physical Damage$/);
});
