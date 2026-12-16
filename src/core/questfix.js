'use strict';

// Path of Building 2's campaign quest rewards (Configuration tab, on by default): +100 Spirit,
// +10% to each elemental resistance and some life in all. Some exports (poe.ninja's, seen 2026-12)
// come with every one of them switched off, so a level 68 character is judged with 35 Spirit
// instead of 135 and lower resistances, and every item without Spirit looks like it breaks the
// build. When a PoE2 build has them all off, the ones its level is past are switched back on.
// From PoB 0.26's Data/QuestRewards.lua (useConfig entries with a Stat); test/questfix.test.js
// checks this list against the bundled Path of Building.

const QUESTS = [
  { key: 'questAct 1ClearfellBeira', area: 'Clearfell', level: 2, stat: '+10% to Cold Resistance' },
  { key: 'questAct 1FreythornKing In The Mists', area: 'Freythorn', level: 11, stat: '+30 to Spirit' },
  { key: 'questAct 1Ogham ManorCandlemass', area: 'Ogham Manor', level: 15, stat: '+20 to maximum Life' },
  { key: 'questAct 2Spires of DesharSisters of Garukhan Shrine', area: 'Spires of Deshar', level: 30, stat: '+10% to Lightning Resistance' },
  { key: 'questAct 3Azak BogIgnagduk', area: 'Azak Bog', level: 36, stat: '+30 to Spirit' },
  { key: "questAct 3Jiquani's MachinariumBlackjaw", area: "Jiquani's Machinarium", level: 37, stat: '+10% to Fire Resistance' },
  { key: 'questAct 4Eye of HinekoraSilent Hall', area: 'Eye of Hinekora', level: 51, stat: '5% increased Maximum Mana' },
  { key: 'questInterlude 2Khari CrossingMolten Shrine', area: 'Khari Crossing', level: 61, stat: '5% increased maximum Life' },
  { key: 'questInterlude 3Kriar VillageLythara', area: 'Kriar Village', level: 61, stat: '+40 to Spirit' },
];

const unesc = (s) => s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// -> { xml, on: [quest...] }: the build with the quests switched back on (on is empty when nothing changed)
function fix(xml) {
  const none = { xml, on: [] };
  if (typeof xml !== 'string' || !/<PathOfBuilding2[\s>]/.test(xml)) return none;
  const lvl = Number(((xml.match(/<Build\b[^>]*\blevel="(\d+)"/) || [])[1]));
  if (!(lvl > 0)) return none;
  // each configuration set on its own (a build can have several; any of them can be the active one)
  const on = QUESTS.filter((q) => q.level <= lvl);
  let changed = false;
  const fixSet = (block) => {
    const byKey = new Map();
    for (const m of block.matchAll(/<Input\b[^>]*\bname="(quest[^"]*)"[^>]*\/>/g)) {
      const q = QUESTS.find((x) => x.key === unesc(m[1]));
      if (q) byKey.set(q.key, m[0]);
    }
    // only the "all off" export: a set where you switched some off yourself is left as it is
    if (byKey.size < QUESTS.length || [...byKey.values()].some((tag) => !/\bboolean="false"/.test(tag))) return block;
    let out = block;
    for (const q of on) { const tag = byKey.get(q.key); out = out.replace(tag, tag.replace('boolean="false"', 'boolean="true"')); }
    if (on.length) changed = true;
    return out;
  };
  const out = /<ConfigSet\b/.test(xml)
    ? xml.replace(/<ConfigSet\b[\s\S]*?<\/ConfigSet>/g, fixSet)
    : xml.replace(/<Config\b[\s\S]*?<\/Config>/, fixSet);
  if (!changed) return none;
  return { xml: out, on };
}

// "+100 Spirit, +10% to each elemental resistance and more life" style summary
function summary(on) {
  const spirit = on.filter((q) => /Spirit/.test(q.stat)).reduce((n, q) => n + Number((q.stat.match(/\d+/) || [0])[0]), 0);
  const res = on.filter((q) => /Resistance/.test(q.stat)).length;
  const life = on.some((q) => /Life/.test(q.stat));
  return [spirit ? `+${spirit} Spirit` : '', res ? `+10% to ${res === 3 ? 'each elemental resistance' : `${res} resistance${res === 1 ? '' : 's'}`}` : '', life ? 'more life' : ''].filter(Boolean).join(', ');
}

module.exports = { QUESTS, fix, summary };
