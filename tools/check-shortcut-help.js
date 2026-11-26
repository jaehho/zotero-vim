/* global require, __dirname, console */
// Local shortcut reference (Space /) and command palette (:) regression checks.
// Adapted from the upstream check-shortcut-help.js cases to this build's
// preference tables, action names and editor state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function events(target = {}) {
  const listeners = new Map();
  target.listeners = listeners;
  target.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  };
  target.removeEventListener = (type, fn) => listeners.get(type)?.delete(fn);
  target.emit = (type, extra = {}) => {
    const event = { target, type,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
    for (const fn of [...(listeners.get(type) || [])]) fn(event);
    return event;
  };
  return target;
}

function fixture() {
  const timers = new Map(), values = new Map();
  let serial = 0;
  const context = vm.createContext({
    Zotero: { debug() {}, locale: 'en-US', Reader: {} },
    Services: { focus: {} },
    Components: { utils: { unwrap: value => value, exportFunction: fn => fn } },
    setTimeout(fn) { timers.set(++serial, fn); return serial; },
    clearTimeout(id) { timers.delete(id); },
    console,
  });
  for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimLinks.js',
    'zoteroVimFlash.js', 'zoteroVimMain.js', 'zoteroVimFocus.js', 'zoteroVimSearch.js',
    'zoteroVimHelp.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
  }
  const z = context.ZoteroVim;
  z.getPref = (key, fallback) => values.has(key) ? values.get(key) : fallback;
  z.setPref = (key, value) => values.set(key, value);
  z.isNoteEditorVimEnabled = () => true;
  z.isModeEnabled = () => true;
  z._isStandaloneNoteTabSelected = () => false;
  z._isMainNoteTextEditing = () => false;
  z._nativeEditableFocused = () => false;
  z._syncNoteCursorVisualState = () => {};
  z._mainShowStatus = () => {};
  z._showStatus = () => {};
  let searches = 0;
  z._openSearch = () => searches++;

  function window() {
    const win = events({ closed: false, focusCount: 0,
      focus() { this.focusCount++; context.Services.focus.focusedWindow = this; } });
    const doc = events({ defaultView: win, querySelector: () => null, getElementById: () => null });
    doc.createElementNS = (_ns, tag) => events({
      nodeType: 1, tagName: tag.toUpperCase(), ownerDocument: doc, children: [], parentNode: null,
      style: {}, attrs: {}, textContent: '', value: '', clientHeight: 500,
      scrollHeight: 5000, scrollTop: 0, focusCount: 0,
      get firstChild() { return this.children[0]; },
      get isConnected() { return this === doc.body || !!this.parentNode?.isConnected; },
      appendChild(node) { this.children.push(node); node.parentNode = this; },
      removeChild(node) {
        this.children.splice(this.children.indexOf(node), 1);
        node.parentNode = null;
        if (node.contains(doc.activeElement)) doc.activeElement = doc.body;
      },
      remove() { this.parentNode?.removeChild(this); },
      setAttribute(name, value) { this.attrs[name] = value; },
      removeAttribute(name) { delete this.attrs[name]; },
      contains(other) {
        for (; other; other = other.parentNode) if (other === this) return true;
        return false;
      },
      focus() {
        this.focusCount++; doc.activeElement = this;
        context.Services.focus.focusedWindow = win;
        doc.emit('focusin', { target: this });
      },
      select() { this.selectionStart = 0; this.selectionEnd = this.value.length; },
      setSelectionRange(start, end, direction) {
        this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction;
      },
    });
    doc.body = doc.createElementNS('', 'body');
    doc.documentElement = doc.body;
    doc.activeElement = doc.body;
    win.document = doc;
    const selection = { anchorNode: doc.body, focusNode: doc.body, anchorOffset: 5, focusOffset: 1,
      rangeCount: 1,
      getRangeAt: () => ({ cloneRange: () => ({ commonAncestorContainer: doc.body }) }),
      removeAllRanges() {},
      addRange() {},
      setBaseAndExtent(anchor, from, focus, to) {
        this.anchorNode = anchor; this.anchorOffset = from;
        this.focusNode = focus; this.focusOffset = to;
      } };
    win.getSelection = () => selection;
    return win;
  }

  const win = window(), outer = window(), pdf = window(), secondary = window(), note = window();
  win.Zotero_Tabs = { selectedID: 'library' };
  const main = { win, mode: 'main', keyBuffer: '', countBuffer: '', activePanelFocus: 'items',
    _contextNoteMode: 'normal', _contextNoteMainBuffer: '', _contextNoteKeyBuffer: '',
    _contextNoteEditorWin: note, _contextNoteEditorDoc: note.document };
  main.executeAction = (action, count) => z._executeMainAction(action, win, main, count);
  const reader = { _instanceID: 'r', _window: win, _iframeWindow: outer,
    _internalReader: {
      _primaryView: { _iframeWindow: pdf, _textAnnotationFocused: () => false },
      _secondaryView: { _iframeWindow: secondary, _textAnnotationFocused: () => false },
    } };
  const state = { reader, mode: 'normal', keyBuffer: '', countBuffer: '', pdfWin: pdf,
    activePdfWin: pdf, smoothHold: { active: true, key: 'j', rafId: null },
    outlineExplorerOpen: false, marksExplorerOpen: false, tocPickerOpen: false };
  state.executeAction = (action, count) =>
    z._executeAction(action, reader, state, state.activePdfWin, count);
  z._readerState.set('r', state);
  z._mainWindowState.set(win, main);

  const editable = note.document.createElementNS('', 'textarea');
  editable.value = 'A note that must stay unchanged';
  editable.selectionStart = 2;
  editable.selectionEnd = 7;
  editable.selectionDirection = 'backward';
  note.document.body.appendChild(editable);
  note.document.activeElement = editable;
  context.Services.focus.focusedWindow = win;

  const event = (key, target, extra = {}) => ({ key, target, ...extra,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
    stopPropagation() { this.stopped = true; } });
  const mainKey = key => z._onMainKeyDown(event(key, win.document.activeElement), win, main);
  const pdfKey = (key, view = pdf) => {
    const e = event(key, view.document.activeElement);
    context.Services.focus.focusedWindow = view;
    z._onKeyDown(e, reader, state, view);
    return e;
  };
  const noteKey = key => {
    context.Services.focus.focusedWindow = note;
    const e = event(key, editable);
    z._onMainContextNoteKeyDown(e, win, main);
    return e;
  };
  const helpKey = (key, extra = {}, target) => {
    const ui = z._shortcutHelpForWindow(win);
    const e = event(key, target || win.document.activeElement, extra);
    z._onShortcutHelpKeyDown(e, ui);
    return e;
  };
  const queryPalette = query => {
    const ui = z._shortcutHelpForWindow(win);
    ui.input.value = query;
    ui.input.emit('input');
    return ui;
  };
  return { z, values, timers, win, outer, pdf, secondary, note, editable, reader, state, main,
    context, window, event, mainKey, pdfKey, noteKey, helpKey, queryPalette,
    searches: () => searches };
}

