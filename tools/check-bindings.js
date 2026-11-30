/* global require, __dirname, console */
// Check real preference-table edits, persistence and runtime binding semantics.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const values = new Map();
let failSave = false;
const prefs = {
  getPrefType(key) {
    if (!values.has(key)) return 0;
    return typeof values.get(key) === 'boolean' ? 128 : 32;
  },
  getStringPref: key => values.get(key),
  getBoolPref: key => values.get(key),
  setStringPref(key, value) {
    if (failSave) throw new Error('Simulated save failure');
    values.set(key, value);
  },
  setBoolPref: (key, value) => values.set(key, value),
};

// A small table DOM: use the real row/render/validation/event code in prefs.js.
function element(tag) {
  return {
    tag, children: [], dataset: {}, style: {}, attributes: {}, listeners: {}, textContent: '',
    get value() {
      return this._value ?? ((this.tag === 'select' || this.tag === 'menulist')
        ? (this.children.find(c => c.selected) || this.children[0])?.value || '' : '');
    },
    set value(value) { this._value = value; },
    set innerHTML(value) { if (value === '') this.children = []; },
    appendChild(child) { this.children.push(child); child.parentNode = this; },
    remove() { this.parentNode.children = this.parentNode.children.filter(c => c !== this); },
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    querySelectorAll(selector) {
      const descendants = this.children.flatMap(c => [c, ...c.querySelectorAll('*')]);
      return selector === '*' ? descendants : descendants.filter(c => c.tag === selector
        || selector.startsWith('.') && String(c.className || '').split(/\s+/)
          .includes(selector.slice(1)));
    },
    querySelector(selector) {
      return selector === 'td:first-child' ? this.children[0] : this.querySelectorAll(selector)[0];
    },
  };
}
const ids = Object.fromEntries([
  ['zv-bindings-body', 'tbody'], ['zv-bindings-status', 'div'], ['zv-cursor-enabled', 'checkbox'],
  ['zv-scroll-step', 'input'], ['zv-language', 'select'], ['zv-save', 'button'],
  ['zv-save-status', 'span'], ['zv-reset-bindings', 'button'],
  ['zv-bindings-search', 'input'],
].map(([id, tag]) => [id, element(tag)]));
const doc = {
  createElement: element,
  createElementNS: (_ns, tag) => element(tag),   // XHTML elements
  createXULElement: (tag) => element(tag),        // menulist / menupopup / menuitem
  getElementById: id => ids[id] || null,
  querySelectorAll: () => [],
};
const context = vm.createContext({
  document: doc, window: { setTimeout() {} }, setTimeout() {}, clearTimeout() {}, dump() {},
  Zotero: { debug() {} }, Services: { prefs },
  Components: { classes: { '@mozilla.org/preferences-service;1': { getService: () => prefs } },
    interfaces: { nsIPrefBranch: {} } },
});
for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'i18n.js', 'prefs.js']) {
  const source = fs.readFileSync(path.join(root, 'content', name), 'utf8');
  vm.runInContext(name === 'prefs.js' ? source.replace(/\n\/\/ Boot[\s\S]*$/, '') : source, context);
}
const z = context.ZoteroVim;
const prefix = z.PREF_PREFIX + '.';
const saved = () => values.get(prefix + 'bindings') || '';
const rows = () => ids['zv-bindings-body'].children;
const find = (mode, key) => rows().find(row => row.dataset.mode === mode
  && row.querySelector('input').value === key);
const plain = value => JSON.parse(JSON.stringify(value));
let pass = 0;
function check(label, fn) { fn(); pass++; console.log('  ok  ' + label); }

context._zvInit();
check('default table validates; resetting saves no redundant overrides', () => {
  assert.deepEqual(plain(context._zvReadTable()), plain(z.DEFAULT_BINDINGS));
  assert.equal(context._zvSaveBindings(), true);
  assert.equal(saved(), '');
});

