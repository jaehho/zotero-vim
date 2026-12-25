/* global Zotero, Services, Components, IOUtils, PathUtils */
/* eslint-disable no-unused-vars */

// Live suite for Vim Mode, installed only into the throwaway profile that
// scripts/live-test.sh builds. Keys go in through nsITextInputProcessor, so
// they are trusted events like a keyboard's; synthetic dispatchEvent keys are
// not, and Zotero's reader ignores some of those.

const ARM = 'zotero-vim-livetest.json';
const NOTE_VIM_PREF = 'extensions.zotero-vim@zotero-vim.noteEditor.enabled';
// scripts/live-test.sh turns the jumplist on; the last check turns it off.
const JUMPLIST_PREF = 'extensions.zotero-vim@zotero-vim.reader.jumplist';
const KEYCODES = { Shift: 16, Control: 17, Escape: 27, Enter: 13 };
const SETTLE_MS = 700;
// Zotero's find popup selects its text 100 ms after it opens (toggleFindPopup).
const FIND_SELECT_MS = 250;

const delay = ms => Zotero.Promise.delay(ms);

async function waitFor(fn, what, timeout = 8000, describe = null) {
  const start = Date.now();
  for (;;) {
    let value;
    try { value = fn(); } catch (_) {}
    if (value) return value;
    if (Date.now() - start > timeout) {
      let state = '';
      try { state = describe ? ' (' + describe() + ')' : ''; } catch (e) { state = ' (' + e + ')'; }
      throw new Error('timed out waiting for ' + what + state);
    }
    await delay(50);
  }
}

function describeFind(reader) {
  const od = reader._iframeWindow.document;
  const input = od.querySelector('.find-popup input');
  const f = findState(reader);
  return `page ${page(reader)}, box ${JSON.stringify(input?.value)}, focused ${od.activeElement === input}, `
    + `query ${JSON.stringify(f.query)}, active ${f.active}, popupOpen ${f.popupOpen}, `
    + `total ${f.result?.total}`;
}

/** spec: one character ('j', 'G', '/', '5'), a key name ('Escape', 'Enter'), or 'C-o'. */
function press(win, spec) {
  let key = spec;
  const mods = [];
  if (/^C-.$/.test(spec)) { mods.push('Control'); key = spec[2]; }
  if (key.length === 1 && key !== key.toLowerCase()) mods.push('Shift');
  let code, keyCode;
  if (/^[a-z]$/i.test(key)) { code = 'Key' + key.toUpperCase(); keyCode = key.toUpperCase().charCodeAt(0); }
  else if (/^[0-9]$/.test(key)) { code = 'Digit' + key; keyCode = key.charCodeAt(0); }
  else if (key === '/') { code = 'Slash'; keyCode = 191; }
  else if (key === ']') { code = 'BracketRight'; keyCode = 221; }
  else if (key === ' ') { code = 'Space'; keyCode = 32; }
  else if (key === '`') { code = 'Backquote'; keyCode = 192; }
  else { code = key; keyCode = KEYCODES[key] || 0; }
  // KeyboardEvent from a chrome window: one built from a content window loses
  // its key when TIP reads it across compartments.
  const KE = Zotero.getMainWindow().KeyboardEvent;
  const tip = Components.classes['@mozilla.org/text-input-processor;1']
    .createInstance(Components.interfaces.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(win)) throw new Error('text input processor refused');
  for (const m of mods) tip.keydown(new KE('', { key: m, code: m + 'Left', keyCode: KEYCODES[m] }));
  tip.keydown(new KE('', { key, code, keyCode }));
  tip.keyup(new KE('', { key, code, keyCode }));
  for (const m of mods.reverse()) tip.keyup(new KE('', { key: m, code: m + 'Left', keyCode: KEYCODES[m] }));
}

async function keys(win, ...specs) {
  for (const spec of specs) {
    win.focus();
    press(win, spec);
    await delay(60);
  }
}

const pdfOf = reader => reader._internalReader._primaryView._iframeWindow;
const page = reader => pdfOf(reader).PDFViewerApplication.page;
const pageCount = reader => pdfOf(reader).PDFViewerApplication.pagesCount;
const selectedReader = () => Zotero.Reader.getByTabID(Zotero.getMainWindow().Zotero_Tabs.selectedID);
const findState = reader => reader._internalReader._state.primaryViewFindState;

