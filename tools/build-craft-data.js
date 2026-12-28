#!/usr/bin/env node
'use strict';
// Makes src/data/craft-poe2.json (what can roll on each PoE2 item class) from a mods.json read off
// poe2db.tw, plus its GUIDE.md for the table of sought-after mods.
//   node tools/build-craft-data.js <folder with mods.json and GUIDE.md> [date it was read]
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
if (!dir) { console.error('Usage: node tools/build-craft-data.js <folder with mods.json and GUIDE.md> [date]'); process.exit(1); }
const src = JSON.parse(fs.readFileSync(path.join(dir, 'mods.json'), 'utf8'));
const guide = fs.readFileSync(path.join(dir, 'GUIDE.md'), 'utf8');

const mods = []; const index = new Map();
const add = (m) => {
  const row = [m.gen === 'prefix' ? 'p' : 's', m.name, m.fam.join('|'), Number(m.lvl) || 1, m.text];
  const k = JSON.stringify(row);
  if (!index.has(k)) { index.set(k, mods.length); mods.push(row); }
  return index.get(k);
};
const affix = (m) => m.gen === 'prefix' || m.gen === 'suffix';
const pages = {};
for (const [page, groups] of Object.entries(src)) {
  if (/_Flasks$|^Charms$/.test(page)) continue;
  pages[page] = {
    // [mod, weight]; a weight of 1 means poe2db has no usable weight for it: kept as 0
    normal: (groups.normal || []).filter(affix).map((m) => [add(m), Number(m.weight) > 1 ? Number(m.weight) : 0]),
    desecrated: (groups.desecrated || []).filter(affix).map(add),
  };
}
const chase = {};
for (const line of guide.split('## Popular gear')[1].split('\n## ')[0].split('\n').slice(3)) {
  const c = line.split('|').map((x) => x.trim());
  if (c.length >= 5) chase[c[1]] = { prefix: c[2], suffix: c[3] };
}
const out = { source: 'poe2db.tw', read: process.argv[3] || new Date().toISOString().slice(0, 10), mods, pages, chase };
const file = path.join(__dirname, '..', 'src', 'data', 'craft-poe2.json');
fs.writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`${file}: ${mods.length} mods, ${Object.keys(pages).length} item classes, ${Math.round(fs.statSync(file).size / 1024)} KB`);
