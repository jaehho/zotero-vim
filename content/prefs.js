"use strict";

// ── Pref helpers ─────────────────────────────────────────────────────────────
// Uses raw XPCOM — the only thing reliably available in every Gecko chrome
// sandbox without imports or external globals.

const ZV_PREFIX = "extensions.zotero-vim@zotero-vim.";

function _zvPrefs() {
  return Components.classes["@mozilla.org/preferences-service;1"]
    .getService(Components.interfaces.nsIPrefBranch);
}

function _zvGet(key, fallback) {
  try {
    const p    = _zvPrefs();
    const full = ZV_PREFIX + key;
    const t    = p.getPrefType(full);
    if (t === 0)   return fallback;
    if (t === 128) return p.getBoolPref(full);
    if (t === 64)  return p.getIntPref(full);
    return p.getStringPref(full);
  } catch (_) {
    return fallback;
  }
}

function _zvSet(key, value) {
  try {
    const p    = _zvPrefs();
    const full = ZV_PREFIX + key;
    if (typeof value === "boolean")     p.setBoolPref(full, value);
    else if (typeof value === "number") p.setIntPref(full, value);
    else                                p.setStringPref(full, String(value));
  } catch (e) {
    dump("[ZoteroVim] prefs set failed (" + key + "): " + e + "\n");
  }
}

