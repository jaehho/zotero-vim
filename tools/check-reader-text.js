/* global require, __dirname, console */
// Reader text motions, objects, word search, repeat and progress are DOM-light.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const context = vm.createContext({
  Zotero: { debug() {} },
  Components: { utils: { cloneInto: value => value }, interfaces: {} },
  Services: { prefs: { getPrefType: () => 0 } },
  setTimeout: () => 1,
  clearTimeout() {},
});
for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimLinks.js', 'zoteroVimFlash.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
}
const z = context.ZoteroVim;
const realUpdateIndicator = z._updateIndicator;

function text(data) {
  const parentElement = { closest: () => ({}), contains: node => node === parentElement };
  const node = { nodeType: 3, data, length: data.length, isConnected: true, parentElement };
  parentElement.firstChild = node;
  return node;
}

let pass = 0;
function check(label, fn) { fn(); pass++; console.log('  ok  ' + label); }

check('Cursor f/F/t/T stays on the current line and respects counts', () => {
  const node = text('abc xyc xzc');
  for (const [motion, char, count, focus, expected] of [
    ['f', 'c', 2, 0, 6], ['t', 'c', 2, 0, 5],
    ['F', 'x', 2, 9, 4], ['T', 'x', 1, 9, 9],
  ]) {
    const target = z._cursorFindTarget([node], node, focus, motion, char, count);
    assert.equal(target.node, node);
    assert.equal(target.offset, expected);
  }
  assert.equal(z._cursorFindTarget([node], node, 0, 'f', 'q', 1), null);
});

check('character finds map targets across adjacent PDF text spans', () => {
  const first = text('abc ');
  const second = text('xyz');
  const target = z._cursorFindTarget([first, second], first, 1, 'f', 'y', 1);
  assert.equal(target.node, second);
  assert.equal(target.offset, 1);
});

function rect(left, right, top = 0) {
  return { left, right, top, bottom: top + 10, width: right - left, height: 10 };
}

check('Flash maps ligatures, partial phrases, combining marks and punctuation to DOM offsets', () => {
  const nodes = [text('ﬂow'), text('matching, banana e'), text('\u0301lan')];
  const index = z._buildFlashIndex(nodes.map((node, i) => ({ node,
    rect: [rect(0, 12), rect(18, 100), rect(100, 121)][i], pageIdx: 0, colIdx: 0 })));
  const verify = (query, startNode, startOffset, endNode, endOffset) => {
    const matches = Array.from(z._flashMatches(index, query));
    assert.equal(matches.length, 1, query);
    assert.equal(matches[0].start.node, startNode);
    assert.equal(matches[0].start.offset, startOffset);
    assert.equal(matches[0].end.node, endNode);
    assert.equal(matches[0].end.offset, endOffset);
  };
  verify('f', nodes[0], 0, nodes[0], 3);
  verify('ow mat', nodes[0], 0, nodes[1], 8);
  verify(',', nodes[1], 8, nodes[1], 9);
  verify('ana', nodes[1], 10, nodes[1], 16);
  verify('é', nodes[1], 17, nodes[2], 4);
  assert.equal(Array.from(z._flashMatches(index, 'Matching')).length, 0);
});

check('Flash skips invisible PDF format characters and blank word segments', () => {
  const soft = text('co\u00ADoperate');
  const marks = text('\u200B \u200Fnext');
  const index = z._buildFlashIndex([
    { node: soft, rect: rect(0, 60), pageIdx: 0, colIdx: 0 },
    { node: marks, rect: rect(66, 120), pageIdx: 0, colIdx: 0 },
  ]);
  assert(!index.text.includes('\u00AD'));
  assert(index.text.startsWith('cooperate'));
  const matches = Array.from(z._flashMatches(index, 'next'));
  assert.equal(matches.length, 1);
  assert.equal(matches[0].start.node, marks);
  assert.equal(matches[0].start.offset, 3);
});

check('Flash labels reserve every raw continuation and stay prefix-free', () => {
  const index = z._buildFlashIndex([{ node: text('banana boats') }]);
  const continuations = new Set();
  assert.equal(Array.from(z._flashMatches(index, 'a', continuations)).length, 2);
  assert.deepEqual([...continuations].sort(),
    [z._hintKey('n'), z._hintKey('t')].sort());
  continuations.clear();
  Array.from(z._flashMatches(index, 'banana ', continuations));
  assert.deepEqual([...continuations], [z._hintKey('b')]);
  const alphabet = z._hintAlphabet();
  const excluded = new Set([...alphabet].slice(1));
  const labels = z._flashLabels(48, excluded);
  assert.equal(new Set(labels).size, 48);
  assert(labels.every(label => label.startsWith(alphabet[0]) && label.length === 3));
});

check('Flash visual endpoints keep the anchoring word whole', () => {
  const word = text('anchor');
  const before = text('before ');
  const after = text(' after');
  const nodes = [before, word, after];
  for (const [i, node] of nodes.entries()) {
    node.compareDocumentPosition = other => {
      const j = nodes.indexOf(other);
      return i < j ? 4 : 2;
    };
  }
  const anchor = { start: { node: word, offset: 0 }, end: { node: word, offset: 6 } };
  const forward = z._flashVisualEndpoints(anchor,
    { start: { node: after, offset: 1 }, end: { node: after, offset: 6 } });
  assert.equal(forward.anchor.node, word);
  assert.equal(forward.anchor.offset, 0);
  assert.equal(forward.focus.node, after);
  assert.equal(forward.focus.offset, 6);
  const backward = z._flashVisualEndpoints(anchor,
    { start: { node: before, offset: 0 }, end: { node: before, offset: 6 } });
  assert.equal(backward.anchor.node, word);
  assert.equal(backward.anchor.offset, 6);
  assert.equal(backward.focus.node, before);
  assert.equal(backward.focus.offset, 0);
  const toEnd = z._flashVisualEndpoints(anchor,
    { start: { node: word, offset: 2 }, end: { node: word, offset: 4 } });
  assert.equal(toEnd.focus.node, word);
  assert.equal(toEnd.focus.offset, 6);
});

check('reader word lookup supports Unicode letters, marks, digits and underscore', () => {
  const node = text('one 中文_test42 three');
  const range = z._readerWordRange([node], node, 7);
  assert.equal(range.text, '中文_test42');
  assert.equal(range.start, 4);
  assert.equal(range.end, 13);
});

check('Visual inner objects select words, quotes and nested bracket pairs', () => {
  const quoted = text('before "alpha beta" after');
  let range = z._readerTextObjectRange([quoted], quoted, 10, '"');
  assert.equal(range.snapshot.text.slice(range.start, range.end), 'alpha beta');

  const nested = text('x (one (two) three) y');
  range = z._readerTextObjectRange([nested], nested, 9, '(');
  assert.equal(range.snapshot.text.slice(range.start, range.end), 'two');

  const word = z._readerTextObjectRange([quoted], quoted, 9, 'word');
  assert.equal(word.snapshot.text.slice(word.start, word.end), 'alpha');
});