check('remapping a default tombstones its old key, surviving table/runtime reload', () => {
  find('normal', 'j').querySelector('input').value = 'x';
  assert.equal(context._zvSaveBindings(), true);
  assert.deepEqual(JSON.parse(saved()), { 'normal:j': null, 'normal:x': 'scrollDown' });
  const effective = z.getBindings();
  assert.equal(effective['normal:j'], undefined);
  assert.equal(effective['normal:x'], 'scrollDown');
  context._zvRenderTable(context._zvLoadBindings());
  assert.equal(find('normal', 'j'), undefined);
  assert.equal(find('normal', 'x').querySelector('menulist').value, 'scrollDown');
  assert.deepEqual(plain(context._zvReadTable()), plain(effective));
});

check('deleting defaults and custom bindings really unbinds; reset restores defaults', () => {
  find('normal', 'x').querySelector('button').listeners.click();
  find('normal', 'k').querySelector('button').listeners.click();
  assert.equal(context._zvSaveBindings(), true);
  assert.equal(z.getBindings()['normal:k'], undefined);
  assert.equal(z.getBindings()['normal:x'], undefined);
  assert.deepEqual(JSON.parse(saved()), { 'normal:j': null, 'normal:k': null });
  ids['zv-reset-bindings'].listeners.click();
  assert.equal(saved(), '');
  assert.deepEqual(plain(z.getBindings()), plain(z.DEFAULT_BINDINGS));
});

check('duplicate rows are both marked and Apply cannot overwrite working bindings', () => {
  const old = saved();
  const j = find('normal', 'j');
  const k = find('normal', 'k');
  k.querySelector('input').value = 'j';
  k.querySelector('input').listeners.input();
  for (const row of [j, k]) {
    assert.equal(row.querySelector('input').attributes['aria-invalid'], 'true');
    assert.match(row.querySelector('.zv-binding-error').textContent, /repeated/);
  }
  assert.equal(context._zvSaveBindings(), false);
  ids['zv-save'].listeners.click();
  assert.equal(ids['zv-save-status'].textContent, '');
  assert.equal(saved(), old);
  assert.match(ids['zv-bindings-status'].textContent, /not applied/);
  // A language switch must not collapse these duplicate, unsaved rows.
  const count = rows().length;
  ids['zv-language'].value = 'zh-CN';
  ids['zv-language'].listeners.command();
  assert.equal(rows().length, count);
  assert.equal(k.querySelector('input').value, 'j');
  assert.match(k.querySelector('.zv-binding-error').textContent, /重复/);
  k.querySelector('input').value = 'k';
  assert.notEqual(context._zvReadTable(), null);
});

check('case, modes and leader notation stay distinct; invalid keys are rejected', () => {
  for (const key of ['G', 'gg', 'Za', ' ff', 'ctrl+f', 'ctrl+alt+f', 'alt+arrowleft',
    'ctrl++', 'ctrl+junk', 'ctrl+ ', '0', 't1', '😀']) {
    assert.equal(context._zvBindingKeyError('normal', key), '', key);
  }
  for (const key of ['', 'shift+j', 'Ctrl+f', 'meta+j', 'alt+ctrl+j', 'ctrl+',
    'ctrl+shift+j', 'g g', ' ff ', '<Space>ff', '<escape>', 'Control', 'space']) {
    assert.notEqual(context._zvBindingKeyError('normal', key), '', key);
  }
  assert.notEqual(context._zvBindingKeyError('normal', '3j'), '');
  assert.notEqual(context._zvBindingKeyError('cursor', '2'), '');
  assert.equal(context._zvBindingKeyError('visual', '2'), '');
  assert.equal(context._zvBindingKeyError('insert', 'ctrl+o'), '');
  assert.notEqual(context._zvBindingKeyError('insert', 'jj'), '');
  assert.equal(context._zvKeyFromDisplay('<space>ff'), ' ff');
  assert.equal(context._zvKeyFromDisplay('ctrl+<space>'), 'ctrl+ ');
  assert.equal(context._zvKeyToDisplay('ctrl+ '), 'ctrl+<space>');
  assert.equal(find('normal', 'G').querySelector('input').value, 'G');
  assert.ok(find('normal', 'j') && find('visual', 'j'));
  const original = find('normal', 'j').querySelector('input');
  const old = saved();
  for (const key of ['', 'shift+j', '3j']) {
    original.value = key;
    assert.equal(context._zvSaveBindings(), false);
    assert.equal(saved(), old);
  }
  original.value = 'j';
});

