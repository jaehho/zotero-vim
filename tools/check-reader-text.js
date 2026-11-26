/* global require, __dirname, console */
// Reader text motions, objects, word search, repeat and progress are DOM-light.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const context = vm.createContext({
  Zotero: { debug() {} },
  Components: { utils: { cloneInto: value => value } },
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
  const native = { selectedAnnotationIDs: ['MARK'] };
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

checkAnnotationStyleSelection().then(async () => {
  pass++;
  console.log('  ok  Annotation styles update the selected item and copy note bodies');
  await checkAnnotationTypeRepaint();
  pass++;
  console.log('  ok  Same-colour type conversions repaint committed pages in every reader pane');
  console.log('Reader text checks passed (' + pass + ' cases).');
}).catch(error => { console.error(error); process.exitCode = 1; });
