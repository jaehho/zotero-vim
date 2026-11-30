/* global Zotero, Components, Services, document, window, MutationObserver, dump,
  ZV_THEME, ZV_SETTINGS_PANE, ZV_SETTINGS_SELECT,
  ZV_I18N_CURRENT_LANG, ZV_I18N_RESOLVE, ZV_I18N_APPLY, ZV_I18N_STR, ZV_I18N_ACTION */
"use strict";

// ── Pref helpers ─────────────────────────────────────────────────────────────
// Uses raw XPCOM — the only thing reliably available in every Gecko chrome
// sandbox without imports or external globals.

// Legacy preference branch, kept for migration/compatibility with the
// original zotero-vim add-on (add-on ID: zotero-vim@zotero-vim).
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
    return true;
  } catch (e) {
    dump("[ZoteroVim] prefs set failed (" + key + "): " + e + "\n");
    return false;
  }
}

// ── Default bindings (kept in sync with zoteroVim.js) ────────────────────────
const ZV_DEFAULT_BINDINGS = {
  "normal:j":       "scrollDown",
  "normal:k":       "scrollUp",
  "normal:H":       "scrollLeft",
  "normal:L":       "scrollRight",
  "normal:h":       "prevPage",
  "normal:l":       "nextPage",
  "normal:gg":      "firstPage",
  "normal:G":       "lastPage",
  "normal:ctrl+d":  "halfPageDown",
  "normal:ctrl+u":  "halfPageUp",
  "normal:ctrl+f":  "fullPageDown",
  "normal:ctrl+b":  "fullPageUp",
  "normal:ctrl+o":  "navigateBack",
  "normal:ctrl+i":  "navigateForward",
  "normal:/":       "openSearch",
  "normal::":       "openCommandPalette",
  "normal:*":       "searchWordForward",
  "normal:#":       "searchWordBackward",
  "normal:n":       "findNext",
  "normal:N":       "findPrevious",
  "normal:f":       "followLink",
  "normal:.":       "repeatLastChange",
  "normal:[":       "prevAnnotation",
  "normal:]":       "nextAnnotation",
  "normal:[a":      "prevAnnotation",
  "normal:]a":      "nextAnnotation",
  "normal:[f":      "prevFigure",
  "normal:]f":      "nextFigure",
  "normal:[t":      "prevTable",
  "normal:]t":      "nextTable",
  "normal:[s":      "prevHeading",
  "normal:]s":      "nextHeading",
  "normal:[m":      "prevBookmark",
  "normal:]m":      "nextBookmark",
  "normal:enter":   "editAnnotation",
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
  "normal:Zb":      "filterBlue",
  "normal:Zp":      "filterPurple",
  "normal:Za":      "filterClear",
  "normal:v":       "enterVisual",
  "normal:c":       "enterCursor",
  "normal:V":       "flashVisual",
  "normal:C":       "flashCursor",
  "normal:i":       "enterInsert",
  "normal:J":       "mainPrevTab",
  "normal:K":       "mainNextTab",
  "normal:ctrl+h":  "focusReaderSplitLeft",
  "normal:ctrl+j":  "focusReaderSplitDown",
  "normal:ctrl+k":  "focusReaderSplitUp",
  "normal:ctrl+l":  "focusReaderSplitRight",
  "normal:escape":  "clearSearch",
  // Normal mode — space-chord bindings (delegate to main window)
  "normal: p":   "openSettings",
  "normal: e":   "toggleReaderSidebarOutline",
  "normal: -":   "toggleReaderSplitHorizontal",
  "normal: |":   "toggleReaderSplitVertical",
  "normal: s":   "toggleReaderSpread",
  "normal: S":   "toggleReaderSpreadParity",
  "normal: rt":  "openReaderThemePicker",
  "normal: rn":  "toggleReaderNotesSidebar",
  "normal: bj":  "mainTabPick",
  "normal: ff":  "mainFuzzyAll",
  "normal: fb":  "mainFuzzyCollection",
  "normal: fg":  "readerCaptionPick",
  "normal: fh":  "readerOutlinePick",
  "normal: n":   "mainNotesLayout",
  "normal: yy":  "mainYankCitekey",
  "normal: o":   "mainOpenPDF",
  "normal: q":   "mainClosePDF",
  "normal: m":   "toggleMarksExplorer",
  "normal: ay":  "highlightYellow",
  "normal: aY":  "underlineYellow",
  "normal: ar":  "highlightRed",
  "normal: aR":  "underlineRed",
  "normal: ag":  "highlightGreen",
  "normal: aG":  "underlineGreen",
  "normal: ab":  "highlightBlue",
  "normal: aB":  "underlineBlue",
  "normal: ap":  "highlightPurple",
  "normal: aP":  "underlinePurple",
  "normal: am":  "highlightMagenta",
  "normal: aM":  "underlineMagenta",
  "normal: ao":  "highlightOrange",
  "normal: aO":  "underlineOrange",
  "normal: as":  "highlightGray",
  "normal: aS":  "underlineGray",
  "normal: ah":  "restyleHighlight",
  "normal: au":  "restyleUnderline",
  "normal: at":  "recolorBlack",
  "visual:j":       "extendDown",
  "visual:k":       "extendUp",
  "visual:h":       "extendLeft",
  "visual:l":       "extendRight",
  "visual:0":       "extendLineStart",
  "visual:$":       "extendLineEnd",
  "visual:)":       "extendSentenceForward",
  "visual:(":       "extendSentenceBackward",
  "visual:}":       "extendParagraphForward",
  "visual:{":       "extendParagraphBackward",
  "visual:w":       "extendWordForward",
  "visual:b":       "extendWordBackward",
  "visual:iw":      "visualInnerWord",
  "visual:i\u0022":  "visualInnerDoubleQuote",
  "visual:i(":      "visualInnerParen",
  "visual:i[":      "visualInnerBracket",
  "visual:i{":      "visualInnerBrace",
  "visual:zy":      "highlightYellow",
  "visual:zr":      "highlightRed",
  "visual:zg":      "highlightGreen",
  "visual:zl":      "highlightBlue",
  "visual:zp":      "highlightPurple",
  "visual:ay":      "highlightYellow",
  "visual:aY":      "underlineYellow",
  "visual:ar":      "highlightRed",
  "visual:aR":      "underlineRed",
  "visual:ag":      "highlightGreen",
  "visual:aG":      "underlineGreen",
  "visual:ab":      "highlightBlue",
  "visual:aB":      "underlineBlue",
  "visual:ap":      "highlightPurple",
  "visual:aP":      "underlinePurple",
  "visual:am":      "highlightMagenta",
  "visual:aM":      "underlineMagenta",
  "visual:ao":      "highlightOrange",
  "visual:aO":      "underlineOrange",
  "visual:as":      "highlightGray",
  "visual:aS":      "underlineGray",
  "visual:za":      "addNote",
  "visual:i":       "addNote",
  "visual:y":       "copySelection",
  "visual:yy":      "yankParagraph",
  "visual:t":       "translateSelection",
  "visual:#":       "searchSelection",
  "visual:o":       "swapVisualEnds",
  "visual:.":       "repeatLastChange",
  "visual:V":       "flashVisual",
  "visual:v":       "exitMode",
  "visual:escape":  "exitMode",
  "cursor:j":       "cursorDown",
  "cursor:k":       "cursorUp",
  "cursor:h":       "cursorLeft",
  "cursor:l":       "cursorRight",
  "cursor:w":       "cursorWordForward",
  "cursor:W":       "cursorBigWordForward",
  "cursor:b":       "cursorWordBackward",
  "cursor:B":       "cursorBigWordBackward",
  "cursor:0":       "cursorLineStart",
  "cursor:$":       "cursorLineEnd",
  "cursor:f":       "cursorFindForward",
  "cursor:F":       "cursorFindBackward",
  "cursor:t":       "cursorTillForward",
  "cursor:T":       "cursorTillBackward",
  "cursor:*":       "searchWordForward",
  "cursor:#":       "searchWordBackward",
  "cursor:C":       "flashCursor",
  "cursor:v":       "cursorToVisual",
  "cursor:escape":  "exitMode",
  "insert:escape":  "exitMode",
  // Reader — <leader><space> fuzzy Table of Contents picker (original plugin)
  "normal:  ":      "fuzzyTOC",
  "normal: /":      "showShortcutHelp",
  "normal: ?":      "showShortcutHelp",
  // Main window — <space> chords
  // The space key generates ' ' so the key part starts with a space character.
  // Displayed as <space>xx in the UI to avoid confusion.
  "main:  ":    "mainFuzzyAll",
  "main: ff":   "mainFuzzyAll",
  "main: fb":   "mainFuzzyCollection",
  "main:s":     "mainToggleWorkset",
  "main: ss":   "mainShowWorkset",
  "main: sc":   "mainClearWorkset",
  "main: bc":   "mainCreateReadingGroup",
  "main: ba":   "mainAppendReadingGroup",
  "main: bl":   "mainShowReadingGroups",
  "main: ta":   "mainAddWorksetTag",
  "main: tr":   "mainRemoveWorksetTag",
  "main: ca":   "mainAddWorksetToCollection",
  "main: bj":   "mainTabPick",
  "main: n":    "mainNotesLayout",
  "main: rn":   "toggleReaderNotesSidebar",
  "main: e":    "mainFocusTree",
  "main: yy":   "mainYankCitekey",
  "main: o":    "mainOpenPDF",
  "main: q":    "mainClosePDF",
  "main: p":    "openSettings",
  "main: /":    "mainFocusSearch",
  "main: ?":    "showShortcutHelp",
  "main::":     "openCommandPalette",
  "main:/":     "mainSearch",
  "main: wh":   "mainFocusLeft",
  "main: wl":   "mainFocusRight",
  "main: ww":   "mainFocusItems",
  // Main window — bare keys
  "main:j":      "mainNavDown",
  "main:k":      "mainNavUp",
  "main:h":      "mainTreeCollapse",
  "main:l":      "mainTreeExpand",
  "main:gg":     "mainNavFirst",
  "main:G":      "mainNavLast",
  "main:J":      "mainPrevTab",
  "main:K":      "mainNextTab",
  "main:t0":     "mainColoredTagClear",
  "main:t1":     "mainColoredTag1",
  "main:t2":     "mainColoredTag2",
  "main:t3":     "mainColoredTag3",
  "main:t4":     "mainColoredTag4",
  "main:t5":     "mainColoredTag5",
  "main:t6":     "mainColoredTag6",
  "main:t7":     "mainColoredTag7",
  "main:t8":     "mainColoredTag8",
  "main:t9":     "mainColoredTag9",
  "main:za":     "mainTreeToggle",
  "main:zo":     "mainTreeOpenOnly",
  "main:zc":     "mainTreeCloseOnly",
  "main:R":      "mainTreeExpandAll",
  "main:M":      "mainTreeCollapseAll",
  "main:backspace": "mainTreeParent",
  "main:enter":     "mainActivate",
  "main:return":    "mainActivate",
  "main:y":         "mainYankCitation",
  "main:yy":        "mainYankCitekey",
};