let passed = 0;
function check(label, fn) { fn(); passed++; console.log('  ok  ' + label); }

check('Space / opens from the library, reader and note Normal mode; Esc closes', () => {
  for (const source of ['main', 'pdf', 'note']) {
    const f = fixture();
    for (const key of ' /') f[source + 'Key'](key);
    const ui = f.z._shortcutHelpForWindow(f.win);
    assert(ui, source);
    assert.equal(ui.palette, false);
    assert.equal(f.win.document.activeElement, ui.input);
    assert.equal(ui.overlay.ownerDocument, f.win.document);
    assert.equal(f.state.smoothHold.active, false);
    f.helpKey('Escape');
    assert.equal(f.z._shortcutHelpForWindow(f.win), null);
  }
});

check('bare / keeps document search and Insert mode keeps native typing', () => {
  const f = fixture();
  f.pdfKey('/');
  assert.equal(f.searches(), 1);
  f.state.mode = 'insert';
  f.pdfKey(' '); f.pdfKey('/');
  assert.equal(f.z._shortcutHelpForWindow(f.win), null);
  f.main._contextNoteMode = 'insert';
  f.noteKey(' '); f.noteKey('/');
  assert.equal(f.z._shortcutHelpForWindow(f.win), null);
});

check('Flash V/C selects visible text, keeps the Visual anchor and restores on Esc', () => {
  const f = fixture();
  const { secondary, state, z } = f;
  const doc = secondary.document;
  const rect = { left: 50, right: 135, top: 100, bottom: 110, width: 85, height: 10 };
  const textLayer = { opacity: '0.2' };
  const node = { nodeType: 3, data: 'before matching after last', length: 26,
    isConnected: true, ownerDocument: doc,
    parentElement: { closest: selector => selector === '.textLayer' ? textLayer : null } };
  const span = { firstChild: node, closest: () => null, getBoundingClientRect: () => rect };
  const sel = secondary.getSelection();
  doc.createElement = tag => {
    const element = doc.createElementNS('', tag);
    element.style.setProperty = (property, value) => { element.style[property] = value; };
    return element;
  };
  doc.querySelectorAll = selector => selector === '.textLayer span' ? [span] : [];
  doc.createRange = () => ({
    setStart(node, offset) { this.startContainer = node; this.startOffset = offset; },
    setEnd(node, offset) { this.endContainer = node; this.endOffset = offset; },
    collapse() { this.setEnd(this.startContainer, this.startOffset); this.collapsed = true; },
    getBoundingClientRect: () => rect,
    getClientRects: () => [rect],
  });
  Object.assign(secondary, { innerWidth: 500, innerHeight: 500,
    PDFViewerApplication: { pdfViewer: { pagesCount: 1 } },
    getComputedStyle: element => ({ opacity: element.opacity || '1' }) });

  sel.setBaseAndExtent(node, 6, node, 2);
  f.pdfKey('V', secondary);
  const ui = state._readerFlash;
  assert(ui, 'V opens Flash');
  assert.equal(ui.pdfWin, secondary);
  assert.equal(ui.input.placeholder, 'Type visible text');
  assert.equal(ui.status.textContent, '0 matches');
  assert.equal(state.mode, 'normal');
  assert(z._readerConsumesKey(state, 's', secondary));
  assert(!z._readerConsumesKey(state, 's', f.pdf));

  ui.input.value = 'matching';
  ui.input.emit('input');
  assert.equal(ui.badges.length, 1);
  assert.equal(ui.status.textContent, '1 match');
  f.pdfKey(ui.badges[0].label, secondary);
  assert(!state._readerFlash);
  assert.equal(state.mode, 'visual');
  assert.equal(sel.anchorNode, node);
  assert.equal(sel.anchorOffset, 7);
  assert.equal(sel.focusOffset, 15);
  assert.equal(sel.anchorOffset < sel.focusOffset, true);

  // Visual V re-opens Flash and moves only the active end.
  f.pdfKey('V', secondary);
  const repeat = state._readerFlash;
  assert(repeat, 'V extends in Visual mode');
  assert.equal(repeat.preview.className, 'zv-flash-selection-preview');
  assert('data-zv-flash-preview' in doc.documentElement.attrs);
  assert.equal(repeat.preview.children[0].className, 'zv-flash-selection-rect');
  assert.equal(repeat.preview.style['--zv-flash-text-layer-opacity'], textLayer.opacity);
  // Esc restores the selection the query interrupted.
  f.pdfKey('Escape', secondary);
  assert(!state._readerFlash);
  assert(!repeat.preview.isConnected);
  assert(!('data-zv-flash-preview' in doc.documentElement.attrs));
  assert.equal(state.mode, 'visual');
  assert.deepEqual([sel.anchorOffset, sel.focusOffset], [7, 15]);

  f.pdfKey('V', secondary);
  const extend = state._readerFlash;
  extend.input.value = 'after';
  extend.input.emit('input');
  assert.equal(extend.badges.length, 1);
  f.pdfKey(extend.badges[0].label, secondary);
  assert.equal(state.mode, 'visual');
  assert.equal(sel.anchorOffset, 7);
  assert.equal(sel.focusOffset, 21);
  assert.equal(state._flashSelection.anchor.start.offset, 7);

  // Leaving Visual mode drops the Flash range marker, so z/y act again.
  z._setMode(state, 'normal');
  assert.equal(state._flashSelection, null);

  // C places the caret at the start of the match instead of selecting it.
  f.pdfKey('C', secondary);
  const located = state._readerFlash;
  assert(located, 'C opens Flash');
  located.input.value = 'before';
  located.input.emit('input');
  assert.equal(located.badges.length, 1);
  f.pdfKey(located.badges[0].label, secondary);
  assert(!state._readerFlash);
  assert.equal(state.mode, 'cursor');
  assert.equal(sel.anchorNode, node);
  assert.equal(sel.anchorOffset, 0);
  assert.equal(sel.focusOffset, 0);
  f.pdfKey('Escape', secondary);
  assert.equal(state.mode, 'normal');
});

