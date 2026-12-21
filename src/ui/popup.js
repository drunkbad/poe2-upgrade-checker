'use strict';
const root = document.getElementById('root');

// Measure synchronously: requestAnimationFrame doesn't run while the window is
// hidden, which is what stopped the popup from ever showing a second time.
// the whole page (card, margins and all), so nothing is cut off at any text size
const report = () => { const b = root.getBoundingClientRect(); const m = parseFloat(getComputedStyle(document.body).marginBottom) || 0; window.api.resize(Math.ceil(root.offsetTop + b.height + m) + 6); };

// A re-render of the same item (settings changed, Path of Building answered) keeps
// what you had open: More ▾ and any search message (renderComparison shows it again, with
// working buttons). A new item starts fresh.
let shownId = null;
let expanded = false;
let requestedPanel;
let retainedPicker;
let panel = 'build';
window.api.onResult((r) => {
  const id = r && r.item ? r.item.id || r.item.name : null;
  const same = id && id === shownId;
  if (!same) expanded = false;
  shownId = id;
  try {
    if (!same) { retainedPicker = null; requestedPanel = null; }
    else if (root.querySelector('#pricePickGo')) retainedPicker = root.querySelector('#pricePickBox');
    window.renderComparison(root, r, { closable: true, onResize: report, expanded, onToggle: (open) => { expanded = open; } });
    bindPanels(r, same, retainedPicker);
  } catch (err) {
    root.innerHTML = '<div class="card"><div class="note"></div></div>';
    root.querySelector('.note').textContent = 'Popup error: ' + err.message;
  }
  report();
});

// mouseenter/mouseleave don't fire on `document`; use the <html> element.
document.documentElement.addEventListener('mouseenter', () => window.api.hover(true));
document.documentElement.addEventListener('mouseleave', () => window.api.hover(false));

// Esc closes the popup only when you've clicked into it (the game keeps Esc otherwise).
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.api.close(); });

// Keep the verdict and warnings above every panel. Price uses the F3 cache.
function bindPanels(r, same, previousPicker) {
  const card = root.querySelector('.cmp, .quick-price');
  if (!card || !r.item?.slot || !r.item.id) return;
  const quick = card.classList.contains('quick-price');
  if (quick) panel = 'price';
  else if (!same || panel === 'price') {
    panel = requestedPanel || 'build';
    requestedPanel = null;
  }
  const craft = card.querySelector('[data-disclosure="craft"]');
  let picker = card.querySelector('#pricePickBox');
  if (previousPicker?.hasChildNodes() && picker) { picker.replaceWith(previousPicker); picker = previousPicker; }
  const tabs = document.createElement('nav');
  tabs.className = 'market-tabs';
  tabs.setAttribute('aria-label', 'Item views');
  (card.querySelector('.meta') || card.querySelector('.name')).after(tabs);
  const searches = card.querySelector('.more-searches');
  const originalParent = searches?.parentNode;
  function select(view) {
    if (searches && view === 'market') card.querySelector('#findMsg').after(searches);
    else if (searches && searches.parentNode !== originalParent) originalParent.insertBefore(searches, originalParent.lastElementChild);
    panel = view;
    card.dataset.panel = view;
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.view === view));
    if (craft && view === 'craft') craft.open = true;
    if (view === 'market' && picker?.classList.contains('hidden')) card.querySelector('#pricePick')?.click();
    report();
  }
  for (const [view, label] of Object.entries({ build: 'Build', price: 'Price', craft: 'Craft', market: 'Market' })) {
    if (view === 'craft' && !craft) continue;
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.view = view;
    button.onclick = async () => {
      if (view === panel) return;
      if (!quick && view !== 'price') return select(view);
      button.disabled = true;
      if (quick) requestedPanel = view;
      const ok = await window.api.popupView(r.item.id, quick ? 'build' : view).catch(() => false);
      if (!ok) { button.disabled = false; button.textContent = 'Retry ' + label; report(); }
    };
    tabs.append(button);
  }
  card.querySelector('#pricePick')?.addEventListener('click', event => {
    if (panel === 'market') return;
    event.stopImmediatePropagation();
    select('market');
  }, { capture: true });
  select(panel === 'craft' && !craft ? 'build' : panel);
}
