'use strict';

const path = require('path');
const { randomUUID } = require('crypto');
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const ledger = require('../core/ledger');

module.exports = function (C, tools) {
  let win, active = '', current;
  // An unclaimed default stays off for this session. Only explicit bindings warn.
  const wanted = () => C.store.settings.launcherHotkey ?? active;
  function register(key = C.store.settings.launcherHotkey ?? 'Ctrl+Shift+Space') {
    if (active === key) return { ok: true };
    const error = C.keyClash(key, 'launcher');
    if (error) return { ok: false, error };
    // Reserve the replacement first so a conflict leaves the existing key working.
    if (key) {
      try {
        if (!globalShortcut.register(key, toggle)) return { ok: false, error: key + ' is unavailable.' };
      } catch { return { ok: false, error: 'Invalid shortcut.' }; }
    }
    if (active) globalShortcut.unregister(active);
    active = key;
    return { ok: true };
  }
  ipcMain.handle('launcher:key', (_event, key) => {
    if (typeof key !== 'string' || key.length > 40 || (key && !/^(?:(?:Ctrl|Alt|Shift)\+)+[^+]+$|^F\d{1,2}$/.test(key))) return { ok: false, error: 'Use a shortcut or function key.' };
    const result = register(key);
    if (result.ok) { C.store.setSetting('launcherHotkey', key); C.buildTrayMenu(); }
    return result;
  });

  function resize(view) {
    const old = win.getBounds();
    const area = screen.getDisplayMatching(old).workArea;
    const width = Math.min(660, area.width);
    const height = Math.min(view === 'trades' ? 520 : view === 'tools' ? 128 : 74, area.height);
    const x = Math.max(area.x, Math.min(old.x, area.x + area.width - width));
    const y = Math.max(area.y, Math.min(old.y, area.y + area.height - height));
    win.setBounds({ x, y, width, height });
  }
  function hide() {
    if (!win) return;
    const { x, y } = win.getBounds();
    win.hide();
    C.store.setSetting('launcherPosition', { x, y });
  }
  function context() {
    const game = C.store.activeGame();
    const league = C.shownLeague();
    if (!league) return { scope: null, label: C.G(game).short + ' · Select a league' };
    return { scope: JSON.stringify([game, league]), label: C.G(game).short + ' · ' + league };
  }
  function show(view = 'bar', draft = null) {
    if (!win) {
      const saved = C.store.settings.launcherPosition;
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      const x = Number.isInteger(saved?.x) ? saved.x : area.x + Math.round((area.width - 660) / 2);
      const y = Number.isInteger(saved?.y) ? saved.y : area.y + 36;
      win = new BrowserWindow({ x, y, width: 660, height: 74, frame: false, resizable: false,
        title: 'Upgrade Checker', skipTaskbar: true, alwaysOnTop: true, show: false, backgroundColor: '#10141a',
        webPreferences: { preload: C.preload, contextIsolation: true, nodeIntegration: false, sandbox: true } });
      win.on('closed', () => { win = null; });
      win.loadFile(path.join(__dirname, '../ui/launcher.html'));
    }
    current = { ...context(), view, draft };
    const request = current;
    const reveal = () => {
      if (!win || request !== current) return;
      resize(view);
      win.webContents.send('launcher:show', request);
      win.setAlwaysOnTop(true, 'screen-saver');
      win.show();
      win.focus();
    };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', reveal);
    else reveal();
  }
  function toggle() { if (win?.isVisible()) hide(); else show(); }

  ipcMain.on('launcher:action', (event, action) => {
    if (event.sender !== win?.webContents) return;
    if (['bar', 'trades', 'tools'].includes(action)) { resize(action); return; }
    hide();
    if (action === 'market') {
      if (!C.resultsState) C.openSettingsTab('find');
      else if (C.resultsWin?.isVisible() && !C.resultsWin.isMinimized()) C.resultsWin.focus();
      else C.toggleResults();
    } else if (['gear', 'options', 'test', 'find'].includes(action)) C.openSettingsTab(action);
    else if (action === 'filter') tools.filterEditor.openWindow();
    else if (action === 'regex') tools.regexBuilder.openWindow();
  });
  ipcMain.on('launcher:purchase', (event, id) => {
    const state = C.resultsState;
    if (event.sender !== C.resultsWin?.webContents || !state) return;
    const listing = state.listings.find(x => x.id === id);
    if (!listing) return;
    const { game, league } = state.r;
    const draft = { side: 'buy', item: listing.item?.name || listing.item?.baseType,
      amount: listing.price?.amount, currency: listing.price?.currency };
    if (JSON.stringify([game || C.store.activeGame(), league]) !== context().scope) {
      show('trades', { warning: 'This listing belongs to a different game or league. Check your settings.' });
    } else show('trades', draft);
  });

  ipcMain.handle('launcher:ledger', (event, request) => {
    if (event.sender !== win?.webContents || !current || request.scope !== current.scope || context().scope !== current.scope) {
      return { error: 'Game or league changed. Close and reopen the launcher.' };
    }
    if (!current.scope) return { error: 'Choose a league in Find upgrades and reopen Trades.' };
    const previous = C.store.data.ledger;
    if (previous != null && !Array.isArray(previous)) return { error: 'Cannot read the saved trade history.' };
    const entries = [...(previous || [])];
    if (request.add) {
      try { entries.unshift(ledger.entry(request.add, current.scope, randomUUID(), Date.now())); }
      catch (err) { return { error: err.message }; }
    } else if (request.remove) {
      const index = entries.findIndex(x => x.scope === current.scope && x.id === request.remove);
      if (index < 0) return { error: 'This trade is no longer in the ledger.' };
      entries.splice(index, 1);
    }
    if (request.add || request.remove) {
      C.store.data.ledger = entries;
      if (!C.store.save()) {
        C.store.data.ledger = previous;
        return { error: 'Could not save the trade history. Check the app log and try again.' };
      }
    }
    const since = request.period === 'today' ? new Date().setHours(0, 0, 0, 0)
      : request.period === 'week' ? Date.now() - 7 * 86400000 : 0;
    return ledger.report(entries, current.scope, since);
  });
  return { toggle, register, wanted, active: () => active };
};
