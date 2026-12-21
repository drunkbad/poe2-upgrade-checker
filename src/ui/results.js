'use strict';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 1) => { const r = Math.round(n * 10 ** d) / 10 ** d; return (r > 0 ? '+' : '') + r; };
let data = null;
const market = createMarket(render);
const disclosureStates = new Map();
let resetDisclosuresOnNextRender = false;

function disclosureKey(details) {
  const listing = details.closest('[data-listing-id]');
  return `${listing ? listing.dataset.listingId : 'results'}:${details.dataset.disclosure}`;
}

function captureDisclosures(root) {
  root.querySelectorAll('details[data-disclosure]').forEach((details) => disclosureStates.set(disclosureKey(details), details.open));
}

function bindDisclosures(root) {
  root.querySelectorAll('details[data-disclosure]').forEach((details) => {
    const key = disclosureKey(details);
    if (disclosureStates.has(key)) details.open = disclosureStates.get(key);
    details.addEventListener('toggle', () => disclosureStates.set(key, details.open));
  });
}

function label(key, diff) {
  key = String(key).replace(/^\[(Base|Weapon)\]\s*/, '').replace(/\s*\(Local\)\s*$/i, ''); // internal tags, not game text
  let first = true;
  const t = key.includes('#') ? key.replace(/#/g, () => { if (first) { first = false; return fmt(diff); } return '…'; }) : `${fmt(diff)} ${key}`;
  return t.replace(/^\+\+/, '+').replace(/^\+-/, '-');
}

const VERDICT = {
  upgrade: ['UPGRADE', 'up'], small: ['SMALL UPGRADE', 'up'], risky: ['UPGRADE, BUT…', 'risky'], resloss: ['LOSES RESISTANCE', 'down'], dmgloss: ['LOSES DAMAGE', 'down'], downgrade: ['DOWNGRADE', 'down'], same: ['SIDEGRADE', 'same'],
  new: ['EMPTY SLOT', 'new'], equipped: ['EQUIPPED', 'same'], unjudged: ['NOT JUDGED', 'same'],
};

// PoE2: the same price in chaos orbs too
function chaosOf(priceEx, currency) {
  const c = Number(data.chaosRate);
  if (!(c > 0) || !(priceEx > 0) || currency === 'chaos') return '';
  const v = priceEx / c;
  return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v).toLocaleString('en')} chaos`;
}
function dual(p, priceEx) {
  const t = dual0(p, priceEx); const ch = chaosOf(priceEx, p.currency);
  return ch ? (t ? `${t} · ${ch}` : `≈ ${ch}`) : t;
}
function dual0(p, priceEx) {
  const a = Number(p.amount); const d = Number(data.divineRate);
  const base = data.game === 'poe1' ? 'chaos' : 'exalted'; // the everyday currency
  if (!(d > 0)) return p.currency !== base && priceEx > 0 ? `≈ ${Math.round(priceEx).toLocaleString('en')} ${data.unit || 'ex'}` : '';
  if (p.currency === 'divine') return `≈ ${Math.round(a * d).toLocaleString('en')} ${data.unit || 'ex'}`;
  if (p.currency === base) return `≈ ${Math.round((a / d) * 100) / 100} div`;
  // another currency (PoE1 exalts, alchs…): what it comes to in the everyday currency
  if (priceEx > 0) return `≈ ${Math.round(priceEx).toLocaleString('en')} ${data.unit || 'ex'}`;
  return '';
}

const num = (v) => (v == null || Number.isNaN(Number(v)) ? -1e9 : Number(v)); // 0 is a real value

function valueRank(x) {
  const g = x.compare && x.compare.delta;
  if (!(g > 0)) return -1e9;
  const div = data && data.divineRate > 0 && x.priceEx > 0 ? x.priceEx / data.divineRate : null;
  return div ? g - 10 * Math.log10(Math.max(div, 0.01)) : g - 1e6;
}
// Cap the sorting advantage of extremely cheap listings. Display the actual ratio.
function efficiencyRank(x) {
  if (x.valuePerDiv == null) return -Infinity;
  if (!(data.divineRate > 0 && x.priceEx > 0 && x.valuePerDiv > 0)) return x.valuePerDiv;
  return x.valuePerDiv * Math.min(1, Math.max(1, x.priceEx) / (0.1 * data.divineRate));
}
function sorted(list) {
  const mode = $('#sort').value;
  const rank = (x) => (x.compare && x.compare.resRank) || 0;
  // items that lose resistance or damage go below everything else when sorting by upgrade or value
  const lost = (x) => (x.compare && (x.compare.verdict === 'resloss' || x.compare.verdict === 'dmgloss') ? 1 : 0);
  let by = {
    // caps a resistance you're short of → adds toward the cap → no change → loses resistance; then best upgrade
    res: (a, b) => (rank(b) - rank(a)) || (num(b.compare && b.compare.delta) - num(a.compare && a.compare.delta)),
    upgrade: (a, b) => (lost(a) - lost(b)) || (num(b.compare && b.compare.delta) - num(a.compare && a.compare.delta)),
    // best value, Path of Building's way: the gain minus 10 points for each tenfold of the price in
    // divines (gain per divine put every 1-ex listing on top)
    value: (a, b) => (lost(a) - lost(b)) || (valueRank(b) - valueRank(a)),
    efficiency: (a, b) => lost(a) - lost(b) || efficiencyRank(b) - efficiencyRank(a),
    price: (a, b) => ((a.priceEx != null ? a.priceEx : 1e15) - (b.priceEx != null ? b.priceEx : 1e15)),
    gear: (a, b) => ((b.gear && b.gear.score != null ? b.gear.score : -1) - (a.gear && a.gear.score != null ? a.gear.score : -1)),
    // Best value: within 80% of the best upgrade, cheapest first (core/nearbest.js)
    near: window.nearBest.comparator(list || []),
    site: () => 0,
  }[mode];
  // sellers you can buy from now come first (an offline seller can't answer a whisper)
  const away = (x) => (!x.instant && !x.online ? 1 : 0);
  // the listing you picked (from Where to spend) stays on top, whatever the order
  const focus = data && data.focusId;
  const top = (x) => (focus && x.id === focus ? 1 : 0);
  const by0 = by; by = (a, b) => (top(b) - top(a)) || (mode === 'site' ? 0 : away(a) - away(b)) || by0(a, b);
  let out = (list || []).map((x, i) => ({ ...x, _i: i }));
  if ($('#noCorrupt').checked) out = out.filter((x) => !(x.item && x.item.corrupted));
  if ($('#noDmgLoss').checked) out = out.filter((x) => !window.dmgLoss.losesDamage(x.compare));
  if ($('#hideOffline').checked) out = out.filter((x) => x.instant || x.online);
  if ($('#onlyUp').checked) out = out.filter((x) => x.compare && (['upgrade', 'small', 'risky', 'new'].includes(x.compare.verdict)));
  out = out.sort((a, b) => by(a, b) || a._i - b._i);
  if ($('#onePerSeller').checked) { const seen = new Set(); out = out.filter((x) => { const k = x.account || x.seller || x.id; if (seen.has(k)) return false; seen.add(k); return true; }); }
  return out;
}

// the listing that gives most for your build per divine, and the biggest upgrade (among ones you can buy now)
let best = { value: null, up: null };
function pickBest(list) {
  const ok = list.filter((x) => x.compare && x.compare.delta > 0 && !['resloss', 'dmgloss'].includes(x.compare.verdict) && (x.instant || x.online));
  const top = (f) => ok.reduce((m, x) => (f(x) != null && (m == null || f(x) > f(m)) ? x : m), null);
  const v = top((x) => x.valuePerDiv); const u = top((x) => x.compare.delta);
  best = { value: v && v.id, up: u && u.id };
}
// "3 hours ago", as the trade site says how long ago a listing went up
function ago(iso) {
  const t = Date.parse(iso || '');
  if (!(t > 0)) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

// the item as the trade site draws it: name and base on a header in the rarity's colour, then
// properties, requirements and the mod groups, each block split by a line. What it does for you is
// written on the mod lines themselves (▲ better / ▼ worse than what you wear).
const MOD_GROUP = { enchant: 0, rune: 0, implicit: 1, fractured: 2, explicit: 2, desecrated: 2, crafted: 2 };
function tooltip(x, c, gearMode) {
  const it = x.item || {};
  const d = x.display || { props: [], reqs: null, sockets: 0 };
  const rows = c ? c.rows.filter((r) => r.diff) : [];
  const usedRows = new Set();
  const chip = (r) => {
    const useful = gearMode ? r.useful > 0 : !!r.weight;
    const good = gearMode ? r.diff > 0 : r.impact > 0;
    const cls = !useful ? 'flat' : good ? 'pos' : 'neg';
    const tip = `${label(r.key, r.diff)} compared with what you wear${useful ? '' : ' (your build doesn\'t use this stat)'}`;
    return ` <span class="tt-chg ${cls}" title="${esc(tip)}">${useful ? (good ? '▲' : '▼') : '•'} ${esc(fmt(r.diff))}</span>`;
  };
  const modLine = (l) => {
    const r = l.key ? rows.find((row) => row.key === l.key && !usedRows.has(row)) : null;
    if (r) usedRows.add(r);
    const tier = l.tier != null ? `<span class="tier ${l.tier <= 2 ? 'tier-top' : l.tier <= 4 ? 'tier-mid' : 'tier-low'}" title="${esc(l.affix ? `"${l.affix}", ` : '')}tier ${esc(l.tier)} (T1 is the best)">T${esc(l.tier)}</span>` : '';
    const roll = l.roll != null ? `<span class="tt-roll" title="How high in its range it rolled">${esc(l.roll)}%</span>` : '';
    const text = String(l.text || '').replace(/\s*\((implicit|rune|enchant|crafted|desecrated|fractured)\)\s*$/i, '');
    return `<div class="tt-mod ${esc(l.tag)}">${tier}<span class="tt-text">${esc(text)}</span>${roll}${r ? chip(r) : ''}</div>`;
  };
  const mods = (it.lines || []).filter((l) => l.tag !== 'info' && l.tag !== 'base');
  const groups = [[], [], [], []];
  for (const l of mods) groups[MOD_GROUP[l.tag] != null ? MOD_GROUP[l.tag] : 3].push(l);
  // properties: the trade site's own lines when the listing has them, else the parsed base lines
  const props = d.props.length ? d.props.map((p) => (p.name
    ? `<div class="tt-prop">${esc(p.name)}: <span class="tt-val ${p.augmented ? 'aug' : ''}">${esc(p.value)}</span></div>`
    : `<div class="tt-prop">${esc(p.text)}</div>`)).join('')
    : (it.lines || []).filter((l) => l.tag === 'base').map((l) => `<div class="tt-prop">${esc(l.text)}</div>`).join('');
  const reqs = d.reqs || it.itemLevel ? `<div class="tt-sec">${it.itemLevel ? `<div class="tt-prop">Item Level: <span class="tt-val">${esc(it.itemLevel)}</span></div>` : ''}${d.reqs ? `<div class="tt-prop">Requires: <span class="tt-val">${esc(d.reqs)}</span></div>` : ''}${d.sockets ? `<div class="tt-prop">Sockets: <span class="tt-val">${'◇ '.repeat(d.sockets).trim()}</span></div>` : ''}</div>` : '';
  // the mod lines first: they claim the changes they name, so the rest is what no line names
  const modSecs = groups.filter((g) => g.length).map((g) => `<div class="tt-sec">${g.map(modLine).join('')}</div>`).join('');
  // stats you'd lose or gain that no line here names (a mod on your item this one doesn't have)
  const rest = rows.filter((r) => !usedRows.has(r));
  const restHtml = rest.length ? `<div class="tt-sec tt-rest"><span class="tt-rest-h">Also changes vs yours:</span> ${rest.map((r) => {
    const useful = gearMode ? r.useful > 0 : !!r.weight;
    const good = gearMode ? r.diff > 0 : r.impact > 0;
    return `<span class="tt-chg ${!useful ? 'flat' : good ? 'pos' : 'neg'}">${!useful ? '•' : good ? '▲' : '▼'} ${esc(label(r.key, r.diff))}</span>`;
  }).join(' ')}</div>` : '';
  const rarity = String(it.rarity || 'normal').toLowerCase();
  const itemDetails = props || reqs || modSecs
    ? `<details class="item-disclosure item-mods" data-disclosure="item-mods"><summary>${mods.length ? `Item mods · ${mods.length}` : 'Item details'}</summary>${props ? `<div class="tt-sec">${props}</div>` : ''}${reqs}${modSecs}</details>`
    : '';
  return `<div class="tt ${esc(rarity)}">
      <div class="tt-head"><div class="tt-name">${esc(it.name || 'Unreadable listing')}</div>${it.baseType && it.baseType !== it.name ? `<div class="tt-base">${esc(it.baseType)}</div>` : ''}</div>
      ${itemDetails}
      ${it.corrupted ? '<div class="tt-sec"><div class="tt-corrupt" title="Corrupted: it can\'t be changed with currency any more">Corrupted</div></div>' : ''}
      ${restHtml}
    </div>`;
}

function card(x) {
  const c = x.compare;
  const [vt, vc] = c ? (VERDICT[c.verdict] || VERDICT.same) : ['?', 'same'];
  const gearMode = c && (c.scoreMode === 'gear' || c.scoreMode === 'pob');
  const loss = c && (c.verdict === 'dmgloss' || c.verdict === 'resloss');
  const value = x.valuePerDiv != null && Math.abs(x.valuePerDiv) >= 0.05 && c && c.delta > 0 && !loss ? `<span class="value" title="${c && c.scoreMode === 'pob' ? 'Path of Building points for your build' : gearMode ? 'Gear score points gained' : 'Upgrade score'} per divine spent">${fmt(x.valuePerDiv, 1)} / div</span>` : '';
  const rr = c ? c.resRank || 0 : 0;
  const offline = !x.instant && !x.online;
  const ribbons = [data && data.focusId === x.id ? '<span class="ribbon pick">You picked this</span>' : '', best.up === x.id ? '<span class="ribbon">Biggest upgrade</span>' : '', best.value === x.id ? '<span class="ribbon">Best value</span>' : ''].filter(Boolean).join('');
  const listed = ago(x.indexed);
  const score = c ? (c.verdict === 'new' || c.delta == null || (loss && c.delta > 0) ? '' : c.scoreMode === 'pob' ? `<span title="${window.POB_SCORE_TIP || ''}">${esc(fmt(c.delta, 1))} pts <small>for your build</small></span>` : gearMode ? `${esc(fmt(c.delta, 0))} <small>gear score</small>` : esc(fmt(c.delta))) + (!gearMode && c.pct != null && c.verdict !== 'equipped' ? ` <small>(${esc(fmt(c.pct))}%)</small>` : '') : '';
  return `<article class="listing tt-row ${rr < 0 ? 'res-loss' : rr === 2 ? 'res-cap-item' : ''} ${offline ? 'offline' : ''}" data-listing-id="${esc(x.id)}">${ribbons ? `<div class="ribbons">${ribbons}</div>` : ''}
    <div class="tt-grid">
      ${tooltip(x, c, gearMode)}
      <aside class="tt-side">
        <button class="star" data-star="${esc(x.id)}" aria-pressed="${market.marked(x)}" aria-label="Bookmark ${esc(x.item?.name)}">${window.ICON.star} ${market.marked(x) ? 'Saved' : 'Save item'}</button>
        ${c ? `<div class="verdict ${vc}"><span class="badge">${vt}</span><span class="score">${score}</span></div>
        <div class="dim small">vs ${esc((c.replacing || []).join(' + ') || c.targetSlot)}${c.scoreMode === 'gear' && x.gearEquippedDetail && x.gearEquippedDetail.unique ? ' <span title="Your equipped unique is scored on its stats only, not its special effects">(unique, stats only)</span>' : ''}${value ? ` · ${value}` : ''}</div>` : ''}
        ${x.gear && x.gear.score != null && !(c && c.pob) ? `<div class="gear"><span class="gs g-${esc(x.gear.grade)}" title="Gear score: how good it is for your build in this slot, 0–100">${x.gear.score} ${esc(x.gear.grade)}</span> <span>Gear score${x.gear.unique ? ' <span class="dim" title="Its stats only, not its special effects">(stats only)</span>' : ''}${x.gearEquipped != null ? ` · yours ${x.gearEquipped} <b class="${x.gear.score > x.gearEquipped ? 'pos' : x.gear.score < x.gearEquipped ? 'neg' : ''}">(${x.gear.score - x.gearEquipped > 0 ? '+' : ''}${x.gear.score - x.gearEquipped})</b>` : ''}</span>${x.gear.missing && x.gear.missing.length ? `<div class="dim small">missing ${esc(x.gear.missing.join(', '))}</div>` : ''}</div>
        <details class="item-disclosure gear-reason" data-disclosure="gear-score"><summary>Why this score?</summary><div class="gear-detail">${window.gearCompareHtml ? window.gearCompareHtml(x.gear, x.gearEquippedDetail) : ''}</div></details>` : ''}
        <div class="tt-price">
          <div class="tt-ask">Asking price</div>
          <div class="price">${esc(x.priceText)}</div>
          ${x.price && dual(x.price, x.priceEx) ? `<div class="dim small">${esc(dual(x.price, x.priceEx))}</div>` : ''}
        </div>
        <div class="tt-seller">${x.instant ? '<span class="dot on"></span>Instant buyout' : `<span class="dot ${x.online ? 'on' : ''}"></span>${x.online ? 'Online' : 'Offline'} · ${esc(x.seller)}`}</div>
        ${listed ? `<div class="dim small" title="${esc(x.indexed)}">Listed ${esc(listed)}</div>` : ''}
        <div class="actions">
          ${x.instant ? `<button class="primary gilded" data-hideout="${esc(x.id)}" title="${data.signedIn ? 'Asks the trade site to take you to the seller\'s hideout, straight from here' : 'Takes you to the seller\'s hideout from here – you sign in to pathofexile.com once the first time'}">Travel to hideout</button>` : ''}
          ${x.whisper ? `<button class="${offline ? '' : 'primary gilded'}" data-whisper="${esc(x.id)}" title="${offline ? 'The seller is offline: they won\'t see a whisper until they come back' : 'Copies the seller\'s whisper – paste it in game chat with Enter, Ctrl+V'}">${offline ? 'Copy whisper (seller offline)' : 'Copy whisper'}</button>` : ''}
          <button class="link" data-purchase="${esc(x.id)}" title="Review and confirm the actual price in Trades">Record purchase</button>
          <button class="link" data-listing="${esc(x.id)}" title="Opens the trade site in your browser on just this seller's listing">on trade site ↗</button>
        </div>
      </aside>
    </div>
    ${c && c.pob && window.pobBlock ? window.pobBlock(c.pob, { discloseSecondary: true }) : c && window.characterBlock ? window.characterBlock(c.character, { risks: c.risks, compact: true, discloseSecondary: true }) : ''}
  </article>`;
}

function render() {
  if (!data) return;
  if (resetDisclosuresOnNextRender) resetDisclosuresOnNextRender = false;
  else captureDisclosures(document);
  $('#title').textContent = data.title || 'Trade results';
  const bt = document.getElementById('betaTag');
  if (bt) bt.classList.toggle('hidden', !data.gameBeta);
  $('#gsHelpBtn').textContent = data.pobOn || data.game === 'poe1' ? 'How are items judged?' : "What's the gear score?";
  $('#hideHint').textContent = `Esc hides${data.resultsHotkey ? ` · ${data.resultsHotkey} reopens` : ''}`;
  const ups = (data.listings || []).filter((x) => x.compare && ['upgrade', 'small', 'risky', 'new'].includes(x.compare.verdict)).length;
  const losing = (data.listings || []).filter((x) => x.compare && x.compare.verdict === 'resloss').length;
  const dmgLosing = (data.listings || []).filter((x) => x.compare && x.compare.pob && x.compare.pob.dmgLoss).length;
  const capping = (data.listings || []).filter((x) => x.compare && x.compare.resRank === 2).length;
  $('#sub').textContent = data.total == null ? (data.league || '') : `${data.league} · ${data.total} listing${data.total === 1 ? '' : 's'} · showing ${data.shown}${data.listings && data.listings.length ? ` · ${ups} upgrade${ups === 1 ? '' : 's'} for you${capping ? ` · ${capping} cap a resistance` : ''}${losing ? ` · ${losing} lose resistance` : ''}${dmgLosing ? ` · ${dmgLosing} lose damage` : ''}` : ''}${data.divineRate ? ` · 1 div ≈ ${data.divineRate} ${data.unit || 'ex'}` : ''}`;
  const noteEl = $('#note');
  noteEl.replaceChildren();
  if (data.otherGame) {
    const gameNote = document.createElement('div');
    gameNote.textContent = data.otherGame;
    noteEl.append(gameNote);
  }
  if (data.note) {
    if (data.noteKind === 'ranking') {
      const details = document.createElement('details');
      details.className = 'ranking-note item-disclosure';
      details.dataset.disclosure = 'ranking-note';
      const summary = document.createElement('summary');
      summary.textContent = 'How listings are ranked';
      const explanation = document.createElement('div');
      explanation.textContent = data.note;
      details.append(summary, explanation);
      noteEl.append(details);
    } else {
      const searchNote = document.createElement('div');
      searchNote.textContent = data.note;
      noteEl.append(searchNote);
    }
  }
  if (data.priceSummary) {
    $('#priceBanner').classList.remove('hidden');
    const ps = data.priceSummary;
    // the typical price first and big, then the spread, then where it came from
    $('#priceBanner').innerHTML = (ps.typical
      ? `<div class="pb-main"><span class="pb-label">Typical</span> <b class="pb-price">${esc(ps.typical)}</b>${window.confHtml ? window.confHtml(ps.confidence) : ''}${ps.sell ? `<span class="grow"></span><span>List at <b>${esc(ps.sell.text)}</b></span> <button class="link" id="copyPriceNote" data-note="${esc(ps.sell.note)}">Copy price note</button>` : ''}</div>
        <div class="pb-spread">${ps.range ? `Most <b>${esc(ps.range)}</b> · ` : ''}cheapest <b>${esc(ps.cheapest)}</b></div>`
      : `<div class="pb-main"><b class="pb-price">${esc(ps.verdict || 'No price')}</b></div>`)
      + `<div class="dim small">Each seller's cheapest: ${ps.sellers} seller${ps.sellers === 1 ? '' : 's'} in ${ps.total} listings loaded${ps.notes && ps.notes.length ? ` · ${esc(ps.notes.join(' · '))}` : ''}</div>`;
    $('#priceBanner').insertAdjacentHTML('beforeend', window.priceChart(ps));
    const cpn = $('#copyPriceNote');
    if (cpn) cpn.addEventListener('click', () => { window.api.copyText(cpn.dataset.note); cpn.textContent = 'Copied'; });
  } else $('#priceBanner').classList.add('hidden');
  $('#save').textContent = data.saved ? 'Saved' : 'Save search';
  $('#save').disabled = !!data.saved;
  const all = data.listings || [];
  const list = market.listings(data) || sorted(all);
  pickBest(list);
  // a failed search or fetch must not leave the previous search's listings on screen
  $('#list').innerHTML = data.error ? `<div class="note">${esc(data.error)}</div>`
    : list.map(card).join('') || `<div class="res-empty">${!all.length && data.total ? 'The listings couldn\'t be loaded. Use Open on trade site to see them in your browser.' : !all.length ? `Nobody has this listed${data.league ? ` in ${esc(data.league)}` : ''} right now. <b>Open on trade site</b> to loosen the search there.` : `None of the ${all.length} loaded listings ${$('#onlyUp').checked ? 'is an upgrade' : 'is left'}. Untick ${[$('#onlyUp').checked && '<b>Upgrades only</b>', $('#noCorrupt').checked && '<b>Hide corrupted</b>', $('#noDmgLoss').checked && '<b>No damage loss</b>', $('#hideOffline').checked && '<b>Hide offline sellers</b>'].filter(Boolean).join(' or ')}${data.more ? ', or load more' : ''}.`}</div>`;
  document.querySelectorAll('[data-star]').forEach(button => {
    button.onclick = () => market.toggle(all.find(x => x.id === button.dataset.star), data);
  });
  bindDisclosures(document);
  $('#more').classList.toggle('hidden', !data.more || !!data.error);
  $('#site').disabled = !data.url;
  $('#save').classList.toggle('hidden', !!data.error);
  if (window.bindGearWhy) window.bindGearWhy(document);
  document.querySelectorAll('[data-purchase]').forEach(b => {
    b.onclick = () => window.api.purchaseDraft(b.dataset.purchase);
  });
  document.querySelectorAll('[data-whisper]').forEach((b) => b.addEventListener('click', () => {
    const x = data.listings.find((l) => l.id === b.dataset.whisper);
    window.api.copyText(x.whisper);
    b.textContent = 'Copied – paste in game chat';
  }));
  document.querySelectorAll('[data-listing]').forEach((b) => b.addEventListener('click', async () => {
    const r = await window.api.openListing(b.dataset.listing);
    if (r && r.ok) b.textContent = 'Opened in your browser';
  }));
  document.querySelectorAll('[data-hideout]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Asking the trade site…';
    let r = await window.api.hideout(b.dataset.hideout).catch((err) => ({ ok: false, error: (err && err.message) || String(err) }));
    if (r && r.needSignIn) {
      b.textContent = 'Sign in to pathofexile.com…';
      const s = await window.api.signIn().catch(() => null);
      if (s && s.signedIn) { data.signedIn = true; b.textContent = 'Asking the trade site…'; r = await window.api.hideout(b.dataset.hideout).catch((err) => ({ ok: false, error: (err && err.message) || String(err) })); }
      else r = { ok: false, error: 'Not signed in – click "on trade site" to buy it from your browser.' };
    }
    b.disabled = false;
    const old = b.parentNode.querySelector('.note'); if (old) old.remove();
    b.textContent = r.ok ? 'Sent – check the game' : 'Travel to hideout';
    if (!r.ok) { const n = document.createElement('span'); n.className = 'note'; n.textContent = ' ' + r.error; b.after(n); }
  }));
}

