/* global require, __dirname, console */
// Run with: node tools/check-note-layout.js
// Regression for the notes popup layout/focus port: scope switching, focus
// routing, tab cycling, hint selection and preview rendering must stay
// keyboard-driven without stealing keys from real buttons.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({
  Zotero: {
    debug() {},
    Reader: { getByTabID: () => null },
    Items: { get: () => null },
    Libraries: { userLibraryID: 1 },
  },
  Services: { focus: { focusedWindow: null } },
  setTimeout: () => 1,
  clearTimeout() {},
});
const root = path.join(__dirname, '..');
for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimMain.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
}
const z = context.ZoteroVim;

const H = 'http://www.w3.org/1999/xhtml';

function makeDoc() {
  const doc = {};
  const walkForCurrent = (el) => {
    for (const child of el.children) {
      if (child.attributes['aria-current'] === 'true') return child;
      const nested = walkForCurrent(child);
      if (nested) return nested;
    }
    return null;
  };
  doc.createElementNS = (_ns, tag) => {
    const el = {
      localName: tag,
      tagName: tag.toUpperCase(),
      ownerDocument: doc,
      style: {},
      children: [],
      attributes: {},
      listeners: {},
      _text: '',
      focused: false,
      scrolledIntoView: false,
      scrollTop: 0,
      get textContent() {
        return this.children.length
          ? this.children.map(child => child.textContent).join('')
          : this._text;
      },
      set textContent(value) {
        this._text = String(value);
        this.children = [];
      },
      get firstChild() { return this.children[0] || null; },
      appendChild(child) {
        if (child.isFragment) {
          for (const nested of Array.from(child.children)) this.appendChild(nested);
          child.children = [];
          return child;
        }
        this.children.push(child);
        child.parentNode = this;
        return child;
      },
      removeChild(child) {
        this.children = this.children.filter(item => item !== child);
        child.parentNode = null;
      },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; },
      removeAttribute(name) { delete this.attributes[name]; },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      querySelector(selector) {
        return selector === '[aria-current="true"]' ? walkForCurrent(this) : null;
      },
      focus() { this.focused = true; doc.activeElement = this; },
      scrollIntoView() { this.scrolledIntoView = true; },
      scrollBy({ top }) { this.scrollTop += top || 0; },
    };
    return el;
  };
  doc.createDocumentFragment = () => {
    const fragment = doc.createElementNS(H, 'fragment');
    fragment.isFragment = true;
    return fragment;
  };
  doc.body = doc.createElementNS(H, 'body');
  doc.activeElement = doc.body;
  return doc;
}

function makeKeyState(doc, stops = []) {
  const overlay = {
    querySelectorAll: () => stops,
  };
  return {
    notesLayoutOpen: true,
    _notesOverlay: overlay,
    _notesFocusPane: 'list',
  };
}

function keyEvent(key, options = {}) {
  return Object.assign({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: { localName: 'div' },
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; },
  }, options);
}

function makeButton(doc) {
  return doc.createElementNS(H, 'button');
}

let pass = 0;
function check(label, fn) {
  fn();
  pass++;
  console.log('  ok  ' + label);
}

check('hint alphabet leaves n free for creating a note', () => {
  const alphabet = z._notesLayoutHintAlphabet();
  assert.ok(!alphabet.includes('n'));
  assert.equal(z._buildMainNotesHints(3).join(''), 'asd');
});

check('hint widths grow with row count and stay unique', () => {
  const base = z._notesLayoutHintAlphabet().length;
  assert.equal(base, 30);
  const hints = z._buildMainNotesHints(base + 1);
  assert.equal(hints.length, base + 1);
  assert.equal(hints[0], 'aa');
  assert.equal(hints[1], 'as');
  assert.equal(hints[base], 'sa');
  assert.equal(new Set(hints).size, hints.length);
  assert.ok(hints.every(hint => hint.length === 2));
});

check('preview rendering hides a duplicated title line', () => {
  const doc = makeDoc();
  const preview = doc.createElementNS(H, 'div');
  z._renderMainNotesPreview(preview, {
    title: 'Note title',
    meta: 'Parent paper',
    text: 'Note title\nFirst body line\nSecond body line',
  });
  assert.deepEqual(preview.children.map(el => el.textContent),
    ['Note title', 'Parent paper', 'First body line\nSecond body line']);
});

