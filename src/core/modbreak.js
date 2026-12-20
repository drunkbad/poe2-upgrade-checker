'use strict';

// What each mod does: an item's mods one at a time, on your build. Path of Building judges the item
// as it is, then again with one mod line taken out, once per line. What a line is worth is the
// difference between the two ("leave one out"). Every copy goes in the same slot (a jewel in the
// same socket), so the numbers only differ by that one line. The parts don't have to add up to the
// whole: resistances stop at the cap, and damage multiplies.
const { dpsKey, dpsOf } = require('./pobverdict');

// tags on mod lines (parser.js); 'base' and 'info' are properties and notes, 'veiled' is unrevealed
const MOD_TAGS = new Set(['explicit', 'implicit', 'rune', 'enchant', 'crafted', 'fractured', 'desecrated', 'mutated', 'scourge', 'crucible']);
const ELS = ['Fire', 'Cold', 'Lightning', 'Chaos'];

// the item's mod lines, in order: [{ text, tag }]
function modLines(item) {
  return ((item && item.lines) || []).filter((l) => l && l.text && MOD_TAGS.has(l.tag)).map((l) => ({ text: l.text, tag: l.tag }));
}

// the item text with one line taken out (its first copy, from the mods down), or null when it isn't there
function withoutLine(raw, text) {
  const lines = String(raw || '').split(/\r?\n/);
  const want = String(text || '').trim();
  if (!want) return null;
  // mods come after the first separator: a property line with the same words is never the one removed
  const first = lines.findIndex((l) => /^-{4,}\s*$/.test(l));
  for (let i = Math.max(0, first); i < lines.length; i++) {
    if (lines[i].trim() !== want) continue;
    // advanced copy: a "{ Prefix Modifier … }" header with nothing left under it goes too (a
    // hybrid mod's header stays for its other line)
    const head = (l) => /^\{.*\}\s*$/.test(String(l || '').trim());
    const lone = i > 0 && head(lines[i - 1]) && (i + 1 >= lines.length || head(lines[i + 1]) || /^-{4,}\s*$/.test(lines[i + 1]) || !lines[i + 1].trim());
    return [...lines.slice(0, lone ? i - 1 : i), ...lines.slice(i + 1)].join('\n');
  }
  return null;
}

// one copy of the item per mod line, without that line: [{ text, tag, raw }]
function variants(item) {
  if (!item || !item.raw) return [];
  return modLines(item).map((m) => ({ ...m, raw: withoutLine(item.raw, m.text) })).filter((v) => v.raw && v.raw !== item.raw);
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const r1 = (v) => Math.round(v * 10) / 10;
const diff = (a, b) => { const x = num(a); const y = num(b); return x == null || y == null ? 0 : x - y; };

// What one line is worth: `full` is Path of Building's stats with the whole item, `without` with
// that line taken out, `before` your build as it is (for percentages). Only what changes is kept.
function contribution(before, full, without) {
  if (!before || !full || !without) return null;
  const out = {};
  const key = dpsKey(before);
  const base = dpsOf(before, key);
  if (base > 0) { const d = ((dpsOf(full, key) - dpsOf(without, key)) / base) * 100; if (Math.abs(d) >= 0.05) { out.dps = r1(d); out.minion = key === 'MinionDPS' || undefined; } }
  const ehp = num(before.TotalEHP);
  if (ehp > 0) { const d = (diff(full.TotalEHP, without.TotalEHP) / ehp) * 100; if (Math.abs(d) >= 0.05) out.ehp = r1(d); }
  for (const [k, name] of [['Life', 'life'], ['EnergyShield', 'es'], ['Mana', 'mana'], ['Spirit', 'spirit'], ['Armour', 'armour'], ['Evasion', 'evasion'], ['Str', 'str'], ['Dex', 'dex'], ['Int', 'int']]) {
    const d = Math.round(diff(full[k], without[k]));
    if (d) out[name] = d;
  }
  const ms = diff(full.MovementSpeedMod, without.MovementSpeedMod);
  if (Math.abs(ms) >= 0.005) out.speed = Math.round(ms * 100);
  // resistances: what the line adds in total, and how much of that is under the cap (counts)
  const res = [];
  for (const el of ELS) {
    const tot = Math.round(diff(full[`${el}ResistTotal`], without[`${el}ResistTotal`]));
    const eff = Math.round(diff(full[`${el}Resist`], without[`${el}Resist`]));
    if (tot || eff) res.push({ el, total: tot || eff, counts: eff });
  }
  if (res.length) out.res = res;
  return out;
}

// the rows the popup shows: one per mod line, with what it's worth (null: Path of Building couldn't
// judge that copy), and none: true when it changes nothing Path of Building calculates
//   lines: variants(); before/full: stats; withouts: [stats|null] in the same order as lines
function breakdown(lines, before, full, withouts) {
  return lines.map((l, i) => {
    const w = withouts[i];
    const c = w ? contribution(before, full, w) : null;
    return { text: l.text, tag: l.tag, ...(c ? { worth: c, none: !Object.keys(c).length } : { failed: true }) };
  });
}

module.exports = { MOD_TAGS, modLines, withoutLine, variants, contribution, breakdown };
