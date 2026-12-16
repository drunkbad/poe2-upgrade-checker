'use strict';

// The UI's look (DESIGN.md): one line icon set, no emoji-style symbols, no gradients or glow.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const UI = path.join(__dirname, '..', 'src', 'ui');
const read = (f) => fs.readFileSync(path.join(UI, f), 'utf8');
const files = (ext) => fs.readdirSync(UI).filter((f) => f.endsWith(ext));
const cssFiles = fs.readdirSync(path.join(UI, 'css')).map((f) => path.join('css', f));

test('every window loads icons.js before its other scripts', () => {
  for (const f of files('.html')) {
    const html = read(f);
    const first = html.match(/<script src="([^"]+)"/);
    assert.ok(first, `${f} has no scripts`);
    assert.strictEqual(first[1], 'icons.js', `${f} loads ${first[1]} before icons.js`);
  }
});

test('every data-icon and ICON.x used in the UI exists in icons.js', () => {
  const icons = read('icons.js');
  const used = new Set();
  for (const f of [...files('.html'), ...files('.js')].filter((x) => x !== 'icons.js')) {
    const s = read(f);
    for (const m of s.matchAll(/data-icon="([a-z]+)"/g)) used.add(m[1]);
    for (const m of s.matchAll(/window\.ICON\.([a-z]+)\b/g)) if (!['svg', 'el'].includes(m[1])) used.add(m[1]);
  }
  for (const name of used) assert.ok(new RegExp(`\\n\\s+${name}: '`).test(icons), `icon "${name}" isn't defined`);
});

test('no symbol characters that Windows draws as colour emoji', () => {
  // ⚠ ☠ ⚔ ⚙ ⚑ ◀ ▶ ☆ ★ ✎ ⊘ ◈ ✦ ↻: use ICON.* instead
  const bad = /[⚠☠⚔⚙⚑◀▶☆★✎⊘◈✦↻]/;
  for (const f of [...files('.html'), ...files('.js'), ...cssFiles]) {
    const lines = read(f).split('\n');
    lines.forEach((l, i) => assert.ok(!bad.test(l) || /^\s*\/\//.test(l), `${f}:${i + 1} uses a symbol: ${l.trim().slice(0, 80)}`));
  }
});

test('no gradients, glows or gradient text in the CSS', () => {
  for (const f of cssFiles) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/gradient\(/.test(css), `${f} has a gradient`);
    assert.ok(!/background-clip:\s*text/.test(css), `${f} has gradient text`);
    assert.ok(!/(box-shadow|drop-shadow)[^;]*(:|,|\()\s*0 0 \d+px rgba/.test(css), `${f} has a glow`);
    assert.ok(!/text-transform:\s*uppercase/.test(css), `${f} has uppercase labels`);
  }
});

test('character actions live in the sidebar menu, not on one page', () => {
  const html = read('settings.html');
  const menu = html.slice(html.indexOf('id="charMenu"'), html.indexOf('</details>', html.indexOf('id="charMenu"')));
  for (const id of ['profileNew', 'profileRename', 'profileReset', 'profileDelete']) {
    assert.ok(menu.includes(`id="${id}"`), `${id} isn't in the Manage menu`);
    assert.strictEqual(html.split(`id="${id}"`).length, 2, `${id} appears more than once`);
  }
});

test('no italics for emphasis in the UI', () => {
  for (const f of [...files('.html'), ...files('.js')]) assert.ok(!/<i>[^<]/.test(read(f)), `${f} uses <i> for emphasis`);
});

test('progressive details keep the popup decision and critical warnings in view', () => {
  const cards = read('render-cards.js');
  assert.match(cards, /<details class="more-box decision-disclosure"[^>]+data-disclosure="more"/);
  assert.match(cards, /<details class="decision-disclosure" data-disclosure="craft"/);
  assert.ok(cards.indexOf('${lossBanner}') < cards.indexOf('${riskBlock}'));
  assert.ok(cards.indexOf('${riskBlock}') < cards.indexOf('${changesBlock}'));
  assert.match(cards, /if \(sameItem\) el\.querySelectorAll\('details\[data-disclosure\]'\)/);
  assert.match(cards, /captureDisclosureState\(el, String\(it\.id \|\| it\.name/);
  assert.match(cards, /bindDisclosureState\(el, disclosureState\)/);
});

test('results disclosures retain item identity and leave search errors visible', () => {
  const results = read('results.js');
  assert.match(results, /Item mods · \$\{mods\.length\}/);
  assert.match(results, /data-listing-id="\$\{esc\(x\.id\)\}"/);
  assert.match(results, /else captureDisclosures\(document\)/);
  assert.match(results, /disclosureStates\.clear\(\)/);
  assert.match(results, /data\.error \? `<div class="note">\$\{esc\(data\.error\)\}/);
  assert.match(results, /discloseSecondary: true/);
});

test('disclosure summaries have a visible keyboard focus and usable hit area', () => {
  const css = cssFiles.map((f) => fs.readFileSync(path.join(UI, f), 'utf8')).join('\n');
  assert.match(css, /summary:focus-visible\s*\{[^}]*outline: 2px solid var\(--gold\)/);
  assert.match(css, /min-height: 32px; padding: 7px 9px/);
});