check('section rendering uses hint keys and parent labels', () => {
  const doc = makeDoc();
  const list = doc.createElementNS(H, 'div');
  z._renderMainNotesSection(list, [
    { title: 'Child note', parentTitle: 'Parent paper' },
    { title: 'Standalone note' },
  ], { hints: ['a', 's'], showParent: true });
  assert.equal(list.children.length, 2);
  assert.equal(list.children[0].children[0].localName, 'kbd');
  assert.equal(list.children[0].children[0].textContent, 'a');
  assert.equal(list.children[0].children[1].children[1].textContent, 'Parent paper');
  assert.equal(list.children[1].children[1].children[1].textContent, 'Standalone note');
});

check('layout refresh marks selection and disables unavailable create buttons', () => {
  const doc = makeDoc();
  const list = doc.createElementNS(H, 'div');
  const preview = doc.createElementNS(H, 'div');
  const listPane = doc.createElementNS(H, 'section');
  const previewPane = doc.createElementNS(H, 'section');
  const status = doc.createElementNS(H, 'span');
  const labels = { list: doc.createElementNS(H, 'div'), preview: doc.createElementNS(H, 'div') };
  const scopeButtons = { current: makeButton(doc), all: makeButton(doc) };
  const createButtons = {
    selected: { wrapper: doc.createElementNS(H, 'span'), button: makeButton(doc) },
    current: { wrapper: doc.createElementNS(H, 'span'), button: makeButton(doc) },
  };
  const baseItem = {
    isNote: () => false,
    isAttachment: () => false,
    getDisplayTitle: () => 'Current paper',
  };
  const state = {
    _notesScope: 'current',
    _notesScopes: {
      current: {
        rows: [
          { id: 1, title: 'Child note', parentTitle: 'Parent paper', meta: 'Parent paper', text: 'Child note\nBody' },
          { id: 2, title: 'Standalone', text: 'Standalone' },
        ],
        selected: 0,
        scrollTop: 0,
      },
      all: {
        rows: [
          { id: 1, title: 'Child note', parentTitle: 'Parent paper', meta: 'Parent paper', text: 'Child note\nBody' },
          { id: 2, title: 'Standalone', text: 'Standalone' },
        ],
        selected: 1,
        scrollTop: 5,
      },
    },
    _notesList: list,
    _notesPreview: preview,
    _notesListPane: listPane,
    _notesPreviewPane: previewPane,
    _notesStatusEl: status,
    _notesShortcutLabels: {
      move: { description: { textContent: '' } },
      pane: { key: { textContent: '' }, description: { textContent: '' } },
    },
    _notesFocusPane: 'list',
    _notesPaneLabels: labels,
    _notesScopeButtons: scopeButtons,
    _notesCreateButtons: createButtons,
    _notesBaseItem: baseItem,
    _notesNavRows: [],
    _notesSelected: 0,
    _notesRenderedRows: null,
    _notesPreviewRow: null,
    _notesLoading: false,
    _notesLoadError: false,
    _notesHintBuffer: '',
    _notesCmdBuffer: '',
  };

  z._refreshMainNotesLayout({}, state);
  assert.equal(list.children.length, 2);
  assert.equal(list.children[0].getAttribute('aria-current'), 'true');
  assert.equal(list.children[0].style.background, 'var(--zv-theme-selected, #363f50)');
  assert.equal(preview.children[0].textContent, 'Child note');
  assert.equal(preview.children[2].textContent, 'Body');
  assert.equal(scopeButtons.current.getAttribute('aria-pressed'), 'true');
  assert.equal(scopeButtons.all.getAttribute('aria-pressed'), 'false');
  assert.equal(createButtons.selected.button.disabled, false);
  assert.equal(createButtons.current.button.disabled, false);
  assert.equal(createButtons.current.button.getAttribute('aria-label'),
    'New note under Current paper · Open in tab');

  list.scrollTop = 12;
  z._mainNotesSwitchSection({}, state, 'all');
  assert.equal(state._notesScope, 'all');
  assert.equal(state._notesScopes.current.scrollTop, 12);
  assert.equal(state._notesScopes.current.selected, 0);
  assert.equal(state._notesSelected, 1);
  assert.equal(list.scrollTop, 5);
  assert.equal(list.children[1].getAttribute('aria-current'), 'true');
  assert.equal(list.children[0].children[1].children[1].textContent, 'Parent paper');
  assert.equal(listPane.focused, true);
  assert.ok(labels.list.textContent.includes('Keyboard focus'));
});