// colour-blind palette, same setting as the popup and the app pages
function applyColorblind() {
  window.api.getState().then((st) => { document.body.classList.toggle('cb', !!(st && st.settings && st.settings.colorblind)); }).catch(() => {});
}
applyColorblind();

window.api.onResults((d) => {
  data = d || { error: 'No results.' };
  disclosureStates.clear();
  resetDisclosuresOnNextRender = true;
  applyColorblind();
  $('#moreMsg').textContent = '';
  // price checks read best cheapest-first; upgrade searches best-upgrade-first
  $('#sort').value = data.mode === 'price' ? 'price' : data.valueMode ? 'near' : data.resFirst ? 'res' : 'upgrade';
  market.start(data);
  render();
  window.scrollTo(0, 0);
});
// the same search with more worked out (each weapon's other skills): keep the sort and the place
if (window.api.onResultsUpdate) window.api.onResultsUpdate((d) => { if (!d || !data || d.url !== data.url) return; const y = window.scrollY; data = d; render(); window.scrollTo(0, y); });
$('#sort').addEventListener('change', render);

// remembered in this window only (per computer): a convenience, not a setting
try { $('#noCorrupt').checked = localStorage.getItem('noCorrupt') === '1'; } catch (_) { /* ignore */ }
try { $('#noDmgLoss').checked = localStorage.getItem('noDmgLoss') === '1'; } catch (_) { /* ignore */ }
try { $('#onePerSeller').checked = localStorage.getItem('onePerSeller') === '1'; } catch (_) { /* ignore */ }
try { $('#hideOffline').checked = localStorage.getItem('hideOffline') === '1'; } catch (_) { /* ignore */ }
$('#hideOffline').addEventListener('change', () => { try { localStorage.setItem('hideOffline', $('#hideOffline').checked ? '1' : '0'); } catch (_) { /* ignore */ } render(); });
$('#onePerSeller').addEventListener('change', () => { try { localStorage.setItem('onePerSeller', $('#onePerSeller').checked ? '1' : '0'); } catch (_) { /* ignore */ } render(); });
$('#noCorrupt').addEventListener('change', () => { try { localStorage.setItem('noCorrupt', $('#noCorrupt').checked ? '1' : '0'); } catch (_) { /* ignore */ } render(); });
$('#noDmgLoss').addEventListener('change', () => { try { localStorage.setItem('noDmgLoss', $('#noDmgLoss').checked ? '1' : '0'); } catch (_) { /* ignore */ } render(); });
$('#site').addEventListener('click', () => data && window.api.openUrl(data.url));
$('#save').addEventListener('click', async () => {
  const r = await window.api.saveSearch(data.title);
  if (r && r.ok) { data.saved = true; render(); if (!$('#libraryPanel').classList.contains('hidden')) market.load(); }
});
$('#more').addEventListener('click', async () => {
  $('#more').disabled = true; $('#moreMsg').textContent = 'Loading…';
  const d = await window.api.resultsMore().catch((err) => ({ error: (err && err.message) || String(err) }));
  $('#more').disabled = false;
  if (d && d.error) { $('#moreMsg').textContent = d.error; return; }
  $('#moreMsg').textContent = '';
  if (d) { data = d; render(); }
});
window.api.onChanged(async () => { applyColorblind(); const d = await window.api.resultsRescore(); if (d) { data = d; render(); } });

// Esc hides the results window; bring it back with the results hotkey (Ctrl+Shift+D) or a new search.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.api.hideResults(); });

// "What's the gear score?" panel
window.showGearHelp = () => {
  const p = $('#gsHelp');
  p.innerHTML = window.gearExplainHtml({ where: 'Build & stats page of the main window', pobOn: data && data.pobOn, game: data && data.game });
  p.classList.remove('hidden');
  p.scrollIntoView({ block: 'nearest' });
};
$('#gsHelpBtn').addEventListener('click', () => {
  const p = $('#gsHelp');
  if (p.classList.contains('hidden')) window.showGearHelp(); else p.classList.add('hidden');
});