check('Flash Enter takes the nearest match and ignores the query mid-edit', () => {
  const f = fixture();
  const { secondary, state, z } = f;
  const doc = secondary.document;
  const rect = { left: 50, right: 135, top: 100, bottom: 110, width: 85, height: 10 };
  const node = { nodeType: 3, data: 'alpha beta gamma', length: 16, isConnected: true,
    ownerDocument: doc, parentElement: { closest: () => null } };
  const span = { firstChild: node, closest: () => null, getBoundingClientRect: () => rect };
  doc.createElement = tag => {
    const element = doc.createElementNS('', tag);
    element.style.setProperty = (property, value) => { element.style[property] = value; };
    return element;
  };
  doc.querySelectorAll = selector => selector === '.textLayer span' ? [span] : [];
  doc.createRange = () => ({
    setStart(node, offset) { this.startContainer = node; this.startOffset = offset; },
    setEnd(node, offset) { this.endContainer = node; this.endOffset = offset; },
    collapse() { this.setEnd(this.startContainer, this.startOffset); this.collapsed = true; },
    getBoundingClientRect: () => rect,
    getClientRects: () => [rect],
  });
  Object.assign(secondary, { innerWidth: 500, innerHeight: 500,
    PDFViewerApplication: { pdfViewer: { pagesCount: 1 } } });
  z._getScrollContainer = () => null;

  f.pdfKey('V', secondary);
  const ui = state._readerFlash;
  ui.input.value = 'a';
  ui.input.emit('input');
  assert.equal(ui.badges.length, 3);
  const enter = f.pdfKey('Enter', secondary);
  assert(enter.defaultPrevented);
  assert(!state._readerFlash);
  assert.equal(state.mode, 'visual');
  assert(secondary.getSelection().anchorOffset < secondary.getSelection().focusOffset);
});