async function openReader(itemID) {
  const reader = await Zotero.Reader.open(itemID);
  await reader._initPromise;
  await waitFor(() => pageCount(reader) > 0, 'the PDF to load');
  await waitFor(() => reader._iframeWindow.document.getElementById('zotero-vim-mode-indicator'),
    'Vim Mode to attach to the reader');
  await delay(SETTLE_MS);
  return reader;
}

/** Give the reader keyboard focus back, as a click in it would. */
async function focusReader(reader) {
  await reader.focus();
  pdfOf(reader).focus();
  await delay(200);
}

async function goToPage(reader, specs, expected) {
  await keys(pdfOf(reader), ...specs);
  await waitFor(() => page(reader) === expected, `${specs.join('')} to reach page ${expected}`);
  await delay(SETTLE_MS);
}

async function typeInto(win, text) {
  for (const ch of text) { press(win, ch); await delay(40); }
}

async function startup() {
  await Zotero.initializationPromise;
  const armPath = PathUtils.join(Zotero.DataDirectory.dir, ARM);
  if (!(await IOUtils.exists(armPath))) return;
  const cfg = await IOUtils.readJSON(armPath);
  await IOUtils.remove(armPath);
  let report;
  try {
    report = await runSuite(cfg);
  } catch (e) {
    report = { passed: 0, failed: ['suite'],
      checks: [{ name: 'suite', pass: false, detail: e + '\n' + e.stack }] };
  }
  await IOUtils.writeJSON(cfg.report, report);
}

function shutdown() {}
function install() {}
function uninstall() {}

