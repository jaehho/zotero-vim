/* global require, __dirname, console, process */
// The opt-in jumplist (pref reader.jumplist): Ctrl+o / Ctrl+i walk one
// Vim-style list across reader tabs.  Off, nothing changes (see
// check-reader-history.js for the native path).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

const prefs = new Map();
const tabs = { selected: [], selectedID: 'tab-A', select(id) { this.selected.push(id); } };
const opened = [];
const observers = [];
const items = new Map();
const zotero = {
  debug() {},
  Promise: { delay: () => new Promise(resolve => setImmediate(resolve)) },
  getMainWindow: () => ({ Zotero_Tabs: tabs }),
  Items: { get: id => items.get(id) ?? { id } },
  Notifier: {
    registerObserver(observer) { observers.push(observer); return 'obs-' + observers.length; },
    unregisterObserver(id) { observers.unregistered = id; },
  },
  Reader: {
    _readers: [],
    getByTabID(id) { return this._readers.find(r => r.tabID === id) || null; },
    async open(itemID, location) {
      if (itemID === 'broken') throw new Error('Item does not exist');
      opened.push({ itemID, location });
      const r = makeReader(itemID);
      if (itemID === 'unloaded') {
        // Zotero selects the unloaded tab and loads its reader a little later.
        setImmediate(() => setImmediate(() => this._readers.push(r)));
        return undefined;
      }
      this._readers.push(r);
      return r;
    },
  },
};
const context = vm.createContext({
  Zotero: zotero, setTimeout() {}, clearTimeout() {},
  Services: {
    prefs: {
      getPrefType: key => (prefs.has(key) ? 128 : 0),
      getBoolPref: key => prefs.get(key),
    },
  },
  Components: { utils: { cloneInto: v => v, unwrap: v => v, exportFunction: f => f } },
});
for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimJumplist.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
}
const z = context.ZoteroVim;
const PREF = z.PREF_PREFIX + '.reader.jumplist';
const notices = [];
z._showStatus = (_state, text) => notices.push(text);
z._nativeEditableFocused = () => false;
z._smoothHoldSpecForEvent = () => null;
z._updateIndicator = () => {};
z._handleReaderSidebarAction = () => false;

const at = page => ({ dest: [page, { name: 'XYZ' }, 0, 700, null] });
const pageOf = entry => entry && entry.location.dest[0];

