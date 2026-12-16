'use strict';

// "Best value" for Find upgrades: the biggest upgrade in your budget sets the bar, and every listing
// within 80% of it (that loses no resistance or damage) comes first, cheapest first: "almost as good
// for a third of the price". The rest follow, best upgrade first. Listings without a price go last.
// Loaded by the results window too (<script src="../core/nearbest.js">), so no requires.

(function (root) {
  const NEAR = 0.8;
  const UP = new Set(['upgrade', 'small', 'risky', 'new']);
  const gainOf = (x) => { const d = Number(x && x.compare && x.compare.delta); return Number.isFinite(d) ? d : null; };
  const lost = (x) => !!(x && x.compare && (x.compare.verdict === 'resloss' || x.compare.verdict === 'dmgloss'));
  const isUp = (x) => !!(x && x.compare && UP.has(x.compare.verdict)) && !lost(x);
  const priceOf = (x) => (x && x.priceEx > 0 ? x.priceEx : null);

  // the bar: the best gain among priced upgrades (null when there's none)
  function bar(list) {
    let best = null;
    for (const x of list || []) { const g = gainOf(x); if (isUp(x) && g > 0 && priceOf(x) != null && (best == null || g > best)) best = g; }
    return best;
  }
  // is this listing one of the near-best (within 80% of the bar)?
  function near(x, best) {
    const g = gainOf(x);
    return best != null && isUp(x) && g != null && g >= best * NEAR && priceOf(x) != null;
  }
  // sort comparator for a list: near-best cheapest first, then by gain, losses and unpriced last
  function comparator(list) {
    const best = bar(list);
    return (a, b) => {
      const na = near(a, best); const nb = near(b, best);
      if (na !== nb) return na ? -1 : 1;
      if (na) return priceOf(a) - priceOf(b) || (gainOf(b) - gainOf(a));
      if (lost(a) !== lost(b)) return lost(a) ? 1 : -1;
      return (gainOf(b) == null ? -1e9 : gainOf(b)) - (gainOf(a) == null ? -1e9 : gainOf(a));
    };
  }
  // the price bands to search for a budget: a tenth, a third and all of the most you'd pay
  function bands(max) {
    const m = Number(max);
    if (!(m > 0)) return [];
    const r = (v) => Math.max(0.5, Math.round(v * 2) / 2);
    return [...new Set([r(m / 10), r(m / 3)])].filter((v) => v < m);
  }
  const api = { NEAR, bar, near, comparator, bands };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.nearBest = api;
})(typeof window !== 'undefined' ? window : globalThis);
