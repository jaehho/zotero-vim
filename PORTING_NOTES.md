# Porting notes — adopting zotero-vim-plus

This branch (`import-zotero-vim-plus`) rebuilds Zotero Vim on the modular
**ZorroStardust/zotero-vim-plus** codebase and then re-applies the features
that are unique to the original `alexfink/zotero-vim`.

Both repositories share the same root commit (`e52446d`) and diverged at
`19d125f` (March 2026). The plus fork has 105 commits since then and refactored
the single `content/zoteroVim.js` into:

| File | Role |
|------|------|
| `content/zoteroVim.js` | Core: modes, key handling, action dispatcher |
| `content/zoteroVimReader.js` | Reader-side methods (outline, visual/cursor, annotations) |
| `content/zoteroVimMain.js` | Main-window methods (note editor, pickers, notes layout) |
| `content/i18n.js` | UI strings (English / 中文 / Español) |
| `content/prefs.js` | Preferences panel logic + binding tables |
| `tools/check-*.js` | Node regression checks (run by `build.sh`) |

The two add-ons already share the preference branch
`extensions.zotero-vim@zotero-vim`, so user settings survive the switch.

## Adopted wholesale from plus

Note Vim editor (Normal/Insert/Visual editing of Zotero notes), marks with
persistence + explorer overlay, notes layout overlay, tab picker, outline
explorer, colored-tag shortcuts `t1`–`t9`, reading-position history
(`Ctrl+o`/`Ctrl+i`), scroll modes (step / constant-speed / accelerating),
column-aware `j`/`k`, native two-page spreads (`<space>s`/`S`), two-stage
sentence→word hints, cursor `f`/`F`/`t`/`T` finds, `*`/`#`, `.` repeat,
annotation comment overlay, EPUB/snapshot navigation, i18n + language
switcher, `zv-startup.log` diagnostics, and the `tools/check-*.js` harness.

## Re-applied from the original Zotero Vim