const ZV_ACTION_LABELS = {
  scrollDown:              "Scroll down",
  scrollUp:                "Scroll up",
  scrollLeft:              "Scroll left (Shift+h)",
  scrollRight:             "Scroll right (Shift+l)",
  prevPage:                "Previous page",
  nextPage:                "Next page",
  firstPage:               "First page (gg)",
  lastPage:                "Last page (G)",
  halfPageDown:            "Half-page down",
  halfPageUp:              "Half-page up",
  fullPageDown:            "Full-page down",
  fullPageUp:              "Full-page up",
  navigateBack:            "Previous reading position (Ctrl+o)",
  navigateForward:         "Next reading position (Ctrl+i)",
  scrollTop:               "Scroll — current page to top of view (zt)",
  scrollCenter:            "Scroll — current page to center of view (zz)",
  scrollBottom:            "Scroll — current page to bottom of view (zb)",
  zoomIn:                  "Zoom in (zi)",
  zoomOut:                 "Zoom out (zo)",
  zoomReset:               "Zoom reset to 100% (z0)",
  openSearch:              "Open find bar",
  fuzzyTOC:                "Reader: fuzzy Table-of-Contents picker (<leader><space>)",
  readerCaptionPick:       "Reader: search figure and table captions (<leader>fg)",
  findNext:                "Jump to next search match (n)",
  findPrevious:            "Jump to previous search match (N)",
  followLink:              "Follow a PDF hyperlink — show hints (f)",
  searchWordForward:       "Search word under cursor forward (*)",
  searchWordBackward:      "Search word under cursor backward (#)",
  repeatLastChange:        "Repeat last annotation change (.)",
  prevAnnotation:          "Jump to previous annotation ([, [a)",
  nextAnnotation:          "Jump to next annotation (], ]a)",
  prevFigure:              "Jump to previous figure caption ([f)",
  nextFigure:              "Jump to next figure caption (]f)",
  prevTable:               "Jump to previous table caption ([t)",
  nextTable:               "Jump to next table caption (]t)",
  prevHeading:             "Jump to previous PDF heading ([s)",
  nextHeading:             "Jump to next PDF heading (]s)",
  prevBookmark:            "Jump to previous saved mark ([m)",
  nextBookmark:            "Jump to next saved mark (]m)",
  clearSearch:             "Clear / close search",
  enterVisual:             "Enter Visual mode",
  enterCursor:             "Enter Cursor mode (c)",
  flashCursor:             "Flash: locate visible text in Cursor mode (C)",
  flashVisual:             "Flash: select visible text in Visual mode (V)",
  enterInsert:             "Enter Insert mode (focuses annotation comment if selected)",
  exitMode:                "Exit to Normal mode",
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
  extendLineStart:         "Extend selection — start of current line (0)",
  extendLineEnd:           "Extend selection — end of current line ($)",
  visualInnerWord:         "Select inner word (iw)",
  visualInnerDoubleQuote:  "Select inside double quotes — i\"",
  visualInnerParen:        "Select inside parentheses — i(",
  visualInnerBracket:      "Select inside brackets — i[",
  visualInnerBrace:        "Select inside braces — i{",
  // Cursor mode
  cursorDown:              "Move caret down one visual line (cursor mode)",
  cursorUp:                "Move caret up one visual line (cursor mode)",
  cursorLeft:              "Move caret left one character (cursor mode)",
  cursorRight:             "Move caret right one character (cursor mode)",
  cursorWordForward:       "Move caret forward one word (cursor mode)",
  cursorBigWordForward:    "Move caret forward one WORD (cursor mode)",
  cursorWordBackward:      "Move caret backward one word (cursor mode)",
  cursorBigWordBackward:   "Move caret backward one WORD (cursor mode)",
  cursorLineStart:         "Move caret to start of line (cursor mode)",
  cursorLineEnd:           "Move caret to end of line (cursor mode)",
  cursorFindForward:       "Find character forward on line (cursor f)",
  cursorFindBackward:      "Find character backward on line (cursor F)",
  cursorTillForward:       "Move before character forward on line (cursor t)",
  cursorTillBackward:      "Move after character backward on line (cursor T)",
  cursorToVisual:          "Enter Visual mode from current caret (cursor mode)",
  highlightYellow:         "Highlight — Yellow",
  highlightRed:            "Highlight — Red",
  highlightGreen:          "Highlight — Green",
  highlightBlue:           "Highlight — Blue",
  highlightPurple:         "Highlight — Purple",
  highlightMagenta:        "Highlight — Magenta",
  highlightOrange:         "Highlight — Orange",
  highlightGray:           "Highlight — Gray",
  underlineYellow:         "Underline — Yellow",
  underlineRed:            "Underline — Red",
  underlineGreen:          "Underline — Green",
  underlineBlue:           "Underline — Blue",
  underlinePurple:         "Underline — Purple",
  underlineMagenta:        "Underline — Magenta",
  underlineOrange:         "Underline — Orange",
  underlineGray:           "Underline — Gray",
  restyleHighlight:        "Convert selected annotation to a highlight (<leader>ah)",
  restyleUnderline:        "Convert selected annotation to an underline (<leader>au)",
  recolorBlack:            "Recolour a text annotation black (<leader>at)",
  addNote:                 "Add note / comment",
  copySelection:           "Copy selection to clipboard",
  translateSelection:      "Translate selection with Translate for Zotero (t)",
  searchSelection:         "Open find bar and search for selection (#)",
  swapVisualEnds:          "Swap selection anchor/focus — jump to other end (o)",
  editAnnotation:          "Open annotation comment for editing (after [ / ])",
  deleteAnnotation:        "Delete selected annotation (dd)",
  filterYellow:            "Filter sidebar → Yellow annotations (Zy)",
  filterRed:               "Filter sidebar → Red annotations (Zr)",
  filterGreen:             "Filter sidebar → Green annotations (Zg)",
  filterBlue:              "Filter sidebar → Blue annotations (Zb)",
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
  // Main window actions
  mainFuzzyAll:        "Main window: fuzzy picker — all items (<space>ff)",
  mainFuzzyCollection: "Main window: fuzzy picker — current collection (<space>fb)",
  mainNotesLayout:     "Main window: open notes layout (<space>n)",
  toggleReaderNotesSidebar: "Reader: toggle notes sidebar (<space>rn)",
  mainFocusTree:       "Main window: focus collection tree (<space>e)",
  mainFocusLeft:       "Main window: focus collection tree (<space>wh)",
  mainFocusRight:      "Main window: focus detail pane (<space>wl)",
  mainFocusItems:      "Main window: focus items list (<space>ww)",
  mainYankCitekey:     "Main window: copy BetterBibTeX citekey (yy)",
  mainOpenPDF:         "Main window: open PDF of selected item (<space>o)",
  mainClosePDF:        "Main window: close active PDF tab (<space>q)",
  mainFocusSearch:     "Main window: focus search bar (<space>/)",
  mainSearch:          "Library: filter collections / search items in the focused pane (/)",
  mainNavDown:         "Main window: navigate down (j)",
  mainNavUp:           "Main window: navigate up (k)",
  mainNavFirst:        "Main window: go to first item (gg)",
  mainNavLast:         "Main window: go to last item (G)",
  mainActivate:        "Main window: open PDF of selected item (Enter)",
  mainYankCitation:    "Main window: copy full bibliographic reference (y)",
  regenerateBibtexKey: "Better BibTeX: regenerate citation key for the selection",
  mainTabPick:         "Main window: tab picker (<space>bj)",
  mainToggleWorkset:   "Main window: add/remove items in the selection set (s)",
  mainShowWorkset:     "Main window: review the selection set (<space>ss)",
  mainClearWorkset:    "Main window: clear the selection set (<space>sc)",
  mainCreateReadingGroup: "Library: create a reading group from the selection (<space>bc)",
  mainAppendReadingGroup: "Library: add PDFs to a reading group (<space>ba)",
  mainShowReadingGroups:  "Library: browse saved reading groups (<space>bl)",
  mainAddWorksetTag:      "Library: add a tag to the selected items (<space>ta)",
  mainRemoveWorksetTag:   "Library: remove a tag from the selected items (<space>tr)",
  mainAddWorksetToCollection: "Library: add the selected items to a collection (<space>ca)",
  mainPrevTab:         "Main window: switch to previous tab (J)",
  mainNextTab:         "Main window: switch to next tab (K)",
  mainColoredTag1:     "Main window: toggle Zotero colored tag 1 (t1)",
  mainColoredTag2:     "Main window: toggle Zotero colored tag 2 (t2)",
  mainColoredTag3:     "Main window: toggle Zotero colored tag 3 (t3)",
  mainColoredTag4:     "Main window: toggle Zotero colored tag 4 (t4)",
  mainColoredTag5:     "Main window: toggle Zotero colored tag 5 (t5)",
  mainColoredTag6:     "Main window: toggle Zotero colored tag 6 (t6)",
  mainColoredTag7:     "Main window: toggle Zotero colored tag 7 (t7)",
  mainColoredTag8:     "Main window: toggle Zotero colored tag 8 (t8)",
  mainColoredTag9:     "Main window: toggle Zotero colored tag 9 (t9)",
  mainColoredTagClear: "Main window: remove all colored tags from selection (t0)",
  mainTreeToggle:      "Main window: toggle expand/collapse collection (za)",
  mainTreeOpenOnly:    "Main window: expand collection only (zo)",
  mainTreeCloseOnly:   "Main window: collapse collection only (zc)",
  mainTreeExpand:      "Main window: expand collection or enter item list (l)",
  mainTreeCollapse:    "Main window: collapse collection or move to parent (h)",
  mainTreeParent:      "Main window: jump to parent collection (Backspace)",
  mainTreeExpandAll:   "Main window: expand all collections (R)",
  mainTreeCollapseAll: "Main window: collapse all collections (M)",
  // Reader split view / outline
  focusReaderSplitLeft:   "Reader: focus open outline or left split pane",
  focusReaderSplitDown:   "Reader: focus lower split pane (or toggle in vertical split)",
  focusReaderSplitUp:     "Reader: focus upper split pane (or toggle in vertical split)",
  focusReaderSplitRight:  "Reader: return from outline to PDF, or focus right split pane",
  toggleReaderSplitHorizontal: "Reader: toggle horizontal split (<space>-)",
  toggleReaderSplitVertical:   "Reader: toggle vertical split (<space>|)",
  toggleReaderSpread:       "Reader: toggle single/two-page view (<space>s)",
  toggleReaderSpreadParity: "Reader: switch odd/even page pairing (<space>S)",
  setReaderSinglePage:      "Reader: use single-page view",
  setReaderOddSpread:       "Reader: pair pages starting with odd pages (1–2, 3–4)",
  setReaderEvenSpread:      "Reader: pair pages starting with even pages (1, 2–3, 4–5)",
  toggleReaderSidebarOutline:  "Reader: toggle outline explorer overlay (<space>e)",
  readerOutlinePick:           "Reader: search PDF headings (<space>fh)",
  focusReaderSidebar:          "Reader: focus or reopen outline explorer overlay",
  toggleMarksExplorer:         "Reader: toggle marks explorer overlay (<space>m)",
  openSettings:                 "Open Vim Mode settings (<space>p)",
  openReaderThemePicker:        "Reader: open PDF themes (f shows hints) (<space>rt)",
  showShortcutHelp:            "Show all plugin shortcuts (<space>?)",
  openCommandPalette:          "Open the searchable command palette (:)",
};

