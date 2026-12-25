/* global require, __dirname, console */
// A comment typed in Vim Mode's box is saved when its tab closes, also when
// the closed page can no longer be read.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let autosave = null;
const context = vm.createContext({
  Zotero: { debug() {} },
  zvLogFile() {}, setTimeout: fn => { autosave = fn; return 1; }, clearTimeout() {},
});
const root = path.join(__dirname, '..');
for (const file of ['zoteroVim.js', 'zoteroVimReader.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', file), 'utf8'), context);
}
const z = context.ZoteroVim;

function fixture() {
  const item = { deleted: false, annotationComment: 'before', saves: 0,
    async saveTx() { this.saves++; } };
  context.Zotero.Items = { get: () => item };
  const page = { text: 'before', closed: false };
  const state = { lastAnnotationKey: 'A', _commentItemID: 7, _commentLibraryID: 1,
    _commentOverlayInput: { get value() {
      if (page.closed) throw new TypeError("can't access dead object");
      return page.text;
    } } };
  return { item, page, state, type(text) {
    page.text = text;
    z._scheduleAnnotationCommentAutosave(state);   // the box's input listener
  } };
}

const checks = {
  'text typed before the tab closed is saved': async () => {
    const f = fixture();
    f.type('my comment');
    f.page.closed = true;
    assert.equal(await z._saveAndCloseAnnotationCommentOverlay(f.state), true);
    assert.equal(f.item.annotationComment, 'my comment');
  },
  'a comment emptied before the tab closed is emptied': async () => {
    const f = fixture();
    f.type('');
    f.page.closed = true;
    await z._saveAndCloseAnnotationCommentOverlay(f.state);
    assert.equal(f.item.annotationComment, '');
  },
  'a closed box nobody typed in changes nothing': async () => {
    const f = fixture();
    f.page.closed = true;
    await z._saveAndCloseAnnotationCommentOverlay(f.state);
    assert.deepEqual([f.item.annotationComment, f.item.saves], ['before', 0]);
  },
  'a text already autosaved does not replace a newer comment': async () => {
    const f = fixture();
    f.type('v1');
    await autosave();
    assert.equal(f.item.annotationComment, 'v1');
    f.item.annotationComment = 'v2, from sync';
    f.page.closed = true;
    await z._saveAndCloseAnnotationCommentOverlay(f.state);
    assert.equal(f.item.annotationComment, 'v2, from sync');
  },
  'text typed while the autosave runs is kept': async () => {
    const f = fixture();
    f.type('v1');
    f.item.saveTx = async () => f.type('v1 and more');
    await autosave();
    f.item.saveTx = async () => {};
    f.page.closed = true;
    await z._saveAndCloseAnnotationCommentOverlay(f.state);
    assert.equal(f.item.annotationComment, 'v1 and more');
  },
  'while the page is open its box decides': async () => {
    const f = fixture();
    f.type('typed');
    f.page.text = 'completed by another plugin';
    await z._saveAndCloseAnnotationCommentOverlay(f.state);
    assert.equal(f.item.annotationComment, 'completed by another plugin');
  },
};

(async () => {
  for (const [label, check] of Object.entries(checks)) {
    await check();
    console.log('  ok  ' + label);
  }
  console.log(Object.keys(checks).length + ' reader comment save checks passed.');
})();