// ── Default bindings (kept in sync with zoteroVim.js) ────────────────────────
const ZV_DEFAULT_BINDINGS = {
  "normal:j":       "scrollDown",
  "normal:k":       "scrollUp",
  "normal:h":       "prevPage",
  "normal:l":       "nextPage",
  "normal:gg":      "firstPage",
  "normal:G":       "lastPage",
  "normal:ctrl+d":  "halfPageDown",
  "normal:ctrl+u":  "halfPageUp",
  "normal:ctrl+f":  "fullPageDown",
  "normal:ctrl+b":  "fullPageUp",
  "normal:/":       "openSearch",
  "normal:[":       "prevAnnotation",
  "normal:]":       "nextAnnotation",
  "normal:return":  "editAnnotation",
  "normal:dd":      "deleteAnnotation",
  "normal:zy":      "recolorYellow",
  "normal:zr":      "recolorRed",
  "normal:zg":      "recolorGreen",
  "normal:zl":      "recolorBlue",
  "normal:zp":      "recolorPurple",
  "normal:y":       "yankAnnotation",
  "normal:yy":      "yankAnnotationComment",
  "normal:zt":      "scrollTop",
  "normal:zz":      "scrollCenter",
  "normal:zb":      "scrollBottom",
  "normal:zo":      "zoomOut",
  "normal:zi":      "zoomIn",
  "normal:z0":      "zoomReset",
  "normal:Zy":      "filterYellow",
  "normal:Zr":      "filterRed",
  "normal:Zg":      "filterGreen",
  "normal:Zl":      "filterBlue",
  "normal:Zp":      "filterPurple",
  "normal:Za":      "filterClear",
  "normal:f":       "followLink",
  "normal:r":       "readAloud",
  "normal:v":       "enterVisual",
  "normal:V":       "enterCursorMode",
  "normal:i":       "enterInsert",
  "normal:escape":  "clearSearch",
  // Normal mode — leader-chord bindings (delegate to main window)
  "normal:<leader><space>": "fuzzyTOC",
  "normal:<leader>ff":  "mainFuzzyAll",
  "normal:<leader>fb":  "mainFuzzyCollection",
  "normal:<leader>bj":  "mainTabPick",
  "normal:<leader>e":   "toggleReaderSidebarOutline",
  "normal:<leader>yy":  "mainYankCitekey",
  "normal:<leader>o":   "mainOpenPDF",
  "normal:<leader>q":   "mainClosePDF",
  "normal:<leader>wv":  "activateVerticalSplit",
  "normal:<leader>ws":  "activateHorizontalSplit",
  "normal:<leader>wd":  "closeSplit",
  "normal:ctrl+h":      "focusLeft",
  "normal:ctrl+j":      "focusDown",
  "normal:ctrl+k":      "focusUp",
  "normal:ctrl+l":      "focusRight",
  "normal:J":           "mainPrevTab",
  "normal:K":           "mainNextTab",
  "normal:m":           "enterMarkSet",
  "normal:`":           "enterMarkJump",
  "visual:j":       "extendDown",
  "visual:k":       "extendUp",
  "visual:h":       "extendLeft",
  "visual:l":       "extendRight",
  "visual:)":       "extendSentenceForward",
  "visual:(":       "extendSentenceBackward",
  "visual:}":       "extendParagraphForward",
  "visual:{":       "extendParagraphBackward",
  "visual:w":       "extendWordForward",
  "visual:b":       "extendWordBackward",
  "visual:0":       "extendLineStart",
  "visual:$":       "extendLineEnd",
  "visual:zy":      "highlightYellow",
  "visual:zr":      "highlightRed",
  "visual:zg":      "highlightGreen",
  "visual:zl":      "highlightBlue",
  "visual:zp":      "highlightPurple",
  "visual:za":      "addNote",
  "visual:y":       "copySelection",
  "visual:yy":      "yankParagraph",
  "visual:#":       "searchSelection",
  "visual:o":       "swapVisualEnds",
  "visual:v":       "toggleCursorMode",
  "visual:escape":  "exitMode",
  "insert:escape":  "exitMode",
  // Cursor mode
  "cursor:j":       "cursorMoveDown",
  "cursor:k":       "cursorMoveUp",
  "cursor:h":       "cursorMoveLeft",
  "cursor:l":       "cursorMoveRight",
  "cursor:w":       "cursorMoveWordForward",
  "cursor:b":       "cursorMoveWordBackward",
  "cursor:W":       "cursorBigWordForward",
  "cursor:B":       "cursorBigWordBackward",
  "cursor:)":        "cursorMoveSentenceForward",
  "cursor:(":        "cursorMoveSentenceBackward",
  "cursor:}":        "cursorMoveParagraphForward",
  "cursor:{":        "cursorMoveParagraphBackward",
  "cursor:y":       "copyWord",
  "cursor:yy":      "yankLine",
  "cursor:zy":      "highlightWordYellow",
  "cursor:zr":      "highlightWordRed",
  "cursor:zg":      "highlightWordGreen",
  "cursor:zl":      "highlightWordBlue",
  "cursor:zp":      "highlightWordPurple",
  "cursor:za":      "addNote",
  "cursor:v":       "toggleVisualMode",
  "cursor:escape":  "exitMode",
  // Main window — leader-chord bindings
  "main:<leader><space>": "mainFuzzyAll",
  "main:<leader>fb":   "mainFuzzyCollection",
  "main:<leader>e":    "mainFocusTree",
  "main:<leader>yy":   "mainYankCitekey",
  "main:<leader>o":    "mainOpenPDF",
  "main:<leader>q":    "mainClosePDF",
  "main:<leader>/":    "mainFocusSearch",
  "main:<leader>wh":   "mainFocusLeft",
  "main:<leader>wl":   "mainFocusRight",
  "main:<leader>ww":   "mainFocusItems",
  // Main window — bare keys
  "main:j":      "mainNavDown",
  "main:k":      "mainNavUp",
  "main:gg":     "mainNavFirst",
  "main:G":      "mainNavLast",
  "main:J":      "mainPrevTab",
  "main:K":      "mainNextTab",
  "main:return": "mainActivate",
  "main:y":      "mainYankCitation",
  "main:yy":     "mainYankCitekey",
};

