/* global require, __dirname, console */
// Regression checks for the visible-link hint module. Kept DOM-light: the
// geometry/text-layer paths are exercised in the real reader, while the pure
// resolvers and overlay adapters are verified here.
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
for (const name of ['zoteroVim.js', 'zoteroVimReader.js', 'zoteroVimLinks.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', name), 'utf8'), context);
}
const z = context.ZoteroVim;

const plain = value => JSON.parse(JSON.stringify(value));

let pass = 0;
async function check(label, fn) {
  await fn();
  pass++;
  console.log('  ok  ' + label);
}

(async () => {
  await check('external destinations use the protocols PDF.js supports', () => {
    for (const url of ['https://example.org/a', 'http://example.org', 'ftp://x/y',
      'mailto:a@b.c', 'tel:+123']) {
      assert.equal(z._readerLinkURL(url), url);
    }
    for (const value of ['javascript:alert(1)', 'file:///etc/passwd', 'doi:10.1/x',
      '', null, 42]) {
      assert.equal(z._readerLinkURL(value), null);
    }
  });

  await check('link positions validate pages and copy finite rects', () => {
    assert.deepEqual(
      plain(z._readerLinkPosition({ pageIndex: 1, rects: [[1, 2, 3, 4], [5, 6]] }, 3)),
      { pageIndex: 1, rects: [[1, 2, 3, 4]] });
    assert.equal(z._readerLinkPosition({ pageIndex: 3, rects: [[1, 2, 3, 4]] }, 3), null);
    assert.equal(z._readerLinkPosition({ pageIndex: 0, rects: [] }, 3), null);
    assert.equal(z._readerLinkPosition({ pageIndex: 0.5, rects: [[1, 2, 3, 4]] }, 3), null);
    const rects = [[1, 2, 3, 4]];
    const source = z._readerLinkPosition({ pageIndex: 0, rects }, 3);
    assert.notEqual(source.rects, rects);
    assert.equal(z._readerLinkPositionKey(source), '0:10,20,30,40');
  });

  await check('text identifiers keep exact offsets and normalise DOI/arXiv links', () => {
    const found = [...z._readerTextIdentifiers(
      'See https://example.org/a_(b). DOI 10.1000/xyz. arXiv 2401.01234v2.'
    )].map(item => ({ start: item.start, end: item.end, url: item.url }));
    assert.deepEqual(plain(found), [
      { start: 4, end: 29, url: 'https://example.org/a_(b)' },
      { start: 35, end: 46, url: 'https://doi.org/10.1000/xyz' },
      { start: 54, end: 66, url: 'https://arxiv.org/abs/2401.01234v2' },
    ]);
    assert.deepEqual(plain([...z._readerTextIdentifiers('value 10/1234')]), []);
  });

  await check('hint labels stay prefix-free and reserve continuation keys', () => {
    const labels = z._flashLabels(40, new Set(['y']));
    assert.equal(labels.length, 40);
    assert.ok(labels.every(label => !label.startsWith('y')));
    assert.equal(new Set(labels).size, labels.length);
    for (const a of labels) {
      assert.ok(!labels.some(b => b !== a && b.startsWith(a)), a + ' prefixes another label');
    }
    assert.deepEqual(plain(z._flashLabels(3, new Set(['a', 's', 'd', 'f', 'j', 'k', 'l',
      'g', 'h', 'q', 'w', 'e', 'r', 't', 'u', 'i', 'o', 'p', 'z', 'x', 'c', 'v',
      'b', 'n', 'm', 'y']))), []);
  });

  await check('citation overlays expose every bibliography entry', () => {
    const refs = z._readerCitationReferences({
      references: [
        { index: '2', position: { pageIndex: 1, rects: [[1, 2, 3, 4]] },
          chars: [{ c: 'S' }, { c: 'm' }, { c: 'i' }, { c: 't' }, { c: 'h' }] },
        { index: '7', position: { pageIndex: 1, rects: [[9, 9, 10, 10]] } },
        { index: '3', position: { pageIndex: 0, rects: [[1, 2, 3, 4]] },
          chars: [{ c: 'D' }, { c: 'o' }, { c: 'e' }] },
      ],
    }, 2);
    assert.deepEqual(plain(refs.map(ref => ref.text)), ['[2] Smith', '', '[3] Doe']);
  });

  await check('native overlays yield external, citation and internal targets', () => {
    const ui = {
      pdfDoc: { numPages: 3 },
      view: { _pdfPages: { 0: { overlays: [
        { type: 'external-link', url: 'https://example.org',
          position: { pageIndex: 0, rects: [[10, 10, 20, 20]] } },
        { type: 'citation', position: { pageIndex: 0, rects: [[30, 10, 40, 20]] },
          references: [{ index: '1', position: { pageIndex: 1, rects: [[5, 5, 15, 15]] },
            chars: [{ c: 'D' }, { c: 'o' }, { c: 'e' }] }] },
        { type: 'internal-link', position: { pageIndex: 0, rects: [[50, 10, 60, 20]] },
          destinationPosition: { pageIndex: 2, rects: [[1, 2, 3, 4]] } },
        { type: 'external-link', url: 'javascript:alert(1)',
          position: { pageIndex: 0, rects: [[70, 10, 80, 20]] } },
      ] } } },
    };
    const targets = z._readerNativeLinkTargets(ui, 0);
    assert.deepEqual(plain(targets.map(target => Object.keys(target).sort())), [
      ['references', 'source'],
      ['parsed', 'source', 'url'],
      ['position', 'source'],
    ]);
    assert.equal(targets[1].url, 'https://example.org');
    assert.equal(targets[0].references[0].text, '[1] Doe');
    assert.deepEqual(plain(targets[2].position), { pageIndex: 2, rects: [[1, 2, 3, 4]] });
  });

  await check('authored PDF links fill pages Zotero has not parsed yet', async () => {
    const page = {
      getTextContent() { return { items: [] }; },
      getAnnotations() {
        return [
          { subtype: 'Link', rect: [0, 0, 10, 10], url: 'https://example.org' },
          { subtype: 'Link', rect: [10, 10, 20, 20], dest: 'cite.1' },
          { subtype: 'Link', rect: [20, 20, 30, 30], url: 'https://hidden.example', hidden: true },
          { subtype: 'Text', rect: [30, 30, 40, 40], url: 'https://ignored.example' },
        ];
      },
    };
    const ui = { pdfDoc: { numPages: 1, getPage: async () => page }, pdfWin: {} };
    const targets = await z._readerAuthoredLinkTargets(ui, 0);
    assert.deepEqual(plain(targets.map(target => target.url || target.dest)),
      ['https://example.org', 'cite.1']);
    assert.equal(targets[1].text, 'cite.1');
  });

  await check('key ownership follows labels, preview marks and navigation keys', () => {
    const state = { _readerLinkHints: { pdfWin: {}, badges: [] } };
    assert.equal(z._readerLinkHintOwnsKey(state, 'a'), true);
    assert.equal(z._readerLinkHintOwnsKey(state, 'escape'), true);
    assert.equal(z._readerLinkHintOwnsKey(state, 'backspace'), true);
    assert.equal(z._readerLinkHintOwnsKey(state, 'tab'), false);
    state._readerLinkHints.linkPreview = { choices: [{}, {}] };
    assert.equal(z._readerLinkHintOwnsKey(state, ' '), true);
    assert.equal(z._readerLinkHintOwnsKey(state, 'ctrl+j'), true);
    assert.equal(z._readerLinkHintOwnsKey(state, 'ctrl+k'), true);
  });

  console.log('Reader link-hint checks passed (' + pass + ' cases).');
})();