const ZV_ALL_ACTIONS = Object.keys(ZV_ACTION_LABELS).sort();

// ── Plugin commands (Settings → Plugin commands) ──────────────────────────────
// Each non-empty, non-# line is "Name = <JS call>" that invokes another
// plugin's public globals (e.g. Zotero.BetterBibTeX.*). Names become bindable
// actions of the form "plugin:<Name>".
function _zvParsePluginCommands(raw) {
  const out = {};
  for (const line of String(raw || "").split("\n")) {
    const s = line.trim();
    if (!s || s.startsWith("#")) continue;
    const eq = s.indexOf("=");
    if (eq < 0) continue;
    const name = s.slice(0, eq).trim();
    const expr = s.slice(eq + 1).trim();
    if (name && expr) out[name] = expr;
  }
  return out;
}

function _zvPluginActionNames() {
  return Object.keys(_zvParsePluginCommands(_zvGet("pluginCommands", "")))
    .map((n) => "plugin:" + n);
}

/**
 * All actions shown in the binding dropdown. User plugin commands come FIRST
 * so they're immediately visible at the top of the list (the built-in list is
 * long), followed by the built-ins.
 */
function _zvAllActions() {
  return _zvPluginActionNames().sort().concat(ZV_ALL_ACTIONS);
}

/** Display label for an action, including user plugin commands. */
function _zvActionLabel(action, lang) {
  if (typeof action === "string" && action.startsWith("plugin:")) {
    return "Plugin: " + action.slice("plugin:".length);
  }
  return ZV_I18N_ACTION(action, lang) || action;
}

// Zotero's own namespaces on the `Zotero` global (from Zotero's source). Used
// to filter the globals browser down to namespaces added by *plugins* — e.g.
// Zotero.BetterBibTeX. Anything on `Zotero` not in this set is treated as a
// plugin-provided namespace.
const ZV_CORE_ZOTERO_NAMESPACES = new Set([
  "API", "AnnotationBox", "Annotations", "AttachmentReadObserver", "Attachments",
  "BrowserRequest", "CachedTypes", "CharacterSets", "Cite", "CiteProc", "CiteprocRs",
  "Collection", "CollectionTreeRow", "Collections", "CommandLineIngester", "CreatorTypes",
  "Creators", "DB", "DBConnection", "DataCache", "DataDirectory", "DataObject",
  "DataObjectUtilities", "DataObjects", "Date", "Debug", "Dictionaries",
  "DisjointSetForest", "DragDrop", "Duplicates", "EditorInstance",
  "EditorInstanceUtilities", "Error", "Exception", "Feed", "FeedItem", "FeedItems",
  "FeedReader", "Feeds", "File", "FileDragDataProvider", "FileHandlers", "FileTypes",
  "FullText", "Fulltext", "Group", "Groups", "HTTP", "HTTPIntegrationClient",
  "HardConfirmationDialog", "History", "ID", "ID_Tracker", "IPC", "ISBN", "Integration",
  "Intl", "Item", "ItemFields", "ItemPaneManager", "ItemTreeManager", "ItemTypes",
  "Items", "JSON", "Keys", "Libraries", "Library", "Locale", "LocateManager", "MIME",
  "MIMETypeHandler", "MenuManager", "Note", "Notes", "Notifier", "OSKeyStore", "OpenPDF",
  "OpenURL", "PDFWorker", "Plugins", "PreferencePanes", "Prefs", "Profile",
  "ProgressQueue", "ProgressQueueDialog", "ProgressQueues", "ProgressWindow",
  "ProgressWindowSet", "Promise", "Prompt", "Proxies", "Proxy", "QuickCopy", "RDF",
  "Reader", "RecognizeDocument", "RelationPredicates", "Relations", "Repo", "Report",
  "Retractions", "Router", "SDT", "Schema", "Search", "SearchConditions", "Searches",
  "Server", "Session", "SingleFile", "Standalone", "Streamer", "Streamer_Module",
  "Style", "Styles", "Sync", "SyncedSettings", "TagSelector", "Tags",
  "TempFileDragDataProvider", "Timeline", "Translate", "Translator", "Translators",
  "UIProperties", "URI", "UndoHistory", "Users", "Utilities", "VersionHeader",
  "WebProgressFinishListener",
]);

/** True for built-in containers/values we should not descend into. */
function _zvIsBuiltinObject(obj) {
  const tag = Object.prototype.toString.call(obj);
  return /\[object (Array|Map|Set|WeakMap|WeakSet|Date|RegExp|Promise|Error|ArrayBuffer|DataView|[A-Za-z]*Array)\]/.test(tag);
}

/**
 * Keys to inspect on an object: its own property names plus inherited
 * prototype methods (class instances such as Better BibTeX's KeyManager keep
 * their methods on the prototype), stopping before Object.prototype.
 */
function _zvObjectKeys(obj) {
  const keys = new Set();
  let o = obj;
  let depth = 0;
  while (o && depth < 4) {
    let names = [];
    try { names = Object.getOwnPropertyNames(o); } catch (_) { names = []; }
    for (const k of names) keys.add(k);
    let next = null;
    try { next = Object.getPrototypeOf(o); } catch (_) { break; }
    // Stop before the realm's Object.prototype (its own prototype is null),
    // compared structurally so it works across sandbox realms.
    if (next === null || Object.getPrototypeOf(next) === null) break;
    o = next;
    depth++;
  }
  return keys;
}

/** Split a string on top-level separators (ignores (), {}, [], and quotes). */
function _zvTopLevelSplit(str, sep = ",") {
  const out = [];
  let depth = 0, cur = "", quote = null;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (quote) { cur += c; if (c === quote && str[i - 1] !== "\\") quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; cur += c; continue; }
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") depth--;
    if (c === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim() || out.length) out.push(cur);
  return out;
}

/** Strip a top-level `= default` from a parameter/entry. */
function _zvStripDefault(entry) {
  let depth = 0, quote = null;
  for (let i = 0; i < entry.length; i++) {
    const c = entry[i];
    if (quote) { if (c === quote && entry[i - 1] !== "\\") quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") depth--;
    else if (c === "=" && depth === 0
        && entry[i + 1] !== ">" && entry[i + 1] !== "=" && entry[i - 1] !== "=") {
      return entry.slice(0, i).trim();
    }
  }
  return entry.trim();
}

/** Turn a raw parameter list into a placeholder signature (names only). */
function _zvFormatParams(raw) {
  const parts = _zvTopLevelSplit(raw).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (let p of parts) {
    p = _zvStripDefault(p);
    if (!p) continue;
    if (p.startsWith("{")) {
      const inner = p.slice(1, p.lastIndexOf("}") >= 0 ? p.lastIndexOf("}") : undefined);
      const keys = _zvTopLevelSplit(inner).map((e) => {
        const k = _zvStripDefault(e).trim();
        const colon = k.indexOf(":");
        return (colon >= 0 ? k.slice(0, colon) : k).trim();
      }).filter(Boolean);
      out.push("{ " + keys.join(", ") + " }");
    } else if (p.startsWith("[")) {
      const inner = p.slice(1, p.lastIndexOf("]") >= 0 ? p.lastIndexOf("]") : undefined);
      const items = _zvTopLevelSplit(inner).map((e) => _zvStripDefault(e).trim()).filter(Boolean);
      out.push("[ " + items.join(", ") + " ]");
    } else {
      out.push(p);
    }
  }
  return out.join(", ");
}

/**
 * Best-effort parameter signature of a function, e.g. "ids, { warn, replace }".
 * Parsed from Function.prototype.toString(); returns "" for native/bound or
 * when nothing useful can be read.
 */
function _zvFunctionParams(fn) {
  let src;
  try { src = Function.prototype.toString.call(fn); } catch (_) { return ""; }
  if (!src || src.indexOf("[native code]") >= 0) return "";
  const open = src.indexOf("(");
  if (open < 0) {
    const m = src.match(/^\s*([A-Za-z_$][\w$]*)\s*=>/);
    return m ? m[1] : "";
  }
  let depth = 0, end = -1;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "(") depth++;
    else if (c === ")") { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) return "";
  return _zvFormatParams(src.slice(open + 1, end));
}