check('Cursor find consumes one literal argument and carries the count', () => {
  z._nativeEditableFocused = () => false;
  z._smoothHoldSpecForEvent = () => null;
  z._updateIndicator = () => {};
  let found = null;
  z._cursorFindChar = (_state, _win, motion, char, count) => {
    found = { motion, char, count };
  };
  const state = { mode: 'cursor', keyBuffer: '', countBuffer: '', cursorFindPending: null };
  const pdfWin = {};
  const reader = {};
  state.executeAction = (action, count) => z._executeAction(action, reader, state, pdfWin, count);
  const key = (value) => {
    const event = { key: value, preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; } };
    z._onKeyDown(event, reader, state, pdfWin);
    return event;
  };
  key('2'); key('f');
  assert.equal(state.cursorFindPending.motion, 'f');
  assert.equal(state.cursorFindPending.count, 2);
  key('f');
  assert.equal(state.cursorFindPending.motion, 'f');
  assert.equal(key('x').prevented, true);
  assert.deepEqual(found, { motion: 'f', char: 'x', count: 2 });
  key('F');
  assert.equal(z._readerConsumesKey(state, 'r'), true);
  key('Escape');
  assert.equal(state.cursorFindPending, null);
});

check('Cursor find takes priority while start-position hints are still open', () => {
  z._nativeEditableFocused = () => false;
  z._smoothHoldSpecForEvent = () => null;
  z._updateIndicator = () => {};
  z._clearVisualHints = state => { state.hintMode = false; };
  z._placeCursorNearViewportCenter = () => true;
  const state = { mode: 'cursor', keyBuffer: '', countBuffer: '', hintMode: true,
    hintTargetMode: 'cursor', hintStage: 'coarse', cursorFindPending: null };
  state.executeAction = (action, count) => z._executeAction(action, {}, state, {}, count);
  z._onKeyDown({ key: 't', preventDefault() {}, stopImmediatePropagation() {} }, {}, state, {});
  assert.equal(state.hintMode, false);
  assert.equal(state.cursorFindPending.motion, 't');
  assert.equal(z._hintLabelList(40, null, 'ft').some(label => /[ft]/.test(label)), false);
  assert.ok(z._hintLabelList(40, null, '').every(l => l === l.toLowerCase()),
    'hint labels must be lowercase');
});

check('character find falls back to the caret text node outside the visible-line index', () => {
  const originalVisibleLines = z._cursorVisibleLines;
  z._cursorVisibleLines = () => ({ lines: [] });
  const node = text('fallback target');
  assert.deepEqual(Array.from(z._cursorLineTextNodes({}, node)), [node]);
  z._cursorVisibleLines = originalVisibleLines;
});

check('viw leaves hint picking and resolves as a Visual text object', () => {
  z._nativeEditableFocused = () => false;
  z._smoothHoldSpecForEvent = () => null;
  z._clearVisualHints = state => { state.hintMode = false; };
  z._placeCursorNearViewportCenter = () => true;
  z._updateIndicator = () => {};
  const actions = [];
  const state = { mode: 'visual', keyBuffer: '', countBuffer: '', hintMode: true,
    hintTargetMode: 'visual', hintStage: 'coarse' };
  state.executeAction = action => actions.push(action);
  const key = (value) => z._onKeyDown({ key: value, preventDefault() {},
    stopImmediatePropagation() {} }, {}, state, {});
  key('i');
  assert.equal(state.hintMode, false);
  assert.equal(state.keyBuffer, 'i');
  key('w');
  assert.deepEqual(actions, ['visualInnerWord']);
  assert.equal(z._hintLabelList(40, null, 'i').some(label => label.includes('i')), false);
});

check('dot repeats only the last annotation-changing reader action', () => {
  z._handleReaderSidebarAction = () => false;
  const calls = [];
  z._annotateSelection = (_state, _reader, _win, type, color) => calls.push(color);
  const state = { mode: 'visual', lastReaderChange: null,
    selectionParams: { annotation: {} } };
  const reader = {};
  const pdfWin = { document: {} };
  z._executeAction('highlightRed', reader, state, pdfWin, 3);
  z._executeAction('repeatLastChange', reader, state, pdfWin);
  assert.deepEqual(calls, [z.COLORS.red, z.COLORS.red]);
  assert.equal(state.lastReaderChange.action, 'highlightRed');
  assert.equal(state.lastReaderChange.count, 3);

  state.selectionParams = null;
  pdfWin.getSelection = () => ({ isCollapsed: true, toString: () => '' });
  z._lastSelectionParams = null;
  z._executeAction('highlightBlue', reader, state, pdfWin);
  assert.equal(state.lastReaderChange.action, 'highlightRed');
});

check('word search normalizes text and starts backward search after filling the popup', () => {
  const originalSetTimeout = context.setTimeout;
  context.setTimeout = fn => { fn(); return 1; };
  let popupOptions = null;
  let previousCalls = 0;
  const input = {
    value: '',
    dispatchEvent(event) { this.event = event; },
  };
  const readerWin = {
    document: { querySelector: () => input },
    Event: function Event(type, options) { this.type = type; this.bubbles = options.bubbles; },
  };
  const reader = {
    _iframeWindow: readerWin,
    _internalReader: {
      toggleFindPopup(options) { popupOptions = options; },
      findPrevious() { previousCalls++; },
    },
  };
  assert.equal(z._searchReaderText({}, reader, {}, '  alpha\n  beta  ', true), true);
  assert.equal(popupOptions.open, true);
  assert.equal(input.value, 'alpha beta');
  assert.equal(input.event.type, 'input');
  assert.equal(input.event.bubbles, true);
  assert.equal(previousCalls, 1);
  context.setTimeout = originalSetTimeout;
});

check('page progress is compact and supports off, transient and always modes', () => {
  z._updateIndicator = realUpdateIndicator;
  const indicatorEl = { style: {}, textContent: '' };
  const state = { mode: 'normal', keyBuffer: '', countBuffer: '', indicatorEl,
    _progressVisible: false, activePdfWin: { PDFViewerApplication: {
      pdfViewer: { currentPageNumber: 12 }, pdfDocument: { numPages: 34 },
    } } };
  assert.equal(z._readerProgressText(state), '12/34 · 35%');
  z.getReaderProgressMode = () => 'off';
  z._updateIndicator(state);
  assert.equal(indicatorEl.style.display, 'none');
  z.getReaderProgressMode = () => 'transient';
  state.mode = 'cursor';
  z._updateIndicator(state);
  assert.equal(indicatorEl.textContent.includes('12/34'), false);
  state._progressVisible = true;
  state.mode = 'normal';
  z._updateIndicator(state);
  assert.equal(indicatorEl.textContent, '12/34 · 35%');
  assert.equal(indicatorEl.style.fontWeight, 'normal');
  z.getReaderProgressMode = () => 'always';
  state._progressVisible = false;
  z._updateIndicator(state);
  assert.equal(indicatorEl.style.display, 'block');
});

