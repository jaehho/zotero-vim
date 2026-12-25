/* global require, __dirname, console */
// dd, the z colours and the comment act on the annotation selected in the
// reader, never on one Vim Mode only remembers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({
  Zotero: { debug() {}, locale: 'en-US' },
  Services: { focus: {}, prefs: { getPrefType: () => 0 } },
  Components: { utils: { cloneInto: value => value } },
  zvLogFile() {}, setTimeout: () => 1, clearTimeout() {},
});
const root = path.join(__dirname, '..');
for (const file of ['zoteroVim.js', 'zoteroVimReader.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', file), 'utf8'), context);
}
const z = context.ZoteroVim;

function fixture({ remembered, selected, readerDeletes = 1, locked = false }) {
  const items = ['A', 'B'].map(key => ({ key, deleted: false, annotationColor: 'old',
    annotationType: 'highlight', annotationSortIndex: '00000|' + key,
    async saveTx() {}, async eraseTx() { throw new Error('erased behind the reader'); } }));
  context.Zotero.Items = { get: () => ({ getAnnotations: () => items }) };
  const deleted = [];
  const internal = { _state: { selectedAnnotationIDs: selected,
    annotations: items.map(({ key }) => ({ id: key, readOnly: locked })) },
    deleteAnnotations(ids) { deleted.push(...ids); return readerDeletes; },
    setSelectedAnnotations(ids) { internal._state.selectedAnnotationIDs = ids; } };
  const status = [];
  z._showStatus = (_state, message) => status.push(message);
  return { items, deleted, status, reader: { itemID: 1, _iframeWindow: {}, _internalReader: internal },
    state: { mode: 'normal', marks: {}, lastAnnotationKey: remembered } };
}

const checks = {
  'dd deletes the selected annotation through the reader': async () => {
    const f = fixture({ remembered: 'A', selected: ['B'] });
    await z._deleteAnnotation(f.state, f.reader);
    assert.deepEqual(f.deleted, ['B']);
    assert.match(f.status.at(-1), /^✓/);
  },
  'dd deletes nothing with none or several selected': async () => {
    for (const selected of [[], ['A', 'B']]) {
      const f = fixture({ remembered: 'A', selected });
      await z._deleteAnnotation(f.state, f.reader);
      assert.deepEqual(f.deleted, []);
      assert.match(f.status.at(-1), /^✗/);
    }
  },
  'dd does not claim a delete the reader refused': async () => {
    const f = fixture({ remembered: 'A', selected: ['A'], readerDeletes: 0 });
    await z._deleteAnnotation(f.state, f.reader);
    assert.match(f.status.at(-1), /^✗/);
  },
  "dd leaves another person's annotation in a group library": async () => {
    const f = fixture({ remembered: null, selected: ['B'], locked: true });
    await z._deleteAnnotation(f.state, f.reader);
    assert.deepEqual(f.deleted, []);
    assert.match(f.status.at(-1), /^✗/);
  },
  '] passes over an annotation the reader has deleted but not yet erased': async () => {
    const f = fixture({ remembered: null, selected: [] });
    f.reader._internalReader._state.annotations.shift();
    await z._navigateAnnotation(f.state, f.reader, 1);
    assert.deepEqual([...f.reader._internalReader._state.selectedAnnotationIDs], ['B']);
  },
  'a mark binds to the selected annotation, or to none': async () => {
    const f = fixture({ remembered: 'A', selected: ['B'] });
    z._markPosition = () => ({ pageIndex: 0, ratio: 0 });
    z.getPref = (_name, fallback) => fallback;
    await z._setMark(f.state, f.reader, {}, 'a');
    f.reader._internalReader._state.selectedAnnotationIDs = [];
    await z._setMark(f.state, f.reader, {}, 'b');
    assert.deepEqual([f.state.marks.a.key, f.state.marks.b.key], ['B', null]);
  },
  'i with nothing selected lets keys through to Zotero': async () => {
    const f = fixture({ remembered: 'A', selected: [] });
    f.state.reader = f.reader;
    z.isModeEnabled = () => true;
    z._hasTextSelection = () => false;
    z._setMode = (state, mode) => { state.mode = mode; };
    z.getBindings = () => ({});
    z._executeAction('enterInsert', f.reader, f.state, {});
    assert.equal(z._readerConsumesKey(f.state, 'x'), false);
  },
  'a colour goes to the selected annotation, or to none': async () => {
    const f = fixture({ remembered: 'A', selected: ['B'] });
    await z._recolorAnnotation(f.state, f.reader, 'new');
    assert.deepEqual(f.items.map(item => item.annotationColor), ['old', 'new']);
    f.reader._internalReader._state.selectedAnnotationIDs = [];
    await z._recolorAnnotation(f.state, f.reader, 'newer');
    assert.deepEqual(f.items.map(item => item.annotationColor), ['old', 'new']);
    assert.equal(z._annotationStyleTarget(f.state, f.reader), null);
  },
  'the comment box opens for the selected annotation': async () => {
    const f = fixture({ remembered: 'A', selected: ['B'] });
    const resolved = [];
    const resolve = z._resolveAnnotationItem;
    z._resolveAnnotationItem = async (_reader, key) => {
      resolved.push(key);
      f.state._insertSessionID++;   // stop before the box is built
    };
    z._setMode = (state, mode) => { state.mode = mode; };
    await z._enterAnnotationInsertMode(f.state, f.reader);
    await z._enterAnnotationInsertMode(f.state, f.reader, { annotationKey: 'NEW' });
    z._resolveAnnotationItem = resolve;
    assert.deepEqual(resolved, ['B', 'NEW']);
  },
  'a jump to a mark selects its annotation': async () => {
    const f = fixture({ remembered: null, selected: ['B'] });
    f.state.marks.a = { key: 'A', pageIndex: 0, ratio: 0 };
    z._viewHasPageNav = () => true;
    z._instantPageFlip = z._scrollToPageRatio = () => {};
    z._getScrollContainer = () => null;
    z._annotationPageRatio = async () => ({ pageIndex: null, ratio: 0 });
    z._recordReaderHistoryPoint = () => {};
    await z._jumpMark(f.state, f.reader, {}, 'a');
    assert.deepEqual([...f.reader._internalReader._state.selectedAnnotationIDs], ['A']);
  },
  'a jump that cannot select its annotation leaves none selected': async () => {
    const jump = async (f) => {
      f.state.marks.a = { key: 'A', pageIndex: 0, ratio: 0 };
      await z._jumpMark(f.state, f.reader, {}, 'a');
      return [...f.reader._internalReader._state.selectedAnnotationIDs];
    };
    const deletedInReader = fixture({ remembered: null, selected: ['B'] });
    deletedInReader.reader._internalReader._state.annotations.shift();
    assert.deepEqual(await jump(deletedInReader), []);
    z._viewHasPageNav = () => false;
    assert.deepEqual(await jump(fixture({ remembered: null, selected: ['B'] })), []);
  },
  'dd refuses an annotation a sync has removed': async () => {
    const f = fixture({ remembered: null, selected: ['A'] });
    f.reader._internalReader._state.annotations.shift();
    await z._deleteAnnotation(f.state, f.reader);
    assert.deepEqual(f.deleted, []);
    assert.match(f.status.at(-1), /^✗/);
  },
};

(async () => {
  for (const [label, check] of Object.entries(checks)) {
    await check();
    console.log('  ok  ' + label);
  }
  console.log(Object.keys(checks).length + ' reader annotation target checks passed.');
})();