check('shortcut reference follows current remaps, tombstones and leader notation', () => {
  const f = fixture();
  const raw = f.z._shortcutHelpRows();
  assert(raw.some(row => row.key === 'Space /' && row.action === 'showShortcutHelp'));
  assert(raw.some(row => row.scope === 'noteNormal' && row.key === ':'));
  f.values.set('bindings', JSON.stringify({
    'normal:gg': null, 'normal:gq': 'firstPage', 'normal: fh': null,
    'normal: f中': 'readerOutlinePick', 'main:t3': null,
  }));
  const rows = f.z._shortcutHelpRows();
  assert(!rows.some(row => row.scope === 'normal' && row.key === 'gg'));
  assert(rows.some(row => row.scope === 'normal' && row.key === 'gq'
    && row.action === 'firstPage' && row.custom));
  assert(!rows.some(row => row.key === 'Space fh'));
  assert(rows.some(row => row.key === 'Space f中' && row.action === 'readerOutlinePick'));
  const grouped = f.z._compactShortcutHelpRows(rows);
  assert(!grouped.some(row => row.action.includes('firstPage') && row.key.includes('gg')));
  assert(!grouped.some(row => row.action.includes('mainColoredTag1') && row.key.includes('t3')));
  const tags = grouped.find(row => row.action.includes('mainColoredTag1'));
  assert(!tags.key.includes('…'));
});