const ZV_ACTION_LABELS = {
  scrollDown:              "Scroll down",
  scrollUp:                "Scroll up",
  prevPage:                "Previous page",
  nextPage:                "Next page",
  firstPage:               "First page (gg)",
  lastPage:                "Last page (G)",
  halfPageDown:            "Half-page down",
  halfPageUp:              "Half-page up",
  fullPageDown:            "Full-page down",
  fullPageUp:              "Full-page up",
  scrollTop:               "Scroll — current page to top of view (zt)",
  scrollCenter:            "Scroll — current page to center of view (zz)",
  scrollBottom:            "Scroll — current page to bottom of view (zb)",
  zoomIn:                  "Zoom in (zi)",
  zoomOut:                 "Zoom out (zo)",
  zoomReset:               "Zoom reset (z0)",
  openSearch:              "Open find bar",
  prevAnnotation:          "Jump to previous annotation",
  nextAnnotation:          "Jump to next annotation",
  clearSearch:             "Clear / close search",
  enterVisual:             "Enter Visual mode",
  enterInsert:             "Enter Insert mode (focuses annotation comment if selected)",
  exitMode:                "Exit to Normal mode",
  enterCursorMode:         "Enter Cursor mode",
  toggleVisualMode:        "Toggle between Cursor and Visual mode",
  toggleCursorMode:        "Toggle between Visual and Cursor mode",
  followLink:              "Follow link (hint mode)",
  readAloud:               "Read Aloud (toggle)",
  extendDown:              "Extend selection — down (line)",
  extendUp:                "Extend selection — up (line)",
  extendLeft:              "Extend selection — left (char)",
  extendRight:             "Extend selection — right (char)",
  extendSentenceForward:   "Extend selection — next sentence start ())",
  extendSentenceBackward:  "Extend selection — previous sentence start (()",
  extendParagraphForward:  "Extend selection — paragraph end (})",
  extendParagraphBackward: "Extend selection — paragraph start ({)",
  extendWordForward:       "Extend selection — next word",
  extendWordBackward:      "Extend selection — previous word",
  extendLineStart:         "Extend selection — line start (0)",
  extendLineEnd:           "Extend selection — line end ($)",
  highlightYellow:         "Highlight — Yellow",
  highlightRed:            "Highlight — Red",
  highlightGreen:          "Highlight — Green",
  highlightBlue:           "Highlight — Blue",
  highlightPurple:         "Highlight — Purple",
  addNote:                 "Add note / comment",
  copySelection:           "Copy selection to clipboard",
  searchSelection:         "Open find bar and search for selection (#)",
  swapVisualEnds:          "Swap selection anchor/focus — jump to other end (o)",
  cursorMoveDown:          "Cursor — move down (j)",
  cursorMoveUp:            "Cursor — move up (k)",
  cursorMoveLeft:          "Cursor — move left (h)",
  cursorMoveRight:         "Cursor — move right (l)",
  cursorMoveWordForward:   "Cursor — move to next word (w)",
  cursorMoveWordBackward:  "Cursor — move to previous word (b)",
  cursorBigWordForward:    "Cursor — move to next WORD (W)",
  cursorBigWordBackward:   "Cursor — move to previous WORD (B)",
  cursorMoveSentenceForward:  "Cursor — move to next sentence ())",

  cursorMoveSentenceBackward: "Cursor — move to previous sentence (()",
  cursorMoveParagraphForward: "Cursor — move to next paragraph (})",
  cursorMoveParagraphBackward: "Cursor — move to previous paragraph ({",
  copyWord:                "Cursor — copy word under cursor (y)",
  yankLine:                "Cursor — copy current line (yy)",
  highlightWordYellow:     "Cursor — highlight word under cursor — Yellow (zy)",
  highlightWordRed:        "Cursor — highlight word under cursor — Red (zr)",
  highlightWordGreen:      "Cursor — highlight word under cursor — Green (zg)",
  highlightWordBlue:       "Cursor — highlight word under cursor — Blue (zl)",
  highlightWordPurple:     "Cursor — highlight word under cursor — Purple (zp)",
  deleteAnnotation:        "Delete selected annotation (dd)",
  filterYellow:            "Filter sidebar → Yellow annotations (Zy)",
  filterRed:               "Filter sidebar → Red annotations (Zr)",
  filterGreen:             "Filter sidebar → Green annotations (Zg)",
  filterBlue:              "Filter sidebar → Blue annotations (Zl)",
  filterPurple:            "Filter sidebar → Purple annotations (Zp)",
  filterClear:             "Clear annotation colour filter (Za)",
  recolorYellow:           "Change annotation colour → Yellow (zy after [ / ])",
  recolorRed:              "Change annotation colour → Red (zr after [ / ])",
  recolorGreen:            "Change annotation colour → Green (zg after [ / ])",
  recolorBlue:             "Change annotation colour → Blue (zl after [ / ])",
  recolorPurple:           "Change annotation colour → Purple (zp after [ / ])",
  yankAnnotation:          "Copy annotation highlighted text (y after [ / ])",
  yankAnnotationComment:   "Copy annotation comment text (yy after [ / ])",
  yankParagraph:           "Copy whole paragraph to clipboard (yy in visual)",
  fuzzyTOC:                  "PDF reader: fuzzy picker for table of contents (<leader><space>)",
  activateVerticalSplit:     "Activate vertical split (<leader>wv)",
  activateHorizontalSplit: "Activate horizontal split (<leader>ws)",
  closeSplit:                "Close split view (<leader>wd)",
  focusLeft:                 "Focus left split pane (Ctrl+h)",
  focusRight:                "Focus right split pane (Ctrl+l)",
  focusUp:                   "Focus top split pane (Ctrl+k)",
  focusDown:                 "Focus bottom split pane (Ctrl+j)",
  enterMarkSet:              "Enter mark-set mode (m + letter)",
  enterMarkJump:             "Enter mark-jump mode (` + letter)",
  // Main window actions
  mainFuzzyAll:        "Main window: fuzzy picker — all items (<leader><space>)",
  mainFuzzyCollection: "Main window: fuzzy picker — current collection (<leader>fb)",
  mainTabPick:         "Main window: fuzzy tab picker (<leader>bj)",
  toggleReaderSidebarOutline: "Reader: toggle outline explorer sidebar (<leader>e)",
  mainFocusTree:       "Main window: focus collection tree (<leader>e)",
  mainFocusLeft:       "Main window: focus collection tree (<leader>wh)",
  mainFocusRight:      "Main window: focus detail pane (<leader>wl)",
  mainFocusItems:      "Main window: focus items list (<leader>ww)",
  mainYankCitation:  "Main window: copy formatted citation (y)",
  mainYankCitekey:   "Main window: copy BetterBibTeX citekey (yy)",
  mainOpenPDF:         "Main window: open PDF of selected item (<leader>o)",
  mainClosePDF:        "Main window: close active PDF tab (<leader>q)",
  mainFocusSearch:     "Main window: focus search bar (<leader>/)",
  mainNavDown:         "Main window: navigate down (j)",
  mainNavUp:           "Main window: navigate up (k)",
  mainNavFirst:        "Main window: go to first item (gg)",
  mainNavLast:         "Main window: go to last item (G)",
  mainPrevTab:         "Main window / reader: previous tab (J)",
  mainNextTab:         "Main window / reader: next tab (K)",
  mainActivate:        "Main window: open PDF of selected item (Enter)",
};

