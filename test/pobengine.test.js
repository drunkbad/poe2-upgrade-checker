'use strict';

// Path of Building engines for both games, through pob/server.lua. Needs the vendored PoBs
// (node tools/get-pob.js) and a host for this OS; skipped when they aren't there.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/pobengine');
const { tradeBody } = require('../src/core/pob');

const ROOT = path.join(__dirname, '..');
const fx = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const mk = (game) => createEngine({ log: () => {}, appPath: ROOT, packaged: false, game });
const e1 = mk('poe1'); const e2 = mk('poe2');
const skip1 = !e1.available() && 'Path of Building (PoE1) or its host is not installed here';
const skip2 = !e2.available() && 'Path of Building (PoE2) or its host is not installed here';
test.after(() => { e1.kill(); e2.kill(); });

const RING = 'Item Class: Rings\nRarity: Rare\nGale Loop\nTwo-Stone Ring\n--------\nRequirements:\nLevel: 66\n--------\nItem Level: 84\n--------\n+16% to Fire and Cold Resistances (implicit)\n--------\n+68 to maximum Life\n+42% to Fire Resistance\n+38% to Lightning Resistance\n+31% to Cold Resistance\n+25% to Chaos Resistance\n';
const JEWEL = 'Item Class: Jewels\nRarity: Rare\nStorm Spark\nCrimson Jewel\n--------\nItem Level: 84\n--------\n7% increased maximum Life\n+15% to Fire Resistance\n14% increased Global Physical Damage\n';

