'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Q = require('../src/core/questfix');

const VENDOR = path.join(__dirname, '..', 'vendor', 'pob', 'src', 'Data', 'QuestRewards.lua');
test('questfix: the list matches the bundled Path of Building', { skip: !fs.existsSync(VENDOR) }, () => {
  const lua = fs.readFileSync(VENDOR, 'utf8').replace(/\r/g, ''); // Windows checkouts have CRLF line ends
  const got = [];
  for (const b of lua.match(/\{[^{}]*\}/g)) {
    const f = Object.fromEntries([...b.matchAll(/\["(\w+)"\] = "?([^",\n]*)"?/g)].map((m) => [m[1], m[2]]));
    if (f.useConfig === 'true' && f.Stat) got.push({ key: `quest${f.Description}${f.Area}${f.Info}`, level: Number(f.AreaLevel), stat: f.Stat });
  }
  assert.deepStrictEqual(got, Q.QUESTS.map(({ key, level, stat }) => ({ key, level, stat })));
});

const build = (level, states) => `<?xml version="1.0"?>\n<PathOfBuilding2>\n<Build level="${level}" className="Shadow"/>\n<Config><ConfigSet id="1">\n${Q.QUESTS.map((q, i) => `<Input boolean="${states[i] ? 'true' : 'false'}" name="${q.key.replace(/'/g, '&apos;')}"/>`).join('\n')}\n</ConfigSet></Config>\n</PathOfBuilding2>`;
const onIn = (xml) => Q.QUESTS.filter((q) => new RegExp(`boolean="true" name="${q.key.replace(/'/g, '&apos;')}"`).test(xml)).length;

test('questfix: an all-off export gets the quests its level is past back on', () => {
  const r = Q.fix(build(68, Array(9).fill(false)));
  assert.strictEqual(r.on.length, 9);
  assert.strictEqual(onIn(r.xml), 9);
  assert.strictEqual(Q.summary(r.on), '+100 Spirit, +10% to each elemental resistance, more life');
  const r30 = Q.fix(build(30, Array(9).fill(false)));
  assert.deepStrictEqual(r30.on.map((q) => q.level), [2, 11, 15, 30]);
  assert.strictEqual(onIn(r30.xml), 4);
});
test('questfix: a build with any quest on, a PoE1 build or a missing quest is left alone', () => {
  const mixed = build(68, [true, false, false, false, false, false, false, false, false]);
  assert.deepStrictEqual(Q.fix(mixed), { xml: mixed, on: [] });
  const poe1 = build(68, Array(9).fill(false)).replace(/PathOfBuilding2/g, 'PathOfBuilding');
  assert.strictEqual(Q.fix(poe1).on.length, 0);
  const short = build(68, Array(9).fill(false)).replace(/<Input[^>]*Lythara"\/>/, '');
  assert.strictEqual(Q.fix(short).on.length, 0);
});

test('questfix: each configuration set is fixed on its own', () => {
  const one = build(68, Array(9).fill(false));
  const set = one.match(/<ConfigSet[\s\S]*?<\/ConfigSet>/)[0];
  const mixed = set.replace('id="1"', 'id="3"').replace('boolean="false"', 'boolean="true"');
  const two = one.replace(set, `${set}\n${set.replace('id="1"', 'id="2"')}\n${mixed}`);
  const r = Q.fix(two);
  assert.strictEqual(r.on.length, 9);
  const sets = r.xml.match(/<ConfigSet[\s\S]*?<\/ConfigSet>/g);
  assert.deepStrictEqual(sets.map(onIn), [9, 9, 1]); // the set with one quest on is left as it was
});