const ZV_ALL_ACTIONS = Object.keys(ZV_ACTION_LABELS).sort();

// Currently configured leader key (updated by _zvInit)
var _zvLeader = ' ';

// ── DOM init (retry until elements appear) ────────────────────────────────────

var _zvRetries = 0;

function _zvInit() {
  const scrollInput = document.getElementById("zv-scroll-step");
  if (!scrollInput) {
    if (++_zvRetries <= 40) {
      window.setTimeout(_zvInit, 50);
    }
    return;
  }
  if (scrollInput._zvInited) return;
  scrollInput._zvInited = true;

  // ── Modes ──────────────────────────────────────────────────────────────────
  const visualCb = document.getElementById("zv-visual-enabled");
  const cursorCb = document.getElementById("zv-cursor-enabled");
  const insertCb = document.getElementById("zv-insert-enabled");

  if (visualCb) {
    visualCb.checked = _zvGet("mode.visual.enabled", true);
    visualCb.addEventListener("change", () => _zvSet("mode.visual.enabled", visualCb.checked));
  }
  if (cursorCb) {
    cursorCb.checked = _zvGet("mode.cursor.enabled", true);
    cursorCb.addEventListener("change", () => _zvSet("mode.cursor.enabled", cursorCb.checked));
  }
  if (insertCb) {
    insertCb.checked = _zvGet("mode.insert.enabled", true);
    insertCb.addEventListener("change", () => _zvSet("mode.insert.enabled", insertCb.checked));
  }

  // ── Library pane ─────────────────────────────────────────────────────────────
  const countPrefixCb = document.getElementById("zv-main-count-prefix");
  if (countPrefixCb) {
    countPrefixCb.checked = _zvGet("mainCountPrefix", true);
    // XUL <checkbox> fires `command` on click; plain HTML would fire `change`.
    // Listen for both so the pref persists regardless of element type.
    const saveCountPrefix = () => _zvSet("mainCountPrefix", countPrefixCb.checked);
    countPrefixCb.addEventListener("command", saveCountPrefix);
    countPrefixCb.addEventListener("change", saveCountPrefix);
  }

  // ── Leader key ─────────────────────────────────────────────────────────────
  const leaderSelect = document.getElementById("zv-leader-key");
  const leaderMap = { '<space>': ' ', ',': ',', ';': ';', '\\': '\\' };
  if (leaderSelect) {
    const saved = _zvGet("leaderKey", " ");
    const allowed = { ' ': '<space>', ',': ',', ';': ';', '\\': '\\' };
    const display = allowed[saved] || '<space>';
    // XUL <menulist> selects by setting .value; this also works for <select>.
    leaderSelect.value = display;
    // XUL <menulist> fires `command` on selection; HTML <select> fires `change`.
    // Listen for both so the pref persists regardless of element type.
    const saveLeader = () => {
      const v = leaderSelect.value;
      _zvLeader = leaderMap[v] || ' ';
      _zvSet("leaderKey", _zvLeader);
      // Re-render table so existing bindings reflect the new leader symbol
      _zvRenderTable(_zvReadTable());
    };
    leaderSelect.addEventListener("command", saveLeader);
    leaderSelect.addEventListener("change", saveLeader);
    // Set initial _zvLeader from saved value
    _zvLeader = leaderMap[display] || ' ';
  }

  // ── Scroll step ────────────────────────────────────────────────────────────
  scrollInput.value = _zvGet("scrollStep", 60);
  scrollInput.addEventListener("change", () => {
    const v = parseInt(scrollInput.value, 10);
    if (v >= 10 && v <= 500) _zvSet("scrollStep", v);
  });

  // ── Smooth scroll ──────────────────────────────────────────────────────────
  const scrollModeSelect = document.getElementById("zv-scroll-mode");
  if (scrollModeSelect) {
    scrollModeSelect.value = _zvGet("scroll.mode", "constant");
    const saveScrollMode = () => _zvSet("scroll.mode", scrollModeSelect.value);
    scrollModeSelect.addEventListener("command", saveScrollMode);
    scrollModeSelect.addEventListener("change", saveScrollMode);
  }
  const smoothInitialInput = document.getElementById("zv-smooth-initial-speed");
  if (smoothInitialInput) {
    smoothInitialInput.value = _zvGet("smoothScroll.initialSpeed", 800);
    smoothInitialInput.addEventListener("change", () => {
      const v = parseInt(smoothInitialInput.value, 10);
      if (v >= 100 && v <= 10000) _zvSet("smoothScroll.initialSpeed", v);
    });
  }
  const smoothMaxInput = document.getElementById("zv-smooth-max-speed");
  if (smoothMaxInput) {
    smoothMaxInput.value = _zvGet("smoothScroll.maxSpeed", 1600);
    smoothMaxInput.addEventListener("change", () => {
      const v = parseInt(smoothMaxInput.value, 10);
      if (v >= 100 && v <= 20000) _zvSet("smoothScroll.maxSpeed", v);
    });
  }
  const smoothAccelInput = document.getElementById("zv-smooth-acceleration");
  if (smoothAccelInput) {
    smoothAccelInput.value = _zvGet("smoothScroll.acceleration", 1200);
    smoothAccelInput.addEventListener("change", () => {
      const v = parseInt(smoothAccelInput.value, 10);
      if (v >= 0 && v <= 10000) _zvSet("smoothScroll.acceleration", v);
    });
  }
  const smoothDecelInput = document.getElementById("zv-smooth-deceleration");
  if (smoothDecelInput) {
    smoothDecelInput.value = _zvGet("smoothScroll.deceleration", 2400);
    smoothDecelInput.addEventListener("change", () => {
      const v = parseInt(smoothDecelInput.value, 10);
      if (v >= 0 && v <= 10000) _zvSet("smoothScroll.deceleration", v);
    });
  }
  const smoothStopCb = document.getElementById("zv-smooth-stop-on-release");
  if (smoothStopCb) {
    smoothStopCb.checked = _zvGet("smoothScroll.stopOnRelease", true);
    const saveStop = () => _zvSet("smoothScroll.stopOnRelease", smoothStopCb.checked);
    smoothStopCb.addEventListener("command", saveStop);
    smoothStopCb.addEventListener("change", saveStop);
  }

  // ── Hint timeout ───────────────────────────────────────────────────────────
  const hintTimeoutInput = document.getElementById("zv-hint-timeout");
  if (hintTimeoutInput) {
    hintTimeoutInput.value = _zvGet("hintTimeout", 800);
    hintTimeoutInput.addEventListener("change", () => {
      const v = parseInt(hintTimeoutInput.value, 10);
      if (v >= 200 && v <= 5000) _zvSet("hintTimeout", v);
    });
  }

  // ── Visual hint granularity ────────────────────────────────────────────────
  const granularitySelect = document.getElementById("zv-visual-hint-granularity");
  if (granularitySelect) {
    const saved = _zvGet("visualHintGranularity", "sentence");
    granularitySelect.value = saved;
    const saveGranularity = () => _zvSet("visualHintGranularity", granularitySelect.value);
    granularitySelect.addEventListener("command", saveGranularity);
    granularitySelect.addEventListener("change", saveGranularity);
  }

  // ── Max visual hints ─────────────────────────────────────────────────────────
  const maxHintsInput = document.getElementById("zv-max-visual-hints");
  if (maxHintsInput) {
    maxHintsInput.value = _zvGet("maxVisualHints", 100);
    maxHintsInput.addEventListener("change", () => {
      const v = parseInt(maxHintsInput.value, 10);
      if (v >= 10 && v <= 500) _zvSet("maxVisualHints", v);
    });
  }

  // ── Default highlight colour ───────────────────────────────────────────────
  const colorSelect = document.getElementById("zv-default-color");
  if (colorSelect) {
    const saved = _zvGet("defaultHighlightColor", "yellow");
    colorSelect.value = saved;
    const saveColor = () => _zvSet("defaultHighlightColor", colorSelect.value);
    colorSelect.addEventListener("command", saveColor);
    colorSelect.addEventListener("change", saveColor);
  }

  // ── Keybindings table ──────────────────────────────────────────────────────
  let currentBindings = {};
  try {
    const raw = _zvGet("bindings", "");
    currentBindings = raw ? Object.assign({}, ZV_DEFAULT_BINDINGS, JSON.parse(raw))
                           : Object.assign({}, ZV_DEFAULT_BINDINGS);
  } catch (_) {
    currentBindings = Object.assign({}, ZV_DEFAULT_BINDINGS);
  }

  _zvRenderTable(currentBindings);

  const addBtn   = document.getElementById("zv-add-binding");
  const resetBtn = document.getElementById("zv-reset-bindings");

  if (addBtn)   addBtn.addEventListener("click",   _zvAddRow);
  if (resetBtn) resetBtn.addEventListener("click", () => {
    _zvRenderTable(ZV_DEFAULT_BINDINGS);
    _zvSaveBindings();
  });

  // ── Remove Save button — settings are live ────────────────────────────────
  const saveBtn    = document.getElementById("zv-save");
  const saveStatus = document.getElementById("zv-save-status");
  if (saveBtn) {
    saveBtn.textContent = "Apply bindings";
    saveBtn.addEventListener("click", () => {
      _zvSaveBindings();
      if (saveStatus) {
        saveStatus.textContent = "Saved!";
        window.setTimeout(() => { saveStatus.textContent = ""; }, 1500);
      }
    });
  }
}

