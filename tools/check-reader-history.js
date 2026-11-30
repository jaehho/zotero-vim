/* global require, __dirname, console, process */
// Ctrl+o / Ctrl+i walk one Vim-style jumplist across reader tabs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

const tabs = { selected: [], select(id) { this.selected.push(id); } };
const opened = [];
const observers = [];
const zotero = {
  debug() {},
  getMainWindow: () => ({ Zotero_Tabs: tabs }),
  Items: { get: id => (id === 'gone' ? null : { id }) },
  Notifier: {
    registerObserver(observer) { observers.push(observer); return 'obs'; },
    unregisterObserver() {},
  },
  Reader: {
    _readers: [],
    getByTabID(id) { return this._readers.find(r => r.tabID === id) || null; },
    async open(itemID) {
      opened.push(itemID);
      const r = makeReader(itemID);
      this._readers.push(r);
      return r;
    },
  },
};
const context = vm.createContext({
  Zotero: zotero, setTimeout() {}, clearTimeout() {},
  Components: { utils: { cloneInto: v => v, unwrap: v => v, exportFunction: f => f } },
});
for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimJumplist.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
}
const z = context.ZoteroVim;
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
    _iframeWindow: win, navigations: [], initializedPromise: Promise.resolve(),
    navigate(location, options) {
      this.navigations.push({ page: location.dest[0], options });
      this._history._currentLocation = location;
    },
  };
  view._history = {
    _currentLocation: at(page), saves: [],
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
function fixture(page = 0) {
  z._jumplist = null;
  tabs.selected.length = 0;
  opened.length = 0;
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

let pass = 0;
async function check(label, fn) {
  await fn();
  pass++;
  console.log('  ok  ' + label);
}

(async () => {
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

  await check('Ctrl+o/i keys navigate the same reader without a history point; counts work', async () => {
    const f = fixture(40);
    for (const p of [3, 9, 17]) z._jumplistMark({ ...f.reader,
      _internalReader: { _lastView: makeView(f.reader.win, p) } }, null);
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
  });

  await check('an entry in another tab selects that tab; a closed one reopens; deleted ones stop', async () => {
    const f = fixture(5);
    const other = makeReader('B', 22);
    zotero.Reader._readers.push(other);
    z._jumplistPush(z._jumplistState(), { itemID: 'C', location: at(8) });
    z._jumplistPush(z._jumplistState(), { itemID: 'B', location: at(12) });
    key(f, 'o', { ctrlKey: true });
    await settle();
    assert.deepEqual(tabs.selected, ['tab-B']);
    assert.equal(z._jumplistState().suppressTabRecord, true);
    assert.equal(lastNav(other.primary), '12 skipHistory');
    key(f, 'o', { ctrlKey: true });
    await settle();
    assert.deepEqual(opened, ['C']);
    const reopened = zotero.Reader._readers.find(r => r.itemID === 'C');
    assert.equal(reopened.primary.navigations.at(-1).page, 8);
    z._jumplist = null;
    z._jumplistPush(z._jumplistState(), { itemID: 'gone', location: at(1) });
    key(f, 'o', { ctrlKey: true });
    await settle();
    assert.deepEqual(opened, ['C']);
  });

  await check('hard history points record the position they leave; transient ones do not', () => {
    const f = fixture(6);
    const state = {};
    const history = f.reader.primary._history;
    z._patchJumplistHistory(f.reader, state);
    z._patchJumplistHistory(f.reader, state);
    history.save(at(7), true);
    assert.equal(z._jumplistState().entries.length, 0);
    history.save(at(30));
    assert.deepEqual(pages(z._jumplistState()), [6]);
    assert.equal(history.saves.length, 2, 'Zotero still gets every save, once');
    z._restoreJumplistHistory(state);
    history.save(at(50));
    assert.deepEqual(pages(z._jumplistState()), [6]);
  });

  await check('leaving a reader tab records it, unless Ctrl+o switched the tab', () => {
    const f = fixture(11);
    observers.length = 0;
    z._registerJumplistTabObserver();
    const notify = observers[0].notify;
    z._jumplistState().tabID = 'tab-A';
    notify('select', 'tab', ['tab-library']);
    assert.deepEqual(pages(z._jumplistState()), [11]);
    f.reader.primary._history._currentLocation = at(19);
    notify('select', 'tab', ['tab-A']);
    z._jumplistState().suppressTabRecord = true;
    notify('select', 'tab', ['tab-library']);
    assert.deepEqual(pages(z._jumplistState()), [11]);
    assert.equal(z._jumplistState().suppressTabRecord, false);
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
    z._jumplistPush(z._jumplistState(), { itemID: 'A', location: at(9) });
    f.state.mode = 'insert';
    for (const value of ['o', 'i']) assert.equal(key(f, value, { ctrlKey: true }).prevented, undefined);
    f.state.mode = 'normal';
    const native = { key: 'o', ctrlKey: true, target: { tagName: 'INPUT' },
      preventDefault() { throw new Error('Native input consumed'); } };
    z._onKeyDown(native, f.reader, f.state, f.reader.win);
    assert.equal(f.reader.primary.navigations.length, 0);
  });

  await check('gg/G commit a native history point once navigation settles', async () => {
    const f = fixture(4);
    let commits = 0;
    f.reader.primary._pushHistoryPoint = async () => { commits++; };
    f.reader.primary.navigateToNextPage = () => {};
    f.reader._internalReader.navigateToLastPage = () => {};
    z._executeAction('lastPage', f.reader, f.state, f.reader.win);
    await f.state._readerHistoryPending;
    assert.equal(commits, 1);
    let finishNavigation;
    f.reader._internalReader.navigate = () => new Promise(resolve => { finishNavigation = resolve; });
    z._executeAction('lastPage', f.reader, f.state, f.reader.win, 2);
    const pending = f.state._readerHistoryPending;
    await Promise.resolve();
    assert.equal(commits, 1, 'counted jump must wait for native navigation');
    finishNavigation();
    await pending;
    assert.equal(commits, 2);
  });

  console.log('Reader history checks passed (' + pass + ' cases).');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
