'use strict';

// What to do with an item: one plain word under the verdict, from what the app already knows.
//  - EQUIP: an upgrade for your build (or it fills an empty slot) that you can wear now
//  - KEEP: an upgrade you can't wear yet (level or attributes), or a "risky" one (more damage, but
//    you lose something, said above): stash it for later
//  - CRAFT: not an upgrade yet, but a rare, uncorrupted base with open affixes that's within 10% of
//    what you wear: one good added mod may make it one
//  - SELL: it isn't, but it's worth something (poe.ninja's price, or your own "What's it worth?")
//  - VENDOR: it isn't, and it's worth less than the sell line (or it's a plain magic / normal item)
//  - CHECK: a rare or unique we have no price for: check before you vendor it
// When more than one fits: EQUIP > KEEP > CRAFT > SELL > CHECK > VENDOR. An item kept, equipped or
// crafted on that's also worth over a divine says so on a second line (`also`).
// The sell line is a small fraction of a divine (or a few chaos / exalts without a divine rate).
// Loaded by the popup too (<script src="../core/keepsell.js">), so no requires.

(function (root) {
  const UPGRADE = new Set(['upgrade', 'small', 'new']);
  const CRAFT_CLOSE = 0.1; // within 10% of what you wear

  // the least an item should be worth to be worth listing, in the game's base currency
  function sellLine(rate, unit) {
    if (rate > 0) return Math.max(1, Math.round(rate * 0.02 * 10) / 10);
    return unit === 'chaos' ? 5 : 2;
  }

  // what it's worth in the base currency (ex / chaos), or null
  function valueOf(r, rate) {
    if (r.worthEx != null && Number.isFinite(Number(r.worthEx))) return Number(r.worthEx);
    const p = r.ninja;
    if (!p) return null;
    // a stack is sold whole: what the stack is worth
    const n = Number(p.stack) > 1 ? Number(p.stack) : 1;
    if (p.each != null && p.unit === r.unit) return Number(p.each) * n;
    if (p.eachDiv != null && rate > 0) return Number(p.eachDiv) * rate * n;
    return null;
  }

  const money = (v, unit, rate) => {
    if (rate > 0 && v >= rate * 0.95) return `${Math.round((v / rate) * 10) / 10} div`;
    return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} ${unit}`;
  };

  // why you can't wear it yet, or null: its level, or Path of Building saying you lack an attribute
  function cantWear(r) {
    const need = Number(r.item && r.item.requiredLevel);
    const lvl = Number(r.charLevel);
    if (need > 0 && lvl > 0 && need > lvl) return `you can wear it at level ${need} (you're ${lvl})`;
    const attr = ((r.pob && r.pob.breaks) || []).find((b) => /^Not enough (Strength|Dexterity|Intelligence)\b/.test(b));
    if (attr) return attr.replace(/^Not enough (\w+).*?\((\d+) of (\d+)\)$/, (m, a, h, n) => `you need ${n} ${a} to use it (you have ${h})`);
    return null;
  }
  // a base worth crafting on: rare, uncorrupted, identified, open affixes, and close to what you wear
  // (Path of Building's damage and effective HP, else the gear score) -> its open slots, or null
  function craftable(r) {
    const it = r.item || {};
    // mods that can't change: corrupted, mirrored, unmodifiable
    if (String(it.rarity || '').toLowerCase() !== 'rare' || it.corrupted || it.mirrored || it.unmodifiable || it.unidentified) return null;
    const a = it.affixes;
    if (!a || !a.known || !(a.openPrefix > 0 || a.openSuffix > 0)) return null;
    if (r.isEquipped || !r.replacing || !r.replacing.length) return null;
    let close = false;
    if (r.pob) {
      const d = r.pob.dps && r.pob.dps.pct; const e = r.pob.ehp && r.pob.ehp.pct;
      close = (d != null || e != null) && (d == null || d >= -CRAFT_CLOSE * 100) && (e == null || e >= -CRAFT_CLOSE * 100);
    } else if (r.gear && r.gear.score != null && r.gearEquipped && r.gearEquipped.score != null) {
      close = r.gear.score >= r.gearEquipped.score * (1 - CRAFT_CLOSE);
    }
    if (!close) return null;
    const part = (n, w) => `${n} open ${w}${n === 1 ? '' : 'es'}`;
    const slots = [a.openPrefix > 0 ? part(a.openPrefix, 'prefix') : '', a.openSuffix > 0 ? part(a.openSuffix, 'suffix') : ''].filter(Boolean).join(', ');
    return `${slots} – try an Exalted Orb`;
  }
  // "also sells for about 3 div": only when it's worth over a divine
  function alsoSells(r, rate, unit) {
    const v = valueOf(r, rate);
    if (v == null || !(rate > 0) || v < rate) return null;
    return `also sells for about ${money(v, unit, rate)}`;
  }
  const withAlso = (a, r, rate, unit) => { const also = alsoSells(r, rate, unit); if (also) a.also = also; return a; };

  // r: a popup result (as main.js serialises it)
  function advise(r) {
    if (!r || !r.ok || !r.item || r.isEquipped || r.kind === 'map') return null;
    const it = r.item;
    const rarity = String(it.rarity || '').toLowerCase();
    const unit = r.unit || 'ex';
    const rate = Number(r.ui && r.ui.divineRate) || 0;
    if (r.kind === 'price' && r.gem && r.gem.hits.some((h) => (h.verdict === 'upgrade' || h.verdict === 'small') && !(h.level === h.newLevel && h.quality === h.newQuality))) {
      return { action: 'keep', text: 'better than the one in your build' };
    }
    if (r.kind === 'price') {
      // currency, cards, gems...: only worth a word when we know the price
      if (/currency|stackable/i.test(it.itemClass || '') || !r.ninja) return null;
    } else if (r.pobPending && rarity !== 'unique') return null; // wait for Path of Building's verdict
    else if (r.verdict === 'unjudged' && rarity !== 'unique') return null;
    else if (it.slot === 'Flask' && !r.pob) return null; // PoE1 flask not (yet) judged by Path of Building
    if (r.kind !== 'price' && UPGRADE.has(r.verdict)) {
      const cant = cantWear(r);
      if (cant) return withAlso({ action: 'keep', text: cant }, r, rate, unit);
      // the verdict above already says why
      return withAlso({ action: 'equip', text: /^(Weapon|Offhand) 2$/.test(r.targetSlot || '') ? 'in weapon set II' : '' }, r, rate, unit);
    }
    if (r.kind !== 'price' && r.verdict === 'risky') return withAlso({ action: 'keep', text: 'better, but see the warning above before you wear it' }, r, rate, unit);
    if (r.kind !== 'price') {
      const craft = craftable(r);
      if (craft) return withAlso({ action: 'craft', text: craft }, r, rate, unit);
    }
    if (r.ninja && r.ninja.unsure && r.worthEx == null) return { action: 'check', text: 'several versions of this unique: check its price' };
    const v = valueOf(r, rate);
    const line = sellLine(rate, unit);
    if (v != null) {
      const src = r.worthEx != null ? 'similar items sell for' : 'poe.ninja says';
      return v >= line
        ? { action: 'sell', text: `${src} about ${money(v, unit, rate)}` }
        : { action: 'vendor', text: `${src} under ${money(line, unit, rate)}` };
    }
    if (rarity === 'unique') return { action: 'check', text: "no price yet: press What's it worth?" };
    if (rarity === 'rare') {
      if (it.unidentified) return { action: 'check', text: 'identify it, then check again' };
      return { action: 'check', text: "not an upgrade; check its price before you vendor it" };
    }
    if (rarity === 'magic' || rarity === 'normal') return { action: 'vendor', text: 'not an upgrade, and magic and normal items rarely sell' };
    return null;
  }

  const api = { advise, sellLine, valueOf, cantWear, craftable };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.keepSell = api;
})(typeof window !== 'undefined' ? window : this);