/**
 * Discover callable paths on plugin-provided namespaces, walking nested
 * objects and their prototype methods up to a few levels. Scans two roots:
 *   - `Zotero.*` namespaces not part of Zotero core (e.g. Zotero.BetterBibTeX)
 *   - main-window globals that look like plugin namespaces — plain objects
 *     with callable members (e.g. window.ZoteroAnkiCards)
 * Returns a sorted array of dotted paths like "Zotero.BetterBibTeX.KeyManager.fill".
 */
function _zvDiscoverPluginCalls() {
  const results = [];
  const seen = new Set();
  const walk = (path, obj, depth) => {
    if (depth > 3 || !obj || typeof obj !== "object" || seen.has(obj)) return;
    seen.add(obj);
    if (_zvIsBuiltinObject(obj)) return;
    let keys;
    try { keys = _zvObjectKeys(obj); } catch (_) { return; }
    for (const k of keys) {
      if (k === "constructor" || k === "prototype" || k.startsWith("_")) continue;
      let v;
      try { v = obj[k]; } catch (_) { continue; }
      const p = path + "." + k;
      if (typeof v === "function") {
        results.push({ path: p, params: _zvFunctionParams(v) });
        if (results.length >= 3000) return;
      } else if (v && typeof v === "object" && depth < 3) {
        walk(p, v, depth + 1);
      }
    }
  };

  // 1. Zotero.* namespaces that aren't Zotero core (own names, enumerable or not).
  try {
    for (const k of Object.getOwnPropertyNames(Zotero)) {
      if (ZV_CORE_ZOTERO_NAMESPACES.has(k) || k.startsWith("_") || !/^[A-Z]/.test(k)) continue;
      let v;
      try { v = Zotero[k]; } catch (_) { continue; }
      if (v && typeof v === "object") walk("Zotero." + k, v, 1);
    }
  } catch (_) {}

  // 2. Main-window globals that look like plugin namespaces: plain objects
  //    (object literals) with callable members — avoids the Web API surface.
  const WINDOW_SKIP = new Set([
    "Zotero", "Services", "Components", "ChromeUtils", "ChromeWorker", "Cu", "Cc", "Ci",
    "XPCOMUtils", "PathUtils", "IOUtils", "Localization", "XMLSerializer", "Worker",
    "JSON", "Math", "Reflect", "Intl", "Atomics", "WebAssembly", "console",
  ]);
  try {
    const win = (typeof Zotero.getMainWindow === "function") ? Zotero.getMainWindow() : null;
    if (win) {
      for (const k of Object.getOwnPropertyNames(win)) {
        if (k.startsWith("_") || !/^[A-Z]/.test(k) || WINDOW_SKIP.has(k)) continue;
        let v;
        try { v = win[k]; } catch (_) { continue; }
        if (!v || typeof v !== "object") continue;
        // Plain object (object literal)? Its prototype's prototype is null in
        // any realm; class instances / DOM objects have a deeper chain.
        let proto;
        try { proto = Object.getPrototypeOf(v); } catch (_) { continue; }
        if (!(proto && Object.getPrototypeOf(proto) === null)) continue;
        walk("window." + k, v, 1);
      }
    }
  } catch (_) {}

  results.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return results;
}

const ZV_SCROLL_DEFAULTS = {
  mode: 'follow',
  scrollStep: 60,
  smoothFollowSpeed: 2000,
  smoothInitialSpeed: 2000,
  smoothMaxSpeed: 2000,
  smoothAcceleration: 2600,
  smoothDeceleration: 4200,
  smoothStopOnRelease: false,
};

// True when the pref key exists at all (regardless of value) — used to
// distinguish "never set" from "explicitly set" during legacy migration.
function _zvHasPref(key) {
  try {
    return _zvPrefs().getPrefType(ZV_PREFIX + key) !== 0;
  } catch (_) {
    return false;
  }
}

function _zvClampInt(value, fallback, min, max) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function _zvFlashStatus(el, text, color) {
  if (!el) return;
  el.textContent = text;
  if (color) el.style.color = "var(--zv-theme-success, " + color + ")";
  window.setTimeout(() => { el.textContent = ""; }, 1800);
}

// XUL <checkbox> fires neither "change" nor "input": state changes arrive as
// "command" (click path) and "CheckboxStateChange" (checked setter — covers
// keyboard and programmatic toggles). Bind both, plus click, deduped by the
// last seen value so saving happens exactly once per toggle.
function _zvBindCheckbox(cb, onChange) {
  let last = cb.checked;
  const handler = () => {
    if (cb.checked === last) return;
    last = cb.checked;
    onChange(cb.checked);
  };
  cb.addEventListener("command", handler);
  cb.addEventListener("CheckboxStateChange", handler);
  cb.addEventListener("click", handler);
}

// XUL menulists emit "command"; native/rendered HTML selects emit "change".
function _zvSelectEvent(select) {
  return select?.localName === "select" ? "change" : "command";
}

function _zvOnSelect(select, handler) {
  select.addEventListener(_zvSelectEvent(select), handler);
}

// Bind a checkbox to a pref key and flash "Saved!" feedback on toggle.
function _zvSaveCheckbox(cb, key, statusEl) {
  _zvBindCheckbox(cb, (value) => {
    _zvSet(key, value);
    _zvFlashStatus(statusEl, ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()), "#5FB236");
  });
}

// ── DOM init ─────────────────────────────────────────────────────────────────
// Zotero loads pane scripts BEFORE inserting the pane markup (see _loadPane()
// in Zotero's preferences.js), so _zvInit() must wait for the pane elements.
// A fixed retry budget silently kills the whole pane if the first insertion is
// slow (e.g. right after install), so the wait is unbounded: exponential
// backoff capped at 1s, plus a MutationObserver that wakes up the moment the
// markup lands.

var _zvInitTries = 0;
var _zvInitStarted = 0;
var _zvInitObserver = null;
var _zvLogTS = 0;
var _zvBindingBaseline = "";

// Append a diagnostic line to <profile>/zv-startup.log (same file bootstrap.js
// uses) and mirror it to Zotero.debug.
function _zvLog(msg) {
  try { Zotero.debug('[ZoteroVim] [prefs] ' + msg); } catch (_) {}
  try {
    if (!_zvLogTS) _zvLogTS = Date.now();
    const file = Components.classes['@mozilla.org/file/directory_service;1']
      .getService(Components.interfaces.nsIProperties)
      .get('ProfD', Components.interfaces.nsIFile);
    file.append('zv-startup.log');
    const stream = Components.classes['@mozilla.org/network/file-output-stream;1']
      .createInstance(Components.interfaces.nsIFileOutputStream);
    stream.init(file, 0x02 | 0x08 | 0x10, 0o600, 0);
    const line = (Date.now() - _zvLogTS) + 'ms  [prefs] ' + msg + '\n';
    stream.write(line, line.length);
    stream.close();
  } catch (_) {}
}

// Run one init section in isolation so a single failure can't kill the pane.
function _zvSection(name, fn) {
  try {
    fn();
    _zvLog('section "' + name + '" wired');
  } catch (e) {
    _zvLog('section "' + name + '" FAILED: ' + e);
    if (e && e.stack) _zvLog(e.stack);
  }
}

function _zvScheduleInit() {
  // 50ms → 100ms → 200ms → 400ms → 800ms → 1000ms (capped), forever.
  const delay = Math.min(1000, 50 * Math.pow(2, Math.min(5, _zvInitTries++)));
  window.setTimeout(_zvInit, delay);
}

// Wake up the moment the pane markup is inserted into the prefs document.
function _zvWatchForPane() {
  try {
    if (_zvInitObserver) return;
    _zvInitObserver = new MutationObserver(() => _zvInit());
    _zvInitObserver.observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) {}
}

