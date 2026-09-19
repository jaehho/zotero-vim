/* global Zotero, Components, Services */
/* eslint-disable no-unused-vars */

/**
 * Zotero Vim — main plugin object.
 *
 * Architecture:
 *   Zotero's PDF reader is a 3-level iframe stack:
 *     1. Zotero chrome window
 *     2. reader.html  (reader._iframeWindow)            — React app
 *     3. PDF.js iframe (reader._internalReader._primaryView._iframeWindow)
 *
 *   We inject a keydown listener (capture) into the inner PDF.js window.
 *   For annotation creation we first try Zotero's renderTextSelectionPopup
 *   hook; if that fails we compute PDF-coordinate rects from the DOM
 *   selection and call new Zotero.Item() directly.
 */

var ZoteroVim = {

  // ── Constants ────────────────────────────────────────────────────────────

  PREF_PREFIX: 'extensions.zotero-vim@zotero-vim',

  COLORS: {
    yellow: '#ffd400',
    red:    '#ff6666',
    green:  '#5fb236',
    blue:   '#2ea8e5',
    purple: '#a28ae5',
  },

  DEFAULT_BINDINGS: {
    // Normal mode — navigation
    'normal:j':       'scrollDown',
    'normal:k':       'scrollUp',
    'normal:H':       'scrollLeft',
    'normal:L':       'scrollRight',
    'normal:h':       'prevPage',
    'normal:l':       'nextPage',
    'normal:gg':      'firstPage',
    'normal:G':       'lastPage',
    'normal:ctrl+d':  'halfPageDown',
    'normal:ctrl+u':  'halfPageUp',
    'normal:ctrl+f':  'fullPageDown',
    'normal:ctrl+b':  'fullPageUp',
    'normal:/':       'openSearch',
    'normal:n':       'findNext',
    'normal:N':       'findPrevious',
    'normal:[':       'prevAnnotation',
    'normal:]':       'nextAnnotation',
    'normal:return':  'editAnnotation',
    'normal:dd':      'deleteAnnotation',
    'normal:y':       'yankAnnotation',
    'normal:yy':      'yankAnnotationComment',
    'normal:zy':      'recolorYellow',
    'normal:zr':      'recolorRed',
    'normal:zg':      'recolorGreen',
    'normal:zl':      'recolorBlue',
    'normal:zp':      'recolorPurple',
    'normal:zt':      'scrollTop',
    'normal:zz':      'scrollCenter',
    'normal:zb':      'scrollBottom',
    'normal:zo':      'zoomOut',
    'normal:zi':      'zoomIn',
    'normal:z0':      'zoomReset',
    // Normal mode — filter sidebar by annotation colour
    'normal:Zy':      'filterYellow',
    'normal:Zr':      'filterRed',
    'normal:Zg':      'filterGreen',
    'normal:Zb':      'filterBlue',
    'normal:Zp':      'filterPurple',
    'normal:Za':      'filterClear',
    'normal:f':       'followLink',
    'normal:r':       'readAloud',
    'normal:v':       'enterVisual',
    'normal:V':       'enterCursorMode',
    'normal:i':       'enterInsert',
    'normal:escape':  'clearSearch',
    // Normal mode — leader-chord bindings (delegate to main window)
    'normal:<leader><space>': 'fuzzyTOC',
    'normal:<leader>ff':  'mainFuzzyAll',
    'normal:<leader>fb':  'mainFuzzyCollection',
    'normal:<leader>bj':  'mainTabPick',
    'normal:<leader>e':   'toggleReaderSidebarOutline',
    'normal:<leader>yy':  'mainYankCitekey',
    'normal:<leader>o':   'mainOpenPDF',
    'normal:<leader>q':   'mainClosePDF',
    'normal:<leader>wv':  'activateVerticalSplit',
    'normal:<leader>ws':  'activateHorizontalSplit',
    'normal:<leader>wd':  'closeSplit',
    'normal:ctrl+h':      'focusLeft',
    'normal:ctrl+j':      'focusDown',
    'normal:ctrl+k':      'focusUp',
    'normal:ctrl+l':      'focusRight',
    'normal:J':           'mainPrevTab',
    'normal:K':           'mainNextTab',
    'normal:m':           'enterMarkSet',
    'normal:`':           'enterMarkJump',

    // Visual mode — selection extension
    'visual:j':       'extendDown',
    'visual:k':       'extendUp',
    'visual:h':       'extendLeft',
    'visual:l':       'extendRight',
    'visual:)':       'extendSentenceForward',
    'visual:(':       'extendSentenceBackward',
    'visual:}':       'extendParagraphForward',
    'visual:{':       'extendParagraphBackward',
    'visual:w':       'extendWordForward',
    'visual:b':       'extendWordBackward',
    'visual:0':       'extendLineStart',
    'visual:$':       'extendLineEnd',
    // Visual mode — annotation
    'visual:zy':      'highlightYellow',
    'visual:zr':      'highlightRed',
    'visual:zg':      'highlightGreen',
    'visual:zl':      'highlightBlue',
    'visual:zp':      'highlightPurple',
    'visual:za':      'addNote',
    'visual:y':       'copySelection',
    'visual:yy':      'yankParagraph',
    // Visual mode — search selection
    'visual:#':       'searchSelection',
    // Visual mode — swap anchor/focus
    'visual:o':       'swapVisualEnds',
    // Visual mode — toggle cursor mode / exit
    'visual:v':       'toggleCursorMode',
    'visual:escape':  'exitMode',

    // Cursor mode — movement
    'cursor:j':       'cursorMoveDown',
    'cursor:k':       'cursorMoveUp',
    'cursor:h':       'cursorMoveLeft',
    'cursor:l':       'cursorMoveRight',
    'cursor:w':       'cursorMoveWordForward',
    'cursor:b':       'cursorMoveWordBackward',
    'cursor:W':       'cursorBigWordForward',
    'cursor:B':       'cursorBigWordBackward',
    'cursor:)':        'cursorMoveSentenceForward',
    'cursor:(':        'cursorMoveSentenceBackward',
    'cursor:}':        'cursorMoveParagraphForward',
    'cursor:{':        'cursorMoveParagraphBackward',
    // Cursor mode — actions
    'cursor:y':       'copyWord',
    'cursor:yy':      'yankLine',
    'cursor:zy':      'highlightWordYellow',
    'cursor:zr':      'highlightWordRed',
    'cursor:zg':      'highlightWordGreen',
    'cursor:zl':      'highlightWordBlue',
    'cursor:zp':      'highlightWordPurple',
    'cursor:za':      'addNote',
    // Cursor mode — toggle visual mode / exit
    'cursor:v':       'toggleVisualMode',
    'cursor:escape':  'exitMode',

    // Insert / passthrough mode
    'insert:escape':  'exitMode',

    // Main window — leader-chord bindings
    'main:<leader><space>': 'mainFuzzyAll',
    'main:<leader>fb':   'mainFuzzyCollection',
    'main:<leader>bj':   'mainTabPick',
    'main:<leader>e':    'mainFocusTree',
    'main:<leader>yy':   'mainYankCitekey',
    'main:<leader>o':    'mainOpenPDF',
    'main:<leader>q':    'mainClosePDF',
    'main:<leader>/':    'mainFocusSearch',
    'main:<leader>wh':   'mainFocusLeft',
    'main:<leader>wl':   'mainFocusRight',
    'main:<leader>ww':   'mainFocusItems',
    // Main window — panel-scoped navigation
    'main:j':     'mainNavDown',
    'main:k':     'mainNavUp',
    'main:gg':    'mainNavFirst',
    'main:G':     'mainNavLast',
    'main:J':     'mainPrevTab',
    'main:K':     'mainNextTab',
    'main:return':'mainActivate',         // Enter — open PDF of selected item
    'main:y':     'mainYankCitation',
    'main:yy':    'mainYankCitekey',
  },

  // ── State ─────────────────────────────────────────────────────────────────

  id: null,
  version: null,
  rootURI: null,

  _injectedReaders: new Set(),
  _readerState: new Map(),          // instanceID → state
  _readerStateByItemID: new Map(),  // itemID → state  (fallback lookup)
  _windows: new Set(),
  _readerListenerIDs: [],
  _mainWindowState: new Map(),   // win → mainWinState

  // Plugin-level cache: renderTextSelectionPopup params, regardless of which
  // reader fired them.  Used when per-reader state lookup fails.
  _lastSelectionParams: null,
  _lastSelectionTS: 0,
  _globalMarks: new Map(),
  _pendingGlobalMark: null,
  _lastJumpPosition: null,

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  init({ id, version, rootURI }) {
    this.id = id;
    this.version = version;
    this.rootURI = rootURI;
    this._globalMarks = this._loadGlobalMarks();
    this._registerPrefsPane();
    this._registerReaderListeners();
    this._injectIntoExistingReaders();
    (void 0);
  },

  shutdown() {
    for (const listenerID of this._readerListenerIDs) {
      try { Zotero.Reader.unregisterEventListener(listenerID); } catch (_) {}
    }
    this._readerListenerIDs = [];
    for (const [, state] of this._readerState) {
      try { state.cleanup(); } catch (_) {}
    }
    this._readerState.clear();
    this._readerStateByItemID.clear();
    this._injectedReaders.clear();
    this._lastSelectionParams = null;
    for (const win of this._windows) { this._removeFromWindow(win); }
    this._windows.clear();
    (void 0);
  },

  // ── Window management ─────────────────────────────────────────────────────

  addToWindow(win) {
    if (!win || this._windows.has(win)) return;
    this._windows.add(win);
    this._injectIntoMainWindow(win);
  },

  removeFromWindow(win) {
    this._removeFromWindow(win);
    this._windows.delete(win);
  },

  _removeFromWindow(win) {
    const s = this._mainWindowState.get(win);
    if (s) { try { s.cleanup(); } catch (_) {} this._mainWindowState.delete(win); }
  },

  // ── Preferences ──────────────────────────────────────────────────────────

  _registerPrefsPane() {
    if (!Zotero.PreferencePanes) return;
    Zotero.PreferencePanes.register({
      pluginID: this.id,
      src:      this.rootURI + 'content/preferences.xhtml',
      scripts:  [this.rootURI + 'content/prefs.js'],
      label:    'Zotero Vim',
      image:    this.rootURI + 'icons/vim.svg',
    });
  },

  getPref(key, defaultValue) {
    try {
      const fullKey = this.PREF_PREFIX + '.' + key;
      const ps = Services.prefs;
      const t = ps.getPrefType(fullKey);
      if (t === 0) return defaultValue;
      if (t === 128) return ps.getBoolPref(fullKey);
      if (t === 64)  return ps.getIntPref(fullKey);
      return ps.getStringPref(fullKey);
    } catch (_) { return defaultValue; }
  },

  setPref(key, value) {
    const fullKey = this.PREF_PREFIX + '.' + key;
    const ps = Services.prefs;
    if (typeof value === 'boolean')     ps.setBoolPref(fullKey, value);
    else if (typeof value === 'number') ps.setIntPref(fullKey, value);
    else                                ps.setStringPref(fullKey, String(value));
  },

  getLeaderKey() {
    const v = this.getPref('leaderKey', ' ');
    const allowed = ' ,;\\';
    return allowed.includes(v) ? v : ' ';
  },

  getBindings() {
    try {
      const raw = this.getPref('bindings', '');
      const leader = this.getLeaderKey();
      const leaderRe = new RegExp('<leader>', 'g');
      const merged = Object.assign({}, this.DEFAULT_BINDINGS, raw ? JSON.parse(raw) : {});
      const expanded = {};
      for (const [k, v] of Object.entries(merged)) {
        let key = k.replace(leaderRe, leader);
        key = key.replace(/<space>/g, ' ');
        expanded[key] = v;
      }
      return expanded;
    } catch (_) {}
    return Object.assign({}, this.DEFAULT_BINDINGS);
  },

  getScrollStep() { return this.getPref('scrollStep', 60); },

  getScrollMode() {
    const mode = this.getPref('scroll.mode', 'constant');
    if (mode === 'step' || mode === 'constant' || mode === 'accelerating' || mode === 'follow' || mode === 'trapezoid') return mode;
    return 'constant';
  },

  isSmoothScrollEnabled() { return this.getScrollMode() !== 'step'; },

  getSmoothScrollConfig() {
    return {
      mode: this.getScrollMode(),
      initialSpeed: this.getPref('smoothScroll.initialSpeed', 800),
      maxSpeed: Math.max(this.getPref('smoothScroll.initialSpeed', 800), this.getPref('smoothScroll.maxSpeed', 1600)),
      acceleration: this.getPref('smoothScroll.acceleration', 1200),
      deceleration: this.getPref('smoothScroll.deceleration', 2400),
      stopOnRelease: this.getPref('smoothScroll.stopOnRelease', true),
      followSpeed: this.getPref('smoothScroll.followSpeed', 800),
    };
  },

  getHintTimeout() {
    const v = parseInt(this.getPref('hintTimeout', ''), 10);
    return Number.isFinite(v) && v >= 200 && v <= 5000 ? v : 800;
  },

  getDefaultHighlightColor() {
    const name = this.getPref('defaultHighlightColor', 'yellow');
    return this.COLORS[name] || this.COLORS.yellow;
  },

  getVisualHintGranularity() {
    const v = this.getPref('visualHintGranularity', 'sentence');
    return ['sentence', 'paragraph', 'word'].includes(v) ? v : 'sentence';
  },

  getMaxVisualHints() {
    const v = parseInt(this.getPref('maxVisualHints', ''), 10);
    return Number.isFinite(v) && v >= 10 && v <= 500 ? v : 100;
  },

  getPersistMarks() {
    return this.getPref('persistMarks', false);
  },

  isModeEnabled(mode) {
    if (mode === 'normal') return true;
    return this.getPref('mode.' + mode + '.enabled', true);
  },

  // ── Reader event listeners ────────────────────────────────────────────────

  _registerReaderListeners() {
    this._readerListenerIDs.push(
      Zotero.Reader.registerEventListener(
        'renderToolbar',
        (event) => this._onRenderToolbar(event),
        this.id
      )
    );
    this._readerListenerIDs.push(
      Zotero.Reader.registerEventListener(
        'renderTextSelectionPopup',
        (event) => this._onTextSelectionPopup(event),
        this.id
      )
    );
  },

  // Inject into any readers that were already open before the plugin loaded
  // (e.g. session-restored tabs). renderToolbar won't fire for those.
  _injectIntoExistingReaders() {
    const readers = Zotero.Reader._readers;
    if (!readers) return;
    for (const reader of readers) {
      if (!reader._instanceID) continue;
      if (this._injectedReaders.has(reader._instanceID)) continue;
      this._injectedReaders.add(reader._instanceID);
      this._waitAndInject(reader);
    }
  },

  _onRenderToolbar(event) {
    const { reader } = event;
    if (!reader || !reader._instanceID) return;
    const id = reader._instanceID;
    if (this._injectedReaders.has(id)) return;
    this._injectedReaders.add(id);
    this._waitAndInject(reader);
  },

  /**
   * Cache the selection params provided by Zotero for annotation creation.
   * Uses multiple lookup strategies to find the right state, since the
   * reader object in this event may differ from the one in renderToolbar.
   */
  _onTextSelectionPopup(event) {
    const params = event?.params;
    if (!params?.annotation || !params?.onAddAnnotation) return;

    const reader = event.reader;
    let state = null;

    // Strategy 1: match by _instanceID (normal case)
    if (reader?._instanceID) {
      state = this._readerState.get(reader._instanceID);
    }
    // Strategy 2: match by itemID
    if (!state && reader?.itemID) {
      state = this._readerStateByItemID.get(reader.itemID);
    }
    // Strategy 3: only one reader open
    if (!state && this._readerState.size === 1) {
      state = [...this._readerState.values()][0];
    }
    // Strategy 4: find a reader in visual mode
    if (!state) {
      for (const [, s] of this._readerState) {
        if (s.mode === 'visual') { state = s; break; }
      }
    }
    // Strategy 5: any reader
    if (!state && this._readerState.size > 0) {
      state = [...this._readerState.values()][0];
    }

    // Always cache at the plugin level — this covers cases where the
    // per-reader state lookup returns null.
    this._lastSelectionParams = params;
    this._lastSelectionTS = Date.now();
    (void 0);

    if (!state) return;
    state.selectionParams = params;

    if (this.isModeEnabled('visual') && state.mode === 'normal') {
      this._setMode(state, 'visual');
    }
  },

  // ── Reader injection ──────────────────────────────────────────────────────

  _waitAndInject(reader, attempts = 0) {
    if (attempts > 100) return;
    let pdfWin;
    try { pdfWin = reader._internalReader?._primaryView?._iframeWindow; } catch (_) {}
    if (!pdfWin) {
      setTimeout(() => this._waitAndInject(reader, attempts + 1), 100);
      return;
    }
    this._injectIntoReader(reader, pdfWin);
  },

  _injectIntoReader(reader, pdfWin) {
    const instanceID = reader._instanceID;
    (void 0);

    const state = {
      mode: 'normal',
      markMode: null,
      marks: new Map(),
      keyBuffer: '',
      countBuffer: '',      // digit prefix typed before a command (e.g. "10" in "10G")
      keyTimeout: null,
      selectionParams: null,
      indicatorEl: null,
      hintMode: false,
      hintStage: null,      // 'coarse' | 'fine' | null
      hintMap: {},
      hintStarts: [],       // sentence starts for coarse stage
      hintSelected: null,   // index of selected sentence start
      visualCursor: null,   // { textNode, offset } — restored if selection lost
      desiredColumnX: null, // x-coordinate the cursor wants to be at (for j/k)
      filterColor: null,    // active colour filter hex string, or null for all
      reader: reader,       // reference for direct annotation creation
      pdfWin: pdfWin,       // stored for _setMode → _clearVisualHints
      hintBuffer: '',
      hintTimeout: null,
      smoothHold: {
        active: false,
        releasing: false,
        key: null,
        axis: null,
        direction: 0,
        speed: 0,
        rafId: null,
        lastTS: 0,
      },
      outlineExplorerOpen: false,
      outlineExplorerLoading: false,
      outlineExplorerTree: null,
      outlineExplorerVisible: [],
      outlineExplorerSelected: 0,
      outlineExplorerHintBuffer: '',
      _outlineExplorerCmdBuffer: '',
      _outlineExplorerHintTimer: null,
      _outlineExplorerOverlay: null,
      _outlineExplorerList: null,
      _outlineExplorerStatus: null,
      _commentOverlayInput: null,
      _commentOverlayWrap: null,
      _commentAutosaveTimer: null,
      _commentAnnotationKey: null,
      _insertSessionID: 0,
      insertWatchdog: null,
      tocPickerOpen: false,
      _tocPickerOverlay: null,
      _tocPickerInput: null,
      _tocPickerResults: null,
      _tocPickerSelected: 0,
      _tocPickerFiltered: [],
      _tocPickerItems: [],
      _tocPickerCleanup: null,
      cleanup: () => {},
      executeAction: null,  // set below
    };
    this._readerState.set(instanceID, state);
    state.executeAction = (action, count) => this._executeAction(action, reader, state, state._currentPdfWin || pdfWin, count);
    if (reader.itemID) {
      this._readerStateByItemID.set(reader.itemID, state);
      state.marks = this._loadMarks(reader.itemID);
    }

    // Check pending global mark (from cross-PDF jump or back-and-forth)
    if (this._pendingGlobalMark && reader.itemID === this._pendingGlobalMark.itemID) {
      const pendingMark = this._pendingGlobalMark.mark;
      this._pendingGlobalMark = null;
      setTimeout(() => {
        this._restorePosition(reader, pdfWin, pendingMark);
        this._showStatus(state, '→ back', 800);
      }, 400);
    }

    const outerDoc = reader._iframeWindow?.document;
    if (outerDoc) {
      state.indicatorEl = this._createModeIndicator(outerDoc);
    }

    // Force text-layer spans to be selectable and show selection highlight.
    this._injectSelectionCSS(pdfWin);

    const keyHandler = (e) => this._onKeyDown(e, reader, state, pdfWin);
    const keyUpHandler = (e) => this._onKeyUp(e, state, pdfWin);
    // Register on the WINDOW (not document) so we capture keys before PDF.js's
    // own window-level keydown handlers (which handle j/k scrolling etc.).
    pdfWin.addEventListener('keydown', keyHandler, true);
    pdfWin.addEventListener('keyup', keyUpHandler, true);

    // Suppress Zotero's native 'l' / 'r' read-aloud shortcuts so the
    // plugin's binding system is the exclusive handler.
    this._patchReaderKeyForwarding(reader, state);

    // Clear cached params when selection becomes collapsed.
    const selectionHandler = () => {
      try {
        const sel = pdfWin.getSelection?.();
        if (!sel || sel.isCollapsed) state.selectionParams = null;
      } catch (_) {}
    };
    pdfWin.document.addEventListener('selectionchange', selectionHandler);

    // Re-position the visual cursor when the user scrolls the PDF.
    const scrollHandler = () => {
      if (state.mode === 'visual' || state.mode === 'cursor') this._updateVisualCursor(state, pdfWin);
    };
    let scrollEl = null;
    try {
      scrollEl = pdfWin.document.getElementById('viewerContainer') ||
                 pdfWin.document.querySelector('.pdfViewer');
      if (scrollEl) scrollEl.addEventListener('scroll', scrollHandler, { passive: true });
    } catch (_) {}

    // ── Outer reader.html: Escape returns from annotation comment editing ──
    // When the user focuses a comment textarea (in the outer reader.html doc),
    // Escape should blur it and return focus+mode to the PDF viewer.
    // (outerDoc is already declared above for the mode indicator.)
    const outerEscapeHandler = (e) => {
      if (e.key !== 'Escape') return;
      const active = outerDoc?.activeElement;
      if (!active) return;
      if (active.tagName === 'TEXTAREA' || active.isContentEditable ||
          active.tagName === 'INPUT') {
        e.preventDefault();
        e.stopPropagation();
        active.blur();
        this._setMode(state, 'normal');
        setTimeout(() => { try { pdfWin.focus(); } catch (_) {} }, 30);
      }
    };
    if (outerDoc) {
      outerDoc.addEventListener('keydown', outerEscapeHandler, true);
    }

    // Vim-style search flow: when Enter is pressed inside the find popup,
    // blur the input and return focus to the PDF so n/N can cycle matches.
    const findBarReturnBridge = (e) => {
      if (e.key !== 'Enter') return;
      const active = outerDoc?.activeElement;
      if (!active || active.tagName !== 'INPUT') return;
      if (typeof active.closest !== 'function' || !active.closest('.find-popup')) return;
      setTimeout(() => {
        try {
          active.blur();
          pdfWin.focus();
        } catch (_) {}
      }, 150);
    };
    if (outerDoc) {
      outerDoc.addEventListener('keydown', findBarReturnBridge, true);
    }

    state.cleanup = () => {
      this._closeTOCPicker(state);
      this._closeReaderOutlineExplorer(state, pdfWin);
      pdfWin.removeEventListener('keydown', keyHandler, true);
      pdfWin.removeEventListener('keyup', keyUpHandler, true);
      pdfWin.document.removeEventListener('selectionchange', selectionHandler);
      if (scrollEl) scrollEl.removeEventListener('scroll', scrollHandler, { passive: true });
      if (outerDoc) outerDoc.removeEventListener('keydown', outerEscapeHandler, true);
      if (outerDoc) outerDoc.removeEventListener('keydown', findBarReturnBridge, true);
      this._restoreReaderKeyForwarding(reader, state);
      this._stopSmoothHoldScroll(state, pdfWin, true);
      state._insertSessionID = (state._insertSessionID || 0) + 1;
      clearTimeout(state.insertWatchdog);
      clearTimeout(state._commentAutosaveTimer);
      try { this._saveAndCloseAnnotationCommentOverlay(state); } catch (_) {}
      state.indicatorEl?.remove();
      try { for (const el of pdfWin.document.querySelectorAll('[data-zv-cursor]')) el.remove(); } catch (_) {}
      clearTimeout(state.keyTimeout);
      if (reader.itemID) {
        this._saveMarks(reader.itemID, state.marks);
        this._readerStateByItemID.delete(reader.itemID);
      }
      if (state._secCleanup) {
        try { state._secCleanup(); } catch (_) {}
        state._secCleanup = null;
      }
    };
  },

  /**
   * Patch Zotero's reader keyboard manager so it never handles 'l' or 'r'.
   * The plugin's binding system is then the exclusive handler for those keys.
   */
  /**
   * Whether the current mode has an exact binding or a prefix for keyStr.
   */
  _readerConsumesKey(state, keyStr) {
    if (!keyStr) return false;
    const bindings = this.getBindings();
    const modePrefix = state.mode + ':';
    if (bindings[modePrefix + keyStr]) return true;
    return Object.keys(bindings).some(k => k.startsWith(modePrefix + keyStr));
  },

  /**
   * Patch Zotero's reader views (PDF.js PdfView instances) so that keydown
   * events they forward to the reader app's KeyboardManager are dropped when
   * vim consumes the key.  Without this, Zotero's built-in shortcuts (Read
   * Aloud on 'l'/'r', hand tool on 'h', pointer tool on 's', find on Ctrl+F,
   * …) fire even though vim already handled the key — the forwarding is a
   * direct JS call (view._onKeyDown) that DOM stopPropagation cannot stop.
   */
  _patchReaderKeyForwarding(reader, state) {
    try {
      const internal = reader?._internalReader;
      const views = [internal?._primaryView, internal?._secondaryView];
      for (let view of views) {
        if (!view) continue;
        try { view = Components.utils.unwrap(view); } catch (_) {}
        const patches = state.zvKeyPatches = state.zvKeyPatches || new Map();
        if (patches.has(view)) continue;
        if (typeof view._onKeyDown !== 'function') continue;
        const zv = this;
        const orig = view._onKeyDown;
        const wrapperFn = function (event) {
          try {
            // The plugin's own comment overlay is open — Zotero must not see
            // any of those keystrokes (e.g. 'r' would start Read Aloud).
            if (state._commentOverlayInput) return;
            const keyStr = zv._keyString(event);
            if (zv._readerConsumesKey(state, keyStr)) return;
          } catch (_) {}
          return orig.call(view, event);
        };
        let exported;
        try {
          exported = Components.utils.exportFunction(wrapperFn, view);
        } catch (_) {
          exported = wrapperFn;
        }
        view._onKeyDown = exported;
        patches.set(view, { orig, exported });
      }
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _restoreReaderKeyForwarding(reader, state) {
    try {
      const patches = state?.zvKeyPatches;
      if (patches) {
        for (const [view, patch] of patches) {
          try {
            if (view && patch && typeof patch.orig === 'function'
              && typeof view._onKeyDown === 'function') {
              view._onKeyDown = patch.orig;
            }
          } catch (_) {}
        }
        patches.clear();
      }
    } catch (e) {
      (void 0);
    }
  },

  // ── Mode indicator ────────────────────────────────────────────────────────

  _createModeIndicator(doc) {
    const el = doc.createElement('div');
    el.id = 'zotero-vim-mode-indicator';
    el.setAttribute('style', [
      'position:fixed', 'bottom:10px', 'right:14px', 'z-index:9999',
      'font:bold 12px/1.4 monospace', 'color:#fff',
      'background:rgba(0,0,0,0.65)', 'padding:2px 8px',
      'border-radius:3px', 'pointer-events:none',
      'display:none', 'user-select:none',
    ].join(';'));
    doc.body?.appendChild(el);
    return el;
  },

  /** Inject CSS into the PDF.js iframe to ensure text is selectable. */
  _injectSelectionCSS(pdfWin) {
    try {
      const doc = pdfWin.document;
      if (doc.getElementById('zv-sel-css')) return;
      const s = doc.createElement('style');
      s.id = 'zv-sel-css';
      s.textContent = [
        // Force user-select on the text layer so programmatic selection shows.
        '.textLayer { user-select: text !important; -moz-user-select: text !important; }',
        '.textLayer span { user-select: text !important; cursor: text !important; }',
        // Visible selection colour in both light and dark themes.
        '.textLayer ::selection { background: rgba(0, 140, 255, 0.6) !important; color: inherit !important; }',
        '@media (prefers-color-scheme: dark) {',
        '  .textLayer ::selection { background: rgba(255, 180, 0, 0.75) !important; color: inherit !important; }',
        '}',
        // Blinking cursor animation for visual mode.
        '@keyframes zv-cursor-blink {',
        '  0%, 100% { opacity: 1; }',
        '  50% { opacity: 0; }',
        '}',
      ].join('\n');
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) {
      (void 0);
    }
  },

  /** Briefly flash a message in the mode indicator (for visible debugging). */
  _showStatus(state, msg, ms = 2000) {
    if (!state.indicatorEl) return;
    const el = state.indicatorEl;
    el.style.display = 'block';
    el.textContent = msg;
    el.style.background =
      msg.startsWith('✓') ? 'rgba(50,150,50,0.9)'    :  // green  — success
      msg.startsWith('→') ? 'rgba(60,100,180,0.9)'   :  // blue   — info/navigation
      msg.startsWith('▶') ? 'rgba(60,100,180,0.9)'   :  // blue   — action in progress
                            'rgba(180,40,40,0.9)';       // red    — error (✗ / other)
    clearTimeout(state._statusTimer);
    state._statusTimer = setTimeout(() => {
      if (state.mode === 'normal') el.style.display = 'none';
      else this._updateIndicator(state);  // restore mode colour
    }, ms);
  },

  _setMode(state, mode) {
    const oldMode = state.mode;
    state.mode = mode;
    state.keyBuffer = '';
    clearTimeout(state.keyTimeout);
    state.keyTimeout = null;
    if (mode !== 'normal') this._stopSmoothHoldScroll(state, state.pdfWin, true);
    if (state.hintMode) this._clearVisualHints(state, state.pdfWin);
    // Remove visual cursor whenever leaving visual or cursor mode.
    if (mode !== 'visual' && mode !== 'cursor' && state.pdfWin) {
      try {
        for (const el of state.pdfWin.document.querySelectorAll('[data-zv-cursor]')) el.remove();
      } catch (_) {}
    }
    // Clear selection when leaving visual mode (but keep cursor)
    if (oldMode === 'visual' && mode !== 'visual') {
      try {
        state.pdfWin.getSelection()?.removeAllRanges();
      } catch (_) {}
    }
    // Reset desired column and clear tracked cursor position when leaving visual/cursor mode
    if ((oldMode === 'visual' || oldMode === 'cursor') && mode !== 'visual' && mode !== 'cursor') {
      state.desiredColumnX = null;
      state._cursorPos = null;
    }
    this._updateIndicator(state);
  },

  /**
   * Return a short page/progress string for the current PDF reader, e.g.
   * "12/34 · 35%".  Empty string if the data is not available.
   */
  _getReaderProgressText(state) {
    try {
      const pdfWin = state._currentPdfWin || state.pdfWin;
      const pdfViewer = pdfWin?.PDFViewerApplication?.pdfViewer;
      if (!pdfViewer) return '';
      const current = pdfViewer.currentPageNumber || 1;
      const total = pdfViewer.pdfDocument?.numPages || pdfViewer.pagesCount || 0;
      if (!total) return '';
      const pct = Math.round((current / total) * 100);
      return current + '/' + total + ' · ' + pct + '%';
    } catch (_) {
      return '';
    }
  },

  /** Refresh the mode indicator text (mode + any pending key buffer + page/progress). */
  _updateIndicator(state, bufferOverride) {
    if (!state.indicatorEl) {
      (void 0);
      return;
    }
    if (state.markMode) {
      state.indicatorEl.style.display = 'block';
      state.indicatorEl.textContent = state.markMode === 'set' ? '-- SET MARK --' : '-- JUMP MARK --';
      state.indicatorEl.style.background = 'rgba(255, 180, 0, 0.85)';
      (void 0);
      return;
    }
    const mode   = state.mode;
    const buffer = bufferOverride !== undefined ? bufferOverride : state.keyBuffer;
    const progress = (mode === 'normal' && !buffer && !state.countBuffer) ? this._getReaderProgressText(state) : '';
    if (mode === 'normal' && !buffer && !state.countBuffer && !progress) {
      state.indicatorEl.style.display = 'none';
      return;
    }
    state.indicatorEl.style.display = 'block';
    const prefix = (state.countBuffer && (mode === 'normal' || mode === 'visual' || mode === 'cursor')) ? state.countBuffer : '';
    const parts = ['-- ' + mode.toUpperCase() + ' --'];
    if (prefix || buffer) parts.push(prefix + buffer);
    if (progress) parts.push(progress);
    state.indicatorEl.textContent = parts.join('  ');
    state.indicatorEl.style.background =
      mode === 'visual' ? 'rgba(80,120,200,0.85)' :
      mode === 'cursor' ? 'rgba(100,80,180,0.85)' :
      mode === 'insert' ? 'rgba(50,150,80,0.85)'  : 'rgba(0,0,0,0.65)';
  },

  // ── Smooth scrolling ──────────────────────────────────────────────────────

  _getScrollContainer(pdfWin) {
    return pdfWin.PDFViewerApplication?.pdfViewer?.container ||
           pdfWin.document.getElementById('viewerContainer');
  },

  _scrollContainerBy(container, dx, dy) {
    if (!container) return;
    try {
      if (dx) container.scrollLeft += dx;
      if (dy) container.scrollTop += dy;
    } catch (_) {}
  },

  _smoothHoldSpecForEvent(event, state) {
    if (!this.isSmoothScrollEnabled()) return false;
    if (state.mode !== 'normal') return false;
    if (state.countBuffer || state.keyBuffer) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (!['j', 'k', 'H', 'L'].includes(event.key)) return false;
    const bindings = this.getBindings();
    const action = bindings['normal:' + event.key];
    if (action === 'scrollDown')  return { key: event.key, axis: 'y', direction: 1 };
    if (action === 'scrollUp')    return { key: event.key, axis: 'y', direction: -1 };
    if (action === 'scrollRight') return { key: event.key, axis: 'x', direction: 1 };
    if (action === 'scrollLeft')  return { key: event.key, axis: 'x', direction: -1 };
    return null;
  },

  _startSmoothHoldScroll(state, pdfWin, spec) {
    const hold = state.smoothHold;
    if (!hold) return;
    if (hold.active && hold.key === spec.key) return;
    const config = this.getSmoothScrollConfig();
    const sameVector = hold.axis === spec.axis && hold.direction === spec.direction;
    const startSpeed = config.mode === 'follow' ? config.followSpeed : config.initialSpeed;
    hold.active = true;
    hold.releasing = false;
    hold.key = spec.key;
    hold.axis = spec.axis;
    hold.direction = spec.direction;
    hold.lastTS = 0;
    hold.speed = sameVector ? Math.max(startSpeed, hold.speed) : startSpeed;
    const kick = hold.direction * (startSpeed / 120);
    const kickDX = hold.axis === 'x' ? kick : 0;
    const kickDY = hold.axis === 'y' ? kick : 0;
    this._scrollContainerBy(this._getScrollContainer(pdfWin), kickDX, kickDY);
    if (hold.rafId) return;
    const tick = (ts) => {
      if ((!hold.active && !hold.releasing) || !hold.direction || !hold.axis) {
        hold.rafId = null;
        hold.lastTS = 0;
        return;
      }
      const frameConfig = this.getSmoothScrollConfig();
      if (!hold.lastTS) hold.lastTS = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - hold.lastTS) / 1000));
      hold.lastTS = ts;
      if (hold.active) {
        if (frameConfig.mode === 'follow') {
          hold.speed = frameConfig.followSpeed;
        } else if (frameConfig.mode === 'constant') {
          hold.speed = frameConfig.initialSpeed;
        } else {
          hold.speed = Math.min(frameConfig.maxSpeed, hold.speed + frameConfig.acceleration * dt);
        }
      } else if (hold.releasing) {
        hold.speed = Math.max(0, hold.speed - frameConfig.deceleration * dt);
        if (hold.speed <= 0) {
          this._stopSmoothHoldScroll(state, pdfWin, true);
          return;
        }
      }
      const delta = hold.direction * hold.speed * dt;
      const dx = hold.axis === 'x' ? delta : 0;
      const dy = hold.axis === 'y' ? delta : 0;
      this._scrollContainerBy(this._getScrollContainer(pdfWin), dx, dy);
      hold.rafId = pdfWin.requestAnimationFrame(tick);
    };
    hold.rafId = pdfWin.requestAnimationFrame(tick);
  },

  _stopSmoothHoldScroll(state, pdfWin, immediate) {
    const hold = state?.smoothHold;
    if (!hold) return;
    if (!immediate) {
      hold.active = false;
      hold.releasing = true;
      hold.key = null;
      return;
    }
    hold.active = false;
    hold.releasing = false;
    hold.key = null;
    hold.axis = null;
    hold.direction = 0;
    hold.speed = 0;
    hold.lastTS = 0;
    if (hold.rafId) {
      try { pdfWin?.cancelAnimationFrame(hold.rafId); } catch (_) {}
      hold.rafId = null;
    }
  },

  _onKeyUp(event, state, pdfWin) {
    // Always stop an active smooth-hold if the held key is released,
    // even if the user switched scroll.mode while holding the key.
    if (!['j', 'k', 'H', 'L'].includes(event.key)) return;
    if (state?.smoothHold?.key === event.key) {
      const config = this.getSmoothScrollConfig();
      const immediate = config.mode === 'follow' || !!config.stopOnRelease;
      this._stopSmoothHoldScroll(state, pdfWin, immediate);
    }
  },

  // ── Key handling ──────────────────────────────────────────────────────────

  _onKeyDown(event, reader, state, pdfWin) {
    // Track which PDF iframe (primary or secondary) fired the key event so that
    // executeAction always targets the currently focused pane.
    state._currentPdfWin = pdfWin;

    // ── 1. Comment overlay open? Handle save/close keys, let everything else
    //    pass through so plugins (e.g. zotero-omnisearch) can receive events.
    //    The patched view._onKeyDown already blocks Zotero's KeyboardManager
    //    from acting while the overlay is open.
    if (state._commentOverlayInput) {
      const isSaveClose = event.key === 'Escape' ||
        ((event.ctrlKey || event.metaKey) && event.key === 'Enter');
      if (isSaveClose) {
        event.preventDefault();
        event.stopPropagation();
        this._saveAndCloseAnnotationCommentOverlay(state);
        this._setMode(state, 'normal');
      }
      // Do NOT call stopImmediatePropagation() — that would block other
      // plugins' keyboard listeners on the overlay textarea.
      return;
    }

    // Let system shortcuts pass through (e.g. ⌘H hide window, ⌘Q quit, ⌘Tab switch app).
    // These are handled by the OS/window manager, not by the plugin.
    if (event.metaKey) return;

    // ── 2. Is ANY find / search / input UI open or focused?
    //    We check three things:
    //    a) The real event target (before shadow-DOM retargeting)
    //    b) document.activeElement (deep, through open shadow roots)
    //    c) Visible search/find UI containers in both inner & outer documents
    //
    //    Firefox XUL provides originalTarget and explicitOriginalTarget,
    //    both of which expose the true target inside closed shadow DOMs.

    const rawTarget = event.explicitOriginalTarget
      || event.originalTarget
      || (event.composedPath && event.composedPath()[0])
      || event.target;
    const realTarget = (rawTarget && rawTarget.nodeType === 1) ? rawTarget
      : (rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentNode : null);
    if (realTarget && (
      realTarget.tagName === 'INPUT' || realTarget.tagName === 'TEXTAREA' || realTarget.isContentEditable
    )) {
      return;
    }

    // Deep activeElement traversal (open shadow roots only)
    const getDeepActive = (doc) => {
      let el = doc?.activeElement;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) {
        el = el.shadowRoot.activeElement;
      }
      return el;
    };
    const isEditable = (el) => el && (
      el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
    );

    // Inner PDF document
    const innerActive = getDeepActive(pdfWin.document);
    if (isEditable(innerActive)) return;

    // Outer reader document
    let outerDoc = null;
    try { outerDoc = reader?._iframeWindow?.document; } catch (_) {}
    const outerActive = getDeepActive(outerDoc);
    if (isEditable(outerActive)) return;

    // ── 3. Visible search / find UI detection ──
    //    Only check for known Zotero / PDF.js search bar classes.
    const hasVisibleSearchUI = (doc) => {
      if (!doc) return false;
      const selectors = [
        '.findbar:not(.hidden):not([hidden])',
        '.findbar[opened]',
        '.omnisearch:not([hidden])',
        '.zotero-omnisearch:not([hidden])',
      ];
      for (const sel of selectors) {
        try {
          const el = doc.querySelector(sel);
          if (el) return true;
        } catch (_) {}
      }
      return false;
    };
    if (hasVisibleSearchUI(pdfWin.document)) return;
    if (hasVisibleSearchUI(outerDoc)) return;

    // ── 4. PDF.js findBar state check ──
    try {
      const findBar = pdfWin.PDFViewerApplication?.findBar;
      if (findBar && (findBar.opened || findBar.visible || findBar.active)) return;
    } catch (_) {}

    // Smooth hold scrolling: start on j/k/H/L when no count prefix is pending.
    const smoothSpec = this._smoothHoldSpecForEvent(event, state);
    if (smoothSpec) {
      this._startSmoothHoldScroll(state, pdfWin, smoothSpec);
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    // Mark mode: user is setting or jumping to a mark.
    if (state.markMode) {
      const keyStr = this._keyString(event);
      (void 0);
      // Modifier keys (Shift, Ctrl, Alt, Meta) are pressed and released separately
      // from the main key. An empty keyStr means a modifier keydown event — ignore it
      // and stay in mark mode so the subsequent letter key is processed.
      if (!keyStr) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (keyStr === 'escape') {
        state.markMode = null;
        this._updateIndicator(state);
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (state.markMode === 'jump' && keyStr === '`') {
        state.markMode = null;
        this._jumpBackAndForth(state, reader, pdfWin);
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (/^[a-zA-Z]$/.test(keyStr)) {
        const isGlobal = keyStr === keyStr.toUpperCase();
        const letter = keyStr.toLowerCase();
        (void 0);
        if (state.markMode === 'set') {
          this._setMark(state, reader, pdfWin, letter, isGlobal);
        } else {
          this._jumpToMark(state, reader, pdfWin, letter, isGlobal);
        }
        state.markMode = null;
        this._updateIndicator(state);
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // Any other key cancels mark mode without action
      state.markMode = null;
      this._updateIndicator(state);
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    // Hint mode: user is picking a selection starting point.
    if (state.hintMode) {
      event.preventDefault();
      event.stopPropagation();
      const key = event.key;
      if (key === 'Escape') {
        if (state.hintStage === 'fine') {
          // Return to coarse sentence hints
          this._showVisualHints(state, pdfWin);
          return;
        }
        this._clearVisualHints(state, pdfWin);
        this._setMode(state, 'normal');
        return;
      }
      if (key === 'Backspace') {
        if (state.hintStage === 'fine') {
          this._showVisualHints(state, pdfWin);
          return;
        }
        if (state.hintBuffer) {
          state.hintBuffer = state.hintBuffer.slice(0, -1);
          this._filterHints(state, pdfWin, state.hintBuffer);
        }
        return;
      }
      if (!/^[a-z]$/.test(key)) return;

      state.hintBuffer += key;

      // Reset typing timeout
      clearTimeout(state.hintTimeout);
      state.hintTimeout = setTimeout(() => {
        if (!state.hintMode || !state.hintBuffer) return;
        // Timeout expired: if current buffer is an exact match, select it
        const hint = state.hintMap[state.hintBuffer];
        if (hint) {
          this._selectHint(state, pdfWin, state.hintBuffer);
        } else {
          this._clearVisualHints(state, pdfWin);
          this._setMode(state, 'normal');
        }
      }, this.getHintTimeout());

      // Exact match with no other hints sharing this prefix → select immediately
      const exact = state.hintMap[state.hintBuffer];
      const hasPrefix = Object.keys(state.hintMap).some(k =>
        k !== state.hintBuffer && k.startsWith(state.hintBuffer)
      );
      if (exact && !hasPrefix) {
        this._selectHint(state, pdfWin, state.hintBuffer);
        return;
      }

      // Some hints share this prefix → filter badges and wait for next char
      if (hasPrefix) {
        this._filterHints(state, pdfWin, state.hintBuffer);
        return;
      }

      // No exact match and no prefix match → clear buffer and retry with current key
      state.hintBuffer = key;
      const exact2 = state.hintMap[state.hintBuffer];
      const hasPrefix2 = Object.keys(state.hintMap).some(k =>
        k !== state.hintBuffer && k.startsWith(state.hintBuffer)
      );
      if (exact2 && !hasPrefix2) {
        this._selectHint(state, pdfWin, state.hintBuffer);
        return;
      }
      if (hasPrefix2) {
        this._filterHints(state, pdfWin, state.hintBuffer);
        return;
      }

      // Still nothing → cancel
      this._clearVisualHints(state, pdfWin);
      this._setMode(state, 'normal');
      return;
    }

    // TOC picker open: intercept navigation keys even when the input is focused.
    if (state.tocPickerOpen) {
      this._onTOCPickerKeyDown(event, state, pdfWin);
      return;
    }

    // Outline explorer open: intercept all navigation keys.
    if (state.outlineExplorerOpen) {
      this._onReaderOutlineExplorerKeyDown(event, reader, state, pdfWin);
      return;
    }

    // Block 'i' in normal mode — Zotero 9+ used this for read-aloud in some
    // versions. The plugin binds it to enterInsert, so we stop propagation
    // before Zotero's handler (if any) can fire.
    if (state.mode === 'normal' && event.key === 'i' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }

    // Insert mode: pass through except Escape.
    if (state.mode === 'insert') {
      const k = this._keyString(event);
      if (k === 'escape') {
        event.preventDefault();
        event.stopPropagation();
        if (state._commentOverlayInput) {
          this._saveAndCloseAnnotationCommentOverlay(state);
        }
        this._setMode(state, 'normal');
      }
      return;
    }

    // Ignore when a form element is focused.
    const target = event.target;
    if (target && (
      target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
      target.isContentEditable
    )) return;

    const keyStr = this._keyString(event);
    (void 0);
    if (!keyStr) return;

    // Accumulate a count prefix (1–9 to start, 0 to extend) in normal, visual,
    // and cursor modes.
    if ((state.mode === 'normal' || state.mode === 'visual' || state.mode === 'cursor') && /^\d$/.test(keyStr)) {
      if (keyStr !== '0' || state.countBuffer) {
        state.countBuffer = (state.countBuffer || '') + keyStr;
        event.preventDefault();
        event.stopPropagation();
        this._updateIndicator(state);
        return;
      }
    }

    const newBuffer = state.keyBuffer + keyStr;
    const bindings  = this.getBindings();
    const modePrefix = state.mode + ':';

    const possible = Object.keys(bindings).filter(k => k.startsWith(modePrefix + newBuffer));
    const exact    = bindings[modePrefix + newBuffer];
    (void 0);

    if (possible.length === 0 && !exact) {
      state.keyBuffer = '';
      state.countBuffer = '';
      clearTimeout(state.keyTimeout);
      state.keyTimeout = null;
      const sp = Object.keys(bindings).filter(k => k.startsWith(modePrefix + keyStr));
      const se = bindings[modePrefix + keyStr];
      if (sp.length === 0 && !se) return;
      this._processBuffer(keyStr, se, sp, modePrefix, bindings, state);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this._processBuffer(newBuffer, exact, possible, modePrefix, bindings, state);
  },

  _processBuffer(buffer, exact, possible, modePrefix, bindings, state) {
    clearTimeout(state.keyTimeout);
    state.keyTimeout = null;
    const longerPossible = possible.filter(k => k.length > modePrefix.length + buffer.length);
    (void 0);

    if (exact && longerPossible.length === 0) {
      state.keyBuffer = '';
      const count = state.countBuffer ? parseInt(state.countBuffer, 10) : 0;
      state.countBuffer = '';
      this._updateIndicator(state);   // clear buffer display before action
      state.executeAction(bindings[modePrefix + buffer], count);
      return;
    }
    if (exact && longerPossible.length > 0) {
      state.keyBuffer = buffer;
      this._updateIndicator(state);
      state.keyTimeout = setTimeout(() => {
        state.keyBuffer = '';
        const count = state.countBuffer ? parseInt(state.countBuffer, 10) : 0;
        state.countBuffer = '';
        this._updateIndicator(state);
        state.executeAction(exact, count);
      }, 800);
      return;
    }
    if (!exact && possible.length > 0) {
      state.keyBuffer = buffer;
      this._updateIndicator(state);   // show pending buffer (e.g. "z" waiting for next key)
      state.keyTimeout = setTimeout(() => {
        state.keyBuffer = '';
        state.countBuffer = '';
        this._updateIndicator(state);
      }, 1200);
      return;
    }
    state.keyBuffer = '';
    state.countBuffer = '';
    this._updateIndicator(state);
  },

  _keyString(event) {
    const key = event.key;
    if (!key || key === 'Dead' || key === 'Unidentified') return '';
    if (['Control', 'Alt', 'Meta', 'Shift', 'CapsLock'].includes(key)) return '';
    // System shortcuts (⌘ on Mac) should never match vim bindings.
    if (event.metaKey) return '';
    const parts = [];
    if (event.ctrlKey) parts.push('ctrl');
    if (event.altKey) parts.push('alt');
    parts.push(key.length === 1 ? key : key.toLowerCase());
    return parts.join('+');
  },

  // ── Action dispatcher ─────────────────────────────────────────────────────

  _executeAction(action, reader, state, pdfWin, count = 0) {
    (void 0);

    const step = this.getScrollStep();
    const getContainer = () =>
      pdfWin.PDFViewerApplication?.pdfViewer?.container ||
      pdfWin.document.getElementById('viewerContainer');
    const scrollBy  = (dy) => { try { getContainer()?.scrollBy(0, dy); } catch (_) {} };
    const viewportH = () => { try { return getContainer()?.clientHeight || 600; } catch (_) { return 600; } };

    // Scrolling / page navigation clears any active annotation selection so that
    // zb (scrollBottom) correctly falls through to the scroll-to-bottom path.
    const clearAnnotation = () => { state.lastAnnotationKey = null; };

    switch (action) {
      case 'scrollDown':    clearAnnotation(); scrollBy(step);                         break;
      case 'scrollUp':      clearAnnotation(); scrollBy(-step);                        break;
      case 'scrollLeft':    clearAnnotation(); try { getContainer()?.scrollBy(-step, 0); } catch (_) {} break;
      case 'scrollRight':   clearAnnotation(); try { getContainer()?.scrollBy(step, 0); } catch (_) {} break;
      case 'halfPageDown':  clearAnnotation(); scrollBy(Math.round(viewportH() / 2)); break;
      case 'halfPageUp':    clearAnnotation(); scrollBy(-Math.round(viewportH() / 2));break;
      case 'fullPageDown':  clearAnnotation(); scrollBy(viewportH());                  break;
      case 'fullPageUp':    clearAnnotation(); scrollBy(-viewportH());                 break;
      case 'scrollTop':    clearAnnotation(); this._scrollToPagePosition(pdfWin, 'top');    break;
      case 'scrollCenter': clearAnnotation(); this._scrollToPagePosition(pdfWin, 'center'); break;
      case 'scrollBottom': clearAnnotation(); this._scrollToPagePosition(pdfWin, 'bottom'); break;
      case 'zoomIn':       clearAnnotation(); this._zoomIn(pdfWin);      break;
      case 'zoomOut':      clearAnnotation(); this._zoomOut(pdfWin);     break;
      case 'zoomReset':    clearAnnotation(); this._zoomReset(pdfWin);   break;

      case 'prevPage':
        clearAnnotation();
        try { reader._internalReader.navigateToPreviousPage(); } catch (e) {
          (void 0); } break;
      case 'nextPage':
        clearAnnotation();
        try { reader._internalReader.navigateToNextPage(); } catch (e) {
          (void 0); } break;
      case 'firstPage':
        clearAnnotation();
        try { reader._internalReader.navigateToFirstPage(); } catch (e) {
          (void 0); } break;
      case 'lastPage':
        clearAnnotation();
        if (count > 0) {
          try {
            const readerWin = reader._iframeWindow;
            reader._internalReader.navigate(Cu.cloneInto({ pageIndex: count - 1 }, readerWin));
            (void 0);
          } catch (e) {
            (void 0); }
        } else {
          try { reader._internalReader.navigateToLastPage(); } catch (e) {
            (void 0); }
        }
        break;

      case 'openSearch':      this._openSearch(reader, pdfWin);           break;
      case 'findNext':        this._findNext(state, reader);              break;
      case 'findPrevious':    this._findPrevious(state, reader);          break;
      case 'prevAnnotation':  this._navigateAnnotation(state, reader, -1); break;
      case 'nextAnnotation':  this._navigateAnnotation(state, reader, +1); break;
      case 'editAnnotation':    this._editAnnotation(state, reader);         break;
      case 'deleteAnnotation':  this._deleteAnnotation(state, reader);                        break;
      case 'recolorYellow':   this._recolorAnnotation(state, reader, this.COLORS.yellow); break;
      case 'recolorRed':      this._recolorAnnotation(state, reader, this.COLORS.red);    break;
      case 'recolorGreen':    this._recolorAnnotation(state, reader, this.COLORS.green);  break;
      case 'recolorBlue':
        if (state.lastAnnotationKey) {
          this._recolorAnnotation(state, reader, this.COLORS.blue);
        } else {
          this._scrollToPagePosition(pdfWin, 'bottom');
        }
        break;
      case 'recolorPurple':   this._recolorAnnotation(state, reader, this.COLORS.purple); break;
      case 'filterYellow':    this._filterByColor(state, reader, this.COLORS.yellow); break;
      case 'filterRed':       this._filterByColor(state, reader, this.COLORS.red);    break;
      case 'filterGreen':     this._filterByColor(state, reader, this.COLORS.green);  break;
      case 'filterBlue':      this._filterByColor(state, reader, this.COLORS.blue);   break;
      case 'filterPurple':    this._filterByColor(state, reader, this.COLORS.purple); break;
      case 'filterClear':     this._filterByColor(state, reader, null);               break;
      case 'yankAnnotation':        this._yankAnnotation(state, reader);          break;
      case 'yankAnnotationComment': this._yankAnnotationComment(state, reader);  break;
      case 'yankParagraph':         this._yankParagraph(state, pdfWin);           break;
      case 'clearSearch':       this._clearSearch(reader, pdfWin);          break;

      case 'readAloud':         this._toggleReadAloud(state, reader);      break;
      case 'fuzzyTOC':            this._openTOCPicker(state, reader, pdfWin); break;

      case 'followLink':
        this._showLinkHints(state, pdfWin);
        break;
      case 'enterVisual':
        if (this.isModeEnabled('visual')) this._enterVisualMode(state, pdfWin);
        break;
      case 'enterCursorMode':
        if (this.isModeEnabled('cursor')) this._enterCursorMode(state, pdfWin);
        break;
      case 'toggleVisualMode':
        this._toggleVisualMode(state, pdfWin);
        break;
      case 'toggleCursorMode':
        this._toggleCursorMode(state, pdfWin);
        break;
      case 'enterInsert':
        if (this.isModeEnabled('insert')) {
          this._setMode(state, 'insert');
          // If an annotation is currently selected, focus its comment field.
          if (state.lastAnnotationKey) {
            this._focusAnnotationComment(state, reader);
          }
        }
        break;
      case 'exitMode':
        this._setMode(state, 'normal');
        try { pdfWin.getSelection()?.removeAllRanges(); } catch (_) {}
        break;

      // Visual selection via caretPositionFromPoint (j/k)
      // and Selection.modify() for character/word/paragraph.
      case 'extendDown':              this._extendByLine(state, pdfWin, +1, count);  break;
      case 'extendUp':                this._extendByLine(state, pdfWin, -1, count);  break;
      case 'extendRight':             this._extendByChar(state, pdfWin, +1, count);               break;
      case 'extendLeft':              this._extendByChar(state, pdfWin, -1, count);               break;
      case 'extendWordForward':        this._selModify(pdfWin, 'extend', 'forward',  'word', count); this._updateVisualCursor(state, pdfWin); this._updateDesiredColumn(state, pdfWin); break;
      case 'extendWordBackward':       this._selModify(pdfWin, 'extend', 'backward', 'word', count); this._updateVisualCursor(state, pdfWin); this._updateDesiredColumn(state, pdfWin); break;
      case 'extendLineStart':          this._extendToLineBoundary(state, pdfWin, false);             break;
      case 'extendLineEnd':            this._extendToLineBoundary(state, pdfWin, true);              break;
      case 'extendSentenceForward':    this._extendBySentence(state, pdfWin, +1, count);             break;
      case 'extendSentenceBackward':   this._extendBySentence(state, pdfWin, -1, count);             break;
      case 'extendParagraphForward':   this._extendByParagraph(state, pdfWin, +1, count);            break;
      case 'extendParagraphBackward':  this._extendByParagraph(state, pdfWin, -1, count);            break;

      // Cursor mode — movement
      case 'cursorMoveDown':      this._moveCursorByLine(state, pdfWin, +1, count);      break;
      case 'cursorMoveUp':        this._moveCursorByLine(state, pdfWin, -1, count);      break;
      case 'cursorMoveLeft':      this._moveCursorByChar(state, pdfWin, -1, count);      break;
      case 'cursorMoveRight':     this._moveCursorByChar(state, pdfWin, +1, count);      break;
      case 'cursorMoveWordForward': this._moveCursorByWord(state, pdfWin, +1, count);      break;
      case 'cursorMoveWordBackward': this._moveCursorByWord(state, pdfWin, -1, count);     break;
      case 'cursorBigWordForward':  this._moveCursorByBigWord(state, pdfWin, +1, count);   break;
      case 'cursorBigWordBackward': this._moveCursorByBigWord(state, pdfWin, -1, count);   break;
      case 'cursorMoveSentenceForward': this._moveCursorBySentence(state, pdfWin, +1, count); break;
      case 'cursorMoveSentenceBackward': this._moveCursorBySentence(state, pdfWin, -1, count); break;
      case 'cursorMoveParagraphForward': this._moveCursorByParagraph(state, pdfWin, +1, count); break;
      case 'cursorMoveParagraphBackward': this._moveCursorByParagraph(state, pdfWin, -1, count); break;

      // Cursor mode — actions
      case 'copyWord':           this._copyWordAtCursor(state, pdfWin);       break;
      case 'yankLine':           this._yankLineAtCursor(state, pdfWin);       break;
      case 'highlightWordYellow': this._highlightWordAtCursor(state, reader, pdfWin, this.COLORS.yellow); break;
      case 'highlightWordRed':    this._highlightWordAtCursor(state, reader, pdfWin, this.COLORS.red);    break;
      case 'highlightWordGreen':  this._highlightWordAtCursor(state, reader, pdfWin, this.COLORS.green);  break;
      case 'highlightWordBlue':   this._highlightWordAtCursor(state, reader, pdfWin, this.COLORS.blue);   break;
      case 'highlightWordPurple': this._highlightWordAtCursor(state, reader, pdfWin, this.COLORS.purple); break;
      case 'addNote':            this._addNoteAtCursor(state, reader, pdfWin); break;

      case 'highlightYellow':  this._highlight(state, reader, pdfWin, this.COLORS.yellow);  break;
      case 'highlightRed':     this._highlight(state, reader, pdfWin, this.COLORS.red);     break;
      case 'highlightGreen':   this._highlight(state, reader, pdfWin, this.COLORS.green);   break;
      case 'highlightBlue':    this._highlight(state, reader, pdfWin, this.COLORS.blue);    break;
      case 'highlightPurple':  this._highlight(state, reader, pdfWin, this.COLORS.purple);  break;
      case 'addNote':          this._addNote(state, reader, pdfWin);                         break;
      case 'copySelection':    this._copySelection(state, pdfWin);                           break;
      case 'searchSelection':  this._searchSelection(state, reader, pdfWin);                 break;
      case 'swapVisualEnds':   this._swapVisualEnds(state, pdfWin);                          break;

      case 'activateVerticalSplit':   this._activateVerticalSplit(state, reader);     break;
      case 'activateHorizontalSplit': this._activateHorizontalSplit(state, reader);   break;
      case 'closeSplit':              this._closeSplit(state, reader);                 break;
      case 'focusLeft':               this._focusSplit(state, reader, 'left');         break;
      case 'focusRight':              this._focusSplit(state, reader, 'right');        break;
      case 'focusUp':                 this._focusSplit(state, reader, 'up');           break;
      case 'focusDown':               this._focusSplit(state, reader, 'down');         break;

      case 'enterMarkSet':            state.markMode = 'set';  this._updateIndicator(state); (void 0); break;
      case 'enterMarkJump':           state.markMode = 'jump'; this._updateIndicator(state); (void 0); break;

      case 'toggleReaderSidebarOutline': this._toggleReaderOutlineExplorer(state, reader, pdfWin); break;

      // Delegate main-window actions from reader context
      case 'mainFuzzyAll':
      case 'mainFuzzyCollection':
      case 'mainTabPick':
      case 'mainYankCitekey':
      case 'mainOpenPDF':
      case 'mainClosePDF':
      case 'mainPrevTab':
      case 'mainNextTab':
        this._delegateToMainWindow(action, count); break;

      default: (void 0);
    }
  },

  // ── Visual mode helpers ───────────────────────────────────────────────────

  _enterVisualMode(state, pdfWin) {
    state.visualCursor = null;   // always start fresh — old textNode may be stale
    state._cursorPos = null;     // clear tracked cursor position
    this._setMode(state, 'visual');
    try {
      const sel = pdfWin.getSelection();
      if (sel && !sel.isCollapsed) return;   // keep existing mouse selection
    } catch (_) {}
    this._showVisualHints(state, pdfWin);
  },

  _enterCursorMode(state, pdfWin) {
    state.visualCursor = null;
    this._setMode(state, 'cursor');
    this._showVisualHints(state, pdfWin);
  },

  _toggleVisualMode(state, pdfWin) {
    // From cursor mode → create a collapsed selection and enter visual mode
    if (state.mode === 'cursor') {
      if (state.visualCursor) {
        try {
          const sel = pdfWin.getSelection();
          const r = pdfWin.document.createRange();
          r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
          state.visualCursor = { textNode: sel.anchorNode, offset: sel.anchorOffset };
        } catch (_) {}
      }
      this._setMode(state, 'visual');
      this._updateVisualCursor(state, pdfWin);
    } else if (state.mode === 'visual') {
      this._toggleCursorMode(state, pdfWin);
    }
  },

  _toggleCursorMode(state, pdfWin) {
    // From visual mode → collapse selection to focus and enter cursor mode
    if (state.mode === 'visual') {
      const sel = pdfWin.getSelection();
      if (sel?.focusNode) {
        state.visualCursor = { textNode: sel.focusNode, offset: sel.focusOffset };
      }
      sel?.removeAllRanges?.();
      this._setMode(state, 'cursor');
      this._updateVisualCursor(state, pdfWin);
    } else if (state.mode === 'cursor') {
      this._toggleVisualMode(state, pdfWin);
    }
  },

  /**
   * Show Tridactyl-style letter hint badges at the start of each visible
   * sentence.  The user presses a letter to anchor selection at that point.
   */
  _showVisualHints(state, pdfWin) {
    this._clearVisualHints(state, pdfWin);
    const doc      = pdfWin.document;
    const starts   = this._findSentenceStarts(pdfWin);
    const labels   = this._generateHintLabels(starts.length);
    const hints    = {};

    // Warn user if sentence strategy found very few hints
    if (this.getVisualHintGranularity() === 'sentence' && starts.length < 5) {
      this._showStatus(state, 'Only ' + starts.length + ' sentence hints — try Paragraph or Word in Preferences', 3000);
    }

    for (let i = 0; i < starts.length; i++) {
      const { textNode, offset } = starts[i];
      const label = labels[i];

      // Compute badge position: rect of the character at this offset.
      let badgeLeft, badgeTop;
      try {
        const r = doc.createRange();
        r.setStart(textNode, offset);
        r.setEnd(textNode, Math.min(offset + 1, textNode.length));
        const rects = r.getClientRects();
        if (rects.length > 0) { badgeLeft = rects[0].left; badgeTop = rects[0].top; }
      } catch (_) {}
      if (badgeLeft === undefined) {
        const pr = textNode.parentElement?.getBoundingClientRect?.();
        if (!pr) continue;
        badgeLeft = pr.left; badgeTop = pr.top;
      }

      const badge = doc.createElement('div');
      badge.setAttribute('data-zv-hint', label);
      badge.textContent = label;
      badge.style.cssText =
        'position:fixed;' +
        'left:' + Math.max(0, Math.round(badgeLeft) - 2) + 'px;' +
        'top:'  + Math.round(badgeTop) + 'px;' +
        'background:#FFD400;color:#000;' +
        'font:bold 11px/1.4 monospace;' +
        'padding:2px 5px;border-radius:2px;' +
        'min-width:14px;text-align:center;' +
        'z-index:99999;pointer-events:none;' +
        'border:1px solid #b8960c;' +
        'box-shadow:0 1px 3px rgba(0,0,0,.4);' +
        'transition:opacity 150ms;';
      doc.body.appendChild(badge);
      hints[label] = { textNode, offset, index: i };
    }

    if (Object.keys(hints).length > 0) {
      state.hintMode = true;
      state.hintStage = 'coarse';
      state.hintMap  = hints;
      state.hintStarts = starts;
      state.hintSelected = null;
    } else {
      this._placeCursorAtFirstText(state, pdfWin);
    }
  },

  /**
   * Show word-level hint badges inside a single sentence.
   * Called after the user selects a sentence hint in coarse stage.
   */
  _showWordHints(state, pdfWin, sentenceStart) {
    if (!sentenceStart) return;
    this._clearHintBadges(pdfWin);
    const doc = pdfWin.document;
    const words = this._findWordStartsInSentence(pdfWin, sentenceStart);
    const labels = this._generateHintLabels(words.length);
    const hints = {};

    for (let i = 0; i < words.length; i++) {
      const { textNode, offset } = words[i];
      const label = labels[i];
      let badgeLeft, badgeTop;
      try {
        const r = doc.createRange();
        r.setStart(textNode, offset);
        r.setEnd(textNode, Math.min(offset + 1, textNode.length));
        const rects = r.getClientRects();
        if (rects.length > 0) { badgeLeft = rects[0].left; badgeTop = rects[0].top; }
      } catch (_) {}
      if (badgeLeft === undefined) {
        const pr = textNode.parentElement?.getBoundingClientRect?.();
        if (!pr) continue;
        badgeLeft = pr.left; badgeTop = pr.top;
      }
      const badge = doc.createElement('div');
      badge.setAttribute('data-zv-hint', label);
      badge.textContent = label;
      badge.style.cssText =
        'position:fixed;' +
        'left:' + Math.max(0, Math.round(badgeLeft) - 2) + 'px;' +
        'top:'  + Math.round(badgeTop) + 'px;' +
        'background:#FFD400;color:#000;' +
        'font:bold 11px/1.4 monospace;' +
        'padding:2px 5px;border-radius:2px;' +
        'min-width:14px;text-align:center;' +
        'z-index:99999;pointer-events:none;' +
        'border:1px solid #b8960c;' +
        'box-shadow:0 1px 3px rgba(0,0,0,.4);' +
        'transition:opacity 150ms;';
      doc.body.appendChild(badge);
      hints[label] = { textNode, offset };
    }

    if (Object.keys(hints).length > 0) {
      state.hintStage = 'fine';
      state.hintMap = hints;
      state.hintBuffer = '';
    } else {
      // No word hints found — anchor at sentence start
      this._selectHint(state, pdfWin, null, sentenceStart);
    }
  },

  /**
   * Collect word-start positions within a single sentence boundary.
   */
  _findWordStartsInSentence(pdfWin, sentenceStart) {
    const doc = pdfWin.document;
    const results = [];
    try {
      const r = doc.createRange();
      r.setStart(sentenceStart.textNode, sentenceStart.offset);
      // Approximate sentence end: scan forward for sentence-ending punctuation
      let endNode = sentenceStart.textNode;
      let endOffset = sentenceStart.offset;
      const spans = Array.from(doc.querySelectorAll('.textLayer span'));
      spans.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const dy = ra.top - rb.top;
        return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
      });
      const nodes = [];
      for (const sp of spans) {
        const tn = sp.firstChild;
        if (tn && tn.nodeType === 3 && tn.data?.trim()) nodes.push(tn);
      }
      let startIdx = nodes.indexOf(sentenceStart.textNode);
      if (startIdx < 0) startIdx = 0;
      const SENT_END = /[.!?]['"\)\]]*(?:\s+|$)/;
      for (let i = startIdx; i < nodes.length; i++) {
        const tn = nodes[i];
        const text = tn.data;
        const startPos = (i === startIdx) ? sentenceStart.offset : 0;
        const sub = text.slice(startPos);
        const m = SENT_END.exec(sub);
        if (m) {
          endNode = tn;
          endOffset = startPos + m.index + m[0].length;
          break;
        }
        if (i === nodes.length - 1) {
          endNode = tn;
          endOffset = text.length;
        }
      }
      r.setEnd(endNode, endOffset);

      // Walk text nodes in the range and find word starts
      const walker = doc.createTreeWalker(
        r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentNode : r.commonAncestorContainer,
        0x4, null
      );
      let node;
      let started = false;
      while ((node = walker.nextNode())) {
        if (!started) {
          if (node !== sentenceStart.textNode) continue;
          started = true;
        }
        const text = node.data;
        const startOff = (node === sentenceStart.textNode) ? sentenceStart.offset : 0;
        const endOff = (node === endNode) ? endOffset : text.length;
        const sub = text.slice(startOff, endOff);
        const wordPat = /\S+/g;
        let wm;
        while ((wm = wordPat.exec(sub)) !== null) {
          results.push({ textNode: node, offset: startOff + wm.index });
        }
        if (node === endNode) break;
      }
    } catch (e) {
      (void 0);
    }
    return results;
  },

  _clearHintBadges(pdfWin) {
    if (!pdfWin) return;
    try {
      for (const el of pdfWin.document.querySelectorAll('[data-zv-hint]')) el.remove();
    } catch (_) {}
  },

  /**
   * Show Tridactyl-style letter hint badges on every visible clickable link
   * in the PDF.js annotation layer.  Pressing the letter simulates a click.
   */
  async _showLinkHints(state, pdfWin) {
    this._clearVisualHints(state, pdfWin);
    const doc       = pdfWin.document;
    const hints     = {};

    const container =
      doc.getElementById('viewerContainer') ||
      doc.querySelector('.pdfViewer') || doc.body;
    const viewH = container.clientHeight;

    // Cancel any previous async run so stale results don't re-enable hints.
    state._zvHintGen = (state._zvHintGen || 0) + 1;
    const myGen = state._zvHintGen;

    const candidates = [];
    const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;

    if (pdfViewer) {
      const visiblePages = pdfViewer._getVisiblePages
        ? pdfViewer._getVisiblePages()
        : { views: pdfViewer._pages || [] };

      for (const pageView of visiblePages.views) {
        try {
          // The lightweight viewport object has {id, x, y, visibleArea, view, percent, widthPercent}.
          // The real PDFPageView is either pageView.view or pdfViewer._pages[id-1].
          let realPageView = pageView;
          if (!realPageView.pdfPage) {
            realPageView = pageView.view || null;
          }
          if (!realPageView?.pdfPage && pdfViewer._pages?.[pageView.id - 1]) {
            realPageView = pdfViewer._pages[pageView.id - 1];
          }

          if (!realPageView?.pdfPage) continue;

          // Fetch raw PDF annotations (cached Promise or fresh).
          let annArray = null;
          if (realPageView.pdfPage._annotations) {
            annArray = await realPageView.pdfPage._annotations;
          } else if (typeof realPageView.pdfPage.getAnnotations === 'function') {
            annArray = await realPageView.pdfPage.getAnnotations({ intent: 'display' });
          }

          if (!annArray?.length) continue;

          const viewport = realPageView.viewport;
          const pageDiv  = realPageView.div;
          const pageRect = pageDiv.getBoundingClientRect();

          // Diagnostic: log what annotations exist on this page
          const subtypes = annArray.map(a => a.subtype || a.type || 'unknown').join(',');
          (void 0);

          for (const ann of annArray) {
            if (ann.subtype !== 'Link') continue;

            // Convert PDF rectangle to viewport CSS pixels.
            let vRect = null;
            try {
              vRect = viewport.convertToViewportRectangle(ann.rect);
            } catch (e) {
              continue;
            }

            const vLeft   = Math.min(vRect[0], vRect[2]);
            const vRight  = Math.max(vRect[0], vRect[2]);
            const vTop    = Math.min(vRect[1], vRect[3]);
            const vBottom = Math.max(vRect[1], vRect[3]);
            const left   = pageRect.left + vLeft;
            const top    = pageRect.top  + vTop;
            const width  = vRight  - vLeft;
            const height = vBottom - vTop;
            const right  = left + width;
            const bottom = top  + height;

            if (width <= 0 || height <= 0 || bottom <= 0 || top >= viewH) continue;

            // Try to find the matching DOM element on this page.
            let target = null;
            const linkSections = pageDiv.querySelectorAll('.annotationLayer .linkAnnotation');
            for (const sec of linkSections) {
              const secRect = sec.getBoundingClientRect();
              if (Math.abs(secRect.left - left) < 10 && Math.abs(secRect.top - top) < 10) {
                target = sec.querySelector('a') || sec;
                break;
              }
            }

            // If no DOM element matched, store the annotation object itself
            // so _selectHint can trigger the link via the PDF.js API.
            if (!target) {
              target = { _zvLinkAnnotation: ann };
            }

            candidates.push({ target, rect: { left, top, width, height, right, bottom } });
          }
        } catch (e) {
          (void 0);
        }
      }
    }

    // Aborted by Escape / another f press?
    if (state._zvHintGen !== myGen) {
      (void 0);
      return;
    }

    (void 0);

    // Fallback: if the PDF API found nothing, fall back to DOM-based detection
    // (useful for EPUBs / snapshots / text-layer auto-links / Zotero overlays).
    if (candidates.length === 0) {
      const uiSelectors = ['#toolbarContainer', '#secondaryToolbar', '.findbar',
                           '.dialog', '.modal', '#thumbnailView', '#outlineView',
                           '#attachmentsView', '#annotationsView', '#errorWrapper',
                           '#loadingBar', '#sidebarContainer', '#editorContainer'];
      const seen = new Set();

      // 1. Every <a> in the document that isn't UI chrome
      for (const a of doc.querySelectorAll('a')) {
        if (seen.has(a)) continue;
        let isUI = false;
        for (const sel of uiSelectors) {
          if (a.closest(sel)) { isUI = true; break; }
        }
        if (isUI) continue;
        const r = a.getBoundingClientRect();
        (void 0);
        if (r.width > 0 && r.height > 0 && r.top < viewH && r.bottom > 0) {
          seen.add(a);
          candidates.push({ target: a, rect: r });
        }
      }

      // 2. Any element with cursor:pointer that isn't UI chrome
      if (candidates.length === 0) {
        for (const el of doc.querySelectorAll('*')) {
          if (seen.has(el)) continue;
          let isUI = false;
          for (const sel of uiSelectors) {
            if (el.closest(sel)) { isUI = true; break; }
          }
          if (isUI) continue;
          try {
            if (pdfWin.getComputedStyle(el).cursor === 'pointer') {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0 && r.top < viewH && r.bottom > 0) {
                seen.add(el);
                candidates.push({ target: el, rect: r });
              }
            }
          } catch (_) {}
        }
      }

      (void 0);
    }

    // Sort top-to-bottom, left-to-right
    candidates.sort((a, b) => {
      const dy = a.rect.top - b.rect.top;
      return Math.abs(dy) > 5 ? dy : a.rect.left - b.rect.left;
    });

    const labels = this._generateHintLabels(candidates.length);
    for (let i = 0; i < candidates.length; i++) {
      const { target, rect } = candidates[i];
      const label = labels[i];

      const badge = doc.createElement('div');
      badge.setAttribute('data-zv-hint', label);
      badge.textContent = label;
      badge.style.cssText =
        'position:fixed;' +
        'left:' + Math.max(0, Math.round(rect.left) - 2) + 'px;' +
        'top:'  + Math.round(rect.top) + 'px;' +
        'background:#FFD400;color:#000;' +
        'font:bold 11px/1.4 monospace;' +
        'padding:2px 5px;border-radius:2px;' +
        'min-width:14px;text-align:center;' +
        'z-index:99999;pointer-events:none;' +
        'border:1px solid #b8960c;' +
        'box-shadow:0 1px 3px rgba(0,0,0,.4);' +
        'transition:opacity 150ms;';
      doc.body.appendChild(badge);
      hints[label] = { element: target };
    }

    if (Object.keys(hints).length > 0) {
      if (state._zvHintGen === myGen) {
        state.hintMode = true;
        state.hintMap  = hints;
      }
    } else {
      this._showStatus(state, 'No links on page', 2000);
    }
  },

  /**
   * Toggle Read Aloud via the reader's internal API.
   * Mirrors Zotero's own 'r' / 'l' handler logic:
   *   active + no selection → stop; otherwise → start from current position.
   */
  _toggleReadAloud(state, reader) {
    try {
      const mgr = reader._readAloudManager;
      if (mgr?.active && !reader.getSelectionPosition?.()) {
        reader.toggleReadAloudPopup(false);
        this._showStatus(state, 'Read Aloud stopped', 2000);
      } else {
        reader.startReadAloudAtPosition();
        this._showStatus(state, 'Read Aloud started', 2000);
      }
    } catch (e) {
      (void 0);
      this._showStatus(state, 'Read Aloud unavailable', 2000);
    }
  },

  // ── Visual hint strategy dispatcher ─────────────────────────────────────

  /**
   * Collect visible, non-empty text spans from the PDF.js text layer.
   */
  _getVisibleSpans(pdfWin) {
    const doc = pdfWin.document;
    const container =
      doc.getElementById('viewerContainer') ||
      doc.querySelector('.pdfViewer') || doc.body;
    const viewH = container.clientHeight;

    // Try multiple text-layer selectors — some PDFs render per-character
    // spans as divs, or use different DOM structures.
    const selectors = [
      '.textLayer span',
      '.textLayer > div',
      '.textLayer div',
      '.textLayer > span',
    ];
    let spans = [];
    for (const sel of selectors) {
      spans = Array.from(doc.querySelectorAll(sel)).filter(s => {
        const r = s.getBoundingClientRect();
        return r.top < viewH - 4 && r.bottom > 4 && r.width > 4 && r.height > 3 &&
               s.textContent.trim() && s.firstChild?.nodeType === 3;
      });
      if (spans.length > 0) break; // Use first selector that yields results
    }

    spans.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const dy = ra.top - rb.top;
      return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
    });

    return spans;
  },

  /**
   * Group sorted spans into visual lines using y-coordinate clustering.
   * Returns an array of arrays, each inner array is one visual line.
   */
  _groupSpansIntoVisualLines(spans) {
    if (spans.length === 0) return [];
    const lines = [];
    let currentLine = [spans[0]];
    let currentLineTop = spans[0].getBoundingClientRect().top;

    for (let i = 1; i < spans.length; i++) {
      const span = spans[i];
      const rect = span.getBoundingClientRect();
      const lineH = Math.max(rect.height, 8);
      // Same line if within ~0.5× line height vertically
      if (Math.abs(rect.top - currentLineTop) < lineH * 0.6) {
        currentLine.push(span);
      } else {
        lines.push(currentLine);
        currentLine = [span];
        currentLineTop = rect.top;
      }
    }
    lines.push(currentLine);
    return lines;
  },

  /**
   * Strategy dispatcher: returns sentence / paragraph / word starts
   * based on the user's visualHintGranularity preference.
   */
  _findSentenceStarts(pdfWin) {
    const granularity = this.getVisualHintGranularity();
    const maxHints = this.getMaxVisualHints();

    let results;
    switch (granularity) {
      case 'paragraph':
        results = this._findParagraphStarts(pdfWin);
        break;
      case 'word':
        results = this._findWordStarts(pdfWin);
        break;
      case 'sentence':
      default:
        results = this._findSentenceStartsImpl(pdfWin);
        break;
    }

    // If the sentence strategy produces very few results, warn the user
    if (granularity === 'sentence' && results.length < 5) {
      (void 0);
    }

    // Apply max hints limit
    if (results.length > maxHints) {
      (void 0);
      return results.slice(0, maxHints);
    }
    return results;
  },

  /**
   * Sentence-level strategy: improved version of the original algorithm.
   * Changes:
   *   - Accepts any letter (not just uppercase) after sentence-ending punctuation.
   *   - Handles missing whitespace by inserting virtual spaces for visual gaps.
   *   - Uses line-based processing to handle per-character spans.
   *   - Detects sentence boundaries across span boundaries.
   */
  _findSentenceStartsImpl(pdfWin) {
    const doc = pdfWin.document;
    const spans = this._getVisibleSpans(pdfWin);
    const results = [];

    const lastHintTopAt = () => {
      if (!results.length) return -Infinity;
      const prev = results[results.length - 1].textNode.parentElement?.getBoundingClientRect?.();
      return prev ? prev.top : -Infinity;
    };

    // Group spans into visual lines to handle per-character spans
    const lines = this._groupSpansIntoVisualLines(spans);
    let prevLineEndedWithSentence = false;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (line.length === 0) continue;

      const lineTop = line[0].getBoundingClientRect().top;
      const firstSpan = line[0];
      const firstTextNode = firstSpan.firstChild;
      const firstText = firstTextNode.data;

      // Check if this is a new paragraph (large y-gap from previous line)
      if (li > 0) {
        const prevLine = lines[li - 1];
        const prevLineBottom = prevLine[prevLine.length - 1].getBoundingClientRect().bottom;
        const prevLineHeight = Math.max(prevLine[0].getBoundingClientRect().height, 8);
        const isNewBlock = lineTop > prevLineBottom + prevLineHeight * 0.5;

        if (isNewBlock) {
          const off = firstText.search(/\S/);
          if (off >= 0 && Math.abs(lineTop - lastHintTopAt()) > 3) {
            results.push({ textNode: firstTextNode, offset: off });
          }
          prevLineEndedWithSentence = false;
        } else if (prevLineEndedWithSentence) {
          // Previous line ended a sentence; this line starts a new one
          const off = firstText.search(/\S/);
          if (off >= 0 && /[A-Za-z0-9"'\(\[]/.test(firstText[off]) &&
              Math.abs(lineTop - lastHintTopAt()) > 3) {
            results.push({ textNode: firstTextNode, offset: off });
          }
        }
      } else {
        // First line on the page
        const off = firstText.search(/\S/);
        if (off >= 0 && Math.abs(lineTop - lastHintTopAt()) > 3) {
          results.push({ textNode: firstTextNode, offset: off });
        }
      }

      // Build joined line text, inserting virtual spaces for visual gaps
      const lineTextParts = [];
      const charMap = []; // Maps line text offset -> { textNode, localOffset }

      for (let i = 0; i < line.length; i++) {
        const span = line[i];
        const textNode = span.firstChild;
        const text = textNode.data;

        // Map each real character
        for (let j = 0; j < text.length; j++) {
          charMap.push({ textNode, localOffset: j });
        }
        lineTextParts.push(text);

        // If next span has a visual gap, insert a virtual space
        if (i < line.length - 1) {
          const nextSpan = line[i + 1];
          const rect = span.getBoundingClientRect();
          const nextRect = nextSpan.getBoundingClientRect();
          const charWidth = text.length > 0 ? rect.width / text.length : rect.width;
          if (nextRect.left - rect.right > charWidth * 2.5) {
            lineTextParts.push(' ');
            // Virtual space doesn't map to any real span
            charMap.push(null);
          }
        }
      }

      const lineText = lineTextParts.join('');

      // Detect sentence boundaries within the joined line text.
      // Pattern: sentence-ending punctuation + optional quotes/parens +
      //          optional whitespace + sentence start.
      // The `\s*` allows zero whitespace so we catch per-character spans
      // where punctuation and the next sentence are in adjacent spans.
      const pat = /[.!?]['"\)\]]*\s*([A-Za-z0-9"'\(\[])/g;
      let m;
      while ((m = pat.exec(lineText)) !== null) {
        const charOffset = m.index + m[0].length - m[1].length;
        if (charOffset >= 0 && charOffset < charMap.length) {
          const mapEntry = charMap[charOffset];
          if (!mapEntry) continue; // Skip virtual-space characters

          // For zero-whitespace matches, verify the boundary is at a span
          // boundary (to avoid false positives like "e.g.N" inside one span).
          const prevCharOffset = charOffset - 1;
          const hasWhitespaceInText = m[0].match(/\s/);
          if (!hasWhitespaceInText && prevCharOffset >= 0 && prevCharOffset < charMap.length) {
            const prevEntry = charMap[prevCharOffset];
            if (prevEntry && prevEntry.textNode === mapEntry.textNode) {
              // Boundary is inside the same span with no whitespace → skip
              continue;
            }
          }

          const { textNode, localOffset } = mapEntry;
          let charTop = lineTop;
          try {
            const r = doc.createRange();
            r.setStart(textNode, localOffset);
            r.setEnd(textNode, localOffset + 1);
            const cr = r.getClientRects();
            if (cr.length > 0) charTop = cr[0].top;
          } catch (_) {}
          if (Math.abs(charTop - lastHintTopAt()) > 3) {
            results.push({ textNode, offset: localOffset });
          }
        }
      }

      // Track whether this line ends with a sentence terminator
      const trimmedEnd = lineText.trimEnd();
      prevLineEndedWithSentence = /[.!?]['"\)\]]*$/.test(trimmedEnd);
    }

    return results;
  },

  /**
   * Paragraph-level strategy: groups spans into visual lines, then into
   * paragraphs, and places hints at paragraph starts.
   * Also detects heading-like blocks (short text, standalone, all-caps).
   */
  _findParagraphStarts(pdfWin) {
    const spans = this._getVisibleSpans(pdfWin);
    const lines = this._groupSpansIntoVisualLines(spans);
    const results = [];

    const lastHintTopAt = () => {
      if (!results.length) return -Infinity;
      const prev = results[results.length - 1].textNode.parentElement?.getBoundingClientRect?.();
      return prev ? prev.top : -Infinity;
    };

    // Compute average line text length for heading detection
    let totalLineTextLength = 0;
    let lineCount = 0;
    for (const line of lines) {
      const lineText = line.map(s => s.textContent).join('');
      totalLineTextLength += lineText.length;
      lineCount++;
    }
    const avgLineTextLength = lineCount > 0 ? totalLineTextLength / lineCount : 0;

    let prevLineBottom = null;
    let prevLineHeight = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const firstSpan = line[0];
      const firstRect = firstSpan.getBoundingClientRect();
      const lineH = Math.max(firstRect.height, 8);
      const lineText = line.map(s => s.textContent).join('');
      const lineTop = firstRect.top;
      const lineBottom = line[line.length - 1].getBoundingClientRect().bottom;

      // Check if this is a new paragraph (large gap or first line)
      const isNewParagraph = !prevLineBottom ||
        (lineTop > prevLineBottom + prevLineHeight * 0.8);

      // Check if this is a heading-like block
      const isHeading = lineText.length < avgLineTextLength * 0.6 ||
        /^[A-Z0-9\s\-:]+$/.test(lineText.trim()) ||
        (lineText.length > 0 && lineText.length < 30);

      if (isNewParagraph || isHeading) {
        const textNode = firstSpan.firstChild;
        const text = textNode.data;
        const off = text.search(/\S/);
        if (off >= 0 && Math.abs(lineTop - lastHintTopAt()) > 3) {
          results.push({ textNode, offset: off });
        }
      }

      prevLineBottom = lineBottom;
      prevLineHeight = lineH;
    }

    return results;
  },

  /**
   * Word-level strategy: places hints at the first word of each visible line.
   * Good for heavily fragmented or poorly OCR'd text.
   */
  _findWordStarts(pdfWin) {
    const spans = this._getVisibleSpans(pdfWin);
    const lines = this._groupSpansIntoVisualLines(spans);
    const results = [];

    const lastHintTopAt = () => {
      if (!results.length) return -Infinity;
      const prev = results[results.length - 1].textNode.parentElement?.getBoundingClientRect?.();
      return prev ? prev.top : -Infinity;
    };

    for (const line of lines) {
      if (line.length === 0) continue;
      const firstSpan = line[0];
      const textNode = firstSpan.firstChild;
      const text = textNode.data;
      const off = text.search(/\S/);
      if (off >= 0) {
        const rect = firstSpan.getBoundingClientRect();
        if (Math.abs(rect.top - lastHintTopAt()) > 3) {
          results.push({ textNode, offset: off });
        }
      }
    }

    return results;
  },

  _clearVisualHints(state, pdfWin) {
    state.hintMode = false;
    state.hintStage = null;
    state.hintMap  = {};
    state.hintBuffer = '';
    state.hintStarts = [];
    state.hintSelected = null;
    clearTimeout(state.hintTimeout);
    state.hintTimeout = null;
    state._zvHintGen = (state._zvHintGen || 0) + 1; // cancel pending async
    if (!pdfWin) return;
    try {
      for (const el of pdfWin.document.querySelectorAll('[data-zv-hint]')) el.remove();
    } catch (_) {}
  },

  /**
   * Generate Tridactyl-style hint labels for a given number of targets.
   *   1–26  → a, b, c, …, z
   *   27+   → aa, ab, ac, …, az, ba, bb, …, zz
   */
  /**
   * Dim badges whose labels don't start with the current prefix.
   * Fully hides badges that are already ruled out.
   */
  _filterHints(state, pdfWin, prefix) {
    if (!pdfWin) return;
    try {
      for (const badge of pdfWin.document.querySelectorAll('[data-zv-hint]')) {
        const label = badge.getAttribute('data-zv-hint');
        if (label.startsWith(prefix)) {
          badge.style.opacity = '1';
        } else {
          badge.style.opacity = '0.15';
        }
      }
    } catch (_) {}
  },

  _generateHintLabels(count) {
    const chars = 'asdfjklghqwertyuiopzxcvbnm'.split('');
    const labels = [];
    for (let i = 0; i < count && i < chars.length; i++) {
      labels.push(chars[i]);
    }
    let idx = 0;
    while (labels.length < count) {
      const a = chars[Math.floor(idx / chars.length)];
      const b = chars[idx % chars.length];
      labels.push(a + b);
      idx++;
    }
    return labels;
  },

  /**
   * Place or update a blinking cursor element at the current selection focus
   * in the PDF.js iframe.  Call this after every visual selection change.
   *
   * The cursor appears at the "active" (focus) end — the end that moves when
   * the user presses j/k/h/l/w/b etc.  After pressing `o` to swap ends, the
   * cursor jumps to the other end.
   */
  _updateVisualCursor(state, pdfWin) {
    const doc = pdfWin.document;
    for (const el of doc.querySelectorAll('[data-zv-cursor]')) el.remove();
    if (state.mode !== 'visual' && state.mode !== 'cursor') return;

    // Use explicitly tracked cursor position (_cursorPos) when available;
    // fall back to selection focus for backward compatibility.
    let focusNode = null, focusOffset = 0;
    try {
      if (state._cursorPos) {
        focusNode = state._cursorPos.textNode;
        focusOffset = state._cursorPos.offset;
      } else {
        const sel = pdfWin.getSelection();
        if (sel?.focusNode) { focusNode = sel.focusNode; focusOffset = sel.focusOffset; }
      }
    } catch (_) {}
    if (!focusNode && state.visualCursor) {
      focusNode   = state.visualCursor.textNode;
      focusOffset = state.visualCursor.offset;
    }
    if (!focusNode) return;

    // Get the bounding rect of the character at the focus position.
    let rect = null;
    try {
      if (focusNode.nodeType === 3 && focusNode.length > 0) {
        const r   = doc.createRange();
        const off = Math.min(focusOffset, focusNode.length - 1);
        r.setStart(focusNode, off);
        r.setEnd(focusNode, off + 1);
        const rects = r.getClientRects();
        if (rects.length > 0) rect = rects[0];
      }
    } catch (_) {}
    if (!rect) {
      const el = focusNode.nodeType === 3 ? focusNode.parentElement : focusNode;
      rect = el?.getBoundingClientRect?.() || null;
    }
    if (!rect || rect.height < 1) return;

    const cursor = doc.createElement('div');
    cursor.setAttribute('data-zv-cursor', '1');
    cursor.style.cssText =
      'position:fixed;' +
      'left:'   + Math.round(rect.left)   + 'px;' +
      'top:'    + Math.round(rect.top)    + 'px;' +
      'width:2px;' +
      'height:' + Math.round(rect.height) + 'px;' +
      'background:#ff4500;' +
      'z-index:99998;' +
      'pointer-events:none;' +
      'animation:zv-cursor-blink 1s step-end infinite;';
    doc.body.appendChild(cursor);
  },

  /** Compute and store the current cursor's x-coordinate for j/k desired column tracking. */
  _updateDesiredColumn(state, pdfWin) {
    try {
      let focusNode = null, focusOffset = 0;
      if (state.mode === 'visual') {
        if (state._cursorPos) {
          focusNode = state._cursorPos.textNode;
          focusOffset = state._cursorPos.offset;
        } else {
          const sel = pdfWin.getSelection();
          if (sel?.focusNode) { focusNode = sel.focusNode; focusOffset = sel.focusOffset; }
        }
      } else if (state.mode === 'cursor' && state.visualCursor) {
        focusNode = state.visualCursor.textNode;
        focusOffset = state.visualCursor.offset;
      }
      if (!focusNode || focusNode.nodeType !== 3) return;
      const doc = pdfWin.document;
      const r = doc.createRange();
      const off = Math.min(focusOffset, Math.max(0, focusNode.length - 1));
      r.setStart(focusNode, off);
      r.setEnd(focusNode, off + 1);
      const rects = r.getClientRects();
      if (rects.length > 0) {
        state.desiredColumnX = (rects[0].left + rects[0].right) / 2;
        (void 0);
      }
    } catch (e) {
      (void 0);
    }
  },

  _selectHint(state, pdfWin, letter, forceHint) {
    const hint = forceHint || state.hintMap?.[letter];
    // Two-stage: in coarse stage with an index, show word hints instead of anchoring
    if (!forceHint && state.hintStage === 'coarse' && hint && typeof hint.index === 'number') {
      state.hintSelected = hint.index;
      this._showWordHints(state, pdfWin, state.hintStarts[hint.index]);
      return;
    }
    this._clearVisualHints(state, pdfWin);
    if (!hint) return;
    // Link-hint mode: simulate a click or trigger via PDF.js API.
    if (hint.element) {
      if (typeof hint.element.click === 'function') {
        try {
          hint.element.click();
          (void 0);
        } catch (e) {
          (void 0);
        }
        return;
      }
      // No DOM click target — trigger via raw annotation data.
      if (hint.element._zvLinkAnnotation) {
        const ann = hint.element._zvLinkAnnotation;
        try {
          if (ann.url) {
            Zotero.launchURL(ann.url);
            (void 0);
          } else if (ann.dest) {
            const ls = pdfWin.PDFViewerApplication?.pdfViewer?.linkService;
            if (ls) {
              if (typeof ls.goToDestination === 'function') {
                ls.goToDestination(ann.dest);
              } else if (typeof ls.navigateTo === 'function') {
                ls.navigateTo(ann.dest);
              }
            }
            (void 0);
          }
        } catch (e) {
          (void 0);
        }
        return;
      }
    }
    // Visual-hint mode: anchor cursor at the sentence start.
    try {
      if (state.mode === 'cursor') {
        // In cursor mode: place cursor without creating a selection
        state.visualCursor = { textNode: hint.textNode, offset: hint.offset };
        pdfWin.focus();
        this._updateVisualCursor(state, pdfWin);
      } else {
        // In visual mode: create a collapsed selection
        const sel   = pdfWin.getSelection();
        const range = pdfWin.document.createRange();
        range.setStart(hint.textNode, hint.offset);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        state.visualCursor = { textNode: hint.textNode, offset: hint.offset };
        state._cursorPos = null;  // fresh collapsed selection — no tracked cursor yet
        pdfWin.focus();
        this._updateVisualCursor(state, pdfWin);
      }
      this._updateDesiredColumn(state, pdfWin);
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _placeCursorAtFirstText(state, pdfWin) {
    try {
      const span = pdfWin.document.querySelector('.textLayer span');
      if (!span) return;
      const textNode = span.firstChild;
      if (!textNode || textNode.nodeType !== 3) return;
      const sel   = pdfWin.getSelection();
      const range = pdfWin.document.createRange();
      range.setStart(textNode, 0);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      state.visualCursor = { textNode, offset: 0 };
      pdfWin.focus();
      this._updateVisualCursor(state, pdfWin);
      this._updateDesiredColumn(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /**
   * Extend selection up (direction=-1) or down (+1) by one line.
   *
   * PDF.js text spans are absolutely positioned so sel.modify('line') is
   * unreliable.  Instead we scan .textLayer spans for the nearest span whose
   * vertical midpoint is clearly above/below the current focus element, then
   * call sel.extend() to move the selection focus there.  sel.extend()
   * preserves the anchor, so the selection grows/shrinks correctly across
   * multiple j/k presses.
   */
   _extendByLine(state, pdfWin, direction, count = 1) {
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      try {
        pdfWin.focus();
        const doc = pdfWin.document;
        const sel = pdfWin.getSelection();
        if (!sel) return;

        // ── Ensure we have a selection anchor ──────────────────────────────
        if (sel.rangeCount === 0 || sel.isCollapsed) {
          if (state.visualCursor) {
            try {
              const r = doc.createRange();
              r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            } catch (_) { return; }
          } else { return; }
        }
        if (!state.visualCursor) {
          state.visualCursor = { textNode: sel.anchorNode, offset: sel.anchorOffset };
        }

        // ── Ensure desired column is set ───────────────────────────────────
        if (!state.desiredColumnX) {
          this._updateDesiredColumn(state, pdfWin);
        }

        // ── Locate current focus element for geometry ───────────────────────
        const focusNode = sel.focusNode;
        if (!focusNode) return;
        const focusEl = focusNode.nodeType === 3 ? focusNode.parentElement : focusNode;
        const focusElRect = focusEl?.getBoundingClientRect?.();
        if (!focusElRect || focusElRect.height < 1) return;
        const lineH = Math.max(focusElRect.height, 8);

        // ── Group spans into visual lines ───────────────────────────────────
        const allSpans = Array.from(doc.querySelectorAll('.textLayer span')).filter(s => {
          const r = s.getBoundingClientRect();
          return r.width > 2 && r.height > 2 && s.textContent.trim() && s.firstChild?.nodeType === 3;
        });
        allSpans.sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const dy = ra.top - rb.top;
          return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
        });

        const lines = [];
        let currentLine = [];
        let currentLineTop = null;
        for (const span of allSpans) {
          const r = span.getBoundingClientRect();
          const h = Math.max(r.height, 8);
          if (currentLine.length === 0) {
            currentLine = [span];
            currentLineTop = r.top;
          } else if (Math.abs(r.top - currentLineTop) < h * 0.6) {
            currentLine.push(span);
          } else {
            lines.push(currentLine);
            currentLine = [span];
            currentLineTop = r.top;
          }
        }
        if (currentLine.length > 0) lines.push(currentLine);

        // Find which line contains the focus.
        let focusLineIdx = -1;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].some(s => s === focusEl || s.contains(focusEl))) {
            focusLineIdx = i; break;
          }
        }

        // ── Find target on adjacent line at desired column ─────────────────
        let targetNode = null, targetOffset = 0;
        const targetLineIdx = focusLineIdx + direction;

        if (targetLineIdx >= 0 && targetLineIdx < lines.length) {
          const targetLine = lines[targetLineIdx];
          const lineTop = targetLine[0].getBoundingClientRect().top;
          const lineBottom = targetLine[targetLine.length - 1].getBoundingClientRect().bottom;
          const lineMidY = (lineTop + lineBottom) / 2;

          // Try caretPositionFromPoint at desired x on target line
          const caret = doc.caretPositionFromPoint?.(state.desiredColumnX, lineMidY);
          if (caret?.offsetNode) {
            const caretEl = caret.offsetNode.nodeType === 3
              ? caret.offsetNode.parentElement
              : caret.offsetNode;
            if (targetLine.some(s => s === caretEl || s.contains(caretEl))) {
              targetNode = caret.offsetNode;
              targetOffset = caret.offset;
            }
          }

          // If caret didn't land on target line, clamp to end/start
          if (!targetNode) {
            if (direction > 0) {
              const lastSpan = targetLine[targetLine.length - 1];
              targetNode = lastSpan.firstChild;
              targetOffset = targetNode.data.length;
            } else {
              const firstSpan = targetLine[0];
              targetNode = firstSpan.firstChild;
              targetOffset = Math.max(0, targetNode.data.search(/\S/));
            }
          }
        }

        if (!targetNode) {
          // No adjacent line — do nothing (stay at current position)
          (void 0);
          return;
        }

        // ── Build selection from saved anchor to new target ────────────────
        const anchorNode = state.visualCursor.textNode;
        const anchorOffset = state.visualCursor.offset;
        try {
          sel.removeAllRanges();
          sel.collapse(anchorNode, anchorOffset);
          sel.extend(targetNode, targetOffset);
          const selLen = sel.toString().length;
          (void 0);
          this._showStatus(state, '▶ ' + selLen + ' chars', 600);
          this._updateVisualCursor(state, pdfWin);
        } catch (extendErr) {
          (void 0);
          try {
            const range = doc.createRange();
            let anchorFirst = true;
            if (anchorNode !== targetNode) {
              const cmp = anchorNode.compareDocumentPosition(targetNode);
              anchorFirst = !!(cmp & 4);
            } else {
              anchorFirst = anchorOffset <= targetOffset;
            }
            if (anchorFirst) {
              range.setStart(anchorNode, anchorOffset);
              range.setEnd(targetNode, targetOffset);
            } else {
              range.setStart(targetNode, targetOffset);
              range.setEnd(anchorNode, anchorOffset);
            }
            sel.removeAllRanges();
            sel.addRange(range);
            const selLen = sel.toString().length;
            this._showStatus(state, '▶ ' + selLen + ' chars', 600);
            this._updateVisualCursor(state, pdfWin);
          } catch (rangeErr) {
            (void 0);
            this._showStatus(state, '✗ range err: ' + String(rangeErr).slice(0, 25), 3000);
          }
        }
      } catch (e) {
        (void 0);
      }
    }
  },

  /** Extend selection left/right by one character (h/l). */
  _extendByChar(state, pdfWin, direction, count = 1) {
    // sel.modify works for character granularity in PDF.js.
    pdfWin.focus();
    const sel = pdfWin.getSelection();
    if (!sel) return;
    // Restore collapsed cursor from saved anchor if needed.
    if ((sel.rangeCount === 0 || sel.isCollapsed) && state.visualCursor) {
      try {
        const r = pdfWin.document.createRange();
        r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      } catch (_) {}
    }
    if (sel.rangeCount === 0) return;
    if (!state.visualCursor) {
      state.visualCursor = { textNode: sel.anchorNode, offset: sel.anchorOffset };
    }
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      sel.modify('extend', direction > 0 ? 'forward' : 'backward', 'character');
    }
    this._updateVisualCursor(state, pdfWin);
    this._updateDesiredColumn(state, pdfWin);
  },

  /**
   * Group .textLayer span elements into visual lines based on vertical position.
   * Returns an array of lines, each line is an array of span elements sorted
   * left-to-right.
   */
  _getVisualLines(doc) {
    const allSpans = Array.from(doc.querySelectorAll('.textLayer span')).filter(s => {
      const r = s.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && s.textContent.trim() && s.firstChild?.nodeType === 3;
    });
    allSpans.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const dy = ra.top - rb.top;
      return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
    });

    const lines = [];
    let currentLine = [];
    let currentLineTop = null;
    for (const span of allSpans) {
      const r = span.getBoundingClientRect();
      const h = Math.max(r.height, 8);
      if (currentLine.length === 0) {
        currentLine = [span];
        currentLineTop = r.top;
      } else if (Math.abs(r.top - currentLineTop) < h * 0.6) {
        currentLine.push(span);
      } else {
        lines.push(currentLine);
        currentLine = [span];
        currentLineTop = r.top;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);
    return lines;
  },

  /**
   * Extend selection to the start (toEnd=false) or end (toEnd=true) of the
   * current visual line.
   */
  _extendToLineBoundary(state, pdfWin, toEnd) {
    try {
      pdfWin.focus();
      const doc = pdfWin.document;
      const sel = pdfWin.getSelection();
      if (!sel) return;

      if ((sel.rangeCount === 0 || sel.isCollapsed) && state.visualCursor?.textNode?.isConnected) {
        const r = doc.createRange();
        r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      if (sel.rangeCount === 0) return;

      if (!state.visualCursor || !state.visualCursor.textNode?.isConnected) {
        state.visualCursor = { textNode: sel.anchorNode, offset: sel.anchorOffset };
      }

      const focusNode = sel.focusNode;
      if (!focusNode) return;
      const focusEl = focusNode.nodeType === 3 ? focusNode.parentElement : focusNode;
      if (!focusEl) return;

      const lines = this._getVisualLines(doc);
      let focusLine = null;
      for (const line of lines) {
        if (line.some(s => s === focusEl || s.contains(focusEl))) {
          focusLine = line;
          break;
        }
      }
      if (!focusLine || !focusLine.length) return;

      const targetSpan = toEnd ? focusLine[focusLine.length - 1] : focusLine[0];
      const targetNode = targetSpan.firstChild;
      if (!targetNode) return;
      const targetOffset = toEnd ? targetNode.length : 0;

      const anchorNode = state.visualCursor.textNode;
      const anchorOffset = state.visualCursor.offset;
      try {
        sel.removeAllRanges();
        sel.collapse(anchorNode, anchorOffset);
        sel.extend(targetNode, targetOffset);
      } catch (extendErr) {
        try {
          const range = doc.createRange();
          let anchorFirst = true;
          if (anchorNode !== targetNode) {
            const cmp = anchorNode.compareDocumentPosition(targetNode);
            anchorFirst = !!(cmp & 4);
          } else {
            anchorFirst = anchorOffset <= targetOffset;
          }
          if (anchorFirst) {
            range.setStart(anchorNode, anchorOffset);
            range.setEnd(targetNode, targetOffset);
          } else {
            range.setStart(targetNode, targetOffset);
            range.setEnd(anchorNode, anchorOffset);
          }
          sel.removeAllRanges();
          sel.addRange(range);
        } catch (_) {}
      }
      this._updateVisualCursor(state, pdfWin);
      this._updateDesiredColumn(state, pdfWin);
      const selLen = sel.toString().length;
      if (selLen > 0) this._showStatus(state, '▶ ' + selLen + ' chars', 600);
    } catch (e) {
      (void 0);
    }
  },

  /**
   * Extend selection to the end (direction>0) or start (direction<0) of the
   * current paragraph.  Paragraph boundaries are detected as vertical gaps
   * between .textLayer spans that exceed 0.5× the local line height.
   *
   * Forward (}): extend to the end of the last span of the current paragraph.
   * Backward ({): extend to the start of the first span of the current
   *   paragraph (or the previous one if already at the start).
   */
  _extendByParagraph(state, pdfWin, direction, count = 1) {
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      try {
        pdfWin.focus();
        const doc = pdfWin.document;
        const sel = pdfWin.getSelection();
        if (!sel) return;

        // Restore/save anchor
        if ((sel.rangeCount === 0 || sel.isCollapsed) && state.visualCursor) {
          try {
            const r = doc.createRange();
            r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          } catch (_) { return; }
        }
        if (sel.rangeCount === 0) return;
        if (!state.visualCursor) {
          state.visualCursor = { textNode: sel.anchorNode, offset: sel.anchorOffset };
        }

        // Collect and sort visible text spans top-to-bottom, left-to-right.
        const spans = Array.from(doc.querySelectorAll('.textLayer span')).filter(s => {
          const r = s.getBoundingClientRect();
          return r.width > 4 && r.height > 3 && s.textContent.trim() && s.firstChild?.nodeType === 3;
        });
        spans.sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const dy = ra.top - rb.top;
          return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
        });
        if (spans.length === 0) return;

        // Find which span contains the selection focus.
        const focusNode = sel.focusNode;
        const focusEl   = focusNode?.nodeType === 3 ? focusNode.parentElement : focusNode;
        let focusIdx    = spans.findIndex(s => s === focusEl || s.contains(focusEl));
        if (focusIdx < 0) focusIdx = direction > 0 ? 0 : spans.length - 1;

        // Line height for gap threshold.
        const fr          = spans[focusIdx].getBoundingClientRect();
        const lineH       = Math.max(fr.height, 8);
        const gapThreshold = lineH * 0.5;

        // Build paragraph boundary set: index i means gap between spans[i] and spans[i+1].
        const boundaries = [];
        for (let i = 0; i < spans.length - 1; i++) {
          const r1 = spans[i].getBoundingClientRect();
          const r2 = spans[i + 1].getBoundingClientRect();
          if (r2.top - r1.bottom > gapThreshold) boundaries.push(i);
        }

        let targetNode = null, targetOffset = 0;

        if (direction > 0) {
          // Forward: find first boundary index >= focusIdx.
          const bIdx = boundaries.find(b => b >= focusIdx);
          const lastSpan = bIdx !== undefined ? spans[bIdx] : spans[spans.length - 1];
          const tn = lastSpan.firstChild;
          if (tn && tn.nodeType === 3) { targetNode = tn; targetOffset = tn.data.length; }
        } else {
          // Backward: the current paragraph starts at the span right after the last
          // boundary whose index is < focusIdx (or spans[0] if none).
          const bBefore = boundaries.filter(b => b < focusIdx);
          const paraStart = bBefore.length > 0 ? bBefore[bBefore.length - 1] + 1 : 0;

          // If focus is already at the paragraph start, move to the previous paragraph's start.
          let startIdx = paraStart;
          if (focusIdx <= paraStart && bBefore.length > 0) {
            const bBefore2 = bBefore.slice(0, -1);
            startIdx = bBefore2.length > 0 ? bBefore2[bBefore2.length - 1] + 1 : 0;
          }

          const tn = spans[startIdx].firstChild;
          if (tn && tn.nodeType === 3) {
            const off = tn.data.search(/\S/);
            targetNode = tn; targetOffset = Math.max(0, off);
          }
        }

        if (!targetNode) return;

        // Build range from saved anchor to new target.
        const anchorNode   = state.visualCursor.textNode;
        const anchorOffset = state.visualCursor.offset;
        try {
          const range = doc.createRange();
          let anchorFirst = true;
          if (anchorNode !== targetNode) {
            anchorFirst = !!(anchorNode.compareDocumentPosition(targetNode) & 4);
          } else {
            anchorFirst = anchorOffset <= targetOffset;
          }
          if (anchorFirst) {
            range.setStart(anchorNode, anchorOffset);
            range.setEnd(targetNode, targetOffset);
          } else {
            range.setStart(targetNode, targetOffset);
            range.setEnd(anchorNode, anchorOffset);
          }
          sel.removeAllRanges();
          sel.addRange(range);
          const selLen = sel.toString().length;
          this._showStatus(state, '▶ ' + selLen + ' chars', 600);
          this._updateVisualCursor(state, pdfWin);
          this._updateDesiredColumn(state, pdfWin);
          (void 0);
        } catch (e) {
          (void 0);
        }
      } catch (e) {
        (void 0);
      }
    }
  },

  /**
   * Extend selection to the start of the next sentence (direction>0) or the
   * start of the current/previous sentence (direction<0).
   *
   * Sentence boundary: [.!?]['")\]]* followed by whitespace or end-of-node.
   *
   * Key: collect text nodes from ALL .textLayer spans (using querySelectorAll,
   * sorted by position) so multi-page documents work correctly.  A single
   * doc.querySelector('.textLayer') only returns the FIRST page's layer and
   * will miss nodes on page 2+.
   */
  _extendBySentence(state, pdfWin, direction, count = 1) {
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      try {
        pdfWin.focus();
        const doc = pdfWin.document;
        const sel = pdfWin.getSelection();
        if (!sel) return;

        // Restore anchor if selection is collapsed / gone.
        if ((sel.rangeCount === 0 || sel.isCollapsed) && state.visualCursor) {
          const vc = state.visualCursor;
          if (!vc.textNode.isConnected) {
            (void 0);
            return;
          }
          try {
            const r = doc.createRange();
            r.setStart(vc.textNode, vc.offset);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          } catch (e) {
            (void 0);
            return;
          }
        }
        if (sel.rangeCount === 0) return;
        if (!state.visualCursor) {
          state.visualCursor = { textNode: sel.anchorNode, offset: sel.anchorOffset };
        }

        // Build ordered list of non-empty text nodes from ALL .textLayer spans
        // (one .textLayer per PDF page — querySelectorAll returns them all).
        const spans = Array.from(doc.querySelectorAll('.textLayer span'));
        spans.sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const dy = ra.top - rb.top;
          return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
        });
        const textNodes = [];
        for (const sp of spans) {
          const tn = sp.firstChild;
          if (tn && tn.nodeType === 3 && tn.data?.trim()) textNodes.push(tn);
        }
        if (textNodes.length === 0) {
          (void 0);
          return;
        }

        // Determine cursor position for searching.
        // _cursorPos explicitly tracks the moving cursor end of the selection.
        // After addRange() normalizes a backward selection to forward, the DOM
        // focus is at the original position — not the new cursor — so we must
        // track the cursor ourselves.
        let cursorNode, cursorOffset;
        if (state._cursorPos) {
          cursorNode = state._cursorPos.textNode;
          cursorOffset = state._cursorPos.offset;
        } else {
          cursorNode = sel.focusNode;
          cursorOffset = sel.focusOffset;
        }
        (void 0);

        // Find cursorNode in our sorted list.
        let focusIdx = textNodes.indexOf(cursorNode.nodeType === 3 ? cursorNode : null);
        if (focusIdx < 0) {
          // focusNode might be an element wrapper — find the text node inside it.
          for (let i = 0; i < textNodes.length; i++) {
            if (textNodes[i].parentElement === focusNode ||
                focusNode?.contains?.(textNodes[i])) {
              focusIdx = i; break;
            }
          }
        }
        if (focusIdx < 0) {
          (void 0);
          return;
        }

        // Sentence-end: [.!?] + optional closing chars + whitespace OR end of node.
        const SENT_END   = /[.!?]['"\)\]]*(?:\s+|$)/;
        const SENT_END_G = /[.!?]['"\)\]]*(?:\s+|$)/g;

        let targetNode = null, targetOffset = 0;

        if (direction > 0) {
          for (let i = focusIdx; i < textNodes.length; i++) {
            const tn       = textNodes[i];
            const text     = tn.data;
            const startPos = (i === focusIdx) ? cursorOffset : 0;
            const sub      = text.slice(startPos);
            const m        = SENT_END.exec(sub);
            if (m) {
              const afterEnd = startPos + m.index + m[0].length;
              if (afterEnd < text.length) {
                targetNode = tn; targetOffset = afterEnd;
              } else {
                for (let j = i + 1; j < textNodes.length; j++) {
                  const off = textNodes[j].data.search(/\S/);
                  if (off >= 0) { targetNode = textNodes[j]; targetOffset = off; break; }
                }
              }
              break;
            }
          }
          if (!targetNode) {
            const last = textNodes[textNodes.length - 1];
            targetNode = last; targetOffset = last.data.length;
          }
        } else {
          let found = false;
          for (let i = focusIdx; i >= 0; i--) {
            const tn     = textNodes[i];
            const text   = tn.data;
            const endPos = (i === focusIdx) ? cursorOffset : text.length;
            const sub    = text.slice(0, endPos);

            const matches = [];
            SENT_END_G.lastIndex = 0;
            let m;
            while ((m = SENT_END_G.exec(sub)) !== null) matches.push(m);

            if (matches.length > 0) {
              const last      = matches[matches.length - 1];
              const sentStart = last.index + last[0].length;
              if (i < focusIdx || sentStart < cursorOffset - 1) {
                targetNode = tn; targetOffset = sentStart; found = true; break;
              }
            }
            // If previous node ended with sentence punctuation, this node starts a sentence.
            if (i > 0 && /[.!?]['"\)\]]*\s*$/.test(textNodes[i - 1].data)) {
              const off = text.search(/\S/);
              if (i < focusIdx || (off >= 0 && off < cursorOffset - 1)) {
                targetNode = tn; targetOffset = Math.max(0, off); found = true; break;
              }
            }
          }
          if (!found) {
            targetNode   = textNodes[0];
            targetOffset = Math.max(0, textNodes[0].data.search(/\S/));
          }
        }

        if (!targetNode) return;

        // Build range from saved anchor to new target.
        const anchorNode   = state.visualCursor.textNode;
        const anchorOffset = state.visualCursor.offset;
        try {
          const range = doc.createRange();
          let anchorFirst = true;
          if (anchorNode !== targetNode) {
            anchorFirst = !!(anchorNode.compareDocumentPosition(targetNode) & 4);
          } else {
            anchorFirst = anchorOffset <= targetOffset;
          }
          if (anchorFirst) {
            range.setStart(anchorNode, anchorOffset);
            range.setEnd(targetNode, targetOffset);
          } else {
            range.setStart(targetNode, targetOffset);
            range.setEnd(anchorNode, anchorOffset);
          }
          sel.removeAllRanges();
          sel.addRange(range);

          // Track the new cursor position (the target we just extended to).
          state._cursorPos = { textNode: targetNode, offset: targetOffset };

          const selLen = sel.toString().length;
          this._showStatus(state, '▶ ' + selLen + ' chars', 600);
          this._updateVisualCursor(state, pdfWin);
          this._updateDesiredColumn(state, pdfWin);
          (void 0);
        } catch (e) {
          (void 0);
        }
      } catch (e) {
        (void 0);
      }
    }
  },

  // ── Cursor mode movement helpers ─────────────────────────────────────────

  /** Move cursor by character (h/l) without creating a selection. */
  _moveCursorByChar(state, pdfWin, direction, count = 1) {
    try {
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel) return;
      if (!state.visualCursor) return;
      // Create a temporary collapsed selection to leverage sel.modify('move', ...)
      const r = pdfWin.document.createRange();
      r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      const times = Math.max(1, count);
      for (let i = 0; i < times; i++) {
        sel.modify('move', direction > 0 ? 'forward' : 'backward', 'character');
      }
      // Save new cursor position and clear the selection
      if (sel.focusNode) {
        state.visualCursor = { textNode: sel.focusNode, offset: sel.focusOffset };
      }
      sel.removeAllRanges();
      this._updateVisualCursor(state, pdfWin);
      this._updateDesiredColumn(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /** Move cursor by word (w/b) without creating a selection. */
  _moveCursorByWord(state, pdfWin, direction, count = 1) {
    try {
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel) return;
      if (!state.visualCursor) return;
      const r = pdfWin.document.createRange();
      r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      const times = Math.max(1, count);
      for (let i = 0; i < times; i++) {
        sel.modify('move', direction > 0 ? 'forward' : 'backward', 'word');
      }
      if (sel.focusNode) {
        state.visualCursor = { textNode: sel.focusNode, offset: sel.focusOffset };
      }
      sel.removeAllRanges();
      this._updateVisualCursor(state, pdfWin);
      this._updateDesiredColumn(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /**
   * Collect all text nodes inside .textLayer spans in document order.
   * Used for deterministic cursor motions (big-word) over the reading-ordered text.
   */
  _getCursorTextNodes(doc) {
    const nodes = [];
    try {
      const spans = doc.querySelectorAll('.textLayer span');
      for (const span of spans) {
        if (!span.firstChild || span.firstChild.nodeType !== 3) continue;
        const rect = span.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && span.textContent.length > 0) {
          nodes.push(span.firstChild);
        }
      }
    } catch (_) {}
    return nodes;
  },

  _nodeOffsetToGlobal(nodes, node, offset) {
    let global = 0;
    for (const n of nodes) {
      if (n === node) return global + Math.max(0, Math.min(offset, n.length));
      global += n.length;
    }
    return -1;
  },

  _globalToNodeOffset(nodes, globalOffset) {
    let global = 0;
    for (const n of nodes) {
      if (global + n.length >= globalOffset) {
        return { node: n, offset: Math.max(0, Math.min(globalOffset - global, n.length)) };
      }
      global += n.length;
    }
    if (!nodes.length) return null;
    const last = nodes[nodes.length - 1];
    return { node: last, offset: last.length };
  },

  _nextBigWordPosition(text, pos, direction) {
    const isSpace = (c) => /\s/.test(c);
    if (direction > 0) {
      // W: finish current WORD, skip whitespace, land at start of next WORD.
      while (pos < text.length && !isSpace(text[pos])) pos++;
      while (pos < text.length && isSpace(text[pos])) pos++;
      return Math.min(pos, text.length);
    } else {
      // B: step back, skip whitespace backward, then skip WORD backward.
      pos = Math.min(pos, text.length);
      if (pos > 0) pos--;
      while (pos > 0 && isSpace(text[pos])) pos--;
      while (pos > 0 && !isSpace(text[pos - 1])) pos--;
      return Math.max(0, pos);
    }
  },

  _moveCursorByBigWord(state, pdfWin, direction, count = 1) {
    try {
      pdfWin.focus();
      if (!state.visualCursor) return;
      const doc = pdfWin.document;
      const nodes = this._getCursorTextNodes(doc);
      if (!nodes.length) return;

      let globalOff = this._nodeOffsetToGlobal(nodes, state.visualCursor.textNode, state.visualCursor.offset);
      if (globalOff < 0) globalOff = 0;

      const fullText = nodes.map(n => n.data).join('');
      const times = Math.max(1, count);
      for (let i = 0; i < times; i++) {
        globalOff = this._nextBigWordPosition(fullText, globalOff, direction);
      }

      const target = this._globalToNodeOffset(nodes, globalOff);
      if (!target) return;

      const r = doc.createRange();
      r.setStart(target.node, target.offset);
      r.collapse(true);
      const sel = pdfWin.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      state.visualCursor = { textNode: target.node, offset: target.offset };
      sel.removeAllRanges();
      this._updateVisualCursor(state, pdfWin);
      this._updateDesiredColumn(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /** Move cursor up/down by line (j/k) without creating a selection. */
  _moveCursorByLine(state, pdfWin, direction, count = 1) {
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      try {
        pdfWin.focus();
        const doc = pdfWin.document;
        if (!state.visualCursor) return;
        const cursorNode = state.visualCursor.textNode;
        const cursorOffset = state.visualCursor.offset;
        const cursorEl = cursorNode.nodeType === 3 ? cursorNode.parentElement : cursorNode;
        const cursorRect = cursorEl?.getBoundingClientRect?.();
        if (!cursorRect || cursorRect.height < 1) return;
        const lineH = Math.max(cursorRect.height, 8);

        // ── Ensure desired column is set ───────────────────────────────────
        if (!state.desiredColumnX) {
          this._updateDesiredColumn(state, pdfWin);
        }

        // ── Group spans into visual lines ───────────────────────────────────
        const allSpans = Array.from(doc.querySelectorAll('.textLayer span')).filter(s => {
          const r = s.getBoundingClientRect();
          return r.width > 2 && r.height > 2 && s.textContent.trim() && s.firstChild?.nodeType === 3;
        });
        allSpans.sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const dy = ra.top - rb.top;
          return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
        });

        const lines = [];
        let currentLine = [];
        let currentLineTop = null;
        for (const span of allSpans) {
          const r = span.getBoundingClientRect();
          const h = Math.max(r.height, 8);
          if (currentLine.length === 0) {
            currentLine = [span];
            currentLineTop = r.top;
          } else if (Math.abs(r.top - currentLineTop) < h * 0.6) {
            currentLine.push(span);
          } else {
            lines.push(currentLine);
            currentLine = [span];
            currentLineTop = r.top;
          }
        }
        if (currentLine.length > 0) lines.push(currentLine);

        let cursorLineIdx = -1;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].some(s => s === cursorEl || s.contains(cursorEl))) {
            cursorLineIdx = i; break;
          }
        }

        // ── Find target on adjacent line at desired column ─────────────────
        let targetNode = null, targetOffset = 0;
        const targetLineIdx = cursorLineIdx + direction;

        if (targetLineIdx >= 0 && targetLineIdx < lines.length) {
          const targetLine = lines[targetLineIdx];
          const lineTop = targetLine[0].getBoundingClientRect().top;
          const lineBottom = targetLine[targetLine.length - 1].getBoundingClientRect().bottom;
          const lineMidY = (lineTop + lineBottom) / 2;

          // Try caretPositionFromPoint at desired x on target line
          const caret = doc.caretPositionFromPoint?.(state.desiredColumnX, lineMidY);
          if (caret?.offsetNode) {
            const caretEl = caret.offsetNode.nodeType === 3
              ? caret.offsetNode.parentElement
              : caret.offsetNode;
            if (targetLine.some(s => s === caretEl || s.contains(caretEl))) {
              targetNode = caret.offsetNode;
              targetOffset = caret.offset;
            }
          }

          // If caret didn't land on target line, clamp to end/start
          if (!targetNode) {
            if (direction > 0) {
              const lastSpan = targetLine[targetLine.length - 1];
              targetNode = lastSpan.firstChild;
              targetOffset = targetNode.data.length;
            } else {
              const firstSpan = targetLine[0];
              targetNode = firstSpan.firstChild;
              targetOffset = Math.max(0, targetNode.data.search(/\S/));
            }
          }
        }

        if (!targetNode) {
          // No adjacent line — try to scroll to next page
          const container = pdfWin.PDFViewerApplication?.pdfViewer?.container ||
                            doc.getElementById('viewerContainer');
          if (container) {
            const currentScroll = container.scrollTop;
            const scrollAmount = direction * lineH * 3;
            container.scrollTop = currentScroll + scrollAmount;
            // After scrolling, try again to find a target
            const cursorMidX = state.desiredColumnX;
            const cursorMidY = (cursorRect.top + cursorRect.bottom) / 2;
            const afterCaret = doc.caretPositionFromPoint?.(cursorMidX, cursorMidY + direction * lineH);
            if (afterCaret?.offsetNode) {
              targetNode = afterCaret.offsetNode;
              targetOffset = afterCaret.offset;
            }
          }
        }

        if (targetNode) {
          state.visualCursor = { textNode: targetNode, offset: targetOffset };
          this._updateVisualCursor(state, pdfWin);
        }
      } catch (e) {
        (void 0);
      }
    }
  },

  /** Move cursor by sentence (/) without creating a selection. */
  _moveCursorBySentence(state, pdfWin, direction, count = 1) {
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      try {
        pdfWin.focus();
        const doc = pdfWin.document;
        if (!state.visualCursor) return;
        const cursorNode = state.visualCursor.textNode;
        const cursorOffset = state.visualCursor.offset;
        if (!cursorNode.isConnected) {
          (void 0);
          return;
        }

        // Build ordered list of text nodes
        const spans = Array.from(doc.querySelectorAll('.textLayer span'));
        spans.sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const dy = ra.top - rb.top;
          return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
        });
        const textNodes = [];
        for (const sp of spans) {
          const tn = sp.firstChild;
          if (tn && tn.nodeType === 3 && tn.data?.trim()) textNodes.push(tn);
        }
        if (textNodes.length === 0) return;

        let cursorIdx = textNodes.indexOf(cursorNode);
        if (cursorIdx < 0) {
          for (let i = 0; i < textNodes.length; i++) {
            if (textNodes[i].parentElement === cursorNode || cursorNode?.contains?.(textNodes[i])) {
              cursorIdx = i; break;
            }
          }
        }
        if (cursorIdx < 0) cursorIdx = 0;

        const SENT_END = /[.!?]['"\)\]]*(?:\s+|$)/;
        let targetNode = null, targetOffset = 0;

        if (direction > 0) {
          for (let i = cursorIdx; i < textNodes.length; i++) {
            const tn = textNodes[i];
            const text = tn.data;
            const startPos = (i === cursorIdx) ? cursorOffset : 0;
            const sub = text.slice(startPos);
            const m = SENT_END.exec(sub);
            if (m) {
              const afterEnd = startPos + m.index + m[0].length;
              if (afterEnd < text.length) {
                targetNode = tn; targetOffset = afterEnd;
              } else {
                for (let j = i + 1; j < textNodes.length; j++) {
                  const off = textNodes[j].data.search(/\S/);
                  if (off >= 0) { targetNode = textNodes[j]; targetOffset = off; break; }
                }
              }
              break;
            }
          }
          if (!targetNode) {
            const last = textNodes[textNodes.length - 1];
            targetNode = last; targetOffset = last.data.length;
          }
        } else {
          let found = false;
          const SENT_END_G = /[.!?]['"\)\]]*(?:\s+|$)/g;
          for (let i = cursorIdx; i >= 0; i--) {
            const tn = textNodes[i];
            const text = tn.data;
            const endPos = (i === cursorIdx) ? cursorOffset : text.length;
            const sub = text.slice(0, endPos);
            const matches = [];
            SENT_END_G.lastIndex = 0;
            let m;
            while ((m = SENT_END_G.exec(sub)) !== null) matches.push(m);
            if (matches.length > 0) {
              const last = matches[matches.length - 1];
              const sentStart = last.index + last[0].length;
              if (i < cursorIdx || sentStart < cursorOffset - 1) {
                targetNode = tn; targetOffset = sentStart; found = true; break;
              }
            }
            if (i > 0 && /[.!?]['"\)\]]*\s*$/.test(textNodes[i - 1].data)) {
              const off = text.search(/\S/);
              if (i < cursorIdx || (off >= 0 && off < cursorOffset - 1)) {
                targetNode = tn; targetOffset = Math.max(0, off); found = true; break;
              }
            }
          }
          if (!found) {
            targetNode = textNodes[0];
            targetOffset = Math.max(0, textNodes[0].data.search(/\S/));
          }
        }

        if (targetNode) {
          state.visualCursor = { textNode: targetNode, offset: targetOffset };
          this._updateVisualCursor(state, pdfWin);
          this._updateDesiredColumn(state, pdfWin);
        }
      } catch (e) {
        (void 0);
      }
    }
  },

  /** Move cursor by paragraph (}/{) without creating a selection. */
  _moveCursorByParagraph(state, pdfWin, direction, count = 1) {
    const times = Math.max(1, count);
    for (let i = 0; i < times; i++) {
      try {
        pdfWin.focus();
        const doc = pdfWin.document;
        if (!state.visualCursor) return;
        const cursorNode = state.visualCursor.textNode;
        const cursorEl = cursorNode.nodeType === 3 ? cursorNode.parentElement : cursorNode;
        if (!cursorEl) return;

        const spans = Array.from(doc.querySelectorAll('.textLayer span')).filter(s => {
          const r = s.getBoundingClientRect();
          return r.width > 4 && r.height > 3 && s.textContent.trim() && s.firstChild?.nodeType === 3;
        });
        spans.sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const dy = ra.top - rb.top;
          return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
        });
        if (spans.length === 0) return;

        let cursorIdx = spans.findIndex(s => s === cursorEl || s.contains(cursorEl));
        if (cursorIdx < 0) cursorIdx = direction > 0 ? 0 : spans.length - 1;

        const fr = spans[cursorIdx].getBoundingClientRect();
        const lineH = Math.max(fr.height, 8);
        const gapThreshold = lineH * 0.5;

        const boundaries = [];
        for (let i = 0; i < spans.length - 1; i++) {
          const r1 = spans[i].getBoundingClientRect();
          const r2 = spans[i + 1].getBoundingClientRect();
          if (r2.top - r1.bottom > gapThreshold) boundaries.push(i);
        }

        let targetNode = null, targetOffset = 0;

        if (direction > 0) {
          const bIdx = boundaries.find(b => b >= cursorIdx);
          const lastSpan = bIdx !== undefined ? spans[bIdx] : spans[spans.length - 1];
          const tn = lastSpan.firstChild;
          if (tn && tn.nodeType === 3) { targetNode = tn; targetOffset = tn.data.length; }
        } else {
          const bBefore = boundaries.filter(b => b < cursorIdx);
          let paraStart = bBefore.length > 0 ? bBefore[bBefore.length - 1] + 1 : 0;
          if (cursorIdx <= paraStart && bBefore.length > 0) {
            const bBefore2 = bBefore.slice(0, -1);
            paraStart = bBefore2.length > 0 ? bBefore2[bBefore2.length - 1] + 1 : 0;
          }
          const tn = spans[paraStart].firstChild;
          if (tn && tn.nodeType === 3) {
            const off = tn.data.search(/\S/);
            targetNode = tn; targetOffset = Math.max(0, off);
          }
        }

        if (targetNode) {
          state.visualCursor = { textNode: targetNode, offset: targetOffset };
          this._updateVisualCursor(state, pdfWin);
          this._updateDesiredColumn(state, pdfWin);
        }
      } catch (e) {
        (void 0);
      }
    }
  },

  // ── Cursor mode actions (Option B) ────────────────────────────────────────

  /** Copy the word under the cursor to the clipboard (cursor mode `y`). */
  _copyWordAtCursor(state, pdfWin) {
    try {
      if (!state.visualCursor) return;
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel) return;
      // Create a temporary selection for the word
      const r = pdfWin.document.createRange();
      r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      // Extend to select the word
      sel.modify('extend', 'forward', 'word');
      // Copy
      const text = sel.toString();
      if (text) {
        const clipboard = Components.classes['@mozilla.org/widget/clipboardhelper;1']
          .getService(Components.interfaces.nsIClipboardHelper);
        clipboard.copyString(text);
        this._showStatus(state, '✓ copied: ' + text.slice(0, 40), 2000);
      }
      // Clear selection and restore cursor
      sel.removeAllRanges();
      this._updateVisualCursor(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /** Copy the current line to the clipboard (cursor mode `yy`). */
  _yankLineAtCursor(state, pdfWin) {
    try {
      if (!state.visualCursor) return;
      pdfWin.focus();
      const doc = pdfWin.document;
      const sel = pdfWin.getSelection();
      if (!sel) return;
      // Find the span containing the cursor
      const cursorEl = state.visualCursor.textNode.nodeType === 3
        ? state.visualCursor.textNode.parentElement
        : state.visualCursor.textNode;
      if (!cursorEl) return;
      // Find all spans on the same visual line
      const cursorRect = cursorEl.getBoundingClientRect();
      const lineSpans = [];
      for (const span of doc.querySelectorAll('.textLayer span')) {
        const r = span.getBoundingClientRect();
        if (Math.abs(r.top - cursorRect.top) < Math.max(r.height, cursorRect.height, 8) * 0.6) {
          lineSpans.push(span);
        }
      }
      lineSpans.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const text = lineSpans.map(s => s.textContent).join('');
      if (text) {
        const clipboard = Components.classes['@mozilla.org/widget/clipboardhelper;1']
          .getService(Components.interfaces.nsIClipboardHelper);
        clipboard.copyString(text);
        this._showStatus(state, '✓ copied line: ' + text.slice(0, 60), 2000);
      }
      // Clear selection and restore cursor
      sel.removeAllRanges();
      this._updateVisualCursor(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /** Create a highlight of the word under the cursor (cursor mode `zy`). */
  _highlightWordAtCursor(state, reader, pdfWin, color) {
    try {
      if (!state.visualCursor) return;
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel) return;
      // Create a temporary selection for the word
      const r = pdfWin.document.createRange();
      r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      // Extend to select the word
      sel.modify('extend', 'forward', 'word');
      // Highlight the selection
      this._highlight(state, reader, pdfWin, color);
      // Clear selection and restore cursor
      sel.removeAllRanges();
      state.visualCursor = { textNode: state.visualCursor.textNode, offset: state.visualCursor.offset };
      this._updateVisualCursor(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /** Add a note at the cursor position (cursor mode `za`). */
  _addNoteAtCursor(state, reader, pdfWin) {
    try {
      if (!state.visualCursor) return;
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel) return;
      // Create a temporary selection for the word
      const r = pdfWin.document.createRange();
      r.setStart(state.visualCursor.textNode, state.visualCursor.offset);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      // Extend to select the word
      sel.modify('extend', 'forward', 'word');
      // Add note
      this._addNote(state, reader, pdfWin);
      // Clear selection and restore cursor
      sel.removeAllRanges();
      this._updateVisualCursor(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  /**
   * Scroll the PDF viewport so the current page is at the top (zt), center
   * (zz), or bottom (zb) of the visible area.
   */
  _scrollToPagePosition(pdfWin, position) {
    try {
      const container =
        pdfWin.PDFViewerApplication?.pdfViewer?.container ||
        pdfWin.document.getElementById('viewerContainer');
      if (!container) return;

      const pageNum = pdfWin.PDFViewerApplication?.pdfViewer?.currentPageNumber || 1;
      const pageEl  = pdfWin.document.querySelector(`.page[data-page-number="${pageNum}"]`);
      if (!pageEl) return;

      const pageTop = pageEl.offsetTop;
      const pageH   = pageEl.offsetHeight;
      const viewH   = container.clientHeight;

      let newTop;
      if (position === 'top')    newTop = pageTop;
      else if (position === 'bottom') newTop = pageTop + pageH - viewH;
      else                           newTop = pageTop + pageH / 2 - viewH / 2;   // center

      container.scrollTop = Math.max(0, newTop);
    } catch (e) {
      (void 0);
    }
  },

  // ── Zoom helpers ──────────────────────────────────────────────────────────

  _zoomIn(pdfWin) {
    try {
      const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;
      if (!pdfViewer) return;
      const current = pdfViewer.currentScale;
      pdfViewer.currentScale = Math.min(current * 1.2, 5);
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _zoomOut(pdfWin) {
    try {
      const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;
      if (!pdfViewer) return;
      const current = pdfViewer.currentScale;
      pdfViewer.currentScale = Math.max(current / 1.2, 0.1);
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _zoomReset(pdfWin) {
    try {
      const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;
      if (!pdfViewer) return;
      pdfViewer.currentScale = 1;
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  /**
   * Visual mode `o` — swap selection anchor and focus (like Vim's o).
   * The visible highlighted range is unchanged; the logical cursor jumps to the
   * opposite end so subsequent j/k/h/l/w/b/(/)/… extend from there.
   *
   * Uses sel.setBaseAndExtent() to physically move the browser's anchor+focus,
   * so sel.modify() (used by word extension) also works correctly after the swap.
   */
  _swapVisualEnds(state, pdfWin) {
    try {
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      if (!state.visualCursor) return;

      const range          = sel.getRangeAt(0);
      const oldAnchorNode  = state.visualCursor.textNode;
      const oldAnchorOff   = state.visualCursor.offset;

      // Which end of the DOM range is our logical anchor?
      const anchorIsStart  =
        oldAnchorNode === range.startContainer && oldAnchorOff === range.startOffset;

      // Old focus = the other end of the range.
      const oldFocusNode = anchorIsStart ? range.endContainer   : range.startContainer;
      const oldFocusOff  = anchorIsStart ? range.endOffset       : range.startOffset;

      // Update our saved anchor to the old focus.
      state.visualCursor = { textNode: oldFocusNode, offset: oldFocusOff };

      // Move the browser selection so that:
      //   new anchor = oldFocus, new focus = oldAnchor
      // setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset) is
      // supported in Gecko and allows "backward" selections where focus < anchor.
      try {
        sel.setBaseAndExtent(oldFocusNode, oldFocusOff, oldAnchorNode, oldAnchorOff);
        (void 0);
      } catch (e1) {
        (void 0);
        // Fallback: collapse to old focus then extend to old anchor.
        try {
          sel.collapse(oldFocusNode, oldFocusOff);
          sel.extend(oldAnchorNode, oldAnchorOff);
          (void 0);
        } catch (e2) {
          (void 0);
        }
      }
      // After swapping, the cursor is at the old anchor (now the focus).
      state._cursorPos = { textNode: oldAnchorNode, offset: oldAnchorOff };
      this._updateVisualCursor(state, pdfWin);
      this._updateDesiredColumn(state, pdfWin);
    } catch (e) {
      (void 0);
    }
  },

  // ── Split view helpers ────────────────────────────────────────────────────

  _activateVerticalSplit(state, reader) {
    try {
      const splitType = reader.splitType;
      if (splitType === 'vertical') {
        this._showStatus(state, 'Already vertical', 1000);
        return;
      }
      if (splitType === 'horizontal') {
        reader.toggleHorizontalSplit();
      }
      reader.toggleVerticalSplit();
      this._showStatus(state, 'Vertical split', 1500);
      setTimeout(() => this._injectSecondaryView(reader, state), 200);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ split failed', 2000);
    }
  },

  _activateHorizontalSplit(state, reader) {
    try {
      const splitType = reader.splitType;
      if (splitType === 'horizontal') {
        this._showStatus(state, 'Already horizontal', 1000);
        return;
      }
      if (splitType === 'vertical') {
        reader.toggleVerticalSplit();
      }
      reader.toggleHorizontalSplit();
      this._showStatus(state, 'Horizontal split', 1500);
      setTimeout(() => this._injectSecondaryView(reader, state), 200);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ split failed', 2000);
    }
  },

  _closeSplit(state, reader) {
    try {
      const splitType = reader.splitType;
      if (!splitType) {
        this._showStatus(state, 'No split to close', 1500);
        return;
      }
      if (splitType === 'vertical') {
        reader.toggleVerticalSplit();
      } else if (splitType === 'horizontal') {
        reader.toggleHorizontalSplit();
      }
      this._showStatus(state, 'Split closed', 1500);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ close failed', 2000);
    }
  },

  _focusSplit(state, reader, direction) {
    const splitType = reader.splitType;
    if (!splitType) {
      this._showStatus(state, 'No split', 1000);
      return;
    }
    const ir = reader._internalReader;
    let targetView = null;
    if (splitType === 'vertical') {
      if (direction === 'left') targetView = ir._primaryView;
      else if (direction === 'right') targetView = ir._secondaryView;
    } else if (splitType === 'horizontal') {
      if (direction === 'up') targetView = ir._primaryView;
      else if (direction === 'down') targetView = ir._secondaryView;
    }
    if (targetView) {
      const targetWin = targetView._iframeWindow;
      try {
        // 1. Focus the iframe's content window directly
        targetWin.focus();
        // 2. Focus the scrollable container inside the PDF viewer
        const viewerContainer = targetWin.document?.getElementById('viewerContainer');
        if (viewerContainer) {
          viewerContainer.focus();
        }
        // 3. Focus the iframe element via frameElement
        if (targetWin.frameElement) {
          targetWin.frameElement.focus();
        }
        // 4. Use Services.focus (Gecko focus manager) as backup
        if (targetWin.frameElement && Services.focus) {
          Services.focus.setFocus(targetWin.frameElement, 0);
        }
        // 5. Fallback: find the iframe by querying the parent document
        if (reader._iframeWindow?.document) {
          const iframes = reader._iframeWindow.document.querySelectorAll('iframe');
          for (const iframe of iframes) {
            if (iframe.contentWindow === targetWin) {
              iframe.focus();
              if (Services.focus) {
                Services.focus.setFocus(iframe, 0);
              }
              break;
            }
          }
        }
        // 6. Focus body / documentElement as final fallback
        try { targetWin.document.body?.focus(); } catch (_) {}
        try { targetWin.document.documentElement?.focus(); } catch (_) {}
        // 7. Ensure the state tracks the newly focused window
        state._currentPdfWin = targetWin;
      } catch (e) {
        (void 0);
      }
      this._showStatus(state, '→ ' + direction, 800);
    } else {
      this._showStatus(state, 'No view ' + direction, 1000);
    }
  },

  _injectSecondaryView(reader, state, attempts = 0) {
    if (attempts > 100) return;
    const secondaryView = reader._internalReader?._secondaryView;
    if (!secondaryView?._iframeWindow) {
      setTimeout(() => this._injectSecondaryView(reader, state, attempts + 1), 100);
      return;
    }
    const secWin = secondaryView._iframeWindow;
    if (secWin._zvInjected) return;
    secWin._zvInjected = true;

    const keyHandler = (e) => this._onKeyDown(e, reader, state, secWin);
    secWin.addEventListener('keydown', keyHandler, true);
    this._injectSelectionCSS(secWin);

    state._secCleanup = () => {
      try { secWin.removeEventListener('keydown', keyHandler, true); } catch (_) {}
      try { secWin._zvInjected = false; } catch (_) {}
    };
  },

  // ── Mark helpers ─────────────────────────────────────────────────────────

  _capturePosition(pdfWin) {
    try {
      const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;
      const container = pdfWin.PDFViewerApplication?.pdfViewer?.container;
      return {
        pageIndex: (pdfViewer?.currentPageNumber || 1) - 1,
        scrollTop: container?.scrollTop || 0,
        scale: pdfViewer?.currentScale || 1,
        timestamp: Date.now()
      };
    } catch (e) {
      (void 0);
      return { pageIndex: 0, scrollTop: 0, scale: 1, timestamp: Date.now() };
    }
  },

  _restorePosition(reader, pdfWin, mark) {
    try {
      const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;
      const container = pdfWin.PDFViewerApplication?.pdfViewer?.container;
      if (pdfViewer) {
        pdfViewer.currentPageNumber = mark.pageIndex + 1;
      }
      if (container) {
        container.scrollTop = mark.scrollTop;
      }
      if (mark.scale && pdfViewer) {
        pdfViewer.currentScale = mark.scale;
      }
    } catch (e) {
      (void 0);
    }
  },

  _setMark(state, reader, pdfWin, letter, isGlobal) {
    const pos = this._capturePosition(pdfWin);
    (void 0);
    if (isGlobal) {
      const itemID = reader.itemID;
      if (!itemID) {
        this._showStatus(state, '✗ no item ID', 2000);
        return;
      }
      const libraryID = (() => {
        try {
          const attachment = Zotero.Items.get(itemID);
          return attachment?.libraryID;
        } catch (_) { return null; }
      })();
      const mark = { ...pos, itemID, libraryID };
      this._globalMarks.set(letter, mark);
      this._saveGlobalMarks();
      this._showStatus(state, '✓ global mark ' + letter.toUpperCase(), 1200);
    } else {
      state.marks.set(letter, pos);
      (void 0);
      if (reader.itemID) {
        this._saveMarks(reader.itemID, state.marks);
      }
      this._showStatus(state, '✓ mark ' + letter, 1200);
    }
  },

  _jumpToMark(state, reader, pdfWin, letter, isGlobal) {
    let mark;
    (void 0);
    if (isGlobal) {
      mark = this._globalMarks.get(letter);
      (void 0);
      if (!mark) {
        this._showStatus(state, '✗ no mark ' + letter.toUpperCase(), 2000);
        return;
      }
      if (reader.itemID && mark.itemID !== reader.itemID) {
        // Save current position (with itemID) as the jump-back target
        this._lastJumpPosition = { ...this._capturePosition(pdfWin), itemID: reader.itemID };
        this._pendingGlobalMark = { itemID: mark.itemID, mark };
        try {
          const attachment = Zotero.Items.get(mark.itemID);
          if (attachment) {
            const mainWin = [...this._windows][0];
            if (mainWin) {
              mainWin.ZoteroPane.viewAttachment(mark.itemID);
              this._showStatus(state, '→ opening ' + (attachment.getDisplayTitle() || ''), 2000);
              return;
            }
          }
        } catch (e) {
          (void 0);
        }
        this._showStatus(state, '✗ cannot open', 2000);
        return;
      }
    } else {
      mark = state.marks.get(letter);
      (void 0);
      if (!mark) {
        this._showStatus(state, '✗ no mark ' + letter, 2000);
        return;
      }
    }
    // Save current position (with itemID) as the jump-back target
    this._lastJumpPosition = { ...this._capturePosition(pdfWin), itemID: reader.itemID };
    this._restorePosition(reader, pdfWin, mark);
    this._showStatus(state, '→ mark ' + (isGlobal ? letter.toUpperCase() : letter), 800);
  },

  _jumpBackAndForth(state, reader, pdfWin) {
    (void 0);
    if (!this._lastJumpPosition) {
      this._showStatus(state, '✗ no previous position', 2000);
      return;
    }
    const currentPos = { ...this._capturePosition(pdfWin), itemID: reader.itemID };
    const target = this._lastJumpPosition;

    // If the target is in a different PDF, open it and save current position
    if (target.itemID && target.itemID !== reader.itemID) {
      this._lastJumpPosition = currentPos;
      this._pendingGlobalMark = { itemID: target.itemID, mark: target };
      try {
        const attachment = Zotero.Items.get(target.itemID);
        if (attachment) {
          const mainWin = [...this._windows][0];
          if (mainWin) {
            mainWin.ZoteroPane.viewAttachment(target.itemID);
            this._showStatus(state, '→ back to ' + (attachment.getDisplayTitle() || ''), 2000);
            return;
          }
        }
      } catch (e) {
        (void 0);
      }
      this._showStatus(state, '✗ cannot open', 2000);
      return;
    }

    // Same PDF: swap positions
    this._restorePosition(reader, pdfWin, target);
    this._lastJumpPosition = currentPos;
    this._showStatus(state, '→ back', 800);
  },

  _getAttachmentKey(itemID) {
    try { return Zotero.Items.get(itemID)?.key || null; } catch (_) { return null; }
  },

  _getParentItem(itemID) {
    try {
      const att = Zotero.Items.get(itemID);
      if (!att?.parentID) return null;
      return Zotero.Items.get(att.parentID);
    } catch (_) { return null; }
  },

  _marksExtraPrefix(attachmentKey) {
    return 'zv-marks-' + attachmentKey + ':';
  },

  _readMarksFromExtra(parentItem, attachmentKey) {
    try {
      const extra = parentItem.getField('extra') || '';
      const prefix = this._marksExtraPrefix(attachmentKey);
      const lines = extra.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith(prefix)) {
          const json = trimmed.slice(prefix.length).trim();
          if (!json) return null;
          const obj = JSON.parse(json);
          const map = new Map();
          for (const [k, v] of Object.entries(obj)) map.set(k, v);
          return map;
        }
      }
    } catch (_) {}
    return null;
  },

  _writeMarksToExtra(parentItem, attachmentKey, marks) {
    try {
      const obj = {};
      for (const [k, v] of marks.entries()) obj[k] = v;
      const prefix = this._marksExtraPrefix(attachmentKey);
      const line = prefix + ' ' + JSON.stringify(obj);
      let extra = parentItem.getField('extra') || '';
      const lines = extra.split('\n');
      let found = false;
      const newLines = lines.map(l => {
        if (l.trim().startsWith(prefix)) { found = true; return line; }
        return l;
      });
      if (!found) newLines.push(line);
      parentItem.setField('extra', newLines.join('\n'));
      return true;
    } catch (e) {
      (void 0);
      return false;
    }
  },

  _loadMarks(itemID) {
    try {
      const attachmentKey = this._getAttachmentKey(itemID);
      if (this.getPersistMarks() && attachmentKey) {
        const parentItem = this._getParentItem(itemID);
        if (parentItem) {
          const map = this._readMarksFromExtra(parentItem, attachmentKey);
          if (map) {
            (void 0);
            return map;
          }
        }
      }
      const raw = this.getPref('marks.local.' + itemID, '');
      (void 0);
      if (!raw) return new Map();
      const obj = JSON.parse(raw);
      const map = new Map();
      for (const [k, v] of Object.entries(obj)) map.set(k, v);
      (void 0);
      return map;
    } catch (e) {
      (void 0);
      return new Map();
    }
  },

  _saveMarks(itemID, marks) {
    try {
      const obj = {};
      for (const [k, v] of marks.entries()) obj[k] = v;
      const attachmentKey = this._getAttachmentKey(itemID);
      let savedToExtra = false;
      if (this.getPersistMarks() && attachmentKey) {
        const parentItem = this._getParentItem(itemID);
        if (parentItem) {
          savedToExtra = this._writeMarksToExtra(parentItem, attachmentKey, marks);
          if (savedToExtra) {
            parentItem.saveTx().catch(e => (void 0));
            (void 0);
          }
        }
      }
      this.setPref('marks.local.' + itemID, JSON.stringify(obj));
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _loadGlobalMarks() {
    try {
      const raw = this.getPref('marks.global', '');
      if (!raw) return new Map();
      const obj = JSON.parse(raw);
      const map = new Map();
      for (const [k, v] of Object.entries(obj)) {
        map.set(k, v);
      }
      (void 0);
      return map;
    } catch (e) {
      (void 0);
      return new Map();
    }
  },

  _saveGlobalMarks() {
    try {
      const obj = {};
      for (const [k, v] of this._globalMarks.entries()) {
        obj[k] = v;
      }
      this.setPref('marks.global', JSON.stringify(obj));
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  /**
   * Collect client rects for exactly the selected text in `range`, avoiding
   * the spurious full-element rects that range.getClientRects() produces when
   * the selection spans multiple PDF.js text layers (one per page).
   *
   * Strategy: walk every text node covered by the range, create a precise
   * sub-range for each one's selected portion, and collect those rects.
   * Text-node rects are always tight bounds around actual glyphs.
   */
  _getRangeTextRects(range, doc) {
    const rects = [];
    const startNode = range.startContainer;
    const endNode   = range.endContainer;

    // Fast path: single text node.
    if (startNode === endNode && startNode.nodeType === 3) {
      for (const r of range.getClientRects()) {
        if (r.width > 1 && r.height > 1) rects.push(r);
      }
      return rects;
    }

    // Walk all text nodes under the common ancestor, collecting rects for
    // the selected portion of each one.
    const root   = range.commonAncestorContainer;
    const walker = doc.createTreeWalker(
      root.nodeType === 3 ? root.parentNode : root,
      0x4,  // SHOW_TEXT
      null
    );

    let started = false;
    let node;
    while ((node = walker.nextNode())) {
      if (!started) {
        if (node !== startNode) continue;
        started = true;
      }

      const startOff = (node === startNode) ? range.startOffset : 0;
      const endOff   = (node === endNode)   ? range.endOffset   : node.length;

      if (startOff < endOff) {
        try {
          const sub = doc.createRange();
          sub.setStart(node, startOff);
          sub.setEnd(node, endOff);
          for (const r of sub.getClientRects()) {
            if (r.width > 1 && r.height > 1) rects.push(r);
          }
        } catch (_) {}
      }

      if (node === endNode) break;
    }
    return rects;
  },

  /**
   * Walk the text-layer tree to find the next or previous text node adjacent
   * to `node`.  Used by _extendByChar to cross span boundaries.
   */
  _adjacentTextNode(node, doc, forward) {
    try {
      const root   = doc.querySelector('.textLayer') || doc.body;
      const walker = doc.createTreeWalker(root, 0x4 /* SHOW_TEXT */, null);
      const nodes  = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      const idx = nodes.indexOf(node.nodeType === 3 ? node : null);
      if (idx < 0) {
        // node might be an element — find its first/last text child
        const elemIdx = nodes.findIndex(n => n.parentElement === node);
        if (elemIdx < 0) return null;
        return forward ? nodes[elemIdx + 1] ?? null : nodes[elemIdx - 1] ?? null;
      }
      return forward ? nodes[idx + 1] ?? null : nodes[idx - 1] ?? null;
    } catch (_) { return null; }
  },

  /** Extend selection using Gecko's Selection.modify() (for char/word/paragraph). */
  _selModify(pdfWin, alter, direction, granularity, count = 1) {
    try {
      pdfWin.focus();
      const sel = pdfWin.getSelection();
      if (!sel) return;
      const times = Math.max(1, count);
      for (let i = 0; i < times; i++) {
        sel.modify(alter, direction, granularity);
      }
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  // ── Annotation helpers ────────────────────────────────────────────────────

  /**
   * Highlight the current selection.
   *
   * When Zotero's renderTextSelectionPopup has fired we have pre-computed
   * position data (params.annotation).  We use that data but create the
   * Zotero.Item directly so we can specify any color — onAddAnnotation
   * may silently ignore the color override we pass it.
   *
   * When no params are available (keyboard-built selection) we compute the
   * PDF-coordinate rects ourselves via _createAnnotationFromSelection.
   */
  _highlight(state, reader, pdfWin, color) {
    // Brief flash confirms the action fired (disappears when ✓/✗ arrives).
    const colorName = Object.entries(this.COLORS).find(([, v]) => v === color)?.[0] || color;
    this._showStatus(state, '▶ ' + colorName, 800);
    (void 0);

    const params = state.selectionParams ||
      (Date.now() - this._lastSelectionTS < 10000 ? this._lastSelectionParams : null);
    (void 0);
    if (params?.annotation) {
      state.selectionParams     = null;
      this._lastSelectionParams = null;
      (void 0);
      this._createAnnotationFromParams(state, reader, params.annotation, 'highlight', color);
      return;
    }
    this._createAnnotationFromSelection(reader, state, pdfWin, 'highlight', color);
  },

  async _addNote(state, reader, pdfWin) {
    const params = state.selectionParams ||
      (Date.now() - this._lastSelectionTS < 10000 ? this._lastSelectionParams : null);
    if (params?.annotation) {
      state.selectionParams     = null;
      this._lastSelectionParams = null;
      await this._createAnnotationFromParams(state, reader, params.annotation, 'note', null);
    } else {
      await this._createAnnotationFromSelection(reader, state, pdfWin, 'note', null);
    }
    // Open the custom comment overlay for the newly created note annotation.
    if (state.lastAnnotationKey) {
      this._setMode(state, 'insert');
      this._openAnnotationCommentOverlay(state, reader, state.lastAnnotationKey);
    }
  },

  /**
   * Create a Zotero annotation item using position data already computed by
   * Zotero's reader (from renderTextSelectionPopup).  We bypass onAddAnnotation
   * so we can set any color without it being overridden.
   *
   * ann — the params.annotation object: { type, color, text, sortIndex, position }
   */
  async _createAnnotationFromParams(state, reader, ann, type, color) {
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment'); return; }

      const item = new Zotero.Item('annotation');
      item.libraryID            = attachment.libraryID;
      item.parentID             = attachment.id;
      item.annotationType       = type;
      if (color) item.annotationColor = color;
      item.annotationText       = (ann.text || '').normalize('NFKC').replace(/\n/g, ' ').replace(/ {2,}/g, ' ').trim();
      item.annotationComment    = '';
      item.annotationIsExternal = false;
      if (ann.sortIndex)   item.annotationSortIndex = ann.sortIndex;
      if (ann.pageLabel)   item.annotationPageLabel = ann.pageLabel;
      if (ann.position)    item.annotationPosition  =
        typeof ann.position === 'string' ? ann.position : JSON.stringify(ann.position);

      (void 0);

      await item.saveTx();
      (void 0);
      state.lastAnnotationKey = item.key;
      this._showStatus(state, '✓ annotated', 1200);
      setTimeout(() => {
        this._setMode(state, 'normal');
        try { state.pdfWin?.focus(); } catch (_) {}
        try {
          const Cu = Components.utils;
          const readerWin = reader._iframeWindow;
          const ir = reader._internalReader;
          if (typeof ir?.setSelectedAnnotations === 'function' && readerWin) {
            ir.setSelectedAnnotations(Cu.cloneInto([item.key], readerWin));
          }
        } catch (_) {}
      }, 100);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + (e.message || String(e)).slice(0, 40), 5000);
    }
  },

  /**
   * Compute PDF-coordinate rects from the current DOM selection and create
   * a Zotero annotation item directly via the Items API.
   *
   * This bypasses renderTextSelectionPopup entirely — useful when the
   * selection was built programmatically and that event didn't fire.
   */
  async _createAnnotationFromSelection(reader, state, pdfWin, type, color) {
    (void 0);
    const sel = pdfWin.getSelection?.();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      (void 0);
      this._showStatus(state, '✗ no selection');
      return;
    }
    try {
      const range = sel.getRangeAt(0);
      // Use text-node-level rects to avoid the spurious full-page rects that
      // range.getClientRects() emits for cross-page selections.
      const clientRects = this._getRangeTextRects(range, pdfWin.document);
      (void 0);
      if (clientRects.length === 0) {
        this._showStatus(state, '✗ no rects');
        return;
      }

      const text = sel.toString().normalize('NFKC').replace(/\n/g, ' ').replace(/ {2,}/g, ' ').trim();
      (void 0);

      const pdfViewer = pdfWin.PDFViewerApplication?.pdfViewer;
      if (!pdfViewer) { this._showStatus(state, '✗ no pdfViewer'); return; }

      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment'); return; }

      // ── Group client rects by page ─────────────────────────────────────────
      // Match each screen rect to the .page element whose bounding rect
      // contains the rect's centre-y.
      const allPageEls = Array.from(
        pdfWin.document.querySelectorAll('.page[data-page-number]')
      );
      const pageBounds = allPageEls.map(el => ({
        el,
        pageIndex: parseInt(el.dataset.pageNumber) - 1,
        bounds: el.getBoundingClientRect(),
      }));
      const pageGroupMap = new Map();
      for (const rect of clientRects) {
        const cy = (rect.top + rect.bottom) / 2;
        for (const { el, pageIndex, bounds } of pageBounds) {
          if (cy >= bounds.top && cy <= bounds.bottom) {
            if (!pageGroupMap.has(pageIndex)) pageGroupMap.set(pageIndex, { el, rects: [] });
            pageGroupMap.get(pageIndex).rects.push(rect);
            break;
          }
        }
      }
      // Sort in document order; Zotero supports at most 2 pages per annotation.
      const pageGroups = [...pageGroupMap.entries()]
        .sort(([a], [b]) => a - b)
        .slice(0, 2)
        .map(([pageIndex, { el, rects }]) => ({ pageIndex, el, rects }));

      if (pageGroups.length === 0) { this._showStatus(state, '✗ no page el'); return; }
      (void 0);

      // ── Convert screen rects → PDF coords for one page group ──────────────
      const toPdfRects = async ({ pageIndex, el: pageEl, rects: pageRects }) => {
        const pageView = pdfViewer._pages?.[pageIndex] ?? pdfViewer.getPageView?.(pageIndex);
        let scale, pdfPageH;
        if (pageView?.viewport) {
          scale    = pageView.viewport.scale;
          pdfPageH = pageView.viewport.height / scale;
        } else {
          const pdfDoc = pdfWin.PDFViewerApplication?.pdfDocument;
          if (!pdfDoc) return [];
          try {
            const pdfPage = await pdfDoc.getPage(pageIndex + 1);
            const vp      = pdfPage.getViewport({ scale: 1 });
            pdfPageH      = vp.height;
            const canvas    = pageEl.querySelector('canvas');
            const renderedW = canvas
              ? canvas.getBoundingClientRect().width
              : pageEl.getBoundingClientRect().width;
            scale = renderedW / vp.width;
          } catch (e) {
            (void 0);
            return [];
          }
        }
        if (!isFinite(scale) || scale <= 0 || !isFinite(pdfPageH) || pdfPageH <= 0) return [];
        const pageRect = pageEl.getBoundingClientRect();
        const vp       = pageView?.viewport;
        return pageRects.map(r => {
          let x1, y1, x2, y2;
          if (vp?.convertToPdfPoint) {
            [x1, y2] = vp.convertToPdfPoint(r.left  - pageRect.left, r.top    - pageRect.top);
            [x2, y1] = vp.convertToPdfPoint(r.right - pageRect.left, r.bottom - pageRect.top);
          } else {
            x1 = (r.left  - pageRect.left) / scale;
            y1 = pdfPageH - (r.bottom - pageRect.top) / scale;
            x2 = (r.right - pageRect.left) / scale;
            y2 = pdfPageH - (r.top    - pageRect.top) / scale;
          }
          return [
            Math.round(Math.min(x1, x2) * 1000) / 1000,
            Math.round(Math.min(y1, y2) * 1000) / 1000,
            Math.round(Math.max(x1, x2) * 1000) / 1000,
            Math.round(Math.max(y1, y2) * 1000) / 1000,
          ];
        }).filter(r => r[2] > r[0] && r[3] > r[1]);
      };

      // ── Build a single annotation matching Zotero's format ─────────────────
      // Single-page:  { pageIndex, rects }
      // Two-page:     { pageIndex, rects, nextPageRects }  (Zotero's own format)
      const firstGroup    = pageGroups[0];
      const firstPdfRects = await toPdfRects(firstGroup);
      if (firstPdfRects.length === 0) {
        this._showStatus(state, '✗ bad rects');
        return;
      }

      const position = { pageIndex: firstGroup.pageIndex, rects: firstPdfRects };

      if (pageGroups.length === 2) {
        const nextPdfRects = await toPdfRects(pageGroups[1]);
        if (nextPdfRects.length > 0) position.nextPageRects = nextPdfRects;
      }

      // sortIndex: Zotero's exact format is PPPPP|OOOOOO|TTTTT
      //   PPPPP  — 0-based page index, 5 digits
      //   OOOOOO — character offset within page text layer, 6 digits
      //   TTTTT  — floor(pageHeight - rect_top) in PDF user units, 5 digits
      //            rect_top = firstPdfRects[0][3] (top edge in PDF coords)
      const pdfPageH0 = (() => {
        const pv = pdfViewer._pages?.[firstGroup.pageIndex] ?? pdfViewer.getPageView?.(firstGroup.pageIndex);
        return pv?.viewport ? pv.viewport.height / pv.viewport.scale : 0;
      })();
      const top = Math.min(99999, Math.max(0, Math.floor(pdfPageH0 - firstPdfRects[0][3])));

      // Compute character offset matching Zotero's chars[] scale so that
      // our sortIndex is consistent with mouse-created annotation sortIndex.
      // Primary: PDF.js getTextContent() via pageView.pdfPage (the same page
      // proxy object that toPdfRects already accesses via pageView.viewport).
      // Fallback: walk the rendered text-layer DOM nodes.
      let charOffset = 0;
      let charOffsetSource = 'none';
      try {
        const pageView = pdfViewer._pages?.[firstGroup.pageIndex]
                         ?? pdfViewer.getPageView?.(firstGroup.pageIndex);
        const pdfPageProxy = pageView?.pdfPage;
        if (pdfPageProxy && typeof pdfPageProxy.getTextContent === 'function') {
          const tc = await pdfPageProxy.getTextContent();
          if (tc?.items?.length) {
            const [rx1, ry1, rx2, ry2] = firstPdfRects[0];
            let bestIdx = -1, bestDist = Infinity;
            for (let i = 0; i < tc.items.length; i++) {
              const it = tc.items[i];
              if (typeof it.str !== 'string' || !it.str.length) continue;
              const tx = it.transform[4], ty = it.transform[5];
              const iw = it.width, ih = it.height;
              // Direct bounding-box overlap — mirrors Zotero's getRangeByHighlight
              if (rx1 <= tx + iw && rx2 >= tx && ry1 <= ty + ih && ry2 >= ty) {
                bestIdx = i; break;
              }
              // Track nearest item as spatial fallback
              const d = Math.max(0, rx1 - (tx + iw), tx - rx2) +
                        Math.max(0, ry1 - (ty + ih), ty - ry2);
              if (d < bestDist) { bestDist = d; bestIdx = i; }
            }
            for (let i = 0; i < bestIdx; i++) {
              const s = tc.items[i].str;
              if (typeof s === 'string') charOffset += s.length;
            }
            if (bestIdx >= 0) {
              const it = tc.items[bestIdx];
              const fracX = it.width > 0
                ? Math.max(0, Math.min(1, (rx1 - it.transform[4]) / it.width)) : 0;
              charOffset += Math.floor(fracX * it.str.length);
            }
            charOffsetSource = 'getTextContent';
          }
        }
      } catch (e) {
        (void 0);
      }
      // DOM-walk fallback: used when getTextContent is unavailable or empty
      if (charOffsetSource === 'none') {
        const rs = range.startContainer, rsOff = range.startOffset;
        if (rs.nodeType === 3 /* TEXT_NODE */) {
          const textLayer = firstGroup.el.querySelector('.textLayer');
          if (textLayer) {
            const walker = pdfWin.document.createTreeWalker(textLayer, 4 /* SHOW_TEXT */);
            let node;
            while ((node = walker.nextNode())) {
              if (node === rs) { charOffset += rsOff; charOffsetSource = 'domWalk'; break; }
              charOffset += node.textContent.length;
            }
          }
        }
      }

      const sortIndex =
        String(firstGroup.pageIndex).padStart(5, '0') + '|' +
        String(Math.min(999999, charOffset)).padStart(6, '0') + '|' +
        String(top).padStart(5, '0');

      // pageLabel: use PDF.js's own label array (handles roman numerals, etc.)
      // or fall back to 1-based page number.
      const pageLabel = (() => {
        try {
          return pdfWin.PDFViewerApplication?.pdfViewer?._pageLabels?.[firstGroup.pageIndex]
            || String(firstGroup.pageIndex + 1);
        } catch (_) { return String(firstGroup.pageIndex + 1); }
      })();

      const annotItem = new Zotero.Item('annotation');
      annotItem.libraryID            = attachment.libraryID;
      annotItem.parentID             = attachment.id;
      annotItem.annotationType       = type;
      if (color) annotItem.annotationColor = color;
      annotItem.annotationText       = text;
      annotItem.annotationComment    = '';
      annotItem.annotationIsExternal = false;
      annotItem.annotationSortIndex  = sortIndex;
      annotItem.annotationPageLabel  = pageLabel;
      annotItem.annotationPosition   = JSON.stringify(position);

      (void 0);

      (void 0);
      try {
        await annotItem.saveTx();
      } catch (saveErr) {
        const msg = saveErr.message || String(saveErr);
        (void 0);
        this._showStatus(state, '✗ ' + msg.slice(0, 45), 5000);
        return;
      }

      (void 0);

      state.lastAnnotationKey = annotItem.key;
      this._showStatus(state, '✓ annotated', 1200);
      try { pdfWin.getSelection()?.removeAllRanges(); } catch (_) {}
      setTimeout(() => {
        this._setMode(state, 'normal');
        try { pdfWin.focus(); } catch (_) {}
        try {
          const Cu = Components.utils;
          const readerWin = reader._iframeWindow;
          const ir = reader._internalReader;
          if (typeof ir?.setSelectedAnnotations === 'function' && readerWin) {
            ir.setSelectedAnnotations(Cu.cloneInto([annotItem.key], readerWin));
          }
        } catch (_) {}
      }, 100);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 28));
    }
  },

  _copySelection(state, pdfWin) {
    try {
      const sel = pdfWin.getSelection?.();
      if (sel && !sel.isCollapsed) {
        let text = sel.toString();

        // 1. Decompose Unicode ligatures and compatibility characters.
        //    NFKC turns ﬁ→fi, ﬂ→fl, ﬀ→ff, ﬃ→ffi, ﬄ→ffl, etc.
        text = text.normalize('NFKC');

        // 2. PDF.js stores each visual line as a separate span, so
        //    sel.toString() inserts \n at every line wrap even within a
        //    flowing paragraph.  Replace those with a single space.
        text = text.replace(/\n/g, ' ');

        // 3. Collapse any runs of multiple spaces left by the above.
        text = text.replace(/ {2,}/g, ' ').trim();

        const clipboardHelper = Components.classes['@mozilla.org/widget/clipboardhelper;1']
          .getService(Components.interfaces.nsIClipboardHelper);
        clipboardHelper.copyString(text);
        (void 0);
        this._showStatus(state, '✓ copied ' + text.length + ' chars', 1200);
      }
    } catch (e) {
      (void 0);
    }
    this._setMode(state, 'normal');
    try { pdfWin.getSelection()?.removeAllRanges(); } catch (_) {}
    try { pdfWin.focus(); } catch (_) {}   // keep focus in PDF iframe
  },

  _searchSelection(state, reader, pdfWin) {
    try {
      const sel = pdfWin.getSelection?.();
      if (!sel || sel.isCollapsed) return;

      let text = sel.toString()
        .normalize('NFKC')
        .replace(/\n/g, ' ')
        .replace(/ {2,}/g, ' ')
        .trim();
      if (!text) return;

      const readerWin = reader._iframeWindow;
      const ir = reader._internalReader;

      // Open the find popup. Internally it focuses the input after 100 ms.
      if (typeof ir?.toggleFindPopup === 'function') {
        ir.toggleFindPopup(Cu.cloneInto({ open: true }, readerWin));
      }

      // After the popup has rendered and focused the input (100 ms internally),
      // set its value and fire an `input` event so React's onChange updates the
      // query state and triggers the search.
      setTimeout(() => {
        try {
          const inp = readerWin.document.querySelector('.primary-view .find-popup input');
          if (!inp) { (void 0); return; }
          inp.value = text;
          inp.dispatchEvent(new readerWin.Event('input', { bubbles: true }));
          (void 0);
        } catch (e2) {
          (void 0);
        }
      }, 200);

      (void 0);
    } catch (e) {
      (void 0);
    }
    this._setMode(state, 'normal');
    try { pdfWin.getSelection()?.removeAllRanges(); } catch (_) {}
  },

  // ── Search helpers ────────────────────────────────────────────────────────

  _openSearch(reader, pdfWin) {
    // Primary: toggleFindPopup({open:true}) on _internalReader.
    // The {open:true} object crosses the chrome→reader.html compartment boundary
    // so it must be cloned.
    try {
      const ir = reader._internalReader;
      if (typeof ir?.toggleFindPopup === 'function') {
        ir.toggleFindPopup(Cu.cloneInto({ open: true }, reader._iframeWindow));
        (void 0);
        return;
      }
    } catch (e) {
      (void 0);
    }

    // Fallback: focus the find-popup input in the reader.html DOM directly.
    try {
      const outerDoc = reader._iframeWindow?.document;
      const inp = outerDoc?.querySelector('.primary-view .find-popup input');
      if (inp) { inp.focus(); inp.select(); return; }
    } catch (_) {}
  },

  _clearSearch(reader, pdfWin) {
    try {
      const ir = reader?._internalReader;
      if (typeof ir?.toggleFindPopup === 'function') {
        ir.toggleFindPopup(Cu.cloneInto({ open: false }, reader._iframeWindow));
        (void 0);
        return;
      }
    } catch (e) {
      (void 0);
    }
    try {
      const outerDoc = reader?._iframeWindow?.document;
      const inp = outerDoc?.querySelector('.find-popup input');
      if (inp && outerDoc.activeElement === inp) inp.blur();
    } catch (_) {}
  },

  _findNext(state, reader) {
    try {
      if (typeof reader._internalReader?.findNext === 'function') {
        reader._internalReader.findNext();
        this._showStatus(state, '→ next match', 600);
      } else {
        this._showStatus(state, '✗ find not available', 1200);
      }
    } catch (e) {
      (void 0);
    }
  },

  _findPrevious(state, reader) {
    try {
      if (typeof reader._internalReader?.findPrevious === 'function') {
        reader._internalReader.findPrevious();
        this._showStatus(state, '→ previous match', 600);
      } else {
        this._showStatus(state, '✗ find not available', 1200);
      }
    } catch (e) {
      (void 0);
    }
  },

  // ── Annotation navigation ─────────────────────────────────────────────────

  _navigateAnnotation(state, reader, direction) {
    try {
      const internalReader = reader._internalReader;
      if (!internalReader) {
        this._showStatus(state, '✗ no internalReader', 3000); return;
      }

      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) {
        this._showStatus(state, '✗ no attachment', 3000); return;
      }

      // getAnnotations() returns Zotero.Item[] directly — do NOT wrap in
      // Zotero.Items.get(), which expects IDs not Item objects.
      let annotations;
      try {
        annotations = attachment.getAnnotations()
          .filter(a => ['highlight', 'underline', 'note', 'text'].includes(a.annotationType));
      } catch (e) {
        this._showStatus(state, '✗ getAnnotations: ' + String(e).slice(0, 30), 4000);
        (void 0);
        return;
      }

      // Respect active colour filter — mirror what the sidebar is showing.
      if (state.filterColor) {
        annotations = annotations.filter(a => a.annotationColor === state.filterColor);
      }

      if (annotations.length === 0) {
        this._showStatus(state, '✗ no annotations', 2000); return;
      }

      annotations.sort((a, b) => {
        const pa = a.annotationSortIndex || '', pb = b.annotationSortIndex || '';
        return pa < pb ? -1 : pa > pb ? 1 : 0;
      });

      // sortIndex "PPPPP|YYYYYY|XXXXX" — first segment is 0-based page index.
      const getSortPage = (a) =>
        parseInt((a.annotationSortIndex || '00000').split('|')[0], 10) || 0;

      // ── Sequential navigation: track last visited annotation ─────────────
      // If we know which annotation was last visited, just step ±1 in the list.
      let targetIdx = -1;
      if (state.lastAnnotationKey) {
        const lastIdx = annotations.findIndex(a => a.key === state.lastAnnotationKey);
        if (lastIdx >= 0) {
          targetIdx = (lastIdx + direction + annotations.length) % annotations.length;
        }
      }

      // First press (or unknown last annotation): find nearest from current page.
      if (targetIdx < 0) {
        let currentPage = 0;
        try {
          currentPage = (internalReader._primaryView?._iframeWindow
            ?.PDFViewerApplication?.pdfViewer?.currentPageNumber - 1) || 0;
        } catch (_) {}

        if (direction > 0) {
          targetIdx = annotations.findIndex(a => getSortPage(a) >= currentPage);
          if (targetIdx < 0) targetIdx = 0;
        } else {
          for (let i = annotations.length - 1; i >= 0; i--) {
            if (getSortPage(annotations[i]) <= currentPage) { targetIdx = i; break; }
          }
          if (targetIdx < 0) targetIdx = annotations.length - 1;
        }
      }

      const target = annotations[targetIdx];
      if (!target) return;

      state.lastAnnotationKey = target.key;

      // ── Page/position resolution ─────────────────────────────────────────
      let posPage = getSortPage(target);
      try {
        const parsed = JSON.parse(target.annotationPosition || '{}');
        if (typeof parsed.pageIndex === 'number') posPage = parsed.pageIndex;
      } catch (_) {}

      (void 0);
      this._showStatus(state,
        '→ ann ' + (targetIdx + 1) + '/' + annotations.length +
        '  p.' + (posPage + 1), 2000);

      // ── Navigate to annotation ─────────────────────────────────────────
      // _internalReader lives in a different JS compartment (reader.html iframe).
      // Arrays/objects passed as arguments must be cloned into that compartment
      // with Cu.cloneInto() — otherwise the security wrapper blocks property
      // access and the calls silently fail or throw "Permission denied".
      const readerWin = reader._iframeWindow;
      const Cu = Components.utils;

      // setSelectedAnnotations: updates sidebar selection + shows selection box
      // in PDF.  navigate({annotationID}): smooth-scrolls the PDF view to the
      // annotation.  We call both so [ / ] immediately move the page and the
      // sidebar to the target annotation.
      let selectedOK = false;
      try {
        if (typeof internalReader.setSelectedAnnotations === 'function' && readerWin) {
          internalReader.setSelectedAnnotations(Cu.cloneInto([target.key], readerWin));
          selectedOK = true;
          (void 0);
        }
      } catch (e) {
        (void 0);
      }

      try {
        if (typeof internalReader.navigate === 'function' && readerWin) {
          internalReader.navigate(Cu.cloneInto({ annotationID: target.key }, readerWin));
          (void 0);
        }
      } catch (e) {
        (void 0);
        // Last resort: jump to page (may be jarring).
        if (!selectedOK) {
          try {
            const pdfApp = internalReader._primaryView?._iframeWindow?.PDFViewerApplication;
            if (pdfApp?.pdfViewer) pdfApp.pdfViewer.currentPageNumber = posPage + 1;
          } catch (_) {}
        }
      }
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ nav: ' + String(e).slice(0, 30), 4000);
    }
  },

  /**
   * Focus the comment field of the currently-selected annotation.
   * Called when `i` is pressed in normal mode with an annotation selected.
   *
   * The comment field is a contentEditable div with aria-label "Annotation comment"
   * inside the sidebar annotation card [data-sidebar-annotation-id="${key}"].
   */
  _focusAnnotationComment(state, reader) {
    const key = state.lastAnnotationKey;
    if (!key) return;
    this._openAnnotationCommentOverlay(state, reader, key);
  },

  /**
   * Find an annotation's DOM element in the PDF layer.
   * Zotero may render annotations in a shadow root (_annotationRenderRootEl).
   */
  _findAnnotationElement(internalReader, key) {
    try {
      const pdfDoc = internalReader._primaryView?._iframeWindow?.document;
      if (!pdfDoc) return null;

      // Try normal (non-shadow) DOM first.
      let el = pdfDoc.querySelector(`[data-annotation-id="${key}"]`) ||
               pdfDoc.querySelector(`section[data-annotation-id="${key}"]`);
      if (el) return el;

      // Try via _annotationRenderRootEl (may be the shadow host or shadow root).
      const renderRoot = internalReader._primaryView?._annotationRenderRootEl;
      if (renderRoot) {
        el = (renderRoot.shadowRoot || renderRoot).querySelector?.(`[data-annotation-id="${key}"]`);
        if (el) return el;
      }
    } catch (_) {}
    return null;
  },

  /**
   * Delete the annotation currently selected with [ / ].
   * Clears the reader selection first, then calls eraseTx() on the item.
   */
  async _deleteAnnotation(state, reader) {
    const key = state.lastAnnotationKey;
    if (!key) {
      this._showStatus(state, '✗ navigate first with [ / ]', 2000);
      return;
    }
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) {
        this._showStatus(state, '✗ no attachment', 2000); return;
      }

      const annotations = attachment.getAnnotations();
      const target = annotations.find(a => a.key === key);
      if (!target) {
        this._showStatus(state, '✗ annotation not found', 2000); return;
      }

      // Clear reader selection before deleting.
      const Cu       = Components.utils;
      const readerWin = reader._iframeWindow;
      try {
        if (typeof reader._internalReader?.setSelectedAnnotations === 'function' && readerWin) {
          reader._internalReader.setSelectedAnnotations(Cu.cloneInto([], readerWin));
        }
      } catch (_) {}

      state.lastAnnotationKey = null;
      await target.eraseTx();

      this._showStatus(state, '✓ annotation deleted', 1500);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  /**
   * Change the colour of the currently-selected annotation (zy/zr/zg/zb/zp in
   * normal mode after [ / ] navigation).
   */
  async _recolorAnnotation(state, reader, color) {
    const key = state.lastAnnotationKey;
    if (!key) { this._showStatus(state, '✗ navigate first with [ / ]', 2000); return; }
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment', 2000); return; }

      const target = attachment.getAnnotations().find(a => a.key === key);
      if (!target) { this._showStatus(state, '✗ annotation not found', 2000); return; }

      const colorName = Object.entries(this.COLORS).find(([, v]) => v === color)?.[0] || color;
      target.annotationColor = color;
      await target.saveTx();

      this._showStatus(state, '✓ → ' + colorName, 1200);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  /**
   * Filter the annotations sidebar to show only annotations of the given colour.
   * Pass null to clear the colour filter.
   */
  _filterByColor(state, reader, color) {
    try {
      const readerWin = reader._iframeWindow;
      const filter = Cu.cloneInto({ colors: color ? [color] : [] }, readerWin);
      reader._internalReader.setFilter(filter);
      state.filterColor = color || null;
      const colorName = color
        ? (Object.entries(this.COLORS).find(([, v]) => v === color)?.[0] || color)
        : null;
      this._showStatus(state, colorName ? '✓ filter: ' + colorName : '✓ filter cleared', 1200);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  /**
   * Yank the highlighted text of the currently-selected annotation (y in normal
   * mode after [ / ] navigation).  Applies the same post-processing as
   * _copySelection: NFKC ligature normalization + newline → space.
   */
  _yankAnnotation(state, reader) {
    const key = state.lastAnnotationKey;
    if (!key) {
      // No annotation selected → yank full citation for the parent item
      this._yankParentCitation(state, reader);
      return;
    }
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment', 2000); return; }

      const annotations = attachment.getAnnotations();
      const target = annotations.find(a => a.key === key);
      if (!target) { this._showStatus(state, '✗ annotation not found', 2000); return; }

      let text = target.annotationText || '';
      if (!text) { this._showStatus(state, '✗ annotation has no text', 2000); return; }

      text = text.normalize('NFKC').replace(/\n/g, ' ').replace(/ {2,}/g, ' ').trim();

      const clipboardHelper = Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper);
      clipboardHelper.copyString(text);

      this._showStatus(state, '✓ copied ' + text.length + ' chars', 1500);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  _yankParentCitation(state, reader) {
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment', 2000); return; }
      const parent = attachment.parentID ? Zotero.Items.get(attachment.parentID) : null;
      if (!parent) { this._showStatus(state, '✗ no parent item', 2000); return; }

      let text = this._quickCopy([parent]);
      if (!text) {
        // Fallback to manual format if QuickCopy is unavailable
        const citekey = Zotero.BetterBibTeX?.KeyManager?.get(parent.id)?.citationKey || '';
        const title   = parent.getField('title') || '';
        const year    = parent.getField('year')  || '';
        const creators = parent.getCreators?.() || [];
        const author  = creators.length > 0
          ? (creators[0].lastName || creators[0].name || '') : '';
        const parts = [];
        if (citekey) parts.push('@' + citekey);
        if (title)   parts.push(title);
        const meta = [author, year].filter(Boolean).join(', ');
        if (meta) parts.push('(' + meta + ')');
        text = parts.join('  ');
      }

      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper)
        .copyString(text);

      const display = text.length > 60 ? text.slice(0, 60) + '…' : text;
      this._showStatus(state, '✓ ' + display, 3000);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  /**
   * Format one or more items using Zotero's QuickCopy (bibliography mode).
   * Returns the full bibliographic reference (e.g. APA reference list entry)
   * as plain text, or null on failure.
   */
  _quickCopy(items) {
    try {
      let format = Zotero.Prefs.get('export.quickCopy.setting');
      if (!format) return null;

      // export.quickCopy.setting is stored as a JSON string.
      // Parse it so we can switch mode from citation → bibliography.
      if (typeof format === 'string') {
        try { format = JSON.parse(format); } catch (_) {}
      }

      if (format && typeof format === 'object') {
        format = Object.assign({}, format);
        if (format.mode === 'citation') format.mode = 'bibliography';
      }

      const content = Zotero.QuickCopy.getContentFromItems(items, format, null, true);
      return content?.text || null;
    } catch (e) {
      (void 0);
      return null;
    }
  },

  /**
   * yy in normal mode — copy the comment text of the selected annotation.
   */
  _yankAnnotationComment(state, reader) {
    const key = state.lastAnnotationKey;
    if (!key) {
      // No annotation selected → yank BetterBibTeX citekey for the parent item
      this._yankParentCitekey(state, reader);
      return;
    }
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment', 2000); return; }

      const annotations = attachment.getAnnotations();
      const target = annotations.find(a => a.key === key);
      if (!target) { this._showStatus(state, '✗ annotation not found', 2000); return; }

      const comment = (target.annotationComment || '').trim();
      if (!comment) { this._showStatus(state, '✗ annotation has no comment', 2000); return; }

      const text = comment.normalize('NFKC').replace(/\n/g, ' ').replace(/ {2,}/g, ' ').trim();
      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper).copyString(text);
      this._showStatus(state, '✓ copied comment (' + text.length + ' chars)', 1500);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  _yankParentCitekey(state, reader) {
    try {
      const attachment = Zotero.Items.get(reader.itemID);
      if (!attachment) { this._showStatus(state, '✗ no attachment', 2000); return; }
      const parent = attachment.parentID ? Zotero.Items.get(attachment.parentID) : null;
      if (!parent) { this._showStatus(state, '✗ no parent item', 2000); return; }

      const citekey = Zotero.BetterBibTeX?.KeyManager?.get(parent.id)?.citationKey;
      if (!citekey) { this._showStatus(state, '✗ no citekey (BBT not ready?)', 2000); return; }

      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper)
        .copyString(citekey);
      this._showStatus(state, '✓ @' + citekey, 2000);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  /**
   * yy in visual mode — copy the entire paragraph containing the selection,
   * regardless of how much is currently highlighted.
   * Uses the same gap-based paragraph detection as _extendByParagraph.
   */
  _yankParagraph(state, pdfWin) {
    try {
      pdfWin.focus();
      const doc = pdfWin.document;
      const sel = pdfWin.getSelection();

      // Find an element to anchor the paragraph search.
      const rawFocus = sel?.focusNode || state.visualCursor?.textNode;
      if (!rawFocus) { this._showStatus(state, '✗ no selection', 2000); return; }
      const focusEl = rawFocus.nodeType === 3 ? rawFocus.parentElement : rawFocus;

      // Collect and sort visible .textLayer spans (same as _extendByParagraph).
      const spans = Array.from(doc.querySelectorAll('.textLayer span')).filter(s => {
        const r = s.getBoundingClientRect();
        return r.width > 4 && r.height > 3 && s.textContent.trim() && s.firstChild?.nodeType === 3;
      });
      spans.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const dy = ra.top - rb.top;
        return Math.abs(dy) > 5 ? dy : ra.left - rb.left;
      });
      if (spans.length === 0) { this._showStatus(state, '✗ no text', 2000); return; }

      let focusIdx = spans.findIndex(s => s === focusEl || s.contains(focusEl));
      if (focusIdx < 0) focusIdx = 0;

      const lineH       = Math.max(spans[focusIdx].getBoundingClientRect().height, 8);
      const gapThreshold = lineH * 0.5;

      // Walk backward to find paragraph start.
      let paraStart = 0;
      for (let i = focusIdx; i > 0; i--) {
        const r1 = spans[i - 1].getBoundingClientRect();
        const r2 = spans[i].getBoundingClientRect();
        if (r2.top - r1.bottom > gapThreshold) { paraStart = i; break; }
      }

      // Walk forward to find paragraph end.
      let paraEnd = spans.length - 1;
      for (let i = focusIdx + 1; i < spans.length; i++) {
        const r1 = spans[i - 1].getBoundingClientRect();
        const r2 = spans[i].getBoundingClientRect();
        if (r2.top - r1.bottom > gapThreshold) { paraEnd = i - 1; break; }
      }

      // Concatenate span text and normalise.
      const parts = [];
      for (let i = paraStart; i <= paraEnd; i++) parts.push(spans[i].textContent);
      let text = parts.join('\n').normalize('NFKC').replace(/\n/g, ' ')
                      .replace(/ {2,}/g, ' ').trim();

      if (!text) { this._showStatus(state, '✗ no text', 2000); return; }

      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper).copyString(text);
      this._showStatus(state, '✓ copied paragraph (' + text.length + ' chars)', 1500);
      (void 0);
    } catch (e) {
      (void 0);
      this._showStatus(state, '✗ ' + String(e).slice(0, 35), 3000);
    }
  },

  /**
   * After [/] navigation, pressing Enter in normal mode opens the annotation's
   * comment field for editing.
   *
   * Strategy:
   *   1. Click the annotation element in the PDF layer — identical to a manual
   *      click, which shows Zotero's selection box + annotation popup.
   *   2. Detect newly-appeared contenteditable elements (the comment input
   *      that appears in the popup) and focus the best candidate.
   *   3. Fall back to known sidebar selectors.
   */
  _editAnnotation(state, reader) {
    const key = state.lastAnnotationKey;
    if (!key) { this._showStatus(state, '✗ navigate first with [ / ]', 2000); return; }

    const ir = reader._internalReader;
    const outerDoc = reader._iframeWindow?.document;
    const pdfWin = ir?._primaryView?._iframeWindow;
    if (!outerDoc) { this._showStatus(state, '✗ no outer doc', 2000); return; }

    (void 0);

    const Cu = Components.utils;

    // Helper: place cursor at end of a contenteditable element.
    const moveCursorToEnd = (el) => {
      try {
        const range = outerDoc.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = outerDoc.getSelection?.();
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      } catch (_) {}
    };

    // Helper: is this element a usable editable field?
    const isUsable = (el) => {
      if (!el.isContentEditable && el.tagName !== 'TEXTAREA') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.readOnly && !el.disabled;
    };

    // Step 1: select the annotation (cloneInto to cross compartment boundary).
    // setSelectedAnnotations scrolls the sidebar to the annotation card,
    // shows the selection box in PDF, and auto-focuses the comment if empty.
    try {
      if (typeof ir?.setSelectedAnnotations === 'function') {
        ir.setSelectedAnnotations(Cu.cloneInto([key], reader._iframeWindow));
        (void 0);
      }
    } catch (e) {
      (void 0);
    }
    try {
      if (typeof ir?.navigate === 'function') {
        ir.navigate(Cu.cloneInto({ annotationID: key }, reader._iframeWindow));
      }
    } catch (_) {}

    // Step 2: wait for React to re-render the sidebar card, then focus comment.
    const tryFocus = (attempt) => {
      // Primary: Zotero's comment contenteditable has aria-label="Annotation comment".
      // Try key-specific ancestor first, then any visible one.
      const commentEl =
        outerDoc.querySelector(`[data-sidebar-annotation-id="${key}"] div[aria-label="Annotation comment"]`) ||
        outerDoc.querySelector(`[data-annotation-id="${key}"] div[aria-label="Annotation comment"]`)         ||
        outerDoc.querySelector(`div[aria-label="Annotation comment"]`);

      if (commentEl && isUsable(commentEl)) {
        commentEl.focus();
        moveCursorToEnd(commentEl);
        this._showStatus(state, '✓ editing comment', 1500);
        (void 0);
        return;
      }

      // Fallback: any visible contenteditable or textarea in the sidebar card.
      const fallback =
        outerDoc.querySelector(`[data-sidebar-annotation-id="${key}"] [contenteditable]`) ||
        outerDoc.querySelector(`[data-sidebar-annotation-id="${key}"] textarea`);
      if (fallback && isUsable(fallback)) {
        fallback.focus();
        if (fallback.tagName === 'TEXTAREA') {
          fallback.selectionStart = fallback.selectionEnd = fallback.value.length;
        } else {
          moveCursorToEnd(fallback);
        }
        this._showStatus(state, '✓ editing comment', 1500);
        return;
      }

      if (attempt < 10) {
        setTimeout(() => tryFocus(attempt + 1), 200);
        return;
      }

      // Debug on failure.
      try {
        const cards = outerDoc.querySelectorAll('[data-sidebar-annotation-id]');
        (void 0);
        for (const c of Array.from(cards).slice(0, 3)) {
          (void 0);
        }
        const commentEls = outerDoc.querySelectorAll('div[aria-label="Annotation comment"]');
        (void 0);
      } catch (_) {}
      this._showStatus(state, '✗ comment field not found', 3000);
    };

    setTimeout(() => tryFocus(0), 350);
  },

  // ── Main window injection ─────────────────────────────────────────────────

  _injectIntoMainWindow(win) {
    (void 0);

    // Main window is a XUL document — must use HTML namespace for HTML elements.
    const _H = 'http://www.w3.org/1999/xhtml';
    const statusEl = win.document.createElementNS(_H, 'div');
    statusEl.setAttribute('style', [
      'position:fixed', 'bottom:10px', 'right:14px', 'z-index:99999',
      'font:bold 12px/1.4 monospace', 'color:#fff',
      'background:rgba(0,0,0,0.65)', 'padding:2px 8px',
      'border-radius:3px', 'pointer-events:none',
      'display:none', 'user-select:none',
    ].join(';'));
    (win.document.body || win.document.documentElement).appendChild(statusEl);

    const mainWinState = {
      mode: 'main',
      keyBuffer: '',
      countBuffer: '',
      keyTimeout: null,
      indicatorEl: null,    // _updateIndicator no-ops for main window
      statusEl,
      activePanelFocus: 'items',  // 'items' | 'collections'
      pickerOpen: false,
      _pickerOverlay: null,
      _pickerInput: null,
      _pickerResults: null,
      _pickerFiltered: [],
      _pickerItems: [],
      _pickerSelected: 0,
      _pickerWin: win,
      _pickerCleanup: null,
      executeAction: null,  // set below
      cleanup: () => {},
    };
    mainWinState.executeAction = (action, count) =>
      this._executeMainAction(action, win, mainWinState, count);
    this._mainWindowState.set(win, mainWinState);

    const keyHandler = (e) => this._onMainKeyDown(e, win, mainWinState);
    win.document.addEventListener('keydown', keyHandler, true);

    // Watch for standalone note-editor windows and inject vim handling.
    // Use an interval scanner as the primary method (avoids deprecated nsIDOMWindow
    // and works reliably across Zotero versions).  Also register a ww observer
    // as a fast path when available.
    const _noteEditorScan = () => {
      try {
        const enumerator = Services.ww.getWindowEnumerator();
        while (enumerator.hasMoreElements()) {
          const domWin = enumerator.getNext();
          if (domWin && domWin !== win && !domWin.__zoteroVimInjected) {
            this._tryInjectNoteEditor(domWin);
          }
        }
      } catch (e) {
        (void 0);
      }
    };
    const noteScanInterval = setInterval(_noteEditorScan, 2000);

    // Fast-path observer (best-effort, may not work in all Gecko versions).
    let noteObserver = null;
    try {
      noteObserver = (aSubject, aTopic, aData) => {
        if (aTopic !== 'domwindowopened') return;
        const domWin = aSubject;
        if (!domWin || typeof domWin.addEventListener !== 'function') return;
        const onLoad = () => {
          try { domWin.removeEventListener('load', onLoad); } catch (_) {}
          this._tryInjectNoteEditor(domWin);
        };
        domWin.addEventListener('load', onLoad);
      };
      Services.ww.registerNotification(noteObserver);
    } catch (e) {
      (void 0);
    }

    mainWinState.cleanup = () => {
      win.document.removeEventListener('keydown', keyHandler, true);
      clearInterval(noteScanInterval);
      if (noteObserver) {
        try { Services.ww.unregisterNotification(noteObserver); } catch (_) {}
      }
      this._closeFuzzyPicker(win, mainWinState);
      clearTimeout(mainWinState.keyTimeout);
      clearTimeout(mainWinState._statusTimer);
      try { statusEl.remove(); } catch (_) {}
    };
  },

  _onMainKeyDown(e, win, winState) {
    // Let system shortcuts pass through (e.g. ⌘H hide window, ⌘Q quit, ⌘Tab switch app).
    if (e.metaKey) return;

    // When picker is open, delegate to _onPickerKeyDown.  Nav keys get full
    // preventDefault+stopPropagation; regular keys only get stopPropagation
    // so they still reach the input element and filter results.
    if (winState.pickerOpen) {
      this._onPickerKeyDown(e, win, winState);
      return;
    }

    // Skip when any text-entry element is focused — this covers the main
    // search bar, tag search bar, and any other input/textarea/contenteditable
    // in the Zotero UI.  XUL textbox elements expose localName 'input' after
    // Zotero 7's HTML conversion, but we also guard 'textbox' and 'search'
    // for safety.  Without this guard the space leader key is swallowed and
    // can't be typed in search fields.
    const active = win.document.activeElement;
    if (active) {
      const tag = active.tagName  || '';
      const loc = active.localName || '';
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || active.isContentEditable
        || loc === 'input' || loc === 'textarea' || loc === 'textbox' || loc === 'search'
        || (active.shadowRoot && active.shadowRoot.querySelector('input, textarea'));
      if (isInput) {
        // Allow Escape to blur the search bar and return to vim navigation
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          active.blur();
        }
        return;
      }
    }

    // Focus is on an embedded browser element (PDF reader tab content).
    // Restored readers keep focus here after a restart, so route the key
    // into the reader instead of dropping it.
    if (active && active.localName === 'browser') {
      this._forwardReaderKey(e, win);
      return;
    }

    // Selected tab is a reader tab — forward the key to the reader rather
    // than dropping it (main-window bindings are for the library pane).
    try {
      const tabID = win.Zotero_Tabs?.selectedID;
      if (tabID && Zotero.Reader.getByTabID?.(tabID)) {
        this._forwardReaderKey(e, win);
        return;
      }
    } catch (_) {}

    const keyStr = this._keyString(e);
    if (!keyStr) return;

    // Count prefix digits.  When the mainCountPrefix pref is disabled, digits
    // are not consumed here and fall through to Zotero's native handling — in
    // particular its number-key tagging (1–9 toggle assigned tags on the
    // selected items).  Defaults to true to preserve count prefixes (5j etc.).
    if (/^\d$/.test(keyStr) && (keyStr !== '0' || winState.countBuffer)
        && this.getPref('mainCountPrefix', true)) {
      winState.countBuffer = (winState.countBuffer || '') + keyStr;
      e.preventDefault(); e.stopPropagation();
      return;
    }

    const newBuffer  = winState.keyBuffer + keyStr;
    const bindings   = this.getBindings();
    const modePrefix = 'main:';

    const possible = Object.keys(bindings).filter(k => k.startsWith(modePrefix + newBuffer));
    const exact    = bindings[modePrefix + newBuffer];

    if (possible.length === 0 && !exact) {
      winState.keyBuffer = '';
      winState.countBuffer = '';
      clearTimeout(winState.keyTimeout);
      winState.keyTimeout = null;
      // Try single-key fallback
      const sp = Object.keys(bindings).filter(k => k.startsWith(modePrefix + keyStr));
      const se = bindings[modePrefix + keyStr];
      if (sp.length === 0 && !se) return;
      e.preventDefault(); e.stopPropagation();
      this._processBuffer(keyStr, se, sp, modePrefix, bindings, winState);
      return;
    }

    e.preventDefault(); e.stopPropagation();
    this._processBuffer(newBuffer, exact, possible, modePrefix, bindings, winState);
  },

  _executeMainAction(action, win, winState, count) {
    (void 0);
    switch (action) {
      case 'mainFuzzyAll':         this._openFuzzyPicker(win, winState, 'all');         break;
      case 'mainFuzzyCollection':  this._openFuzzyPicker(win, winState, 'collection');  break;
      case 'mainTabPick':          this._openFuzzyPicker(win, winState, 'tabs');        break;
      case 'mainFocusTree':
      case 'mainFocusLeft':        this._mainFocusPanel(win, winState, 'collections');  break;
      case 'mainFocusItems':
      case 'mainFocusRight':       this._mainFocusPanel(win, winState, 'items');        break;
      case 'mainYankCitation':     this._mainYankCitation(win);                        break;
      case 'mainYankCitekey':      this._mainYankCitekey(win, winState);               break;
      case 'mainOpenPDF':
      case 'mainActivate':         this._mainOpenPDF(win, winState);                   break;
      case 'mainClosePDF':         this._mainClosePDF(win);                            break;
      case 'mainFocusSearch':      this._mainFocusSearch(win);                         break;
      case 'mainNavDown':          this._mainNavigate(win, winState, +1, count);       break;
      case 'mainNavUp':            this._mainNavigate(win, winState, -1, count);       break;
      case 'mainNavFirst':         this._mainNavigate(win, winState, 'first', 0);      break;
      case 'mainNavLast':          this._mainNavigate(win, winState, 'last',  count);  break;
      case 'mainPrevTab':          this._mainCycleTab(win, -1);                        break;
      case 'mainNextTab':          this._mainCycleTab(win, +1);                        break;
      default: (void 0);
    }
  },

  _delegateToMainWindow(action, count) {
    const entry = [...this._mainWindowState.entries()][0];
    if (!entry) return;
    const [mainWin, mainState] = entry;
    this._executeMainAction(action, mainWin, mainState, count);
  },

  /**
   * Route a main-window keydown into the selected reader.  After a Zotero
   * restart, restored reader tabs keep focus on the main window's <browser>
   * element — the PDF iframe never receives focus, so its own keydown
   * handler is never invoked.  This forwards every key to the reader's
   * _onKeyDown and then focuses the PDF iframe.
   */
  _forwardReaderKey(e, win) {
    try {
      const tabID = win?.Zotero_Tabs?.selectedID;
      if (!tabID) return;
      const reader = Zotero.Reader.getByTabID?.(tabID);
      if (!reader) return;

      // ── Do NOT forward if the reader's outer frame has an editable element
      //    or a visible search UI focused.  The search bar lives in the outer
      //    reader.html document, not the inner PDF iframe, so our pdfWin-level
      //    listener cannot detect it via activeElement checks.
      try {
        const outerDoc = reader._iframeWindow?.document;
        if (outerDoc) {
          const active = outerDoc.activeElement;
          if (active) {
            const tag = active.tagName || '';
            const loc = active.localName || '';
            const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || active.isContentEditable
              || loc === 'input' || loc === 'textarea' || loc === 'textbox' || loc === 'search';
            if (isInput) return;

            // Active element is a custom element (shadow host) — likely a
            // closed web component containing an input (e.g. zotero-omnisearch).
            // Bail out to avoid swallowing keystrokes meant for the component.
            const knownSafe = ['body','html','div','span','canvas','section',
              'article','header','footer','nav','main','aside','p','h1','h2',
              'h3','h4','h5','h6','ul','ol','li','img','svg','g','path',
              'rect','iframe','a','browser'];
            if (!knownSafe.includes(loc) && !knownSafe.includes(tag.toLowerCase())) {
              return;
            }
          }
          // Also bail if a known search UI container is visible
          const searchSelectors = [
            '.findbar:not(.hidden):not([hidden])',
            '.findbar[opened]',
            '.omnisearch:not([hidden])',
            '.zotero-omnisearch:not([hidden])',
          ];
          for (const sel of searchSelectors) {
            try {
              if (outerDoc.querySelector(sel)) return;
            } catch (_) {}
          }
        }
      } catch (_) {}

      const id = reader._instanceID;
      if (!id) return;
      if (!this._injectedReaders.has(id) || !this._readerState.has(id)) {
        this._waitAndInject(reader);
        return;
      }
      const state = this._readerState.get(id);
      if (!state) return;
      // Don't forward if the comment overlay is open — keystrokes belong to it.
      if (state._commentOverlayInput) return;
      const pdfWin = state.pdfWin;
      if (!pdfWin) return;
      try { pdfWin.focus(); } catch (_) {}
      this._onKeyDown(e, reader, state, pdfWin);
    } catch (err) {
      (void 0);
    }
  },

  _mainNavigate(win, winState, dir, count) {
    try {
      const zp = win.ZoteroPane;
      if (winState.activePanelFocus === 'collections') {
        const cv = zp.collectionsView;
        if (!cv) return;
        const cur  = cv.selection?.focused ?? 0;
        const last = (cv.rowCount || 1) - 1;
        const next = dir === 'first' ? 0
                   : dir === 'last'  ? last
                   : Math.max(0, Math.min(last, cur + dir * Math.max(1, count)));
        cv.selection.select(next);
        cv.ensureRowIsVisible?.(next);
      } else {
        const iv = zp.itemsView;
        if (!iv) return;
        const cur  = iv.selection?.focused ?? 0;
        const last = (iv.rowCount || 1) - 1;
        const next = dir === 'first' ? 0
                   : dir === 'last'  ? (count > 0 ? Math.min(count - 1, last) : last)
                   : Math.max(0, Math.min(last, cur + dir * Math.max(1, count)));
        iv.selection.select(next);
        iv.ensureRowIsVisible?.(next);
      }
    } catch (e) {
      (void 0);
    }
  },

  _mainFocusPanel(win, winState, panel) {
    winState.activePanelFocus = panel;
    try {
      const sel = panel === 'collections'
        ? '#zotero-collections-tree'
        : '#item-tree-main-default';
      const el = win.document.querySelector(sel) ||
                 win.document.querySelector('.virtualized-table');
      if (el) el.focus();
      (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _mainOpenPDF(win, winState) {
    try {
      const items = win.ZoteroPane.getSelectedItems();
      if (!items.length) { this._mainShowStatus(win, '✗ No item selected'); return; }
      const item = items[0];
      let attID;
      if (item.isAttachment()) {
        attID = item.id;
      } else {
        const atts = item.getAttachments()
          .map(id => Zotero.Items.get(id))
          .filter(a => a && a.isAttachment() && a.attachmentContentType === 'application/pdf');
        if (!atts.length) { this._mainShowStatus(win, '✗ No PDF attachment'); return; }
        attID = atts[0].id;
      }
      win.ZoteroPane.viewAttachment(attID);
      (void 0);
    } catch (e) {
      (void 0);
      this._mainShowStatus(win, '✗ ' + String(e).slice(0, 40));
    }
  },

  _mainClosePDF(win) {
    try {
      const tabs = win.Zotero_Tabs;
      if (tabs) tabs.close(tabs.selectedID);
    } catch (e) {
      (void 0);
    }
  },

  _mainCycleTab(win, dir) {
    try {
      const tabs = win.Zotero_Tabs;
      if (!tabs) return;

      const directFns = dir < 0
        ? ['selectPrev', 'selectPrevious', 'prev']
        : ['selectNext', 'next'];
      for (const fn of directFns) {
        if (typeof tabs[fn] === 'function') {
          tabs[fn]();
          return;
        }
      }

      const list = Array.isArray(tabs._tabs)
        ? tabs._tabs
        : (Array.isArray(tabs.tabs) ? tabs.tabs : null);
      const selectedID = tabs.selectedID || tabs._selectedID;
      if (!list || list.length < 2 || !selectedID) return;

      const ids = list
        .map(t => t?.id || t?.tabID || t?.dataset?.id)
        .filter(Boolean);
      const curIdx = ids.indexOf(selectedID);
      if (curIdx < 0) return;

      const nextIdx = (curIdx + dir + ids.length) % ids.length;
      const nextID = ids[nextIdx];
      if (!nextID) return;

      const selectFns = ['select', 'selectTab', 'showTab'];
      for (const fn of selectFns) {
        if (typeof tabs[fn] === 'function') {
          tabs[fn](nextID);
          return;
        }
      }

      tabs.selectedID = nextID;
    } catch (e) {
      (void 0);
    }
  },

  _mainFocusSearch(win) {
    try {
      const el = win.document.querySelector('#zotero-tb-search-input') ||
                 win.document.querySelector('#zotero-tb-search input') ||
                 win.document.querySelector('input[type="search"]');
      if (el) { el.focus(); el.select(); }
      else (void 0);
    } catch (e) {
      (void 0);
    }
  },

  _mainYankCitekey(win, winState) {
    try {
      const items = win.ZoteroPane.getSelectedItems();
      if (!items.length) { this._mainShowStatus(win, '✗ No item selected'); return; }
      const item    = items[0];
      const citekey = Zotero.BetterBibTeX?.KeyManager?.get(item.id)?.citationKey;
      if (!citekey) { this._mainShowStatus(win, '✗ No citekey (BBT not ready?)'); return; }
      const clip = Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper);
      clip.copyString(citekey);
      this._mainShowStatus(win, '✓ @' + citekey);
      (void 0);
    } catch (e) {
      (void 0);
      this._mainShowStatus(win, '✗ ' + String(e).slice(0, 40));
    }
  },

  _mainYankCitation(win) {
    try {
      const items = win.ZoteroPane.getSelectedItems();
      if (!items.length) { this._mainShowStatus(win, '✗ No item selected'); return; }

      let text = this._quickCopy(items);
      if (!text) {
        // Fallback to manual format
        const item    = items[0];
        const citekey = Zotero.BetterBibTeX?.KeyManager?.get(item.id)?.citationKey || '';
        const title   = item.getField('title') || '';
        const year    = item.getField('year')  || '';
        const creators = item.getCreators?.() || [];
        const author  = creators.length > 0
          ? (creators[0].lastName || creators[0].name || '') : '';
        const parts = [];
        if (citekey) parts.push('@' + citekey);
        if (title)   parts.push(title);
        const meta = [author, year].filter(Boolean).join(', ');
        if (meta) parts.push('(' + meta + ')');
        text = parts.join('  ');
      }

      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper)
        .copyString(text);
      const status = text.length > 60 ? text.slice(0, 60) + '…' : text;
      this._mainShowStatus(win, '✓ ' + status);
      (void 0);
    } catch (e) {
      (void 0);
      this._mainShowStatus(win, '✗ ' + String(e).slice(0, 40));
    }
  },

  _mainShowStatus(win, msg, ms = 2000) {
    try {
      const winState = this._mainWindowState.get(win);
      const el = winState?.statusEl;
      if (!el) return;
      el.style.display = 'block';
      el.textContent = msg;
      el.style.background =
        msg.startsWith('✓') ? 'rgba(50,150,50,0.9)'   :
        msg.startsWith('→') ? 'rgba(60,100,180,0.9)'  :
        msg.startsWith('▶') ? 'rgba(60,100,180,0.9)'  :
                              'rgba(180,40,40,0.9)';
      clearTimeout(winState._statusTimer);
      winState._statusTimer = setTimeout(() => { el.style.display = 'none'; }, ms);
    } catch (e) {
      (void 0);
    }
  },

  // ── TOC fuzzy picker (PDF reader) ────────────────────────────────────────

  async _openTOCPicker(state, reader, pdfWin) {
    if (state.tocPickerOpen) return;
    state.tocPickerOpen = true;

    const doc = pdfWin.document;
    const H = 'http://www.w3.org/1999/xhtml';
    const h = (tag) => doc.createElementNS(H, tag);

    // Build overlay DOM
    const overlay = h('div');
    overlay.id = 'zv-toc-picker-overlay';
    overlay.style.cssText =
      'position:fixed;top:0;left:0;right:0;bottom:0;' +
      'background:rgba(0,0,0,0.6);z-index:99999;' +
      'display:flex;align-items:flex-start;justify-content:center;padding-top:10vh;';

    const modal = h('div');
    modal.style.cssText =
      'background:#1e1e2e;color:#cdd6f4;width:50vw;max-height:70vh;' +
      'border-radius:8px;overflow:hidden;display:flex;flex-direction:column;' +
      'box-shadow:0 20px 60px rgba(0,0,0,0.8);font:13px/1.4 monospace;';

    const inputWrap = h('div');
    inputWrap.style.cssText = 'padding:10px 12px;border-bottom:1px solid #313244;';

    const input = h('input');
    input.type = 'text';
    input.placeholder = 'Search table of contents…';
    input.style.cssText =
      'width:100%;box-sizing:border-box;background:#313244;color:#cdd6f4;' +
      'border:none;outline:none;border-radius:4px;padding:6px 10px;font:13px/1 monospace;';

    const results = h('div');
    results.style.cssText = 'overflow-y:auto;flex:1;max-height:55vh;';

    const loadingMsg = h('div');
    loadingMsg.style.cssText = 'padding:12px;color:#6c7086';
    loadingMsg.textContent = 'Loading…';
    results.appendChild(loadingMsg);

    const hintBar = h('div');
    hintBar.style.cssText =
      'padding:4px 12px;font-size:11px;color:#6c7086;border-top:1px solid #313244;flex-shrink:0;';
    hintBar.textContent = 'Ctrl+j/k navigate  ·  Enter jump  ·  Esc close';

    inputWrap.appendChild(input);
    modal.appendChild(inputWrap);
    modal.appendChild(results);
    modal.appendChild(hintBar);
    overlay.appendChild(modal);
    (doc.body || doc.documentElement).appendChild(overlay);

    state._tocPickerOverlay = overlay;
    state._tocPickerInput = input;
    state._tocPickerResults = results;
    state._tocPickerHintBar = hintBar;
    state._tocPickerSelected = 0;
    state._tocPickerFiltered = [];
    state._tocPickerItems = [];
    state.tocPickerMode = 'insert';

    // Dismiss on backdrop click
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) this._closeTOCPicker(state);
    });

    const onInput = () => {
      state._tocPickerSelected = 0;
      this._filterAndRenderTOCPicker(state, input.value);
    };
    input.addEventListener('input', onInput);

    // Mouse-driven selection: use mousemove on the container and only update
    // when the hovered row changes.  This avoids re-render loops caused by
    // mouseenter firing on freshly-created DOM elements under a stationary cursor.
    const onMouseMove = (ev) => {
      const row = ev.target.closest('div');
      if (!row || !results.contains(row)) return;
      const idx = Array.from(results.children).indexOf(row);
      if (idx >= 0 && idx !== state._tocPickerSelected) {
        state._tocPickerSelected = idx;
        this._renderTOCPickerResults(state);
      }
    };
    results.addEventListener('mousemove', onMouseMove);

    state._tocPickerCleanup = () => {
      try { input.removeEventListener('input', onInput); } catch (_) {}
      try { results.removeEventListener('mousemove', onMouseMove); } catch (_) {}
    };

    setTimeout(() => { try { input.focus(); } catch (_) {} }, 30);

    // Load outline
    try {
      const pdfDoc = pdfWin.PDFViewerApplication?.pdfDocument;
      if (!pdfDoc) throw new Error('No PDF document');

      const outline = await pdfDoc.getOutline();
      if (!outline || outline.length === 0) {
        while (results.firstChild) results.removeChild(results.firstChild);
        const noEl = h('div');
        noEl.style.cssText = 'padding:12px;color:#6c7086';
        noEl.textContent = 'No table of contents available';
        results.appendChild(noEl);
        return;
      }

      const flatten = (items, level = 0) => {
        const arr = [];
        for (const item of items || []) {
          if (item.title) {
            arr.push({
              title: item.title,
              dest: item.dest,
              level,
              searchStr: item.title.toLowerCase(),
            });
          }
          if (item.items) {
            arr.push(...flatten(item.items, level + 1));
          }
        }
        return arr;
      };

      state._tocPickerItems = flatten(outline);
      this._filterAndRenderTOCPicker(state, '');
    } catch (e) {
      (void 0);
      while (results.firstChild) results.removeChild(results.firstChild);
      const errEl = h('div');
      errEl.style.cssText = 'padding:12px;color:#f38ba8';
      errEl.textContent = 'No table of contents available';
      results.appendChild(errEl);
    }
  },

  _filterAndRenderTOCPicker(state, query) {
    const q = query.toLowerCase().trim();
    if (!q) {
      state._tocPickerFiltered = state._tocPickerItems.slice(0, 200);
    } else {
      state._tocPickerFiltered = state._tocPickerItems.filter(it => {
        let idx = 0;
        for (const c of q) {
          const found = it.searchStr.indexOf(c, idx);
          if (found < 0) return false;
          idx = found + 1;
        }
        return true;
      }).slice(0, 200);
    }
    this._renderTOCPickerResults(state);
  },

  _onTOCPickerKeyDown(e, state, pdfWin) {
    const k = e.key;
    const maxIdx = Math.max(0, (state._tocPickerFiltered.length || 1) - 1);

    // ── Escape: mode toggle or close ──
    if (k === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (state.tocPickerMode === 'insert') {
        state.tocPickerMode = 'normal';
        try { state._tocPickerInput.blur(); } catch (_) {}
        this._updateTOCPickerHintBar(state);
      } else {
        this._closeTOCPicker(state);
      }
      return;
    }

    // ── INSERT mode ──
    if (state.tocPickerMode === 'insert') {
      if (k === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        this._selectTOCPickerItem(state, pdfWin);
        return;
      }
      if (k === 'ArrowDown' || (e.ctrlKey && (k === 'n' || k === 'j'))) {
        e.preventDefault(); e.stopPropagation();
        state._tocPickerSelected = Math.min(state._tocPickerSelected + 1, maxIdx);
        this._renderTOCPickerResults(state);
        return;
      }
      if (k === 'ArrowUp' || (e.ctrlKey && (k === 'p' || k === 'k'))) {
        e.preventDefault(); e.stopPropagation();
        state._tocPickerSelected = Math.max(state._tocPickerSelected - 1, 0);
        this._renderTOCPickerResults(state);
        return;
      }
      // Let other keys type into the input
      e.stopPropagation();
      return;
    }

    // ── NORMAL mode ──
    if (k === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      this._selectTOCPickerItem(state, pdfWin);
      return;
    }
    if (k === 'j') {
      e.preventDefault(); e.stopPropagation();
      state._tocPickerSelected = Math.min(state._tocPickerSelected + 1, maxIdx);
      this._renderTOCPickerResults(state);
      return;
    }
    if (k === 'k') {
      e.preventDefault(); e.stopPropagation();
      state._tocPickerSelected = Math.max(state._tocPickerSelected - 1, 0);
      this._renderTOCPickerResults(state);
      return;
    }
    if (k === 'i') {
      e.preventDefault(); e.stopPropagation();
      state.tocPickerMode = 'insert';
      try { state._tocPickerInput.focus(); } catch (_) {}
      this._updateTOCPickerHintBar(state);
      return;
    }
    e.preventDefault(); e.stopPropagation();
  },

  _updateTOCPickerHintBar(state) {
    const bar = state._tocPickerHintBar;
    if (!bar) return;
    if (state.tocPickerMode === 'insert') {
      bar.textContent = 'Ctrl+j/k navigate  ·  Enter jump  ·  Esc normal mode';
    } else {
      bar.textContent = 'j/k navigate  ·  Enter jump  ·  i insert  ·  Esc close';
    }
  },

  _renderTOCPickerResults(state) {
    const container = state._tocPickerResults;
    if (!container) return;
    const items = state._tocPickerFiltered || [];
    const selected = state._tocPickerSelected;
    const doc = container.ownerDocument;
    const H = 'http://www.w3.org/1999/xhtml';
    const h = (tag) => doc.createElementNS(H, tag);

    while (container.firstChild) container.removeChild(container.firstChild);

    if (items.length === 0) {
      const noEl = h('div');
      noEl.style.cssText = 'padding:12px;color:#6c7086';
      noEl.textContent = 'No results';
      container.appendChild(noEl);
      return;
    }

    const frag = doc.createDocumentFragment();
    const pdfWin = state.pdfWin;

    items.forEach((item, i) => {
      const row = h('div');
      const isSel = i === selected;
      row.style.cssText =
        'padding:4px 12px;cursor:pointer;border-left:3px solid ' +
        (isSel ? '#89b4fa;background:#313244;' : 'transparent;');

      const indent = '  '.repeat(Math.min(item.level, 8));
      row.textContent = indent + item.title;

      frag.appendChild(row);

      row.addEventListener('click', () => {
        state._tocPickerSelected = i;
        this._selectTOCPickerItem(state, pdfWin);
      });
    });

    container.appendChild(frag);

    if (container.children[selected]) {
      container.children[selected].scrollIntoView({ block: 'nearest' });
    }
  },

  _selectTOCPickerItem(state, pdfWin) {
    const item = (state._tocPickerFiltered || [])[state._tocPickerSelected];
    if (!item || !item.dest) {
      this._closeTOCPicker(state);
      return;
    }
    try {
      const ls = pdfWin.PDFViewerApplication?.pdfViewer?.linkService;
      if (ls) {
        if (typeof ls.goToDestination === 'function') {
          ls.goToDestination(item.dest);
        } else if (typeof ls.navigateTo === 'function') {
          ls.navigateTo(item.dest);
        }
      }
      (void 0);
    } catch (e) {
      (void 0);
    }
    this._closeTOCPicker(state);
  },

  _closeTOCPicker(state) {
    if (!state || !state.tocPickerOpen) return;
    state.tocPickerOpen = false;
    try { state._tocPickerCleanup?.(); } catch (_) {}
    try {
      const ov = state._tocPickerOverlay;
      if (ov?.parentNode) ov.parentNode.removeChild(ov);
    } catch (_) {}
    state._tocPickerOverlay = null;
    state._tocPickerInput = null;
    state._tocPickerResults = null;
    state._tocPickerFiltered = [];
    state._tocPickerItems = [];
    state._tocPickerCleanup = null;
    state.tocPickerMode = 'insert';
  },

  // ── Fuzzy picker ──────────────────────────────────────────────────────────

  async _openFuzzyPicker(win, winState, scope) {
    if (winState.pickerOpen) return;
    winState.pickerOpen  = true;
    winState._pickerWin  = win;

    const doc  = win.document;
    const root = doc.body || doc.documentElement;
    // XUL document — must use HTML namespace so CSS (position:fixed, flex) works.
    const H = 'http://www.w3.org/1999/xhtml';
    const h = (tag) => doc.createElementNS(H, tag);

    // ── Build overlay DOM ───────────────────────────────────────────────────
    const overlay = h('div');
    overlay.id = 'zv-picker-overlay';
    overlay.style.cssText =
      'position:fixed;top:0;left:0;right:0;bottom:0;' +
      'background:rgba(0,0,0,0.6);z-index:99999;' +
      'display:flex;align-items:flex-start;justify-content:center;padding-top:10vh;';

    const modal = h('div');
    modal.style.cssText =
      'background:#1e1e2e;color:#cdd6f4;width:60vw;max-height:70vh;' +
      'border-radius:8px;overflow:hidden;display:flex;flex-direction:column;' +
      'box-shadow:0 20px 60px rgba(0,0,0,0.8);font:13px/1.4 monospace;';

    const inputWrap = h('div');
    inputWrap.style.cssText = 'padding:10px 12px;border-bottom:1px solid #313244;';

    const input = h('input');
    input.type = 'text';
    input.placeholder = 'Search items…';
    input.style.cssText =
      'width:100%;box-sizing:border-box;background:#313244;color:#cdd6f4;' +
      'border:none;outline:none;border-radius:4px;padding:6px 10px;font:13px/1 monospace;';

    const results = h('div');
    results.style.cssText = 'overflow-y:auto;flex:1;max-height:55vh;';
    const loadingMsg = h('div');
    loadingMsg.style.cssText = 'padding:12px;color:#6c7086';
    loadingMsg.textContent = 'Loading…';
    results.appendChild(loadingMsg);

    const hintBar = h('div');
    hintBar.style.cssText =
      'padding:4px 12px;font-size:11px;color:#6c7086;border-top:1px solid #313244;flex-shrink:0;';
    hintBar.textContent = 'Ctrl+j/k navigate  ·  Enter select  ·  y yank citation  ·  yy yank citekey  ·  Esc close';

    inputWrap.appendChild(input);
    modal.appendChild(inputWrap);
    modal.appendChild(results);
    modal.appendChild(hintBar);
    overlay.appendChild(modal);
    root.appendChild(overlay);

    winState._pickerOverlay  = overlay;
    winState._pickerInput    = input;
    winState._pickerResults  = results;
    winState._pickerHintBar  = hintBar;
    winState._pickerSelected = 0;
    winState._pickerFiltered = [];
    winState._pickerLastKey  = null;
    winState._pickerYTimer   = null;
    winState.pickerMode      = 'insert';

    // Dismiss on backdrop click
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) this._closeFuzzyPicker(win, winState);
    });

    const onInput = () => {
      winState._pickerSelected = 0;
      this._filterAndRenderPicker(winState, input.value);
    };

    input.addEventListener('input', onInput);

    // Mouse-driven selection: use mousemove on the container and only update
    // when the hovered row changes.  This avoids re-render loops caused by
    // mouseenter firing on freshly-created DOM elements under a stationary cursor.
    const onMouseMove = (ev) => {
      const row = ev.target.closest('div');
      if (!row || !container.contains(row)) return;
      const idx = Array.from(container.children).indexOf(row);
      if (idx >= 0 && idx !== winState._pickerSelected) {
        winState._pickerSelected = idx;
        this._renderPickerResults(winState);
      }
    };
    const container = results;
    container.addEventListener('mousemove', onMouseMove);

    winState._pickerCleanup = () => {
      try { input.removeEventListener('input', onInput); } catch (_) {}
      try { container.removeEventListener('mousemove', onMouseMove); } catch (_) {}
      clearTimeout(winState._pickerYTimer);
    };

    setTimeout(() => { try { input.focus(); } catch (_) {} }, 30);

    // ── Load items ──────────────────────────────────────────────────────────
    try {
      if (scope === 'tabs') {
        const tabs = [];
        try {
          const allTabs = win.Zotero_Tabs?._tabs || win.Zotero_Tabs?.tabs || [];
          for (const tab of allTabs) {
            if (!tab?.id) continue;
            const title = tab.title || tab.label || 'Untitled';
            tabs.push({ id: tab.id, title, searchStr: String(title).toLowerCase(), isTab: true });
          }
        } catch (_) {}
        winState._pickerItems = tabs;
        winState._pickerScope = 'tabs';
        this._filterAndRenderPicker(winState, '');
        return;
      }

      const libID = Zotero.Libraries.userLibraryID;
      let items;
      if (scope === 'collection') {
        const cv   = win.ZoteroPane.collectionsView;
        const coll = cv?.getSelectedCollection?.();
        // getChildItems is synchronous; getAll is async — must await
        items = coll ? Array.from(coll.getChildItems(false, false) || [])
                     : Array.from((await Zotero.Items.getAll(libID, true, false)) || []);
      } else {
        // onlyTopLevel=true avoids duplicates from child items; deleted=false
        items = Array.from((await Zotero.Items.getAll(libID, true, false)) || []);
      }
      items = items.filter(item => !item.isAttachment());

      winState._pickerItems = items.map(item => {
        const citekey  = Zotero.BetterBibTeX?.KeyManager?.get(item.id)?.citationKey || '';
        const title    = item.getField('title') || '';
        const year     = item.getField('year')  || '';
        const creators = item.getCreators?.() || [];
        const author   = creators.length > 0
          ? creators.map(c => c.lastName || c.name || '').filter(Boolean).join(' ')
          : '';

        // Fallback text for items without a title (notes, annotations)
        let extraText = '';
        const _stripHtml = (html) => (html || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/\s+/g, ' ')
          .trim();

        // Annotation items: use the highlighted text
        if (item.isAnnotation?.()) {
          try {
            extraText = item.getField('annotationText') || '';
          } catch (_) {}
          if (!extraText) {
            try {
              extraText = item.getField('annotationComment') || '';
            } catch (_) {}
          }
        }

        // Note items: use the actual note HTML content
        if (!extraText && item.isNote?.()) {
          try {
            extraText = _stripHtml(item.getNote());
          } catch (_) {}
        }

        // Regular items without a title: look at child notes
        if (!extraText && !title && item.getNotes) {
          const childNoteIDs = item.getNotes();
          for (const noteID of childNoteIDs) {
            const noteItem = Zotero.Items.get(noteID);
            if (noteItem) {
              if (noteItem.isAnnotation?.()) {
                try {
                  extraText = noteItem.getField('annotationText') || '';
                } catch (_) {}
                if (!extraText) {
                  try {
                    extraText = noteItem.getField('annotationComment') || '';
                  } catch (_) {}
                }
              } else if (noteItem.isNote?.()) {
                try {
                  extraText = _stripHtml(noteItem.getNote());
                } catch (_) {}
              }
              if (extraText) break;
            }
          }
        }

        return {
          id: item.id, citekey, title, year, author, extraText,
          searchStr: [citekey, title, author, year, extraText].join(' ').toLowerCase(),
        };
      }).filter(item => item.title || item.extraText);
      winState._pickerScope = scope;
    } catch (e) {
      (void 0);
      while (results.firstChild) results.removeChild(results.firstChild);
      const errEl = doc.createElementNS('http://www.w3.org/1999/xhtml', 'div');
      errEl.style.cssText = 'padding:12px;color:#f38ba8';
      errEl.textContent = 'Error loading items: ' + String(e).slice(0, 80);
      results.appendChild(errEl);
      return;
    }

    this._filterAndRenderPicker(winState, '');
  },

  /**
   * Score how well a single search term matches a single field.
   * Higher score = better match. Returns 0 if term doesn't match.
   */
  _scoreTermInField(term, field, weight) {
    const tLen = term.length;
    const fLen = field.length;

    if (tLen === 0 || fLen === 0) return 0;
    if (tLen > fLen) return 0;

    // Exact match of entire field
    if (field === term) return 10000 * weight;

    // Exact word match (term is a complete word in field)
    const wordMatch = new RegExp('(?:^|\\s|[-_])' + term + '(?:$|\\s|[-_])');
    if (wordMatch.test(field)) {
      return 5000 * weight;
    }

    // Substring match
    const subIdx = field.indexOf(term);
    if (subIdx >= 0) {
      let bonus = 0;
      if (subIdx === 0) bonus = 200;                 // Starts field
      else if (field[subIdx - 1] === ' ') bonus = 100; // Starts word

      return (2000 + bonus - subIdx * 0.3) * weight;
    }

    // Fuzzy match: each char of term must appear in order in field
    let idx = 0;
    let score = 0;
    let lastMatchIdx = -1;
    let consecutiveCount = 0;
    let firstMatchIdx = -1;

    for (let i = 0; i < tLen; i++) {
      const c = term[i];
      const found = field.indexOf(c, idx);

      if (found < 0) return 0; // Character not found — no match

      if (firstMatchIdx < 0) firstMatchIdx = found;

      // Word boundary bonus (start of field, after space, or after hyphen/underscore)
      if (found === 0 ||
          field[found - 1] === ' ' ||
          field[found - 1] === '-' ||
          field[found - 1] === '_') {
        score += 30;
      }

      // Consecutive character bonus
      if (lastMatchIdx >= 0 && found === lastMatchIdx + 1) {
        consecutiveCount++;
        score += consecutiveCount * 20;
      } else {
        consecutiveCount = 0;
        // Penalty for gap between matches
        if (lastMatchIdx >= 0) {
          score -= (found - lastMatchIdx - 1) * 3;
        }
      }

      idx = found + 1;
      lastMatchIdx = found;
    }

    // Start position bonus
    if (firstMatchIdx === 0) score += 100;
    else if (firstMatchIdx < 3) score += 50;
    else if (firstMatchIdx < 10) score += 20;

    // Completeness bonus (all chars matched)
    score += 50;

    // Length ratio bonus (longer term relative to field = more specific)
    score += (tLen / fLen) * 30;

    return Math.max(0, score) * weight;
  },

  /**
   * Score an item against all query terms.
   * All terms must match (AND logic). Returns 0 if any term fails.
   */
  _scoreItem(item, terms) {
    const weights = {
      title:   1.0,
      author:  0.8,
      citekey: 0.7,
      year:    0.5,
      extra:   0.3
    };

    const fields = {
      title:   (item.title    || '').toLowerCase(),
      author:  (item.author   || '').toLowerCase(),
      citekey: (item.citekey  || '').toLowerCase(),
      year:    String(item.year || '').toLowerCase(),
      extra:   (item.extraText || '').toLowerCase()
    };

    let totalScore = 0;

    for (const term of terms) {
      let termBestScore = 0;

      for (const [fieldName, fieldValue] of Object.entries(fields)) {
        if (!fieldValue) continue;
        const score = this._scoreTermInField(term, fieldValue, weights[fieldName]);
        if (score > termBestScore) termBestScore = score;
      }

      if (termBestScore === 0) return 0; // Term didn't match any field
      totalScore += termBestScore;
    }

    return totalScore;
  },

  _filterAndRenderPicker(winState, query) {
    const raw = query.toLowerCase().trim();

    if (!raw) {
      winState._pickerFiltered = winState._pickerItems.slice(0, 100);
      this._renderPickerResults(winState);
      return;
    }

    // Split query into terms (multi-word AND search)
    const terms = raw.split(/\s+/).filter(t => t.length > 0);
    if (terms.length === 0) {
      winState._pickerFiltered = winState._pickerItems.slice(0, 100);
      this._renderPickerResults(winState);
      return;
    }

    // Score all items and keep matches
    const scored = [];
    for (const item of winState._pickerItems) {
      const score = this._scoreItem(item, terms);
      if (score > 0) {
        scored.push({ item, score });
      }
    }

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);

    // Take top 100
    winState._pickerFiltered = scored.slice(0, 100).map(s => s.item);
    this._renderPickerResults(winState);
  },

  _onPickerKeyDown(e, win, winState) {
    const k = e.key;
    const maxIdx = Math.max(0, (winState._pickerFiltered.length || 1) - 1);

    // ── Escape: mode toggle or close ──
    if (k === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      clearTimeout(winState._pickerYTimer);
      winState._pickerLastKey = null;
      if (winState.pickerMode === 'insert') {
        winState.pickerMode = 'normal';
        try { winState._pickerInput.blur(); } catch (_) {}
        this._updatePickerHintBar(winState);
      } else {
        this._closeFuzzyPicker(win, winState);
      }
      return;
    }

    // ── INSERT mode ──
    if (winState.pickerMode === 'insert') {
      if (k === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        clearTimeout(winState._pickerYTimer);
        winState._pickerLastKey = null;
        this._pickerSelectItem(win, winState);
        return;
      }
      if (k === 'ArrowDown' || (e.ctrlKey && (k === 'n' || k === 'j'))) {
        e.preventDefault(); e.stopPropagation();
        clearTimeout(winState._pickerYTimer);
        winState._pickerLastKey = null;
        winState._pickerSelected = Math.min(winState._pickerSelected + 1, maxIdx);
        this._renderPickerResults(winState);
        return;
      }
      if (k === 'ArrowUp' || (e.ctrlKey && (k === 'p' || k === 'k'))) {
        e.preventDefault(); e.stopPropagation();
        clearTimeout(winState._pickerYTimer);
        winState._pickerLastKey = null;
        winState._pickerSelected = Math.max(winState._pickerSelected - 1, 0);
        this._renderPickerResults(winState);
        return;
      }
      // Let all other keys type into the input (stopPropagation so Zotero
      // doesn't intercept them).
      e.stopPropagation();
      winState._pickerLastKey = null;
      clearTimeout(winState._pickerYTimer);
      return;
    }

    // ── NORMAL mode ──
    if (k === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      clearTimeout(winState._pickerYTimer);
      winState._pickerLastKey = null;
      this._pickerSelectItem(win, winState);
      return;
    }
    if (k === 'j') {
      e.preventDefault(); e.stopPropagation();
      clearTimeout(winState._pickerYTimer);
      winState._pickerLastKey = null;
      winState._pickerSelected = Math.min(winState._pickerSelected + 1, maxIdx);
      this._renderPickerResults(winState);
      return;
    }
    if (k === 'k') {
      e.preventDefault(); e.stopPropagation();
      clearTimeout(winState._pickerYTimer);
      winState._pickerLastKey = null;
      winState._pickerSelected = Math.max(winState._pickerSelected - 1, 0);
      this._renderPickerResults(winState);
      return;
    }
    // y = yank full citation; yy = yank citekey only (not in tab picker)
    if (k === 'y' && winState._pickerScope !== 'tabs') {
      e.preventDefault(); e.stopPropagation();
      if (winState._pickerLastKey === 'y') {
        clearTimeout(winState._pickerYTimer);
        winState._pickerLastKey = null;
        this._pickerYankCitekey(win, winState);
      } else {
        winState._pickerLastKey = 'y';
        clearTimeout(winState._pickerYTimer);
        winState._pickerYTimer = setTimeout(() => {
          winState._pickerLastKey = null;
          this._pickerYankCitation(win, winState);
        }, 400);
      }
      return;
    }
    if (k === 'i') {
      e.preventDefault(); e.stopPropagation();
      clearTimeout(winState._pickerYTimer);
      winState._pickerLastKey = null;
      winState.pickerMode = 'insert';
      try { winState._pickerInput.focus(); } catch (_) {}
      this._updatePickerHintBar(winState);
      return;
    }
    // Ignore all other keys in normal mode
    e.preventDefault(); e.stopPropagation();
    winState._pickerLastKey = null;
    clearTimeout(winState._pickerYTimer);
  },

  _updatePickerHintBar(winState) {
    const bar = winState._pickerHintBar;
    if (!bar) return;
    const isTabs = winState._pickerScope === 'tabs';
    if (winState.pickerMode === 'insert') {
      bar.textContent = 'Ctrl+j/k navigate  ·  Enter select  ·  Esc normal mode';
    } else if (isTabs) {
      bar.textContent = 'j/k navigate  ·  Enter jump  ·  i insert  ·  Esc close';
    } else {
      bar.textContent = 'j/k navigate  ·  Enter select  ·  y/yy yank  ·  i insert  ·  Esc close';
    }
  },

  _pickerYankCitation(win, winState) {
    const item = (winState._pickerFiltered || [])[winState._pickerSelected];
    if (!item) return;

    const zoteroItem = Zotero.Items.get(item.id);
    let text = zoteroItem ? this._quickCopy([zoteroItem]) : null;

    if (!text) {
      // Fallback to manual format
      const display = item.title || (item.extraText ? item.extraText.slice(0, 80) : '');
      const parts = [];
      if (item.citekey) parts.push('@' + item.citekey);
      if (display)      parts.push(display);
      const meta = [item.author, item.year].filter(Boolean).join(', ');
      if (meta) parts.push('(' + meta + ')');
      text = parts.join('  ');
    }

    try {
      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper)
        .copyString(text);
      const status = text.length > 60 ? text.slice(0, 60) + '…' : text;
      this._mainShowStatus(win, '✓ ' + status);
    } catch (e) {
      (void 0);
    }
    this._closeFuzzyPicker(win, winState);
  },

  _renderPickerResults(winState) {
    const container = winState._pickerResults;
    if (!container) return;
    const items    = winState._pickerFiltered || [];
    const selected = winState._pickerSelected;
    const doc = container.ownerDocument;
    const H   = 'http://www.w3.org/1999/xhtml';
    const h   = (tag) => doc.createElementNS(H, tag);

    while (container.firstChild) container.removeChild(container.firstChild);

    if (items.length === 0) {
      const noEl = h('div');
      noEl.style.cssText = 'padding:12px;color:#6c7086';
      noEl.textContent = 'No results';
      container.appendChild(noEl);
      return;
    }

    const frag = doc.createDocumentFragment();
    const win  = winState._pickerWin;

    items.forEach((item, i) => {
      const row = h('div');
      const isSel = i === selected;
      row.style.cssText =
        'padding:6px 12px;cursor:pointer;border-left:3px solid ' +
        (isSel ? '#89b4fa;background:#313244;' : 'transparent;');

      const line1 = h('div');
      const mainText = item.title || (item.extraText ? item.extraText.slice(0, 120) + (item.extraText.length > 120 ? '…' : '') : '');
      const titleSpan = h('span');
      titleSpan.style.cssText = 'color:#cdd6f4;font-weight:bold;';
      titleSpan.textContent   = mainText || '(empty)';
      line1.appendChild(titleSpan);

      if (item.extraText && !item.title) {
        const badge = h('span');
        badge.style.cssText = 'color:#a6e3a1;font-size:10px;margin-left:6px;text-transform:uppercase;';
        badge.textContent = 'note';
        line1.appendChild(badge);
      }

      if (item.citekey) {
        const cite = h('span');
        cite.style.cssText = 'color:#89b4fa;font-size:11px;margin-left:8px;';
        cite.textContent = '@' + item.citekey;
        line1.appendChild(cite);
      }

      const meta = h('div');
      meta.style.cssText = 'color:#6c7086;font-size:11px;margin-top:1px;padding-left:2px;';
      meta.textContent   = [item.author, item.year].filter(Boolean).join(', ');

      row.appendChild(line1);
      row.appendChild(meta);
      frag.appendChild(row);

      row.addEventListener('click', () => {
        winState._pickerSelected = i;
        this._pickerSelectItem(win, winState);
      });
    });

    container.appendChild(frag);

    // Scroll selected row into view
    if (container.children[selected]) {
      container.children[selected].scrollIntoView({ block: 'nearest' });
    }
  },

  _pickerSelectItem(win, winState) {
    const item = (winState._pickerFiltered || [])[winState._pickerSelected];
    if (!item) return;
    if (item.isTab) {
      try {
        win.Zotero_Tabs?.select(item.id);
        (void 0);
      } catch (e) {
        (void 0);
      }
      this._closeFuzzyPicker(win, winState);
      return;
    }
    try {
      win.ZoteroPane.selectItem(item.id);
      (void 0);
    } catch (e) {
      (void 0);
    }
    this._closeFuzzyPicker(win, winState);
  },

  _pickerYankCitekey(win, winState) {
    const item = (winState._pickerFiltered || [])[winState._pickerSelected];
    if (!item) return;
    if (!item.citekey) {
      this._mainShowStatus(win, '✗ No citekey');
      this._closeFuzzyPicker(win, winState);
      return;
    }
    try {
      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper)
        .copyString(item.citekey);
      this._mainShowStatus(win, '✓ @' + item.citekey);
    } catch (e) {
      (void 0);
    }
    this._closeFuzzyPicker(win, winState);
  },

  _closeFuzzyPicker(win, winState) {
    if (!winState || !winState.pickerOpen) return;
    winState.pickerOpen = false;
    try { winState._pickerCleanup?.(); } catch (_) {}
    try {
      const ov = winState._pickerOverlay;
      if (ov?.parentNode) ov.parentNode.removeChild(ov);
    } catch (_) {}
    winState._pickerOverlay  = null;
    winState._pickerInput    = null;
    winState._pickerResults  = null;
    winState._pickerFiltered = [];
    winState._pickerCleanup  = null;
    winState._pickerLastKey  = null;
    winState.pickerMode      = 'insert';
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // Outline Explorer overlay (ported from zotero-vim-plus)
  // ═══════════════════════════════════════════════════════════════════════════

  _onReaderOutlineExplorerKeyDown(event, reader, state, pdfWin) {
    const keyStr = this._keyString(event);
    if (!keyStr) return false;
    if (keyStr === 'g') {
      event.preventDefault(); event.stopPropagation();
      if (state._outlineExplorerCmdBuffer === 'g') {
        this._jumpReaderOutlineBoundary(state, false);
        state._outlineExplorerCmdBuffer = '';
      } else {
        state._outlineExplorerCmdBuffer = 'g';
        setTimeout(() => { state._outlineExplorerCmdBuffer = ''; }, 700);
      }
      return true;
    }
    if (keyStr === 'G') {
      event.preventDefault(); event.stopPropagation();
      this._jumpReaderOutlineBoundary(state, true);
      return true;
    }
    if (keyStr === 'ctrl+d') {
      event.preventDefault(); event.stopPropagation();
      this._moveReaderOutlineExplorer(state, +1, this._readerOutlineFastStep(state));
      return true;
    }
    if (keyStr === 'ctrl+u') {
      event.preventDefault(); event.stopPropagation();
      this._moveReaderOutlineExplorer(state, -1, this._readerOutlineFastStep(state));
      return true;
    }
    if (keyStr === 'R') {
      event.preventDefault(); event.stopPropagation();
      this._setReaderOutlineAllExpanded(state, true);
      return true;
    }
    if (keyStr === 'M') {
      event.preventDefault(); event.stopPropagation();
      this._setReaderOutlineAllExpanded(state, false);
      return true;
    }
    const hintKey = this._readerOutlineExplorerHintKey(event);
    if (hintKey) {
      event.preventDefault(); event.stopPropagation();
      this._handleReaderOutlineExplorerHint(state, hintKey);
      return true;
    }
    switch (keyStr) {
      case 'j':
        event.preventDefault(); event.stopPropagation();
        this._moveReaderOutlineExplorer(state, +1, 1);
        return true;
      case 'k':
        event.preventDefault(); event.stopPropagation();
        this._moveReaderOutlineExplorer(state, -1, 1);
        return true;
      case 'l':
        event.preventDefault(); event.stopPropagation();
        this._toggleReaderOutlineExplorerNode(state, true);
        return true;
      case 'h':
        event.preventDefault(); event.stopPropagation();
        this._toggleReaderOutlineExplorerNode(state, false);
        return true;
      case 'enter':
      case 'return':
        event.preventDefault(); event.stopPropagation();
        this._activateReaderOutlineExplorer(state, reader, pdfWin);
        return true;
      case 'escape':
        event.preventDefault(); event.stopPropagation();
        this._closeReaderOutlineExplorer(state, pdfWin);
        return true;
      default:
        return false;
    }
  },

  _toggleReaderOutlineExplorer(state, reader, pdfWin) {
    if (state.outlineExplorerOpen) {
      this._closeReaderOutlineExplorer(state, pdfWin);
      return;
    }
    this._openReaderOutlineExplorer(state, reader, pdfWin);
  },

  async _openReaderOutlineExplorer(state, reader, pdfWin) {
    if (state.outlineExplorerOpen) return;
    state.outlineExplorerOpen = true;
    this._createReaderOutlineExplorer(state, pdfWin);
    this._renderReaderOutlineExplorer(state);
    try { state._outlineExplorerOverlay?.focus?.(); } catch (_) {}
    await this._loadReaderOutlineExplorer(state, reader, pdfWin);
  },

  _closeReaderOutlineExplorer(state, pdfWin) {
    state.outlineExplorerOpen = false;
    state.outlineExplorerLoading = false;
    state.outlineExplorerHintBuffer = '';
    clearTimeout(state._outlineExplorerHintTimer);
    state._outlineExplorerHintTimer = null;
    try {
      const overlay = state._outlineExplorerOverlay;
      if (overlay?.parentNode) overlay.parentNode.removeChild(overlay);
    } catch (_) {}
    state._outlineExplorerOverlay = null;
    state._outlineExplorerList = null;
    state._outlineExplorerStatus = null;
    state.outlineExplorerVisible = [];
    state.outlineExplorerSelected = 0;
    if (pdfWin) setTimeout(() => { try { pdfWin.focus(); } catch (_) {} }, 30);
  },

  _createReaderOutlineExplorer(state, pdfWin) {
    const doc = pdfWin.document;
    const H = 'http://www.w3.org/1999/xhtml';
    const h = (tag) => doc.createElementNS(H, tag);
    const overlay = h('div');
    overlay.id = 'zv-outline-explorer';
    overlay.tabIndex = -1;
    overlay.style.cssText =
      'position:fixed;top:0;left:0;bottom:0;width:320px;z-index:99998;' +
      'background:rgba(24,24,37,0.96);color:#cdd6f4;border-right:1px solid #313244;' +
      'display:flex;flex-direction:column;box-shadow:12px 0 40px rgba(0,0,0,0.35);font:13px/1.35 monospace;';
    const header = h('div');
    header.style.cssText = 'padding:12px 14px;border-bottom:1px solid #313244;font-weight:bold;letter-spacing:0.04em;';
    header.textContent = 'Outline Explorer';
    const list = h('div');
    list.style.cssText = 'flex:1;overflow:auto;padding:8px 0;';
    const status = h('div');
    status.style.cssText = 'padding:6px 12px;border-top:1px solid #313244;color:#6c7086;font-size:11px;';
    status.textContent = 'j/k move · Ctrl+d/u fast · gg/G top/bottom · R/M expand/collapse all · Enter jump';
    overlay.appendChild(header);
    overlay.appendChild(list);
    overlay.appendChild(status);
    (doc.body || doc.documentElement).appendChild(overlay);
    state._outlineExplorerOverlay = overlay;
    state._outlineExplorerList = list;
    state._outlineExplorerStatus = status;
  },

  async _loadReaderOutlineExplorer(state, reader, pdfWin) {
    state.outlineExplorerLoading = true;
    this._renderReaderOutlineExplorer(state);
    try {
      if (!state.outlineExplorerTree) {
        state.outlineExplorerTree = await this._fetchReaderOutlineTree(reader, pdfWin);
      }
      this._refreshReaderOutlineExplorer(state);
      this._selectCurrentReaderOutlineEntry(state, pdfWin);
      if (!state.outlineExplorerVisible.length) {
        this._setReaderOutlineExplorerStatus(state, 'No outline available');
      }
    } catch (e) {
      (void 0);
      state.outlineExplorerTree = [];
      this._refreshReaderOutlineExplorer(state);
      this._setReaderOutlineExplorerStatus(state, 'Error loading outline');
    }
    state.outlineExplorerLoading = false;
    this._renderReaderOutlineExplorer(state);
  },

  async _fetchReaderOutlineTree(reader, pdfWin) {
    const app = pdfWin.PDFViewerApplication || reader?._internalReader?._primaryView?._iframeWindow?.PDFViewerApplication;
    const pdfDoc = app?.pdfDocument;
    let outline = null;
    if (typeof pdfDoc?.getOutline === 'function') outline = await pdfDoc.getOutline();
    if (!outline?.length) outline = this._readReaderOutlineFromDom(reader, pdfWin);
    if (!outline?.length) return [];
    let nextID = 0;
    const build = async (nodes, depth = 0, parentID = null) => Promise.all(nodes.map(async (node) => {
      const item = {
        id: 'outline-' + (++nextID),
        parentID,
        depth,
        title: String(node.title || node.label || '(untitled)').replace(/\s+/g, ' ').trim() || '(untitled)',
        dest: node.dest ?? null,
        url: node.url ?? null,
        pageIndex: typeof node.pageIndex === 'number' ? node.pageIndex : null,
        expanded: depth === 0,
        children: [],
        hint: '',
      };
      item.pageIndex = await this._resolveReaderOutlinePageIndex(item, item.dest, pdfDoc);
      item.children = await build(node.items || node.children || [], depth + 1, item.id);
      return item;
    }));
    return build(outline, 0);
  },

  _readReaderOutlineAnchors(reader, pdfWin) {
    try {
      const doc = reader?._iframeWindow?.document;
      const root = doc?.querySelector('#outlineView') || doc?.querySelector('[role="tree"], .outline, .outlineView');
      if (!root) return [];
      return Array.from(root.querySelectorAll('a')).filter(el => el.textContent?.trim()).map(el => {
        const href = el.getAttribute('href') || '';
        const hash = href.replace(/^[^#]*#?/, '');
        const pageNumber = parseInt(el.dataset?.pageNumber || '', 10);
        const hashMatch = hash.match(/(?:^|[&?#])page=(\d+)/i);
        const hashPage = hashMatch ? parseInt(hashMatch[1], 10) : NaN;
        return {
          title: el.textContent.trim().replace(/\s+/g, ' '),
          url: href || null,
          pageIndex: Number.isFinite(pageNumber) ? pageNumber - 1 : (Number.isFinite(hashPage) && hashPage > 0 ? hashPage - 1 : null),
        };
      });
    } catch (_) { return []; }
  },

  _flattenReaderOutlineTree(nodes) {
    const flat = [];
    const visit = (node) => { flat.push(node); for (const child of node.children || []) visit(child); };
    for (const node of nodes || []) visit(node);
    return flat;
  },

  _readReaderOutlineFromDom(reader, pdfWin) {
    return this._readReaderOutlineAnchors(reader, pdfWin).map(a => ({
      title: a.title,
      url: a.url,
      pageIndex: a.pageIndex,
      items: [],
    }));
  },

  _refreshReaderOutlineExplorer(state) {
    const visible = [];
    const visit = (node) => {
      visible.push(node);
      if (node.expanded) for (const child of node.children || []) visit(child);
    };
    for (const node of state.outlineExplorerTree || []) visit(node);
    state.outlineExplorerVisible = visible;
    if (!visible.length) { state.outlineExplorerSelected = 0; return; }
    const hints = this._buildReaderOutlineExplorerHints(visible.length);
    visible.forEach((item, idx) => { item.hint = hints[idx] || ''; });
    state.outlineExplorerSelected = Math.max(0, Math.min(state.outlineExplorerSelected, visible.length - 1));
  },

  _renderReaderOutlineExplorer(state) {
    const list = state._outlineExplorerList;
    if (!list) return;
    const doc = list.ownerDocument;
    const H = 'http://www.w3.org/1999/xhtml';
    const h = (tag) => doc.createElementNS(H, tag);
    while (list.firstChild) list.removeChild(list.firstChild);
    if (state.outlineExplorerLoading) {
      const loading = h('div');
      loading.style.cssText = 'padding:12px 14px;color:#6c7086;';
      loading.textContent = 'Loading outline…';
      list.appendChild(loading);
      return;
    }
    const items = state.outlineExplorerVisible || [];
    if (!items.length) {
      const empty = h('div');
      empty.style.cssText = 'padding:12px 14px;color:#6c7086;';
      empty.textContent = 'No outline available';
      list.appendChild(empty);
      return;
    }
    const frag = doc.createDocumentFragment();
    items.forEach((item, idx) => {
      const row = h('div');
      const hasChildren = !!item.children?.length;
      const isSel = idx === state.outlineExplorerSelected;
      row.style.cssText =
        'display:flex;align-items:center;gap:8px;padding:6px 12px 6px ' + (12 + item.depth * 16) + 'px;' +
        'cursor:pointer;border-left:3px solid ' + (isSel ? '#89b4fa' : 'transparent') + ';' +
        'background:' + (isSel ? '#313244' : 'transparent') + ';';
      const twisty = h('span');
      twisty.style.cssText = 'display:inline-block;width:10px;color:#89b4fa;flex:0 0 10px;';
      twisty.textContent = hasChildren ? (item.expanded ? '▾' : '▸') : '·';
      const hint = h('span');
      hint.style.cssText = 'display:inline-block;min-width:22px;color:#f9e2af;flex:0 0 auto;font-weight:bold;';
      hint.textContent = item.hint || '';
      const title = h('span');
      title.style.cssText = 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      title.textContent = item.title;
      row.appendChild(hint);
      row.appendChild(twisty);
      row.appendChild(title);
      row.addEventListener('click', () => { state.outlineExplorerSelected = idx; this._renderReaderOutlineExplorer(state); });
      row.addEventListener('dblclick', () => { state.outlineExplorerSelected = idx; this._activateReaderOutlineExplorer(state, state.reader, state.pdfWin); });
      frag.appendChild(row);
    });
    list.appendChild(frag);
    const selRow = list.children[state.outlineExplorerSelected];
    if (selRow) selRow.scrollIntoView({ block: 'nearest' });
  },

  _moveReaderOutlineExplorer(state, dir, amount = 1) {
    const items = state.outlineExplorerVisible || [];
    if (!items.length) return;
    state.outlineExplorerHintBuffer = '';
    clearTimeout(state._outlineExplorerHintTimer);
    state._outlineExplorerHintTimer = null;
    state.outlineExplorerSelected = Math.max(0, Math.min(items.length - 1, state.outlineExplorerSelected + dir * amount));
    this._renderReaderOutlineExplorer(state);
  },

  _toggleReaderOutlineExplorerNode(state, expand) {
    const entry = (state.outlineExplorerVisible || [])[state.outlineExplorerSelected];
    if (!entry) return;
    state.outlineExplorerHintBuffer = '';
    clearTimeout(state._outlineExplorerHintTimer);
    state._outlineExplorerHintTimer = null;
    if (expand) {
      if (entry.children?.length) entry.expanded = true;
    } else {
      if (entry.expanded && entry.children?.length) {
        entry.expanded = false;
      } else if (entry.parentID !== null) {
        const flat = this._flattenReaderOutlineTree(state.outlineExplorerTree);
        const parent = flat.find(n => n.id === entry.parentID);
        if (parent) {
          const idx = state.outlineExplorerVisible.findIndex(it => it.id === parent.id);
          if (idx >= 0) state.outlineExplorerSelected = idx;
        }
      }
    }
    this._refreshReaderOutlineExplorer(state);
    this._renderReaderOutlineExplorer(state);
  },

  async _activateReaderOutlineExplorer(state, reader, pdfWin) {
    const entry = (state.outlineExplorerVisible || [])[state.outlineExplorerSelected];
    if (!entry) return;
    state.outlineExplorerHintBuffer = '';
    clearTimeout(state._outlineExplorerHintTimer);
    state._outlineExplorerHintTimer = null;
    const ok = await this._goToReaderOutlineEntry(reader, pdfWin, entry);
    if (!ok) {
      this._setReaderOutlineExplorerStatus(state, 'Jump failed');
      return;
    }
    this._closeReaderOutlineExplorer(state, pdfWin);
    this._setMode(state, 'normal');
  },

  async _goToReaderOutlineEntry(reader, pdfWin, entry) {
    try {
      const app = pdfWin.PDFViewerApplication || reader?._internalReader?._primaryView?._iframeWindow?.PDFViewerApplication;
      const linkService = app?.pdfLinkService;
      if (entry.dest && linkService) {
        if (typeof linkService.goToDestination === 'function') { await linkService.goToDestination(entry.dest); return true; }
        if (typeof linkService.navigateTo === 'function') { await linkService.navigateTo(entry.dest); return true; }
      }
      if (entry.url && linkService?.setHash) {
        const hash = String(entry.url).replace(/^[^#]*#?/, '');
        if (hash) { linkService.setHash(hash); return true; }
      }
      if (typeof entry.pageIndex === 'number') {
        const readerWin = reader?._iframeWindow || pdfWin;
        reader?._internalReader?.navigate?.(Components.utils.cloneInto({ pageIndex: entry.pageIndex }, readerWin));
        return true;
      }
    } catch (e) {
      (void 0);
    }
    return false;
  },

  async _resolveReaderOutlinePageIndex(entry, dest, pdfDoc) {
    if (typeof entry?.pageIndex === 'number') return entry.pageIndex;
    try {
      const raw = String(entry?.url || '');
      const hash = raw.replace(/^[^#]*#?/, '');
      const pageMatch = hash.match(/(?:^|[&?])page=(\d+)/i);
      if (pageMatch) { const n = parseInt(pageMatch[1], 10); if (n > 0) return n - 1; }
    } catch (_) {}
    try {
      if (Array.isArray(dest) && dest.length > 0) {
        const first = dest[0];
        if (typeof first === 'number' && Number.isFinite(first)) return first;
        if (first && typeof pdfDoc?.getPageIndex === 'function') return await pdfDoc.getPageIndex(first);
      }
    } catch (_) {}
    return null;
  },

  _selectCurrentReaderOutlineEntry(state, pdfWin) {
    const items = state.outlineExplorerVisible || [];
    if (!items.length) return false;
    const currentPageIndex = Math.max(0, (pdfWin.PDFViewerApplication?.pdfViewer?.currentPageNumber || 1) - 1);
    let bestIdx = -1, bestPage = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const pageIndex = items[i].pageIndex;
      if (typeof pageIndex !== 'number') continue;
      if (pageIndex <= currentPageIndex && pageIndex >= bestPage) { bestPage = pageIndex; bestIdx = i; }
    }
    if (bestIdx < 0) bestIdx = 0;
    state.outlineExplorerSelected = bestIdx;
    this._renderReaderOutlineExplorer(state);
    return true;
  },

  _setReaderOutlineExplorerStatus(state, text) {
    if (state._outlineExplorerStatus) state._outlineExplorerStatus.textContent = text;
  },

  _readerOutlineExplorerHintAlphabet() {
    return 'asdfqwertyuiopzxcvbnm1234567890';
  },

  _buildReaderOutlineExplorerHints(count) {
    const alphabet = this._readerOutlineExplorerHintAlphabet();
    const base = alphabet.length;
    if (count <= base) return alphabet.slice(0, count).split('');
    const hints = [];
    for (let i = 0; i < count; i++) {
      hints.push(alphabet[Math.floor(i / base)] + alphabet[i % base]);
    }
    return hints;
  },

  _readerOutlineExplorerHintKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return '';
    const key = String(event.key || '').toLowerCase();
    return this._readerOutlineExplorerHintAlphabet().includes(key) ? key : '';
  },

  _handleReaderOutlineExplorerHint(state, key) {
    const items = state.outlineExplorerVisible || [];
    if (!items.length) return;
    const nextBuffer = (state.outlineExplorerHintBuffer || '') + key;
    const matches = items.map((item, idx) => ({ item, idx })).filter(({ item }) => item.hint && item.hint.startsWith(nextBuffer));
    if (!matches.length) {
      state.outlineExplorerHintBuffer = '';
      this._setReaderOutlineExplorerStatus(state, 'Hint not found');
      return;
    }
    state.outlineExplorerHintBuffer = nextBuffer;
    clearTimeout(state._outlineExplorerHintTimer);
    state._outlineExplorerHintTimer = setTimeout(() => { state.outlineExplorerHintBuffer = ''; }, 1200);
    const exact = matches.find(({ item }) => item.hint === nextBuffer);
    if (exact) {
      state.outlineExplorerSelected = exact.idx;
      this._renderReaderOutlineExplorer(state);
      state.outlineExplorerHintBuffer = '';
      this._setReaderOutlineExplorerStatus(state, 'Selected ' + exact.item.hint + ' · Enter jump');
      return;
    }
    this._setReaderOutlineExplorerStatus(state, 'Hint: ' + nextBuffer);
  },

  _jumpReaderOutlineBoundary(state, toBottom) {
    const items = state.outlineExplorerVisible || [];
    if (!items.length) return;
    state.outlineExplorerHintBuffer = '';
    state.outlineExplorerSelected = toBottom ? items.length - 1 : 0;
    this._renderReaderOutlineExplorer(state);
    this._setReaderOutlineExplorerStatus(state, toBottom ? 'Bottom' : 'Top');
  },

  _readerOutlineFastStep(state) {
    const items = state.outlineExplorerVisible || [];
    return Math.max(5, Math.floor(items.length / 10) || 10);
  },

  _setReaderOutlineAllExpanded(state, expand) {
    const walk = (nodes) => {
      for (const node of nodes || []) {
        if (node.children?.length) node.expanded = !!expand;
        walk(node.children || []);
      }
    };
    walk(state.outlineExplorerTree || []);
    this._refreshReaderOutlineExplorer(state);
    state.outlineExplorerSelected = Math.max(0, Math.min(state.outlineExplorerSelected, (state.outlineExplorerVisible.length || 1) - 1));
    this._renderReaderOutlineExplorer(state);
    this._setReaderOutlineExplorerStatus(state, expand ? 'Expanded all' : 'Collapsed all');
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // Custom annotation comment overlay (ported from zotero-vim-plus)
  // ═══════════════════════════════════════════════════════════════════════════

  async _openAnnotationCommentOverlay(state, reader, key) {
    Zotero.debug(`[ZoteroVim] _openAnnotationCommentOverlay called for key=${key}`);
    state._commentAnnotationKey = key;
    this._createAnnotationCommentOverlay(state, reader);
    const item = await this._getSelectedAnnotationItem(reader, key);
    let text = '';
    try { text = item?.annotationComment || ''; } catch (_) {}
    if (state._commentOverlayInput) state._commentOverlayInput.value = text;
    state._insertSessionID = (state._insertSessionID || 0) + 1;
    this._startReaderInsertWatchdog(state, reader);
    this._setMode(state, 'insert');
  },

  _createAnnotationCommentOverlay(state, reader) {
    Zotero.debug(`[ZoteroVim] _createAnnotationCommentOverlay called`);
    // Create the overlay inside the *inner* PDF iframe document so that
    // keyboard focus and our window-level keydown listener are in the same
    // document — otherwise keystrokes never reach the overlay.
    // Always get the fresh reference from the reader to avoid stale cached references
    const pdfWin = reader?._internalReader?._primaryView?._iframeWindow || state.pdfWin;
    const doc = pdfWin?.document;
    if (!doc || !pdfWin) {
      Zotero.debug(`[ZoteroVim] _createAnnotationCommentOverlay: no doc or pdfWin`);
      return;
    }
    Zotero.debug(`[ZoteroVim] using pdfWin: ${pdfWin.location?.href || 'unknown'}`);
    this._cancelAnnotationCommentOverlay(state);
    const H = 'http://www.w3.org/1999/xhtml';
    const h = (tag) => doc.createElementNS(H, tag);
    const overlay = h('div');
    overlay.id = 'zv-comment-overlay';
    overlay.style.cssText =
      'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;' +
      'background:rgba(0,0,0,0.55);display:flex;justify-content:center;align-items:center;';
    const wrap = h('div');
    wrap.style.cssText =
      'width:min(760px,90vw);height:min(320px,50vh);background:#1e1e2e;' +
      'border:1px solid #313244;border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,0.5);' +
      'display:flex;flex-direction:column;overflow:hidden;font:14px/1.45 sans-serif;';
    const title = h('div');
    title.style.cssText = 'padding:10px 14px;background:#313244;color:#cdd6f4;font-weight:bold;';
    title.textContent = 'Annotation comment';
    const sub = h('div');
    sub.id = 'zv-comment-overlay-sub';
    sub.style.cssText = 'padding:6px 14px;color:#6c7086;font-size:12px;';
    sub.textContent = 'Esc to save · Ctrl+Enter to save and close';
    const textarea = h('textarea');
    textarea.id = 'zv-comment-overlay-input';
    textarea.style.cssText =
      'flex:1;resize:none;border:none;outline:none;padding:12px 14px;' +
      'background:#181825;color:#cdd6f4;font:14px/1.45 monospace;';
    textarea.placeholder = 'Type comment…';
    // Make text selection visible inside the overlay textarea.
    if (!doc.getElementById('zv-comment-overlay-style')) {
      const style = h('style');
      style.id = 'zv-comment-overlay-style';
      style.textContent =
        '#zv-comment-overlay-input::selection,' +
        '#zv-comment-overlay-input::-moz-selection {' +
        '  background: rgba(88, 166, 255, 0.85) !important;' +
        '  color: #ffffff !important;' +
        '}';
      (doc.head || doc.documentElement).appendChild(style);
    }
    const footer = h('div');
    footer.style.cssText = 'padding:8px 14px;background:#181825;color:#6c7086;font-size:11px;border-top:1px solid #313244;';
    footer.textContent = 'Plain text saved to Zotero annotation comment';
    wrap.appendChild(title);
    wrap.appendChild(sub);
    wrap.appendChild(textarea);
    wrap.appendChild(footer);
    overlay.appendChild(wrap);
    (doc.body || doc.documentElement).appendChild(overlay);
    state._commentOverlayWrap = overlay;
    state._commentOverlayInput = textarea;
    // Use Zotero global for cross-plugin communication (avoids window wrapper issues)
    Zotero._zvCommentOverlayInput = textarea;
    Zotero._zvCommentOverlayDoc = doc;
    textarea.focus();
    Zotero.debug(`[ZoteroVim] overlay created and focused, textarea id=${textarea.id}, tagName=${textarea.tagName}, namespaceURI=${textarea.namespaceURI}`);
    Zotero.debug(`[ZoteroVim] set Zotero._zvCommentOverlayInput and Zotero._zvCommentOverlayDoc`);

    // Notify omnisearch (and any other plugin) that a comment input is ready
    const notifyOverlayCreated = () => {
      try {
        // Use the iframe's own CustomEvent constructor if available, otherwise fall back to createEvent
        const CE = pdfWin.CustomEvent || (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
        const dispatchEvent = (target) => {
          if (CE) {
            target.dispatchEvent(new CE('zotero-vim-overlay-created', {
              bubbles: true,
              cancelable: false,
              detail: { textarea: textarea }
            }));
          } else {
            const evt = doc.createEvent('CustomEvent');
            evt.initCustomEvent('zotero-vim-overlay-created', true, false, { textarea: textarea });
            target.dispatchEvent(evt);
          }
        };
        dispatchEvent(textarea);
        dispatchEvent(doc);
        Zotero.debug(`[ZoteroVim] dispatched zotero-vim-overlay-created event (CE=${CE ? 'available' : 'fallback'})`);
      } catch (e) {
        Zotero.debug(`[ZoteroVim] error dispatching event: ${e.message}`);
      }
    };

    notifyOverlayCreated();
    setTimeout(notifyOverlayCreated, 100);
    setTimeout(notifyOverlayCreated, 400);

    // NOTE: autosave removed — it caused massive Zotero debug-log spam
    // (SQL queries, sync uploads, Better BibTeX reactions) on every keystroke.
    // Comments are saved only on explicit close (Escape / Ctrl+Enter / click outside).

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        this._saveAndCloseAnnotationCommentOverlay(state);
        this._setMode(state, 'normal');
      }
    });
  },

  _cancelAnnotationCommentOverlay(state) {
    state._insertSessionID = (state._insertSessionID || 0) + 1;
    clearTimeout(state._commentAutosaveTimer);
    state._commentAutosaveTimer = null;
    try {
      // Clear Zotero global references
      Zotero._zvCommentOverlayInput = null;
      Zotero._zvCommentOverlayDoc = null;
      const ov = state._commentOverlayWrap;
      if (ov?.parentNode) ov.parentNode.removeChild(ov);
    } catch (_) {}
    state._commentOverlayWrap = null;
    state._commentOverlayInput = null;
    state._commentAnnotationKey = null;
  },

  async _saveAndCloseAnnotationCommentOverlay(state) {
    clearTimeout(state._commentAutosaveTimer);
    state._commentAutosaveTimer = null;
    state._insertSessionID = (state._insertSessionID || 0) + 1;
    let saved = false;
    try {
      saved = await this._saveCommentOverlayToAnnotation(state, state.reader);
    } catch (e) {
      this._showStatus(state, '✗ save error: ' + String(e).slice(0, 35), 3000);
    }
    try {
      // Clear Zotero global references
      Zotero._zvCommentOverlayInput = null;
      Zotero._zvCommentOverlayDoc = null;
      const ov = state._commentOverlayWrap;
      if (ov?.parentNode) ov.parentNode.removeChild(ov);
    } catch (_) {}
    state._commentOverlayWrap = null;
    state._commentOverlayInput = null;
    state._commentAnnotationKey = null;
    try { state.pdfWin?.focus?.(); } catch (_) {}
    if (saved) {
      this._showStatus(state, '✓ comment saved', 1500);
    }
  },

  async _saveCommentOverlayToAnnotation(state, reader) {
    const key = state._commentAnnotationKey || state.lastAnnotationKey;
    const textarea = state._commentOverlayInput;
    if (!key || !textarea) {
      this._showStatus(state, '✗ overlay: missing key', 3000);
      return false;
    }
    const item = await this._getSelectedAnnotationItem(reader, key);
    if (!item) {
      this._showStatus(state, '✗ annotation not found: ' + key, 3000);
      return false;
    }
    const text = textarea.value;
    try {
      item.annotationComment = text;
      await item.saveTx();
      this._showStatus(state, '✓ comment saved (' + text.length + ' chars)', 1500);
      return true;
    } catch (e) {
      this._showStatus(state, '✗ save failed: ' + String(e).slice(0, 40), 3000);
      return false;
    }
  },

  async _getSelectedAnnotationItem(reader, key) {
    try {
      if (!key) return null;

      // 1. key may be a numeric itemID
      if (/^\d+$/.test(String(key))) {
        const item = await Zotero.Items.getAsync(parseInt(key, 10));
        if (item?.isAnnotation?.()) return item;
      }

      // 2. Need the attachment's libraryID to look up by key
      if (!reader?.itemID) return null;
      const attachment = await Zotero.Items.getAsync(reader.itemID);
      if (!attachment) return null;

      // 3. Look up globally by library + key
      try {
        const item = Zotero.Items.getByLibraryAndKey(attachment.libraryID, key);
        if (item?.isAnnotation?.()) return item;
      } catch (_) {}

      // 4. Scan the attachment's child annotations
      try {
        const annotations = await attachment.getAnnotations();
        const matched = annotations.find(a => a.key === key);
        if (matched) return matched;
      } catch (_) {}
    } catch (e) {
      (void 0);
    }
    return null;
  },

  _startReaderInsertWatchdog(state, reader) {
    clearTimeout(state.insertWatchdog);
    const session = ++state._insertSessionID;
    const check = () => {
      if (session !== state._insertSessionID) return;
      if (!state._commentOverlayInput) return;
      // Only refocus if the overlay is still in the DOM and focus is genuinely
      // lost (not on the textarea or inside it).  Use a long interval to avoid
      // interfering with typing.
      const overlay = state._commentOverlayInput;
      if (!overlay.isConnected) return;
      const doc = overlay.ownerDocument;
      const active = doc?.activeElement;
      if (active !== overlay && !overlay.contains(active)) {
        try { overlay.focus(); } catch (_) {}
      }
      state.insertWatchdog = setTimeout(check, 2000);
    };
    state.insertWatchdog = setTimeout(check, 2000);
  },

  _handOverAnnotationInsert(state, reader, pdfWin) {
    const active = pdfWin.document?.activeElement;
    if (active && (active.tagName === 'TEXTAREA' || active.isContentEditable || active.tagName === 'INPUT')) {
      state._commentOverlayInput = active;
      state._commentAnnotationKey = state.lastAnnotationKey;
      this._setMode(state, 'insert');
      this._showStatus(state, '-- INSERT --  Esc to exit', 2000);
      this._startReaderInsertWatchdog(state, reader);
      return true;
    }
    return false;
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // Note Editor Vim mode (ported from zotero-vim-plus)
  // ═══════════════════════════════════════════════════════════════════════════

  _tryInjectNoteEditor(win) {
    try {
      const href = win.location?.href || '';
      const title = win.document?.title || '';
      const isEditor = href.includes('noteEditor') || href.includes('note-editor') ||
        /note/i.test(title) || win.document?.querySelector('.tox-tinymce, [contenteditable="true"]');
      if (!isEditor) return;
      this._injectNoteEditor(win);
    } catch (e) {
      (void 0);
    }
  },

  _injectNoteEditor(win) {
    if (win.__zoteroVimInjected) return;
    win.__zoteroVimInjected = true;
    const doc = win.document;
    const state = {
      mode: 'insert',  // start in insert so existing typing works until Escape
      keyBuffer: '',
      countBuffer: '',
      statusEl: null,
    };
    const _H = 'http://www.w3.org/1999/xhtml';
    const statusEl = doc.createElementNS(_H, 'div');
    statusEl.style.cssText =
      'position:fixed;bottom:8px;right:12px;z-index:2147483647;' +
      'font:bold 12px/1.4 monospace;color:#fff;background:rgba(0,0,0,0.65);' +
      'padding:2px 8px;border-radius:3px;pointer-events:none;display:none;user-select:none;';
    (doc.body || doc.documentElement).appendChild(statusEl);
    state.statusEl = statusEl;
    win.__zoteroVimState = state;

    const keyHandler = (e) => this._onNoteEditorKeyDown(e, win, state);
    doc.addEventListener('keydown', keyHandler, true);
    win.addEventListener('unload', () => {
      try { doc.removeEventListener('keydown', keyHandler, true); } catch (_) {}
    });
  },

  _onNoteEditorKeyDown(e, win, state) {
    if (e.metaKey || e.ctrlKey) return;  // let system/Accel shortcuts through
    const key = e.key;
    const active = win.document.activeElement;
    const editor = this._noteEditorGetEditorRoot(win);

    if (state.mode === 'insert') {
      if (key === 'Escape' && (active === editor || editor?.contains(active))) {
        e.preventDefault(); e.stopPropagation();
        state.mode = 'normal';
        state.keyBuffer = '';
        state.countBuffer = '';
        this._noteEditorShowStatus(state, '-- NORMAL --');
        return;
      }
      return;
    }

    if (state.mode !== 'normal') return;

    // In normal mode, intercept navigation commands.
    if (key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      state.keyBuffer = '';
      state.countBuffer = '';
      this._noteEditorShowStatus(state, '-- NORMAL --');
      return;
    }

    if (/^\d$/.test(key)) {
      if (key !== '0' || state.countBuffer) {
        e.preventDefault(); e.stopPropagation();
        state.countBuffer += key;
        this._noteEditorShowStatus(state, state.countBuffer);
        return;
      }
    }

    const count = Math.max(1, parseInt(state.countBuffer, 10) || 1);
    const keyStr = this._keyString(e) || key;

    // Multi-key commands (gg, G, dd, yy, etc.) use keyBuffer.
    const buf = state.keyBuffer + keyStr;
    if (buf === 'g' && keyStr !== 'g') {
      // waiting for second g
      state.keyBuffer = buf;
      e.preventDefault(); e.stopPropagation();
      return;
    }

    switch (buf || keyStr) {
      case 'i':
        e.preventDefault(); e.stopPropagation();
        state.mode = 'insert';
        state.keyBuffer = '';
        state.countBuffer = '';
        this._noteEditorShowStatus(state, '-- INSERT --');
        return;
      case 'a':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, 1);
        state.mode = 'insert';
        state.keyBuffer = '';
        state.countBuffer = '';
        this._noteEditorShowStatus(state, '-- INSERT --');
        return;
      case 'h':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, -count, 'char');
        this._noteEditorResetCmd(state);
        return;
      case 'j':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, count, 'line');
        this._noteEditorResetCmd(state);
        return;
      case 'k':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, -count, 'line');
        this._noteEditorResetCmd(state);
        return;
      case 'l':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, count, 'char');
        this._noteEditorResetCmd(state);
        return;
      case 'w':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, count, 'word');
        this._noteEditorResetCmd(state);
        return;
      case 'b':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, -count, 'word');
        this._noteEditorResetCmd(state);
        return;
      case 'gg':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, 0, 'doc', 'start');
        this._noteEditorResetCmd(state);
        return;
      case 'G':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, 0, 'doc', 'end');
        this._noteEditorResetCmd(state);
        return;
      case '0':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, 0, 'line', 'start');
        this._noteEditorResetCmd(state);
        return;
      case '$':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorMoveCaret(win, 0, 'line', 'end');
        this._noteEditorResetCmd(state);
        return;
      case 'dd':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorDeleteLine(win);
        this._noteEditorResetCmd(state);
        return;
      case 'yy':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorYankLine(win);
        this._noteEditorResetCmd(state);
        return;
      case 'p':
        e.preventDefault(); e.stopPropagation();
        this._noteEditorPaste(win);
        this._noteEditorResetCmd(state);
        return;
      case ':':
        e.preventDefault(); e.stopPropagation();
        state.keyBuffer = ':';
        this._noteEditorShowStatus(state, ':');
        return;
      default:
        if (state.keyBuffer.startsWith(':')) {
          if (key === 'Enter' || key === 'Return') {
            e.preventDefault(); e.stopPropagation();
            this._noteEditorExecuteCommand(state.keyBuffer.slice(1), win);
            this._noteEditorResetCmd(state);
          } else if (key === 'Escape' || key === 'Backspace') {
            e.preventDefault(); e.stopPropagation();
            this._noteEditorResetCmd(state);
          } else if (key.length === 1) {
            e.preventDefault(); e.stopPropagation();
            state.keyBuffer += key;
            this._noteEditorShowStatus(state, state.keyBuffer);
          }
          return;
        }
        // Unknown command: swallow and reset.
        e.preventDefault(); e.stopPropagation();
        this._noteEditorResetCmd(state);
    }
  },

  _noteEditorResetCmd(state) {
    state.keyBuffer = '';
    state.countBuffer = '';
    if (state.mode === 'normal') this._noteEditorShowStatus(state, '-- NORMAL --');
  },

  _noteEditorGetEditorRoot(win) {
    try {
      const doc = win.document;
      return doc.querySelector('.tox-edit-area__iframe')?.contentDocument?.body ||
        doc.querySelector('[contenteditable="true"]') ||
        doc.querySelector('#zotero-note-editor [contenteditable="true"]') ||
        doc.querySelector('.editor [contenteditable="true"]');
    } catch (_) { return null; }
  },

  _noteEditorMoveCaret(win, amount, unit, edge) {
    const sel = this._noteEditorGetSelection(win);
    if (!sel) return;
    const range = sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!range) return;
    if (unit === 'doc') {
      const editor = this._noteEditorGetEditorRoot(win);
      if (!editor) return;
      if (edge === 'start') range.selectNodeContents(editor), range.collapse(true);
      else range.selectNodeContents(editor), range.collapse(false);
    } else if (unit === 'line') {
      if (edge === 'start') {
        const node = range.startContainer;
        if (node.nodeType === Node.TEXT_NODE) {
          range.setStart(node, 0);
          range.setEnd(node, 0);
        } else if (node.firstChild) {
          range.selectNodeContents(node.firstChild);
          range.collapse(true);
        }
      } else if (edge === 'end') {
        const node = range.endContainer;
        if (node.nodeType === Node.TEXT_NODE) {
          range.setStart(node, node.length);
          range.setEnd(node, node.length);
        } else if (node.lastChild) {
          range.selectNodeContents(node.lastChild);
          range.collapse(false);
        }
      }
    } else {
      for (let i = 0; i < Math.abs(amount); i++) {
        if (unit === 'char') {
          try { sel.modify('move', amount > 0 ? 'forward' : 'backward', 'character'); } catch (_) {}
        } else if (unit === 'word') {
          try { sel.modify('move', amount > 0 ? 'forward' : 'backward', 'word'); } catch (_) {}
        }
      }
      return;
    }
    sel.removeAllRanges();
    sel.addRange(range);
  },

  _noteEditorGetSelection(win) {
    const editor = this._noteEditorGetEditorRoot(win);
    try {
      if (editor?.ownerDocument?.defaultView) return editor.ownerDocument.defaultView.getSelection();
      return win.getSelection();
    } catch (_) { return null; }
  },

  _noteEditorDeleteLine(win) {
    const sel = this._noteEditorGetSelection(win);
    if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0);
    const node = r.startContainer;
    const block = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!block) return;
    // Save to internal clipboard.
    win.__zoteroVimClipboard = block.textContent;
    block.remove();
  },

  _noteEditorYankLine(win) {
    const sel = this._noteEditorGetSelection(win);
    if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0);
    const node = r.startContainer;
    const block = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (block) win.__zoteroVimClipboard = block.textContent;
  },

  _noteEditorPaste(win) {
    const text = win.__zoteroVimClipboard;
    if (text === undefined) return;
    const doc = win.document;
    const sel = this._noteEditorGetSelection(win);
    if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0);
    r.deleteContents();
    const tn = doc.createTextNode(text);
    r.insertNode(tn);
    r.setStartAfter(tn);
    r.setEndAfter(tn);
    sel.removeAllRanges();
    sel.addRange(r);
  },

  _noteEditorExecuteCommand(cmd, win) {
    const trimmed = cmd.trim();
    if (trimmed === 'w' || trimmed === 'write') {
      this._noteEditorSave(win);
    } else if (trimmed === 'q' || trimmed === 'quit') {
      this._noteEditorClose(win);
    } else if (trimmed === 'wq' || trimmed === 'x') {
      this._noteEditorSave(win);
      this._noteEditorClose(win);
    } else {
      this._noteEditorShowStatus(win.__zoteroVimState, 'Not an editor command: ' + trimmed);
    }
  },

  _noteEditorSave(win) {
    try {
      // Try to trigger TinyMCE save / Zotero note save.
      const iframe = win.document.querySelector('.tox-edit-area__iframe');
      const editorWin = iframe?.contentWindow;
      if (editorWin?.tinymce?.activeEditor?.save) editorWin.tinymce.activeEditor.save();
      else if (win.ZoteroNoteEditor?.save) win.ZoteroNoteEditor.save();
      else if (win.onzoteroupdate) win.onzoteroupdate();
      this._noteEditorShowStatus(win.__zoteroVimState, 'Saved');
    } catch (e) {
      (void 0);
    }
  },

  _noteEditorClose(win) {
    try {
      if (win.close) win.close();
      else if (win.ZoteroNoteEditor?.close) win.ZoteroNoteEditor.close();
    } catch (e) {
      (void 0);
    }
  },

  _noteEditorShowStatus(state, text) {
    if (!state?.statusEl) return;
    state.statusEl.textContent = text;
    state.statusEl.style.display = text ? 'inline-block' : 'none';
    clearTimeout(state._statusTimer);
    if (text && !text.startsWith('--')) {
      state._statusTimer = setTimeout(() => { state.statusEl.style.display = 'none'; }, 2000);
    }
  },
};