check('legacy maps, new defaults, tombstones and malformed stored data load consistently', () => {
  for (const raw of [JSON.stringify({ 'normal:x': 'scrollDown' }),
    JSON.stringify({ 'normal:j': null, 'normal:x': 'scrollDown' }),
    '{bad json', 'null', '[]', '42', JSON.stringify({ 'normal:j': false, 'normal:k': '' })]) {
    values.set(prefix + 'bindings', raw);
    assert.deepEqual(plain(context._zvLoadBindings()), plain(z.getBindings()), raw);
    assert.equal(z.getBindings()['normal:ctrl+o'], 'navigateBack');
    assert.equal(z.getBindings()['normal:ctrl+i'], 'navigateForward');
  }
  const legacy = { ...plain(z.DEFAULT_BINDINGS), 'normal:j': 'scrollUp' };
  delete legacy['normal:ctrl+o']; delete legacy['normal:ctrl+i'];
  values.set(prefix + 'bindings', JSON.stringify(legacy));
  assert.equal(z.getBindings()['normal:j'], 'scrollUp');
  assert.equal(z.getBindings()['normal:ctrl+o'], 'navigateBack');
  values.set(prefix + 'bindings', '');
  context._zvRenderTable(context._zvLoadBindings());
});

check('a failed preference write is reported, not falsely treated as saved', () => {
  failSave = true;
  assert.equal(context._zvSaveBindings(), false);
  assert.match(ids['zv-bindings-status'].textContent, /保存绑定失败/);
  failSave = false;
});

check('Cursor checkbox toggles the runtime gate live and preserves Visual settings', () => {
  const checkbox = ids['zv-cursor-enabled'];
  assert.equal(checkbox.checked, true);
  let entered = 0;
  z._enterCursorMode = () => { entered++; };
  z._handleReaderSidebarAction = () => false;
  checkbox.checked = false; checkbox.listeners.command();
  assert.equal(values.get(prefix + 'mode.cursor.enabled'), false);
  z._executeAction('enterCursor', {}, {}, {});
  assert.equal(entered, 0);
  assert.equal(z.isModeEnabled('visual'), true);
  checkbox.checked = true; checkbox.listeners.command();
  z._executeAction('enterCursor', {}, {}, {});
  assert.equal(entered, 1);
});

check('unbound letters are not consumed merely because modifier bindings share a prefix', () => {
  values.set(prefix + 'bindings', JSON.stringify({ 'normal:c': null }));
  assert.equal(z._readerConsumesKey({ mode: 'normal' }, 'c'), false);
  assert.equal(z._readerConsumesKey({ mode: 'normal' }, 'ctrl+o'), true);
  assert.equal(z._readerConsumesKey({ mode: 'normal' }, 'g'), true);
});

check('leader key rewrites chord prefixes at runtime only', () => {
  values.set(prefix + 'leaderKey', ',');
  const eff = z.getBindings();
  assert.equal(eff['normal:,e'], 'toggleReaderSidebarOutline');
  assert.equal(eff['main:,ff'], 'mainFuzzyAll');
  assert.equal(eff['normal:j'], 'scrollDown');       // non-chords untouched
  assert.equal(eff['normal: e'], undefined);          // space chord replaced
  values.delete(prefix + 'leaderKey');
  assert.equal(z.getBindings()['normal: e'], 'toggleReaderSidebarOutline');
});

