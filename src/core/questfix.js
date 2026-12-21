'use strict';

// Path of Building 2's campaign quest rewards: +100 Spirit, +10% to each elemental resistance and
// some life in all. Since Path of Building 0.27 they are passive tree nodes, not Configuration
// settings, so a build saved before that (or an export without them) has none and would be judged
// with 0 Spirit from quests. The engine (pob/server.lua, QUEST_NODES) adds the ones the build's
// level is past when its tree has no quest node at all, and says which in questsAdded (their stat
// lines). This list is the same nine rewards; test/questfix.test.js checks both against the
// bundled tree.

const QUESTS = [
  { id: 34570, level: 2, stat: '+10% to Cold Resistance' },
  { id: 14354, level: 11, stat: '+30 to Spirit' },
  { id: 17386, level: 15, stat: '+20 to maximum Life' },
  { id: 49308, level: 30, stat: '+10% to Lightning Resistance' },
  { id: 46213, level: 36, stat: '+30 to Spirit' },
  { id: 49123, level: 37, stat: '+10% to Fire Resistance' },
  { id: 9654, level: 51, stat: '5% increased maximum Mana' },
  { id: 48343, level: 61, stat: '5% increased maximum Life' },
  { id: 55625, level: 61, stat: '+40 to Spirit' },
];

// the engine's questsAdded (stat lines) -> "+100 Spirit, +10% to each elemental resistance, more life"
function summary(added) {
  const lines = (added || []).map(String);
  const spirit = lines.filter((s) => /Spirit/.test(s)).reduce((n, s) => n + Number((s.match(/\d+/) || [0])[0]), 0);
  const res = lines.filter((s) => /Resistance/.test(s)).length;
  const life = lines.some((s) => /Life/.test(s));
  return [spirit ? `+${spirit} Spirit` : '', res ? `+10% to ${res === 3 ? 'each elemental resistance' : `${res} resistance${res === 1 ? '' : 's'}`}` : '', life ? 'more life' : ''].filter(Boolean).join(', ');
}

module.exports = { QUESTS, summary };