check('Visual mode indicator keeps selection size and action reminders', () => {
  z._updateIndicator = realUpdateIndicator;
  z.getReaderProgressMode = () => 'off';
  const realGetBindings = z.getBindings;
  const indicatorEl = { style: {}, textContent: '' };
  let text = 'hello world';
  const pdfWin = { getSelection: () => ({ isCollapsed: false, toString: () => text }) };
  const state = { mode: 'visual', keyBuffer: '', countBuffer: '', indicatorEl,
    pdfWin, activePdfWin: pdfWin, _progressVisible: false };
  z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent,
    /^-- VISUAL -- {2}· {2}11 chars · y Copy · i Comment · z Annotate · t Translate$/);
  assert.equal(state.indicatorEl.style.display, 'block');
  assert.equal(state._statusActive, undefined,
    'persistent details never take over the transient status');

  // A pending key still shows its buffer and omits the action reminders.
  z._updateIndicator(state, 'z');
  assert.match(state.indicatorEl.textContent, /11 chars/);
  assert.match(state.indicatorEl.textContent, /  z/);
  assert.doesNotMatch(state.indicatorEl.textContent, /Copy|Comment|Annotate|Translate/);

  text = 'one';
  z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent, /3 chars · y Copy/);
  text = 'x';
  z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent, /1 char · y Copy/);
  text = '';
  z._updateIndicator(state);
  assert.doesNotMatch(state.indicatorEl.textContent, /Copy/);

  // Remapped actions follow the binding table; unavailable ones are omitted.
  z.getBindings = () => ({ 'visual:y': 'copySelection', 'visual:i': 'addNote' });
  text = 'two words';
  z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent, /9 chars · y Copy · i Comment$/);
  z.getBindings = () => ({ 'visual:c': 'copySelection' });
  z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent, /9 chars · c Copy$/);
  z.getBindings = realGetBindings;
});

check('active PDF pane in Visual mode refreshes the indicator', () => {
  z._updateIndicator = realUpdateIndicator;
  z.getReaderProgressMode = () => 'off';
  const indicatorEl = { style: {}, textContent: '' };
  const first = { getSelection: () => ({ isCollapsed: false, toString: () => 'left pane' }) };
  const second = { getSelection: () => ({ isCollapsed: false, toString: () => 'right pane!' }) };
  const state = { mode: 'visual', keyBuffer: '', countBuffer: '', indicatorEl,
    pdfWin: first, activePdfWin: first, _progressVisible: false };
  z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent, /9 chars · y Copy/);
  // The same path the focus cue uses when the pane changes.
  const changedPane = state.activePdfWin !== second;
  state.activePdfWin = second;
  if (changedPane && state.mode === 'visual' && !state._statusActive) z._updateIndicator(state);
  assert.match(state.indicatorEl.textContent, /11 chars · y Copy/);
});

check('typing while the comment overlay is open is never Normal mode', () => {
  z._nativeEditableFocused = () => false;
  z._smoothHoldSpecForEvent = () => null;
  z._updateIndicator = () => {};
  const actions = [];
  const overlayInput = { isConnected: true, tagName: 'TEXTAREA' };
  const state = {
    mode: 'normal',                       // drifted mode must not matter
    keyBuffer: '', countBuffer: '',
    _commentOverlayInput: overlayInput,
    pdfWin: {},
  };
  state.executeAction = (action) => actions.push(action);
  z._onKeyDown({
    key: 'v',
    target: overlayInput,
    preventDefault() {},
    stopImmediatePropagation() {},
  }, {}, state, {});
  assert.equal(actions.includes('enterVisual'), false,
    'v must not enter Visual while the overlay is open');
});

check('text selection detection (native highlight)', () => {
  assert.equal(z._hasTextSelection({
    getSelection: () => ({ isCollapsed: false, rangeCount: 1 }),
  }), true);
  assert.equal(z._hasTextSelection({
    getSelection: () => ({ isCollapsed: true, rangeCount: 1 }),
  }), false);
  assert.equal(z._hasTextSelection({}), false);
  assert.equal(z._hasTextSelection(null), false);
});

check('selecting a new annotation keeps the viewport where it was', () => {
  const container = { scrollTop: 123, scrollLeft: 7 };
  let args = null;
  const reader = {
    _iframeWindow: { document: {} },
    _internalReader: {
      _state: { annotations: [{ id: 'KEY' }] },
      _lastView: { _iframeWindow: { document: { getElementById: () => container } } },
      setSelectedAnnotations(...all) {
        args = all;
        // Simulate the reader navigating to (centring) the annotation.
        container.scrollTop = 999;
        container.scrollLeft = 999;
      },
    },
  };
  assert.equal(z._selectAnnotationQuietly(reader, 'KEY'), true);
  assert.equal(args[0].join(','), 'KEY');
  assert.equal(args.length, 1,
    'no triggeredFromView flag: it focuses the sidebar comment field');
  assert.equal(container.scrollTop, 123, 'scroll position restored');
  assert.equal(container.scrollLeft, 7);

  // Readers without setSelectedAnnotations: state-only fallback.
  const updates = [];
  const legacy = {
    _iframeWindow: {},
    _internalReader: { _updateState(state) { updates.push(state); } },
  };
  assert.equal(z._selectAnnotationQuietly(legacy, 'K2'), true);
  assert.equal(updates[0].selectedAnnotationIDs.join(','), 'K2');

  assert.equal(z._selectAnnotationQuietly({}, 'X'), false);
  assert.equal(z._selectAnnotationQuietly(null, 'X'), false);
});