// ── Table helpers ─────────────────────────────────────────────────────────────

function _zvBindingsToRows(bindings) {
  const modeOrder = { normal: 0, cursor: 1, visual: 2, insert: 3, main: 4 };
  return Object.entries(bindings)
    .map(([full, action]) => {
      const colon = full.indexOf(":");
      return { mode: full.slice(0, colon), key: full.slice(colon + 1), action };
    })
    .sort((a, b) => {
      const d = (modeOrder[a.mode] ?? 9) - (modeOrder[b.mode] ?? 9);
      return d !== 0 ? d : a.key < b.key ? -1 : 1;
    });
}

// Convert a stored key to a display string, replacing the actual leader
// character with the "<leader>" placeholder.
function _zvKeyToDisplay(key) {
  if (key.startsWith(_zvLeader) && _zvLeader !== '') {
    return '<leader>' + key.slice(_zvLeader.length);
  }
  return key;
}
// Convert a display string back to a stored key.  If the user typed the
// literal leader character (e.g. actual space + "ff") we normalise it to
// the "<leader>" placeholder so bindings stay portable across leader changes.
function _zvKeyFromDisplay(display) {
  if (display.startsWith('<leader>')) {
    return display; // already normalised
  }
  if (display.startsWith(_zvLeader) && _zvLeader !== '') {
    return '<leader>' + display.slice(_zvLeader.length);
  }
  return display;
}