function _zvInit() {
  const scrollInput = document.getElementById("zv-scroll-step");
  if (!scrollInput) {
    _zvScheduleInit();
    return;
  }
  if (scrollInput._zvInited) return;
  scrollInput._zvInited = true;
  if (!_zvInitStarted) _zvInitStarted = Date.now();
  const lang = ZV_I18N_CURRENT_LANG();

  _zvSection("language", () => {
    const langSelect = document.getElementById("zv-language");
    if (langSelect) {
      langSelect.value = lang;
      _zvOnSelect(langSelect, () => {
        const next = ZV_I18N_RESOLVE(langSelect.value) || "en";
        _zvSet("language", next);
        ZV_I18N_APPLY(document, next);
        document.getElementById("zv-theme")?._zvSyncThemeCards?.();
        _zvLabelBindingSearch(next);
        // Relabel in place: duplicate/invalid rows are still unsaved edits.
        const tbody = document.getElementById("zv-bindings-body");
        for (const option of tbody?.querySelectorAll("option") || []) {
          if (ZV_ACTION_LABELS[option.value]) {
            option.textContent = _zvActionLabel(option.value, next);
          }
        }
        for (const button of tbody?.querySelectorAll(".zv-unbind-button") || []) {
          button.title = ZV_I18N_STR("zv.bindings.unbind", next);
        }
        _zvReadTable();
      });
    }
    ZV_I18N_APPLY(document, lang);
  });

  if (typeof ZV_SETTINGS_PANE === "undefined") _zvSection("tabs", _zvInitNativeTabs);

  // ── Appearance (plugin theme) ──────────────────────────────────────────────
  _zvSection("appearance", () => {
    if (typeof ZV_THEME !== "undefined" && typeof ZV_SETTINGS_PANE === "undefined") {
      ZV_THEME.attach(document);
    }
    const select = document.getElementById("zv-theme");
    if (!select) return;
    const saved = _zvGet("theme", "classic");
    const options = Array.from(select.querySelectorAll("option, menuitem"));
    select.value = options.some((option) => option.getAttribute("value") === saved)
      ? saved : "classic";
    const editor = document.getElementById("zv-theme-editor");
    const syncEditor = () => { if (editor) editor.hidden = select.value !== "custom"; };
    syncEditor();
    _zvOnSelect(select, () => {
      if (!_zvSet("theme", select.value)) select.value = _zvGet("theme", "classic");
      syncEditor();
    });
    if (editor && typeof ZV_THEME !== "undefined") {
      _zvInitCustomTheme(editor);
      select._zvSyncThemeCards = _zvRenderThemeCards(select, editor);
    }
  });

  // ── Modes ──────────────────────────────────────────────────────────────────
  _zvSection("modes", () => {
    const visualCb = document.getElementById("zv-visual-enabled");
    const cursorCb = document.getElementById("zv-cursor-enabled");
    const insertCb = document.getElementById("zv-insert-enabled");
    const noteEditorCb = document.getElementById("zv-note-editor-enabled");
    const noteNumbersCb = document.getElementById("zv-note-line-numbers");
    const mainCountCb = document.getElementById("zv-main-count-prefix");
    const jumplistCb = document.getElementById("zv-reader-jumplist");
    const readerProgressSelect = document.getElementById("zv-reader-progress");
    const modesStatus = document.getElementById("zv-modes-status");
    const notesStatus = document.getElementById("zv-notes-status") || modesStatus;

    if (visualCb) {
      visualCb.checked = _zvGet("mode.visual.enabled", true);
      _zvSaveCheckbox(visualCb, "mode.visual.enabled", modesStatus);
    }
    if (cursorCb) {
      cursorCb.checked = _zvGet("mode.cursor.enabled", true);
      _zvSaveCheckbox(cursorCb, "mode.cursor.enabled", modesStatus);
    }
    if (insertCb) {
      insertCb.checked = _zvGet("mode.insert.enabled", true);
      _zvSaveCheckbox(insertCb, "mode.insert.enabled", modesStatus);
    }
    if (noteEditorCb) {
      noteEditorCb.checked = _zvGet("noteEditor.enabled", true);
      _zvSaveCheckbox(noteEditorCb, "noteEditor.enabled", notesStatus);
    }
    if (noteNumbersCb) {
      noteNumbersCb.checked = _zvGet("noteEditor.lineNumbers", true);
      _zvSaveCheckbox(noteNumbersCb, "noteEditor.lineNumbers", notesStatus);
    }
    if (mainCountCb) {
      mainCountCb.checked = _zvGet("mainCountPrefix", true);
      _zvSaveCheckbox(mainCountCb, "mainCountPrefix", modesStatus);
    }
    if (jumplistCb) {
      jumplistCb.checked = _zvGet("reader.jumplist", false);
      _zvSaveCheckbox(jumplistCb, "reader.jumplist", modesStatus);
    }
    if (readerProgressSelect) {
      const progress = _zvGet("reader.progress", "transient");
      readerProgressSelect.value = ["off", "transient", "always"].includes(progress)
        ? progress : "transient";
      _zvOnSelect(readerProgressSelect, () => {
        _zvSet("reader.progress", readerProgressSelect.value);
        _zvFlashStatus(
          modesStatus,
          ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()),
          "#5FB236"
        );
      });
    }
    const spacekeysCb = document.getElementById("zv-spacekeys-enabled");
    if (spacekeysCb) {
      spacekeysCb.checked = _zvGet("spacekeys.enabled", true);
      _zvSaveCheckbox(spacekeysCb, "spacekeys.enabled", modesStatus);
    }
    const hintCaseSelect = document.getElementById("zv-hint-case");
    if (hintCaseSelect) {
      const hintCase = _zvGet("hintCase", "lower");
      hintCaseSelect.value = hintCase === "upper" ? "upper" : "lower";
      _zvOnSelect(hintCaseSelect, () => {
        _zvSet("hintCase", hintCaseSelect.value);
        _zvFlashStatus(
          modesStatus,
          ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()),
          "#5FB236"
        );
      });
    }
  });

  // ── Marks ──────────────────────────────────────────────────────────────────
  _zvSection("marks", () => {
    const marksPersistCb = document.getElementById("zv-marks-persist-enabled");
    const marksStatus = document.getElementById("zv-marks-config-status");
    if (marksPersistCb) {
      marksPersistCb.checked = _zvGet("marks.persist", false);
      _zvSaveCheckbox(marksPersistCb, "marks.persist", marksStatus);
    }
  });

  // ── Scroll ─────────────────────────────────────────────────────────────────
  _zvSection("scroll", () => {
    const modeSelect = document.getElementById("zv-scroll-mode");
    const followSpeedInput = document.getElementById("zv-smooth-follow-speed");
    const initialSpeedInput = document.getElementById("zv-smooth-initial-speed");
    const maxSpeedInput = document.getElementById("zv-smooth-max-speed");
    const accelInput = document.getElementById("zv-smooth-accel");
    const decelInput = document.getElementById("zv-smooth-decel");
    const stopOnReleaseCb = document.getElementById("zv-smooth-stop-on-release");
    const scrollStatus = document.getElementById("zv-scroll-config-status");
    const stepRow = document.getElementById("zv-scroll-step-row");
    const followRow = document.getElementById("zv-scroll-follow-row");
    const trapezoidBlock = document.getElementById("zv-scroll-trapezoid-block");

    // Legacy migration: no scroll.mode yet → honor an explicitly set old
    // smoothScroll bool (true → trapezoid, false → step); otherwise use the
    // default mode.
    const savedMode = _zvGet("scroll.mode", "");
    const mode = (savedMode === "step" || savedMode === "follow" || savedMode === "trapezoid")
      ? savedMode
      : (_zvHasPref("smoothScroll")
          ? (_zvGet("smoothScroll", true) ? "trapezoid" : "step")
          : ZV_SCROLL_DEFAULTS.mode);

    scrollInput.value = _zvGet("scrollStep", ZV_SCROLL_DEFAULTS.scrollStep);
    if (modeSelect) modeSelect.value = mode;
    if (followSpeedInput) {
      followSpeedInput.value = _zvGet("smoothScroll.followSpeed", ZV_SCROLL_DEFAULTS.smoothFollowSpeed);
    }
    if (initialSpeedInput) {
      initialSpeedInput.value = _zvGet("smoothScroll.initialSpeed", ZV_SCROLL_DEFAULTS.smoothInitialSpeed);
    }
    if (maxSpeedInput) {
      maxSpeedInput.value = _zvGet("smoothScroll.maxSpeed", ZV_SCROLL_DEFAULTS.smoothMaxSpeed);
    }
    if (accelInput) {
      accelInput.value = _zvGet("smoothScroll.acceleration", ZV_SCROLL_DEFAULTS.smoothAcceleration);
    }
    if (decelInput) {
      decelInput.value = _zvGet("smoothScroll.deceleration", ZV_SCROLL_DEFAULTS.smoothDeceleration);
    }
    if (stopOnReleaseCb) {
      stopOnReleaseCb.checked = _zvGet("smoothScroll.stopOnRelease", ZV_SCROLL_DEFAULTS.smoothStopOnRelease);
    }

    // Show only the parameter group of the active mode.
    const updateModeUI = () => {
      const m = modeSelect ? modeSelect.value : mode;
      if (stepRow) stepRow.hidden = m !== "step";
      if (followRow) followRow.hidden = m !== "follow";
      if (trapezoidBlock) trapezoidBlock.hidden = m !== "trapezoid";
    };

    // Scroll settings save automatically on change; numeric inputs are clamped
    // on "change" (fires on blur / Enter), so typing is never interrupted.
    const saveScrollConfig = () => {
      const scrollStep = _zvClampInt(scrollInput.value, ZV_SCROLL_DEFAULTS.scrollStep, 10, 500);
      const followSpeed = _zvClampInt(followSpeedInput?.value, ZV_SCROLL_DEFAULTS.smoothFollowSpeed, 100, 6000);
      const initialSpeed = _zvClampInt(initialSpeedInput?.value, ZV_SCROLL_DEFAULTS.smoothInitialSpeed, 50, 2000);
      const maxSpeed = _zvClampInt(maxSpeedInput?.value, ZV_SCROLL_DEFAULTS.smoothMaxSpeed, 100, 6000);
      const acceleration = _zvClampInt(accelInput?.value, ZV_SCROLL_DEFAULTS.smoothAcceleration, 100, 10000);
      const deceleration = _zvClampInt(decelInput?.value, ZV_SCROLL_DEFAULTS.smoothDeceleration, 100, 12000);
      const finalMaxSpeed = Math.max(maxSpeed, initialSpeed);

      scrollInput.value = scrollStep;
      if (followSpeedInput) followSpeedInput.value = followSpeed;
      if (initialSpeedInput) initialSpeedInput.value = initialSpeed;
      if (maxSpeedInput) maxSpeedInput.value = finalMaxSpeed;
      if (accelInput) accelInput.value = acceleration;
      if (decelInput) decelInput.value = deceleration;

      _zvSet("scrollStep", scrollStep);
      _zvSet("smoothScroll.followSpeed", followSpeed);
      _zvSet("smoothScroll.initialSpeed", initialSpeed);
      _zvSet("smoothScroll.maxSpeed", finalMaxSpeed);
      _zvSet("smoothScroll.acceleration", acceleration);
      _zvSet("smoothScroll.deceleration", deceleration);
      _zvSet("smoothScroll.stopOnRelease", !!stopOnReleaseCb?.checked);

      _zvFlashStatus(scrollStatus, ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()), "#5FB236");
    };

    updateModeUI();
    if (modeSelect) {
      _zvOnSelect(modeSelect, () => {
        _zvSet("scroll.mode", modeSelect.value);
        updateModeUI();
        _zvFlashStatus(scrollStatus, ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()), "#5FB236");
      });
    }
    scrollInput.addEventListener("change", saveScrollConfig);
    if (followSpeedInput) followSpeedInput.addEventListener("change", saveScrollConfig);
    if (initialSpeedInput) initialSpeedInput.addEventListener("change", saveScrollConfig);
    if (maxSpeedInput) maxSpeedInput.addEventListener("change", saveScrollConfig);
    if (accelInput) accelInput.addEventListener("change", saveScrollConfig);
    if (decelInput) decelInput.addEventListener("change", saveScrollConfig);
    if (stopOnReleaseCb) _zvSaveCheckbox(stopOnReleaseCb, "smoothScroll.stopOnRelease", scrollStatus);
  });

  // ── Default highlight colour ───────────────────────────────────────────────
  _zvSection("colour", () => {
    const colorSelect = document.getElementById("zv-default-color");
    const colorStatus = document.getElementById("zv-default-color-status");
    if (colorSelect) {
      colorSelect.value = _zvGet("defaultHighlightColor", "yellow");
      _zvOnSelect(colorSelect, () => {
        _zvSet("defaultHighlightColor", colorSelect.value);
        _zvFlashStatus(colorStatus, ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()), "#5FB236");
      });
    }
  });

  // ── Keybindings table ──────────────────────────────────────────────────────
  // ── Plugin commands ────────────────────────────────────────────────────────
  _zvSection("pluginCommands", () => {
    const ta = document.getElementById("zv-plugin-commands");
    const status = document.getElementById("zv-plugins-status");
    if (!ta) return;
    ta.value = _zvGet("pluginCommands", "");

    const save = () => {
      _zvSet("pluginCommands", ta.value);
      _zvFlashStatus(
        status,
        ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()),
        "#5FB236"
      );
    };
    let timer = null;
    ta.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(save, 600);
    });

    // ── Globals browser (installed plugins' public globals) ──────────────────
    const browseBtn  = document.getElementById("zv-plugins-browse");
    const searchInput = document.getElementById("zv-plugins-search");
    const resultsEl  = document.getElementById("zv-plugins-results");
    let allCalls = null;

    const addCommand = (item) => {
      const name = item.path.replace(/^(?:Zotero|window)\./, "");
      const line = name + " = " + item.path + "(" + (item.params || "") + ")";
      ta.value = (ta.value.replace(/\s*$/, "") + "\n" + line).replace(/^\n+/, "");
      save();
    };

    const renderResults = () => {
      if (!resultsEl) return;
      resultsEl.style.display = "block";
      resultsEl.innerHTML = "";
      const lang = ZV_I18N_CURRENT_LANG();
      const q = (searchInput ? searchInput.value : "").trim().toLowerCase();
      const list = (allCalls || [])
        .filter((it) => !q || it.path.toLowerCase().includes(q)
          || (it.params || "").toLowerCase().includes(q))
        .slice(0, 200);
      if (!list.length) {
        const d = _zvH("div");
        d.style.cssText = "padding: 8px; color: #888;";
        d.textContent = ZV_I18N_STR(q ? "zv.plugins.nomatch" : "zv.plugins.nofound", lang);
        resultsEl.appendChild(d);
        return;
      }
      for (const it of list) {
        const row = _zvH("div");
        row.style.cssText =
          "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 8px;border-bottom:1px solid #eee;";
        const label = _zvH("code");
        label.style.cssText = "font-size: 0.85em; word-break: break-all;";
        label.textContent = it.path + "(" + (it.params || "") + ")";
        const add = _zvH("button");
        add.textContent = ZV_I18N_STR("zv.plugins.add", lang);
        add.style.cssText = "padding: 1px 8px; flex-shrink: 0;";
        add.addEventListener("click", () => addCommand(it));
        row.appendChild(label);
        row.appendChild(add);
        resultsEl.appendChild(row);
      }
    };

    const discover = () => {
      try { allCalls = _zvDiscoverPluginCalls(); } catch (_) { allCalls = []; }
      renderResults();
    };

    if (browseBtn) browseBtn.addEventListener("click", discover);
    if (searchInput) {
      searchInput.addEventListener("focus", () => { if (allCalls === null) discover(); });
      searchInput.addEventListener("input", () => { if (allCalls !== null) renderResults(); });
    }
  });

  _zvSection("bindings", () => {
    _zvRenderTable(_zvLoadBindings());
    _zvBindingBaseline = _zvBindingDraftSignature();
    _zvLabelBindingSearch(lang);

    const bindSearch = document.getElementById("zv-bindings-search");
    if (bindSearch) bindSearch.addEventListener("input", _zvApplyBindingFilter);

    // Leader key — the first character of every chord binding. The bindings
    // table always shows the portable <leader> placeholder, so changing this
    // needs no table rewrite; getBindings() substitutes it at runtime.
    const leaderSelect   = document.getElementById("zv-leader-key");
    const bindingsStatus = document.getElementById("zv-bindings-status");
    if (leaderSelect) {
      const currentLeader = _zvGet("leaderKey", " ");
      leaderSelect.value = [" ", ",", ";", "\\"].includes(currentLeader)
        ? currentLeader : " ";
      _zvOnSelect(leaderSelect, () => {
        _zvSet("leaderKey", leaderSelect.value);
        _zvFlashStatus(bindingsStatus,
          ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()), "#5FB236");
      });
    }

    const addBtn   = document.getElementById("zv-add-binding");
    const resetBtn = document.getElementById("zv-reset-bindings");

    if (addBtn)   addBtn.addEventListener("click", _zvAddRow);
    if (resetBtn) resetBtn.addEventListener("click", () => {
      _zvRenderTable(ZV_DEFAULT_BINDINGS);
      _zvBindingBaseline = _zvBindingDraftSignature();
      if (typeof ZV_SETTINGS_PANE === "undefined") _zvSaveBindings();
    });

    // ── Remove Save button — settings are live ──────────────────────────────
    const saveBtn    = document.getElementById("zv-save");
    const saveStatus = document.getElementById("zv-save-status");
    if (saveBtn) {
      saveBtn.textContent = ZV_I18N_STR("zv.bindings.apply", lang);
      saveBtn.addEventListener("click", () => {
        if (saveStatus) saveStatus.textContent = "";
        if (_zvSaveBindings() && saveStatus) {
          _zvFlashStatus(saveStatus, ZV_I18N_STR("zv.status.saved", ZV_I18N_CURRENT_LANG()), "#5FB236");
        }
      });
    }
  });

  try { _zvInitObserver?.disconnect(); } catch (_) {}
  _zvLog('prefs init complete in ' + (Date.now() - _zvInitStarted) + 'ms ('
         + (_zvInitTries + 1) + ' attempts)');
}

