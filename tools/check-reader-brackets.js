/* global require, __dirname, console */
// Reader bracket chords and caption/figure/table jumps, adapted from the
// upstream check-spacekeys.js / check-reader-outline-picker.js cases.
//
// Local behaviour under test: bare [ / ] keep jumping annotations after a
// short pending timeout, while [a ]a [f ]f [t ]t [s ]s [m ]m are chords.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

let now = 0;
let nextTimer = 1;
const timers = new Map();
function fakeSetTimeout(fn, ms = 0) {
  const id = nextTimer++;
  timers.set(id, { fn, at: now + Math.max(0, Number(ms) || 0) });
  return id;
}
function fakeClearTimeout(id) { timers.delete(id); }
function advance(ms) {
  now += ms;
  for (;;) {
    const due = [...timers.entries()].filter(([, timer]) => timer.at <= now)
      .sort((a, b) => a[1].at - b[1].at);
    if (!due.length) return;
    for (const [id, timer] of due) {
      timers.delete(id);
      timer.fn();
    }
  }
}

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
  setTimeout: fakeSetTimeout,
  clearTimeout: fakeClearTimeout,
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

function fixture() {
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
  const reader = { _internalReader: { _primaryView: { _iframeWindow: pdfWin } } };
  state.reader = reader;
  state.activePdfWin = pdfWin;
  const key = (name, mods = {}) => {
    const event = {
      key: name, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      repeat: false, target: null, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; },
      composedPath() { return []; },
      ...mods,
    };
    z._onKeyDown(event, reader, state, pdfWin);
    return event;
  };
  return { actions, state, key, pdfWin, reader };
}

function run(str, x, y, width = 42) {
  return { str, width, height: 10, transform: [10, 0, 0, 10, x, y] };
}

check('bracket chords are bound while bare brackets still jump annotations', () => {
  const b = z.DEFAULT_BINDINGS;
  assert.equal(b['normal:['], 'prevAnnotation');
  assert.equal(b['normal:]'], 'nextAnnotation');
  assert.equal(b['normal:[a'], 'prevAnnotation');
  assert.equal(b['normal:]a'], 'nextAnnotation');
  assert.equal(b['normal:[f'], 'prevFigure');
  assert.equal(b['normal:]f'], 'nextFigure');
  assert.equal(b['normal:[t'], 'prevTable');
  assert.equal(b['normal:]t'], 'nextTable');
  assert.equal(b['normal:[s'], 'prevHeading');
  assert.equal(b['normal:]s'], 'nextHeading');
  assert.equal(b['normal:[m'], 'prevBookmark');
  assert.equal(b['normal:]m'], 'nextBookmark');
  assert.equal(b['normal: fg'], 'readerCaptionPick');
  for (const m of ['_traverseReaderTargets', '_goToReaderCaption', '_readerCaptionTargets',
    '_readerCaptionLabel', '_readerCaptionRegion', '_readerPdfPageCaptions']) {
    assert.equal(typeof z[m], 'function', m);
  }
});

check('a bare bracket waits briefly, then jumps annotations', () => {
  const f = fixture();
  assert.equal(f.key(']').prevented, true);
  assert.equal(f.state.keyBuffer, ']');
  advance(399);
  assert.deepEqual(f.actions, []);
  assert.equal(f.state.keyBuffer, ']');
  advance(21);
  assert.deepEqual(f.actions, [{ action: 'nextAnnotation', count: 0 }]);
  assert.equal(f.state.keyBuffer, '');
  assert.equal(f.state.countBuffer, '');
  assert.equal(timers.size, 0);
});

check('counts survive the bracket timeout', () => {
  const f = fixture();
  f.key('2');
  f.key('[');
  assert.equal(f.state.countBuffer, '2');
  advance(420);
  assert.deepEqual(f.actions, [{ action: 'prevAnnotation', count: 2 }]);
  assert.equal(f.state.countBuffer, '');
});

check('suffix chords run immediately without the annotation jump', () => {
  const cases = [
    ['[', 'a', 'prevAnnotation'], [']', 'a', 'nextAnnotation'],
    ['[', 'f', 'prevFigure'], [']', 'f', 'nextFigure'],
    ['[', 't', 'prevTable'], [']', 't', 'nextTable'],
    ['[', 's', 'prevHeading'], [']', 's', 'nextHeading'],
    ['[', 'm', 'prevBookmark'], [']', 'm', 'nextBookmark'],
  ];
  for (const [bracket, suffix, action] of cases) {
    const f = fixture();
    f.key(bracket);
    f.key(suffix);
    assert.deepEqual(f.actions, [{ action, count: 0 }], bracket + suffix);
    assert.equal(f.state.keyBuffer, '');
    assert.equal(timers.size, 0);
  }
  assert.equal(typeof z._openTOCPicker, 'function');
});

check('any other key runs the legacy annotation jump first, then the key', () => {
  const f = fixture();
  f.key('[');
  f.key('j');
  assert.deepEqual(f.actions, [
    { action: 'prevAnnotation', count: 0 },
    { action: 'scrollDown', count: 0 },
  ]);
  assert.equal(f.state.keyBuffer, '');
});