function _zvMakeRow(mode, key, action, isNew) {
  const tr = document.createElement("tr");
  tr.style.borderBottom = "1px solid #eee";
  tr.dataset.mode = mode || "normal";   // CSS [data-mode=...] handles colouring

  // Mode cell
  const tdMode = document.createElement("td");
  tdMode.style.cssText = "padding:5px 10px;font-family:monospace;text-transform:uppercase;font-size:.85em;font-weight:bold;";

  if (isNew) {
    const modeSel = document.createElement("select");
    modeSel.style.cssText = "padding:2px 4px;font-family:monospace;";
    for (const m of ["normal", "cursor", "visual", "insert", "main"]) {
      const o = document.createElement("option");
      o.value = m; o.textContent = m;
      if (m === mode) o.selected = true;
      modeSel.appendChild(o);
    }
    modeSel.addEventListener("change", () => {
      tr.dataset.mode = modeSel.value;   // CSS re-colours via [data-mode]
    });
    tdMode.appendChild(modeSel);
    tr.dataset.newRow = "1";
  } else {
    tdMode.textContent = mode;
  }
  tr.appendChild(tdMode);

  // Key cell
  const tdKey   = document.createElement("td");
  tdKey.style.cssText = "padding:5px 10px;";
  const keyInput = document.createElement("input");
  keyInput.type  = "text";
  keyInput.value = _zvKeyToDisplay(key);   // " ff" → "<leader>ff" (or keep <leader>)
  keyInput.style.cssText = "font-family:monospace;width:120px;padding:2px 4px;";
  tdKey.appendChild(keyInput);
  tr.appendChild(tdKey);

  // Action cell
  const tdAct   = document.createElement("td");
  tdAct.style.cssText = "padding:5px 10px;";
  const actSel  = document.createElement("select");
  actSel.style.cssText = "width:100%;padding:2px 4px;";
  for (const a of ZV_ALL_ACTIONS) {
    const o = document.createElement("option");
    o.value = a; o.textContent = ZV_ACTION_LABELS[a] || a;
    if (a === action) o.selected = true;
    actSel.appendChild(o);
  }
  tdAct.appendChild(actSel);
  tr.appendChild(tdAct);

  // Delete cell
  const tdDel = document.createElement("td");
  tdDel.style.cssText = "padding:5px 6px;text-align:center;";
  const delBtn = document.createElement("button");
  delBtn.textContent = "×";
  delBtn.style.cssText = "cursor:pointer;padding:0 6px;font-size:1.1em;background:none;border:1px solid #ccc;border-radius:3px;";
  delBtn.addEventListener("click", () => tr.remove());
  tdDel.appendChild(delBtn);
  tr.appendChild(tdDel);

  return tr;
}

