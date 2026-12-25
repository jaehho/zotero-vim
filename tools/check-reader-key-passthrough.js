/* global require, __dirname, console */
// Run with: node tools/check-reader-key-passthrough.js
// Escape and Enter in Normal mode go on to the page when Vim Mode has nothing
// to do with them, so Zotero's reader and other plugins' pickers in the PDF
// still get them; with a command pending, or an annotation to edit, they stay
// Vim Mode's.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

const context = vm.createContext({
  Zotero: { debug() {}, locale: 'en-US' },
  Services: { focus: {}, prefs: { getPrefType: () => 0 } },
  Components: {
    classes: { '@mozilla.org/widget/clipboardhelper;1': { getService: () => ({ copyString() {} }) } },
    interfaces: {},
    utils: {
      cloneInto: value => JSON.parse(JSON.stringify(value)),
      waiveXrays: value => value,
      unwrap: value => value,
    },
  },
  setTimeout: () => 0,
  clearTimeout() {},
  console,
});
for (const file of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimLinks.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', file), 'utf8'), context);
}
const z = context.ZoteroVim;
z.getPref = (_name, fallback) => fallback;
z.isSmoothScrollEnabled = () => false;
z._nativeEditableFocused = () => false;
z._closeReaderLinkHints = () => {};
z._showStatus = () => {};

let pass = 0;
function check(label, fn) {
  fn();
  pass++;
  console.log('  ok  ' + label);
}

function fixture({ selectedAnnotationIDs = [] } = {}) {
  const actions = [];
  const state = {
    mode: 'normal',
    keyBuffer: '',
    countBuffer: '',
    keyTimeout: null,
    indicatorEl: { style: {}, textContent: '' },
    activePdfWin: null,
    marks: {},
    _spacekeysEl: null,
    reader: null,
  };
  state.executeAction = (action, count) => actions.push({ action, count });
  const pdfWin = { PDFViewerApplication: {}, document: {}, closed: false, focus() {} };
  const reader = {
    _internalReader: { _state: { selectedAnnotationIDs,
      annotations: selectedAnnotationIDs.map(id => ({ id })) }, _primaryView: { _iframeWindow: pdfWin } },
  };
  state.reader = reader;
  state.activePdfWin = pdfWin;
  const key = (name) => {
    const event = {
      key: name, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      repeat: false, target: null, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; },
      composedPath() { return []; },
    };
    z._onKeyDown(event, reader, state, pdfWin);
    return event;
  };
  const consumes = keyStr => z._readerConsumesKey(state, keyStr, pdfWin);
  return { actions, state, key, consumes };
}

const kept = e => e.prevented || e.stopped;

check('Escape clears the search and goes on to the page', () => {
  const f = fixture();
  assert.equal(f.consumes('escape'), false);
  const e = f.key('Escape');
  assert.equal(kept(e), false);
  assert.deepEqual(f.actions.map(a => a.action), ['clearSearch']);
});

check('Escape with a count pending stays with Vim Mode', () => {
  const f = fixture();
  f.key('5');
  assert.equal(f.consumes('escape'), true);
  assert.equal(kept(f.key('Escape')), true);
  assert.equal(f.state.countBuffer, '');
});

check('Escape with a key pending stays with Vim Mode', () => {
  const f = fixture();
  f.key('g');
  assert.equal(f.consumes('escape'), true);
  assert.equal(kept(f.key('Escape')), true);
  assert.equal(f.state.keyBuffer, '');
});

check('Enter with no annotation to edit goes on to the page, still in Normal mode', () => {
  const f = fixture();
  assert.equal(f.consumes('enter'), false);
  const e = f.key('Enter');
  assert.equal(kept(e), false);
  assert.deepEqual(f.actions, []);
  assert.equal(f.state.mode, 'normal');
});

check('Enter on a selected annotation edits it', () => {
  const f = fixture({ selectedAnnotationIDs: ['ABCD1234'] });
  assert.equal(f.consumes('enter'), true);
  assert.equal(kept(f.key('Enter')), true);
  assert.deepEqual(f.actions.map(a => a.action), ['editAnnotation']);
});

check('Enter leaves an annotation that is only remembered alone', () => {
  const f = fixture();
  f.state.lastAnnotationKey = 'ABCD1234';
  assert.equal(kept(f.key('Enter')), false);
  assert.deepEqual(f.actions, []);
});

check('Escape in Visual mode still leaves the mode', () => {
  const f = fixture();
  f.state.mode = 'visual';
  assert.equal(kept(f.key('Escape')), true);
  assert.deepEqual(f.actions.map(a => a.action), ['exitMode']);
});

console.log(`check-reader-key-passthrough: ${pass} checks passed`);