check('fuzzy TOC picker is bound to <leader><space> and implemented', () => {
  assert.equal(z.DEFAULT_BINDINGS['normal:  '], 'fuzzyTOC');
  assert.equal(z.getBindings()['normal:  '], 'fuzzyTOC');
  // Main-window picker keeps the original <leader><space> chord too.
  assert.equal(z.DEFAULT_BINDINGS['main:  '], 'mainFuzzyAll');
  assert.equal(z.getBindings()['main:  '], 'mainFuzzyAll');
  for (const m of ['_openTOCPicker', '_onTOCPickerKeyDown', '_closeTOCPicker',
    '_filterAndRenderTOCPicker', '_renderTOCPickerResults', '_selectTOCPickerItem']) {
    assert.equal(typeof z[m], 'function', m);
  }
  // <leader><space> is a legal key notation and round-trips through display.
  assert.equal(context._zvBindingKeyError('normal', '  '), '');
  assert.equal(context._zvKeyFromDisplay('<leader><space>'), '  ');
  assert.equal(context._zvKeyToDisplay('  '), '<leader><space>');
});

check('main-window y / yy bindings are restored', () => {
  assert.equal(z.DEFAULT_BINDINGS['main:y'],  'mainYankCitation');
  assert.equal(z.DEFAULT_BINDINGS['main:yy'], 'mainYankCitekey');
  assert.equal(z.getBindings()['main:y'],  'mainYankCitation');
  assert.equal(z.getBindings()['main:yy'], 'mainYankCitekey');
});

check('restored original reader bindings: f, zb, zl', () => {
  const b = z.DEFAULT_BINDINGS;
  assert.equal(b['normal:f'],  'followLink');
  assert.equal(b['normal:zb'], 'scrollBottom');
  assert.equal(b['normal:zl'], 'recolorBlue');
  assert.equal(b['visual:zl'], 'highlightBlue');
  assert.equal(b['visual:zb'], undefined);
  assert.equal(typeof z._showLinkHints, 'function');
  assert.equal(typeof z._onLinkHintKeyDown, 'function');
  assert.equal(typeof z._clearLinkHints, 'function');
});

check('eight-colour palette keeps every existing z binding and adds leader aliases', () => {
  const b = z.DEFAULT_BINDINGS;
  assert.equal(Object.keys(z.COLORS).length, 8);
  // Existing z muscle memory: unchanged.
  assert.equal(b['normal:zy'], 'recolorYellow');
  assert.equal(b['normal:zr'], 'recolorRed');
  assert.equal(b['normal:zg'], 'recolorGreen');
  assert.equal(b['normal:zl'], 'recolorBlue');
  assert.equal(b['normal:zp'], 'recolorPurple');
  assert.equal(b['normal:zb'], 'scrollBottom');
  assert.equal(b['normal:zt'], 'scrollTop');
  assert.equal(b['normal:zz'], 'scrollCenter');
  assert.equal(b['normal:zo'], 'zoomOut');
  assert.equal(b['normal:zi'], 'zoomIn');
  assert.equal(b['normal:z0'], 'zoomReset');
  assert.equal(b['normal:Zy'], 'filterYellow');
  assert.equal(b['normal:Za'], 'filterClear');
  assert.equal(b['visual:zy'], 'highlightYellow');
  assert.equal(b['visual:zl'], 'highlightBlue');
  // New colours and underlines are exposed without taking a z prefix.
  for (const [key, action] of [
    ['ay', 'highlightYellow'], ['aY', 'underlineYellow'],
    ['ar', 'highlightRed'], ['aR', 'underlineRed'],
    ['ag', 'highlightGreen'], ['aG', 'underlineGreen'],
    ['ab', 'highlightBlue'], ['aB', 'underlineBlue'],
    ['ap', 'highlightPurple'], ['aP', 'underlinePurple'],
    ['am', 'highlightMagenta'], ['aM', 'underlineMagenta'],
    ['ao', 'highlightOrange'], ['aO', 'underlineOrange'],
    ['as', 'highlightGray'], ['aS', 'underlineGray'],
    ['ah', 'restyleHighlight'], ['au', 'restyleUnderline'], ['at', 'recolorBlack'],
  ]) {
    assert.equal(b['normal: ' + key], action, 'normal <leader>' + key);
  }
  for (const key of ['zm', 'zM', 'zs', 'zS', 'zO']) {
    assert.equal(b['normal:' + key], undefined, 'new palette colour must not use z' + key);
  }
  assert.ok(b['visual:am'] && b['visual:aM'] && b['visual:as'] && b['visual:aS']);
  // Style dispatcher covers all eight colours plus text-annotation black.
  assert.deepEqual(plain(z._annotationStyleForAction('underlineOrange')),
    { type: 'underline', color: z.COLORS.orange });
  assert.deepEqual(plain(z._annotationStyleForAction('recolorBlack')),
    { type: 'recolor', color: '#000000' });
  assert.equal(z._annotationStyleForAction('scrollDown'), null);
  // Spacekeys lists the new leader group as soon as <leader>a is typed.
  const rows = z._spacekeysRows('normal:', ' a').map((r) => r.rest);
  for (const key of ['y', 'Y', 'r', 'R', 'g', 'G', 'b', 'B', 'p', 'P',
    'm', 'M', 'o', 'O', 's', 'S', 'h', 'u', 't']) {
    assert.ok(rows.includes(key), '<leader>a' + key);
  }
  assert.match(z._spacekeysLabel('highlightMagenta'), /magenta/i);
  assert.match(z._spacekeysLabel('restyleUnderline'), /underline/i);
});