check('PDF find options toggle with Ctrl+j/k/l and return focus after Enter', () => {
  const handlers = {};
  const hints = [];
  const clicks = { 'highlight-all': 0, 'case-sensitive': 0, 'entire-word': 0 };
  const optionsSelector = '.row.options input[type="checkbox"]';
  const close = { clicks: 0, click() { this.clicks++; } };
  let inputFocused = 0;
  let pdfFocused = 0;
  const pdfWin = { focus() { pdfFocused++; } };
  const popup = {};
  const optionFor = id => ({
    children: [],
    appendChild(child) { this.children.push(child); if (child.className === 'zv-find-option-key') hints.push(child); },
    querySelector(sel) {
      return sel === '.zv-find-option-key'
        ? this.children.find(child => child.className === 'zv-find-option-key') || null
        : null;
    },
    closest(sel) { return sel === '.find-popup' ? popup : null; },
  });
  const options = {};
  const boxes = {};
  for (const id of Object.keys(clicks)) {
    options[id] = optionFor(id);
    boxes[id] = {
      tagName: 'INPUT',
      closest(sel) {
        if (sel === '.option') return options[id];
        return sel === '.find-popup' ? popup : null;
      },
      matches(sel) { return sel === optionsSelector; },
      click() { clicks[id]++; },
    };
  }
  const input = {
    tagName: 'INPUT',
    focused: 0,
    closest(sel) { return sel === '.find-popup' ? popup : null; },
    matches() { return false; },
    focus() { inputFocused++; },
  };
  popup.querySelector = sel => {
    const match = /#([\w-]+)$/.exec(sel);
    if (match) return boxes[match[1]] || null;
    if (sel === 'input[type="text"]') return input;
    if (sel === 'button.close') return close;
    return null;
  };
  popup.closest = () => null;
  const doc = {
    activeElement: input,
    head: { appendChild() {} },
    documentElement: { appendChild() {} },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), className: '', textContent: '', remove() {} };
    },
    addEventListener(type, fn) { handlers[type] = fn; },
    removeEventListener(type, fn) { if (handlers[type] === fn) delete handlers[type]; },
    querySelectorAll() { return hints; },
    hasFocus() { return true; },
  };
  const state = { reader: { _iframeWindow: { document: doc }, _internalReader: {
    _primaryView: { _iframeWindow: pdfWin },
  } } };
  const detach = z._attachReaderFindShortcuts(state, {});

  assert.equal(hints.length, 3, 'each option gets its keyboard hint');
  assert.deepEqual(hints.map(hint => hint.textContent), ['Ctrl+j', 'Ctrl+k', 'Ctrl+l']);

  const press = (key, extra = {}) => {
    const event = {
      key, ctrlKey: true, altKey: false, metaKey: false, shiftKey: false,
      preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; },
      ...extra,
    };
    handlers.keydown(event);
    return event;
  };
  assert.equal(press('j').stopped, true);
  assert.equal(press('k').stopped, true);
  assert.equal(press('l').stopped, true);
  assert.deepEqual(clicks, { 'highlight-all': 1, 'case-sensitive': 1, 'entire-word': 1 });

  // Gecko may report a control character for Ctrl+J; fall back to event.code.
  const controlJ = press('\n', { code: 'KeyJ' });
  assert.equal(controlJ.prevented, true);
  assert.equal(clicks['highlight-all'], 2);

  // Repeats are consumed without toggling twice.
  const repeat = press('j', { repeat: true });
  assert.equal(repeat.stopped, true);
  assert.equal(clicks['highlight-all'], 2);

  // Escape on a focused option closes the popup and returns to the PDF.
  doc.activeElement = boxes['highlight-all'];
  const escape = {
    key: 'Escape', preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
  };
  handlers.keydown(escape);
  assert.equal(escape.prevented, true);
  assert.equal(close.clicks, 1);
  assert.equal(pdfFocused, 1);

  // Enter in the query hands focus back to the PDF after Zotero's search.
  const originalSetTimeout = context.setTimeout;
  context.setTimeout = fn => { fn(); return 1; };
  doc.activeElement = input;
  handlers.keydown({ key: 'Enter', preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(pdfFocused, 2);
  assert.equal(inputFocused, 0);
  context.setTimeout = originalSetTimeout;

  // Ctrl+j outside the find popup stays untouched.
  doc.activeElement = { closest: () => null };
  const outside = press('j');
  assert.equal(outside.prevented, undefined);
  assert.equal(outside.stopped, undefined);
  assert.equal(clicks['highlight-all'], 2);

  detach();
  assert.equal(hints.every(hint => hint.removed === true || hint.remove), true);
});

async function checkAnnotationStyleSelection() {
  const mark = { key: 'MARK', annotationType: 'highlight', annotationColor: z.COLORS.yellow,
    annotationText: 'Some  text\nnext', annotationComment: 'Keep me',
    annotationPosition: '{"pageIndex":0}' };
  const box = { key: 'BOX', annotationType: 'text', annotationColor: z.COLORS.red,
    annotationComment: 'Line one\nLine two' };
  const note = { key: 'NOTE', annotationType: 'note', annotationComment: 'A note\n  Indented' };
  const saved = [];
  for (const item of [mark, box, note]) {
    item.save = async () => saved.push([item.key, item.annotationType, item.annotationColor]);
  }
  const native = { selectedAnnotationIDs: ['MARK'],
    annotations: [mark, box, note].map(({ key }) => ({ id: key })) };
  const reader = { itemID: 11, _internalReader: { _state: native },
    _iframeWindow: {}, setAnnotations: async () => {} };
  const state = { mode: 'normal', lastAnnotationKey: null };
  const copied = [];
  const { Items, DB } = context.Zotero;
  const { classes, interfaces } = context.Components;
  context.Components.classes = { '@mozilla.org/widget/clipboardhelper;1': {
    getService: () => ({ copyString: text => copied.push(text) }),
  } };
  context.Components.interfaces = {};
  context.Zotero.Items = { get: () => ({ getAnnotations: () => [mark, box, note] }) };
  context.Zotero.DB = { executeTransaction: async fn => fn() };
  try {
    await z._executeAction('highlightYellow', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'highlight', z.COLORS.yellow]);
    await z._executeAction('underlineYellow', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'underline', z.COLORS.yellow]);
    await z._executeAction('highlightYellow', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'highlight', z.COLORS.yellow]);
    await z._executeAction('underlineMagenta', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'underline', z.COLORS.magenta]);
    assert.equal(mark.annotationComment, 'Keep me');
    assert.equal(state.lastReaderChange.action, 'underlineMagenta');
    await z._executeAction('highlightGray', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'highlight', z.COLORS.gray]);
    await z._executeAction('restyleUnderline', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'underline', z.COLORS.gray]);
    await z._executeAction('restyleHighlight', reader, state, {});
    assert.deepEqual(saved.at(-1), ['MARK', 'highlight', z.COLORS.gray]);

    native.selectedAnnotationIDs = ['BOX'];
    await z._executeAction('highlightOrange', reader, state, {});
    await z._executeAction('underlineOrange', reader, state, {});
    assert.deepEqual(saved.at(-1), ['BOX', 'text', z.COLORS.orange]);
    assert.equal(saved.length, 9);
    await z._executeAction('recolorBlack', reader, state, {});
    assert.deepEqual(saved.at(-1), ['BOX', 'text', '#000000']);

    z._yankAnnotation(state, reader);
    z._yankAnnotationComment(state, reader);
    native.selectedAnnotationIDs = ['NOTE'];
    z._yankAnnotation(state, reader);
    native.selectedAnnotationIDs = ['MARK'];
    z._yankAnnotation(state, reader);
    assert.deepEqual(copied, [
      'Line one\nLine two', 'Line one Line two', 'A note\n  Indented', 'Some text next',
    ]);

    // Not a text annotation: black is a no-op.
    native.selectedAnnotationIDs = ['MARK'];
    await z._executeAction('recolorBlack', reader, state, {});
    // Empty native selection and no jump key: nothing to restyle.
    native.selectedAnnotationIDs = [];
    await z._executeAction('highlightGray', reader, state, {});
    // Multiple native selections are ambiguous.
    native.selectedAnnotationIDs = ['MARK', 'BOX'];
    await z._executeAction('highlightGray', reader, state, {});
    native.selectedAnnotationIDs = ['MARK'];
    mark.annotationIsExternal = true;
    await z._executeAction('highlightOrange', reader, state, {});
    assert.equal(saved.length, 10);

    // With no annotation selected, y/yy keep the original parent fallbacks.
    let citations = 0, citekeys = 0;
    const citation = z._yankParentCitation, citekey = z._yankParentCitekey;
    z._yankParentCitation = () => { citations++; };
    z._yankParentCitekey = () => { citekeys++; };
    native.selectedAnnotationIDs = [];
    z._yankAnnotation(state, reader);
    z._yankAnnotationComment(state, reader);
    z._yankParentCitation = citation;
    z._yankParentCitekey = citekey;
    assert.deepEqual([citations, citekeys], [1, 1]);
  } finally {
    Object.assign(context.Components, { classes, interfaces });
    Object.assign(context.Zotero, { Items, DB });
  }
}