test('PoB1: loads a PoE1 build', { skip: skip1, timeout: 120000 }, async () => {
  const r = await e1.loadBuild(fx('pob1/berserker-3_29.xml'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.game, 'poe1');
  assert.strictEqual(r.ascendancy, 'Berserker');
  assert.strictEqual(r.treeVersion, '3_29');
  assert.ok(r.stats.Life > 1000, 'life ' + r.stats.Life);
  assert.ok(r.stats.CombinedDPS > 0, 'dps ' + r.stats.CombinedDPS);
  assert.strictEqual(r.stats.Spirit, undefined); // no Spirit in PoE1
  assert.ok(r.stats.ManaUnreserved != null || r.stats.LifeUnreserved != null);
  assert.ok(r.gear['Body Armour'] && r.gear['Ring 1']);
});

test('PoB1: judges a ring and a jewel', { skip: skip1, timeout: 120000 }, async () => {
  const [ring, jewel] = await e1.evalItems([{ slot: 'Ring 1', text: RING }, { slot: 'Jewel', text: JEWEL }]);
  assert.strictEqual(ring.ok, true, ring.error);
  assert.ok(ring.after.FireResist != null && ring.before.Life > 0);
  assert.strictEqual(jewel.ok, true, jewel.error);
  assert.ok(jewel.multi.length >= 5, 'sockets ' + jewel.multi.length);
  assert.ok(jewel.multi.some((m) => m.replacingCluster), 'cluster sockets are marked');
});

test('PoB1: weighted trade search targets the PoE1 trade site', { skip: skip1, timeout: 120000 }, async () => {
  const q = await e1.makeQuery({ slot: 'Ring 1', weights: [{ stat: 'CombinedDPS', weightMult: 0.6 }, { stat: 'TotalEHP', weightMult: 0.4 }] });
  assert.strictEqual(q.ok, true, q.error);
  const s = JSON.stringify(q.query);
  assert.ok(/explicit\.stat_\d+/.test(s), 'has stat ids');
  assert.ok(q.modWeights.length > 3);
});

test('PoB1: a build on an old passive tree moves to the newest one', { skip: skip1, timeout: 120000 }, async () => {
  const r = await e1.loadBuild(fx('pob1/occultist-3_13.xml'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.ascendancy, 'Occultist');
  assert.strictEqual(r.treeVersion, '3_30');
  assert.deepStrictEqual(r.treeConverted, { from: '3_13', to: '3_30' });
});

test('PoB1 refuses a PoE2 build, PoB2 a PoE1 build', { skip: skip1 || skip2, timeout: 120000 }, async () => {
  await assert.rejects(e1.loadBuild(fx('pob2-minimal.xml')), /Path of Building 2 build/);
  await assert.rejects(e2.loadBuild(fx('pob1/berserker-3_29.xml')), /Path of Exile 1/);
});

test('PoB2: weighted trade search comes back ready for the trade site', { skip: skip2, timeout: 120000 }, async () => {
  await e2.loadBuild(fx('pob2-minimal.xml'));
  const q = await e2.makeQuery({ slot: 'Ring 1', weights: [{ stat: 'FullDPS', weightMult: 0.6 }, { stat: 'TotalEHP', weightMult: 0.4 }] });
  assert.strictEqual(q.ok, true, q.error);
  // what pobQueryFor does with it: the search, pobSearch and the loot filter read body.query.stats
  const body = tradeBody(typeof q.query === 'string' ? JSON.parse(q.query) : q.query);
  const wg = body.query.stats.find((g) => g.type === 'weight');
  assert.ok(wg && wg.filters.length > 3, 'weighted stats');
  assert.ok(body.query.filters.type_filters, 'item category');
  assert.deepStrictEqual(body.sort, { 'statgroup.0': 'desc' });
});

test('PoB2 still works next to PoB1', { skip: skip2, timeout: 120000 }, async () => {
  const r = await e2.loadBuild(fx('pob2-minimal.xml'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.game, 'poe2');
});

test('PoB2 1.0: a Shadow trap build from a .build file loads on the 1.0 tree and judges an item', { skip: skip2, timeout: 120000 }, async () => {
  // 1.0 added Shadow and the trap skills: the bundled Path of Building must know both
  const BP = require('../src/core/buildplanner');
  const b = {
    name: 'Shadow traps', ascendancy: 'Shadow2',
    passives: [{ id: 'attack_speed2_' }, { id: 'dexterity46' }],
    skills: [{ id: 'Metadata/Items/Gems/SkillGemConcussiveTrap', support_skills: [{ id: 'Metadata/Items/Gems/SupportGemMultitrap' }] }],
  };
  const { xml } = BP.toPob(BP.parse(JSON.stringify(b)), { level: 60 });
  const r = await e2.loadBuild(xml);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.treeVersion, '1_0');
  assert.strictEqual(r.className, 'Shadow');
  assert.strictEqual(r.ascendancy, 'Infiltrator');
  assert.strictEqual(r.mainSkill, 'Concussive Trap');
  assert.ok(r.stats.TotalDPS > 0, 'dps ' + r.stats.TotalDPS);
  const [g] = await e2.evalItems([{ slot: 'Gloves', text: 'Item Class: Gloves\nRarity: Rare\nTest Grip\nVaal Gloves\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Cold Resistance' }]);
  assert.strictEqual(g.ok, true, g.error);
  assert.ok(g.after.Life > g.before.Life && g.after.ColdResistTotal > g.before.ColdResistTotal);
});

test('PoB1: links per slot, bows drop a shield, newer trees and timeless jewels', { skip: skip1, timeout: 180000 }, async () => {
  const xml = fx('pob1/berserker-3_29.xml');
  let r = await e1.loadBuild(xml);
  assert.ok(r.slotGems && r.slotGems['Body Armour'] && r.slotGems['Body Armour'].gems >= 4, JSON.stringify(r.slotGems));
  assert.ok(r.gearTypes && r.gearTypes['Weapon 1'] && r.gearTypes['Weapon 1'].type, JSON.stringify(r.gearTypes));
  const BOW = 'Item Class: Bows\nRarity: Rare\nX\nThicket Bow\n--------\nItem Level: 80\n--------\n+40 to maximum Life\n';
  const [b] = await e1.evalItems([{ slot: 'Weapon 1', text: BOW }]);
  assert.strictEqual(b.ok, true, b.error);
  if (b.before.BlockChance > 0) assert.ok(!(b.after.BlockChance > 0), 'the shield should come off for a bow');
  // a build from a newer Path of Building
  r = await e1.loadBuild(xml.replace(/treeVersion="3_29"/g, 'treeVersion="3_99"'));
  assert.strictEqual(r.ok, true, r.error);
  assert.ok(r.treeConverted && r.treeConverted.newer, JSON.stringify(r.treeConverted));
  // a timeless jewel in a socket: its lookup table comes with the app, so it stays in
  const GV = 'Rarity: UNIQUE\nGlorious Vanity\nTimeless Jewel\nLimited to: 1 Historic\nRadius: Large\nImplicits: 0\nBathed in the blood of 1234 sacrificed in the name of Doryani\nPassives in radius are Conquered by the Vaal\nHistoric';
  const sock = (xml.match(/<Socket nodeId="(\d+)" itemId="0"\/>/) || [])[1];
  if (sock) {
    const withGv = xml.replace('</Items>', `<Item id="9999">\n${GV}\n</Item>\n</Items>`).replace(`<Socket nodeId="${sock}" itemId="0"/>`, `<Socket nodeId="${sock}" itemId="9999"/>`);
    r = await e1.loadBuild(withGv);
    assert.strictEqual(r.ok, true, r.error);
    assert.strictEqual(r.timelessRemoved, undefined, 'the Legion timeless tables are bundled');
    assert.ok(r.stats.Life > 1000);
  }
  // the trees of the last few leagues come along, so those builds aren't moved to the newest one
  r = await e1.loadBuild(xml.replace(/treeVersion="3_29"/g, 'treeVersion="3_27"'));
  assert.strictEqual(r.treeVersion, '3_27');
  assert.strictEqual(r.treeConverted, undefined);
});

// Parity with Path of Building's own item tooltip: the same lines, and they agree with before/after.
const num = (t) => Number(String(t).replace(/,/g, '').match(/^[+-][\d.]+/)[0]);
test('PoB1: an item comes with every line of Path of Building\'s own comparison', { skip: skip1, timeout: 120000 }, async () => {
  await e1.loadBuild(fx('pob1/berserker-3_29.xml'), []);
  const [ring] = await e1.evalItems([{ slot: 'Ring 1', text: RING }]);
  assert.strictEqual(ring.ok, true, ring.error);
  assert.ok(Array.isArray(ring.lines) && ring.lines.length > 5, JSON.stringify(ring.lines));
  assert.ok(ring.lines.every((l) => typeof l.text === 'string' && !/\^x?[0-9A-F]/.test(l.text) && typeof l.good === 'boolean'));
  const life = ring.lines.find((l) => / Total Life/.test(l.text));
  assert.ok(life, 'a Total Life line');
  assert.strictEqual(num(life.text), Math.round(ring.after.Life - ring.before.Life));
  assert.strictEqual(life.good, ring.after.Life > ring.before.Life);
  const dps = ring.lines.find((l) => / Combined DPS/.test(l.text));
  assert.ok(dps && Math.abs(num(dps.text) - (ring.after.CombinedDPS - ring.before.CombinedDPS)) < 1, JSON.stringify(dps));
  // jewels: one list per socket; flasks: one per flask slot
  const [jewel] = await e1.evalItems([{ slot: 'Jewel', text: JEWEL }]);
  assert.ok(jewel.multi.some((m) => m.lines && m.lines.length), 'jewel sockets carry lines');
});

test('PoB1: the main skill stays the same one when gear with its own skill comes and goes', { skip: skip1, timeout: 180000 }, async () => {
  const HE = 'Item Class: Helmets\nRarity: Rare\nDoom Top\nEternal Burgonet\n--------\nItem Level: 84\n--------\n+60 to maximum Life\nGrants Level 20 Enduring Cry Skill\n';
  const xml = fx('pob1/berserker-3_29.xml');
  const AM = 'Item Class: Amulets\nRarity: Rare\nDoom Charm\nOnyx Amulet\n--------\nItem Level: 84\n--------\n+60 to maximum Life\nGrants Level 22 Determination Skill\n';
  e1.setBuild(xml, [{ slot: 'Helmet', text: HE }, { slot: 'Amulet', text: AM }], { name: 'Enduring Cry' });
  await e1.ensureLoaded();
  let sk = await e1.skills();
  const mainOf = (list) => (list.find((s) => s.main) || {}).name;
  assert.strictEqual(mainOf(sk), 'Enduring Cry');
  // the build's gloves grant a skill too. PoB keeps the main skill as a place in its list, the gloves'
  // skill sits before the helmet's and the amulet's after it: without care the main one becomes Determination
  const other = sk.find((s) => s.item && s.name !== 'Enduring Cry' && s.name !== 'Determination');
  assert.ok(other && other.slot === 'Gloves', JSON.stringify(sk.filter((s) => s.item)));
  const plain = 'Item Class: Gloves\nRarity: Rare\nPlain Paw\nTitan Gauntlets\n--------\nItem Level: 84\n--------\n+50 to maximum Life\n';
  const [p] = await e1.evalPairs([{ a: { slot: 'Gloves', text: plain }, bs: [{ slot: 'Ring 1', text: RING }] }]);
  assert.strictEqual(p.ok, true, p.error);
  assert.strictEqual(p.results.length, 1);
  assert.ok(p.results[0].ok && p.results[0].after.Life > 0, JSON.stringify(p.results[0]).slice(0, 200));
  sk = await e1.skills();
  assert.strictEqual(mainOf(sk), 'Enduring Cry', 'still the main skill after two items were tried together');
  e1.setBuild(xml, [], null);
});

test('PoB2: comparisons start from the character as it is, also for a build with no skills', { skip: skip2, timeout: 120000 }, async () => {
  const r = await e2.loadBuild(fx('pob2-minimal.xml'));
  assert.ok(r.stats.Life > 1000, 'level 92 life, not PoB\'s first level 1 pass: ' + r.stats.Life);
  const ring = 'Item Class: Rings\nRarity: Rare\nGale Loop\nSapphire Ring\n--------\nItem Level: 80\n--------\n+20% to Cold Resistance (implicit)\n--------\n+30% to Fire Resistance\n+40 to maximum Life\n';
  const [x] = await e2.evalItems([{ slot: 'Ring 1', text: ring }]);
  assert.strictEqual(x.ok, true, x.error);
  assert.strictEqual(x.before.Life, r.stats.Life);
  const life = x.lines.find((l) => / Total Life/.test(l.text));
  assert.ok(life && life.good, JSON.stringify(x.lines));
  assert.strictEqual(num(life.text), Math.round(x.after.Life - x.before.Life));
  assert.ok(x.after.Life - x.before.Life < 200, 'a +40 life ring, not a jump from level 1: ' + (x.after.Life - x.before.Life));
  assert.ok(x.lines.some((l) => /\+30% Fire Resistance/.test(l.text)));
});

const GRANITE = 'Item Class: Utility Flasks\nRarity: Magic\nAbecedarian\'s Granite Flask of the Armadillo\n--------\nLasts 5.00 Seconds\nConsumes 30 of 60 Charges on use\nCurrently has 0 Charges\n+1500 to Armour\n--------\nRequirements:\nLevel: 27\n--------\nItem Level: 84\n--------\n40% increased Armour during Effect\n--------\nRight click to drink. Can only hold charges while in belt. Refills as you kill monsters.\n';
const LIFE = 'Item Class: Life Flasks\nRarity: Magic\nSeething Divine Life Flask of Staunching\n--------\nRecovers 2400 Life over 0.30 seconds\nConsumes 15 of 45 Charges on use\nCurrently has 0 Charges\n--------\nRequirements:\nLevel: 60\n--------\nItem Level: 84\n--------\n66% reduced Recovery rate\n50% increased Amount Recovered\nGrants Immunity to Bleeding for 6 seconds if used while Bleeding\n--------\nRight click to drink. Can only hold charges while in belt. Refills as you kill monsters.\n';

test('PoB1: flasks are tried in the flask slots; gems say their socket colours', { skip: skip1, timeout: 120000 }, async () => {
  const s = await e1.loadBuild(fx('pob1/berserker-3_29.xml'));
  assert.strictEqual(s.ok, true);
  const [g, l] = await e1.evalItems([{ slot: 'Flask', text: GRANITE }, { slot: 'Flask', text: LIFE }]);
  assert.strictEqual(g.ok, true, g.error);
  assert.strictEqual(g.multi.length, 5);
  assert.ok(g.multi.every((m) => m.before && m.after && 'active' in m));
  assert.strictEqual(g.sub, 'Utility');
  assert.strictEqual(l.ok, true, l.error);
  assert.ok(l.flask && l.flask.life > 0, JSON.stringify(l.flask));
  const cg = Object.values(s.slotGems || {}).find((x) => x.colours);
  assert.ok(cg && cg.colours.R + cg.colours.G + cg.colours.B + cg.colours.W === cg.gems, JSON.stringify(s.slotGems));
});

test('PoB2: best mods to add skips what the item has and judges each option', { skip: skip2, timeout: 120000 }, async () => {
  await e2.loadBuild(fx('pob2-minimal.xml'));
  const ring = 'Item Class: Rings\nRarity: Rare\nGale Loop\nSapphire Ring\n--------\nItem Level: 80\n--------\n+20% to Cold Resistance (implicit)\n--------\n+30% to Fire Resistance\n+40 to maximum Life\n';
  const r = await e2.craftOptions({ text: ring, prefix: 2, suffix: 2, ilvl: 80 });
  const groups = r.options.map((o) => o.group);
  assert.ok(groups.includes('LightningResistance') && groups.includes('ColdResistance'), groups.join(' '));
  assert.ok(!groups.includes('FireResistance') && !groups.includes('IncreasedLife'), 'mods the ring has are left out');
  const none = await e2.craftOptions({ text: ring, prefix: 0, suffix: 0 });
  assert.strictEqual(none.options.length, 0);
  const ev = await e2.evalItems(r.options.slice(0, 5).map((o) => ({ slot: 'Ring 1', text: o.text })));
  assert.ok(ev.every((x) => x.ok), JSON.stringify(ev.find((x) => !x.ok)));
});

test('PoB2: 20% quality raises an armour piece\'s energy shield', { skip: skip2, timeout: 120000 }, async () => {
  await e2.loadBuild(fx('pob2-minimal.xml'));
  const Q = require('../src/core/quality');
  const body = 'Item Class: Body Armours\nRarity: Rare\nDoom Shell\nSacrificial Regalia\n--------\nEnergy Shield: 150 (augmented)\n--------\nItem Level: 80\n--------\n+80 to maximum Energy Shield\n';
  const [a, b] = await e2.evalItems([{ slot: 'Body Armour', text: body }, { slot: 'Body Armour', text: Q.withQuality(body) }]);
  assert.ok(b.after.EnergyShield > a.after.EnergyShield, `${a.after.EnergyShield} -> ${b.after.EnergyShield}`);
});

// A build with a trap on weapon set I (its trap skill usable with both sets) and daggers on set II
// (Blade of Night locked to set II), not added up in Full DPS
function twoSetBuild() {
  const BP = require('../src/core/buildplanner');
  const b = { name: 'Two sets', ascendancy: 'Shadow2', passives: [{ id: 'attack_speed2_' }], skills: [{ id: 'Metadata/Items/Gems/SkillGemConcussiveTrap' }] };
  let { xml } = BP.toPob(BP.parse(JSON.stringify(b)), { level: 60 });
  const gem = (id, name) => `<Gem gemId="Metadata/Items/Gems/${id}" nameSpec="${name}" level="15" quality="0" enabled="true"/>`;
  xml = xml.replace(/<SkillSet id="1">[\s\S]*?<\/SkillSet>/, `<SkillSet id="1">
    <Skill enabled="true" label="" mainActiveSkill="1" includeInFullDPS="false" set1="true" set2="true" set3="true">${gem('SkillGemConcussiveTrap', 'Concussive Trap')}</Skill>
    <Skill enabled="true" label="" mainActiveSkill="1" includeInFullDPS="false" set1="false" set2="true" set3="true">${gem('SkillGemBladeOfNight', 'Blade of Night')}</Skill>
  </SkillSet>`);
  xml = xml.replace(/<ItemSet id="1"><\/ItemSet>/, `<Item id="1">Rarity: RARE
Old Snare
Refined Trap
Item Level: 60
Implicits: 0
</Item><Item id="2">Rarity: RARE
Old Fang
Cinquedea
Item Level: 60
Implicits: 0
Adds 3 to 6 Physical Damage
</Item><ItemSet id="1" weaponSet="1"><Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="2"/></ItemSet>`);
  return xml;
}
const DAGGER = 'Item Class: Daggers\nRarity: Rare\nTest Fang\nCinquedea\n--------\nItem Level: 70\n--------\nAdds 15 to 30 Physical Damage\n18% increased Attack Speed\n+20% to Fire Resistance';

test('PoB2: a weapon is judged for its weapon set, skill by skill', { skip: skip2, timeout: 180000 }, async () => {
  const r = await e2.loadBuild(twoSetBuild());
  assert.strictEqual(r.ok, true, r.error);
  // set II: Blade of Night is the set's skill; the trap skill does more with set I, so it isn't
  const [d] = await e2.evalItems([{ slot: 'Weapon 1 Swap', text: DAGGER, set: 2 }]);
  assert.strictEqual(d.ok, true, d.error);
  assert.strictEqual(d.set, 2);
  assert.deepStrictEqual(d.skills.map((s) => s.name), ['Blade of Night']);
  assert.ok(d.after.CombinedDPS > d.before.CombinedDPS, `${d.before.CombinedDPS} -> ${d.after.CombinedDPS}`);
  assert.ok(d.after.FireResist > d.before.FireResist);
  // set I: the trap skill, judged with set I held; a dagger in set I loses the trap
  const [t] = await e2.evalItems([{ slot: 'Weapon 1', text: DAGGER, set: 1 }]);
  assert.strictEqual(t.ok, true, t.error);
  assert.strictEqual(t.skills[0].name, 'Concussive Trap');
  // asked for one skill: one comes back
  const [one] = await e2.evalItems([{ slot: 'Weapon 1 Swap', text: DAGGER, set: 2, skills: 1 }]);
  assert.strictEqual(one.skills.length, 1);
});

test('PoB2: a build saved on weapon set II judges your set I as its set II', { skip: skip2, timeout: 180000 }, async () => {
  const r = await e2.loadBuild(twoSetBuild().replace('<ItemSet id="1" weaponSet="1">', '<ItemSet id="1" weaponSet="2">'));
  assert.strictEqual(r.ok, true, r.error);
  // the app's Weapon (set 1) is the set the build uses: PoB's set II, with its daggers and Blade of Night
  const [d] = await e2.evalItems([{ slot: 'Weapon 1', text: DAGGER, set: 1 }]);
  assert.strictEqual(d.ok, true, d.error);
  assert.strictEqual(d.pobSet, 2);
  assert.deepStrictEqual(d.skills.map((s) => s.name), ['Blade of Night']);
});

test('PoB2: a two-hander judged per weapon set loses the offhand only in its "after"', { skip: skip2, timeout: 180000 }, async () => {
  const xml = twoSetBuild().replace('</ItemSet>', '<Slot name="Weapon 2 Swap" itemId="3"/></ItemSet>')
    .replace('<ItemSet id="1"', '<Item id="3">Rarity: RARE\nOld Wall\nSplintered Tower Shield\nItem Level: 60\nImplicits: 0\n+40% to Fire Resistance\n</Item><ItemSet id="1"');
  const r = await e2.loadBuild(xml);
  assert.strictEqual(r.ok, true, r.error);
  const BOW = 'Item Class: Bows\nRarity: Rare\nTest Arc\nCrude Bow\n--------\nItem Level: 70\n--------\nAdds 5 to 9 Physical Damage';
  const [b] = await e2.evalItems([{ slot: 'Weapon 1', text: BOW, set: 2 }]);
  assert.strictEqual(b.ok, true, b.error);
  assert.ok(b.before.FireResist > b.after.FireResist, `${b.before.FireResist} -> ${b.after.FireResist}`);
});

test('PoB2: what each mod does: a ring judged without each line in the same slot', { skip: skip2, timeout: 120000 }, async () => {
  const { parseItem } = require('../src/core/parser');
  const M = require('../src/core/modbreak');
  await e2.loadBuild(fx('pob2-minimal.xml'));
  const RING2 = 'Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\nItem Level: 80\n--------\n+25% to Fire Resistance (implicit)\n--------\n+60 to maximum Life\n+20% to Cold Resistance\n+12 to Strength\n';
  const item = parseItem(RING2);
  const vs = M.variants(item);
  assert.strictEqual(vs.length, 4);
  const res = await e2.evalItems([{ slot: 'Ring 1', text: item.raw }, ...vs.map((v) => ({ slot: 'Ring 1', text: v.raw }))]);
  assert.ok(res.every((r) => r && r.ok), JSON.stringify(res.map((r) => r && r.error)));
  const rows = M.breakdown(vs, res[0].before, res[0].after, res.slice(1).map((r) => r.after));
  const life = rows.find((r) => /maximum Life/.test(r.text));
  assert.ok(life.worth.life >= 60, 'life ' + JSON.stringify(life.worth));
  const cold = rows.find((r) => /Cold/.test(r.text));
  assert.deepStrictEqual(cold.worth.res.map((x) => [x.el, x.total]), [['Cold', 20]]);
  const str = rows.find((r) => /Strength/.test(r.text));
  assert.strictEqual(str.worth.str, 12);
});

test('PoB2: what each mod does on a weapon in set II is worked out with that set held', { skip: skip2, timeout: 180000 }, async () => {
  const { parseItem } = require('../src/core/parser');
  const M = require('../src/core/modbreak');
  await e2.loadBuild(twoSetBuild());
  const item = parseItem(DAGGER);
  const vs = M.variants(item);
  const req = (text) => ({ slot: 'Weapon 1 Swap', text, set: 2, skills: 1 });
  const res = await e2.evalItems([req(item.raw), ...vs.map((v) => req(v.raw))]);
  assert.ok(res.every((r) => r && r.ok), JSON.stringify(res.map((r) => r && r.error)));
  const rows = M.breakdown(vs, res[0].before, res[0].after, res.slice(1).map((r) => r.after));
  assert.ok(rows.find((r) => /Physical Damage/.test(r.text)).worth.dps > 0);
  assert.ok(rows.find((r) => /Attack Speed/.test(r.text)).worth.dps > 0);
});

test('PoB2: a tree without quest rewards gets the ones its level is past; one with them is left alone', { skip: skip2, timeout: 120000 }, async () => {
  // a 1.0 build with a passive tree (every real build has one), at a level, with extra nodes
  const BP = require('../src/core/buildplanner');
  const base = BP.toPob(BP.parse(JSON.stringify({ name: 'Quests', ascendancy: 'Shadow2', passives: [{ id: 'attack_speed2_' }], skills: [] })), {}).xml;
  const xml = (level, nodes) => base.replace(/(<Build\b[^>]*\blevel=")\d+/, `$1${level}`).replace(/(<Spec\b[^>]*\bnodes=")([^"]*)/, (m, a, n) => `${a}${n}${nodes ? ',' + nodes : ''}`);
  const sheet = async (x) => { const r = await e2.loadBuild(x); const s = await e2.sheet(); return { r, spirit: s.player.Spirit, res: Object.fromEntries(s.res.map((x) => [x.el, x.total])) }; };
  const at90 = await sheet(xml(90));
  assert.strictEqual(at90.r.questsAdded.length, 9);
  assert.strictEqual(at90.spirit, 100);
  assert.deepStrictEqual([at90.res.Fire, at90.res.Cold, at90.res.Lightning], [-50, -50, -50]);
  const at20 = await sheet(xml(20));
  assert.strictEqual(at20.spirit, 30);
  assert.deepStrictEqual([at20.res.Fire, at20.res.Cold], [-60, -50]);
  const own = await sheet(xml(90, '14354'));
  assert.strictEqual(own.r.questsAdded, undefined);
  assert.strictEqual(own.spirit, 30);
  // a tree from before 1.0: Path of Building moves it to 1.0, and it gets them too (a fresh engine:
  // that move starts from the spec loaded before)
  e2.stop();
  const old = await sheet(`<?xml version="1.0" encoding="UTF-8"?><PathOfBuilding2><Build level="90" className="Sorceress" ascendClassName="None" mainSocketGroup="1"/><Tree activeSpec="1"><Spec treeVersion="0_5" classId="3" ascendClassId="0" nodes=""/></Tree></PathOfBuilding2>`);
  assert.strictEqual(old.r.questsAdded.length, 9);
  assert.strictEqual(old.spirit, 100);
  assert.deepStrictEqual([old.res.Fire, old.res.Cold, old.res.Lightning], [-50, -50, -50]);
});
