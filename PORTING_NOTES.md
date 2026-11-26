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
| `Shift+V` cursor-mode alias (plus uses `c`) | `normal:V` binding |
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

## Verifying

```bash
./build.sh          # runs node --check + all tools/check-*.js, then zips
# → zotero-vim.xpi
```