check('pressing the other bracket jumps, then starts a new pending chord', () => {
  const f = fixture();
  f.key('[');
  f.key(']');
  assert.deepEqual(f.actions, [{ action: 'prevAnnotation', count: 0 }]);
  assert.equal(f.state.keyBuffer, ']');
  advance(420);
  assert.deepEqual(f.actions, [
    { action: 'prevAnnotation', count: 0 },
    { action: 'nextAnnotation', count: 0 },
  ]);
});

check('Escape cancels a pending bracket without jumping', () => {
  const f = fixture();
  f.key('[');
  const escape = f.key('Escape');
  assert.equal(escape.prevented, true);
  assert.equal(f.state.keyBuffer, '');
  assert.deepEqual(f.actions, []);
  advance(1000);
  assert.deepEqual(f.actions, []);
});

check('Insert mode and existing z/m mark chords keep their own timing', () => {
  const insert = fixture();
  insert.state.mode = 'insert';
  insert.key('[');
  assert.equal(insert.state.keyBuffer, '');
  advance(1000);
  assert.deepEqual(insert.actions, []);

  const zed = fixture();
  zed.key('z');
  advance(1000);
  assert.equal(zed.state.keyBuffer, 'z');
  advance(200);
  assert.equal(zed.state.keyBuffer, '');
  assert.deepEqual(zed.actions, []);

  const mark = fixture();
  mark.key('m');
  assert.equal(mark.state.keyBuffer, 'm');
  mark.key('j');
  assert.deepEqual(mark.actions, []);   // _setMark is stubbed out by the fixture

  const recolor = fixture();
  recolor.key('z');
  recolor.key('y');
  assert.deepEqual(recolor.actions, [{ action: 'recolorYellow', count: 0 }]);
});

check('caption labels cover figures, tables, roman numerals and Chinese', () => {
  assert.deepEqual(
    (({ kind, label }) => ({ kind, label }))(z._readerCaptionLabel('Figure 2. Setup')),
    { kind: 'figure', label: '2' });
  assert.deepEqual(
    (({ kind, label }) => ({ kind, label }))(z._readerCaptionLabel('Fig. A1 — Trials')),
    { kind: 'figure', label: 'A1' });
  assert.deepEqual(
    (({ kind, label }) => ({ kind, label }))(z._readerCaptionLabel('TABLE IV: Outcomes')),
    { kind: 'table', label: 'IV' });
  assert.deepEqual(
    (({ kind, label }) => ({ kind, label }))(z._readerCaptionLabel('图 3 实验结果')),
    { kind: 'figure', label: '3' });
  assert.equal(z._readerCaptionLabel('A figure is shown below'), null);
});

check('caption text lines and reference filtering match upstream cases', () => {
  const lines = z._readerPdfTextLines([
    run('Figure', 30, 720, 31), run('2. Setup', 64, 720),
    run('Figure 2 shows the equipment', 280, 720, 160),
    run('See Table 1 for the baseline.', 30, 680, 130),
    run('TABLE IV', 280, 680),
    run('Outcome metrics', 273, 665, 56),
  ]);
  const captions = z._readerPdfPageCaptions([], 2, lines);
  assert.equal(JSON.stringify(captions.map(c => [c.kind, c.label, c.title])), JSON.stringify([
    ['figure', '2', 'Figure 2. Setup'],
    ['table', 'IV', 'TABLE IV Outcome metrics'],
  ]));
  assert.equal(captions[0].pageIndex, 2);
  assert.ok(captions[0].rect[2] > captions[0].rect[0]);
});

check('figure panels pair across a small gap while prose stays out', () => {
  const caption = { kind: 'figure', rect: [40, 610, 300, 640] };
  const image = rect => ({ rect, type: 'image' });
  const painted = [
    image([40, 658, 160, 735]), image([171, 658, 300, 735]),
    image([313, 652, 560, 739]),
  ];
  const labels = [{ x: 54, right: 135, y: 646, height: 7, text: '(a) First panel' }];
  const paired = z._readerCaptionRegion(caption, [caption], { painted, lines: labels }, []);
  assert.deepEqual(Array.from(paired), [40, 610, 300, 735]);
  const prose = [{ x: 40, right: 300, y: 647, height: 8,
    text: 'An unrelated line of body text fills the column.' }];
  assert.deepEqual(Array.from(
    z._readerCaptionRegion(caption, [caption], { painted, lines: prose }, [])), caption.rect);
});

check('table rules and distinct cell columns pair the body below its title', () => {
  const caption = { kind: 'table', rect: [135, 665, 235, 689] };
  const path = y => ({ rect: [40, y, 290, y + 0.4], type: 'path' });
  const painted = [path(656), path(635), path(582)];
  const lines = [{ x: 50, right: 91, y: 608, height: 8, text: 'Baseline' },
    { x: 128, right: 149, y: 608, height: 8, text: '4.8' }];
  const region = z._readerCaptionRegion(caption, [caption], { painted, lines }, []);
  assert.deepEqual(Array.from(region), [40, 582, 290, 689]);
});

