/* global ZV_I18N_RESOLVE, ZV_I18N_STR, Zotero, Components, Services */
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
 *   Existing reader tabs restored on startup may need a separate rescan pass,
 *   since they do not always re-fire the toolbar render hook we use below.
 *   For annotation creation we first try Zotero's renderTextSelectionPopup
 *   hook; if that fails we compute PDF-coordinate rects from the DOM
 *   selection and call new Zotero.Item() directly.
 */

var ZoteroVim = {

  // ── Constants ────────────────────────────────────────────────────────────

  // Legacy preference branch, kept intentionally for migration/compatibility
  // with the original zotero-vim add-on.
  PREF_PREFIX: 'extensions.zotero-vim@zotero-vim',

  // Zotero's native quick-search scopes, in the order Ctrl+h/Ctrl+l cycles.
  ITEM_SEARCH_MODES: [
    ['titleCreatorYear', 'Title, Creator, Year', '标题、创建者、年份'],
    ['fields', 'All Fields & Tags', '所有字段和标签'],
    ['everything', 'Everything', '所有内容'],
  ],

  COLORS: {
    yellow:  '#ffd400',
    red:     '#ff6666',
    green:   '#5fb236',
    blue:    '#2ea8e5',
    purple:  '#a28ae5',
    magenta: '#e56eee',
    orange:  '#f19837',
    gray:    '#aaaaaa',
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
    'normal:ctrl+o':  'navigateBack',
    'normal:ctrl+i':  'navigateForward',
    'normal:/':       'openSearch',
    'normal:*':       'searchWordForward',
    'normal:#':       'searchWordBackward',
    'normal:n':       'findNext',
    'normal:N':       'findPrevious',
    'normal:f':       'followLink',
    'normal:.':       'repeatLastChange',
    'normal:[':       'prevAnnotation',
    'normal:]':       'nextAnnotation',
    // Bracket chords. Bare [ / ] keep jumping annotations after a short
    // timeout; the suffix selects a different jump target.
    'normal:[a':      'prevAnnotation',
    'normal:]a':      'nextAnnotation',
    'normal:[f':      'prevFigure',
    'normal:]f':      'nextFigure',
    'normal:[t':      'prevTable',
    'normal:]t':      'nextTable',
    'normal:[s':      'prevHeading',
    'normal:]s':      'nextHeading',
    'normal:[m':      'prevBookmark',
    'normal:]m':      'nextBookmark',
    'normal:enter':   'editAnnotation',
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
    'normal:v':       'enterVisual',
    'normal:c':       'enterCursor',
    'normal:V':       'flashVisual',   // Flash: select visible text (Shift+V)
    'normal:C':       'flashCursor',   // Flash: locate visible text (Shift+C)
    'normal:i':       'enterInsert',
    'normal:J':       'mainPrevTab',
    'normal:K':       'mainNextTab',
    'normal:ctrl+h':  'focusReaderSplitLeft',
    'normal:ctrl+j':  'focusReaderSplitDown',
    'normal:ctrl+k':  'focusReaderSplitUp',
    'normal:ctrl+l':  'focusReaderSplitRight',
    'normal:escape':  'clearSearch',
    'normal::':       'openCommandPalette',
    // Normal mode — space-chord bindings (delegate to main window)
    'normal:  ':   'fuzzyTOC',            // <leader><space> — fuzzy TOC (reader)
    'normal: p':   'openSettings',        // <leader>p — settings overlay
    'normal: /':   'showShortcutHelp',    // <leader>/ — all plugin shortcuts
    'normal: ?':   'showShortcutHelp',    // <leader>? — same, easier on some layouts
    'normal: e':   'toggleReaderSidebarOutline',
    'normal: -':   'toggleReaderSplitHorizontal',
    'normal: |':   'toggleReaderSplitVertical',
    'normal: s':   'toggleReaderSpread',
    'normal: S':   'toggleReaderSpreadParity',
    'normal: rt':  'openReaderThemePicker', // <leader>rt — PDF themes
    'normal: rn':  'toggleReaderNotesSidebar',
    'normal: ff':  'mainFuzzyAll',
    'normal: fb':  'mainFuzzyCollection',
    'normal: fg':  'readerCaptionPick',
    'normal: fh':  'readerOutlinePick',
    'normal: bj':  'mainTabPick',
    'normal: n':   'mainNotesLayout',
    'normal: yy':  'mainYankCitekey',
    'normal: o':   'mainOpenPDF',
    'normal: q':   'mainClosePDF',
    'normal: m':   'toggleMarksExplorer',
    // Annotation palette aliases — a leader group so the existing z bindings
    // above stay untouched. Existing colours are aliases; the three new
    // colours have no z binding. Uppercase always means underline.
    'normal: ay':  'highlightYellow',
    'normal: aY':  'underlineYellow',
    'normal: ar':  'highlightRed',
    'normal: aR':  'underlineRed',
    'normal: ag':  'highlightGreen',
    'normal: aG':  'underlineGreen',
    'normal: ab':  'highlightBlue',
    'normal: aB':  'underlineBlue',
    'normal: ap':  'highlightPurple',
    'normal: aP':  'underlinePurple',
    'normal: am':  'highlightMagenta',
    'normal: aM':  'underlineMagenta',
    'normal: ao':  'highlightOrange',
    'normal: aO':  'underlineOrange',
    'normal: as':  'highlightGray',
    'normal: aS':  'underlineGray',
    'normal: ah':  'restyleHighlight',
    'normal: au':  'restyleUnderline',
    'normal: at':  'recolorBlack',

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
    'visual:iw':      'visualInnerWord',
    'visual:i"':      'visualInnerDoubleQuote',
    'visual:i(':      'visualInnerParen',
    'visual:i[':      'visualInnerBracket',
    'visual:i{':      'visualInnerBrace',
    'visual:0':       'extendLineStart',
    'visual:$':       'extendLineEnd',
    // Visual mode — annotation
    'visual:zy':      'highlightYellow',
    'visual:zr':      'highlightRed',
    'visual:zg':      'highlightGreen',
    'visual:zl':      'highlightBlue',
    'visual:zp':      'highlightPurple',
    // Palette aliases in Visual mode (a = annotation/apply). Uppercase =
    // underline. These are additive; the z chords above are unchanged.
    'visual:ay':      'highlightYellow',
    'visual:aY':      'underlineYellow',
    'visual:ar':      'highlightRed',
    'visual:aR':      'underlineRed',
    'visual:ag':      'highlightGreen',
    'visual:aG':      'underlineGreen',
    'visual:ab':      'highlightBlue',
    'visual:aB':      'underlineBlue',
    'visual:ap':      'highlightPurple',
    'visual:aP':      'underlinePurple',
    'visual:am':      'highlightMagenta',
    'visual:aM':      'underlineMagenta',
    'visual:ao':      'highlightOrange',
    'visual:aO':      'underlineOrange',
    'visual:as':      'highlightGray',
    'visual:aS':      'underlineGray',
    'visual:za':      'addNote',
    'visual:i':       'addNote',
    'visual:y':       'copySelection',
    'visual:yy':      'yankParagraph',
    'visual:t':       'translateSelection',
    // Visual mode — search selection
    'visual:#':       'searchSelection',
    // Visual mode — swap anchor/focus
    'visual:o':       'swapVisualEnds',
    'visual:.':       'repeatLastChange',
    // Visual mode — Flash moves the active end, keeping the anchor
    'visual:V':       'flashVisual',
    // Visual mode — exit
    'visual:v':       'exitMode',
    'visual:escape':  'exitMode',

    // Cursor mode — caret-style navigation without selection
    'cursor:j':       'cursorDown',
    'cursor:k':       'cursorUp',
    'cursor:h':       'cursorLeft',
    'cursor:l':       'cursorRight',
    'cursor:w':       'cursorWordForward',
    'cursor:W':       'cursorBigWordForward',
    'cursor:b':       'cursorWordBackward',
    'cursor:B':       'cursorBigWordBackward',
    'cursor:0':       'cursorLineStart',
    'cursor:$':       'cursorLineEnd',
    'cursor:f':       'cursorFindForward',
    'cursor:F':       'cursorFindBackward',
    'cursor:t':       'cursorTillForward',
    'cursor:T':       'cursorTillBackward',
    'cursor:*':       'searchWordForward',
    'cursor:#':       'searchWordBackward',
    'cursor:C':       'flashCursor',
    'cursor:v':       'cursorToVisual',
    'cursor:escape':  'exitMode',

    // Insert / passthrough mode
    'insert:escape':  'exitMode',

    // Main window — <space> chords (LazyVim-inspired)
    // Space key produces ' ' from _keyString, so <space>ff → buffer ' ff' → key 'main: ff'
    'main:  ':    'mainFuzzyAll',         // <leader><space> — fuzzy picker (original chord)
    'main: ff':   'mainFuzzyAll',         // <space>ff  — fuzzy picker, all items
    'main: fb':   'mainFuzzyCollection',  // <space>fb  — fuzzy picker, current collection
    'main:s':     'mainToggleWorkset',    // s          — add/remove items from selection set
    'main: ss':   'mainShowWorkset',      // <space>ss  — review selection set
    'main: sc':   'mainClearWorkset',     // <space>sc  — clear selection set
    'main: bc':   'mainCreateReadingGroup',   // <space>bc — create reading group
    'main: ba':   'mainAppendReadingGroup',   // <space>ba — add PDFs to reading group
    'main: bl':   'mainShowReadingGroups',    // <space>bl — browse reading groups
    'main: ta':   'mainAddWorksetTag',        // <space>ta — add tag to selection
    'main: tr':   'mainRemoveWorksetTag',     // <space>tr — remove tag from selection
    'main: ca':   'mainAddWorksetToCollection', // <space>ca — add selection to collection
    'main: bj':   'mainTabPick',          // <space>bj  — pick/open tab by hint
    'main: n':    'mainNotesLayout',      // <space>n   — notes layout (current item + all notes)
    'main: rn':   'toggleReaderNotesSidebar', // <space>rn — reader notes sidebar (also note Normal mode)
    'main: e':    'mainFocusTree',        // <space>e   — focus collection tree
    'main: yy':   'mainYankCitekey',      // <space>yy  — copy citekey of selected item
    'main: o':    'mainOpenPDF',          // <space>o   — open selected item's PDF
    'main: q':    'mainClosePDF',         // <space>q   — close active PDF tab
    'main: p':    'openSettings',         // <space>p   — settings overlay
    'main: /':    'mainFocusSearch',      // <space>/   — focus Zotero search bar
    'main: ?':    'showShortcutHelp',     // <space>?   — all plugin shortcuts
    'main::':     'openCommandPalette',   // :         — searchable command palette
    'main:/':     'mainSearch',           // /         — search the focused library pane
    'main: wh':   'mainFocusLeft',        // <space>wh  — focus collection tree
    'main: wl':   'mainFocusRight',       // <space>wl  — focus detail pane
    'main: ww':   'mainFocusItems',       // <space>ww  — focus items list
    // Main window — Zotero colored-tag shortcuts (issue #3).  t1..t9 toggle
    // the colored tag at position N for the selected items in the items pane;
    // t0 clears every colored tag from the selection.  These rely on the
    // count-digit parser skipping digits while a chord prefix (here `t`) is
    // pending — see the `!winState.keyBuffer` guard in _onMainKeyDown.
    'main:t0':    'mainColoredTagClear',
    'main:t1':    'mainColoredTag1',
    'main:t2':    'mainColoredTag2',
    'main:t3':    'mainColoredTag3',
    'main:t4':    'mainColoredTag4',
    'main:t5':    'mainColoredTag5',
    'main:t6':    'mainColoredTag6',
    'main:t7':    'mainColoredTag7',
    'main:t8':    'mainColoredTag8',
    'main:t9':    'mainColoredTag9',
    // Main window — panel-scoped navigation
    'main:h':     'mainTreeCollapse',
    'main:l':     'mainTreeExpand',
    'main:j':     'mainNavDown',
    'main:k':     'mainNavUp',
    'main:za':    'mainTreeToggle',
    'main:zo':    'mainTreeOpenOnly',
    'main:zc':    'mainTreeCloseOnly',
    'main:R':     'mainTreeExpandAll',
    'main:M':     'mainTreeCollapseAll',
    'main:backspace': 'mainTreeParent',
    'main:gg':    'mainNavFirst',
    'main:G':     'mainNavLast',
    'main:J':     'mainPrevTab',
    'main:K':     'mainNextTab',
    'main:enter': 'mainActivate',
    'main:return':'mainActivate',         // Enter — open PDF of selected item
    'main:y':     'mainYankCitation',     // y  — copy full bibliographic reference
    'main:yy':    'mainYankCitekey',      // yy — copy BetterBibTeX citekey
  },

  // ── State ─────────────────────────────────────────────────────────────────

  id: null,
  version: null,
  rootURI: null,

  _injectedReaders: new Set(),
  _readerState: new Map(),          // instanceID → state
  _readerStateByItemID: new Map(),  // itemID → state  (fallback lookup)
  _windows: new Set(),
  _readerListenersRegistered: false,
  _mainWindowState: new Map(),   // win → mainWinState

  // Plugin-level cache: renderTextSelectionPopup params, regardless of which
  // reader fired them.  Used when per-reader state lookup fails.
  _lastSelectionParams: null,
  _lastSelectionTS: 0,

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  init({ id, version, rootURI }) {
    this.id = id;
    this.version = version;
    this.rootURI = rootURI;
    this._registerPrefsPane();
    this._registerReaderListeners();
    Zotero.debug('[ZoteroVim] Initialized v' + version + ' on Zotero ' + (Zotero.version || '?'));
  },

  shutdown() {
    this._unregisterOwnReaderListeners();
    for (const [, state] of this._readerState) {
      try { state.cleanup(); } catch (_) {}
    }
    this._readerState.clear();
    this._readerStateByItemID.clear();
    this._injectedReaders.clear();
    this._stopJumplist?.();
    this._lastSelectionParams = null;
    for (const win of this._windows) { this._removeFromWindow(win); }
    this._windows.clear();
    if (typeof ZV_THEME !== 'undefined') ZV_THEME.shutdown();
    Zotero.debug('[ZoteroVim] Shut down');
  },

  // ── Window management ─────────────────────────────────────────────────────

  addToWindow(win) {
    if (!win || this._windows.has(win)) return;
    // Inject first, and only mark the window as managed once that succeeds.
    // Otherwise a transient early-startup failure would make the post-init
    // retry skip this window forever.
    try {
      this._injectIntoMainWindow(win);
      this._windows.add(win);
    } catch (e) {
      this._removeFromWindow(win);
      throw e;
    }
  },

  removeFromWindow(win) {
    this._removeFromWindow(win);
    this._windows.delete(win);
  },

  _removeFromWindow(win) {
    const s = this._mainWindowState.get(win);
    if (s) { try { s.cleanup(); } catch (_) {} this._mainWindowState.delete(win); }
  },

  /** Install the active plugin palette in a chrome or content document. */
  _attachTheme(doc) {
    if (typeof ZV_THEME !== 'undefined') ZV_THEME.attach(doc);
  },

  // ── Preferences ──────────────────────────────────────────────────────────

  _registerPrefsPane() {
    if (this._prefsPaneRegistered) return;
    if (!Zotero.PreferencePanes) return;
    this._prefsPaneRegistered = true;
    Zotero.PreferencePanes.register({
      // A stable id is required: without one Zotero generates a random pane
      // id on every startup, so `lastSelectedPrefPane` points to a stale id
      // after a restart and the first settings open ends up in a degraded
      // window state (unselectable pane, dead controls until reopened).
      id:       'zotero-vim-plus-prefs',
      pluginID: this.id,
      src:      this.rootURI + 'content/preferences.xhtml',
      scripts:  [this.rootURI + 'content/i18n.js', this.rootURI + 'content/theme.js',
        this.rootURI + 'content/prefs.js'],
      label:    'Vim Mode',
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

  /** Use the plugin language when set, even if Zotero uses a different language. */
  _isZhLocale() {
    if (typeof ZV_I18N_RESOLVE === 'function') return this._uiLanguage() === 'zh-CN';
    const language = this.getPref('language', '');
    if (language === 'en' || language === 'zh-CN') return language === 'zh-CN';
    return /^zh/i.test(Zotero.locale || '');
  },

  /** Resolve the active plugin language, falling back to Zotero's UI locale. */
  _uiLanguage() {
    if (typeof ZV_I18N_RESOLVE !== 'function') return this._isZhLocale() ? 'zh-CN' : 'en';
    return ZV_I18N_RESOLVE(this.getPref('language', ''))
      || ZV_I18N_RESOLVE(Zotero.locale) || 'en';
  },

  /** Localized plugin UI text; `fallback` preserves the English/local wording. */
  _uiText(key, fallback) {
    if (typeof ZV_I18N_STR !== 'function') return fallback;
    const text = ZV_I18N_STR(key, this._uiLanguage());
    return text === key ? fallback : text;
  },

  // ── Picker search ─────────────────────────────────────────────────────────

  _normalizePickerSearchText(value) {
    return String(value || '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
  },

  _pickerSearchField(value) {
    const text = this._normalizePickerSearchText(value);
    return { text, words: text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean) };
  },

  /** Rank by the weakest term first so a scattered match cannot outrank complete words. */
  _rankPickerMatch(fields, query, terms) {
    const weight = terms.length * 4 + 1;
    if (fields.some(field => field.text === query)) return 5 * weight;
    let weakest = 4;
    let total = 0;
    for (const term of terms) {
      let best = 0;
      for (const { text, words } of fields) {
        if (text === term || words.includes(term)) { best = 4; break; }
        if (words.some(word => word.startsWith(term))) best = Math.max(best, 3);
        else if (text.includes(term)) best = Math.max(best, 2);
        else if (!best) {
          let offset = 0;
          for (const char of term) {
            const index = text.indexOf(char, offset);
            if (index < 0) { offset = 0; break; }
            offset = index + char.length;
          }
          if (offset) best = 1;
        }
      }
      if (!best) return 0;
      weakest = Math.min(weakest, best);
      total += best;
    }
    return weakest * weight + total;
  },

  getBindings() {
    const bindings = Object.assign({}, this.DEFAULT_BINDINGS);
    try {
      const saved = JSON.parse(this.getPref('bindings', '') || '{}');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        // Keep an existing custom Space r action immediately executable.
        if (typeof saved['normal: r'] === 'string' && saved['normal: r']) {
          delete bindings['normal: rn'];
          delete bindings['normal: rt'];
        }
        if (typeof saved['main: r'] === 'string' && saved['main: r']) {
          delete bindings['main: rn'];
        }
        for (const [key, action] of Object.entries(saved)) {
          // A null override is an explicit unbinding, not a missing default.
          // Legacy flat binding maps continue to work as string overrides.
          if (action === null) delete bindings[key];
          else if (typeof action === 'string' && action) bindings[key] = action;
        }
      }
    } catch (_) {}
    return this._applyLeader(bindings);
  },

  /**
   * The configured leader character for chord bindings (default: space).
   * Ported from the original zotero-vim "Leader key" preference: chords are
   * stored canonically with a leading space (`' ff'`) and the runtime rewrites
   * them to the chosen character so `<leader>ff` works with `,`/`;`/`\` too.
   */
  getLeaderKey() {
    const v = this.getPref('leaderKey', ' ');
    return (typeof v === 'string' && v.length === 1) ? v : ' ';
  },

  /** Rewrite the leading space of every chord binding to the leader character. */
  _applyLeader(bindings) {
    const leader = this.getLeaderKey();
    if (leader === ' ') return bindings;
    const out = {};
    for (const [key, action] of Object.entries(bindings)) {
      const colon = key.indexOf(':');
      if (colon >= 0 && key[colon + 1] === ' ') {
        out[key.slice(0, colon + 1) + leader + key.slice(colon + 2)] = action;
      } else {
        out[key] = action;
      }
    }
    return out;
  },

  getScrollStep() { return this.getPref('scrollStep', 60); },

  // 'step' | 'follow' | 'trapezoid'. Defaults to 'follow'; migrates the
  // legacy smoothScroll bool (when explicitly set: true → trapezoid,
  // false → step).
  getScrollMode() {
    const mode = this.getPref('scroll.mode', '');
    if (mode === 'step' || mode === 'follow' || mode === 'trapezoid') return mode;
    let legacySet = false;
    try {
      legacySet = Services.prefs.getPrefType(this.PREF_PREFIX + '.smoothScroll') !== 0;
    } catch (_) {}
    if (legacySet) return this.getPref('smoothScroll', true) ? 'trapezoid' : 'step';
    return 'follow';
  },

  isSmoothScrollEnabled() { return this.getScrollMode() !== 'step'; },

  getSmoothScrollConfig() {
    const initialSpeed = this.getPref('smoothScroll.initialSpeed', 2000);
    const maxSpeed = Math.max(initialSpeed, this.getPref('smoothScroll.maxSpeed', 2000));
    return {
      mode: this.getScrollMode(),
      initialSpeed,
      maxSpeed,
      acceleration: this.getPref('smoothScroll.acceleration', 2600),
      deceleration: this.getPref('smoothScroll.deceleration', 4200),
      stopOnRelease: this.getPref('smoothScroll.stopOnRelease', false),
      followSpeed: this.getPref('smoothScroll.followSpeed', 2000),
    };
  },

  getDefaultHighlightColor() {
    const name = this.getPref('defaultHighlightColor', 'yellow');
    return this.COLORS[name] || this.COLORS.yellow;
  },

  getReaderProgressMode() {
    const mode = this.getPref('reader.progress', 'transient');
    return ['off', 'transient', 'always'].includes(mode) ? mode : 'transient';
  },

  /** Hint label case: 'lower' (default) or 'upper'. */
  getHintCase() {
    return this.getPref('hintCase', 'lower') === 'upper' ? 'upper' : 'lower';
  },

  /**
   * User-defined plugin commands (Settings → Plugin commands). Each non-empty,
   * non-# line is `Name = <JS call>`, e.g.
   *   BBT regenerate = Zotero.BetterBibTeX.KeyManager.fill('selected', {warn:true, replace:true})
   * Returns a { name: expression } map. These call another plugin's *public
   * globals* (e.g. Zotero.BetterBibTeX) rather than simulating menu clicks.
   */
  getPluginCommands() {
    const out = {};
    try {
      const raw = String(this.getPref('pluginCommands', '') || '');
      for (const line of raw.split('\n')) {
        const s = line.trim();
        if (!s || s.startsWith('#')) continue;
        const eq = s.indexOf('=');
        if (eq < 0) continue;
        const name = s.slice(0, eq).trim();
        const expr = s.slice(eq + 1).trim();
        if (name && expr) out[name] = expr;
      }
    } catch (_) {}
    return out;
  },

  /** Whether an action refers to a user plugin command (`plugin:<name>`). */
  isPluginCommandAction(action) {
    return typeof action === 'string' && action.startsWith('plugin:');
  },

  // ── Leader-options popup (Spacekeys) ────────────────────────────────────────
  // When the leader key is pressed, a small popup lists the chords that can
  // follow, updating as more keys are typed (like jlumpe/obsidian-spacekeys).

  /** Whether the leader-options popup is enabled (default on). */
  isSpacekeysEnabled() {
    return this.getPref('spacekeys.enabled', true) !== false;
  },

  /** Short labels for the actions shown in the leader popup. */
  SPACEKEYS_LABELS: {
    mainFuzzyAll: 'Fuzzy picker — all items',
    mainFuzzyCollection: 'Fuzzy picker — collection',
    mainToggleWorkset: 'Selection set: add/remove item',
    mainShowWorkset: 'Selection set: review',
    mainClearWorkset: 'Selection set: clear',
    mainCreateReadingGroup: 'Reading group: create',
    mainAppendReadingGroup: 'Reading group: add PDFs',
    mainShowReadingGroups: 'Reading group: browse',
    mainAddWorksetTag: 'Selection: add tag',
    mainRemoveWorksetTag: 'Selection: remove tag',
    mainAddWorksetToCollection: 'Selection: add to collection',
    mainTabPick: 'Tab picker',
    mainNotesLayout: 'Notes layout',
    mainYankCitekey: 'Copy citekey',
    mainOpenPDF: 'Open selected item’s PDF',
    mainClosePDF: 'Close PDF tab',
    mainFocusSearch: 'Focus search bar',
    mainSearch: 'Search focused pane',
    mainFocusLeft: 'Focus left pane',
    mainFocusRight: 'Focus right pane',
    mainFocusItems: 'Focus item list',
    mainFocusTree: 'Focus collections',
    mainPrevTab: 'Previous tab',
    mainNextTab: 'Next tab',
    toggleReaderSidebarOutline: 'Outline explorer',
    toggleReaderSplitHorizontal: 'Split: horizontal',
    toggleReaderSplitVertical: 'Split: vertical',
    toggleReaderSpread: 'Two-page view',
    toggleReaderSpreadParity: 'Odd/even spreads',
    toggleReaderNotesSidebar: 'Notes sidebar',
    toggleMarksExplorer: 'Marks explorer',
    fuzzyTOC: 'Table of contents',
    focusReaderSplitLeft: 'Focus left pane',
    focusReaderSplitRight: 'Focus right pane',
    focusReaderSplitUp: 'Focus upper pane',
    focusReaderSplitDown: 'Focus lower pane',
    regenerateBibtexKey: 'Better BibTeX: regenerate key',
    openSettings: 'Settings',
    openReaderThemePicker: 'PDF themes',
    showShortcutHelp: 'Shortcut reference',
    // Annotation palette (<leader>a…)
    highlightYellow: 'Highlight — yellow',
    underlineYellow: 'Underline — yellow',
    highlightRed: 'Highlight — red',
    underlineRed: 'Underline — red',
    highlightGreen: 'Highlight — green',
    underlineGreen: 'Underline — green',
    highlightBlue: 'Highlight — blue',
    underlineBlue: 'Underline — blue',
    highlightPurple: 'Highlight — purple',
    underlinePurple: 'Underline — purple',
    highlightMagenta: 'Highlight — magenta',
    underlineMagenta: 'Underline — magenta',
    highlightOrange: 'Highlight — orange',
    underlineOrange: 'Underline — orange',
    highlightGray: 'Highlight — gray',
    underlineGray: 'Underline — gray',
    restyleHighlight: 'Convert to highlight',
    restyleUnderline: 'Convert to underline',
    recolorBlack: 'Recolour text annotation black',
  },

  _spacekeysLabel(action) {
    if (typeof action === 'string' && action.startsWith('plugin:')) {
      return 'Plugin: ' + action.slice('plugin:'.length);
    }
    if (this.SPACEKEYS_LABELS && this.SPACEKEYS_LABELS[action]) {
      return this.SPACEKEYS_LABELS[action];
    }
    return String(action).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  },

  _spacekeysDoc(state) {
    try {
      const win = state.activePdfWin || state.pdfWin || state.win || null;
      return win ? win.document : null;
    } catch (_) { return null; }
  },

  /** Chords matching `modePrefix + buffer`, as { rest, label } rows. */
  _spacekeysRows(modePrefix, buffer) {
    const prefix = modePrefix + buffer;
    const bindings = this.getBindings();
    const rows = [];
    for (const [key, action] of Object.entries(bindings)) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (!rest) continue;
      rows.push({ rest, label: this._spacekeysLabel(action) });
    }
    rows.sort((a, b) => (a.rest < b.rest ? -1 : 1));
    return rows;
  },

  /** Show/update the leader-options popup for the current key buffer. */
  _updateSpacekeys(state, modePrefix) {
    try {
      if (!this.isSpacekeysEnabled()) { this._hideSpacekeys(state); return; }
      const buffer = state.keyBuffer || '';
      const leader = this.getLeaderKey();
      if (!buffer || buffer.charAt(0) !== leader) { this._hideSpacekeys(state); return; }
      const rows = this._spacekeysRows(modePrefix, buffer);
      if (!rows.length) { this._hideSpacekeys(state); return; }
      this._renderSpacekeys(state, buffer, rows);
    } catch (e) {
      Zotero.debug('[ZoteroVim] _updateSpacekeys error: ' + e);
    }
  },

  _renderSpacekeys(state, buffer, rows) {
    const doc = this._spacekeysDoc(state);
    if (!doc) return;
    const H = 'http://www.w3.org/1999/xhtml';
    let el = state._spacekeysEl;
    if (!el || !el.isConnected) {
      el = doc.createElementNS(H, 'div');
      el.id = 'zv-spacekeys';
      el.style.cssText =
        'position:fixed;left:12px;bottom:12px;z-index:99998;' +
        'background:var(--zv-theme-surface, rgba(30,30,46,0.96));color:var(--zv-theme-text, #cdd6f4);border:1px solid var(--zv-theme-selected, #45475a);' +
        'border-radius:6px;padding:6px 10px;font:12px/1.5 monospace;max-width:48vw;' +
        'box-shadow:0 8px 24px rgba(0,0,0,0.5);pointer-events:none;';
      (doc.body || doc.documentElement).appendChild(el);
      state._spacekeysEl = el;
    }
    while (el.firstChild) el.removeChild(el.firstChild);

    const header = doc.createElementNS(H, 'div');
    header.style.cssText = 'color:var(--zv-theme-accent, #89b4fa);font-weight:bold;margin-bottom:4px;';
    header.textContent = buffer.replace(/ /g, '␣');
    el.appendChild(header);

    const grid = doc.createElementNS(H, 'div');
    grid.style.cssText =
      'display:grid;grid-template-columns:max-content 1fr;column-gap:12px;row-gap:1px;align-items:baseline;';
    for (const r of rows) {
      const kc = doc.createElementNS(H, 'div');
      kc.style.cssText = 'color:var(--zv-theme-hint-text, #f9e2af);font-weight:bold;white-space:nowrap;';
      kc.textContent = r.rest.charAt(0) === ' ' ? 'space' : r.rest.charAt(0);
      if (r.rest.length > 1) {
        const more = doc.createElementNS(H, 'span');
        more.style.cssText = 'color:var(--zv-theme-muted, #6c7086);font-weight:normal;';
        more.textContent = r.rest.slice(1);
        kc.appendChild(more);
      }
      const lc = doc.createElementNS(H, 'div');
      lc.style.cssText = 'color:var(--zv-theme-text, #cdd6f4);';
      lc.textContent = r.label;
      grid.appendChild(kc);
      grid.appendChild(lc);
    }
    el.appendChild(grid);
  },

  _hideSpacekeys(state) {
    try {
      const el = state._spacekeysEl;
      if (el && el.parentNode) el.parentNode.removeChild(el);
    } catch (_) {}
    state._spacekeysEl = null;
  },

  /**
   * Run a user plugin command by evaluating its expression with the Zotero
   * chrome globals in scope, so it can call another plugin's public API.
   * Returns true on success. `win` is exposed as `window` when provided.
   */
  runPluginCommand(name, win) {
    const expr = this.getPluginCommands()[name];
    if (!expr) return false;
    try {
      const targetWin = win || (typeof Zotero.getMainWindow === 'function'
        ? Zotero.getMainWindow() : null);
      const services = (typeof Services !== 'undefined') ? Services : undefined;
      const components = (typeof Components !== 'undefined') ? Components : undefined;
      // eslint-disable-next-line no-new-func
      const run = new Function(
        'Zotero', 'Services', 'Components', 'window', 'document',
        '"use strict"; return (' + expr + ');'
      );
      run(Zotero, services, components, targetWin, targetWin?.document || null);
      Zotero.debug('[ZoteroVim] plugin command "' + name + '": ' + expr);
      return true;
    } catch (e) {
      Zotero.debug('[ZoteroVim] plugin command "' + name + '" error: ' + e);
      return false;
    }
  },

  isNoteEditorVimEnabled() {
    return this.getPref('noteEditor.enabled', true);
  },

  isNoteLineNumbersEnabled() {
    return this.isNoteEditorVimEnabled() && this.getPref('noteEditor.lineNumbers', true);
  },

  isModeEnabled(mode) {
    if (mode === 'normal') return true;
    return this.getPref('mode.' + mode + '.enabled', true);
  },

  // ── Reader event listeners ────────────────────────────────────────────────

  /** Remove only this plugin's reader callbacks, including partial registration. */
  _unregisterOwnReaderListeners() {
    if (!this.id) return;
    try {
      // registerEventListener returns void; unregisterEventListener takes
      // (type, handler), not an ID. Use Zotero's plugin-scoped cleanup instead.
      Zotero.Reader._unregisterEventListenerByPluginID(this.id);
    } catch (e) {
      Zotero.debug('[ZoteroVim] reader listener cleanup failed: ' + e);
    }
    this._readerListenersRegistered = false;
  },

  _registerReaderListeners() {
    if (this._readerListenersRegistered) return;
    try {
      Zotero.Reader.registerEventListener(
        'renderToolbar',
        (event) => this._onRenderToolbar(event),
        this.id
      );
      Zotero.Reader.registerEventListener(
        'renderTextSelectionPopup',
        (event) => this._onTextSelectionPopup(event),
        this.id
      );
      // Flag only after successful registration, so a pre-init failure (e.g.
      // Zotero.Reader not ready yet) can be retried by the post-init init().
      this._readerListenersRegistered = true;
      Zotero.debug('[ZoteroVim] reader listeners registered');
      try { zvLogFile('reader listeners registered'); } catch (_) {}
    } catch (e) {
      // If the first registration succeeded and the second threw, unregister
      // the first one before retrying. Without this a retry leaves a duplicate
      // renderToolbar callback behind.
      this._unregisterOwnReaderListeners();
      Zotero.debug('[ZoteroVim] _registerReaderListeners failed: ' + e);
    }
  },

  _ensureReaderInjected(reader) {
    const id = reader?._instanceID;
    if (!id) return false;
    if (this._injectedReaders.has(id) || this._readerState.has(id)) return false;
    this._injectedReaders.add(id);
    this._waitAndInject(reader);
    return true;
  },

  _onRenderToolbar(event) {
    const { reader } = event;
    try {
      zvLogFile('renderToolbar reader ' + (reader?._instanceID || '?'));
    } catch (_) {}
    this._ensureReaderInjected(reader);
  },

  /**
   * Periodically ensure every open reader is injected.  Enumerates readers
   * from Zotero.Reader._readers (an array of ReaderTab/ReaderWindow in
   * Zotero 9; a Map in some 7/8 builds), falling back to tab enumeration.
   * Restored readers never fire renderToolbar after the plugin's listeners
   * are registered, so without this sweep they stay dead (no key handling,
   * no persisted marks) until the user switches items.
   */
  _rescanSelectedReader(win) {
    try {
      const readers = [];
      const all = Zotero.Reader._readers;
      if (Array.isArray(all)) {
        for (const r of all) readers.push(r);
      } else if (all && typeof all.values === 'function') {
        for (const r of all.values()) readers.push(r);
      }
      // Tab-based fallback (Zotero 7/8 style; Zotero 9's Zotero_Tabs has no
      // public .tabs property — only _tabs).
      if (readers.length === 0) {
        const tabs = win?.Zotero_Tabs?._tabs || win?.Zotero_Tabs?.tabs;
        if (Array.isArray(tabs)) {
          for (const tab of tabs) {
            if (!tab?.id) continue;
            try {
              const reader = Zotero.Reader.getByTabID?.(tab.id);
              if (reader) readers.push(reader);
            } catch (_) {}
          }
        }
      }
      let injected = 0;
      for (const reader of readers) {
        if (this._ensureReaderInjected(reader)) injected++;
      }
      if (readers.length > 0) {
        // Both logs share the 5 s throttle — the unthrottled zvLogFile call
        // used to write ~1 line per second and bloated zv-startup.log.
        const msg = 'readers=' + readers.length + ' newlyInjected=' + injected;
        this._logRescan(msg);
        // This runs every second while Zotero is open; only log scans that
        // actually injected something so the file does not grow forever.
        if (injected > 0) {
          try { zvLogFile('rescan ' + msg); } catch (_) {}
        }
      }
    } catch (e) {
      Zotero.debug('[ZoteroVim] _rescanSelectedReader error: ' + e);
    }
  },

  /** Rate-limited scan logging (at most one line per 5 s). */
  _logRescan(msg) {
    const now = Date.now();
    if (this._lastScanLogTS && now - this._lastScanLogTS < 5000) return;
    this._lastScanLogTS = now;
    Zotero.debug('[ZoteroVim] rescan: ' + msg);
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

    // A native popup from before the Flash query or an ordered Visual range
    // must not take over its input or its programmatic range geometry.
    if (state?._readerFlash || state?._orderedVisual) return;

    // Always cache at the plugin level — this covers cases where the
    // per-reader state lookup returns null.
    this._lastSelectionParams = params;
    this._lastSelectionTS = Date.now();
    Zotero.debug('[ZoteroVim] renderTextSelectionPopup: cached params globally');

    if (!state) return;
    state.selectionParams = params;

    if (this.isModeEnabled('visual') && state.mode === 'normal') {
      this._setMode(state, 'visual');
    }
  },

  // ── Reader injection ──────────────────────────────────────────────────────

  _waitAndInject(reader, attempts = 0) {
    const id = reader?._instanceID;
    if (attempts > 300) {
      this._injectedReaders.delete(id);
      return;
    }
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
    Zotero.debug('[ZoteroVim] Injecting into reader ' + instanceID);
    try { zvLogFile('inject reader ' + instanceID + ' itemID=' + (reader.itemID || '?')); } catch (_) {}

    const state = {
      mode: 'normal',
      keyBuffer: '',
      countBuffer: '',      // digit prefix typed before a command (e.g. "10" in "10G")
      keyTimeout: null,
      selectionParams: null,
      indicatorEl: null,
      hintMode: false,
      hintStage: null,      // 'coarse' (sentence starts) → 'fine' (word starts)
      hintBuffer: '',       // typed lowercase label prefix
      hintBadges: [],
      hintStarts: [],       // coarse-stage sentence starts (for fine range + Esc back)
      hintSelected: null,
      hintTargetMode: null,
      _hintRepositionRAF: null,
      visualCursor: null,   // { textNode, offset } — restored if selection lost
      visualPreferredX: null,
      cursorPreferredX: null,
      cursorLastKey: '',
      cursorLastKeyTS: 0,
      cursorFindPending: null,
      lastReaderChange: null,
      _progressVisible: false,
      _progressTimer: null,
      _progressPreference: null,
      _statusActive: false,
      filterColor: null,    // active colour filter hex string, or null for all
      marks: {},            // vim-style marks: char → { pageIndex, ratio, key, ts }
      marksExplorerOpen: false,
      marksExplorerSelected: 0,
      _marksExplorerOverlay: null,
      _marksExplorerList: null,
      _marksExplorerStatus: null,
      _translationPopup: null,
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
      sidebarNavActive: false,
      sidebarOutlineIndex: -1,
      outlineExplorerOpen: false,
      outlineExplorerLoading: false,
      _outlineExplorerLoad: null,
      outlineExplorerTree: null,
      outlineExplorerVisible: [],
      outlineExplorerSelected: 0,
      outlineExplorerHintBuffer: '',
      _outlineExplorerHintTimer: null,
      outlineExplorerCmdBuffer: '',
      _outlineExplorerCmdTimer: null,
      _outlineExplorerOverlay: null,
      _outlineExplorerFocused: false,
      _outlineExplorerPdfWin: null,
      _outlineExplorerHeader: null,
      _outlineExplorerCleanup: null,
      _outlineExplorerList: null,
      _outlineExplorerStatus: null,
      _outlinePicker: null,
      _focusCue: null,
      _readerSplitFocus: null,
      // TOC fuzzy picker (<leader><space>) — restored from the original plugin.
      tocPickerOpen: false,
      tocPickerMode: 'insert',
      tocPickerKind: 'outline',   // 'outline' | 'captions' (<leader>fg)
      _tocPickerOverlay: null,
      _tocPickerInput: null,
      _tocPickerResults: null,
      _tocPickerHintBar: null,
      _tocPickerSelected: 0,
      _tocPickerFiltered: [],
      _tocPickerItems: [],
      _tocPickerPdfWin: null,
      _tocPickerCleanup: null,
      // Visible-link hints (f — follow a PDF link/annotation/citation).
      _readerLinkHints: null,
      _readerJumpRequest: null,
      _readerAnnotationJumpWin: null,
      activePdfWin: pdfWin,
      _pdfViewHandlers: new Map(),
      _pdfViewSyncTimer: null,
      _readerHistoryPending: null,
      _readerPageLayouts: new WeakMap(),
      reader: reader,       // reference for direct annotation creation
      pdfWin: pdfWin,       // stored for _setMode → _clearVisualHints
      cleanup: () => {},
      executeAction: null,  // set below
    };
    this._readerState.set(instanceID, state);
    state.executeAction = (action, count) => {
      const currentReader = state.reader;
      const activePdfWin = state.activePdfWin || this._activeReaderPdfWin(currentReader, pdfWin) || pdfWin;
      this._executeAction(action, currentReader, state, activePdfWin, count);
    };
    if (reader.itemID) {
      this._readerStateByItemID.set(reader.itemID, state);
    }
    this._loadPersistedMarks(state, reader);

    const outerDoc = reader._iframeWindow?.document;
    this._attachTheme(reader._window?.document || reader._iframe?.ownerDocument);
    if (outerDoc) {
      this._attachTheme(outerDoc);
      state.indicatorEl = this._createModeIndicator(outerDoc);
    }

    // Force text-layer spans to be selectable and show selection highlight.
    this._injectSelectionCSS(pdfWin);
    this._syncReaderPdfViewListeners(reader, state);
    state._pdfViewSyncTimer = setInterval(() => {
      // Zotero drops a reader from Zotero.Reader._readers when its tab or
      // window closes; its windows are dead objects from then on. Stop the
      // timer and clean up instead of logging dead-object errors forever.
      if (!this._readerIsOpen(reader)) {
        this._dropReaderState(instanceID, state);
        return;
      }
      this._syncReaderPdfViewListeners(reader, state);
    }, 250);

    // ── Outer reader.html: hand over to Zotero's native comment editors ──
    // When the user focuses a native editable in reader.html (the annotation
    // popup's comment editor or the sidebar comment field) while the plugin's
    // own overlay is open, save and close the overlay and leave the native
    // editor in control — no focus fight with the insert watchdog.  The
    // overlay lives in the PDF iframe document and focusin does not cross
    // documents, so this listener can only fire for native reader.html
    // editables.  Escape inside native editors is left entirely to Zotero.
    const outerFocusinHandover = (e) => {
      if (state.mode !== 'insert' || !state._commentOverlayInput) return;
      if (!this._isEditableNode(this._realEventTarget(e))) return;
      this._handOverAnnotationInsert(state, reader);
    };
    const outerKeyHandler = (e) => {
      if (!outerDoc) return;
      // While a real editable (native or shadow-DOM) has focus, stay inert.
      if (this._isEditableNode(this._realEventTarget(e))) return;
      if (this._isEditableNode(this._deepActiveElement(outerDoc))) return;
      const keyStr = this._keyString(e);
      if (!keyStr) return;
      // Forward every key that lands on the reader's outer document.  After a
      // Zotero restart the restored reader may have focus here (not in the PDF
      // iframe), so a whitelist would drop hjkl etc.  Unbound keys pass
      // through untouched (no preventDefault in _onKeyDown).
      const activePdfWin = this._activeReaderPdfWin(reader, pdfWin) || pdfWin;
      this._onKeyDown(e, reader, state, activePdfWin);
    };

    // Note: Zotero's reader React app forwards PDF.js iframe keydown events to
    // its KeyboardManager (which starts Read Aloud on 'l'/'r' etc.) via a
    // direct call, `view._onKeyDown(event)` (see reader's pdf-view.js).  That
    // forwarding cannot be stopped by DOM propagation control at this level —
    // and native keydown from the PDF.js iframe never reaches reader.html
    // anyway.  We intercept the forwarding callback instead via
    // _patchReaderKeyForwarding() so that keys consumed by vim are not also
    // handled by Zotero (Read Aloud, hand/pointer tools, find, etc.).

    // Vim-style search flow: Zotero's find popup keeps focus in its input, so
    // pressing n/N after searching would type into the box.  The helpers
    // attached below return focus to the PDF after Enter, let Ctrl+j/k/l
    // toggle the find options, and keep the plugin inert while the popup
    // owns the keyboard — `/`, `n`/`N` and `Escape` behave as before.
    const detachFindShortcuts = this._attachReaderFindShortcuts(state, pdfWin);

    if (outerDoc) {
      outerDoc.addEventListener('focusin', outerFocusinHandover, true);
      outerDoc.addEventListener('keydown', outerKeyHandler, true);
    }

    state.cleanup = () => {
      if (state._cleanedUp) return;
      state._cleanedUp = true;
      // After a tab closes its windows are dead objects and every DOM step
      // throws; keep going so timers, maps and listeners are still released.
      const attempt = (step) => { try { step(); } catch (_) {} };
      // Cancel any insert session that is still resolving an annotation item.
      state._insertSessionID = (state._insertSessionID || 0) + 1;
      clearInterval(state._pdfViewSyncTimer);
      state._pdfViewSyncTimer = null;
      attempt(() => this._clearReaderThemePicker(state));
      attempt(() => this._closeShortcutHelp?.(state, false));
      attempt(() => this._closeReaderFlash?.(state, false));
      attempt(() => this._clearOrderedReaderVisual?.(state));
      attempt(() => this._clearReaderFocusCue?.(state));
      state._readerSplitFocus = null;
      attempt(() => this._clearReaderSplitGutters?.(state));
      attempt(() => this._stopSmoothHoldScroll(state, pdfWin));
      attempt(() => this._closeTOCPicker(state));
      attempt(() => this._closeReaderOutlinePicker(state, false));
      attempt(() => this._closeTranslationPopup(state, false));
      attempt(() => this._clearLinkHints(state));
      attempt(() => this._hideSpacekeys(state));
      attempt(() => this._closeReaderOutlineExplorer(state));
      attempt(() => this._restoreReaderKeyForwarding(reader, state));
      attempt(() => this._restoreJumplistHistory?.(state));
      attempt(() => this._restoreAnnotationDeletionFlag(state, reader));
      attempt(() => this._clearReaderPdfViewListeners(state));
      attempt(() => outerDoc?.removeEventListener('focusin', outerFocusinHandover, true));
      attempt(() => outerDoc?.removeEventListener('keydown', outerKeyHandler, true));
      attempt(() => detachFindShortcuts?.());
      attempt(() => state.indicatorEl?.remove());
      state.indicatorEl = null;
      attempt(() => {
        for (const el of pdfWin.document.querySelectorAll('[data-zv-cursor]')) el.remove();
      });
      clearTimeout(state.keyTimeout);
      clearTimeout(state.insertWatchdog);
      clearTimeout(state._commentAutosaveTimer);
      clearTimeout(state._progressTimer);
      clearTimeout(state._statusTimer);
      // Best-effort save if the reader goes away while the overlay is open.
      attempt(() => this._saveAndCloseAnnotationCommentOverlay(state));
      attempt(() => {
        const itemID = reader.itemID;
        if (itemID && this._readerStateByItemID.get(itemID) === state) {
          // If the same attachment is open in several readers, promote another
          // live state as the itemID fallback instead of deleting the entry.
          let replacement = null;
          for (const [, candidate] of this._readerState) {
            if (candidate !== state && candidate.reader?.itemID === itemID) {
              replacement = candidate;
              break;
            }
          }
          if (replacement) this._readerStateByItemID.set(itemID, replacement);
          else this._readerStateByItemID.delete(itemID);
        }
        if (reader._instanceID) this._injectedReaders.delete(reader._instanceID);
      });
      if (instanceID) this._readerState.delete(instanceID);
    };
  },

  /** Whether Zotero still lists this reader (its tab/window is open). */
  _readerIsOpen(reader) {
    const all = Zotero.Reader?._readers;
    if (Array.isArray(all)) return all.includes(reader);
    if (all && typeof all.values === 'function') return [...all.values()].includes(reader);
    return true;
  },

  _dropReaderState(instanceID, state) {
    try { state.cleanup(); } catch (e) {
      Zotero.debug('[ZoteroVim] _dropReaderState cleanup: ' + e);
    }
    this._readerState.delete(instanceID);
    this._injectedReaders.delete(instanceID);
  },

  _activeReaderPdfWin(reader, fallback = null) {
    const focusedWin = Services.focus?.focusedWindow;
    const primaryWin = reader?._internalReader?._primaryView?._iframeWindow || fallback;
    const secondaryWin = reader?._internalReader?._secondaryView?._iframeWindow;
    if (focusedWin === secondaryWin) return secondaryWin;
    if (focusedWin === primaryWin) return primaryWin;
    return primaryWin || secondaryWin || fallback;
  },

  /**
   * Real target of an event, piercing shadow DOM. Events from a field inside a
   * shadow root (e.g. the Zotero Anki Cards review board) are retargeted to the
   * shadow host, so `event.target` looks like a plain <div>; composedPath()[0]
   * is the actual textarea/input.
   */
  _realEventTarget(event) {
    try {
      if (event && typeof event.composedPath === 'function') {
        const path = event.composedPath();
        if (path && path.length) return path[0];
      }
    } catch (_) {}
    return event ? event.target : null;
  },

  /** Whether a node is a text field / contenteditable. */
  _isEditableNode(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable === true;
  },

  /** Deepest focused element, descending through open shadow roots. */
  _deepActiveElement(doc) {
    let el = doc ? doc.activeElement : null;
    try {
      while (el && el.shadowRoot && el.shadowRoot.activeElement) {
        el = el.shadowRoot.activeElement;
      }
    } catch (_) {}
    return el;
  },

  /**
   * Whether a real editable currently has DOM focus — a Zotero-native editor in
   * reader.html (annotation popup comment, sidebar comment, find input) or any
   * shadow-DOM field such as the review board's text boxes. While one does, the
   * plugin stays completely inert — no key consumption, no focus moves — so
   * native editing works exactly as without the plugin.
   */
  /**
   * Whether a node belongs to this plugin's own annotation-comment overlay.
   * That overlay is NOT a Zotero-native editor: the plugin must keep handling
   * its keys (Escape saves & closes), so it must not count as "native editable".
   */
  _isOwnOverlayNode(el) {
    try {
      if (!el) return false;
      if (el.id === 'zv-annotation-comment-input') return true;
      if (el.closest?.('#zv-annotation-comment')) return true;
      // Our own reader overlays contain inputs the plugin itself drives; they
      // must not be mistaken for a Zotero-native editor (which would make the
      // plugin inert and swallow their keys).
      return !!el.closest?.([
        '#zv-outline-picker',
        '#zv-outline-explorer',
        '#zv-toc-picker-overlay',
        '#zv-marks-explorer',
        '#zv-translation-popup',
        '#zv-flash-panel',
      ].join(','));
    } catch (_) {}
    return false;
  },

  _nativeEditableFocused(reader, event, pdfWin) {
    try {
      const t = this._realEventTarget(event);
      if ((this._isEditableNode(t) || this._inFindPopup(t)) && !this._isOwnOverlayNode(t)) return true;
      const a1 = this._deepActiveElement(reader?._iframeWindow?.document);
      if ((this._isEditableNode(a1) || this._inFindPopup(a1)) && !this._isOwnOverlayNode(a1)) return true;
      const a2 = this._deepActiveElement(pdfWin?.document);
      if ((this._isEditableNode(a2) || this._inFindPopup(a2)) && !this._isOwnOverlayNode(a2)) return true;
    } catch (_) {}
    return false;
  },

  /**
   * Whether the Weavero plugin is waiting on a pick in one of this reader's
   * views: an outline pin following the pointer (.wv-pin-ghost) or the region
   * editor's Save/Cancel bar (.wv-region-bar).  Weavero reads Escape (cancel)
   * and Enter (save) on the view's document, below the window-level capture
   * listener here, so those two keys must pass through untouched meanwhile.
   */
  _weaveroPickActive(reader) {
    const ir = reader?._internalReader;
    return [ir?._primaryView, ir?._secondaryView].some((view) => {
      try {
        return !!view?._iframeWindow?.document?.querySelector('.wv-pin-ghost, .wv-region-bar');
      } catch (_) {}
      return false;
    });
  },

  /** Whether a node is inside Zotero's native find popup. */
  _inFindPopup(el) {
    try { return !!el?.closest?.('.find-popup'); } catch (_) {}
    return false;
  },

  /**
   * Route a main-window keydown into the selected reader.  After a Zotero
   * restart, restored reader tabs keep focus on the main window's <browser>
   * element — the PDF iframe never receives focus, so its own keydown
   * handler is never invoked and only J/K (special-cased in the main window
   * handler) work.  This forwards every other key (hjkl, `x, <space>…)
   * to the reader's _onKeyDown and then focuses the PDF iframe, so the
   * first keypress acts as the "click" and every later key flows straight
   * into the iframe.  Unbound keys pass through untouched (no preventDefault).
   */
  _forwardReaderKey(e, win) {
    try {
      const tabID = win?.Zotero_Tabs?.selectedID;
      if (!tabID) {
        Zotero.debug('[ZoteroVim] _forwardReaderKey: no selected tab');
        return;
      }
      const reader = Zotero.Reader.getByTabID?.(tabID);
      if (!reader) {
        Zotero.debug('[ZoteroVim] _forwardReaderKey: no reader for tab ' + tabID);
        return;
      }
      this._ensureReaderInjected(reader);
      const state = this._readerState.get(reader._instanceID);
      if (!state) {
        Zotero.debug('[ZoteroVim] _forwardReaderKey: no state for ' + reader._instanceID);
        return;
      }
      const help = this._shortcutHelpForWindow?.(win);
      if (help) { this._onShortcutHelpKeyDown(e, help); return; }
      const pdfWin = state.activePdfWin || this._activeReaderPdfWin(reader) || state.pdfWin;
      // A real editable (native or shadow-DOM, e.g. the review board) has
      // focus — leave the keystroke alone; do not steal focus to the PDF iframe.
      if (this._nativeEditableFocused(reader, e, pdfWin)) return;
      if (!pdfWin) {
        Zotero.debug('[ZoteroVim] _forwardReaderKey: no pdfWin for ' + reader._instanceID);
        return;
      }
      // A chrome-level forwarded key must not move focus out of our tree or
      // search input before the reader decides which UI owns the command.
      const outlineFocused = state.outlineExplorerOpen
        && this._readerOutlineExplorerFocused(state, pdfWin);
      if (!state._outlinePicker && !outlineFocused) {
        try { pdfWin.focus(); } catch (_) {}
      }
      this._onKeyDown(e, reader, state, pdfWin);
    } catch (err) {
      Zotero.debug('[ZoteroVim] _forwardReaderKey error: ' + err);
    }
  },

  _syncReaderPdfViewListeners(reader, state) {
    if (!state?._pdfViewHandlers) return;
    this._syncJumplist?.(reader, state);
    this._syncShortcutHelp?.(state);
    this._syncReaderThemePicker(state);
    if (state._readerFlash && !this._readerFlashCurrent(state)) {
      this._closeReaderFlash(state, false);
    }
    if (state._readerLinkHints && !this._readerLinkHintsCurrent(state, state._readerLinkHints)) {
      this._closeReaderLinkHints?.(state);
    }

    const primaryWin = reader?._internalReader?._primaryView?._iframeWindow;
    const secondaryWin = reader?._internalReader?._secondaryView?._iframeWindow;
    const wantedWins = [primaryWin, secondaryWin].filter(Boolean);

    if (state.activePdfWin && !wantedWins.includes(state.activePdfWin)) {
      state.activePdfWin = primaryWin || secondaryWin || null;
    }

    for (const [viewWin, handlers] of state._pdfViewHandlers.entries()) {
      if (wantedWins.includes(viewWin)) continue;
      if (state._readerFlash?.pdfWin === viewWin) {
        this._closeReaderFlash(state, false);
      }
      if (state._translationPopup?.pdfWin === viewWin) {
        this._closeTranslationPopup(state, false);
      }
      if (state._outlinePicker?.pdfWin === viewWin) {
        this._closeReaderOutlinePicker(state, false);
      }
      if (state._outlineExplorerPdfWin === viewWin) {
        this._closeReaderOutlineExplorer(state);
      }
      try { viewWin.removeEventListener('keydown', handlers.keyDown, true); } catch (_) {}
      try { viewWin.removeEventListener('keyup', handlers.keyUp, true); } catch (_) {}
      try { viewWin.removeEventListener('blur', handlers.blur, true); } catch (_) {}
      try { viewWin.removeEventListener('pointerdown', handlers.pointerdown, true); } catch (_) {}
      try { viewWin.removeEventListener('resize', handlers.resize, { passive: true }); } catch (_) {}
      try {
        viewWin.document.removeEventListener('selectionchange', handlers.selection);
        viewWin.document.removeEventListener('copy', handlers.copy, true);
      } catch (_) {}
      try { handlers.scrollEl?.removeEventListener('scroll', handlers.scroll, { passive: true }); } catch (_) {}
      try { this._clearOrderedReaderVisual?.(state, viewWin); } catch (_) {}
      try { this._clearReaderJumpCue?.(state, viewWin); } catch (_) {}
      state._pdfViewHandlers.delete(viewWin);
    }

    for (const viewWin of wantedWins) {
      if (state._pdfViewHandlers.has(viewWin)) continue;

      this._injectSelectionCSS(viewWin);
      const handlers = {
        keyDown: (e) => this._onKeyDown(e, reader, state, viewWin),
        keyUp: (e) => this._onKeyUp(e, state, viewWin),
        blur: (event) => {
          this._stopSmoothHoldScroll(state, viewWin);
          if (event?.target === viewWin) {
            state._readerJumpRequest = null;
            this._closeReaderLinkHints?.(state, viewWin);
          }
          if (state.cursorFindPending) {
            state.cursorFindPending = null;
            this._updateIndicator(state);
          }
        },
        pointerdown: (event) => {
          if (event.button === 0) state._readerJumpRequest = null;
          this._closeReaderLinkHints?.(state);
          if (event.button === 0 && !state._readerFlash && !state._translationPopup
              && event.target?.closest?.('.page')) {
            this._clearOrderedReaderVisual(state, viewWin);
          }
        },
        copy: (event) => this._copyOrderedReaderSelection?.(event, state, viewWin),
        selection: () => {
          try {
            const sel = viewWin.getSelection?.();
            if (state.mode === 'cursor' && sel?.isCollapsed
                && sel.focusNode?.nodeType === 3) {
              state.visualCursor = {
                textNode: sel.focusNode,
                offset: sel.focusOffset,
              };
            }
            if (!sel || sel.isCollapsed) state.selectionParams = null;
            if (state.mode === 'visual' && !state._statusActive
                && viewWin === (state.activePdfWin || state.pdfWin)) this._updateIndicator(state);
          } catch (_) {}
        },
        scroll: () => {
          this._refreshReaderFlash?.(state, viewWin);
          this._closeReaderLinkHints?.(state, viewWin);
          if (state.hintMode) {
            this._repositionHintBadges(state, viewWin);
          }
          if (state.mode === 'visual' || state.mode === 'cursor') {
            this._updateVisualCursor(state, viewWin, { autoPan: false });
          }
          this._showReaderProgress(state, viewWin);
        },
        resize: () => {
          this._refreshReaderFlash?.(state, viewWin);
          this._closeReaderLinkHints?.(state, viewWin);
          if (state.hintMode) {
            this._repositionHintBadges(state, viewWin);
          }
        },
        scrollEl: null,
      };

      try { viewWin.addEventListener('keydown', handlers.keyDown, true); } catch (_) {}
      try { viewWin.addEventListener('keyup', handlers.keyUp, true); } catch (_) {}
      try { viewWin.addEventListener('blur', handlers.blur, true); } catch (_) {}
      try { viewWin.addEventListener('pointerdown', handlers.pointerdown, true); } catch (_) {}
      try {
        viewWin.document.addEventListener('selectionchange', handlers.selection);
        viewWin.document.addEventListener('copy', handlers.copy, true);
      } catch (_) {}
      try { viewWin.addEventListener('resize', handlers.resize, { passive: true }); } catch (_) {}
      try {
        handlers.scrollEl = viewWin.document.getElementById('viewerContainer')
          || viewWin.document.querySelector('.pdfViewer');
        handlers.scrollEl?.addEventListener('scroll', handlers.scroll, { passive: true });
      } catch (_) {}

      state._pdfViewHandlers.set(viewWin, handlers);
    }

    this._patchReaderKeyForwarding(reader, state);
    this._patchReaderTextAnnotationFocus(reader, state);
    try { this._syncReaderSplitGutters?.(reader, state); } catch (e) {
      Zotero.debug('[ZoteroVim] split gutter sync: ' + e);
    }
    try { this._syncReaderFocusCue?.(reader, state); } catch (e) {
      Zotero.debug('[ZoteroVim] focus cue sync: ' + e);
    }
    const progressMode = this.getReaderProgressMode();
    if (state._progressPreference !== progressMode) {
      state._progressPreference = progressMode;
      state._progressVisible = false;
      clearTimeout(state._progressTimer);
      if (!state._statusActive) this._updateIndicator(state);
    }
    if (progressMode === 'always'
        && !state._statusActive && state.indicatorEl?.style.display === 'none') {
      this._updateIndicator(state);
    }
    try { this._syncReaderSplitFocus?.(reader, state); } catch (e) {
      Zotero.debug('[ZoteroVim] split focus sync: ' + e);
    }
  },

  /**
   * Patch Zotero's reader views (PDF.js PdfView instances) so that keydown
   * events they forward to the reader app's KeyboardManager are dropped when
   * vim consumes the key.  Without this, Zotero's built-in shortcuts (Read
   * Aloud on 'l'/'r', hand tool on 'h', pointer tool on 's', find on Ctrl+F,
   * …) fire even though vim already handled the key — the forwarding is a
   * direct JS call (view._onKeyDown) that DOM stopPropagation cannot stop.
   *
   * Re-applied periodically by _syncReaderPdfViewListeners() so that it
   * survives view recreation (file switches, split-view toggles) and readers
   * restored from a previous session (where Zotero's keydown listener on the
   * PDF.js window is registered before ours).
   */
  _patchReaderKeyForwarding(reader, state) {
    try {
      const internal = reader?._internalReader;
      const views = [internal?._primaryView, internal?._secondaryView];
      for (let view of views) {
        if (!view) continue;
        // Work on the raw content object — assignments through an Xray would
        // only touch the Xray shadow, not the view Zotero actually calls.
        try { view = Components.utils.unwrap(view); } catch (_) {}
        const patches = state.zvKeyPatches = state.zvKeyPatches || new Map();
        // Patch each view only once.  No re-checking: comparing the installed
        // wrapper across the chrome/content boundary can never yield object
        // identity, so re-checking caused an endless re-patch loop that both
        // spammed the log and nested wrappers on every tick.  Zotero never
        // replaces _onKeyDown on a live view, and view recreation is handled
        // by the per-view patch map.
        if (patches.has(view)) continue;
        if (typeof view._onKeyDown !== 'function') continue;
        const zv = this;
        const orig = view._onKeyDown;
        const wrapperFn = function (event) {
          try {
            // A native reader.html editor has DOM focus — keep Zotero's own
            // shortcut handling quiet too (OS focus may still sit in this
            // PDF window), so the keystroke never reaches the KeyboardManager.
            if (zv._nativeEditableFocused(reader, event, view._iframeWindow)) return;
            const keyStr = zv._keyString(event);
            if (zv._readerConsumesKey(state, keyStr, view._iframeWindow)) return;
          } catch (_) {}
          return orig.call(view, event);
        };
        let exported;
        try {
          // Export the wrapper into the content compartment so the reader
          // React app can invoke it without a security error.
          exported = Components.utils.exportFunction(wrapperFn, view);
        } catch (_) {
          exported = wrapperFn;
        }
        view._onKeyDown = exported;
        patches.set(view, { orig, exported });
      }
    } catch (e) {
      Zotero.debug('[ZoteroVim] _patchReaderKeyForwarding error: ' + e);
    }
  },

  /**
   * Make Zotero treat the plugin's comment-overlay textarea as its own
   * focused text annotation while it has focus.
   *
   * Zotero 9's PdfView._handleKeyDown() is a bound capture listener on the
   * PDF iframe window that runs before anything we can register, and it
   * opens the annotation popup on plain Enter BEFORE calling view._onKeyDown
   * (which our _patchReaderKeyForwarding wraps) — so that wrapper can never
   * see Enter.  _handleKeyDown() early-returns on
   * `this._textAnnotationFocused()`, which is a dynamic method call we CAN
   * intercept: while our textarea is focused the wrapper returns true and
   * Zotero skips all its key/pointer handling — no popup, and its
   * preventDefault() no longer eats the native Enter newline.
   *
   * Re-applied periodically by _syncReaderPdfViewListeners() (view
   * recreation, restored sessions); views without the method (EPUB/snapshot)
   * are skipped.
   */
  _patchReaderTextAnnotationFocus(reader, state) {
    try {
      const internal = reader?._internalReader;
      const views = [internal?._primaryView, internal?._secondaryView];
      for (let view of views) {
        if (!view) continue;
        try { view = Components.utils.unwrap(view); } catch (_) {}
        const patches = state.zvTextFocusPatches = state.zvTextFocusPatches || new Map();
        // Patch once per view — see the note in _patchReaderKeyForwarding on
        // why re-checking the installed wrapper is impossible cross-compartment
        // and caused an endless re-patch loop.
        if (patches.has(view)) continue;
        if (typeof view._textAnnotationFocused !== 'function') continue;
        const zv = this;
        const orig = view._textAnnotationFocused;
        const wrapperFn = function () {
          try {
            if (zv._shortcutHelpForWindow?.(reader._window
                || reader._iframe?.ownerDocument?.defaultView)) return true;
            if (state._translationPopup?.pdfWin === view._iframeWindow
                || state._readerFlash?.pdfWin === view._iframeWindow) return true;
            if (state._outlinePicker?.pdfWin === view._iframeWindow
                || zv._readerOutlineExplorerFocused(state, view._iframeWindow)) return true;
            if (state._readerLinkHints?.pdfWin === view._iframeWindow) return true;
            const input = state._commentOverlayInput;
            if (input?.isConnected
                && view._iframeWindow?.document?.activeElement === input) {
              return true;
            }
          } catch (_) {}
          return orig.call(view);
        };
        let exported;
        try {
          exported = Components.utils.exportFunction(wrapperFn, view);
        } catch (_) {
          exported = wrapperFn;
        }
        view._textAnnotationFocused = exported;
        patches.set(view, { orig, exported });
      }
    } catch (e) {
      Zotero.debug('[ZoteroVim] _patchReaderTextAnnotationFocus error: ' + e);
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
      const textFocusPatches = state?.zvTextFocusPatches;
      if (textFocusPatches) {
        for (const [view, patch] of textFocusPatches) {
          try {
            if (view && patch && typeof patch.orig === 'function') {
              view._textAnnotationFocused = patch.orig;
            }
          } catch (_) {}
        }
        textFocusPatches.clear();
      }
    } catch (e) {
      Zotero.debug('[ZoteroVim] _restoreReaderKeyForwarding error: ' + e);
    }
  },

  _clearReaderPdfViewListeners(state) {
    if (state) state._readerSplitFocus = null;
    if (!state?._pdfViewHandlers) return;
    for (const [viewWin, handlers] of state._pdfViewHandlers.entries()) {
      try { viewWin.removeEventListener('keydown', handlers.keyDown, true); } catch (_) {}
      try { viewWin.removeEventListener('keyup', handlers.keyUp, true); } catch (_) {}
      try { viewWin.removeEventListener('blur', handlers.blur, true); } catch (_) {}
      try { viewWin.removeEventListener('pointerdown', handlers.pointerdown, true); } catch (_) {}
      try { viewWin.removeEventListener('resize', handlers.resize, { passive: true }); } catch (_) {}
      try {
        viewWin.document.removeEventListener('selectionchange', handlers.selection);
        viewWin.document.removeEventListener('copy', handlers.copy, true);
      } catch (_) {}
      try { handlers.scrollEl?.removeEventListener('scroll', handlers.scroll, { passive: true }); } catch (_) {}
      try { this._clearReaderJumpCue?.(state, viewWin); } catch (_) {}
    }
    state._pdfViewHandlers.clear();
  },

  // ── Mode indicator ────────────────────────────────────────────────────────

  _createModeIndicator(doc) {
    const el = doc.createElement('div');
    el.id = 'zotero-vim-mode-indicator';
    el.setAttribute('style', [
      'position:fixed', 'bottom:10px', 'right:14px', 'z-index:9999',
      'font:600 11px/1.5 monospace', 'color:var(--zv-theme-text, #edf0f5)',
      'background:var(--zv-theme-surface, #23262d)', 'padding:2px 8px',
      'border:1px solid var(--zv-theme-border, #49515e)', 'border-inline-start-width:3px',
      'border-radius:6px', 'box-shadow:0 1px 4px #0003',
      'max-width:calc(100% - 28px)', 'box-sizing:border-box', 'overflow-wrap:anywhere',
      'pointer-events:none', 'display:none', 'user-select:none',
    ].join(';'));
    doc.body?.appendChild(el);
    return el;
  },

  /** Inject CSS into the PDF.js iframe to ensure text is selectable. */
  _injectSelectionCSS(pdfWin) {
    try {
      const doc = pdfWin.document;
      this._attachTheme(doc);
      if (doc.getElementById('zv-sel-css')) return;
      const s = doc.createElement('style');
      s.id = 'zv-sel-css';
      s.textContent = [
        // Force user-select on the text layer so programmatic selection shows.
        '.textLayer { user-select: text !important; -moz-user-select: text !important; }',
        '.textLayer span { user-select: text !important; cursor: text !important; }',
        // Use the same colors for native selection and the Flash preview.
        ':root { --zv-selection-rgb: var(--zv-theme-selection-rgb, 0, 140, 255); --zv-selection-opacity: var(--zv-theme-selection-opacity, 0.6); }',
        '@media (prefers-color-scheme: dark) {',
        '  :root { --zv-selection-rgb: var(--zv-theme-selection-rgb, 255, 180, 0); --zv-selection-opacity: var(--zv-theme-selection-opacity, 0.75); }',
        '}',
        '.textLayer ::selection {',
        '  background-color: rgba(var(--zv-selection-rgb), var(--zv-selection-opacity)) !important;',
        '  color: inherit !important;',
        '}',
        '.textLayer ::highlight(zv-flash-selection) {',
        '  background-color: rgba(var(--zv-selection-rgb), var(--zv-selection-opacity));',
        '}',
        '.zv-flash-selection-preview {',
        '  opacity: calc(var(--zv-selection-opacity) * var(--zv-flash-text-layer-opacity, 1));',
        '}',
        '.zv-flash-selection-rect { background-color: rgb(var(--zv-selection-rgb)); }',
        ':root[data-zv-flash-preview] .textLayer ::selection { background: transparent !important; }',
        // Brief outline around a followed link/heading target (link hints).
        '.page[data-zv-jump-cue]::before {',
        '  content: ""; display: block; position: absolute; inset: var(--zv-jump-cue-inset);',
        '  pointer-events: none; z-index: 8; border-radius: 7px;',
        '  background: var(--zv-theme-accent-faint, rgba(68, 196, 185, 0.08)); outline: 2px solid var(--zv-theme-accent, #208d86); outline-offset: 4px;',
        '  box-shadow: 0 0 0 6px var(--zv-theme-control, rgba(247, 255, 254, 0.78)), 0 0 15px var(--zv-theme-accent-tint, rgba(26, 119, 114, 0.25));',
        '  animation: zv-jump-cue-fade 1.4s ease-out both;',
        '}',
        '@keyframes zv-jump-cue-fade { 0%, 55% { opacity: 1; } 100% { opacity: 0; } }',
        '@media (prefers-reduced-motion: reduce) {',
        '  .page[data-zv-jump-cue]::before { animation: none; }',
        '}',
        // Blinking cursor animation for visual mode.
        '@keyframes zv-cursor-blink {',
        '  0%, 100% { opacity: 1; }',
        '  50% { opacity: 0; }',
        '}',
      ].join('\n');
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) {
      Zotero.debug('[ZoteroVim] _injectSelectionCSS error: ' + e);
    }
  },

  _setIndicatorTone(el, role) {
    const fallback = {
      accent: '#a7c3ed', hint: '#e5c58e', success: '#a6c9b6',
      danger: '#efaeb4', border: '#49515e',
    };
    el.style.borderInlineStartColor = 'var(--zv-theme-' + role + ', ' + fallback[role] + ')';
  },

  _statusIndicatorTone(message) {
    if (message.startsWith('✗')) return 'danger';
    if (message.startsWith('✓') || message.startsWith('-- NOTE INSERT')) return 'success';
    if (message.startsWith('-- NOTE NORMAL')) return 'border';
    return 'accent';
  },

  /** Briefly flash a message in the mode indicator (for visible debugging). */
  _showStatus(state, msg, ms = 2000) {
    if (!state.indicatorEl) return;
    const el = state.indicatorEl;
    el.style.display = 'block';
    el.textContent = msg;
    el.style.fontWeight = '600';
    state._statusActive = true;
    this._setIndicatorTone(el, this._statusIndicatorTone(msg));
    clearTimeout(state._statusTimer);
    state._statusTimer = setTimeout(() => {
      state._statusActive = false;
      if (state.mode === 'normal') el.style.display = 'none';
      this._updateIndicator(state);  // restore mode/progress colour
    }, ms);
  },

  _setMode(state, mode) {
    if (mode !== state.mode) this._closeReaderFlash?.(state, false);
    if (mode !== 'visual' && mode !== 'cursor') state._flashSelection = null;
    if (mode !== 'visual') this._clearOrderedReaderVisual?.(state);
    if (state._outlinePicker && mode !== state.mode) {
      this._closeReaderOutlinePicker(state, false);
    }
    if (state._translationPopup && mode !== state.mode) {
      this._closeTranslationPopup(state, false);
    }
    if (mode !== state.mode) this._closeReaderLinkHints?.(state);
    if (mode !== 'normal') this._stopSmoothHoldScroll(state, state.pdfWin);
    // Leaving insert mode invalidates any insert session that is still being
    // prepared asynchronously, so an Esc during annotation-item resolution
    // cannot make the comment overlay reappear afterwards.
    if (state.mode === 'insert' && mode !== 'insert') {
      state._insertSessionID = (state._insertSessionID || 0) + 1;
    }
    state.mode = mode;
    if (mode !== 'cursor') state.cursorFindPending = null;
    // Stop the insert-mode focus watchdog when leaving insert mode.
    if (mode !== 'insert') {
      clearTimeout(state.insertWatchdog);
      state.insertWatchdog = null;
    }
    state.keyBuffer = '';
    clearTimeout(state.keyTimeout);
    state.keyTimeout = null;
    if (state.hintMode) this._clearVisualHints(state, state.pdfWin);
    // Remove visual cursor whenever leaving visual mode.
    if (mode !== 'visual' && state.pdfWin) {
      try {
        for (const el of state.pdfWin.document.querySelectorAll('[data-zv-cursor]')) el.remove();
      } catch (_) {}
    }
    if (mode === 'cursor') this._ensureCursorCaret(state, state.pdfWin);
    this._updateIndicator(state);
    this._hideSpacekeys(state);
  },

  /** Describe the selection in the active PDF pane and its available actions. */
  _readerVisualIndicator(state, buffer) {
    const pdfWin = state.activePdfWin || state.pdfWin;
    if (!pdfWin) return '';
    const text = this._readerSelectedText(state, pdfWin);
    let count = 0;
    for (const _ of text) count++;
    const zh = this._isZhLocale();
    const unit = count === 1 && this._uiLanguage() === 'en' ? 'char'
      : this._uiText('zv.ui.characters', zh ? '字符' : 'chars');
    const length = count + ' ' + unit;
    if (!count || buffer) return length;

    const bindings = this.getBindings();
    const visualKeys = Object.keys(bindings).filter(key => key.startsWith('visual:'));
    const annotate = visualKeys.some(key => key.startsWith('visual:z')
      && /^(highlight|underline|addNote)/.test(bindings[key]));
    const hints = [];
    for (const [preferred, action, label, en, cn] of [
      ['y', 'copySelection', 'copy', 'Copy', '复制'],
      ['i', 'addNote', 'comment', 'Comment', '批注'],
      ['z', '', 'annotate', 'Annotate', '标注'],
      ['t', 'translateSelection', 'translate', 'Translate', '翻译'],
    ]) {
      let key = preferred;
      if (action && bindings['visual:' + preferred] !== action) {
        key = visualKeys.find(key => bindings[key] === action)?.slice('visual:'.length);
      }
      if (key && (action || annotate)) {
        hints.push((this._shortcutKeyDisplay?.(key) || key) + ' ' + this._uiText('zv.ui.' + label, zh ? cn : en));
      }
    }
    return [length, ...hints].join(' · ');
  },

  /** Refresh the mode indicator text (mode + any pending key buffer). */
  _updateIndicator(state, bufferOverride) {
    if (!state.indicatorEl) return;
    const mode   = state.mode;
    const buffer = bufferOverride !== undefined ? bufferOverride : state.keyBuffer;
    const progressMode = this.getReaderProgressMode();
    const progressText = progressMode === 'off' ? '' : this._readerProgressText(state);
    const progress = progressText
      && (progressMode === 'always'
          || (progressMode === 'transient' && state._progressVisible))
      ? progressText : '';
    if (mode === 'normal' && !buffer && !state.countBuffer) {
      if (!progress) {
        state.indicatorEl.style.display = 'none';
        return;
      }
      state.indicatorEl.style.display = 'block';
      state.indicatorEl.textContent = progress;
      this._setIndicatorTone(state.indicatorEl, 'border');
      state.indicatorEl.style.fontWeight = 'normal';
      return;
    }
    state.indicatorEl.style.display = 'block';
    const prefix = (state.countBuffer && mode === 'normal') ? state.countBuffer : '';
    const body = state._readerBodyText && (mode === 'visual' || mode === 'cursor')
      ? (this._isZhLocale() ? ' · ' : ' ')
        + this._uiText('zv.ui.body', this._isZhLocale() ? '正文' : 'BODY') : '';
    const visual = mode === 'visual' ? this._readerVisualIndicator(state, buffer) : '';
    const label = '-- ' + mode.toUpperCase() + body + ' --'
      + (prefix || buffer ? '  ' + prefix + buffer : '')
      + (visual ? '  ·  ' + visual : '')
      + (progress ? '  ·  ' + progress : '');
    if (state.indicatorEl.textContent !== label) state.indicatorEl.textContent = label;
    state.indicatorEl.style.fontWeight = '600';
    const tone = { visual: 'accent', cursor: 'hint', insert: 'success' };
    this._setIndicatorTone(state.indicatorEl, tone[mode] || 'border');
  },

  _readerProgressText(state) {
    try {
      const app = state?.activePdfWin?.PDFViewerApplication
        || state?.pdfWin?.PDFViewerApplication;
      const current = Number(app?.pdfViewer?.currentPageNumber);
      const total = Number(app?.pdfDocument?.numPages);
      if (!Number.isFinite(current) || !Number.isFinite(total) || total < 1) return '';
      const page = Math.max(1, Math.min(total, Math.round(current)));
      return page + '/' + total + ' · ' + Math.round(page / total * 100) + '%';
    } catch (_) {
      return '';
    }
  },

  /** Show unobtrusive progress after navigation; always mode stays visible. */
  _showReaderProgress(state, pdfWin) {
    const mode = this.getReaderProgressMode();
    state._progressPreference = mode;
    if (mode === 'off') {
      state._progressVisible = false;
      clearTimeout(state._progressTimer);
      if (!state._statusActive) this._updateIndicator(state);
      return;
    }
    // Loading/zooming a background split also emits scroll. Progress must
    // never change which pane will receive the next forwarded Vim key.
    const active = state.activePdfWin || state.pdfWin;
    if (pdfWin && active && pdfWin !== active) return;
    clearTimeout(state._progressTimer);
    state._progressVisible = mode === 'transient';
    if (!state._statusActive) this._updateIndicator(state);
    if (mode === 'transient') {
      state._progressTimer = setTimeout(() => {
        state._progressVisible = false;
        if (!state._statusActive) this._updateIndicator(state);
      }, 1000);
    }
  },

  // ── Key handling ──────────────────────────────────────────────────────────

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

    // Immediate response on keydown so short taps still feel consistent.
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

      if (!hold.lastTS) {
        hold.lastTS = ts;
      }
      const dt = Math.min(0.05, Math.max(0.001, (ts - hold.lastTS) / 1000));
      hold.lastTS = ts;

      if (hold.active) {
        if (frameConfig.mode === 'follow') {
          // Constant-velocity mode: no acceleration curve.
          hold.speed = frameConfig.followSpeed;
        } else {
          hold.speed = Math.min(frameConfig.maxSpeed, Math.max(frameConfig.initialSpeed, hold.speed + frameConfig.acceleration * dt));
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

  _stopSmoothHoldScroll(state, pdfWin, immediate = true) {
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
    if (!this.isSmoothScrollEnabled()) return;
    if (!['j', 'k', 'H', 'L'].includes(event.key)) return;
    if (state?.smoothHold?.key === event.key) {
      const config = this.getSmoothScrollConfig();
      // Follow mode stops instantly by design; trapezoid decelerates unless
      // "stop immediately on release" is enabled.
      const immediate = config.mode === 'follow' || !!config.stopOnRelease;
      this._stopSmoothHoldScroll(state, pdfWin, immediate);
    }
  },

  /**
   * Show a "PDF loading…" status when a scroll action runs while the PDF
   * document has not finished loading (rate-limited to once per 2 s).
   * Only page-based (PDF) views are gated on pdfDocument — EPUB/snapshot
   * scroll containers are not.  Called from both the smooth-hold path and
   * the classic scroll path in _executeAction.
   */
  _maybePdfLoadingStatus(state, pdfWin) {
    try {
      // Only PDF.js views have a pdfViewer. EPUB/snapshot views also pass
      // _viewHasPageNav() (EPUB has page navigation), but they never expose
      // PDFViewerApplication.pdfViewer and must not show the PDF loading hint.
      const pdfApp = pdfWin.PDFViewerApplication;
      if (!pdfApp?.pdfViewer) return;
      if (pdfApp.pdfDocument) return;
      const now = Date.now();
      if (state._scrollDuringLoadTS && now - state._scrollDuringLoadTS < 2000) return;
      state._scrollDuringLoadTS = now;
      this._showStatus(state, 'PDF loading…', 1500);
    } catch (_) {}
  },

  _onKeyDown(event, reader, state, pdfWin) {
    const help = this._shortcutHelpForWindow?.(reader?._window
      || reader?._iframe?.ownerDocument?.defaultView);
    if (help) { this._onShortcutHelpKeyDown(event, help); return; }
    if (state._readerFlash) {
      if (state._readerFlash.pdfWin === pdfWin) {
        if (this._readerFlashCurrent(state)) this._onReaderFlashKeyDown(event, state);
        else {
          this._closeReaderFlash(state, false);
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      this._closeReaderFlash(state, false);
    }
    if (state._orderedVisual && state._orderedVisual.pdfWin !== pdfWin) {
      this._clearOrderedReaderVisual(state);
    }
    state.activePdfWin = pdfWin || state.activePdfWin;

    // TOC fuzzy picker: intercept navigation keys even while its input has
    // focus (the search box lives in the PDF.js document, not the reader one).
    if (state.tocPickerOpen) {
      this._onTOCPickerKeyDown(event, state, pdfWin);
      return;
    }

    // Heading picker: its input lives in the PDF document too, so it must be
    // handled before the native-editable guard.
    if (state._outlinePicker?.pdfWin === pdfWin) {
      this._onReaderOutlinePickerKeyDown(event, state);
      return;
    }

    // While a Zotero-native editor (annotation popup / sidebar comment /
    // find input) has DOM focus, the plugin is completely inert: it must
    // never consume keys or move focus, otherwise typing in Zotero's own
    // editors loses focus.  Open link hints close rather than linger.
    if (this._nativeEditableFocused(reader, event, pdfWin)) {
      this._closeReaderLinkHints?.(state);
      return;
    }

    if ((event.key === 'Escape' || event.key === 'Enter') && this._weaveroPickActive(reader)) {
      return;
    }

    this._onReaderFocusCueEvent?.(state, { kind: 'pdf', win: pdfWin }, event);

    if (state._translationPopup) {
      this._onTranslationPopupKeyDown(event, state);
      return;
    }

    // Visible-link hints (f): labels pick a link, annotation or citation.
    // Keys the hint system does not own fall through to normal mode after it
    // closes, matching upstream.
    if (state._readerLinkHints) {
      if (this._onReaderLinkHintKeyDown(event, state, pdfWin)) return;
    }
    if (this._onReaderThemePickerKeyDown(event, state)) return;

    if (state.outlineExplorerOpen && this._readerOutlineExplorerFocused(state, pdfWin)) {
      if (this._onReaderOutlineExplorerKeyDown(event, reader, state, pdfWin)) {
        return;
      }
    }

    if (state.marksExplorerOpen) {
      if (this._onReaderMarksExplorerKeyDown(event, reader, state, pdfWin)) {
        return;
      }
    }

    // Hint mode: user is picking a selection starting point.  Coarse stage
    // (sentence starts) → fine stage (word starts inside the sentence).
    // Typed prefixes dim the consumed letters and hide non-matching badges;
    // a full label or a uniquely matching prefix activates immediately.
    if (state.hintMode) {
      const cursorFindPrefix = state.hintTargetMode === 'cursor'
        && ['f', 'F', 't', 'T'].includes(event.key);
      const visualObjectPrefix = state.hintTargetMode === 'visual'
        && state.hintStage === 'coarse' && event.key === 'i';
      if (cursorFindPrefix) {
        if (state.hintStage === 'fine' && state.hintSelected) {
          this._activateHint(state, pdfWin, state.hintSelected);
        } else {
          this._clearVisualHints(state, pdfWin);
          this._placeCursorNearViewportCenter(state, pdfWin);
        }
      } else if (visualObjectPrefix) {
        this._clearVisualHints(state, pdfWin);
        this._placeCursorNearViewportCenter(state, pdfWin);
      } else {
        event.preventDefault();
        event.stopImmediatePropagation();
        const key = event.key;
        if (key === 'Escape') {
          if (state.hintStage === 'fine') {
            // Fine → back to coarse sentence-start hints.
            this._showVisualHints(state, pdfWin, state.hintTargetMode);
          } else {
            this._clearVisualHints(state, pdfWin);
            this._setMode(state, 'normal');
          }
        } else if (key === 'Backspace') {
          state.hintBuffer = state.hintBuffer.slice(0, -1);
          this._refreshHintBadges(state, pdfWin);
        } else if (/^[a-zA-Z]$/.test(key)) {
          const next = state.hintBuffer + this._hintKey(key);
          const matches = state.hintBadges.filter(b => b.label.startsWith(next));
          if (!matches.length) {
            state.hintBuffer = '';
            this._refreshHintBadges(state, pdfWin);
            this._showStatus(state, '✗ no hint: ' + next, 900);
            return;
          }
          state.hintBuffer = next;
          this._refreshHintBadges(state, pdfWin);
          const exact = matches.find(b => b.label === next);
          if (exact || matches.length === 1) {
            this._activateHint(state, pdfWin, exact || matches[0]);
          }
        }
        return;
      }
    }

    // Insert mode: pass through except explicitly bound single-key shortcuts.
    // If the annotation comment overlay is open, treat the keyboard as Insert
    // regardless of the nominal mode: the user is typing a comment, so
    // normal-mode bindings (v, d, j, …) must never fire.
    const commentOverlayOpen = !!(state._commentOverlayInput && state._commentOverlayInput.isConnected);
    if (state.mode === 'insert' || commentOverlayOpen) {
      const k = this._keyString(event);
      const action = this.getBindings()['insert:' + k];
      if (action) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (action === 'exitMode') this._exitAnnotationInsert(state, reader);
        else this._executeAction(action, reader, state, pdfWin);
        return;
      }
      // While the plugin's own comment overlay is open, keep Zotero's
      // same-window capture listener from also acting on the key (Enter
      // opens the annotation popup, Backspace deletes the annotation).
      // stopImmediatePropagation without preventDefault: the textarea still
      // receives the native keystroke.
      const t = event.target;
      if (commentOverlayOpen && t === state._commentOverlayInput) {
        event.stopImmediatePropagation();
      }
      return;
    }

    // Ignore when a form element is focused (pierce shadow DOM: review board, …).
    if (this._isEditableNode(this._realEventTarget(event))) return;

    const holdSpec = this._smoothHoldSpecForEvent(event, state);
    if (holdSpec) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this._startSmoothHoldScroll(state, pdfWin, holdSpec);
      this._maybePdfLoadingStatus(state, pdfWin);
      return;
    }

    const keyStr = this._keyString(event);
    if (!keyStr) return;

    // Escape cancels a pending leader chord and hides the options popup.
    if (keyStr === 'escape' && state.keyBuffer
        && state.keyBuffer.charAt(0) === this.getLeaderKey()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      state.keyBuffer = '';
      state.countBuffer = '';
      clearTimeout(state.keyTimeout);
      state.keyTimeout = null;
      this._updateIndicator(state);
      this._hideSpacekeys(state);
      return;
    }

    // A pending bracket chord is cancelled by Escape instead of turning into
    // an annotation jump (the bare bracket only fires on timeout).
    if (keyStr === 'escape' && this._isReaderBracketPrefix(state.mode + ':', state.keyBuffer)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      state.keyBuffer = '';
      state.countBuffer = '';
      clearTimeout(state.keyTimeout);
      state.keyTimeout = null;
      this._updateIndicator(state);
      return;
    }

    // Cursor f/F/t/T consumes the next literal character rather than looking
    // it up as another binding. Escape cancels the pending find in place.
    if (state.mode === 'cursor' && state.cursorFindPending) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const pending = state.cursorFindPending;
      // Zotero can deliver the command key twice through its reader
      // forwarding path.  Do not mistake that second copy for the literal
      // character argument (which made f/F/t/T appear to cancel at random).
      if (event.key === pending.motion
          && (event.repeat || Date.now() - pending.startedAt < 35)) {
        return;
      }
      state.cursorFindPending = null;
      if (keyStr !== 'escape' && !event.ctrlKey && !event.metaKey && !event.altKey
          && Array.from(event.key || '').length === 1) {
        this._cursorFindChar(
          state,
          pdfWin,
          pending.motion,
          event.key,
          pending.count
        );
      }
      this._updateIndicator(state);
      return;
    }

    const bindings = this.getBindings();
    const modePrefix = state.mode + ':';
    const directAction = bindings[modePrefix + keyStr];
    if (this._readerLeavesKey(state, reader, keyStr)) {
      if (directAction === 'clearSearch') state.executeAction(directAction, 0);
      return;
    }
    if (event.repeat && (directAction === 'mainPrevTab' || directAction === 'mainNextTab')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    if (state.mode === 'cursor' && !state.countBuffer && !state.keyBuffer) {
      if (['j', 'k', 'h', 'l', 'w', 'W', 'b', 'B', '$'].includes(keyStr)) {
        const now = Date.now();
        if (state.cursorLastKey === keyStr && now - state.cursorLastKeyTS < 35) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        state.cursorLastKey = keyStr;
        state.cursorLastKeyTS = now;
      }
    }

    // Accumulate a count prefix (1–9 to start, 0 to extend) in normal mode.
    // Skipped while a prefix key is pending (e.g. mark chords "m1" / "`1")
    // so digits can act as mark characters there.
    if ((state.mode === 'normal' || state.mode === 'cursor') && !state.keyBuffer
        && /^\d$/.test(keyStr)) {
      if (keyStr !== '0' || state.countBuffer) {
        state.countBuffer = (state.countBuffer || '') + keyStr;
        event.preventDefault();
        event.stopImmediatePropagation();
        this._updateIndicator(state);
        return;
      }
    }

    // Mark chords (vim-style): "m<x>" set, "`<x>" jump, "dm<x>" delete,
    // "dM" delete all.  Reserved while unbound — skipped if the user binds
    // 'm' or '`' explicitly.  Chords only start from an empty keyBuffer so
    // that "<space>m" etc. still reach the binding table.
    if (state.mode === 'normal' && !bindings['normal:m'] && !bindings['normal:`']) {
      if (!state.keyBuffer && (keyStr === 'm' || keyStr === '`')) {
        state.keyBuffer = keyStr;
        state.countBuffer = '';
        this._armMarkKeyTimeout(state);
        event.preventDefault();
        event.stopImmediatePropagation();
        this._updateIndicator(state);
        return;
      }
      if (state.keyBuffer === 'm' && /^[a-z0-9]$/.test(keyStr)) {
        this._clearMarkKey(state);
        this._setMark(state, reader, pdfWin, keyStr);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (state.keyBuffer === '`' && /^[a-z0-9]$/.test(keyStr)) {
        this._clearMarkKey(state);
        this._jumpMark(state, reader, pdfWin, keyStr);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (state.keyBuffer === 'd' && keyStr === 'm') {
        state.keyBuffer = 'dm';
        this._armMarkKeyTimeout(state);
        event.preventDefault();
        event.stopImmediatePropagation();
        this._updateIndicator(state);
        return;
      }
      if (state.keyBuffer === 'd' && keyStr === 'M') {
        this._clearMarkKey(state);
        this._clearAllMarks(state, reader);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (state.keyBuffer === 'dm' && /^[a-z0-9]$/.test(keyStr)) {
        this._clearMarkKey(state);
        this._delMark(state, reader, keyStr);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }

    const newBuffer = state.keyBuffer + keyStr;

    const possible = Object.keys(bindings).filter(k => this._bindingMatchesPrefix(k, modePrefix, newBuffer));
    const exact    = bindings[modePrefix + newBuffer];

    if (possible.length === 0 && !exact) {
      // A pending [ / ] chord that does not complete falls back to the bare
      // bracket's annotation jump, then handles this key as a fresh command.
      // This keeps [ / ] working exactly as before even when the user types
      // the next key quickly or presses the other bracket.
      const bracketAction = this._isReaderBracketPrefix(modePrefix, state.keyBuffer)
        ? bindings[modePrefix + state.keyBuffer] : '';
      const pendingCount = state.countBuffer ? parseInt(state.countBuffer, 10) : 0;
      state.keyBuffer = '';
      state.countBuffer = '';
      clearTimeout(state.keyTimeout);
      state.keyTimeout = null;
      this._updateIndicator(state);
      this._updateSpacekeys(state, modePrefix);   // buffer cleared → hide the popup
      if (bracketAction) state.executeAction(bracketAction, pendingCount);
      const sp = Object.keys(bindings).filter(k => this._bindingMatchesPrefix(k, modePrefix, keyStr));
      const se = bindings[modePrefix + keyStr];
      if (sp.length === 0 && !se) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this._processBuffer(keyStr, se, sp, modePrefix, bindings, state);
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    this._processBuffer(newBuffer, exact, possible, modePrefix, bindings, state);
  },

  /**
   * Escape pressed while editing an annotation comment: save the overlay's
   * text as the official annotation comment (saveTx), close the overlay,
   * return to normal mode and hand focus back to the PDF view.
   */
  async _exitAnnotationInsert(state, reader) {
    state._composing = false;
    state._composingSince = 0;
    const hadOverlay = !!(state._commentOverlay || state._commentOverlayInput);
    // Return to Normal mode immediately (this also invalidates the insert
    // session and clears any pending watchdog), so the plugin can't be left
    // stuck in Insert while the comment save awaits an item load.
    this._setMode(state, 'normal');
    let saved = true;
    if (hadOverlay) {
      try { saved = await this._saveAndCloseAnnotationCommentOverlay(state); } catch (_) {}
    }
    this._restoreAnnotationDeletionFlag(state, reader);
    try {
      const targetWin = this._activeReaderPdfWin?.(reader) || state.activePdfWin || state.pdfWin;
      targetWin?.focus();
    } catch (_) {}
    if (hadOverlay) {
      // Zotero's reader clears the annotation selection on Escape before our
      // handler runs. Re-select after saving so the annotation you just
      // annotated stays visibly selected (scroll position is preserved).
      const key = state.lastAnnotationKey;
      if (key) this._selectAnnotationQuietly(reader, key);
      this._showStatus(state, saved ? '✓ saved' : '✗ save failed', saved ? 1200 : 2500);
    }
  },

  /**
   * Hand the annotation comment over to a Zotero-native editor (annotation
   * popup or sidebar comment field) that just received focus: save and close
   * the plugin's overlay, return to normal mode, and — unlike
   * _exitAnnotationInsert — leave focus exactly where the user put it so the
   * native editor works without a focus fight.
   */
  async _handOverAnnotationInsert(state, reader) {
    state._composing = false;
    state._composingSince = 0;
    // Kill the focus watchdog before the async save so it cannot steal focus
    // back from the native editor.
    this._setMode(state, 'normal');
    this._restoreAnnotationDeletionFlag(state, reader);
    let saved = true;
    try { saved = await this._saveAndCloseAnnotationCommentOverlay(state); } catch (_) {}
    try { zvLogFile('[ZoteroVim] insert: handed over to native editor, saved=' + saved); } catch (_) {}
  },

  /**
   * Arm the pending-key timeout for mark chords ("m", "`", "dm").
   * Clears a stale prefix so a later key never mis-fires a mark command.
   */
  _armMarkKeyTimeout(state) {
    clearTimeout(state.keyTimeout);
    state.keyTimeout = setTimeout(() => {
      state.keyBuffer = '';
      state.countBuffer = '';
      this._updateIndicator(state);
    }, 1200);
  },

  /** Clear the pending mark prefix and its timeout. */
  _clearMarkKey(state) {
    clearTimeout(state.keyTimeout);
    state.keyTimeout = null;
    state.keyBuffer = '';
    state.countBuffer = '';
    this._updateIndicator(state);
  },

  /**
   * Whether `buffer` is a bare reader bracket chord. Those stay usable on
   * their own, so the longer [a/[f/... chords only get a short pending window.
   */
  _isReaderBracketPrefix(modePrefix, buffer) {
    return modePrefix === 'normal:' && (buffer === '[' || buffer === ']');
  },

  _processBuffer(buffer, exact, possible, modePrefix, bindings, state) {
    clearTimeout(state.keyTimeout);
    state.keyTimeout = null;
    const longerPossible = possible.filter(k => k.length > modePrefix.length + buffer.length);
    // Leader chords get a much longer window so the Spacekeys popup stays up
    // while the user decides what to press.
    const leader = this.getLeaderKey();
    const leaderChord = buffer.length > 0 && buffer.charAt(0) === leader;
    // A bare [ / ] must still jump annotations: wait only briefly for a
    // target suffix (a/f/t/s/m), then run the annotation jump.
    const bracketChord = this._isReaderBracketPrefix(modePrefix, buffer)
      && longerPossible.length > 0;
    const pendingTimeout = leaderChord ? 10000 : 1200;

    if (exact && longerPossible.length === 0) {
      state.keyBuffer = '';
      const count = state.countBuffer ? parseInt(state.countBuffer, 10) : 0;
      state.countBuffer = '';
      this._updateIndicator(state);   // clear buffer display before action
      this._updateSpacekeys(state, modePrefix);
      state.executeAction(bindings[modePrefix + buffer], count);
      return;
    }
    if (exact && longerPossible.length > 0) {
      state.keyBuffer = buffer;
      this._updateIndicator(state);
      this._updateSpacekeys(state, modePrefix);
      state.keyTimeout = setTimeout(() => {
        state.keyBuffer = '';
        const count = state.countBuffer ? parseInt(state.countBuffer, 10) : 0;
        state.countBuffer = '';
        this._updateIndicator(state);
        this._updateSpacekeys(state, modePrefix);
        state.executeAction(exact, count);
      }, leaderChord ? 10000 : bracketChord ? 420 : 800);
      return;
    }
    if (!exact && possible.length > 0) {
      state.keyBuffer = buffer;
      this._updateIndicator(state);   // show pending buffer (e.g. "z" waiting for next key)
      this._updateSpacekeys(state, modePrefix);
      state.keyTimeout = setTimeout(() => {
        state.keyBuffer = '';
        state.countBuffer = '';
        this._updateIndicator(state);
        this._updateSpacekeys(state, modePrefix);
      }, pendingTimeout);
      return;
    }
    state.keyBuffer = '';
    state.countBuffer = '';
    this._updateIndicator(state);
    this._updateSpacekeys(state, modePrefix);
  },

  _keyString(event) {
    const key = event.key;
    if (!key || key === 'Dead' || key === 'Unidentified') return '';
    if (['Control', 'Alt', 'Meta', 'Shift', 'CapsLock'].includes(key)) return '';
    const parts = [];
    if (event.ctrlKey || event.metaKey) parts.push('ctrl');
    if (event.altKey) parts.push('alt');
    parts.push(key.length === 1 ? key : key.toLowerCase());
    return parts.join('+');
  },

  /**
   * Whether a Normal-mode key goes on to the page rather than stopping here.
   * Zotero's reader and other plugins' pickers and editors in the PDF listen
   * for Escape and Enter.  With no command or count pending, the key bound
   * to clearSearch still clears the highlights but is not consumed (as in
   * Vimium), and the key bound to editAnnotation is left alone when there is
   * no annotation to edit.
   */
  _readerLeavesKey(state, reader, keyStr) {
    if (state.mode !== 'normal' || state.keyBuffer || state.countBuffer) return false;
    const action = this.getBindings()['normal:' + keyStr];
    if (action === 'clearSearch') return true;
    return action === 'editAnnotation' && !this._selectedAnnotationKey(state, reader);
  },

  /**
   * Whether vim would consume the given key in the reader's current mode —
   * i.e. the key is an exact binding or a prefix of one.  Used to decide
   * whether Zotero's forwarded keydown (KeyboardManager) should be allowed to
   * handle the key too (Read Aloud, hand/pointer tools, find, …).
   */
  _readerConsumesKey(state, keyStr, pdfWin = null) {
    if (!keyStr) return false;
    if (this._shortcutHelpForWindow?.(state.reader?._window
        || state.reader?._iframe?.ownerDocument?.defaultView)) return true;
    if (state._outlinePicker && (!pdfWin || state._outlinePicker.pdfWin === pdfWin)) return true;
    if (state._readerFlash && (!pdfWin || state._readerFlash.pdfWin === pdfWin)) return true;
    if (this._readerThemePickerOwnsKey(state, keyStr)) return true;
    if (state.outlineExplorerOpen && this._readerOutlineExplorerFocused(state, pdfWin)) return true;
    if (state._translationPopup) return true;
    if (state.mode === 'insert') {
      if (this.getBindings()['insert:' + keyStr]) return true;
      // While editing an annotation comment the plugin traps printable
      // characters, Backspace/Delete and Enter itself (Zotero's focus
      // machinery prevents the editor from receiving real keydowns) — keep
      // Zotero's KeyboardManager from also acting on them (toggling the
      // pointer tool on 's', deleting annotations on Backspace/Delete, …).
      // This also stays active during IME composition (the composition is
      // browser-managed; consuming the forwarded copies only suppresses
      // Zotero's shortcuts) and during stuck sessions.
      if (state.lastAnnotationKey
          && (keyStr.length === 1 || keyStr === 'backspace'
              || keyStr === 'delete' || keyStr === 'enter')) return true;
      return false;
    }
    // The marks explorer overlay consumes every key.
    if (state.marksExplorerOpen) return true;
    // The TOC fuzzy picker owns the keyboard while open.
    if (state.tocPickerOpen) return true;
    // Visible-link hints own the keyboard while open.
    if (state._readerLinkHints) return true;
    // f/F/t/T owns exactly one following key, including keys Zotero would
    // otherwise forward to its KeyboardManager (for example r/read-aloud).
    if (state.mode === 'cursor' && state.cursorFindPending) return true;
    // A pending mark prefix ("m", "`", "dm") means the next alphanumeric key
    // is consumed as a mark character — do not forward it to Zotero (which
    // would e.g. toggle the pointer tool on "ms").
    if (state.mode === 'normal' && state.keyBuffer
        && (state.keyBuffer === 'm' || state.keyBuffer === '`' || state.keyBuffer === 'dm')
        && /^[a-z0-9]$/.test(keyStr)) return true;
    // "dM" deletes all marks — the "M" is consumed by the mark chord.
    if (state.mode === 'normal' && state.keyBuffer === 'd' && keyStr === 'M') return true;
    if (this._readerLeavesKey(state, state.reader, keyStr)) return false;
    const modePrefix = state.mode + ':';
    const bindings = this.getBindings();
    // Chord suffixes must also be blocked before Zotero's direct forwarding
    // callback runs (including layout commands such as <space>s).
    const buffers = state.keyBuffer ? [state.keyBuffer + keyStr, keyStr] : [keyStr];
    return buffers.some(buffer => bindings[modePrefix + buffer]
      || Object.keys(bindings).some(k => this._bindingMatchesPrefix(k, modePrefix, buffer)));
  },

  _bindingMatchesPrefix(bindingKey, modePrefix, buffer) {
    if (!bindingKey.startsWith(modePrefix)) return false;
    const tail = bindingKey.slice(modePrefix.length);
    if (!tail.startsWith(buffer)) return false;

    // Prevent single-letter keys like "c" from waiting on ctrl/alt combos
    // such as "ctrl+d" due naive string prefix overlap.
    if (!buffer.includes('+') && buffer.length === 1 && /^[A-Za-z]$/.test(buffer)) {
      if (tail.startsWith('ctrl+') || tail.startsWith('alt+')) return false;
    }
    return true;
  },

  // ── Action dispatcher ─────────────────────────────────────────────────────

  /** Map an action name to its annotation style, if it is a palette action. */
  _annotationStyleForAction(action) {
    if (action === 'recolorBlack') return { type: 'recolor', color: '#000000' };
    const match = /^(highlight|underline|recolor)([A-Z][a-z]+)$/.exec(action);
    const colorName = match?.[2].toLowerCase();
    return Object.hasOwn(this.COLORS, colorName)
      ? { type: match[1], color: this.COLORS[colorName] } : null;
  },

  _executeAction(action, reader, state, pdfWin, count = 0) {
    try {
      state._readerJumpRequest = null;
      Zotero.debug('[ZoteroVim] Action: ' + action + ' (mode:' + state.mode + ', count:' + count + ')');

      if (action === 'openSettings') {
        this._openSettings(state,
          reader._window || reader._iframe?.ownerDocument?.defaultView, pdfWin);
        return;
      }

      if (action === 'showShortcutHelp') {
        this._openShortcutHelp(state,
          reader._window || reader._iframe?.ownerDocument?.defaultView, pdfWin);
        return;
      }

      if (action === 'openCommandPalette') {
        if (state.mode === 'normal') {
          this._openShortcutHelp(state,
            reader._window || reader._iframe?.ownerDocument?.defaultView, pdfWin, true);
        }
        return;
      }

      // User-defined plugin commands (Settings → Plugin commands).
      if (this.isPluginCommandAction(action)) {
        const name = action.slice('plugin:'.length);
        const ok = this.runPluginCommand(name, null);
        this._showStatus(state, (ok ? '✓ ' : '✗ ') + name, ok ? 1500 : 2500);
        return;
      }

      if (this._handleReaderSidebarAction(state, reader, pdfWin, action)) {
        return;
      }

      if (action === 'repeatLastChange') {
        const last = state.lastReaderChange;
        if (!last) {
          this._showStatus(state, 'No change to repeat', 1200);
          return;
        }
        this._executeAction(last.action, reader, state, pdfWin, count || last.count);
        return;
      }

      // Annotation palette: in Visual mode (and any non-Normal mode) the
      // colour chords create a new highlight/underline on the selection; in
      // Normal mode they restyle the selected annotation in place.
      const style = this._annotationStyleForAction(action);
      if (style) {
        const { type, color } = style;
        if (action === 'recolorBlack') {
          const target = this._annotationStyleTarget(state, reader);
          if (!target || target.annotationType !== 'text') {
            this._showStatus(state, this._isZhLocale()
              ? '✗ 仅文本标注可改为黑色' : '✗ Only text annotations can be black', 1800);
            return;
          }
          state.lastReaderChange = { action, count };
          return this._styleAnnotation(state, reader, target, color, null);
        }
        if (type === 'recolor') {
          // The five original z bindings keep their jump-key behaviour.
          if (this._readerChangeTargetAvailable(action, reader, state, pdfWin)) {
            state.lastReaderChange = { action, count };
          }
          return this._recolorAnnotation(state, reader, color);
        }
        if (state.mode !== 'normal') {
          if (this._readerChangeTargetAvailable(action, reader, state, pdfWin)) {
            state.lastReaderChange = { action, count };
          }
          return this._annotateSelection(state, reader, pdfWin, type, color);
        }
        const target = this._annotationStyleTarget(state, reader);
        if (!target) {
          this._showStatus(state, this._isZhLocale()
            ? '✗ 请先选中一个可编辑的标注' : '✗ Select an editable annotation', 2000);
          return;
        }
        // Text annotations only support colour changes, never a type change.
        const recolor = target.annotationType === 'text';
        if (!recolor && !this._canConvertAnnotation(target)) {
          this._showStatus(state, this._isZhLocale()
            ? '请选择一条高亮或下划线' : 'Select a highlight or underline', 1800);
          return;
        }
        state.lastReaderChange = { action, count };
        return this._styleAnnotation(state, reader, target, color, recolor ? null : type);
      }

      // Explicit highlight ↔ underline conversion, keeping the current colour.
      if (action === 'restyleHighlight' || action === 'restyleUnderline') {
        const target = this._annotationStyleTarget(state, reader);
        if (!target || !this._canConvertAnnotation(target)) {
          this._showStatus(state, this._isZhLocale()
            ? '请选择一条高亮或下划线' : 'Select a highlight or underline', 1800);
          return;
        }
        const type = action === 'restyleHighlight' ? 'highlight' : 'underline';
        state.lastReaderChange = { action, count };
        return this._styleAnnotation(state, reader, target,
          target.annotationColor || this.getDefaultHighlightColor(), type);
      }

      if ((action === 'deleteAnnotation' || action === 'addNote')
          && this._readerChangeTargetAvailable(action, reader, state, pdfWin)) {
        state.lastReaderChange = { action, count };
      }

      const step = this.getScrollStep();
      const getContainer = () => this._getScrollContainer(pdfWin);
      const scrollBy  = (dy, opts) => this._scrollContainerBy(getContainer(), 0, dy, opts);
      const scrollXBy = (dx, opts) => this._scrollContainerBy(getContainer(), dx, 0, opts);
      const viewportH = () => { try { return getContainer()?.clientHeight || 600; } catch (_) { return 600; } };
      // Count prefixes (e.g. `3j`, `5l`, `2ctrl+f`) multiply the step or page
      // count; `G`/`gg` with a count jump to that page number.
      const n = Math.max(1, count || 1);

      // Scrolling and page navigation clear the plugin's last annotation jump
      // so z recolours only act after an explicit annotation jump.
      const clearAnnotation = () => { state.lastAnnotationKey = null; };

      // While the PDF document is still loading there is nothing rendered to
      // scroll — give feedback so the plugin's aliveness is visible (the
      // injection itself completes in milliseconds; the wait is PDF.js).
      if ([
        'scrollDown', 'scrollUp', 'scrollLeft', 'scrollRight',
        'halfPageDown', 'halfPageUp', 'fullPageDown', 'fullPageUp',
        'scrollTop', 'scrollCenter', 'scrollBottom',
      ].includes(action)) {
        this._maybePdfLoadingStatus(state, pdfWin);
      }

      switch (action) {
        case 'scrollDown':    clearAnnotation(); scrollBy(step * n);                      break;
        case 'scrollUp':      clearAnnotation(); scrollBy(-step * n);                     break;
        case 'scrollLeft':    clearAnnotation(); scrollXBy(-step * n);                    break;
        case 'scrollRight':   clearAnnotation(); scrollXBy(step * n);                     break;
        case 'halfPageDown':  clearAnnotation(); scrollBy(Math.round(viewportH() / 2) * n, { smooth: true }); break;
        case 'halfPageUp':    clearAnnotation(); scrollBy(-Math.round(viewportH() / 2) * n, { smooth: true });break;
        case 'fullPageDown':  clearAnnotation(); scrollBy(viewportH() * n, { smooth: true });               break;
        case 'fullPageUp':    clearAnnotation(); scrollBy(-viewportH() * n, { smooth: true });              break;
        case 'scrollTop':    clearAnnotation(); this._scrollToPagePosition(pdfWin, 'top');    break;
        case 'scrollCenter': clearAnnotation(); this._scrollToPagePosition(pdfWin, 'center'); break;
        case 'scrollBottom': clearAnnotation(); this._scrollToPagePosition(pdfWin, 'bottom'); break;
        case 'zoomIn':       clearAnnotation(); this._zoomIn(pdfWin);                          break;
        case 'zoomOut':      clearAnnotation(); this._zoomOut(pdfWin);                         break;
        case 'zoomReset':    clearAnnotation(); this._zoomReset(pdfWin);                       break;
        case 'navigateBack':
        case 'navigateForward':
          if (this._jumplistEnabled?.()) {
            this._navigateJumplist(reader, state, pdfWin, action === 'navigateForward', n);
          } else {
            this._navigateReaderHistory(reader, state, pdfWin, action === 'navigateForward', n);
          }
          break;

        case 'prevPage':
          clearAnnotation();
          if (!this._viewHasPageNav(reader)) {
            this._showStatus(state, '✗ Page navigation not supported here', 1500);
            break;
          }
          for (let i = 0; i < n; i++) {
            try { reader._internalReader.navigateToPreviousPage(); } catch (e) {
              Zotero.debug('[ZoteroVim] prevPage: ' + e); break; }
          }
          break;
        case 'nextPage':
          clearAnnotation();
          if (!this._viewHasPageNav(reader)) {
            this._showStatus(state, '✗ Page navigation not supported here', 1500);
            break;
          }
          for (let i = 0; i < n; i++) {
            try { reader._internalReader.navigateToNextPage(); } catch (e) {
              Zotero.debug('[ZoteroVim] nextPage: ' + e); break; }
          }
          break;
        case 'firstPage':
          clearAnnotation();
          if (!this._viewHasPageNav(reader)) {
            // Snapshot-like views have no pages: gg scrolls to the top.
            const c = getContainer();
            if (c) this._scrollContainerTo(c, 0);
            break;
          }
          if (count > 0) {
            try {
              const readerWin = reader._iframeWindow;
              const navigation = reader._internalReader?.navigate?.(
                Components.utils.cloneInto({ pageIndex: count - 1 }, readerWin));
              this._recordReaderHistoryPoint(reader, state, pdfWin, navigation);
            } catch (e) {
              Zotero.debug('[ZoteroVim] goToPage: ' + e); }
          } else {
            try { reader._internalReader.navigateToFirstPage(); } catch (e) {
              Zotero.debug('[ZoteroVim] firstPage: ' + e); }
            this._recordReaderHistoryPoint(reader, state, pdfWin);
          }
          break;
        case 'lastPage':
          clearAnnotation();
          if (!this._viewHasPageNav(reader)) {
            // Snapshot-like views have no pages: G scrolls to the bottom.
            const c = getContainer();
            if (c) this._scrollContainerTo(c, Math.max(0, (c.scrollHeight || 0) - (c.clientHeight || 0)));
            break;
          }
          if (count > 0) {
            try {
              const readerWin = reader._iframeWindow;
              const navigation = reader._internalReader?.navigate?.(
                Components.utils.cloneInto({ pageIndex: count - 1 }, readerWin));
              this._recordReaderHistoryPoint(reader, state, pdfWin, navigation);
              Zotero.debug('[ZoteroVim] navigate pageIndex=' + (count - 1));
            } catch (e) {
              Zotero.debug('[ZoteroVim] goToPage: ' + e); }
          } else {
            try { reader._internalReader.navigateToLastPage(); } catch (e) {
              Zotero.debug('[ZoteroVim] lastPage: ' + e); }
            this._recordReaderHistoryPoint(reader, state, pdfWin);
          }
          break;

        case 'openSearch':
          this._jumplistMark?.(reader, pdfWin);
          this._openSearch(reader);
          break;
        case 'fuzzyTOC':        this._openTOCPicker(state, reader, pdfWin); break;
        case 'readerCaptionPick':
          this._openTOCPicker(state, reader, pdfWin, 'captions'); break;
        case 'followLink':      this._showLinkHints(state, pdfWin);         break;
        case 'searchWordForward':
          this._jumplistMark?.(reader, pdfWin);
          this._searchWordUnderCursor(state, reader, pdfWin, false);
          break;
        case 'searchWordBackward':
          this._jumplistMark?.(reader, pdfWin);
          this._searchWordUnderCursor(state, reader, pdfWin, true);
          break;
        case 'prevAnnotation':  this._navigateAnnotation(state, reader, -1, pdfWin); break;
        case 'nextAnnotation':  this._navigateAnnotation(state, reader, +1, pdfWin); break;
        case 'prevBookmark':
        case 'nextBookmark':
          this._traverseReaderTargets(state, reader, pdfWin, 'bookmark',
            action === 'nextBookmark' ? 1 : -1);
          break;
        case 'prevHeading':
        case 'nextHeading':
        case 'prevFigure':
        case 'nextFigure':
        case 'prevTable':
        case 'nextTable':
          this._traverseReaderTargets(state, reader, pdfWin,
            action.slice(4).toLowerCase(), action.startsWith('next') ? 1 : -1);
          break;
        case 'editAnnotation':
          if (this.isModeEnabled('insert')) {
            this._setMode(state, 'insert');
            this._enterAnnotationInsertMode(state, reader)
              .catch(e => Zotero.debug('[ZoteroVim] _enterAnnotationInsertMode error: ' + e));
          }
          break;
        case 'deleteAnnotation':  this._deleteAnnotation(state, reader);                        break;
        case 'filterYellow':    this._filterByColor(state, reader, this.COLORS.yellow); break;
        case 'filterRed':       this._filterByColor(state, reader, this.COLORS.red);    break;
        case 'filterGreen':     this._filterByColor(state, reader, this.COLORS.green);  break;
        case 'filterBlue':      this._filterByColor(state, reader, this.COLORS.blue);   break;
        case 'filterPurple':    this._filterByColor(state, reader, this.COLORS.purple); break;
        case 'filterClear':     this._filterByColor(state, reader, null);               break;
        case 'yankAnnotation':        this._yankAnnotation(state, reader);          break;
        case 'yankAnnotationComment': this._yankAnnotationComment(state, reader);  break;
        case 'yankParagraph':         this._yankParagraph(state, pdfWin);           break;
        case 'clearSearch':       this._clearSearch(reader, pdfWin);         break;
        case 'findNext':
          this._jumplistMark?.(reader, pdfWin);
          if (!this._isSearchActive(reader)) {
            if (!this._resumeSearch(reader, pdfWin, false)) {
              this._showStatus(state, 'No active search — press / to search', 1500);
            }
            break;
          }
          try { reader._internalReader?.findNext?.(); } catch (e) {
            Zotero.debug('[ZoteroVim] findNext: ' + e); }
          break;
        case 'findPrevious':
          this._jumplistMark?.(reader, pdfWin);
          if (!this._isSearchActive(reader)) {
            if (!this._resumeSearch(reader, pdfWin, true)) {
              this._showStatus(state, 'No active search — press / to search', 1500);
            }
            break;
          }
          try { reader._internalReader?.findPrevious?.(); } catch (e) {
            Zotero.debug('[ZoteroVim] findPrevious: ' + e); }
          break;

        case 'toggleReaderBodyText':
          this._toggleReaderBodyText(state, pdfWin);
          break;

        case 'enterVisual':
          if (this.isModeEnabled('visual')) this._enterVisualMode(state, pdfWin);
          break;
        case 'enterCursor':
          if (this.isModeEnabled('cursor')) this._enterCursorMode(state, pdfWin);
          break;
        case 'flashCursor':
        case 'flashVisual': {
          const mode = action === 'flashCursor' ? 'cursor' : 'visual';
          if (state.mode === 'normal' || state.mode === mode) {
            this._openReaderFlash(state, pdfWin, mode);
          }
          break;
        }
        case 'enterInsert':
          if (this.isModeEnabled('insert')) {
            this._setMode(state, 'insert');
            // If an annotation is currently selected, focus its comment field
            // (in-page popup flow).  The key survives scrolls via Zotero's
            // own selection state (lastAnnotationKey is cleared by scrolling).
            if (this._selectedAnnotationKey(state, reader)) {
              this._enterAnnotationInsertMode(state, reader)
                .catch(e => Zotero.debug('[ZoteroVim] _enterAnnotationInsertMode error: ' + e));
            } else if (this._hasTextSelection(pdfWin)) {
              // Text is highlighted (mouse or Cmd+A) but no annotation exists
              // yet: create a note from the selection and open the comment
              // overlay, exactly like `i` in Visual mode.
              this._addNote(state, reader, pdfWin);
            }
          }
          break;
        case 'exitMode':
          this._setMode(state, 'normal');
          try { pdfWin.getSelection()?.removeAllRanges(); } catch (_) {}
          break;

      // Visual selection via caretPositionFromPoint (j/k)
      // and Selection.modify() for character/word/paragraph.
        case 'extendDown':              this._extendByLine(state, pdfWin, +1);  break;
        case 'extendUp':                this._extendByLine(state, pdfWin, -1);  break;
        case 'extendRight':             this._extendByChar(state, pdfWin, +1);               break;
        case 'extendLeft':              this._extendByChar(state, pdfWin, -1);               break;
        case 'extendWordForward':        this._extendByWord(state, pdfWin, 'forward', count || 1);   break;
        case 'extendWordBackward':       this._extendByWord(state, pdfWin, 'backward', count || 1);  break;
        case 'extendLineStart':          this._extendToLineBoundary(state, pdfWin, false);      break;
        case 'extendLineEnd':            this._extendToLineBoundary(state, pdfWin, true);       break;
        case 'extendSentenceForward':    this._extendBySentence(state, pdfWin, +1);             break;
        case 'extendSentenceBackward':   this._extendBySentence(state, pdfWin, -1);             break;
        case 'extendParagraphForward':   this._extendByParagraph(state, pdfWin, +1);            break;
        case 'extendParagraphBackward':  this._extendByParagraph(state, pdfWin, -1);            break;
        case 'visualInnerWord':
          this._selectVisualTextObject(state, pdfWin, 'word');
          break;
        case 'visualInnerDoubleQuote':
          this._selectVisualTextObject(state, pdfWin, '"');
          break;
        case 'visualInnerParen':
          this._selectVisualTextObject(state, pdfWin, '(');
          break;
        case 'visualInnerBracket':
          this._selectVisualTextObject(state, pdfWin, '[');
          break;
        case 'visualInnerBrace':
          this._selectVisualTextObject(state, pdfWin, '{');
          break;

        case 'addNote':          this._addNote(state, reader, pdfWin);                         break;
        case 'copySelection':    this._copySelection(state, pdfWin);                           break;
        case 'translateSelection':
          this._translateSelection(state, reader, pdfWin)
            .catch(e => Zotero.debug('[ZoteroVim] _translateSelection error: ' + e));
          break;
        case 'searchSelection':  this._searchSelection(state, reader, pdfWin);                 break;
        case 'swapVisualEnds':   this._swapVisualEnds(state, pdfWin);                          break;

      // Cursor mode navigation
        case 'cursorDown':            this._cursorMoveLine(state, pdfWin, +1, count);          break;
        case 'cursorUp':              this._cursorMoveLine(state, pdfWin, -1, count);          break;
        case 'cursorLeft':            this._cursorMoveByGranularity(state, pdfWin, 'backward', 'character', count); break;
        case 'cursorRight':           this._cursorMoveByGranularity(state, pdfWin, 'forward', 'character', count);  break;
        case 'cursorWordForward':     this._cursorMoveByGranularity(state, pdfWin, 'forward', 'word', count);       break;
        case 'cursorBigWordForward':  this._cursorMoveByGranularity(state, pdfWin, 'forward', 'bigword', count);    break;
        case 'cursorWordBackward':    this._cursorMoveByGranularity(state, pdfWin, 'backward', 'word', count);      break;
        case 'cursorBigWordBackward': this._cursorMoveByGranularity(state, pdfWin, 'backward', 'bigword', count);   break;
        case 'cursorLineStart':       this._cursorMoveToLineBoundary(state, pdfWin, false);                          break;
        case 'cursorLineEnd':         this._cursorMoveToLineBoundary(state, pdfWin, true);                           break;
        case 'cursorFindForward':     this._beginCursorFind(state, 'f', count); break;
        case 'cursorFindBackward':    this._beginCursorFind(state, 'F', count); break;
        case 'cursorTillForward':     this._beginCursorFind(state, 't', count); break;
        case 'cursorTillBackward':    this._beginCursorFind(state, 'T', count); break;
        case 'cursorToVisual':        this._cursorToVisual(state, pdfWin);                      break;

      // Delegate main-window actions from reader context
        case 'mainFuzzyAll':
        case 'mainFuzzyCollection':
        case 'mainTabPick':
        case 'mainNotesLayout':
        case 'toggleReaderNotesSidebar':
        case 'mainYankCitekey':
        case 'mainOpenPDF':
        case 'mainClosePDF':
        case 'mainPrevTab':
        case 'mainNextTab':
        case 'regenerateBibtexKey':
          this._delegateToMainWindow(action, count); break;

        case 'toggleReaderSplitHorizontal':
          this._toggleReaderSplit(state, reader, 'horizontal'); break;
        case 'toggleReaderSplitVertical':
          this._toggleReaderSplit(state, reader, 'vertical'); break;
        case 'openReaderThemePicker':
          this._openReaderThemePicker(state, reader, pdfWin); break;
        case 'toggleReaderSpread':
          this._setReaderSpreadMode(state, reader, pdfWin, 'toggle'); break;
        case 'toggleReaderSpreadParity':
          this._setReaderSpreadMode(state, reader, pdfWin, 'parity'); break;
        case 'setReaderSinglePage':
          this._setReaderSpreadMode(state, reader, pdfWin, 0); break;
        case 'setReaderOddSpread':
          this._setReaderSpreadMode(state, reader, pdfWin, 1); break;
        case 'setReaderEvenSpread':
          this._setReaderSpreadMode(state, reader, pdfWin, 2); break;
        case 'focusReaderSplitLeft':
          this._focusReaderSplit(state, reader, 'left', pdfWin); break;
        case 'focusReaderSplitDown':
          this._focusReaderSplit(state, reader, 'down', pdfWin); break;
        case 'focusReaderSplitUp':
          this._focusReaderSplit(state, reader, 'up', pdfWin); break;
        case 'focusReaderSplitRight':
          this._focusReaderSplit(state, reader, 'right', pdfWin); break;

        default: Zotero.debug('[ZoteroVim] Unknown action: ' + action);
      }
    } catch (e) {
      Zotero.debug('[ZoteroVim] _executeAction error (' + action + '): ' + e);
    }
  },

  _handleReaderSidebarAction(state, reader, pdfWin, action) {
    if (!pdfWin) return false;

    if (action === 'toggleReaderSidebarOutline') {
      this._toggleReaderOutlineExplorer(state, reader, pdfWin);
      return true;
    }

    if (action === 'toggleMarksExplorer') {
      this._toggleReaderMarksExplorer(state, reader, pdfWin);
      return true;
    }

    if (action === 'focusReaderSidebar') {
      this._focusReaderOutlineExplorer(state, reader, pdfWin);
      return true;
    }

    if (action === 'readerOutlinePick') {
      this._openReaderOutlinePicker(state, reader, pdfWin);
      return true;
    }

    const outline = state._outlineExplorerOverlay;
    if (state.outlineExplorerOpen && outline?.isConnected
        && state._outlineExplorerPdfWin === pdfWin) {
      if (action === 'focusReaderSplitLeft') {
        const ir = reader?._internalReader;
        if (this._readerOutlineExplorerFocused(state, pdfWin)
            && ir?.splitType === 'vertical' && ir._secondaryView?._iframeWindow === pdfWin
            && ir._primaryView?._iframeWindow) {
          // The right tree is left of its PDF but still right of the other
          // pane. Let normal split navigation continue one region left.
          return false;
        }
        this._focusReaderOutlineExplorer(state, reader, pdfWin);
        return true;
      }
      if (action === 'focusReaderSplitRight'
          && this._readerOutlineExplorerFocused(state, pdfWin)) {
        this._focusReaderOutlineBody(state, pdfWin);
        return true;
      }
    }

    if (!state.outlineExplorerOpen || !this._readerOutlineExplorerFocused(state, pdfWin)) return false;

    switch (action) {
      case 'scrollDown':
        this._moveReaderOutlineExplorer(state, +1);
        return true;
      case 'scrollUp':
        this._moveReaderOutlineExplorer(state, -1);
        return true;
      case 'nextPage':
        this._toggleReaderOutlineExplorerNode(state, true);
        return true;
      case 'prevPage':
        this._toggleReaderOutlineExplorerNode(state, false);
        return true;
      case 'editAnnotation':
        this._activateReaderOutlineExplorer(state, reader, pdfWin);
        return true;
      case 'exitMode':
        this._closeReaderOutlineExplorer(state, pdfWin);
        return true;
      default:
        return false;
    }
  },
};
