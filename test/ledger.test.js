'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { entry, report } = require('../src/core/ledger');

test('trade history separates games, leagues, currencies and time periods', () => {
  const trade = (amount, side, at, currency = 'divine', scope = 'poe2-A') =>
    entry({ amount, side, currency, item: 'Gloves' }, scope, String(at), at);
  const entries = [
    trade('0.1', 'sell', 3), trade('0.2', 'sell', 4), trade('0.3', 'buy', 5),
    trade(2, 'buy', 6, 'exalt'), trade(1, 'sell', 7, 'exalted'),
    trade(10, 'buy', 1), trade(90, 'sell', 9, 'divine', 'poe1-A'), trade(5, 'sell', 8, 'divine', 'poe2-B'),
  ];
  assert.deepEqual(report(entries, 'poe2-A', 3).totals, [
    { currency: 'divine', earned: 300, spent: 300, net: 0 },
    { currency: 'exalted', earned: 1000, spent: 2000, net: -1000 },
  ]);
  assert.equal(report(entries, 'poe2-A').rows.length, 6);
  assert.deepEqual(report([], 'poe2-A'), { rows: [], totals: [] });
});

test('ledger rejects incomplete or invalid transactions', () => {
  const base = { amount: '1', side: 'sell', currency: 'divine', item: 'Ring' };
  for (const invalid of [{ item: ' ' }, { amount: -1 }, { amount: 0 }, { amount: '1.0001' },
    { amount: 'abc' }, { side: 'listed' }, { currency: '' }, { currency: '2 div' }]) {
    assert.throws(() => entry({ ...base, ...invalid }, 'scope', 'id', 10));
  }
});
