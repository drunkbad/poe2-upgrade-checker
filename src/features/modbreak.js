'use strict';

// What each mod does (F2 popup): Path of Building judges the item with each mod line taken out in
// turn, in the slot (or jewel socket) it was compared in, and the popup lists what every line adds
// to your build (core/modbreak.js). Asked for with the popup's toggle, so F2 stays as fast as before.
// Relics change only the Trial of the Sekhemas, which Path of Building doesn't calculate: their mods
// are listed with that said.
const { ipcMain } = require('electron');
const lib = require('../core/modbreak');
const pobVerdict = require('../core/pobverdict');
const { parseItem } = require('../core/parser');

const SET2_TO_POB = { 'Weapon 2': 'Weapon 1 Swap', 'Offhand 2': 'Weapon 2 Swap' }; // weapon set II (as pobJudge sends it)
const isRelic = (item) => /^relics?$/i.test((item && item.itemClass) || '');
const isCharm = (item) => !!item && (item.slot === 'Charm' || /^charms?$/i.test(item.itemClass || ''));

module.exports = function (C) {
  const cache = new Map(); // item text|build gen|slot -> answer
  const listOnly = (item, reason, extra) => ({ ok: true, listOnly: true, reason, rows: lib.modLines(item), ...(extra || {}) });

  async function modBreakdown(result) {
    const shown = result && result.item;
    const item = shown && shown.raw ? shown : (shown && shown.id && C.recentItems.get(shown.id)) || shown;
    if (!item || !item.raw) return { ok: false, error: 'Copy the item again (F2), then try this.' };
    if (!lib.modLines(item).length) return { ok: false, error: 'This item has no mods to list.' };
    if (isRelic(item)) return listOnly(item, 'Relics only work in the Trial of the Sekhemas. They don\'t change your character, so Path of Building has nothing to calculate for them.', { relic: true });
    if (item.unidentified) return { ok: false, error: 'Identify it first: its mods are hidden.' };
    if (!C.pobOn()) return listOnly(item, 'Load your Path of Building build first (My gear) to see what each mod does for your build.');
    const charm = isCharm(item) && C.tg() !== 'poe1';
    const target = result.targetSlot || item.slot;
    if (!charm && !C.pobCanJudge(item, target)) return listOnly(item, 'Path of Building can\'t judge this kind of item on your build.');
    const eng = C.pobEngine();
    // the Path of Building slot every copy goes in
    let slot; let where = null; let set = null;
    if (item.slot === 'Jewel' || /^Jewel \d+$/.test(target || '')) {
      const sock = result.pob && result.pob.socket;
      if (sock && sock.slot) { slot = sock.slot; where = sock.label || null; } else {
        const [r] = await eng.evalItems([{ slot: 'Jewel', text: item.raw }]);
        // a jewel in your tree: its own socket; else the first one it fits
        const multi = (r && r.ok && r.multi) || [];
        const m = multi.find((x) => item.name && x.replacing === item.name) || multi.find((x) => !x.replacingCluster);
        if (!m) return { ok: false, error: (r && r.error) || 'You have no allocated jewel socket this jewel fits.' };
        slot = m.slot; where = m.label || null;
      }
    } else if (charm) slot = /^Charm \d$/.test(target || '') ? target : 'Charm 1';
    else if (target === 'Ring 3') slot = 'Ring 3'; // PoE1: The Unseen Hand's third ring
    else if (SET2_TO_POB[target]) { slot = SET2_TO_POB[target]; set = 2; } // weapon set II: worked out with that set held
    else slot = pobVerdict.SLOT_TO_POB[target] || pobVerdict.SLOT_TO_POB[item.slot];
    if (!slot) return listOnly(item, 'Path of Building has no slot for this item.');
    const key = `${item.raw}|${C.pobSheetGen()}|${slot}|${set || ''}`; // the text: an item pasted in Check an item has no id
    if (cache.has(key)) return cache.get(key);
    const vs = lib.variants(item);
    const t0 = Date.now();
    const req = (text) => (set ? { slot, text, set, skills: 1 } : { slot, text });
    const res = await eng.evalItems([req(item.raw), ...vs.map((v) => req(v.raw))]);
    const full = res[0];
    if (!full || !full.ok) return { ok: false, error: (full && full.error) || 'Path of Building could not read this item.' };
    const rows = lib.breakdown(vs, full.before, full.after, res.slice(1).map((r) => (r && r.ok ? r.after : null)));
    C.log(`mods: ${vs.length} lines of ${item.name} judged in ${slot} in ${Date.now() - t0} ms`);
    const out = { ok: true, rows, where, charm: charm || undefined, minion: pobVerdict.dpsKey(full.before) === 'MinionDPS' || undefined };
    cache.set(key, out);
    if (cache.size > 30) cache.delete(cache.keys().next().value);
    return out;
  }
  // the popup's item, or the item text pasted in Check an item (Settings)
  ipcMain.handle('mods:breakdown', async (_e, text) => {
    try {
      if (typeof text === 'string' && text.trim()) {
        const item = parseItem(text);
        if (!item) return { ok: false, error: "That isn't item text." };
        // the comparison Check an item showed: the same slot, and for a jewel the same socket
        const r = item.slot ? C.evaluate(item) : null;
        if (r && r.ok && !r.isEquipped && C.pobOn() && C.pobCanJudge(item, r.targetSlot)) {
          const [j] = await C.pobJudge([{ item, slot: r.targetSlot }]);
          if (j) C.applyPob(r, j);
        }
        return await modBreakdown({ item, targetSlot: (r && r.targetSlot) || item.slot, pob: r && r.pob });
      }
      return await modBreakdown(C.popupResult);
    } catch (err) { C.log('mods: ' + (err.stack || err)); return { ok: false, error: err.message || String(err) }; }
  });
  return { modBreakdown };
};
