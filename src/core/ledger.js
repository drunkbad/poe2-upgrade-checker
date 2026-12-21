'use strict';

// Thousandths avoid rounding drift when adding fractional trade prices.
function entry(input, scope, id, at) {
  const item = String(input.item || '').trim();
  const currency = String(input.currency || '').trim().toLowerCase();
  const amount = Math.round(Number(input.amount) * 1000);
  if (!item || item.length > 120) throw Error('Enter an item name up to 120 characters.');
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(currency)) throw Error('Enter a currency ID such as divine.');
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e12 || amount / 1000 !== Number(input.amount)) {
    throw Error('Use a positive price up to one billion with at most three decimal places.');
  }
  if (!['buy', 'sell'].includes(input.side)) throw Error('Choose purchase or sale.');
  return { scope, id, at, item, side: input.side, currency: currency === 'exalt' ? 'exalted' : currency, amount };
}

function report(entries, scope, since = 0) {
  const rows = entries.filter(x => x.scope === scope && x.at >= since);
  const totals = new Map();
  for (const row of rows) {
    if (!totals.has(row.currency)) totals.set(row.currency, { currency: row.currency, earned: 0, spent: 0 });
    const total = totals.get(row.currency);
    total[row.side === 'sell' ? 'earned' : 'spent'] += row.amount;
    total.net = total.earned - total.spent;
  }
  return { rows, totals: [...totals.values()] };
}

module.exports = { entry, report };