async function runSuite(cfg) {
  await Zotero.uiReadyPromise;
  const win = Zotero.getMainWindow();
  const checks = [];
  async function check(name, fn) {
    Zotero.debug('[livetest] start ' + name);
    try {
      const detail = await fn();
      checks.push({ name, pass: true, detail: detail || '' });
    } catch (e) {
      checks.push({ name, pass: false, detail: String(e && e.message || e) });
    }
  }
  const libraryID = Zotero.Libraries.userLibraryID;
  const itemA = await Zotero.Attachments.importFromFile({ file: cfg.fixture, libraryID });
  const itemB = await Zotero.Attachments.importFromFile({ file: cfg.fixture, libraryID });
  let A = await openReader(itemA.id);
  const pages = pageCount(A);

  await check('j/k scroll; gg, G, h, l and 5G move by page', async () => {
    const w = pdfOf(A);
    const container = w.document.getElementById('viewerContainer');
    await goToPage(A, ['g', 'g'], 1);
    const top = container.scrollTop;
    await keys(w, 'j', 'j');
    await waitFor(() => container.scrollTop > top, 'j to scroll down');
    const lower = container.scrollTop;
    await keys(w, 'k');
    await waitFor(() => container.scrollTop < lower, 'k to scroll up');
    await goToPage(A, ['G'], pages);
    await goToPage(A, ['g', 'g'], 1);
    await goToPage(A, ['l'], 2);
    await goToPage(A, ['h'], 1);
    await goToPage(A, ['5', 'G'], 5);
  });

  await check('letters typed in the find box, a comment and a note stay text; the PDF stays put',
    async () => {
      const w = pdfOf(A);
      const outer = A._iframeWindow;
      const od = outer.document;
      await goToPage(A, ['g', 'g'], 1);

      await keys(w, '/');
      const input = await waitFor(() => od.activeElement?.closest?.('.find-popup') && od.activeElement,
        'the find box to take focus');
      await delay(FIND_SELECT_MS);
      await typeInto(outer, 'jjGgg');
      await delay(400);
      if (input.value !== 'jjGgg') throw new Error('find box holds ' + JSON.stringify(input.value));
      if (page(A) !== 1) throw new Error('find-box typing moved the PDF to page ' + page(A));
      press(outer, 'Escape');
      await waitFor(() => !findState(A).popupOpen, 'Escape to close the find box');

      const annotation = new Zotero.Item('annotation');
      annotation.libraryID = libraryID;
      annotation.parentID = itemA.id;
      annotation.annotationType = 'highlight';
      annotation.annotationText = 'Alice';
      annotation.annotationColor = '#ffd400';
      annotation.annotationSortIndex = '00000|000100|00100';
      annotation.annotationPosition = JSON.stringify({ pageIndex: 0, rects: [[100, 600, 300, 612]] });
      annotation.annotationPageLabel = '1';
      await annotation.saveTx();
      A.toggleSidebar(true);
      await waitFor(() => A._internalReader._state.annotations.length, 'the annotation in the reader');
      A._internalReader.setSelectedAnnotations(Components.utils.cloneInto([annotation.key], outer));
      const comment = await waitFor(() => od.querySelector('.editor .content[contenteditable="true"]'),
        'the comment editor');
      comment.focus();
      // The comment editor places its caret after it takes focus.
      await delay(250);
      await typeInto(outer, 'jkG');
      await delay(400);
      if (comment.textContent !== 'jkG') throw new Error('comment holds ' + JSON.stringify(comment.textContent));
      if (page(A) !== 1) throw new Error('comment typing moved the PDF to page ' + page(A));

      Services.prefs.setBoolPref(NOTE_VIM_PREF, false);
      const note = new Zotero.Item('note');
      note.libraryID = libraryID;
      note.setNote('<p>start</p>');
      await note.saveTx();
      const pane = win.ZoteroContextPane;
      if (pane.splitter.getAttribute('state') === 'collapsed') pane.togglePane();
      pane.context.mode = 'notes';
      await delay(300);
      const notes = [...win.document.querySelectorAll('notes-context')];
      const context = notes.find(n => n.checkVisibility?.()) || notes[0];
      context._setPinnedNote(note);
      const editor = await waitFor(() => context._getCurrentEditor(), 'the note editor');
      const frame = await waitFor(() => editor._iframe || editor.querySelector('iframe'), 'the note frame');
      const prose = await waitFor(() => frame.contentDocument.querySelector('.ProseMirror'),
        'the note text');
      prose.focus();
      const selection = frame.contentWindow.getSelection();
      selection.selectAllChildren(prose);
      selection.collapseToEnd();
      await typeInto(frame.contentWindow, 'jjG');
      await delay(400);
      if (!prose.textContent.endsWith('jjG')) throw new Error('note holds ' + JSON.stringify(prose.textContent));
      if (page(A) !== 1) throw new Error('note typing moved the PDF to page ' + page(A));
    });

  await check('dd in a note keeps a line with a citation, and still moves a plain line', async () => {
    Services.prefs.setBoolPref(NOTE_VIM_PREF, true);
    const cited = encodeURIComponent(JSON.stringify({
      citationItems: [{ uris: ['http://zotero.org/users/local/x/items/AAAAAAAA'] }], properties: {} }));
    const note = new Zotero.Item('note');
    note.libraryID = libraryID;
    note.setNote('<div data-schema-version="9"><p>plain</p>'
      + `<p>claim <span class="citation" data-citation="${cited}">(<span class="citation-item">X</span>)</span></p>`
      + '<p>last</p></div>');
    await note.saveTx();
    const context = [...win.document.querySelectorAll('notes-context')].find(n => n.checkVisibility?.());
    context._setPinnedNote(note);
    const prose = await waitFor(() => {
      const editor = context._getCurrentEditor();
      const frame = editor?._iframe || editor?.querySelector('iframe');
      const el = frame?.contentDocument?.querySelector('.ProseMirror');
      return el?.textContent.includes('claim') && el;
    }, 'the note with a citation');
    const w = prose.ownerDocument.defaultView;
    const lines = () => [...prose.querySelectorAll('p')].map(el =>
      el.querySelector('.citation') ? 'cited' : el.textContent);
    const caretIn = async index => {
      prose.focus();
      w.getSelection().collapse(prose.querySelectorAll('p')[index].firstChild, 0);
      await delay(200);
    };
    const expect = async (want, what) => {
      await waitFor(() => lines().join() === want, what, 4000, () => lines().join());
    };
    await delay(SETTLE_MS);
    await caretIn(1);
    press(w, 'Escape');
    await delay(300);
    await keys(w, 'd', 'd');
    await delay(500);
    await expect('plain,cited,last', 'dd to leave the line with the citation');
    const status = [...win.document.querySelectorAll('*')]
      .find(el => !el.children.length && el.textContent.startsWith('✗ not deleted'));
    const message = status?.textContent || '';
    if (!message.includes('citation')) throw new Error('no message about the citation');
    await caretIn(0);
    await keys(w, 'd', 'd');
    await expect('cited,last', 'dd to take the plain line');
    await caretIn(1);
    await keys(w, 'p');
    await expect('cited,last,plain', 'p to put it back below');
    Services.prefs.setBoolPref(NOTE_VIM_PREF, false);
    return message;
  });

  await check('Escape ends a search and clears its highlights; n resumes it', async () => {
    const w = pdfOf(A);
    const outer = A._iframeWindow;
    await focusReader(A);
    await goToPage(A, ['g', 'g'], 1);
    await keys(w, '/');
    await waitFor(() => outer.document.activeElement?.closest?.('.find-popup'), 'the find box');
    await delay(FIND_SELECT_MS);
    await typeInto(outer, 'Alice');
    press(outer, 'Enter');
    await waitFor(() => findState(A).active && findState(A).result?.total > 0, 'search results', 8000,
      () => describeFind(A));
    await delay(400);
    await keys(w, 'Escape');
    await waitFor(() => !findState(A).popupOpen && !findState(A).active, 'Escape to end the search');
    await keys(w, 'n');
    await waitFor(() => findState(A).active && findState(A).result?.total > 0, 'n to resume the search');
    await keys(w, 'Escape');
    await waitFor(() => !findState(A).active, 'Escape again');
  });

  await check('Escape and Enter reach the page while a Weavero pick is up', async () => {
    const w = pdfOf(A);
    const doc = w.document;
    await focusReader(A);
    const seen = [];
    const record = e => seen.push(e.key);
    doc.addEventListener('keydown', record, true);
    try {
      // Vim Mode leaves a bare Escape and Enter to the page anyway, so each
      // half starts a count, which Escape would cancel and Enter would use.
      await keys(w, '5');
      seen.length = 0;
      // The element Weavero adds to the page while its outline pin follows the pointer.
      const ghost = doc.createElement('div');
      ghost.className = 'wv-reader-pin wv-pin-ghost';
      doc.body.append(ghost);
      await keys(w, 'Escape', 'Enter');
      ghost.remove();
      if (seen.join() !== 'Escape,Enter') throw new Error('with a pick, the page got ' + JSON.stringify(seen));
      seen.length = 0;
      await keys(w, '5', 'Escape');
      if (seen.length) throw new Error('without a pick, Vim Mode let Escape through: ' + JSON.stringify(seen));
    } finally {
      doc.removeEventListener('keydown', record, true);
    }
  });

  await check('dd, z colours and marks act on the annotation that is selected, and Ctrl+Z undoes dd',
    async () => {
      const item = await Zotero.Attachments.importFromFile({ file: cfg.fixture, libraryID });
      const make = async (text, page, y) => {
        const annotation = new Zotero.Item('annotation');
        annotation.libraryID = libraryID;
        annotation.parentID = item.id;
        annotation.annotationType = 'highlight';
        annotation.annotationText = text;
        annotation.annotationComment = 'comment on ' + text;
        annotation.annotationColor = '#ffd400';
        annotation.annotationSortIndex = `0000${page}|000100|00${y}`;
        annotation.annotationPosition = JSON.stringify(
          { pageIndex: page, rects: [[100, y, 300, y + 12]] });
        annotation.annotationPageLabel = String(page + 1);
        await annotation.saveTx();
      };
      await make('first', 0, 600);
      await make('second', 0, 500);
      const R = await openReader(item.id);
      try {
        const w = pdfOf(R);
        const internal = R._internalReader;
        await waitFor(() => internal._state.annotations.length === 2, 'both annotations');
        const selected = () => [...internal._state.selectedAnnotationIDs].join();
        const find = text => item.getAnnotations().find(a => a.annotationText === text);
        const click = async text => {
          // The call the page makes for a click on an annotation.
          const { key } = find(text);
          internal.setSelectedAnnotations(
            Components.utils.cloneInto([key], R._iframeWindow), true);
          await waitFor(() => selected() === key, 'the click to select');
          await delay(200);
        };
        await focusReader(R);
        await keys(w, ']');
        await waitFor(() => selected(), '] to select an annotation');
        const jumped = item.getAnnotations().find(a => a.key === selected()).annotationText;
        const other = jumped === 'first' ? 'second' : 'first';
        await keys(w, 'm', 'a');

        await click(other);
        await keys(w, 'd', 'd');
        await waitFor(() => item.getAnnotations().length === 1, 'dd to delete one');
        if (!find(jumped)) throw new Error('dd deleted the annotation ] had reached, not the clicked one');
        await keys(w, 'C-z');
        // Zotero gives an annotation it restores a new key.
        await waitFor(() => find(other), 'Ctrl+Z to bring the annotation back');
        if (find(other).annotationComment !== 'comment on ' + other) {
          throw new Error('it came back without its comment');
        }
        await delay(SETTLE_MS);

        await keys(w, '`', 'a');
        await waitFor(() => selected() === find(jumped).key, 'the mark to select its annotation');
        await click(other);
        await keys(w, 'z', 'r');
        await waitFor(() => find(other).annotationColor !== '#ffd400', 'zr to recolour the clicked one');
        if (find(jumped).annotationColor !== '#ffd400') throw new Error('zr recoloured the other one');

        await keys(w, '`', 'a');
        await waitFor(() => selected() === find(jumped).key, 'the mark to select again');
        await keys(w, 'Escape');
        await waitFor(() => !selected(), 'Escape to clear the selection');
        await keys(w, 'd', 'd');
        await delay(2000);
        if (item.getAnnotations().length !== 2) throw new Error('dd deleted with nothing selected');

        await click(other);
        await keys(w, 'm', 'b', 'Escape');
        await waitFor(() => !selected(), 'Escape to clear the selection');
        await keys(w, '`', 'b');
        await waitFor(() => selected() === find(other).key, 'the mark to select the one it was set on');

        // The reader erases the second item only seconds later.
        const left = () => internal._state.annotations.length;
        for (const want of [1, 0]) {
          await keys(w, 'Escape');
          await waitFor(() => !selected(), 'Escape to clear the selection');
          await keys(w, ']');
          await waitFor(() => selected(), '] to select one that is left');
          await keys(w, 'd', 'd');
          await waitFor(() => left() === want, `dd to leave ${want}`);
        }
        await waitFor(() => !item.getAnnotations().length, 'both to be erased', 15000);
      } finally {
        win.Zotero_Tabs.close(R.tabID);
        win.Zotero_Tabs.select(A.tabID);
        await focusReader(A);
      }
    });

  await check('v, j and zy highlight the text, and dd takes the new highlight away', async () => {
    const w = pdfOf(A);
    await focusReader(A);
    await goToPage(A, ['g', 'g'], 1);
    const annotations = () => A._internalReader._state.annotations;
    const before = new Set([...annotations()].map(annotation => annotation.id));
    const added = () => [...annotations()].find(annotation => !before.has(annotation.id));
    // On a selection, v goes straight to Visual mode; with none it shows hints.
    const text = await waitFor(() => [...w.document.querySelectorAll('.textLayer span')]
      .find(span => span.firstChild?.nodeType === 3 && span.textContent.trim()), 'text on the page');
    w.getSelection().selectAllChildren(text);
    await keys(w, 'v', 'j', 'z', 'y');
    const made = await waitFor(added, 'the new highlight');
    if (!made.text.trim()) throw new Error('it holds no text');
    await waitFor(() => [...A._internalReader._state.selectedAnnotationIDs].join() === made.id,
      'it to be selected');
    await keys(w, 'd', 'd');
    await waitFor(() => !added(), 'dd to take it away');
    return made.text.slice(0, 40);
  });

  await check('an open reader adds nothing to zv-startup.log and no deprecation warnings', async () => {
    const log = PathUtils.join(PathUtils.profileDir, 'zv-startup.log');
    const before = await IOUtils.readUTF8(log);
    await delay(6000);
    const after = await IOUtils.readUTF8(log);
    if (after !== before) throw new Error('log grew by ' + (after.length - before.length) + ' bytes');
    if (after.includes('newlyInjected=0')) throw new Error('log has idle rescan lines');
    const warnings = Services.console.getMessageArray()
      .filter(m => String(m.message || m).includes('getProfileDirectory'));
    if (warnings.length) throw new Error(warnings.length + ' getProfileDirectory warnings');
    return after.split('\n').filter(Boolean).length + ' lines in the session log';
  });

  await check('Ctrl+o/Ctrl+i walk back and forth through jumps in one PDF', async () => {
    await goToPage(A, ['g', 'g'], 1);
    await goToPage(A, ['1', '0', 'G'], 10);
    await goToPage(A, ['G'], pages);
    await goToPage(A, ['C-o'], 10);
    await goToPage(A, ['C-o'], 1);
    await goToPage(A, ['C-i'], 10);
    await goToPage(A, ['C-i'], pages);
  });

  await check('Ctrl+o/Ctrl+i cross tabs, and Ctrl+o reopens a closed PDF where it left', async () => {
    const B = await openReader(itemB.id);
    await waitFor(() => page(B) === 1, 'the second PDF at page 1');
    await goToPage(B, ['5', 'G'], 5);
    await goToPage(B, ['C-o'], 1);
    await keys(pdfOf(B), 'C-o');
    await waitFor(() => selectedReader() === A && page(A) === pages, 'Ctrl+o back to the first tab');
    await delay(SETTLE_MS);
    // Page turns are not jumps; they leave the closed tab's saved position
    // different from its jumplist entry.
    await goToPage(A, ['h', 'h', 'h'], pages - 3);
    await keys(pdfOf(A), 'C-i');
    await waitFor(() => selectedReader() === B && page(B) === 1, 'Ctrl+i forward to the second tab');
    await delay(SETTLE_MS);
    await goToPage(B, ['C-i'], 5);
    win.Zotero_Tabs.close(A.tabID);
    await delay(SETTLE_MS);
    await goToPage(B, ['C-o'], 1);
    await keys(pdfOf(B), 'C-o');
    const reopened = await waitFor(() => {
      const r = selectedReader();
      return r && r.itemID === itemA.id && r;
    }, 'Ctrl+o to reopen the closed PDF');
    await waitFor(() => pageCount(reopened) > 0, 'the reopened PDF to load');
    await waitFor(() => page(reopened) === pages, `the reopened PDF at page ${pages}, not where it closed`);
    A = reopened;
    await delay(SETTLE_MS);
  });

  await check('/ counts as a jump: Ctrl+o returns to where the search started', async () => {
    await waitFor(() => A._iframeWindow.document.getElementById('zotero-vim-mode-indicator'),
      'Vim Mode in the reopened reader');
    await focusReader(A);
    await goToPage(A, ['g', 'g'], 1);
    const outer = A._iframeWindow;
    await keys(pdfOf(A), '/');
    await waitFor(() => outer.document.activeElement?.closest?.('.find-popup'), 'the find box');
    await delay(FIND_SELECT_MS);
    await typeInto(outer, cfg.searchWord);
    press(outer, 'Enter');
    await waitFor(() => page(A) === cfg.searchPage, `the search to reach page ${cfg.searchPage}`, 8000,
      () => describeFind(A));
    await delay(SETTLE_MS);
    await goToPage(A, ['C-o'], 1);
    await goToPage(A, ['C-i'], cfg.searchPage);
  });

  await check('closing a PDF tab leaves no errors behind', async () => {
    const itemC = await Zotero.Attachments.importFromFile({ file: cfg.fixture, libraryID });
    const C = await openReader(itemC.id);
    const errors = [];
    const listener = {
      observe(message) {
        const text = String(message.message || message);
        if (text.includes('zoteroVim') || text.includes('dead object')) errors.push(text);
      },
    };
    Services.console.registerListener(listener);
    win.Zotero_Tabs.close(C.tabID);
    await delay(2000);
    Services.console.unregisterListener(listener);
    if (errors.length) throw new Error(errors.length + ' errors in 2 s, first: ' + errors[0]);
    await focusReader(A);
    await goToPage(A, ['g', 'g'], 1);
  });

  await check('a comment typed just before its tab closes is saved', async () => {
    const saved = [];
    for (const wait of [0, 30, 60, 120, 200, 240]) {
      const item = await Zotero.Attachments.importFromFile({ file: cfg.fixture, libraryID });
      const annotation = new Zotero.Item('annotation');
      annotation.libraryID = libraryID;
      annotation.parentID = item.id;
      annotation.annotationType = 'highlight';
      annotation.annotationText = 'Alice';
      annotation.annotationColor = '#ffd400';
      annotation.annotationSortIndex = '00000|000100|00100';
      annotation.annotationPosition = JSON.stringify({ pageIndex: 0, rects: [[100, 600, 300, 612]] });
      annotation.annotationPageLabel = '1';
      await annotation.saveTx();
      const R = await openReader(item.id);
      const w = pdfOf(R);
      await waitFor(() => R._internalReader._state.annotations.length, 'the annotation');
      await focusReader(R);
      await keys(w, ']');
      await delay(300);
      await keys(w, 'i');
      const box = await waitFor(() => {
        const el = w.document.getElementById('zv-annotation-comment-input');
        return el && w.document.activeElement === el && el;
      }, 'the comment box');
      await typeInto(w, 'typed');
      if (box.value !== 'typed') throw new Error('the box holds ' + JSON.stringify(box.value));
      await delay(wait);
      win.Zotero_Tabs.close(R.tabID);
      await delay(1500);
      saved.push(annotation.annotationComment);
    }
    win.Zotero_Tabs.select(A.tabID);
    await focusReader(A);
    if (saved.some(text => text !== 'typed')) throw new Error('saved: ' + JSON.stringify(saved));
    return saved.length + ' closes';
  });

  await check("with the jumplist off, Ctrl+o stays in its PDF and Zotero's History#save is back",
    async () => {
      const B = Zotero.Reader._readers.find(r => r.itemID === itemB.id);
      const historyOf = r => r._internalReader._primaryView._history;
      const native = h => h.save === Object.getPrototypeOf(h).save;
      if (native(historyOf(A))) throw new Error('jumplist on, but History#save is not wrapped');
      Services.prefs.setBoolPref(JUMPLIST_PREF, false);
      try {
        await waitFor(() => native(historyOf(A)) && native(historyOf(B)), 'History#save restored');
        win.Zotero_Tabs.select(B.tabID);
        await focusReader(B);
        await keys(pdfOf(B), 'C-o', 'C-o', 'C-o');
        await delay(SETTLE_MS);
        if (selectedReader() !== B) throw new Error('Ctrl+o left the tab with the jumplist off');
      } finally {
        Services.prefs.setBoolPref(JUMPLIST_PREF, true);
      }
      await waitFor(() => !native(historyOf(A)), 'History#save wrapped again');
    });

  const useLibrary = async window => {
    const pane = window.ZoteroPane;
    await waitFor(() => pane.itemsView?.rowCount > 1, 'the items list');
    pane.itemsView.selection.select(0);
    // The search box can hold the focus here; Escape leaves it, as it does for a person.
    await keys(window, 'Escape', ' ', 'w', 'w');
    const row = () => pane.itemsView.selection.focused;
    await keys(window, 'j');
    await waitFor(() => row() === 1, 'j to go one item down');
    await keys(window, 'k');
    await waitFor(() => row() === 0, 'k to go back up');
    const picker = () => window.document.getElementById('zv-picker-overlay');
    await keys(window, ' ', 'f', 'f');
    await waitFor(picker, 'Space f f to open the picker');
    await delay(SETTLE_MS);
    press(window, 'Escape');
    press(window, 'Escape');
    await waitFor(() => !picker(), 'Escape to close the picker');
  };

  await check('in the library j and k move, and Space f f opens the picker', async () => {
    win.Zotero_Tabs.select(win.Zotero_Tabs._tabs.find(tab => tab.type === 'library').id);
    await delay(SETTLE_MS);
    await useLibrary(win);
  });

  // Zotero 11 has several main windows.
  if (win.ZoteroPane.newWindow) {
    await check('a second main window has the same keys, in its library and in its PDFs', async () => {
      const before = new Set(Zotero.getMainWindows());
      win.ZoteroPane.newWindow();
      const second = await waitFor(() => Zotero.getMainWindows().find(w => !before.has(w)),
        'the second window');
      try {
        await waitFor(() => second.ZoteroPane?.itemsView, 'its library', 20000);
        await delay(2000);
        await useLibrary(second);
        const item = await Zotero.Attachments.importFromFile({ file: cfg.fixture, libraryID });
        const R = await openReader(item.id);
        if (R._window !== second) throw new Error('the PDF opened in the first window');
        await focusReader(R);
        await goToPage(R, ['g', 'g'], 1);
        await goToPage(R, ['1', '0', 'G'], 10);
        await goToPage(R, ['C-o'], 1);
      } finally {
        second.close();
      }
    });
  }

  const failed = checks.filter(c => !c.pass).map(c => c.name);
  return { passed: checks.length - failed.length, failed, checks };
}