check('search matches key, action and mode without losing fixed command families', () => {
  const f = fixture();
  for (const key of ' /') f.mainKey(key);
  const ui = f.z._shortcutHelpForWindow(f.win);
  ui.input.value = 'Space 目录'; ui.input.emit('input');
  assert(ui.filtered.length > 0);
  assert(ui.filtered.every(row => row.key.includes('Space') && row.zh.includes('目录')));
  ui.input.value = 'scrollLeft'; ui.input.emit('input');
  assert(ui.filtered.some(row => row.key === 'j/k/H/L'));
  ui.categories.find(entry => entry.category === 'notes').button.emit('click');
  ui.input.value = 'iw'; ui.input.emit('input');
  assert(ui.filtered.some(row => row.scope === 'noteObjects'));
  ui.input.value = 'no such command xyz'; ui.input.emit('input');
  assert.equal(ui.filtered.length, 0);
  assert(f.z._shortcutHelpRows().some(row => row.key === 'm{a–z,0–9}'));
  f.values.set('bindings', JSON.stringify({ 'normal:m': 'mainNotesLayout' }));
  assert(!f.z._shortcutHelpRows().some(row => row.key === 'm{a–z,0–9}'));
});

check('compact groups preserve every effective command and alias', () => {
  const f = fixture();
  const raw = f.z._shortcutHelpRows(), grouped = f.z._compactShortcutHelpRows(raw);
  const id = row => [row.category, row.scope, row.key, row.action].join('\n');
  assert.deepEqual(Array.from(grouped.flatMap(row => row.members), id).sort(),
    Array.from(raw, id).sort());
  assert(grouped.length < raw.length);
  const normal = grouped.filter(row => row.scope === 'normal');
  assert.equal(normal.find(row => row.key === 'j/k/H/L').zh, '向下／上／左／右滚动');
  assert(normal.some(row => row.key === 'gg/G'));
  assert(normal.some(row => row.key === '*/#'));
  assert(normal.some(row => row.key === 'Ctrl+d/u'));
  assert(normal.some(row => row.key === 'Space ff/fb/fh'));
  assert(normal.find(row => row.action.includes('recolorBlue')).zh.includes('zl→页底'));
  assert(grouped.some(row => row.scope === 'main' && row.key === 't1…t9 / t0'));
  assert(grouped.every(row => row.members.every(member => member.scope === row.scope)));
  assert(grouped.every(row => !row.en.includes('undefined') && !row.zh.includes('undefined')));
});

check('colon opens a context palette with the ported reader features', () => {
  for (const source of ['main', 'pdf']) {
    const f = fixture();
    f[source + 'Key'](':');
    const ui = f.z._shortcutHelpForWindow(f.win);
    assert(ui, source);
    assert.equal(ui.palette, true);
    assert(ui.rows.some(row => row.action === 'showShortcutHelp'));
    f.helpKey('Escape');
    assert(!f.z._shortcutHelpForWindow(f.win));
  }
  const f = fixture();
  f.pdfKey(':');
  const ui = f.z._shortcutHelpForWindow(f.win);
  for (const action of ['followLink', 'readerCaptionPick', 'readerOutlinePick',
    'toggleReaderNotesSidebar', 'translateSelection', 'findNext', 'openSearch',
    'prevFigure', 'nextFigure', 'prevHeading', 'toggleReaderSpread']) {
    assert(ui.rows.some(row => row.action === action), action);
  }
  assert(!ui.rows.some(row => actionIsMainOnly(row.action)));
  function actionIsMainOnly(action) {
    return ['mainSearch', 'mainFocusSearch'].includes(action);
  }
});

check('palette filters by text and exact key, then Enter runs the selected action', () => {
  const f = fixture();
  const original = f.z._executeAction;
  const ran = [];
  f.z._executeAction = (action, reader, state, pdfWin, count) => {
    if (action === 'firstPage') { ran.push(action); return; }
    return original.call(f.z, action, reader, state, pdfWin, count);
  };
  f.values.set('bindings', JSON.stringify({ 'normal:gg': null, 'normal:gq': 'firstPage' }));
  f.pdfKey(':');
  let ui = f.queryPalette('gq');
  assert.equal(ui.filtered.length, 1);
  assert.equal(ui.filtered[0].action, 'firstPage');
  assert.equal(ui.filtered[0].key, 'gq');
  f.helpKey('Enter');
  assert.deepEqual(ran, ['firstPage']);
  assert(!f.z._shortcutHelpForWindow(f.win));
  f.pdfKey(':');
  ui = f.queryPalette('第一页');
  assert.equal(ui.filtered[0].action, 'firstPage');
  ui = f.queryPalette('firstPage');
  assert.equal(ui.filtered[0].action, 'firstPage');
});

