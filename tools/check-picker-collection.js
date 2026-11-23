/* global require, __dirname, console, process */
// Run with: node tools/check-picker-collection.js
// Regression for issue #12: Zotero 10 removed the singular
// CollectionTree#getSelectedCollection() for multi-row selections (it throws),
// which broke <leader>fb (fuzzy picker — current collection).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'content/zoteroVim.js'), 'utf8');
const main = fs.readFileSync(path.join(root, 'content/zoteroVimMain.js'), 'utf8');

let getAllCalls = 0;
let singularCalls = 0;

const context = vm.createContext({
  Services: { focus: {} },
  Zotero: {
    debug() {},
    Libraries: { userLibraryID: 1 },
    Items: {
      async getAll() {
        getAllCalls++;
        throw new Error('should not fall back to every item');
      },
    },
  },
});
vm.runInContext(core, context);
vm.runInContext(main, context);
const plugin = context.ZoteroVim;

const item = id => ({ id, isAttachment: () => false });
const [a, b, c] = [item(1), item(2), item(3)];
const coll = (items) => ({ getChildItems: () => items });

let pass = 0;
async function check(label, fn) {
  await fn();
  pass++;
  console.log('  ok  ' + label);
}

(async () => {
  await check('multi-selected collections are unioned without duplicates', async () => {
    const win = {
      ZoteroPane: {
        collectionsView: {
          getSelectedCollections: () => [coll([a, b]), coll([b, c])],
          getSelectedCollection() {
            singularCalls++;
            throw new Error('CollectionTree#getSelectedCollection() was removed');
          },
        },
      },
    };
    const items = await plugin._collectionPickerItems(win, 1);
    assert.equal(items.map(i => i.id).join(','), '1,2,3');
    assert.equal(singularCalls, 0, 'must not call the removed singular accessor');
    assert.equal(getAllCalls, 0, 'must not load the whole library');
  });

  await check('library / saved-search rows use the items on screen', async () => {
    const win = {
      ZoteroPane: {
        collectionsView: { getSelectedCollections: () => [] },
        itemsView: { rowProvider: { rows: [
          { ref: a },
          { ref: null },
          { ref: { libraryID: 1 }, isObjectRow: false },  // library header
          { ref: c },
        ] } },
      },
    };
    const items = await plugin._collectionPickerItems(win, 1);
    assert.equal(items.map(i => i.id).join(','), '1,3');
    assert.equal(getAllCalls, 0);
  });

  await check('older Zotero without the plural accessor still works', async () => {
    singularCalls = 0;
    const win = {
      ZoteroPane: {
        collectionsView: {
          getSelectedCollection() {
            singularCalls++;
            return coll([a]);
          },
        },
      },
    };
    const items = await plugin._collectionPickerItems(win, 1);
    assert.equal(items.map(i => i.id).join(','), '1');
    assert.equal(singularCalls, 1);
    assert.equal(getAllCalls, 0);
  });

  await check('a throwing accessor falls back to on-screen rows, not all items', async () => {
    const win = {
      ZoteroPane: {
        collectionsView: {
          getSelectedCollections() { throw new Error('boom'); },
        },
        itemsView: { _rows: [{ ref: b }] },
      },
    };
    const items = await plugin._collectionPickerItems(win, 1);
    assert.equal(items.map(i => i.id).join(','), '2');
    assert.equal(getAllCalls, 0);
  });

  console.log('Picker collection checks passed (' + pass + ' cases).');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
