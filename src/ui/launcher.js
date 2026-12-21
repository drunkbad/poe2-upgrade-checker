'use strict';

const get = id => document.getElementById(id);
const form = get('entry');
const fields = form.elements;
const message = get('message');
let scope, view, version = 0;
const format = amount => (amount / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 });

function select(next) {
  view = next;
  window.scrollTo(0, 0);
  for (const id of ['tools', 'trades']) {
    get(id).hidden = id !== view;
    document.querySelector(`[data-action="${id}"]`).setAttribute('aria-expanded', String(id === view));
  }
  if (view === 'trades') update();
}

window.api.onLauncher(state => {
  ++version;
  scope = state.scope;
  form.reset();
  form.querySelector('button').disabled = !scope;
  get('league').textContent = state.label;
  get('history').replaceChildren();
  get('totals').replaceChildren();
  get('count').textContent = 'History';
  message.textContent = state.draft?.warning || 'Confirm completed trades only. Prices are recorded in the original currency.';
  if (state.draft?.side) {
    for (const key of ['side', 'item', 'amount', 'currency']) fields.namedItem(key).value = state.draft[key] ?? '';
    message.textContent = 'Check the price you paid before confirming this purchase.';
  }
  select(state.view);
});

for (const button of document.querySelectorAll('[data-action]')) {
  button.onclick = () => {
    const action = button.dataset.action === view ? 'bar' : button.dataset.action;
    if (['trades', 'tools', 'bar'].includes(action)) select(action);
    window.api.launcherAction(action);
  };
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') window.api.launcherAction('hide');
});

function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function render({ rows, totals }) {
  get('totals').replaceChildren(...totals.map(t => {
    const tr = document.createElement('tr');
    const net = node('td', format(t.net));
    net.className = t.net > 0 ? 'gain' : t.net < 0 ? 'cost' : '';
    tr.append(node('td', t.currency), node('td', format(t.earned)), node('td', format(t.spent)), net);
    return tr;
  }));
  get('count').textContent = rows.length ? 'History · ' + rows.length : 'No confirmed trades in this period';
  get('history').replaceChildren(...rows.map(x => {
    const row = document.createElement('div');
    const remove = node('button', 'Remove');
    remove.className = 'link';
    remove.onclick = () => {
      if (remove.dataset.confirm) return update({ remove: x.id });
      remove.dataset.confirm = 'yes';
      remove.textContent = 'Confirm removal';
    };
    const sale = x.side === 'sell';
    const value = node('b', (sale ? '+' : '−') + format(x.amount) + ' ' + x.currency);
    value.className = sale ? 'gain' : 'cost';
    row.append(node('time', new Date(x.at).toLocaleString()), node('span', x.item), value, remove);
    return row;
  }));
}

async function update(change = {}) {
  const request = ++version;
  try {
    const result = await window.api.ledger({ scope, period: get('period').value, ...change });
    if (version !== request) return;
    if (result.error) { message.textContent = result.error; return; }
    if (change.add) {
      message.textContent = 'Recorded ' + change.add.item + '.';
      fields.namedItem('item').value = fields.namedItem('amount').value = '';
    }
    if (change.remove) message.textContent = 'Trade removed.';
    render(result);
  } catch (err) { if (version === request) message.textContent = err.message; }
  finally { if (version === request) form.querySelector('button').disabled = !scope; }
}
get('period').onchange = () => update();
form.onsubmit = event => {
  event.preventDefault();
  form.querySelector('button').disabled = true;
  update({ add: Object.fromEntries(new FormData(form)) });
};