// ── Theme controls ───────────────────────────────────────────────────────────

function _zvLabelBindingSearch(lang) {
  const search = document.getElementById("zv-bindings-search");
  if (!search) return;
  search.placeholder = ZV_I18N_STR("zv.bindings.search", lang);
  search.setAttribute("aria-label", search.placeholder);
}

/** Show each preset with its own colours, regardless of the active theme. */
function _zvRenderThemeCards(select, editor) {
  // Preference init can retry; never stack duplicate grids.
  document.getElementById("zv-theme-cards")?.remove();
  const h = (tag) => _zvH(tag);
  const grid = h("div");
  grid.id = "zv-theme-cards";
  grid.setAttribute("role", "radiogroup");
  const palettes = ZV_THEME.palettes;
  const cards = Array.from(select.options, (option) => {
    const button = h("button");
    button.type = "button";
    button.className = "zv-theme-card";
    button.setAttribute("role", "radio");
    const name = h("span");
    name.className = "zv-theme-card-name";
    const preview = h("span");
    preview.className = "zv-theme-card-preview";
    preview.setAttribute("aria-hidden", "true");
    const samples = option.value === "system" ? [palettes.latte, palettes.mocha]
      : [option.value === "custom" ? ZV_THEME.readCustom()
        : palettes[option.value] || palettes.classic];
    for (const palette of samples) {
      const sample = h("span");
      sample.className = "zv-theme-sample";
      for (const key of ["border", "surface", "text", "accent", "control"]) {
        sample.style.setProperty("--zv-preview-" + key, palette[key]);
      }
      const type = h("span");
      type.className = "zv-theme-sample-type";
      type.textContent = "Aa";
      const swatches = h("span");
      swatches.className = "zv-theme-swatches";
      for (const key of ["control", "text", "accent", "success", "danger", "hint"]) {
        const swatch = h("span");
        swatch.style.backgroundColor = palette[key];
        swatches.appendChild(swatch);
      }
      sample.append(type, swatches);
      preview.appendChild(sample);
    }
    button.append(name, preview);
    button.addEventListener("click", () => {
      if (select.value === option.value) return;
      select.value = option.value;
      select.dispatchEvent(new window.Event("change", { bubbles: true }));
    });
    grid.appendChild(button);
    return { button, name, option };
  });
  const custom = cards.find((card) => card.option.value === "custom");
  const sample = custom?.button.querySelector(".zv-theme-sample");
  const swatches = sample?.querySelector(".zv-theme-swatches")?.children;
  const refreshPreview = () => {
    if (!sample || !swatches) return;
    const colors = {};
    for (const input of editor.querySelectorAll("[data-theme-color]")) {
      colors[input.dataset.themeColor] = input.value.trim();
    }
    const palette = ZV_THEME.customPalette(colors);
    for (const key of ["border", "surface", "text", "accent", "control"]) {
      sample.style.setProperty("--zv-preview-" + key, palette[key]);
    }
    ["control", "text", "accent", "success", "danger", "hint"].forEach((key, index) => {
      swatches[index].style.backgroundColor = palette[key];
    });
  };
  editor.addEventListener("input", refreshPreview);
  editor.addEventListener("change", refreshPreview);
  const sync = () => {
    grid.setAttribute("aria-label", ZV_I18N_STR("zv.theme.label", ZV_I18N_CURRENT_LANG()));
    for (const { button, name, option } of cards) {
      name.textContent = option.label;
      button.setAttribute("aria-label", option.label);
      button.setAttribute("aria-checked", String(option.selected));
      button.tabIndex = option.selected ? 0 : -1;
    }
  };
  select.hidden = true;
  // The select sits in a horizontal <hbox> next to the "Plugin theme" label.
  // Inserting the card grid after the select would put it *inside* that box,
  // squeezing it next to the label (and collapsing its rows). Put the grid
  // after the whole row instead, so it spans the groupbox width.
  const row = select.parentNode;
  if (row && (row.localName === "hbox" || row.classList?.contains("zv-theme-row"))) {
    row.parentNode.insertBefore(grid, row.nextSibling);
  } else {
    select.after(grid);
  }
  select.addEventListener("change", sync);
  grid.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (_zvMoveThemeCard(event.target, event.key)) event.preventDefault();
  });
  sync();
  return sync;
}