function makeView(win, page = 0) {
  const view = {
    _iframeWindow: win, navigations: [], initializedPromise: Promise.resolve(), calls: [],
    navigate(location, options) {
      this.navigations.push({ page: location.dest[0], options });
      this._history._currentLocation = location;
    },
    navigateBack() { this.calls.push('back'); },
  };
  view._history = {
    _currentLocation: at(page), saves: [], canNavigateBack: true,
    save(location, transient) { this.saves.push({ location, transient }); },
  };
  return view;
}
function makeReader(itemID, page = 0) {
  const win = { name: itemID };
  const primary = makeView(win, page);
  return {
    itemID, tabID: 'tab-' + itemID, _iframeWindow: {}, _initPromise: Promise.resolve(),
    _internalReader: { _primaryView: primary, _lastView: primary },
    win, primary,
  };
}
function fixture(page = 0, enabled = true) {
  z._stopJumplist();
  if (enabled) prefs.set(PREF, true); else prefs.delete(PREF);
  tabs.selected.length = 0;
  opened.length = 0;
  items.clear();
  const reader = makeReader('A', page);
  zotero.Reader._readers = [reader];
  const state = { mode: 'normal', keyBuffer: '', countBuffer: '', lastAnnotationKey: 'K' };
  state.executeAction = (action, count) =>
    z._executeAction(action, reader, state, reader.win, count);
  return { reader, state };
}
function key(f, value, options = {}) {
  const event = { key: value, ...options, preventDefault() { this.prevented = true; },
    stopImmediatePropagation() {} };
  z._onKeyDown(event, f.reader, f.state, f.reader.win);
  return event;
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const pages = jl => Array.from(jl.entries, pageOf);
const lastNav = view => {
  const nav = view.navigations.at(-1);
  return nav && nav.page + (nav.options.skipHistory ? ' skipHistory' : '');
};
const push = (itemID, page) => z._jumplistPush(z._jumplistState(), { itemID, location: at(page) });

let pass = 0;
async function check(label, fn) {
  await fn();
  pass++;
  console.log('  ok  ' + label);
}

(async () => {
  await check('off by default: native history, no History#save patch, searches record nothing', () => {
    const f = fixture(3, false);
    const history = f.reader.primary._history;
    const save = history.save;
    z._syncJumplist(f.reader, f.state);
    assert.equal(history.save, save);
    assert.equal(observers.length, 0);
    key(f, 'o', { ctrlKey: true });
    assert.deepEqual(f.reader.primary.calls, ['back']);
    z._openSearch = () => {};
    z._executeAction('openSearch', f.reader, f.state, f.reader.win);
    assert.equal(z._jumplist, null);
  });

  await check(':help jumplist example: Ctrl+o adds the current line once, Ctrl+i returns', () => {
    const jl = { entries: [], index: 0 };
    for (const p of [1, 70, 1154]) z._jumplistPush(jl, { itemID: 'A', location: at(p) });
    const here = { itemID: 'A', location: at(1167) };
    assert.equal(pageOf(z._jumplistStep(jl, here, false, 1)), 1154);
    assert.deepEqual(pages(jl), [1, 70, 1154, 1167]);
    assert.equal(pageOf(z._jumplistStep(jl, here, false, 1)), 70);
    assert.equal(pageOf(z._jumplistStep(jl, here, false, 1)), 1);
    assert.equal(z._jumplistStep(jl, here, false, 1), null);
    assert.equal(pageOf(z._jumplistStep(jl, here, true, 2)), 1154);
    assert.equal(pageOf(z._jumplistStep(jl, here, true, 1)), 1167);
    assert.equal(z._jumplistStep(jl, here, true, 1), null);
  });

  await check('a jump after Ctrl+o appends, keeps newer entries and drops the same page', () => {
    const jl = { entries: [], index: 0 };
    for (const p of [1, 70, 1154]) z._jumplistPush(jl, { itemID: 'A', location: at(p) });
    z._jumplistStep(jl, { itemID: 'A', location: at(1167) }, false, 1);
    z._jumplistPush(jl, { itemID: 'A', location: at(1154) });
    assert.deepEqual(pages(jl), [1, 70, 1167, 1154]);
    assert.equal(jl.index, 4);
    z._jumplistPush(jl, { itemID: 'B', location: at(70) });
    assert.equal(jl.entries.length, 5, 'the same page of another item is another place');
  });

  await check('the list keeps the newest 100 entries', () => {
    const jl = { entries: [], index: 0 };
    for (let p = 0; p < 130; p++) z._jumplistPush(jl, { itemID: 'A', location: at(p) });
    assert.equal(jl.entries.length, 100);
    assert.equal(pageOf(jl.entries[0]), 30);
  });

  await check('Ctrl+o/i navigate the same reader without a history point; counts work', async () => {
    const f = fixture(40);
    for (const p of [3, 9, 17]) push('A', p);
    assert.equal(key(f, 'o', { ctrlKey: true }).prevented, true);
    await settle();
    assert.equal(lastNav(f.reader.primary), '17 skipHistory');
    assert.equal(f.state.lastAnnotationKey, null);
    key(f, '2'); key(f, 'o', { ctrlKey: true });
    await settle();
    assert.equal(f.reader.primary.navigations.at(-1).page, 3);
    key(f, '3'); key(f, 'i', { ctrlKey: true });
    await settle();
    assert.equal(f.reader.primary.navigations.at(-1).page, 40);
    key(f, 'i', { ctrlKey: true });
    assert.match(notices.at(-1), /No later/);
    assert.deepEqual(tabs.selected, []);
    assert.deepEqual(f.reader.primary.calls, [], 'native history untouched');
  });

  await check('an entry in another tab selects that tab; a closed one reopens there', async () => {
    const f = fixture(5);
    const other = makeReader('B', 22);
    zotero.Reader._readers.push(other);
    push('unloaded', 3);
    push('C', 8);
    push('B', 12);
    key(f, 'o', { ctrlKey: true });
    await settle();
    assert.deepEqual(tabs.selected, ['tab-B']);
    assert.equal(z._jumplistState().skipLeaveTabID, 'tab-A');
    assert.equal(lastNav(other.primary), '12 skipHistory');
    key(f, 'o', { ctrlKey: true });
    await settle();
    assert.equal(opened.length, 1);
    assert.equal(opened[0].location, undefined, 'opening at a location would save a history point');
    const reopened = zotero.Reader._readers.find(r => r.itemID === 'C');
    assert.equal(lastNav(reopened.primary), '8 skipHistory');
    key(f, 'o', { ctrlKey: true });
    for (let i = 0; i < 6; i++) await settle();
    const loaded = zotero.Reader._readers.find(r => r.itemID === 'unloaded');
    assert.equal(lastNav(loaded.primary), '3 skipHistory', 'an unloaded tab is waited for');
  });

  await check('deleted or trashed items drop out; a failed reopen clears the tab skip', async () => {
    const f = fixture(2);
    push('gone', 1);
    push('trashed', 4);
    push('A', 6);
    items.set('gone', false);
    items.set('trashed', { deleted: true });
    key(f, '2'); key(f, 'o', { ctrlKey: true });
    await settle();
    assert.equal(z._jumplistState().entries.every(e => e.itemID === 'A'), true);
    assert.match(notices.at(-1), /No earlier/);
    push('broken', 9);
    key(f, 'o', { ctrlKey: true });
    await settle();
    assert.equal(z._jumplistState().skipLeaveTabID, null);
  });

  await check('hard history points record the position they leave; transient ones do not', () => {
    const f = fixture(6);
    const history = f.reader.primary._history;
    z._syncJumplist(f.reader, f.state);
    z._syncJumplist(f.reader, f.state);
    history.save(at(30));
    assert.deepEqual(pages(z._jumplistState()), [6], 'the first save leaves _currentLocation');
    history.save(at(30));
    assert.deepEqual(pages(z._jumplistState()), [6], 'a second point on the same page is no jump');
    history.save(at(7), true);
    assert.deepEqual(pages(z._jumplistState()), [6]);
    // History skips some saves and leaves _currentLocation stale; the
    // position left is still the last one saved.
    history._currentLocation = at(30);
    history.save(at(12));
    assert.deepEqual(pages(z._jumplistState()), [6, 7]);
    assert.equal(history.saves.length, 4, 'Zotero still gets every save, once');
    z._restoreJumplistHistory(f.state);
    history.save(at(50));
    assert.deepEqual(pages(z._jumplistState()), [6, 7]);
  });

  await check('the current position comes from the PDF viewer, not stale History state', () => {
    const f = fixture(9);
    f.reader.win.PDFViewerApplication = { pdfViewer: { _location: { pageNumber: 3, top: 10, left: 0 } } };
    assert.equal(pageOf(z._jumpHere(f.reader, f.reader.win)), 2);
    delete f.reader.win.PDFViewerApplication;
    assert.equal(pageOf(z._jumpHere(f.reader, f.reader.win)), 9);
  });

  await check('turning the pref off restores History#save, unregisters and drops the list', () => {
    const f = fixture(6);
    const history = f.reader.primary._history;
    const save = history.save;
    z._syncJumplist(f.reader, f.state);
    assert.notEqual(history.save, save);
    const observerID = z._jumplist.observerID;
    prefs.delete(PREF);
    z._syncJumplist(f.reader, f.state);
    assert.equal(history.save, save);
    assert.equal(observers.unregistered, observerID);
    assert.equal(z._jumplist, null);
  });

  await check('leaving a reader tab records it, unless Ctrl+o/i left it', () => {
    const f = fixture(11);
    observers.length = 0;
    z._registerJumplistTabObserver();
    const notify = observers[0].notify;
    assert.equal(z._jumplistState().tabID, 'tab-A');
    notify('select', 'tab', ['tab-library']);
    assert.deepEqual(pages(z._jumplistState()), [11]);
    f.reader.primary._history._currentLocation = at(19);
    notify('select', 'tab', ['tab-A']);
    z._jumplistState().skipLeaveTabID = 'tab-A';
    notify('select', 'tab', ['tab-library']);
    assert.deepEqual(pages(z._jumplistState()), [11]);
    assert.equal(z._jumplistState().skipLeaveTabID, null);
  });

  await check('/, n, N, * and # record the position before the search', () => {
    const f = fixture(14);
    z._openSearch = () => {};
    z._isSearchActive = () => true;
    z._searchWordUnderCursor = () => {};
    f.reader._internalReader.findNext = () => { f.reader.primary._history._currentLocation = at(15); };
    f.reader._internalReader.findPrevious = () => {};
    z._executeAction('openSearch', f.reader, f.state, f.reader.win);
    z._executeAction('findNext', f.reader, f.state, f.reader.win);
    z._executeAction('searchWordForward', f.reader, f.state, f.reader.win);
    assert.deepEqual(pages(z._jumplistState()), [14, 15]);
  });

  await check('Insert mode and native form inputs keep Ctrl+o/i', () => {
    const f = fixture(2);
    push('A', 9);
    f.state.mode = 'insert';
    for (const value of ['o', 'i']) assert.equal(key(f, value, { ctrlKey: true }).prevented, undefined);
    f.state.mode = 'normal';
    const native = { key: 'o', ctrlKey: true, target: { tagName: 'INPUT' },
      preventDefault() { throw new Error('Native input consumed'); } };
    z._onKeyDown(native, f.reader, f.state, f.reader.win);
    assert.equal(f.reader.primary.navigations.length, 0);
  });

  await check('reader lists are read as arrays and as Maps', () => {
    z._stopJumplist();
    const a = makeReader('A');
    const b = makeReader('B');
    zotero.Reader._readers = [a, b];
    assert.deepEqual(Array.from(z._jumplistReaders(), r => r.itemID), ['A', 'B']);
    zotero.Reader._readers = new Map([['a', a], ['b', b]]);
    assert.deepEqual(Array.from(z._jumplistReaders(), r => r.itemID), ['A', 'B']);
  });

  console.log('Reader jumplist checks passed (' + pass + ' cases).');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