check('hint label case preference switches the alphabet (default lower)', () => {
  assert.equal(z.getHintCase(), 'lower');                       // default
  assert.equal(z._hintAlphabet(), z._hintAlphabet().toLowerCase());
  assert.equal(z._hintKey('A'), 'a');
  assert.equal(z._hintExcluded('cursor'), 'ft');
  values.set(prefix + 'hintCase', 'upper');
  assert.equal(z.getHintCase(), 'upper');
  assert.equal(z._hintAlphabet(), z._hintAlphabet().toUpperCase());
  assert.equal(z._hintKey('a'), 'A');
  assert.equal(z._hintExcluded('cursor'), 'FT');
  assert.equal(z._hintExcluded('visual'), 'I');
  values.delete(prefix + 'hintCase');
  assert.equal(z.getHintCase(), 'lower');
});

check('plugin commands become bindable "plugin:" actions', () => {
  const raw = 'BBT regenerate = Zotero.BetterBibTeX.KeyManager.fill("selected")';
  values.set(prefix + 'pluginCommands', raw);
  assert.deepEqual(
    plain(context._zvParsePluginCommands(raw)),
    { 'BBT regenerate': 'Zotero.BetterBibTeX.KeyManager.fill("selected")' });
  assert.ok(context._zvAllActions().includes('plugin:BBT regenerate'));
  assert.equal(context._zvActionLabel('plugin:BBT regenerate', 'en'),
    'Plugin: BBT regenerate');
  values.delete(prefix + 'pluginCommands');
});

check('globals browser lists plugin namespaces, skips Zotero core', () => {
  context.Zotero.Items = { get() {} };                          // core → excluded
  class KeyManager { fill() {} regenerate_key() {} }            // methods on prototype
  context.Zotero.BetterBibTeX = { KeyManager: new KeyManager() };
  // main-window plain-object plugin global (e.g. window.ZoteroAnkiCards)
  context.Zotero.getMainWindow = () => ({ ZoteroAnkiCards: { generate() {}, sync() {} } });
  const calls = context._zvDiscoverPluginCalls();
  const has = (p) => calls.some((c) => c.path === p);
  assert.ok(has('Zotero.BetterBibTeX.KeyManager.fill'), 'prototype method listed');
  assert.ok(has('Zotero.BetterBibTeX.KeyManager.regenerate_key'));
  assert.ok(has('window.ZoteroAnkiCards.generate'), 'main-window global listed');
  assert.ok(!has('Zotero.Items.get'));
  delete context.Zotero.Items;
  delete context.Zotero.BetterBibTeX;
  delete context.Zotero.getMainWindow;
});