async function checkAnnotationTypeRepaint() {
  const saved = [], paints = [], thumbnails = [], clones = [];
  let published = null;
  const item = { key: 'MARK', annotationType: 'highlight', annotationColor: z.COLORS.yellow,
    annotationPosition: JSON.stringify({ pageIndex: 3, rects: [[1, 2, 3, 4]],
      nextPageRects: [[5, 6, 7, 8]] }), save: async () => saved.push(item.annotationType) };
  const view = name => ({ _iframeWindow: { name },
    _render: pages => {
      assert.equal(published, item.annotationType, 'publish the committed type before painting');
      paints.push([name, Array.from(pages), published]);
    },
    _pdfThumbnails: { render: (pages, onlyRendered) => {
      assert.equal(onlyRendered, true);
      thumbnails.push([name, Array.from(pages)]);
    } },
  });
  const primary = view('primary'), secondary = view('secondary'), another = view('another');
  const reader = { itemID: 11, _iframeWindow: { name: 'reader' }, _internalReader: {
    _primaryView: primary, _secondaryView: secondary,
    _getActiveView: isPrimary => isPrimary ? primary : secondary,
  }, setAnnotations: async items => { published = items[0].annotationType; } };
  const secondReader = { ...reader, _iframeWindow: { name: 'another-reader' },
    _internalReader: { _primaryView: another } };
  const { DB } = context.Zotero;
  const { cloneInto } = context.Components.utils;
  const state = {};
  context.Zotero.DB = { executeTransaction: async fn => fn() };
  context.Components.utils.cloneInto = (pages, win) => {
    clones.push(win.name);
    return Array.from(pages);
  };
  z._readerState.set('repaint-other', { reader: secondReader });
  z._readerState.set('repaint-unrelated', { reader: { itemID: 12,
    setAnnotations() { throw Error('unrelated attachment'); } } });
  try {
    await z._styleAnnotation(state, reader, item, z.COLORS.yellow, 'underline');
    assert.deepEqual(saved, ['underline']);
    assert.deepEqual(paints, [
      ['primary', [3, 4], 'underline'], ['secondary', [3, 4], 'underline'],
      ['another', [3, 4], 'underline'],
    ]);
    assert.deepEqual(clones, ['reader', 'another-reader']);
    assert.equal(thumbnails.length, 3);

    await z._styleAnnotation(state, reader, item, z.COLORS.orange, 'underline');
    assert.equal(paints.length, 3, 'colour-only changes use Zotero notification rendering');
    await z._styleAnnotation(state, reader, item, z.COLORS.orange, 'highlight');
    assert.deepEqual(paints.slice(3), [
      ['primary', [3, 4], 'highlight'], ['secondary', [3, 4], 'highlight'],
      ['another', [3, 4], 'highlight'],
    ]);

    context.Zotero.DB.executeTransaction = async () => { throw Error('failed save'); };
    await z._styleAnnotation(state, reader, item, z.COLORS.orange, 'underline');
    assert.equal(paints.length, 6, 'failed writes must not publish or repaint');
  } finally {
    context.Zotero.DB = DB;
    context.Components.utils.cloneInto = cloneInto;
    z._readerState.delete('repaint-other');
    z._readerState.delete('repaint-unrelated');
  }
}