check('heading cue text matches printed section numbers and wrapped lines', () => {
  const lines = [
    { x: 40, right: 120, y: 720, height: 10, text: '2.1 Methods and' },
    { x: 40, right: 95, y: 707, height: 10, text: 'Materials' },
    { x: 40, right: 150, y: 680, height: 10, text: 'Methods and Materials' },
  ];
  const rect = z._readerHeadingTextRect('2.1 Methods and Materials', lines,
    { top: 730, left: 40 });
  assert.ok(rect);
  assert.equal(rect[0], 40);
  assert.ok(rect[3] > 720);
});

check('caption picker rows search by label, title and page', () => {
  const item = z._readerCaptionPickerItem({ kind: 'figure', label: '2', pageIndex: 2,
    title: 'Figure 2. Setup' });
  assert.ok(item.searchStr.includes('fig'));
  assert.ok(item.searchStr.includes('p. 3'));
  assert.ok(item.display.includes('Figure 2'));
  const matches = (query) => {
    const q = query.toLowerCase().trim();
    let index = 0;
    for (const c of q) {
      const found = item.searchStr.indexOf(c, index);
      if (found < 0) return false;
      index = found + 1;
    }
    return true;
  };
  assert.equal(matches('fig 2'), true);
  assert.equal(matches('p. 3'), true);
  assert.equal(matches('图'), true);
  assert.equal(matches('table'), false);
});

(async () => {
  const figureJump = await (async () => {
    const f = fixture();
    const calls = [];
    const properties = new Map();
    const attributes = new Map();
    const div = {
      style: {
        setProperty: (key, value) => properties.set(key, value),
        removeProperty: key => properties.delete(key),
      },
      setAttribute: (key, value) => attributes.set(key, value),
      removeAttribute: key => attributes.delete(key),
      offsetWidth: 0,
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
    };
    const viewport = {
      width: 612, height: 792, viewBox: [0, 0, 612, 792],
      convertToViewportPoint: (x, y) => [x, 792 - y],
      convertToPdfPoint: (x, y) => [x, 792 - y],
    };
    const page = { viewport, div };
    const pdfDoc = { numPages: 2, getPage: async () => ({ getTextContent: async () => ({ items: [] }),
      view: [0, 0, 612, 792] }) };
    const viewer = {
      currentPageNumber: 1, currentScale: 1,
      container: { clientWidth: 600, clientHeight: 800, scrollTop: 0, scrollLeft: 0 },
      getPageView: () => page,
      scrollPageIntoView: dest => calls.push(dest),
    };
    f.pdfWin.PDFViewerApplication = { pdfDocument: pdfDoc, pdfViewer: viewer };
    f.pdfWin.pdfjsLib = undefined;
    const caption = { kind: 'figure', label: '1', title: 'Figure 1. Setup',
      pageIndex: 0, left: 40, top: 700, rect: [40, 670, 260, 700] };
    const table = { kind: 'table', label: '1', title: 'Table 1. Results',
      pageIndex: 1, left: 50, top: 600, rect: [50, 570, 300, 600] };
    z._readerTargetCache(f.state, f.pdfWin).captions = [caption, table];
    await z._traverseReaderTargets(f.state, f.reader, f.pdfWin, 'figure', 1);
    assert.equal(f.state._readerLastJumps.get(f.pdfWin).entry, caption);
    await z._traverseReaderTargets(f.state, f.reader, f.pdfWin, 'figure', 1);
    assert.equal(f.state._readerLastJumps.get(f.pdfWin).entry, caption);   // only one figure: wraps
    assert.equal(calls.length, 2);
    assert.equal(attributes.get('data-zv-jump-cue'), '');
    const inset = properties.get('--zv-jump-cue-inset');
    assert.ok(inset && inset.endsWith('%'));
    z._clearReaderJumpCue(f.state, f.pdfWin);
    assert.equal(attributes.size, 0);
    return true;
  })();
  assert.equal(figureJump, true);

  const anchor = await (async () => {
    const f = fixture();
    const pdfDoc = { getPage: async () => ({ getTextContent: async () => ({ items: [] }) }) };
    f.pdfWin.PDFViewerApplication = {
      pdfDocument: pdfDoc,
      pdfViewer: {
        container: { clientWidth: 300, clientHeight: 400 },
        getPageView: () => ({ viewport: {
          convertToViewportPoint: () => { throw new Error('Unavailable viewport transform'); },
        } }),
        scrollPageIntoView: dest => f.pdfWin.scrollPageIntoView = dest,
      },
    };
    const moved = await z._goToReaderCaption(f.state, f.reader, f.pdfWin,
      { pageIndex: 1, kind: 'table', left: 60, top: 630, rect: [60, 610, 220, 630] });
    assert.equal(moved, true);
    assert.deepEqual(f.pdfWin.scrollPageIntoView, {
      pageNumber: 2, destArray: [null, { name: 'XYZ' }, 60, 630, null],
    });
    return true;
  })();
  assert.equal(anchor, true);
  console.log('Reader bracket/caption checks passed (' + (pass + 1) + ' cases).');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