check('the reader command palette toggles body selection without affecting another reader', () => {
  const f = fixture();
  const other = fixture();
  f.secondary.PDFViewerApplication = { pdfViewer: { pagesCount: 2 } };
  for (const enabled of [true, false]) {
    f.pdfKey(':', f.secondary);
    const ui = f.queryPalette('只选正文');
    assert.equal(ui.filtered[0]?.action, 'toggleReaderBodyText');
    f.helpKey('Enter');
    assert.equal(f.state._readerBodyText, enabled);
    assert(!other.state._readerBodyText);
  }
});

check('remapped library palette, Enter and no-result Enter stay safe', () => {
  const f = fixture();
  const original = f.z._executeMainAction;
  const ran = [];
  f.z._executeMainAction = (action, win, state, count, panel) => {
    if (action === 'mainFuzzyAll') { ran.push(action); return; }
    return original.call(f.z, action, win, state, count, panel);
  };
  f.mainKey(':');
  const ui = f.queryPalette('mainFuzzyAll');
  assert(ui.filtered[0].key.includes('Space ff'));
  f.helpKey('Enter');
  assert.deepEqual(ran, ['mainFuzzyAll']);
  f.values.set('bindings', JSON.stringify({ 'main::': null, 'main:;': 'openCommandPalette' }));
  f.mainKey(':');
  assert(!f.z._shortcutHelpForWindow(f.win));
  f.mainKey(';');
  const empty = f.queryPalette('no such command');
  assert.equal(empty.filtered.length, 0);
  f.helpKey('Enter');
  assert.equal(f.z._shortcutHelpForWindow(f.win), empty);
});

check('library palette keeps its panel and hands focus to native search', () => {
  const f = fixture();
  const collection = f.win.document.createElementNS('', 'div');
  collection.id = 'collection-tree';
  const input = f.win.document.createElementNS('', 'input');
  f.win.document.body.appendChild(collection);
  f.win.document.body.appendChild(input);
  f.z._mainOpenCollectionSearch = () => input.focus();
  collection.focus();
  f.mainKey(':');
  assert.equal(f.z._shortcutHelpForWindow(f.win).libraryPanel, 'collections');
  const ui = f.queryPalette('mainSearch');
  f.helpKey('Enter');
  assert.equal(f.win.document.activeElement, input);
  assert(!f.z._shortcutHelpForWindow(f.win));
});

check('note palette closes without touching note text or selection', () => {
  const f = fixture();
  f.noteKey(':');
  const ui = f.z._shortcutHelpForWindow(f.win);
  assert(ui.palette);
  assert.equal(ui.scope, 'noteNormal');
  assert(ui.rows.some(row => row.action === 'mainTabPick'));
  assert(!ui.rows.some(row => row.action === 'mainFuzzyCollection'));
  assert.equal(f.note.document.body.children.length, 1); // editor only
  assert(f.win.document.body.children.some(node => node.id === 'zv-shortcut-help'));
  f.helpKey('Escape');
  assert.equal(f.note.document.activeElement, f.editable);
  assert.equal(f.editable.selectionStart, 2);
  assert.equal(f.editable.selectionEnd, 7);
  assert.equal(f.editable.value, 'A note that must stay unchanged');
});