function _zvRenderTable(bindings) {
  const tbody = document.getElementById("zv-bindings-body");
  if (!tbody) return;
  tbody.innerHTML = "";
  for (const { mode, key, action } of _zvBindingsToRows(bindings)) {
    tbody.appendChild(_zvMakeRow(mode, key, action, false));
  }
}

function _zvAddRow() {
  const tbody = document.getElementById("zv-bindings-body");
  if (!tbody) return;
  tbody.appendChild(_zvMakeRow("normal", "", "scrollDown", true));
}

function _zvReadTable() {
  const tbody  = document.getElementById("zv-bindings-body");
  const result = {};
  if (!tbody) return result;
  for (const tr of tbody.querySelectorAll("tr")) {
    const keyInput = tr.querySelector("input");
    const actSel   = tr.querySelectorAll("select")[tr.dataset.newRow ? 1 : 0];
    const modeSel  = tr.dataset.newRow ? tr.querySelector("select") : null;
    const modeTd   = tr.querySelector("td:first-child");

    const mode   = modeSel ? modeSel.value : (modeTd?.textContent.trim().toLowerCase() || "");
    // Convert display form back to stored form.  If the user typed the literal
    // leader character (e.g. actual space + "ff") we normalise it to the
    // "<leader>" placeholder so bindings stay portable across leader changes.
    const rawKey = keyInput ? _zvKeyFromDisplay(keyInput.value).replace(/\s+$/, "") : "";
    const key    = rawKey;   // keep original case from input
    const action = actSel  ? actSel.value : "";

    if (mode && key && action) result[mode + ":" + key] = action;
  }
  return result;
}

function _zvSaveBindings() {
  const bindings = _zvReadTable();
  const isDefault = JSON.stringify(bindings) === JSON.stringify(ZV_DEFAULT_BINDINGS);
  _zvSet("bindings", isDefault ? "" : JSON.stringify(bindings));
}

// Boot
_zvInit();