| Feature | Where |
|---------|-------|
| Zoom `zi` / `zo` / `z0` | bindings + `_zoomIn/_zoomOut/_zoomReset` in `zoteroVimReader.js` |
| Reader `y`/`yy` fallback to parent bibliographic reference / citekey | `zoteroVimReader.js` (`_yankParentCitation`, `_quickCopy`, `_yankParentCitekey`) |
| `Shift+V` cursor-mode alias (plus uses `c`) | superseded by Flash: `V` → `flashVisual`, `C` → `flashCursor` |
| Configurable **Leader key** (Space / `,` / `;` / `\`) | `getLeaderKey()` + `_applyLeader()` in `zoteroVim.js`; dropdown in prefs |
| **Count prefixes in library pane** toggle (frees `1`–`9` for Zotero tagging) | guard in `zoteroVimMain.js`; checkbox in prefs |
| **Fuzzy Table-of-Contents picker** (`<leader><space>` in the reader) | `_openTOCPicker` + helpers in `zoteroVimReader.js`; `fuzzyTOC` binding/action |
| **Main-window `y` / `yy`** (full bibliographic reference / citekey) | `main:y` → `mainYankCitation`, `main:yy` → `mainYankCitekey` |
| **Improved picker** — ranked fuzzy scoring, multi-word search, note/annotation text search, title-first rendering with citekey only when present (no "(no citekey)") | `_scoreTermInField`/`_scoreItem`/`_renderPickerResults`/item load in `zoteroVimMain.js` |
| Reader **`f`** — follow PDF hyperlink with hint badges | `normal:f` → `followLink`; `_showLinkHints` + helpers in `zoteroVimReader.js` |
| Reader **`zb`** scroll-to-page-bottom and **`zl`** recolour **Blue** (visual **`zl`** highlight Blue) | bindings switched back off `zb`; dispatch no longer diverts `recolorBlue` to scroll |

Add-on identity is kept: id `zotero-vim@zotero-vim` and the Codeberg
homepage/update URL, so existing users keep receiving updates. The Zotero-facing
**display name is "Vim Mode"** (add-on list and preferences tab). Version bumped
to **2.0.0**.

### Flash text selection (`V` / `C`)

Ported from upstream `8256da0` (`content/zoteroVimFlash.js`), with the
self-contained index/target refinements and the reading-order helpers from
`d0aff56`. The file reuses this tree's helpers instead of duplicating them:

- text layout/reading order: `_readingOrderKeys(doc, state)` (native page
  blocks/columns) and the legacy `_orderSpanItems()` column sort
- ordered Visual ranges: `_readerVisualEndpoints`, `_orderedReaderVisual`,
  `_applyReaderVisualSelection`, `_readerAnchoredTokenEndpoints`
- visible geometry: `_flashViewport()`, `_flashRectVisible()`, `_flashLabels()`,
  `_pdfTextHasGap()` (from `zoteroVimLinks.js`, ported in `365975a`)
- hint badges: `_createHintBadge()`, `_layoutHintBadges()` (now accept a
  pre-measured target rect / `measure = false`)

`d0aff56`'s page-layout core was adapted rather than replacing the whole
reader: `_readingOrderKeys` keeps the legacy `columns`/`layerIdx` fields (as a
lazy getter) for `_orderSpanItems()` and returns new `items`/`lines`/`byNode`
in native publisher order. Visual/Cursor motions, word/line/paragraph/sentence
extension, text objects, Flash results and copy/annotation all project through
`_readerVisualRuns`, which paints exact page-local DOM runs (Gecko allows a
multi-range selection). The existing `state.visualCursor`, hint flow, overlays
and `_flashSelection` suppression are preserved; `_orderedVisual` is cleared by
`Esc`, pointer-down on a page, leaving Visual mode, and reader teardown.
`V`/`C` are rebound from the old `Enter Cursor` aliases; `c` still enters Cursor
mode.

### Body text only (`:`, then "Toggle body text only")

Ported from `d0aff56`: `_readerBodyPageLines` recognizes running heads,
page-number footers, captions and author notes on each text layer, and
`_readingOrderKeys` keeps evidence for pages that scroll out of PDF.js's
rendered window. With `state._readerBodyText` enabled, Flash,
Visual/Cursor motions and sentence hints skip those lines; the mode indicator
shows `BODY` / `正文`. The toggle is command-palette only (no default binding)
and is kept per reader, matching upstream.


### How the leader key works

Chord bindings stay canonical with a leading space (`' ff'`). At runtime
`getBindings()` rewrites that leading space to the configured leader
character, so the bindings table, stored overrides and the `<leader>`
placeholder in the UI all stay portable regardless of which key is chosen.

## Deliberately NOT re-applied (design conflicts) — decide if you want them

These original features are alternatives to plus designs that now exist in the
adopted code. Keeping both would duplicate/conflict, so plus's version is kept:

1. **Local/global marks via letter case** — plus has richer marks (`m<x>` /
   `` `<x> `` for `a`–`z` and `0`–`9`, `dm<x>`, `dM`, `<space>m` explorer, and
   persistence in the parent item's Extra field). The original's cross-PDF
   "global" marks are not present.
2. **Visual hint granularity (Sentence/Paragraph/Word) + Max hints** — plus
   uses a two-stage sentence→word hint picker instead of a granularity setting.

Re-adding any of these is possible but means editing plus's hint/marks logic;
open an issue or ask if you want one of them back. (The fuzzy TOC picker was
requested and has been restored — see the table above.)

## Ported after 2.0.0 (library sets + Visual details)

| Feature | Where |
|---------|-------|
| Temporary library selection set (`s` add/remove, `<space>ss` review, `<space>sc` clear) with row markers that follow virtualized scrolling | `content/zoteroVimLibrary.js`, hooks in `zoteroVimMain.js` |
| Batch tag / collection edits with a target summary before confirming | `<space>ta`, `<space>tr`, `<space>ca` → `_editWorksetTag` / `_chooseWorksetCollection` |
| Saved PDF reading groups (`<space>bc` create, `<space>ba` append, `<space>bl` browse; `Ctrl+r` rename, `Delete` delete, `Alt+↑/↓` reorder) | preference `library.readingGroups` + `zoteroVimLibrary.js` |
| Persistent PDF Visual selection details (character count + copy/comment/annotate/translate reminders) in the mode/progress indicator | `_readerVisualIndicator` in `zoteroVim.js`; refreshes from `_setVisualSelectionFromAnchor`, selection changes and pane focus changes |

The library feature reuses the local fuzzy picker (choices + form modes) and
the local status/indicator styling instead of upstream's theme/settings help
modules.

## Ported annotation palette, restyling and annotation copy

Ported from upstream `e9fffc2`, `6fac890`, `99b32b8` and `0b2baef`, adapted to
this build's simpler Spacekeys popup and its local `z` bindings.

| Feature | Where |
|---------|-------|
| Eight-colour palette (yellow, red, green, blue, purple, magenta, orange, gray) | `COLORS` in `zoteroVim.js`; prefs colour dropdown + i18n |
| Highlight/underline creation with an explicit type | `_annotateSelection` + `_createAnnotationFromParams(..., pdfWin, ...)` in `zoteroVimReader.js` |
| Restyle the selected annotation in place (colour and/or highlight↔underline) | `_selectedAnnotation`, `_annotationStyleTarget`, `_canConvertAnnotation`, `_styleAnnotation` |
| Immediate repaint after a type conversion, in every pane of the attachment | `_refreshAnnotationType` |
| `y` copies selected markup text or a note/text annotation body; `yy` copies the comment; text annotations can be recoloured black | `_yankAnnotation`, `_yankAnnotationComment`, `_copyAnnotationText` |
| Explicit restyle actions (`restyleHighlight`, `restyleUnderline`, `recolorBlack`) | dispatcher + `<leader>ah/au/at` |

### Existing `z` bindings are untouched

`normal` `zy/zr/zg/zl/zp` still recolour yellow/red/green/blue/purple,
`zb` still scrolls to the page bottom, `zt/zz` scroll, `zi/zo/z0` zoom,
`Zy/Zr/Zg/Zb/Zp` filter and `Za` clears; `visual` `zy/zr/zg/zl/zp` still create
those highlights. No default key was moved or re-pointed. The five normal
`recolor*` actions keep using the original jump-key path
(`_recolorAnnotation`), so `[`/`]` + `zy` behaves exactly as before.

### How the new colours are exposed

A new `<leader>a` group in Normal mode exposes all eight colours, both
highlight and underline (`ay/aY`, `ar/aR`, …, `as/aS`; gray uses `s` so it
does not collide with green `g`), plus `ah` (convert to highlight), `au`
(convert to underline) and `at` (recolour a text annotation black). In Visual
mode the same `a`-prefixed chords create the annotation (`am`/`aM` etc.).
Because the group is a leader/`a` prefix rather than `z…`, no existing `z`
chord changes meaning and no new colour claims a `z` key.

The actions are therefore visible in:

- the Preferences keybinding/action dropdown (synced tables in `prefs.js` and
  `i18n.js`);
- the `<leader>` Spacekeys popup (`normal: a…`) via `SPACEKEYS_LABELS`;
- the searchable shortcut reference / command palette (`zoteroVimHelp.js`,
  including new Highlight/Underline/Restyle groups);
- the reader's `:` palette for Normal mode, because each action is bound.

### Adaptations and omissions

- This build has no `keymapLabels.js`, no theme/settings/help modules and no
  upstream-style z-prefixed Spacekeys popup. The palette therefore uses the
  local leader popup and local label tables instead of upstream's machinery.
- Upstream's `z…` default remaps (`zY`, `zb`=blue, `zm`, `zs`, …) were **not**
  imported because they would move this build's `z` muscle memory. The new
  colours use the free `a` group described above.
- The upstream ordered-Visual (`_orderedVisual`) guards do not exist here; the
  annotation helpers were adapted to this build's `_freshAnnotationKey`,
  `_selectAnnotationQuietly` and `_hasTextSelection` flow.
- `y`/`yy` retain the original local fallbacks (parent citation / citekey)
  when nothing is selected, which upstream removed.
- Upstream's `tools/check-spacekeys.js` fixture targets its own popup and was
  not imported. Equivalent coverage was added to `tools/check-bindings.js`
  (unchanged z keys, new leader rows) and `tools/check-reader-text.js`
  (restyle, text-annotation black, note copying, multi-pane repaint).

## Ported settings, themes and tabbed preferences

Ported from upstream `770d91a`, `b5c605d`, `48fc901`, `bd4f4a7`, `52ea57b`,
`7325869`, `1c6a6ba`, `4d8f59e` and `9ee1af3`, without merging the upstream
tree.

| Feature | Where |
|---------|-------|
| Plugin palette (`classic`, Catppuccin Mocha/Latte, Nord, Gruvbox, Dracula, One Dark, Tokyo Night, Solarized Dark/Light, `system`, `custom`) | `content/theme.js` |
| Theme stylesheet attached to the main window, reader chrome, PDF iframes, note editors and the settings/preferences documents | `ZV_THEME.attach()` via `ZoteroVim._attachTheme()` |
| Keyboard-driven settings overlay (`Space p`) with vertical tabs, hint letters, `f` labels, anchored keyboard dropdowns, live theme previews and binding-draft confirmation | `content/zoteroVimSettings.js`, dialog chrome in `zoteroVimHelp.js` |
| Tabbed native preference pane (General / Appearance / Reader / Notes / Keybindings) | `_zvInitNativeTabs()` in `prefs.js`, `data-zv-settings-page` markers in `preferences.xhtml` |
| Theme presets, custom `#RRGGBB` editing, `Ctrl+Enter` bindings apply and binding search retained | `prefs.js`, `preferences.xhtml` |
| PDF theme picker (`Space r t`; `f` hints Zotero's own appearance buttons, `Esc` closes) | `_openReaderThemePicker` and helpers in `zoteroVimReader.js`; action/binding in `zoteroVim.js` and `prefs.js` |
| Theme-aware overlays/hints/status (shortcut help, palette, Spacekeys, pickers, marks, outline, translation, annotation comment, Flash, focus ring, link hints and mode/status indicators) | theme CSS variables throughout `content/*.js` |

### Preserved local preferences

The tabbed pane keeps every local control and its behaviour: binding search,
the plugin-globals browser, free-form plugin commands, the Better BibTeX
regenerate action, hint-label case, configurable leader key, count prefixes,
Spacekeys toggle, translation/find/notes-sidebar settings, mode toggles, note
line numbers, scroll modes, persisted marks, default highlight colour and the
full binding table with Apply / Reset / unbind.

### Adaptations

- Upstream's `prefs.js` rewrite (HTML selects everywhere, `keymapLabels.js`)
  was not imported wholesale. `prefs.js` now builds XUL menulists in the
  native pane and HTML selects when loaded with `ZV_SETTINGS_PANE`, so the
  settings overlay can render the same `preferences.xhtml` template without
  duplicating the controls.
- The local two-language `i18n.js` tables are kept. Only the new theme,
  settings-tab and search strings were added in English and Chinese; upstream's
  nine-language tables and localized READMEs/assets were not imported.
- The local Spacekeys popup, picker implementations, action labels and
  `HELP_LABELS` stay in place; they were made theme-aware instead of being
  replaced by `keymapLabels.js`.
- The overlay uses the local label set and omits upstream's extra
  language/spacekeys delay controls that this build does not have.
- No `z` binding changed. `Space p` and `Space r t` are new leader chords;
  `Space r` custom overrides still win over the new `Space r t` default.

### Added tests

- `tools/check-theme-settings.js` checks palette generation, classic/system/
  custom stylesheet output, the settings module API and that
  `preferences.xhtml` still contains every local control and tab page.
- `check-reader-layout`, `check-reader-outline-picker` and
  `check-reader-focus` were updated for the intentional `Space p` binding and
  theme-variable styling.

## Ported notes layout and keyboard focus

Ported from upstream `972afea`, without merging the upstream tree.

| Feature | Where |
|---------|-------|
| Two-scope notes dialog (current item / all notes) with scope buttons, parent labels and per-scope selection/scroll memory | `_openMainNotesLayout`, `_refreshMainNotesLayout`, `_mainNotesSwitchSection` in `zoteroVimMain.js` |
| Real DOM focus routing: list and preview panes are focusable, pane headers show the active keyboard focus, `Tab`/`Shift+Tab` cycle dialog stops, buttons keep native activation | `_mainNotesSetFocusPane`, `_onMainNotesKeyDown` |
| Dialogs close with `Escape`/backdrop and restore the previously focused element; preview scrolls independently | `_closeMainNotesLayout`, `_mainNotesScrollPreview` |
| Re-entrancy guard for note creation; create buttons reflect the selected note's parent and current item | `_mainNotesCreateAndOpen`, `_refreshMainNotesLayout` |
| Reader-aware current item, parent resolution for sibling notes, multi-character hint widths and `n` reserved for creating notes | `_getMainCurrentBaseItem`, `_getMainNotesParentItem`, `_buildMainNotesHints`, `_notesLayoutHintAlphabet` |

### Preserved local notes behavior

The note Vim editor (Normal/Insert/Visual), line numbers, native input
routing, note-input guards, standalone note tab routing, Omnisearch overlay
integration and the `Space r n` reader notes sidebar toggle are untouched.
The local machine-note filter, plain-text extraction, status messages and
note-open targets are kept.

### Adaptations

- The local two-column implementation was replaced in place; no upstream
  module, settings, theme or documentation files were imported.
- Hard-coded overlay colours were replaced with the existing
  `--zv-theme-*` variables now that `theme.js` is available.
- The hint alphabet now excludes `n` (reserved for creating a note) and
  grows to multi-character hints when there are more notes than letters.

### Added tests

- `tools/check-note-layout.js` covers hint width/alphabet, list and preview
  rendering, per-scope selection/scroll memory, pane focus, reader-aware
  current item, key routing (scope, create, open, hint, focus, scroll) and
  Tab cycling with native button activation.

## Verifying

```bash
./build.sh          # runs node --check + all tools/check-*.js, then zips
# → zotero-vim.xpi
```