check('IME, modifiers and native text entry stay native while the dialog owns keys', () => {
  const f = fixture();
  for (const key of ' /') f.mainKey(key);
  const ui = f.z._shortcutHelpForWindow(f.win);
  for (const key of ['j', 'k', 'y', '/', '中', '[']) {
    const e = f.helpKey(key);
    assert.equal(e.defaultPrevented, undefined);
    assert.equal(e.stopped, true);
  }
  assert.equal(f.helpKey('Escape', { isComposing: true }).defaultPrevented, undefined);
  assert.equal(f.z._shortcutHelpForWindow(f.win), ui);
  ui.input.emit('compositionstart');
  f.helpKey('Escape');
  assert.equal(f.z._shortcutHelpForWindow(f.win), ui);
  ui.input.emit('compositionend');
  f.helpKey('j', { ctrlKey: true });
  assert.equal(ui.list.scrollTop, 60);
  f.helpKey('ArrowUp');
  assert.equal(ui.list.scrollTop, 0);
  f.helpKey('f', { ctrlKey: true });
  assert.equal(f.win.document.activeElement, ui.input);
  assert.equal(f.helpKey('Tab').defaultPrevented, undefined);
});

check('reader and note handlers route to the open dialog without touching content', () => {
  const f = fixture();
  for (const key of ' /') f.pdfKey(key);
  const ui = f.z._shortcutHelpForWindow(f.win);
  assert.equal(f.z._readerConsumesKey(f.state, 'r', f.pdf), true);
  for (const value of ['j', 'd', 'J', 'Enter', '/']) {
    const e = f.event(value, f.pdf.document.body);
    f.z._onKeyDown(e, f.reader, f.state, f.pdf);
    assert.equal(e.defaultPrevented, true);
    assert.equal(f.win.document.activeElement, ui.input);
  }
  const e = f.event('x', f.editable);
  f.z._onMainContextNoteKeyDown(e, f.win, f.main);
  assert.equal(e.defaultPrevented, true);
  assert.equal(f.editable.value, 'A note that must stay unchanged');
  assert.equal(f.searches(), 0);
});

check('removal, tab changes and replaced panes close without restoring stale focus', () => {
  for (const change of ['tab', 'pane', 'deactivate']) {
    const f = fixture();
    f.pdfKey(' '); f.pdfKey('/');
    const source = f.pdf;
    const before = source.focusCount;
    if (change === 'tab') f.win.Zotero_Tabs.selectedID = 'another';
    if (change === 'pane') f.reader._internalReader._primaryView = null;
    if (change === 'deactivate') f.win.emit('deactivate');
    else f.z._syncShortcutHelp(f.state);
    assert.equal(f.state._shortcutHelp, null, change);
    assert.equal(source.focusCount, before, change);
    assert.equal(f.timers.size, 0, change);
  }
});

check('legacy Space / search binding migrates once without touching other overrides', () => {
  const f = fixture();
  f.values.set('bindings', JSON.stringify({ 'main: /': 'mainFocusSearch', 'normal:j': null }));
  f.z._migrateShortcutHelpBinding();
  const saved = JSON.parse(f.values.get('bindings'));
  assert.equal(saved['main: /'], undefined);
  assert.equal(saved['normal:j'], null);
  assert.equal(f.z.getBindings()['main: /'], 'showShortcutHelp');
  f.values.set('bindings', JSON.stringify({ 'main: /': 'mainFocusSearch' }));
  f.z._migrateShortcutHelpBinding();
  assert.equal(f.z.getBindings()['main: /'], 'mainFocusSearch');
  const custom = fixture();
  custom.values.set('bindings', JSON.stringify({ 'main: /': 'mainNotesLayout' }));
  custom.z._migrateShortcutHelpBinding();
  assert.equal(custom.z.getBindings()['main: /'], 'mainNotesLayout');
});

check('labels cover every built-in action in English and Chinese', () => {
  const f = fixture();
  const labels = f.z.HELP_LABELS;
  const actions = new Set(Object.values(f.z.DEFAULT_BINDINGS));
  for (const action of ['showShortcutHelp', 'openCommandPalette', 'translateSelection',
    'readerCaptionPick', 'readerOutlinePick', 'toggleReaderNotesSidebar', 'mainSearch']) {
    actions.add(action);
  }
  for (const action of actions) {
    assert(labels.en[action], 'en ' + action);
    assert(labels['zh-CN'][action], 'zh ' + action);
  }
});

console.log('Shortcut help checks passed: ' + passed);