check('function parameter signatures are prefilled', () => {
  const f = function (ids, { warn = false, replace: r = false } = {}) {};
  assert.equal(context._zvFunctionParams(f), 'ids, { warn, replace }');
  assert.equal(context._zvFunctionParams((a, b) => a + b), 'a, b');
  assert.equal(context._zvFunctionParams(function () {}), '');
  assert.equal(context._zvFunctionParams(function (x) {}.bind(null)), '');   // native/bound
});

check('keybindings search hides non-matching rows only', () => {
  context._zvRenderTable(z.DEFAULT_BINDINGS);
  const search = ids['zv-bindings-search'];
  const before = rows().length;
  search.value = 'scrollDown';
  context._zvApplyBindingFilter();
  const shown = rows().filter((r) => r.style.display !== 'none');
  assert.ok(shown.length > 0 && shown.length < before);
  search.value = '';
  context._zvApplyBindingFilter();
  assert.equal(rows().filter((r) => r.style.display === 'none').length, 0);
});

check('plugin action appears in a new binding row dropdown', () => {
  values.set(prefix + 'pluginCommands', 'BBT regenerate = Zotero.BetterBibTeX.KeyManager.fill("selected")');
  context._zvAddRow();
  const last = rows()[rows().length - 1];
  const sel = last.querySelectorAll('menulist')[1];   // action menulist (new rows: mode menulist first)
  const popup = sel.children[0];                      // <menupopup>
  const opts = popup.children.map((o) => o.value);    // <menuitem> values
  assert.ok(opts.includes('plugin:BBT regenerate'), 'plugin action in dropdown');
  assert.equal(opts[0], 'plugin:BBT regenerate', 'plugin actions listed first');
  values.delete(prefix + 'pluginCommands');
});

check('leader-options popup rows + labels', () => {
  assert.equal(z.isSpacekeysEnabled(), true);                       // default on
  const mainRows = z._spacekeysRows('main:', ' ').map((r) => r.rest);
  assert.ok(mainRows.includes('ff') && mainRows.includes('fb'));
  assert.ok(mainRows.includes(' '));                                // <leader><space>
  const readerRows = z._spacekeysRows('normal:', ' ').map((r) => r.rest);
  assert.ok(readerRows.includes('e') && readerRows.includes('ff'));
  assert.ok(readerRows.includes('rn'));
  assert.ok(mainRows.includes('rn'));
  assert.equal(z._spacekeysLabel('toggleReaderNotesSidebar'), 'Notes sidebar');
  assert.equal(z._spacekeysRows('main:', ' f').map((r) => r.rest).join(','), 'b,f');
  assert.equal(z._spacekeysRows('normal:', ' z').length, 0);        // no such chord
  assert.match(z._spacekeysLabel('mainFuzzyAll'), /Fuzzy picker/);
  assert.equal(z._spacekeysLabel('plugin:Foo.bar'), 'Plugin: Foo.bar');
});

check('own comment overlay is not treated as a native editable', () => {
  assert.equal(z._isOwnOverlayNode({ id: 'zv-annotation-comment-input' }), true);
  assert.equal(z._isOwnOverlayNode({ id: 'x', closest: (s) => (s === '#zv-annotation-comment' ? {} : null) }), true);
  assert.equal(z._isOwnOverlayNode({ id: 'x', tagName: 'TEXTAREA' }), false);
  assert.equal(z._isOwnOverlayNode(null), false);
  // A real native editor is still recognized.
  assert.equal(z._nativeEditableFocused(
    { _iframeWindow: { document: { activeElement: { tagName: 'TEXTAREA' } } } }, null, null), true);
  // Our overlay textarea focused → NOT native (so Escape reaches the handler).
  assert.equal(z._nativeEditableFocused(
    { _iframeWindow: { document: { activeElement: { tagName: 'BODY' } } } }, null,
    { document: { activeElement: { id: 'zv-annotation-comment-input', tagName: 'TEXTAREA' } } }), false);
});

console.log('Binding preference checks passed (' + pass + ' cases).');