check('pane focus moves real DOM focus only when asked', () => {
  const doc = makeDoc();
  const listPane = doc.createElementNS(H, 'section');
  const previewPane = doc.createElementNS(H, 'section');
  const labels = { list: doc.createElementNS(H, 'div'), preview: doc.createElementNS(H, 'div') };
  const state = {
    _notesFocusPane: 'list',
    _notesListPane: listPane,
    _notesPreviewPane: previewPane,
    _notesPaneLabels: labels,
    _notesStatusEl: doc.createElementNS(H, 'span'),
    _notesShortcutLabels: {
      move: { description: { textContent: '' } },
      pane: { key: { textContent: '' }, description: { textContent: '' } },
    },
  };
  z._mainNotesSetFocusPane(state, 'preview', false);
  assert.equal(state._notesFocusPane, 'preview');
  assert.equal(labels.preview.textContent, 'Preview · Keyboard focus');
  assert.equal(previewPane.focused, false);
  z._mainNotesSetFocusPane(state, 'preview', true);
  assert.equal(previewPane.focused, true);
  assert.equal(state._notesShortcutLabels.pane.key.textContent, 'Ctrl+h');
});

check('reader tab item wins over an unrelated library selection', () => {
  const readerAttachment = { id: 100, isAttachment: () => true, parentItemID: 7 };
  const readerParent = { id: 7, isAttachment: () => false, getDisplayTitle: () => 'Reader paper' };
  const selected = { id: 9, isAttachment: () => false };
  context.Zotero.Reader = {
    getByTabID: tabID => tabID === 'reader-tab' ? { itemID: 100 } : null,
  };
  context.Zotero.Items = {
    get: id => id === 100 ? readerAttachment : (id === 7 ? readerParent : null),
  };
  const readerWin = {
    Zotero_Tabs: { selectedID: 'reader-tab' },
    ZoteroPane: { getSelectedItems: () => [selected] },
  };
  assert.equal(z._getMainCurrentBaseItem(readerWin), readerParent);

  const libraryWin = {
    Zotero_Tabs: { selectedID: 'library-tab' },
    ZoteroPane: { getSelectedItems: () => [selected] },
  };
  assert.equal(z._getMainCurrentBaseItem(libraryWin), selected);
});

