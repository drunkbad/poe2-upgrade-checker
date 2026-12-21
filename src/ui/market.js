'use strict';

// Only retain display information. Trade actions always use the current results.
function createMarket(refresh) {
  const get = id => document.getElementById(id);
  const panel = get('libraryPanel');
  const rows = get('libraryRows');
  const status = get('libraryStatus');
  const read = key => {
    try { return new Map(JSON.parse(localStorage.getItem(key) || '[]')); }
    catch { return new Map(); }
  };
  const stars = read('market.stars');
  const folders = read('market.folders');
  const prefs = read('market.prefs');
  function save(key, map) {
    try { localStorage.setItem(key, JSON.stringify([...map])); }
    catch { status.textContent = 'Changes are only available until this window closes.'; }
  }
  let scope, tab = 'saved', version = 0, comparing = false;
  const key = x => scope + x.id;
  const marked = x => stars.has(key(x));
  function listings(data) {
    const all = data.listings || [];
    const selected = all.filter(marked);
    if (!selected.length) comparing = false;
    const compare = get('compare');
    compare.textContent = comparing ? 'All listings' : 'Compare (' + selected.length + ')';
    compare.title = 'Star loaded listings to compare them against your equipment';
    compare.disabled = !selected.length;
    compare.setAttribute('aria-pressed', String(comparing));
    document.querySelectorAll('.res-filters input, .res-filters select, #compact').forEach(control => {
      control.disabled = comparing;
    });
    get('list').classList.toggle('comparing', comparing);
    document.body.classList.toggle('dense', get('compact').checked && !comparing);
    return comparing ? selected : null;
  }
  function toggle(x, data) {
    if (marked(x)) stars.delete(key(x));
    else stars.set(key(x), {
      name: x.item?.name || x.item?.baseType || 'Listing', price: x.priceText,
      seller: x.seller, url: data.url, league: data.league, game: data.game,
    });
    save('market.stars', stars);
    refresh();
    if (!panel.classList.contains('hidden') && tab === 'stars') load();
  }
  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  function action(text, fn) {
    const button = element('button', text);
    button.onclick = async () => {
      button.disabled = true;
      try {
        const result = await fn();
        if (result?.ok === false) status.textContent = result.error || 'Search failed.';
      } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    };
    return button;
  }
  async function load() {
    const request = ++version;
    panel.querySelectorAll('[data-library]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.library === tab)));
    rows.replaceChildren();
    status.textContent = 'Loading…';
    if (tab === 'stars') {
      status.textContent = 'Saved prices · Compare uses starred listings in the current results.';
      for (const [id, x] of [...stars].reverse()) {
        const row = element('div', '');
        row.append(element('span', [x.name, x.price, x.seller, x.league].filter(Boolean).join(' · ')));
        if (x.url) row.append(action('Open search ↗', () => window.api.openUrl(x.url)));
        row.append(action('Remove', () => { stars.delete(id); save('market.stars', stars); refresh(); load(); }));
        rows.append(row);
      }
      if (!stars.size) status.textContent = 'Star a listing to save its price and search here.';
      return;
    }
    const saved = tab === 'saved';
    let list;
    try { list = await (saved ? window.api.savedList() : window.api.historyList()); }
    catch (error) { if (request === version) status.textContent = error.message; return; }
    if (request !== version) return;
    status.textContent = list.length ? '' : saved ? 'Save a search to organize it here.' : 'No recent searches.';
    const groups = new Map();
    for (const x of list) {
      const name = saved ? folders.get(x.id) || 'Unfiled' : 'Recent searches';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(x);
    }
    for (const [name, searches] of groups) {
      const group = element('details', '');
      group.open = true;
      group.append(element('summary', name + ' · ' + searches.length));
      for (const x of searches) {
        const row = element('div', '');
        row.append(element('span', [x.name || x.title, x.league].filter(Boolean).join(' · ')));
        if (saved) {
          const input = document.createElement('input');
          input.placeholder = 'Folder';
          input.maxLength = 48;
          input.setAttribute('aria-label', 'Folder for ' + x.name);
          input.value = folders.get(x.id) || '';
          input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
          input.onchange = () => {
            if (input.value.trim()) folders.set(x.id, input.value.trim());
            else folders.delete(x.id);
            save('market.folders', folders);
            load();
          };
          row.append(input);
          row.append(action(x.alert ? 'Alerts on' : 'Alerts off', async () => {
            await window.api.savedAlert(x.id, !x.alert);
            await load();
          }));
        }
        row.append(action('Run', () => saved ? window.api.savedRun(x.id) : window.api.historyRun(x.id)));
        group.append(row);
      }
      rows.append(group);
    }
  }
  get('library').onclick = () => {
    const hidden = panel.classList.toggle('hidden');
    get('library').setAttribute('aria-expanded', String(!hidden));
    if (!hidden) { load(); panel.scrollIntoView({ block: 'nearest' }); }
  };
  panel.querySelectorAll('[data-library]').forEach(b => b.onclick = () => { tab = b.dataset.library; load(); });
  get('compare').onclick = () => { comparing = !comparing; refresh(); get('list').scrollIntoView(); };
  get('compact').checked = !!prefs.get('compact');
  get('compact').addEventListener('change', () => {
    prefs.set('compact', get('compact').checked);
    save('market.prefs', prefs);
    refresh();
  });
  let priceMode = false;
  get('onlyUp').addEventListener('change', () => {
    if (!priceMode) {
      prefs.set('onlyUp', get('onlyUp').checked);
      save('market.prefs', prefs);
    }
    refresh();
  });
  let sortKey;
  get('sort').addEventListener('change', () => { prefs.set(sortKey, get('sort').value); save('market.prefs', prefs); });
  function start(data) {
    scope = JSON.stringify([data.game, data.league]) + ':';
    comparing = false;
    priceMode = data.mode === 'price';
    get('onlyUp').checked = !priceMode && !!prefs.get('onlyUp');
    sortKey = get('sort').value + 'Sort';
    if (prefs.has(sortKey)) get('sort').value = prefs.get(sortKey);
    if (!panel.classList.contains('hidden')) get('library').click();
  }
  return { start, listings, marked, toggle, load };
}
