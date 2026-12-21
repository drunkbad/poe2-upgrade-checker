'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Q = require('../src/core/questfix');

const ROOT = path.join(__dirname, '..');
const TREE = path.join(ROOT, 'vendor', 'pob', 'src', 'TreeData', '1_0', 'tree.lua');

test('questfix: the engine adds the same quest nodes as questfix.js lists', () => {
  const lua = fs.readFileSync(path.join(ROOT, 'pob', 'server.lua'), 'utf8');
  const block = lua.match(/local QUEST_NODES = \{([\s\S]*?)\n\}/)[1];
  const got = [...block.matchAll(/\{ id = (\d+), level = (\d+) \}/g)].map((m) => ({ id: Number(m[1]), level: Number(m[2]) }));
  assert.deepStrictEqual(got, Q.QUESTS.map(({ id, level }) => ({ id, level })));
});

test('questfix: each one is a quest reward node with that stat in the bundled tree', { skip: !fs.existsSync(TREE) }, () => {
  const lua = fs.readFileSync(TREE, 'utf8').replace(/\r/g, '');
  for (const q of Q.QUESTS) {
    const start = lua.indexOf(`\n\t\t[${q.id}]={`);
    assert.ok(start > 0, `node ${q.id} is in the tree`);
    const body = lua.slice(start, lua.indexOf('\n\t\t},', start));
    assert.match(body, /isQuestReward=true/, `node ${q.id} is a quest reward`);
    assert.ok(body.includes(`"${q.stat}"`), `node ${q.id} gives ${q.stat}`);
  }
});

test('questfix: summary of what the engine added', () => {
  assert.strictEqual(Q.summary(Q.QUESTS.map((q) => q.stat)), '+100 Spirit, +10% to each elemental resistance, more life');
  assert.strictEqual(Q.summary(Q.QUESTS.filter((q) => q.level <= 30).map((q) => q.stat)), '+30 Spirit, +10% to 2 resistances, more life');
  assert.strictEqual(Q.summary([]), '');
});