function pdfTextFixture() {
  let reads = 0;
  const pages = [], layers = [], all = [];
  const getPart = (node, start, end) => {
    const r = node.parentElement.getBoundingClientRect();
    const left = r.left + start * r.width / node.length;
    const right = r.left + end * r.width / node.length;
    return { ...r, left, right, width: right - left };
  };
  class Observer {
    constructor(callback) { this.callback = callback; }
    observe(layer) { layer.redraw = this.callback; }
    disconnect() {}
    takeRecords() { return []; }
  }
  const doc = {
    body: { appendChild() {} },
    createElement: () => ({ style: {}, setAttribute() {} }),
    querySelectorAll(selector) {
      if (selector === '.textLayer') return layers;
      if (selector === '.textLayer span') return layers.flatMap(layer => layer.spans);
      return [];
    },
    createRange() {
      return {
        commonAncestorContainer: doc,
        setStart(node, offset) { this.startContainer = node; this.startOffset = offset; },
        setEnd(node, offset) { this.endContainer = node; this.endOffset = offset; },
        collapse() { this.setEnd(this.startContainer, this.startOffset); },
        intersectsNode(node) {
          return node.domIndex >= this.startContainer.domIndex
            && node.domIndex <= this.endContainer.domIndex;
        },
        getClientRects() {
          return all.filter(node => this.intersectsNode(node)).map(node => getPart(node,
            node === this.startContainer ? this.startOffset : 0,
            node === this.endContainer ? this.endOffset : node.length));
        },
        toString() {
          return all.filter(node => this.intersectsNode(node)).map(node => node.data.slice(
            node === this.startContainer ? this.startOffset : 0,
            node === this.endContainer ? this.endOffset : node.length)).join(' ');
        },
      };
    },
    createTreeWalker() {
      let i = 0;
      return { nextNode: () => all[i++] };
    },
  };
  const selection = {
    ranges: [],
    get rangeCount() { return this.ranges.length; },
    get isCollapsed() {
      return !this.rangeCount || this.anchorNode === this.focusNode
        && this.anchorOffset === this.focusOffset;
    },
    getRangeAt(i) { return this.ranges[i]; },
    removeAllRanges() {
      this.ranges = []; this.anchorNode = this.focusNode = null;
    },
    addRange(range) {
      // Gecko's DOM focus need not match the plugin's active end of a multi-range selection.
      this.ranges.push(range);
      this.ranges.sort((a, b) => a.startContainer.domIndex - b.startContainer.domIndex);
      this.anchorNode = this.ranges[0].startContainer;
      this.anchorOffset = this.ranges[0].startOffset;
      this.focusNode = this.ranges.at(-1).endContainer;
      this.focusOffset = this.ranges.at(-1).endOffset;
    },
    setBaseAndExtent(anchor, from, focus, to) {
      const range = doc.createRange();
      const reverse = anchor.domIndex > focus.domIndex || anchor === focus && from > to;
      range.setStart(reverse ? focus : anchor, reverse ? to : from);
      range.setEnd(reverse ? anchor : focus, reverse ? from : to);
      this.ranges = [range];
      this.anchorNode = anchor; this.anchorOffset = from;
      this.focusNode = focus; this.focusOffset = to;
    },
    toString() { return this.ranges.map(range => range.toString()).join(' '); },
  };
  const pdfWin = { document: doc, focus() {}, getSelection: () => selection, MutationObserver: Observer,
    PDFViewerApplication: { pdfViewer: {
      getPageView: () => ({ viewport: {
        scale: 1, height: 760, convertToPdfPoint: (x, y) => [x, 760 - y],
      } }),
    } },
  };
  doc.defaultView = pdfWin;
  function addPage(x, y, entries) {
    const page = { dataset: { pageNumber: String(layers.length + 1) },
      querySelector: () => null, x, y,
      getBoundingClientRect() { return { ...rect(this.x, this.x + 620, this.y), height: 760 }; },
    };
    const layer = { nodeType: 1, ownerDocument: doc, closest: () => page,
      getBoundingClientRect: () => page.getBoundingClientRect(), spans: [],
      querySelectorAll() { return this.spans; } };
    for (const [name, left, right, top, height = 10] of entries) {
      const node = text(name);
      const span = node.parentElement;
      node.ownerDocument = doc;
      node.domIndex = all.length;
      node.compareDocumentPosition = other => node.domIndex < other.domIndex ? 4 : 2;
      span.closest = selector => selector.startsWith('.page') ? page : layer;
      span.getBoundingClientRect = () => {
        reads++;
        const bounds = rect(left + page.x, right + page.x, top + page.y);
        return { ...bounds, height, bottom: bounds.top + height };
      };
      span.textContent = name;
      all.push(node);
      layer.spans.push(span);
    }
    layers.push(layer);
    pages.push(page);
    return layer.spans.map(span => span.firstChild);
  }
  const double = [
    ['Wide heading', 40, 580, 30],
    ['Left one', 40, 295, 60], ['Right one', 325, 580, 60],
    ['Left two', 40, 295, 74], ['Right two', 325, 580, 74],
    ['Left three', 40, 295, 88], ['Right three', 325, 580, 88],
    ['Wide figure caption', 40, 580, 108],
    ['Left four', 40, 295, 124], ['Right four', 325, 580, 124],
    ['Left five', 40, 295, 138], ['Right five', 325, 580, 138],
    ['Left six', 40, 295, 152], ['Right six', 325, 580, 152],
  ];
  return { z, doc, pdfWin, selection, pages, layers, all, double, addPage, reads: () => reads,
    start(view, anchor, focus = anchor) {
      selection.setBaseAndExtent(view, anchor, view, focus);
      return { mode: 'visual', pdfWin, activePdfWin: pdfWin };
    } };
}

check('PDF reading order stays page-local and separates full-width blocks from column flow', () => {
  const f = pdfTextFixture();
  f.addPage(0, 0, f.double);
  const expected = [
    'Wide heading', 'Left one', 'Left two', 'Left three', 'Right one', 'Right two', 'Right three',
    'Wide figure caption', 'Left four', 'Left five', 'Left six', 'Right four', 'Right five', 'Right six',
  ];
  assert.equal(z._cursorOrderedTextNodes(f.doc).map(node => node.data).join('|'), expected.join('|'));
  const reads = f.reads();
  f.pages[0].y -= 400;
  f.pages[0].x -= 42;
  assert.equal(z._readingOrderKeys(f.doc).items[1].rect.top, -340);
  assert.equal(f.reads(), reads, 'scrolling should reuse span geometry');
  const mixed = Array.from({ length: 34 }, (_, i) => i % 2
    ? ['Adjacent page', 34, 389, 96 + i * 15] : ['Adjacent page', 220, 579, 96 + i * 15]);
  f.addPage(0, 368, mixed);
  assert.equal(z._cursorOrderedTextNodes(f.doc).slice(0, 14).map(node => node.data).join('|'),
    expected.join('|'));
  const before = f.reads();
  f.layers[0].redraw();
  z._readingOrderKeys(f.doc);
  assert.equal(f.reads() - before, 14, 'invalidate only the changed text layer');
});

check('A narrow occupied gutter and staggered baselines keep the same order at each zoom', () => {
  for (const zoom of [0.82, 1.25, 2.14]) {
    // Approximate Gecko's fractional layout coordinates for a narrow IEEE-style page.
    const scaled = value => Math.round(value * zoom * 16) / 16;
    const item = (data, x1, x2, y, h = 9) => {
      const left = scaled(x1), right = scaled(x2), top = scaled(y), bottom = scaled(y + h);
      return { node: { data }, rect: { left, right, top, bottom,
        width: right - left, height: bottom - top } };
    };
    const left = [], right = [], interleaved = [];
    for (let i = 0; i < 16; i++) {
      left.push(item('Left ' + i, 54 + (i === 0 ? 10 : 0), i % 4 === 0 ? 296 : 298, 174 + i * 10));
      right.push(item('Right ' + i, 312.7 + (i % 6 === 0 ? 9 : 0), 558.7, 172 + i * 11.4, 10));
      interleaved.push(left.at(-1), right.at(-1));
    }
    const frontMatter = [item('Full width title', 54, 556, 72, 16),
      item('Centered subtitle', 229, 383, 92, 16)];
    const margin = item('Vertical margin', 20.25, 30.25, 295, 125);
    const items = [...frontMatter, ...interleaved, margin].map((part, domIndex) => ({ ...part, domIndex }));
    const lines = z._readerPageTextLines(items, 612 * zoom);
    const ordered = lines.flatMap(line => line.spans.map(span => span.node.data));
    const expected = [...frontMatter, ...left, ...right, margin].map(part => part.node.data);
    assert.equal(ordered.join('|'), expected.join('|'), 'reading order at zoom ' + zoom);
  }
});

check('Ordinary selection keeps publisher source order across a figure break and a page break', () => {
  const f = pdfTextFixture();
  const [first, , , , , leftEnd, rightStart, , , pageEnd] = f.addPage(0, 0, [
    ['Preface', 40, 580, 25],
    ['Publisher inserted footer', 40, 232, 732, 8],
    ['Movie 1. Caption', 40, 282, 462, 8],
    ['Left first', 40, 295, 60], ['Left next', 40, 295, 74],
    ['Sentence before figure', 40, 295, 88],
    ['Right continuation', 325, 580, 60],
    ['Right next', 325, 580, 74], ['Right third', 325, 580, 88],
    ['Final right line', 325, 580, 670],
  ]);
  const [nextPage] = f.addPage(0, 760, [['Next page continues', 40, 295, 68],
    ['Other first', 325, 580, 68], ['Other second', 325, 580, 82]]);
  const order = z._cursorOrderedTextNodes(f.doc);
  assert.equal(order[0], first);
  assert.equal(order[order.indexOf(leftEnd) + 1], rightStart);
  assert.equal(order[order.indexOf(pageEnd) + 1], nextPage);

  let state = f.start(leftEnd, 0, leftEnd.length);
  z._extendByWord(state, f.pdfWin, 'forward');
  assert.equal(state._orderedVisual.focus.node, rightStart);
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'Sentence before figure\nRight');
  assert(!f.selection.toString().includes('Caption'));
  z._extendByWord(state, f.pdfWin, 'backward');
  assert.equal(state._orderedVisual.focus.node, leftEnd);

  state = f.start(pageEnd, 0, pageEnd.length);
  z._extendByWord(state, f.pdfWin, 'forward');
  assert.equal(state._orderedVisual.focus.node, nextPage);
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'Final right line\nNext');
});

