#!/usr/bin/env node
'use strict';
// Runs the craft check on the sample items with both models and compares the verdicts with the ones
// worked out by hand from trade listings. It calls the paid API (28 requests).
//   ANTHROPIC_API_KEY=... node tools/craft-check-eval.js [model id]
const triage = require('../src/core/aitriage');
const { parseItem } = require('../src/core/parser');
const items = require('../test/fixtures/craft-items.json');

if (!process.env.ANTHROPIC_API_KEY) { console.error('Set ANTHROPIC_API_KEY first.'); process.exit(1); }
const Anthropic = require('@anthropic-ai/sdk');
const api = new Anthropic({ timeout: 60000 });
// Exalted Orbs, 2026-12-27
const PRICES = { 'Divine Orb': 370, 'Exalted Orb': 1, 'Greater Exalted Orb': 6, 'Perfect Exalted Orb': 810, 'Omen of Greater Exaltation': 5, 'Omen of Sinistral Exaltation': 18, 'Omen of Dextral Exaltation': 12, 'Preserved Rib': 6, 'Preserved Jawbone': 3, 'Preserved Collarbone': 46, 'Incurable Hide': 105, 'Sanguine Iron': 288 };

(async () => {
  for (const model of process.argv[2] ? [process.argv[2]] : Object.keys(triage.MODELS)) {
    let right = 0; let dollars = 0; let ms = 0;
    console.log(`\n${model}`);
    for (const { expect, text } of items) {
      const item = parseItem(text);
      const prices = Object.fromEntries(triage.currencyFor(item).filter((n) => PRICES[n]).map((n) => [n, PRICES[n]]));
      const { betas, ...params } = triage.request(item, prices, model);
      const t0 = Date.now();
      try {
        const msg = betas ? await api.beta.messages.create({ ...params, betas }) : await api.messages.create(params);
        ms += Date.now() - t0; dollars += triage.cost(msg.usage, model) || 0;
        const a = triage.readAnswer(msg, item);
        const ok = expect.includes(a.verdict); if (ok) right++;
        console.log(`${ok ? 'ok   ' : 'WRONG'} ${item.name} (${item.baseType}): ${a.verdict}${ok ? '' : `, expected ${expect.join(' or ')}`}: ${a.reason}${a.steps.length ? ` [${a.steps.join(' > ')}]` : ''}`);
      } catch (err) { console.log(`ERROR ${item.name}: ${err.message}`); }
    }
    console.log(`${right} of ${items.length} right, $${(dollars / items.length).toFixed(4)} and ${(ms / items.length / 1000).toFixed(1)} s per item`);
  }
})();
