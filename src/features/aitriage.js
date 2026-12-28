'use strict';

// The craft check: a hotkey that says whether an item is worth crafting on, worth selling or vendor
// trash (PoE2). Clear cases are answered here; for the rest the item's text, the mods that can still
// roll on it and currency prices go to Claude with your own API key (core/aitriage.js).
// Off until you pick a hotkey and save a key. One request per press, and none for an item already asked.
const fs = require('fs');
const path = require('path');
const { app, ipcMain, globalShortcut, safeStorage } = require('electron');
const triage = require('../core/aitriage');

module.exports = function (C) {
  // ---------- the API key ----------
  // In its own file, encrypted by the system (Windows: your user account), not in the settings: those
  // are sent to the app's pages and go into backups.
  const keyFile = () => path.join(app.getPath('userData'), 'claude-key');
  function canEncrypt() {
    try {
      if (!safeStorage.isEncryptionAvailable()) return false;
      // Linux without a keyring "encrypts" with a password everyone knows
      return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
    } catch (_) { return false; }
  }
  function readKey() {
    try { return canEncrypt() ? safeStorage.decryptString(fs.readFileSync(keyFile())) : ''; } catch (_) { return ''; }
  }
  const client = (apiKey) => {
    const Anthropic = require('@anthropic-ai/sdk'); // loaded on first use: most people never need it
    return new Anthropic({ apiKey, authToken: null, baseURL: 'https://api.anthropic.com', timeout: 60000, maxRetries: 1 });
  };
  // the SDK's errors in words you can act on (its own messages never go in the log: they can quote the request)
  function explain(err) {
    const A = require('@anthropic-ai/sdk');
    if (err instanceof A.AuthenticationError) return { error: 'Anthropic doesn\'t accept this API key. Save a new one in Settings.', setup: true };
    if (err instanceof A.PermissionDeniedError) return { error: 'This API key may not use this model. Pick the other model, or check the key at platform.claude.com.', setup: true };
    if (err instanceof A.NotFoundError) return { error: 'This model isn\'t available to your API key. Pick the other one in Settings.', setup: true };
    if (err instanceof A.RateLimitError) return { error: 'Too many checks at once for your API account. Wait a minute, then press the hotkey again.' };
    if (err instanceof A.APIConnectionError) return { error: 'Couldn\'t reach Claude. Check your internet connection, then press the hotkey again.' };
    if (err instanceof A.BadRequestError) return { error: 'Anthropic refused the request. Check that your account has credit at platform.claude.com.' };
    if (err instanceof A.APIError) return { error: `Claude is having trouble (error ${err.status}). Try again in a moment.` };
    return { error: err.message || String(err) };
  }

  // ---------- currency prices ----------
  async function currencyPrices(item) {
    const out = {};
    const league = await C.ninjaLeague();
    const all = await C.ninjaGet([C.ninjaLib.allExchangeUrl(league, 'poe2')]);
    const lists = Object.values((all && all.types) || {}).filter(Boolean).map((d) => C.ninjaLib.exchangeIndex(d));
    for (const name of triage.currencyFor(item)) {
      const hit = lists.map((l) => l.get(name.toLowerCase())).find(Boolean);
      const v = hit && C.ninjaLib.convert(hit.value, hit.core, 'exalted');
      if (v > 0) out[name] = v;
    }
    return out;
  }

  // ---------- the check ----------
  const answers = new Map(); // model|item text -> { answer, cost } (or the promise of one)
  async function ask(item, model, key) {
    // no prices is no reason not to answer; neither is a slow poe.ninja
    const prices = await C.withTimeout(currencyPrices(item), 4000, 'poe.ninja').catch((err) => { C.log('craft check, poe.ninja: ' + err.message); return {}; });
    const t0 = Date.now();
    const { betas, ...params } = triage.request(item, prices, model);
    const api = client(key);
    const msg = betas ? await api.beta.messages.create({ ...params, betas }) : await api.messages.create(params);
    const cost = triage.cost(msg.usage, msg.model.startsWith(model) ? model : msg.model);
    C.log(`craft check: ${msg.model} answered in ${Date.now() - t0} ms, ${msg.stop_reason}, ${msg.usage.input_tokens} tokens in, ${msg.usage.output_tokens} out${cost == null ? '' : `, $${cost.toFixed(4)}`}`);
    return { answer: triage.readAnswer(msg, item), cost };
  }

  async function showCraftCheck(item) {
    const s = C.store.settings;
    const priceKey = s.priceHotkey === undefined ? 'F3' : s.priceHotkey;
    const r = { ok: true, kind: 'aitriage', priceKey, item: { slot: item.slot, name: item.name, baseType: item.baseType, itemClass: item.itemClass, rarity: item.rarity, id: item.id } };
    const quick = triage.instant(item, C.tg());
    if (quick) { C.showResult({ ...r, ...(quick.error ? { error: quick.error } : { answer: quick }) }); return; }
    const model = triage.modelId(s.aiTriageModel);
    const name = triage.MODELS[model].name;
    const cacheKey = `${model}|${String(item.raw || '').trim()}`;
    const known = answers.get(cacheKey);
    if (known && known.answer) { C.showResult({ ...r, answer: known.answer, model: name, again: true }); return; }
    const key = readKey();
    if (!key) { C.showResult({ ...r, error: 'The craft check needs your Anthropic API key. Add it in Settings.', setup: true }); return; }
    r.pending = true;
    C.showResult(r);
    const seq = C.popupSeq;
    try {
      // pressed again while it's still thinking: wait for that answer, don't pay for a second
      const p = known || ask(item, model, key);
      if (!known) answers.set(cacheKey, p);
      const got = await p;
      answers.set(cacheKey, got);
      if (answers.size > 200) answers.delete(answers.keys().next().value);
      Object.assign(r, { answer: got.answer, cost: got.cost, model: name });
    } catch (err) {
      answers.delete(cacheKey);
      Object.assign(r, explain(err));
      C.log(`craft check failed: ${err.status || ''} ${err.name || 'error'}`);
    }
    r.pending = false;
    // a newer popup is up: this answer is kept for the next press on the item
    if (seq === C.popupSeq && C.popup && !C.popup.isDestroyed()) C.popup.webContents.send('popup:result', C.serialise(r));
  }

  // ---------- settings ----------
  ipcMain.handle('aitriage:state', () => ({ hasKey: !!readKey(), model: triage.modelId(C.store.settings.aiTriageModel), models: Object.entries(triage.MODELS).map(([id, m]) => ({ id, name: `${m.name} ($${m.input} in / $${m.output} out per million tokens)` })) }));
  ipcMain.handle('aitriage:model', (_e, id) => { C.store.setSetting('aiTriageModel', triage.modelId(id)); return true; });
  let keyEdit = 0; // removing or saving a key overrules a save that's still being checked
  ipcMain.handle('aitriage:key', async (_e, value) => {
    const key = typeof value === 'string' ? value.trim() : '';
    const edit = ++keyEdit;
    if (!key) {
      try { fs.rmSync(keyFile(), { force: true }); return { ok: true }; } catch (err) { return { ok: false, error: `Couldn't remove the key: ${err.message}` }; }
    }
    if (key.length > 300 || !/^sk-ant-[\w-]+$/.test(key)) return { ok: false, error: 'That doesn\'t look like an Anthropic API key (they start with sk-ant-).' };
    if (!canEncrypt()) return { ok: false, error: 'This system can\'t encrypt the key, so it wasn\'t saved. On Linux, set up a keyring (GNOME Keyring or KWallet).' };
    // looking a model up is free and says whether the key works
    let note = 'Key works. It\'s saved, encrypted on this PC.';
    try { await client(key).models.retrieve(triage.modelId(C.store.settings.aiTriageModel)); } catch (err) {
      const A = require('@anthropic-ai/sdk');
      if (err instanceof A.AuthenticationError) return { ok: false, error: 'Anthropic doesn\'t accept this key. Copy it again from platform.claude.com.' };
      note = `Key saved, but it couldn't be checked: ${explain(err).error}`;
    }
    if (edit !== keyEdit) return { ok: false, error: 'Not saved: the key was changed or removed meanwhile.' };
    try { fs.writeFileSync(keyFile(), safeStorage.encryptString(key), { mode: 0o600 }); } catch (err) { return { ok: false, error: `Couldn't save the key: ${err.message}` }; }
    C.log('craft check: API key saved');
    return { ok: true, note };
  });

  // ---------- the hotkey ----------
  let now = null;
  function register() {
    if (now) { try { globalShortcut.unregister(now); } catch (_) { /* ignore */ } now = null; }
    const want = C.store.settings.craftHotkey || '';
    if (!want) return { ok: true, accelerator: null };
    const clash = C.keyClash(want, 'craft');
    if (clash) { C.log(`craft check hotkey ${want}: already used by another of the app's keys`); return { ok: false, error: clash }; }
    let ok = false;
    try { ok = globalShortcut.register(want, () => { C.onHotkey('craft').catch((e) => C.log('craft check hotkey error: ' + e.stack)); }); } catch (_) { ok = false; }
    if (ok) now = want;
    C.log(`craft check hotkey ${want}: ${ok ? 'registered' : 'FAILED'}`);
    return ok ? { ok, accelerator: want } : { ok, error: `${want} is already used by another program. Pick a different key.` };
  }
  ipcMain.handle('hotkey:setCraft', (_e, accel) => {
    const prev = C.store.settings.craftHotkey || '';
    const want = typeof accel === 'string' ? accel.trim().slice(0, 40) : '';
    C.store.setSetting('craftHotkey', want);
    const st = register();
    if (!st.ok) { C.store.setSetting('craftHotkey', prev); register(); }
    return { ...st, accelerator: st.ok ? want : prev, hasKey: !!readKey() };
  });

  return { showCraftCheck, register, active: () => now };
};