function _zvMoveThemeCard(target, key) {
  if (!target?.classList?.contains("zv-theme-card")) return false;
  const step = ["ArrowRight", "ArrowDown", "l", "j"].includes(key) ? 1
    : ["ArrowLeft", "ArrowUp", "h", "k"].includes(key) ? -1 : 0;
  if (!step) return false;
  const grid = target.parentElement;
  const next = step > 0 ? target.nextElementSibling || grid.firstElementChild
    : target.previousElementSibling || grid.lastElementChild;
  next.click();
  next.focus();
  return true;
}

function _zvInitCustomTheme(editor) {
  const fields = document.getElementById("zv-theme-fields");
  const status = document.getElementById("zv-theme-status");
  const lang = ZV_I18N_CURRENT_LANG();
  for (const role of ZV_THEME.customKeys) {
    const label = _zvH("label");
    label.style.display = "grid";
    const name = _zvH("span");
    name.setAttribute("data-i18n", "zv.theme." + role);
    name.textContent = ZV_I18N_STR("zv.theme." + role, lang);
    const input = _zvH("input");
    input.type = "text";
    input.dataset.themeColor = role;
    input.spellcheck = false;
    input.autocomplete = "off";
    input.style.width = "9em";
    label.append(name, input);
    fields.appendChild(label);
    input.addEventListener("input", () => {
      input.removeAttribute("aria-invalid");
      status.textContent = "";
    });
  }

  const scheme = document.getElementById("zv-theme-scheme");
  const fill = (palette) => {
    scheme.value = palette.scheme;
    for (const input of fields.querySelectorAll("input")) {
      input.value = palette[input.dataset.themeColor];
      input.removeAttribute("aria-invalid");
    }
    status.textContent = "";
    // The floating pane uses this event to refresh its scheme button and preview.
    scheme.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  fill(ZV_THEME.readCustom());
  editor.querySelector("#zv-theme-reset").addEventListener("click", () => {
    fill(ZV_THEME.customPalette());
  });
  editor.querySelector("#zv-theme-save").addEventListener("click", () => {
    const palette = { scheme: scheme.value };
    let invalid;
    for (const input of fields.querySelectorAll("input")) {
      const color = input.value.trim();
      const valid = /^#[0-9a-f]{6}$/i.test(color);
      input.setAttribute("aria-invalid", String(!valid));
      if (valid) palette[input.dataset.themeColor] = color.toLowerCase();
      else if (!invalid) invalid = input;
    }
    const currentLang = ZV_I18N_CURRENT_LANG();
    if (invalid) {
      status.textContent = ZV_I18N_STR("zv.theme.invalid", currentLang);
      invalid.focus();
    } else if (_zvSet("theme.custom", JSON.stringify(palette))) {
      fill(palette);
      _zvFlashStatus(status, ZV_I18N_STR("zv.status.saved", currentLang), "#5FB236");
    } else {
      status.textContent = ZV_I18N_STR("zv.theme.failed", currentLang);
    }
  });
}

// ── Native preference tabs ───────────────────────────────────────────────────

function _zvInitNativeTabs() {
  const pane = document.getElementById("zotero-vim-prefs");
  if (!pane) return;
  const h = (tag) => document.createElementNS(ZV_XHTML_NS, tag);
  const groups = Array.from(pane.children).filter((node) => node.hasAttribute("data-zv-settings-page"));
  if (!groups.length) return;
  const bar = h("div");
  bar.id = "zv-native-prefs-tabs";
  bar.setAttribute("role", "tablist");
  pane.insertBefore(bar, groups[0]);
  const tabs = ["general", "appearance", "reader", "notes", "keys"].map((id) => {
    const panel = h("section");
    panel.id = "zv-native-prefs-" + id;
    panel.setAttribute("data-zv-native-panel", "");
    panel.setAttribute("role", "tabpanel");
    const button = h("button");
    button.type = "button";
    button.id = panel.id + "-tab";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panel.id);
    panel.setAttribute("aria-labelledby", button.id);
    const label = "zv.settings." + id;
    button.setAttribute("data-i18n", label);
    button.textContent = ZV_I18N_STR(label, ZV_I18N_CURRENT_LANG());
    for (const group of groups) {
      if (group.getAttribute("data-zv-settings-page") === id) panel.appendChild(group);
    }
    bar.appendChild(button);
    pane.appendChild(panel);
    return { button, panel };
  });
  const select = (index) => {
    tabs.forEach(({ button, panel }, i) => {
      button.setAttribute("aria-selected", String(i === index));
      button.tabIndex = i === index ? 0 : -1;
      panel.hidden = i !== index;
    });
  };
  tabs.forEach(({ button, panel }, index) => {
    button.addEventListener("click", () => select(index));
    if (panel.id === "zv-native-prefs-keys") {
      panel.addEventListener("keydown", (event) => {
        if (event.isComposing || event.keyCode === 229 || event.altKey
            || !(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) document.getElementById("zv-save").click();
      });
    }
    button.addEventListener("keydown", (event) => {
      const { key } = event;
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
      event.preventDefault();
      const next = key === "Home" ? 0 : key === "End" ? tabs.length - 1
        : (index + tabs.length + (key === "ArrowRight" ? 1 : -1)) % tabs.length;
      select(next);
      tabs[next].button.focus();
    });
  });
  select(0);
}

// ── Table helpers ─────────────────────────────────────────────────────────────

// Match ZoteroVim.getBindings: null suppresses a default; strings are overrides.
function _zvLoadBindings() {
  const bindings = Object.assign({}, ZV_DEFAULT_BINDINGS);
  try {
    const saved = JSON.parse(_zvGet("bindings", "") || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      if (typeof saved["normal: r"] === "string" && saved["normal: r"]) {
        delete bindings["normal: rn"];
      }
      if (typeof saved["main: r"] === "string" && saved["main: r"]) {
        delete bindings["main: rn"];
      }
      if (typeof saved["normal: r"] === "string" && saved["normal: r"]) {
        delete bindings["normal: rt"];
      }
      for (const [key, action] of Object.entries(saved)) {
        if (action === null) delete bindings[key];
        else if (typeof action === "string" && action) bindings[key] = action;
      }
    }
  } catch (_) {}
  return bindings;
}

function _zvBindingsToRows(bindings) {
  const modeOrder = { normal: 0, visual: 1, cursor: 2, insert: 3, main: 4 };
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

// Convert a stored key (e.g. " ff") to a display string (e.g. "<leader>ff").
// A leading space is the configurable leader chord; other spaces (e.g. in
// ctrl+<space>) stay as <space>.
function _zvKeyToDisplay(key) {
  if (key.startsWith(" ")) return "<leader>" + key.slice(1).replace(/ /g, "<space>");
  return key.replace(/ /g, "<space>");
}
// Convert a display string back to a stored key. Both <leader> and <space>
// map to a leading space so older notes/READMEs keep working.
function _zvKeyFromDisplay(display) {
  return display.replace(/<leader>/g, " ").replace(/<space>/g, " ");
}

// The native preferences pane is a XUL document, so dynamically created form
// controls must be namespaced.  The settings overlay instead renders plain
// HTML and sets ZV_SETTINGS_PANE before loading this file.
const ZV_XHTML_NS = "http://www.w3.org/1999/xhtml";
const ZV_XUL_NS_URI = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";
const ZV_HTML_PANE = typeof ZV_SETTINGS_PANE !== "undefined";

/** Create an HTML element inside the current preferences document. */
function _zvH(tag) {
  return ZV_HTML_PANE
    ? document.createElement(tag)
    : document.createElementNS(ZV_XHTML_NS, tag);
}

/** Create a XUL element (menulist / menupopup / menuitem). */
function _zvX(tag) {
  return typeof document.createXULElement === "function"
    ? document.createXULElement(tag)
    : document.createElementNS(ZV_XUL_NS_URI, tag);
}

/** Build a dropdown from value/label pairs (XUL menulist or HTML select). */
function _zvMakeMenulist(options, selectedValue) {
  if (ZV_HTML_PANE) {
    const sel = document.createElement("select");
    for (const [value, label] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      sel.appendChild(option);
    }
    sel.value = selectedValue;
    return sel;
  }
  const ml = _zvX("menulist");
  const popup = _zvX("menupopup");
  for (const [value, label] of options) {
    const item = _zvX("menuitem");
    item.setAttribute("value", value);
    item.setAttribute("label", label);
    item.value = value;
    popup.appendChild(item);
  }
  ml.appendChild(popup);
  ml.value = selectedValue;
  return ml;
}

/** Dropdowns created at runtime: XUL menulist natively, HTML select in the overlay. */
function _zvRowSelects(row) {
  const selects = Array.from(row.querySelectorAll("menulist"));
  return selects.length ? selects : Array.from(row.querySelectorAll("select"));
}

/** The selected option's label, for filtering/search in either pane kind. */
function _zvSelectedLabel(select) {
  if (!select) return "";
  try {
    return select.selectedItem?.label
      || select.selectedOptions?.[0]?.label
      || select.selectedOptions?.[0]?.textContent
      || "";
  } catch (_) { return ""; }
}

function _zvMakeRow(mode, key, action, isNew) {
  const lang = ZV_I18N_CURRENT_LANG();
  const tr = _zvH("tr");
  tr.style.borderBottom = "1px solid #eee";
  tr.dataset.mode = mode || "normal";   // CSS [data-mode=...] handles colouring

  // Mode cell
  const tdMode = _zvH("td");
  tdMode.style.cssText = "padding:5px 10px;font-family:monospace;text-transform:uppercase;font-size:.85em;font-weight:bold;";

  if (isNew) {
    const modeSel = _zvMakeMenulist(
      ["normal", "visual", "cursor", "insert", "main"].map((m) => [m, m]),
      mode
    );
    modeSel.style.cssText = "padding:2px 4px;font-family:monospace;";
    modeSel.setAttribute("aria-label", ZV_I18N_STR("zv.bindings.mode", lang));
    _zvOnSelect(modeSel, () => {
      tr.dataset.mode = modeSel.value;   // CSS re-colours via [data-mode]
      _zvReadTable();
    });
    tdMode.appendChild(modeSel);
    tr.dataset.newRow = "1";
  } else {
    tdMode.textContent = mode;
  }
  tr.appendChild(tdMode);

  // Key cell
  const tdKey   = _zvH("td");
  tdKey.style.cssText = "padding:5px 10px;";
  const keyInput = _zvH("input");
  keyInput.type  = "text";
  keyInput.value = _zvKeyToDisplay(key);   // ' ff' → '<space>ff'
  keyInput.style.cssText = "font-family:monospace;width:120px;padding:2px 4px;";
  keyInput.setAttribute("aria-label", ZV_I18N_STR("zv.bindings.key", lang));
  keyInput.addEventListener("input", _zvReadTable);
  tdKey.appendChild(keyInput);
  const error = _zvH("small");
  error.className = "zv-binding-error";
  error.style.cssText = "display:block;max-width:240px;";
  tdKey.appendChild(error);
  tr.appendChild(tdKey);

  // Action cell
  const tdAct   = _zvH("td");
  tdAct.style.cssText = "padding:5px 10px;";
  const actSel  = _zvMakeMenulist(
    _zvAllActions().map((a) => [a, _zvActionLabel(a, lang)]),
    action
  );
  actSel.style.cssText = "width:100%;";
  actSel.setAttribute("aria-label", ZV_I18N_STR("zv.bindings.action", lang));
  _zvOnSelect(actSel, _zvReadTable);
  tdAct.appendChild(actSel);
  tr.appendChild(tdAct);

  // Delete cell
  const tdDel = _zvH("td");
  tdDel.style.cssText = "padding:5px 6px;text-align:center;";
  const delBtn = _zvH("button");
  delBtn.textContent = "×";
  delBtn.className = "zv-unbind-button";
  delBtn.title = ZV_I18N_STR("zv.bindings.unbind", lang);
  delBtn.style.cssText = "cursor:pointer;padding:0 6px;font-size:1.1em;background:none;border:1px solid #ccc;border-radius:3px;";
  delBtn.addEventListener("click", () => { tr.remove(); _zvReadTable(); });
  tdDel.appendChild(delBtn);
  tr.appendChild(tdDel);

  if (typeof ZV_SETTINGS_SELECT !== "undefined") {
    for (const select of _zvRowSelects(tr)) ZV_SETTINGS_SELECT(select);
  }
  return tr;
}

function _zvRenderTable(bindings) {
  const tbody = document.getElementById("zv-bindings-body");
  if (!tbody) return;
  tbody.innerHTML = "";
  for (const { mode, key, action } of _zvBindingsToRows(bindings)) {
    tbody.appendChild(_zvMakeRow(mode, key, action, false));
  }
  _zvReadTable();
}

function _zvAddRow() {
  const tbody = document.getElementById("zv-bindings-body");
  if (!tbody) return;
  const row = _zvMakeRow("normal", "", "scrollDown", true);
  tbody.appendChild(row);
  _zvReadTable();
  try { row.scrollIntoView({ block: "nearest" }); } catch (_) {}
}

/** Validate the notation actually emitted by _keyString, without changing case. */
function _zvBindingKeyError(mode, key) {
  if (!key) return "zv.bindings.error.empty";
  const withoutLeader = key.startsWith(" ") ? key.slice(1) : key;
  const modifierSpace = /^(?:ctrl\+)?(?:alt\+)? $/.test(key);
  // "<leader><space>" — a leader char followed by the Space chord key.
  const leaderChordSpace = key === "  ";
  if (/[<>]/.test(key)
      || (/\s/.test(withoutLeader) && !modifierSpace && !leaderChordSpace)) {
    return "zv.bindings.error.key";
  }
  if (["normal", "cursor", "main"].includes(mode) && /^[1-9]/.test(key)) {
    return "zv.bindings.error.count";
  }
  const named = /^(?:enter|return|escape|tab|backspace|delete|home|end|pageup|pagedown|insert|arrowleft|arrowright|arrowup|arrowdown|f(?:[1-9]|1\d|2[0-4]))$/;
  const modified = /^(?:ctrl\+)?(?:alt\+)?(.+)$/.exec(key);
  const hasModifier = /^(?:ctrl|alt|shift|meta|cmd|control)\+/i.test(key);
  if (hasModifier) {
    const base = modified?.[1] || "";
    if (!/^(?:ctrl\+|alt\+)/.test(key)
        || !base || /^(?:shift|meta|cmd|control|ctrl|alt)\+/i.test(base)
        || (mode === "insert" && !(Array.from(base).length === 1 || named.test(base)))) {
      return "zv.bindings.error.key";
    }
  }
  if (/^(?:control|alt|meta|shift|capslock|dead|unidentified|space)$/i.test(key)) {
    return "zv.bindings.error.key";
  }
  if (mode === "insert" && !hasModifier && Array.from(key).length !== 1 && !named.test(key)) {
    return "zv.bindings.error.insert";
  }
  return "";
}

function _zvReadTable() {
  const tbody  = document.getElementById("zv-bindings-body");
  const result = {};
  if (!tbody) return null;
  const rows = [];
  const seen = new Map();
  for (const tr of tbody.querySelectorAll("tr")) {
    const keyInput = tr.querySelector("input");
    const selects  = _zvRowSelects(tr);
    const actSel   = selects[tr.dataset.newRow ? 1 : 0];
    const modeSel  = tr.dataset.newRow ? selects[0] : null;
    const modeTd   = tr.querySelector("td:first-child");

    const mode   = modeSel ? modeSel.value : (modeTd?.textContent.trim().toLowerCase() || "");
    const key = keyInput ? _zvKeyFromDisplay(keyInput.value) : "";
    const action = actSel  ? actSel.value : "";
    const row = { tr, keyInput, error: _zvBindingKeyError(mode, key) };
    if (!["normal", "visual", "cursor", "insert", "main"].includes(mode)
        || !_zvAllActions().includes(action)) row.error = "zv.bindings.error.key";
    const full = mode + ":" + key;
    if (seen.has(full)) {
      row.error = "zv.bindings.error.duplicate";
      seen.get(full).error = row.error;
    } else seen.set(full, row);
    rows.push(row);
    result[full] = action;
  }
  const lang = ZV_I18N_CURRENT_LANG();
  for (const row of rows) {
    const message = row.error ? ZV_I18N_STR(row.error, lang) : "";
    row.keyInput?.setAttribute("aria-invalid", row.error ? "true" : "false");
    const label = row.tr.querySelector(".zv-binding-error");
    if (label) label.textContent = message;
  }
  const invalid = rows.some(row => row.error);
  const status = document.getElementById("zv-bindings-status");
  if (status) status.textContent = invalid
    ? ZV_I18N_STR("zv.bindings.error.summary", lang) : "";
  _zvApplyBindingFilter();
  // An invalid table never overwrites the last working configuration.
  return invalid ? null : result;
}

/**
 * Hide Keybindings rows that don't match the search box (mode / key / action).
 * Filtering is display-only: hidden rows still count when bindings are applied.
 */
function _zvApplyBindingFilter() {
  const tbody = document.getElementById("zv-bindings-body");
  const input = document.getElementById("zv-bindings-search");
  if (!tbody || !input) return;
  const q = String(input.value || "").trim().toLowerCase();
  for (const tr of tbody.querySelectorAll("tr")) {
    let hay = String(tr.dataset.mode || "");
    const keyInput = tr.querySelector("input");
    if (keyInput) hay += " " + keyInput.value;
    const selects = _zvRowSelects(tr);
    const sel = selects[selects.length - 1];
    if (sel) {
      hay += " " + String(sel.value || "");
      hay += " " + _zvSelectedLabel(sel);
    }
    tr.style.display = (!q || hay.toLowerCase().includes(q)) ? "" : "none";
  }
}

function _zvBindingDraftSignature() {
  const tbody = document.getElementById("zv-bindings-body");
  if (!tbody) return "";
  const rows = Array.from(tbody.querySelectorAll("tr"), row => {
    const selects = _zvRowSelects(row);
    return JSON.stringify([
      row.dataset.mode, row.querySelector("input")?.value,
      selects[selects.length - 1]?.value,
    ]);
  });
  return JSON.stringify(rows.sort());
}

function _zvHasBindingDraft() {
  return _zvBindingDraftSignature() !== _zvBindingBaseline;
}

function _zvSaveBindings() {
  const bindings = _zvReadTable();
  if (!bindings) return false;
  const overrides = {};
  for (const key of Object.keys(ZV_DEFAULT_BINDINGS)) {
    if (!Object.prototype.hasOwnProperty.call(bindings, key)) overrides[key] = null;
  }
  for (const [key, action] of Object.entries(bindings)) {
    if (action !== ZV_DEFAULT_BINDINGS[key]) overrides[key] = action;
  }
  const saved = _zvSet("bindings", Object.keys(overrides).length ? JSON.stringify(overrides) : "");
  if (saved) {
    _zvBindingBaseline = _zvBindingDraftSignature();
  } else {
    const status = document.getElementById("zv-bindings-status");
    if (status) status.textContent = ZV_I18N_STR("zv.bindings.error.save", ZV_I18N_CURRENT_LANG());
  }
  return saved;
}

// Boot
_zvInit();
_zvWatchForPane();