check('Only the local interleaved runs are repaired inside a page with native column order', () => {
  const f = pdfTextFixture();
  const [initial] = f.addPage(0, 0, [
    ['Publisher preface', 325, 580, 30],
    ['Left 1', 40, 295, 120], ['Right 1', 325, 580, 120],
    ['Left 2', 40, 295, 135], ['Right 2', 325, 580, 135],
    ['Left 3', 40, 295, 150], ['Right 3', 325, 580, 150],
    ['Publisher footer', 40, 220, 720, 8],
  ]);
  const order = z._cursorOrderedTextNodes(f.doc);
  assert.equal(order[0], initial);
  assert.equal(order.map(node => node.data).join('|'),
    'Publisher preface|Left 1|Left 2|Left 3|Right 1|Right 2|Right 3|Publisher footer');
});

check('Body text selection skips publisher furniture in movements and in actual DOM ranges', () => {
  const f = pdfTextFixture();
  const page1 = f.addPage(0, 0, [
    ['Journal Header', 40, 250, 31, 8],
    ['Opening body text', 40, 295, 160], ['Left second body line', 40, 295, 174],
    ['Left third body line', 40, 295, 188],
    ['Rotated ordinary label', 28, 34, 300, 60],
    ['Author affiliations', 40, 295, 637, 7],
    ['Corresponding author', 40, 295, 648, 7],
    ['Right first body line', 325, 580, 160], ['Right second body line', 325, 580, 174],
    ['Right third body line', 325, 580, 188],
    ['Sentence tail', 325, 580, 690],
    ['Writer et al. Sci. Tech. 10, ejournal1212 (2025)', 40, 260, 730, 8],
    ['1 of 15', 541, 580, 730, 8],
    ['Downloaded from the journal', 605, 612, 270, 280],
  ]);
  const page2 = f.addPage(0, 760, [
    ['Journal Header', 40, 250, 31, 8],
    ['Sentence continues', 40, 295, 60],
    ['Left second body line', 40, 295, 140], ['Left third body line', 40, 295, 154],
    ['Experiment design', 40, 164, 380, 13],
    ['Text before figure', 40, 295, 411],
    ['Movie 1. Caption', 40, 295, 590, 8],
    ['Continuation of caption', 40, 295, 603, 8],
    ['Small text with unknown purpose', 40, 295, 656, 8],
    ['Right continuation', 325, 580, 60],
    ['Right second body line', 325, 580, 140], ['Right third body line', 325, 580, 154],
    ['2 of 15', 541, 580, 730, 8],
  ]);
  const anchor = page1[10];
  const state = f.start(anchor, 0, anchor.length);
  z._extendByWord(state, f.pdfWin, 'forward');
  assert.equal(state._orderedVisual.focus.node, page1[11], 'ordinary selection exposes source text');

  z._toggleReaderBodyText(state, f.pdfWin);
  f.selection.setBaseAndExtent(anchor, 0, anchor, anchor.length);
  const keys = z._readingOrderKeys(f.doc, state);
  for (const node of [...page1.slice(11), page1[5], page1[6], page2[0], page2[6], page2[7], page2[12]]) {
    assert(!keys.byNode.has(node), node.data);
  }
  for (const node of [page1[4], page2[4], page2[8]]) assert(keys.byNode.has(node), node.data);
  z._extendByWord(state, f.pdfWin, 'forward');
  assert.equal(state._orderedVisual.focus.node, page2[1]);
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'Sentence tail\nSentence');
  assert.equal(f.selection.toString(), 'Sentence tail Sentence');
  z._extendByWord(state, f.pdfWin, 'backward');
  assert.equal(state._orderedVisual.focus.node, anchor);

  const from = { node: page2[5], offset: 0 };
  const to = { node: page2[9], offset: page2[9].length };
  assert(z._applyReaderVisualSelection(state, f.pdfWin, from, to));
  assert.equal(z._readerSelectedText(state, f.pdfWin),
    'Text before figure\nSmall text with unknown purpose\nRight continuation');
  assert(!f.selection.toString().includes('Caption'));
  const flash = z._buildFlashIndex(keys.items);
  assert.equal([...z._flashMatches(flash, 'Movie')].length, 0);
  const firstLayer = f.layers.shift();
  const afterScroll = z._readingOrderKeys(f.doc, state);
  assert(!afterScroll.byNode.has(page2[0]), 'known running header stays excluded off the first page');
  f.layers.unshift(firstLayer);

  z._toggleReaderBodyText(state, f.pdfWin);
  assert(z._readingOrderKeys(f.doc, state).byNode.has(page2[6]));
  assert(z._readingOrderKeys(f.doc, state).byNode.has(page1[11]));
});

check('Visual words, lines and character motions project onto the same left-column ranges', () => {
  const f = pdfTextFixture();
  const [, left, right, next] = f.addPage(0, 0, f.double);
  const state = f.start(left, 0, 4);
  z._extendByWord(state, f.pdfWin, 'forward', 2);
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'Left one\nLeft');
  assert.equal(state._orderedVisual.focus.node, next);
  assert.equal(state._orderedVisual.focus.offset, 4);
  assert.equal(f.selection.rangeCount, 2);
  assert(!f.selection.toString().includes(right.data));
  z._extendByChar(state, f.pdfWin, 1);
  assert.equal(state._orderedVisual.focus.offset, 5);
  z._extendByLine(state, f.pdfWin, 1);
  assert.equal(state._orderedVisual.focus.node.data, 'Left three');
  assert([4, 10].includes(state._orderedVisual.focus.offset));
  z._swapVisualEnds(state, f.pdfWin);
  assert.equal(state._orderedVisual.focus.node, left);
  assert(!z._readerSelectedText(state, f.pdfWin).includes('Right'));
  z._extendByWord(state, f.pdfWin, 'backward');
  assert.equal(state._orderedVisual.focus.node.data, 'Wide heading');
  assert(!z._readerSelectedText(state, f.pdfWin).includes('Right'));
  // Exact token anchoring also works when reversing across the initial word.
  const start = { node: left, offset: 5 }, end = { node: left, offset: 8 };
  z._applyReaderVisualSelection(state, f.pdfWin, start, end, { wordAnchor: { start, end } });
  z._extendByWord(state, f.pdfWin, 'backward');
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'Left one');
  assert.equal(state._orderedVisual.anchor.offset, 8);
  z._extendByWord(state, f.pdfWin, 'forward');
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'one');
  z._extendByWord(state, f.pdfWin, 'forward');
  assert.equal(z._readerSelectedText(state, f.pdfWin), 'one\nLeft');
});

