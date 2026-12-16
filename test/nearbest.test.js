'use strict';
const test = require('node:test');
const assert = require('node:assert');
const N = require('../src/core/nearbest');

const L = (id, verdict, delta, priceEx) => ({ id, priceEx, compare: { verdict, delta } });

test('nearbest: within 80% of the best upgrade comes first, cheapest first', () => {
  const list = [L('big', 'upgrade', 10, 60), L('near', 'upgrade', 8.5, 15), L('cheap', 'small', 3, 1), L('nearer', 'upgrade', 9, 25), L('down', 'downgrade', -4, 2)];
  const out = list.slice().sort(N.comparator(list)).map((x) => x.id);
  assert.deepStrictEqual(out, ['near', 'nearer', 'big', 'cheap', 'down']);
});
test('nearbest: losses and unpriced listings never set the bar', () => {
  const list = [L('loss', 'resloss', 20, 5), L('free', 'upgrade', 15, null), L('ok', 'upgrade', 5, 10)];
  assert.strictEqual(N.bar(list), 5);
  const out = list.slice().sort(N.comparator(list)).map((x) => x.id);
  assert.deepStrictEqual(out, ['ok', 'free', 'loss']);
});
test('nearbest: price bands are a tenth and a third of the budget', () => {
  assert.deepStrictEqual(N.bands(30), [3, 10]);
  assert.deepStrictEqual(N.bands(20), [2, 6.5]);
  assert.deepStrictEqual(N.bands(1), [0.5]);
  assert.deepStrictEqual(N.bands(null), []);
});

test('best value: each cheaper band is the same search with a lower highest price', async () => {
  const Module = require('module');
  const os = require('os');
  const load = Module._load;
  const dir = require('fs').mkdtempSync(require('path').join(os.tmpdir(), 'nb-'));
  Module._load = function (req, ...rest) { return req === 'electron' ? { app: { isPackaged: false, getPath: () => dir }, ipcMain: { handle() {}, on() {} } } : load.call(this, req, ...rest); };
  const sent = [];
  const C = {
    store: { activeGame: () => 'poe2', settings: {}, data: { activeProfile: 'a' }, equipped: {}, pobMain: () => null, setSetting() {} },
    tg: () => 'poe2', log: () => {},
    runSearch: async (league, body, what) => {
      sent.push({ what, price: body.query.filters.trade_filters.filters.price, min: body.query.stats[0].value.min });
      return what.endsWith('up to 2') ? { ok: false } : { ok: true, total: 150, ids: ['a', 'b'], searchId: 's' + sent.length };
    },
  };
  let pob;
  try { delete require.cache[require.resolve('../src/features/pob')]; pob = require('../src/features/pob')(C); } finally { Module._load = load; }
  const body = { query: { stats: [{ type: 'weight', value: { min: 12 }, filters: [] }], filters: {} } };
  const out = await pob.searchBands('L', body, { max: 20, currency: 'exalted' }, [2, 6.5], 'Gloves', 'k');
  assert.deepStrictEqual(sent.map((x) => [x.what, x.price.max, x.min]), [['pob Gloves up to 2', 2, 12], ['pob Gloves up to 6.5', 6.5, 12]]);
  assert.deepStrictEqual(out.map((b) => [b.max, b.r.searchId, b.body.query.filters.trade_filters.filters.price.max]), [[6.5, 's2', 6.5]]); // a failed band is skipped
  assert.strictEqual(body.query.filters.trade_filters, undefined); // the first search's body is left alone
});