check('control and tab keys route before pane-specific handling', () => {
  const original = {
    switchSection: z._mainNotesSwitchSection,
    create: z._mainNotesCreateAndOpen,
    open: z._mainNotesOpenSelected,
    hint: z._mainNotesSelectByHint,
    scroll: z._mainNotesScrollPreview,
    close: z._closeMainNotesLayout,
    move: z._mainNotesMoveSelection,
    setFocus: z._mainNotesSetFocusPane,
  };
  const calls = [];
  z._mainNotesSwitchSection = (_win, _state, section) => calls.push(['switch', section]);
  z._mainNotesCreateAndOpen = (_win, _state, opts) => calls.push(['create', opts]);
  z._mainNotesOpenSelected = (_win, _state, opts) => calls.push(['open', opts]);
  z._mainNotesSelectByHint = (_win, _state, key) => calls.push(['hint', key]);
  z._mainNotesScrollPreview = (_state, delta) => calls.push(['scroll', delta]);
  z._closeMainNotesLayout = (_win, _state, restore) => calls.push(['close', restore]);
  z._mainNotesMoveSelection = (_win, _state, direction, step) => calls.push(['move', direction, step]);
  z._mainNotesSetFocusPane = (_state, pane) => calls.push(['focus', pane]);

  try {
    const doc = makeDoc();
    const state = makeKeyState(doc);
    state._notesPreview = { clientHeight: 200 };

    let ev = keyEvent('j', { ctrlKey: true });
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['switch', 'all']);
    assert.equal(ev.prevented, true);
    assert.equal(ev.stopped, true);

    ev = keyEvent('k', { ctrlKey: true });
    state._notesFocusPane = 'preview';
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['switch', 'current']);

    ev = keyEvent('Escape');
    state._notesFocusPane = 'list';
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['close', true]);

    ev = keyEvent('Escape');
    state._notesFocusPane = 'preview';
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['close', true]);

    ev = keyEvent('n');
    state._notesFocusPane = 'list';
    z._onMainNotesKeyDown(ev, {}, state);
    let call = calls.pop();
    assert.equal(call[0], 'create');
    assert.equal(call[1].usePreviousItem, true);
    assert.equal(call[1].openTarget, 'context');

    ev = keyEvent('N');
    z._onMainNotesKeyDown(ev, {}, state);
    call = calls.pop();
    assert.equal(call[0], 'create');
    assert.equal(call[1].usePreviousItem, false);
    assert.equal(call[1].openTarget, 'tab');

    ev = keyEvent('Enter');
    z._onMainNotesKeyDown(ev, {}, state);
    call = calls.pop();
    assert.equal(call[0], 'open');
    assert.equal(call[1].openTarget, 'context');

    ev = keyEvent('Enter', { shiftKey: true });
    z._onMainNotesKeyDown(ev, {}, state);
    call = calls.pop();
    assert.equal(call[0], 'open');
    assert.equal(call[1].openTarget, 'tab');

    ev = keyEvent('a');
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['hint', 'a']);

    ev = keyEvent('h');
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['focus', 'list']);

    ev = keyEvent('l', { ctrlKey: true });
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['focus', 'preview']);

    ev = keyEvent('j');
    state._notesFocusPane = 'preview';
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['scroll', 90]);

    ev = keyEvent('d', { ctrlKey: true });
    z._onMainNotesKeyDown(ev, {}, state);
    assert.deepEqual(calls.pop(), ['scroll', 120]);

    ev = keyEvent('Backspace');
    state._notesFocusPane = 'list';
    z._onMainNotesKeyDown(ev, {}, state);
    assert.equal(ev.prevented, undefined);
    assert.equal(ev.stopped, true);
  } finally {
    z._mainNotesSwitchSection = original.switchSection;
    z._mainNotesCreateAndOpen = original.create;
    z._mainNotesOpenSelected = original.open;
    z._mainNotesSelectByHint = original.hint;
    z._mainNotesScrollPreview = original.scroll;
    z._closeMainNotesLayout = original.close;
    z._mainNotesMoveSelection = original.move;
    z._mainNotesSetFocusPane = original.setFocus;
  }
});

check('Tab cycles the dialog focus stops and buttons keep native activation', () => {
  const doc = makeDoc();
  const first = doc.createElementNS(H, 'button');
  const second = doc.createElementNS(H, 'button');
  const third = doc.createElementNS(H, 'section');
  const stops = [first, second, third];
  const state = makeKeyState(doc, stops);

  let ev = keyEvent('Tab', { target: first });
  z._onMainNotesKeyDown(ev, {}, state);
  assert.equal(second.focused, true);
  assert.equal(ev.prevented, true);
  assert.equal(ev.stopped, true);

  ev = keyEvent('Tab', { target: third, shiftKey: true });
  z._onMainNotesKeyDown(ev, {}, state);
  assert.equal(second.focused, true);

  ev = keyEvent('Tab', { target: third });
  z._onMainNotesKeyDown(ev, {}, state);
  assert.equal(first.focused, true);

  ev = keyEvent('Tab', { target: { localName: 'div' }, shiftKey: true });
  z._onMainNotesKeyDown(ev, {}, state);
  assert.equal(third.focused, true);

  ev = keyEvent('Enter', { target: second });
  z._onMainNotesKeyDown(ev, {}, state);
  assert.equal(ev.prevented, undefined);
  assert.equal(ev.stopped, undefined);

  ev = keyEvent(' ', { target: second });
  z._onMainNotesKeyDown(ev, {}, state);
  assert.equal(ev.prevented, undefined);
  assert.equal(ev.stopped, undefined);
});

console.log('\n' + pass + ' note layout checks passed.');