check('Flash previews and restores both ranges of an interleaved Visual selection', () => {
  const f = pdfTextFixture();
  const [, left, , next] = f.addPage(0, 0, f.double);
  const state = f.start(left, 0, 4);
  z._applyReaderVisualSelection(state, f.pdfWin, { node: left, offset: 0 },
    { node: next, offset: 4 });
  const ordered = state._orderedVisual;
  f.doc.documentElement = { removeAttribute() {}, setAttribute() {} };
  const registry = new Map();
  f.pdfWin.CSS = { highlights: registry };
  f.pdfWin.Highlight = class extends Set {
    constructor(range) { super([range]); }
  };
  const ui = {
    doc: f.doc, pdfWin: f.pdfWin, ordered, preview: {},
    selection: { anchor: left, anchorOffset: 0, focus: next, focusOffset: 4 },
  };
  f.selection.removeAllRanges();
  z._paintReaderFlashSelection(ui);
  const preview = registry.get('zv-flash-selection');
  assert.equal(preview.size, 2);
  assert(!Array.from(preview, range => range.toString()).join(' ').includes('Right'));
  z._paintOrderedReaderVisual(f.pdfWin, ordered);
  assert.equal(f.selection.rangeCount, 2);
  assert.equal(f.selection.toString(), 'Left one Left');
});

check('Cursor counts advance through the current column and only wrap at its last word', () => {
  const f = pdfTextFixture();
  const [, left, right] = f.addPage(0, 0, f.double);
  const state = f.start(left, 0);
  state.mode = 'cursor';
  z._cursorMoveWord(state, f.pdfWin, 'forward', false, 5);
  assert.equal(f.selection.focusNode.data, 'Left three');
  assert.equal(f.selection.focusOffset, 5);
  z._cursorMoveWord(state, f.pdfWin, 'forward', false, 1);
  assert.equal(f.selection.focusNode, right);
  assert.equal(f.selection.focusOffset, 0);
  z._cursorMoveWord(state, f.pdfWin, 'backward', false, 1);
  assert.equal(f.selection.focusNode.data, 'Left three');
  assert.equal(f.selection.focusOffset, 5);
});

async function checkPdfAnnotationSelection() {
  const f = pdfTextFixture();
  const firstPage = f.addPage(0, 0, [...f.double, ['1 of 15', 540, 580, 730, 8]]);
  const [, left, , next] = firstPage;
  const [second] = f.addPage(640, 0, [['Next page', 40, 580, 60]]);
  const [third] = f.addPage(0, 760, [['Third page', 40, 580, 60]]);
  let copied = '';
  const saved = [];
  const state = f.start(left, 0, 4);
  const oldClasses = context.Components.classes;
  const oldItems = context.Zotero.Items;
  const oldItem = context.Zotero.Item;
  context.Components.classes = {
    '@mozilla.org/widget/clipboardhelper;1': { getService: () => ({
      copyString: value => { copied = value; },
    }) },
  };
  context.Zotero.Items = { get: () => ({ id: 11, libraryID: 2 }) };
  context.Zotero.Item = function () {
    this.saveTx = async () => { saved.push(this); };
  };
  try {
    const a = { node: left, offset: 0 }, b = { node: next, offset: next.length };
    assert(z._applyReaderVisualSelection(state, f.pdfWin, a, b));
    assert.equal(z._readerSelectedText(state, f.pdfWin), 'Left one\nLeft two');
    const copy = {
      clipboardData: { setData: (flavor, value) => {
        assert.equal(flavor, 'text/plain');
        copied = value;
      } },
      preventDefault() { this.prevented = true; },
    };
    z._copyOrderedReaderSelection(copy, state, f.pdfWin);
    assert(copy.prevented);
    assert.equal(copied, 'Left one Left two');
    copied = '';
    z._copySelection(state, f.pdfWin);
    assert.equal(copied, 'Left one Left two');
    assert.equal(state.mode, 'normal');
    state.mode = 'visual';
    z._applyReaderVisualSelection(state, f.pdfWin, a, b);
    await z._createAnnotationFromSelection({ itemID: 11 }, state, f.pdfWin, 'highlight', 'yellow');
    assert.equal(saved[0].annotationText, copied);
    assert.deepEqual(JSON.parse(saved[0].annotationPosition), {
      pageIndex: 0, rects: [[40, 690, 295, 700], [40, 676, 295, 686]],
    });

    z._applyReaderVisualSelection(state, f.pdfWin, { node: second, offset: 0 },
      { node: second, offset: second.length });
    await z._createAnnotationFromSelection({ itemID: 11 }, state, f.pdfWin, 'highlight', 'yellow');
    assert.deepEqual(JSON.parse(saved[1].annotationPosition), {
      pageIndex: 1, rects: [[40, 690, 580, 700]],
    });

    state._readerBodyText = true;
    const lastBody = firstPage.at(-2);
    z._applyReaderVisualSelection(state, f.pdfWin, { node: lastBody, offset: 0 },
      { node: second, offset: second.length });
    await z._createAnnotationFromSelection({ itemID: 11 }, state, f.pdfWin, 'highlight', 'yellow');
    assert.equal(saved[2].annotationText, 'Right six Next page');
    assert.deepEqual(JSON.parse(saved[2].annotationPosition), {
      pageIndex: 0, rects: [[325, 598, 580, 608]], nextPageRects: [[40, 690, 580, 700]],
    });

    z._applyReaderVisualSelection(state, f.pdfWin, a, { node: third, offset: third.length });
    await z._createAnnotationFromSelection({ itemID: 11 }, state, f.pdfWin, 'highlight', 'yellow');
    assert.equal(saved.length, 3, 'refuse a three-page range without discarding its text');
    assert(z._readerSelectedText(state, f.pdfWin).includes('Third page'));
  } finally {
    context.Components.classes = oldClasses;
    context.Zotero.Items = oldItems;
    context.Zotero.Item = oldItem;
  }
}

checkAnnotationStyleSelection().then(async () => {
  pass++;
  console.log('  ok  Annotation styles update the selected item and copy note bodies');
  await checkAnnotationTypeRepaint();
  pass++;
  console.log('  ok  Same-colour type conversions repaint committed pages in every reader pane');
  await checkPdfAnnotationSelection();
  pass++;
  console.log('  ok  Copy and PDF annotations use the projected ranges and their actual pages');
  console.log('Reader text checks passed (' + pass + ' cases).');
}).catch(error => { console.error(error); process.exitCode = 1; });
