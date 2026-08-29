# Zotero Vim

Vim-style keybindings for the Zotero PDF reader. Navigate, scroll,
annotate, and copy text without touching the mouse.

Vibe coded with Claude Sonnet 4.5 and Kimi-K2.6 (via OpenCode)

![Brief Demo Video (no audio)](BriefDemoVideo.gif)

---

## Contents

- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Building from source](#building-from-source)
- [Modes](#modes)
- [Leader key](#leader-key)
- [Default keybindings](#default-keybindings)
  - [Normal mode (PDF reader)](#normal-mode-pdf-reader)
  - [Table of Contents fuzzy picker](#table-of-contents-fuzzy-picker)
  - [Visual mode](#visual-mode)
  - [Insert mode](#insert-mode)
- [Main window bindings](#main-window-bindings)
- [Annotation workflow](#annotation-workflow)
- [Customising keybindings](#customising-keybindings)
- [Settings](#settings)
- [Architecture notes](#architecture-notes)

---

## Features

- **Normal mode** — scroll, page-navigate, jump between annotations, copy
  annotation text, delete annotations, reposition the viewport (zt/zz/zb),
  follow PDF hyperlinks, toggle read-aloud
- **Visual mode** — build text selections by line, character, word, sentence,
  or paragraph; create coloured highlights or notes; copy selection or whole
  paragraph to clipboard
- **Insert mode** — temporarily pass all keys through to Zotero (useful when
  typing in form fields); also focuses the annotation comment field when an
  annotation is selected
- **Configurable leader key** — set your own prefix for chord bindings
  (default: Space)
- **Fuzzy pickers** — `<leader><space>` in the PDF reader jumps through the
  Table of Contents; `<leader><space>` in the main window searches all library
  items; `<leader>fb` searches the current collection
- **Main window vim bindings** — navigate the library pane, open PDFs, focus
  panels, and copy citekeys without leaving the keyboard
- **Fully remappable** — every action can be rebound from the Preferences panel
- **Text post-processing** — all yank operations normalise Unicode ligatures
  (`ﬁ` → `fi`, etc.) and collapse PDF line-break newlines into spaces

---

## Requirements

- Zotero 7, 8, 9, or 10 (the plugin uses the Zotero 7+ bootstrap API)
- macOS, Linux, or Windows

---

## Installation

1. Download `zotero-vim.xpi` from the releases page (or build it yourself —
   see below).
2. Open Zotero.
3. Go to **Tools → Plugins**.
4. Click the **gear icon (⚙)** in the top-right of the Plugins window.
5. Choose **Install Plugin From File…** and select `zotero-vim.xpi`.
6. Restart Zotero when prompted.

To update, repeat the same steps with the new `.xpi`. Zotero will replace the
old version automatically.

---

## Building from source

```bash
git clone https://github.com/zotero-vim/zotero-vim.git
cd zotero-vim
./build.sh
```

`build.sh` zips the plugin source into `zotero-vim.xpi`. No build tools or
package managers are required — only `zip` (available by default on macOS and
most Linux distributions).

```
zotero-vim/
├── manifest.json          Plugin manifest (ID, version, Zotero version range)
├── bootstrap.js           Lifecycle hooks (startup/shutdown/window events)
├── build.sh               Builds zotero-vim.xpi
├── content/
│   ├── zoteroVim.js       Main plugin object — all keybinding logic
│   ├── preferences.xhtml  Preferences panel UI (XUL/HTML hybrid)
│   └── prefs.js           Preferences panel JS (reads/writes Firefox prefs)
└── icons/
    ├── vim.svg
    ├── vim-48.png
    └── vim-96.png
```

---

## Modes

The plugin operates in four modes, displayed in a small overlay in the
bottom-right corner of the PDF viewer:

| Mode | Indicator | Purpose |
|------|-----------|---------|
| **Normal** | *(hidden)* | Default — navigation and annotation commands |
| **Cursor** | `-- CURSOR --` | Move cursor through text without selection |
| **Visual** | `-- VISUAL --` | Text selection and annotation creation |
| **Insert** | `-- INSERT --` | Passthrough — all keys go to Zotero |

Mode transitions:

```
Normal ──v──▶ Visual ──v/Escape──▶ Normal
Normal ──V──▶ Cursor ──v──▶ Visual ──v/Escape──▶ Normal
Normal ──i──▶ Insert ──Escape────▶ Normal
```

**Cursor mode** (`Shift+V`) places a blinking cursor in the document text. You
can move the cursor with `j/k/h/l/w/b/)/(/}/{` without creating a selection.
Press `v` to toggle between Cursor mode and Visual mode (where text is
selected from the cursor position). In Cursor mode, `y` copies the word under
the cursor, `yy` copies the current line, and `zy`/`zr`/`zg`/`zl`/`zp` create
highlights of the current word.

---

## Leader key

Many bindings are *chords*: a prefix key (the **leader**) followed by one or
more letters.  By default the leader is **`Space`**, so `<leader>ff` means
press `Space`, then `f`, then `f`.

You can change the leader to **Space**, **Comma (,)**, **Semicolon (;)**, or
**Backslash (\\)** in the plugin preferences.  Bindings are stored with the
portable `<leader>` placeholder, so they automatically adapt when you switch
leaders.

## Default keybindings

### Normal mode (PDF reader)

#### Scrolling

| Key | Action |
|-----|--------|
| `j` | Scroll down |
| `k` | Scroll up |
| `Ctrl+d` | Half-page down |
| `Ctrl+u` | Half-page up |
| `Ctrl+f` | Full-page down |
| `Ctrl+b` | Full-page up |

#### Page navigation

| Key | Action |
|-----|--------|
| `h` | Previous page |
| `l` | Next page |
| `gg` | First page |
| `G` | Last page |

#### Viewport positioning (like Vim's z commands)

| Key | Action |
|-----|--------|
| `zt` | Scroll so the current page is at the **top** of the view |
| `zz` | Scroll so the current page is at the **centre** of the view |
| `zb` | Scroll so the current page is at the **bottom** of the view |

#### Zoom

| Key | Action |
|-----|--------|
| `zi` | **Zoom in** |
| `zo` | **Zoom out** |
| `z0` | **Reset zoom** to normal level |

#### Search

| Key | Action |
|-----|--------|
| `/` | Open the PDF find bar |
| `Escape` | Clear / close search |

#### Sidebar filter by colour

| Key | Action |
|-----|--------|
| `Zy` | Filter sidebar → Yellow annotations only |
| `Zr` | Filter sidebar → Red annotations only |
| `Zg` | Filter sidebar → Green annotations only |
| `Zb` | Filter sidebar → Blue annotations only |
| `Zp` | Filter sidebar → Purple annotations only |
| `Za` | Clear colour filter (show all annotations) |

> **Tip:** `z` (lowercase) acts *on* an annotation (recolour). `Z` (uppercase) acts *on the sidebar view* (filter).

#### Annotation navigation and editing

Use `[` and `]` to move between annotations. The selected annotation is
highlighted in the PDF and scrolled to in the sidebar.

| Key | Action |
|-----|--------|
| `[` | Jump to previous annotation |
| `]` | Jump to next annotation |
| `Enter` | Open the selected annotation's comment field for editing |
| `i` | Enter Insert mode **and** focus the annotation comment field |
| `y` | Copy the selected annotation's **highlighted text**; or if no annotation is selected, copy the parent item's **full bibliographic reference** (e.g. APA reference-list entry) |
| `yy` | Copy the selected annotation's **comment text**; or if no annotation is selected, copy the parent item's **BetterBibTeX citekey** |
| `dd` | Delete the selected annotation |
| `zy` | Change annotation colour → Yellow |
| `zr` | Change annotation colour → Red |
| `zg` | Change annotation colour → Green |
| `zb` | Change annotation colour → Blue |
| `zp` | Change annotation colour → Purple |

> **Tip:** `y` vs `yy` — the plugin waits up to 800 ms for the second `y`
> before firing the single-`y` action. Typing `yy` quickly always wins.
> When an annotation is active (selected via `[`/`]`), `y`/`yy` act on it.
> Otherwise they act on the PDF's parent library item.

#### Mode switches

| Key | Action |
|-----|--------|
| `v` | Enter Visual mode |
| `V` | Enter Cursor mode |
| `i` | Enter Insert mode |

#### Leader chords (delegate to the main Zotero window)

| Key | Action |
|-----|--------|
| `<leader><space>` | Open the **Table of Contents** fuzzy picker (see below) |
| `<leader>ff` | Open the main-window **fuzzy picker** (all library items) |
| `<leader>fb` | Open the main-window fuzzy picker (current collection only) |
| `<leader>yy` | Copy the selected item's **BetterBibTeX citekey** |
| `<leader>o` | Open the selected item's PDF |
| `<leader>q` | Close the active PDF tab |

#### Split view

| Key | Action |
|-----|--------|
| `<leader>wv` | Activate **vertical split** (left / right) |
| `<leader>ws` | Activate **horizontal split** (top / bottom) |
| `<leader>wd` | **Close** the active split |
| `Ctrl+h` | Focus the **left** pane (vertical split only) |
| `Ctrl+l` | Focus the **right** pane (vertical split only) |
| `Ctrl+k` | Focus the **top** pane (horizontal split only) |
| `Ctrl+j` | Focus the **bottom** pane (horizontal split only) |

> **Note:** Vim-style window navigation using `Ctrl+h/j/k/l`. Directions that don't match the current split type show a brief status (e.g. "No view up").

#### Marks

| Key | Action |
|-----|--------|
| `m` + `a`–`z` | Set a **local** mark for the current PDF |
| `m` + `A`–`Z` | Set a **global** mark across the library |
| `` ` `` + `a`–`z` | Jump to a **local** mark |
| `` ` `` + `A`–`Z` | Jump to a **global** mark |
| `` ` `` + `` ` `` | Jump back to the previous position (back-and-forth) |

> **Note:** Local marks are stored per-PDF and persist across sessions. Global marks jump across PDFs and open the target document if needed. Marks remember page, scroll offset, and zoom level.

#### Other

| Key | Action |
|-----|--------|
| `f` | Follow a **PDF hyperlink** (shows letter hints on links) |
| `r` | Toggle **read-aloud** (Zotero's text-to-speech) |

---

### Table of Contents fuzzy picker

While viewing a PDF, press `<leader><space>` to open a fuzzy search over the
PDF's outline (Table of Contents).  Start typing a heading and press `Enter` to
jump to that section.  If the PDF has no outline, the picker shows
"No table of contents available".  Click outside the modal to close it.

The picker uses **modal editing** (like snacks.nvim):

- **INSERT mode** (default) — typing goes into the search box
- Press `Escape` once → enters **NORMAL mode** inside the picker
- Press `Escape` again from NORMAL mode → closes the picker

| Mode | Key | Action |
|------|-----|--------|
| **Insert** | typing | Filter results |
| **Insert** | `Ctrl+j` / `Ctrl+k` or `↓` / `↑` | Move selection down / up |
| **Insert** | `Enter` | Jump to selected heading |
| **Insert** | `Escape` | Enter **Normal** mode |
| **Normal** | `j` / `k` | Move selection down / up |
| **Normal** | `Enter` | Jump to selected heading |
| **Normal** | `i` | Return to **Insert** mode |
| **Normal** | `Escape` | Close the picker |

---

### Visual mode

Enter Visual mode with `v` from Normal mode.  If there is no existing text
selection, the plugin shows **hint badges** (yellow letter labels) at sentence
starts across the visible page.  Press the corresponding letter to anchor the
selection at that position.  The selection then grows as you press movement
keys.

> **Hint strategies:** The default `Sentence` strategy places badges at sentence
> starts. It handles per-character spans and missing whitespace by joining
> fragmented text into visual lines and detecting boundaries across span edges.
> For papers with extremely poor formatting, switch to `Paragraph` or `Word` in
> the plugin preferences. When the sentence strategy finds very few hints, a
> brief status message suggests switching.

#### Selection movement

| Key | Action |
|-----|--------|
| `j` / `k` | Extend selection down / up by one line |
| `h` / `l` | Extend selection left / right by one character |
| `w` / `b` | Extend selection forward / backward by one word |
| `)` / `(` | Extend selection to next / previous sentence start |
| `}` / `{` | Extend selection to paragraph end / start |
| `o` | **Swap anchor and focus** — jump to the opposite end of the selection (like Vim's `o` in Visual mode); subsequent movement keys extend from the new end |

#### Creating annotations

| Key | Action |
|-----|--------|
| `zy` | Create a **yellow** highlight |
| `zr` | Create a **red** highlight |
| `zg` | Create a **green** highlight |
| `zb` | Create a **blue** highlight |
| `zp` | Create a **purple** highlight |
| `za` | Add a **note** annotation |

#### Copying text

| Key | Action |
|-----|--------|
| `y` | Copy the **current selection** to the clipboard |
| `yy` | Copy the **whole paragraph** containing the selection to the clipboard |
| `#` | Open the find bar and search for the **current selection** |

All copy operations apply Unicode NFKC normalisation (resolves ligatures such
as `ﬁ` → `fi`) and collapse PDF line-break newlines into spaces.

#### Exiting Visual mode

| Key | Action |
|-----|--------|
| `v` | Toggle to **Cursor mode** (keeps cursor position, clears selection) |
| `Escape` | Exit to Normal mode (clears selection) |

---

### Cursor mode

Enter Cursor mode with `Shift+V` (or `V`) from Normal mode.  Like Visual mode,
it shows hint badges for placement, but after pressing a letter the cursor
appears **without any text selection**.

#### Cursor movement

| Key | Action |
|-----|--------|
| `j` / `k` | Move cursor down / up by one line |
| `h` / `l` | Move cursor left / right by one character |
| `w` / `b` | Move cursor to next / previous word |
| `)` / `(` | Move cursor to next / previous sentence start |
| `}` / `{` | Move cursor to next / previous paragraph |

#### Cursor mode actions

| Key | Action |
|-----|--------|
| `y` | Copy the **word under the cursor** |
| `yy` | Copy the **current line** |
| `zy` | Highlight the **word under the cursor** — Yellow |
| `zr` | Highlight the **word under the cursor** — Red |
| `zg` | Highlight the **word under the cursor** — Green |
| `zl` | Highlight the **word under the cursor** — Blue |
| `zp` | Highlight the **word under the cursor** — Purple |
| `za` | Add a **note** at the cursor position |

#### Toggling between Cursor and Visual

| Key | Action |
|-----|--------|
| `v` | Toggle to **Visual mode** (creates selection from cursor) |
| `Escape` | Exit to Normal mode |

---

### Insert mode

In Insert mode every key is passed through to Zotero unchanged.  This is
useful when you need to type into Zotero's own UI elements without the vim
bindings intercepting your keystrokes.

When `i` is pressed in Normal mode while an annotation is selected (via `[`/`]`),
the plugin automatically enters Insert mode **and** focuses the annotation's
comment field so you can start typing immediately.  Press `Escape` to save and
return to Normal mode.

| Key | Action |
|-----|--------|
| `Escape` | Exit Insert mode → Normal mode |

---

## Main window bindings

These bindings work in the main Zotero library pane (the items/collections
tree).  They are active only when the focus is **not** inside an input field,
search box, or the PDF reader.

### Navigation

| Key | Action |
|-----|--------|
| `j` / `k` | Move selection down / up |
| `gg` | Go to first item |
| `G` | Go to last item |
| `Enter` | Open the selected item's PDF |
| `y` | Copy the selected item's **full bibliographic reference** (e.g. APA reference-list entry) |
| `yy` | Copy the selected item's **BetterBibTeX citekey** |
| `<count>j` / `<count>k` | Move selection down / up `<count>` rows (e.g. `5j`) |

> **Number keys & native tagging:** by default the number keys `1`–`9` are
> consumed as count prefixes for the motions above. If you'd rather use Zotero's
> built-in number-key tagging (which toggles assigned tags on the selected
> items), turn off **Count prefixes in library pane** in Preferences — the
> number keys will then pass straight through to Zotero.

### Leader chords

| Key | Action |
|-----|--------|
| `<leader><space>` | Open the **fuzzy picker** — search all library items |
| `<leader>fb` | Open the fuzzy picker — current collection only |
| `<leader>e` | Focus the **collection tree** (left pane) |
| `<leader>wh` | Focus the collection tree (left pane) |
| `<leader>wl` | Focus the **detail pane** (right pane) |
| `<leader>ww` | Focus the **items list** (centre pane) |
| `<leader>yy` | Copy the selected item's **BetterBibTeX citekey** |
| `<leader>o` | Open the selected item's PDF |
| `<leader>q` | Close the active PDF tab |
| `<leader>/` | Focus the Zotero search bar |

### Fuzzy picker (inside the picker)

Results show the **title** first (bold), with the **BetterBibTeX citekey**
displayed as a small blue tag after it.  If an item has no title, the beginning
of its note text is shown instead.  The fuzzy search looks at titles, citekeys,
authors, years, and note text.

The picker uses **modal editing** (like snacks.nvim):

- **INSERT mode** (default) — typing goes into the search box
- Press `Escape` once → enters **NORMAL mode** inside the picker
- Press `Escape` again from NORMAL mode → closes the picker

| Mode | Key | Action |
|------|-----|--------|
| **Insert** | typing | Filter results |
| **Insert** | `Ctrl+j` / `Ctrl+k` or `↓` / `↑` | Move selection down / up |
| **Insert** | `Enter` | Select the highlighted item |
| **Insert** | `Escape` | Enter **Normal** mode |
| **Normal** | `j` / `k` | Move selection down / up |
| **Normal** | `Enter` | Select the highlighted item |
| **Normal** | `y` | Yank the **full bibliographic reference** (e.g. APA reference-list entry) |
| **Normal** | `yy` | Yank the **BetterBibTeX citekey** only |
| **Normal** | `i` | Return to **Insert** mode |
| **Normal** | `Escape` | Close the picker |

---

## Annotation workflow

### Creating a highlight from scratch

1. Press `v` to enter Visual mode, or `V` to enter Cursor mode.
2. Press the hint letter shown at the desired sentence start.
3. In **Visual mode**, extend the selection with `j`/`k`/`w`/`b`/`)`/`}`/`h`/`l`.
   In **Cursor mode**, move the cursor with the same keys (no selection), then
   press `v` to toggle to Visual mode.
4. Use `o` to jump to the other end of the selection if you need to trim the
   start rather than extend the end.
5. Press `zy`/`zr`/`zg`/`zb`/`zp` to create a coloured highlight, or `za` to
   add a note.

> **Tip:** Cursor mode (`V`) is great for quickly navigating the document text
> without selecting. Once you reach the target position, press `v` to enter
> Visual mode and highlight.

### Navigating and editing existing annotations

1. Press `]` / `[` to move to the next / previous annotation.  The annotation
   is highlighted in the PDF viewer and the sidebar scrolls to its card.
2. Press `y` to copy the highlighted text, `yy` to copy the comment.
3. Press `i` (or `Enter`) to open the comment field and type a note.  Press
   `Escape` to return to Normal mode.
4. Press `dd` to delete the annotation.

---

## Customising keybindings

Open **Edit → Preferences** (macOS: **Zotero → Settings**) and navigate to the
**Zotero Vim** tab.

- Every row in the **Keybindings** table maps a *mode + key sequence* to an
  *action*.
- Click the key sequence cell to edit it directly.
- Use lowercase letters.  Prefix with `ctrl+` for Ctrl (or Cmd on macOS).
- Multi-key sequences such as `gg`, `zy`, or `yy` are supported.
- Click **+ Add binding** to add a new row; click **×** to remove one.
- Click **Apply bindings** to save.  Scroll step, highlight colour, and
  mode-enable toggles save automatically on change.
- Click **Reset to defaults** to restore all bindings to their defaults.

### Leader notation

In the Preferences table, leader-chord bindings are shown with the
`<leader>` placeholder (e.g. `<leader>ff`, `<leader><space>`).  This is the
portable form — the actual leader character is substituted at runtime based on
your **Leader key** setting.

If you edit a binding manually, you can type the literal leader character
(e.g. an actual space followed by `ff`) and it will be normalised to
`<leader>ff` automatically when saved.

### Action reference

| Action | Description |
|--------|-------------|
| `scrollDown` | Scroll down by the configured step |
| `scrollUp` | Scroll up by the configured step |
| `halfPageDown` | Scroll down half a viewport |
| `halfPageUp` | Scroll up half a viewport |
| `fullPageDown` | Scroll down a full viewport |
| `fullPageUp` | Scroll up a full viewport |
| `scrollTop` | Reposition view so current page is at top |
| `scrollCenter` | Reposition view so current page is centred |
| `scrollBottom` | Reposition view so current page is at bottom |
| `zoomIn` | Zoom in |
| `zoomOut` | Zoom out |
| `zoomReset` | Reset zoom to normal level |
| `prevPage` | Previous page |
| `nextPage` | Next page |
| `firstPage` | First page |
| `lastPage` | Last page |
| `openSearch` | Open find bar |
| `clearSearch` | Close / clear find bar |
| `prevAnnotation` | Jump to previous annotation |
| `nextAnnotation` | Jump to next annotation |
| `editAnnotation` | Focus annotation comment field (Enter) |
| `deleteAnnotation` | Delete selected annotation |
| `filterYellow` | Filter sidebar to Yellow annotations only |
| `filterRed` | Filter sidebar to Red annotations only |
| `filterGreen` | Filter sidebar to Green annotations only |
| `filterBlue` | Filter sidebar to Blue annotations only |
| `filterPurple` | Filter sidebar to Purple annotations only |
| `filterClear` | Clear colour filter (show all annotations) |
| `recolorYellow` | Change selected annotation colour to Yellow |
| `recolorRed` | Change selected annotation colour to Red |
| `recolorGreen` | Change selected annotation colour to Green |
| `recolorBlue` | Change selected annotation colour to Blue |
| `recolorPurple` | Change selected annotation colour to Purple |
| `yankAnnotation` | Copy annotation highlighted text |
| `yankAnnotationComment` | Copy annotation comment text |
| `enterVisual` | Enter Visual mode |
| `enterInsert` | Enter Insert mode (also focuses comment if annotation selected) |
| `exitMode` | Return to Normal mode |
| `extendDown` | Extend selection down one line |
| `extendUp` | Extend selection up one line |
| `extendLeft` | Extend selection left one character |
| `extendRight` | Extend selection right one character |
| `extendWordForward` | Extend selection to next word |
| `extendWordBackward` | Extend selection to previous word |
| `extendSentenceForward` | Extend selection to next sentence start |
| `extendSentenceBackward` | Extend selection to previous sentence start |
| `extendParagraphForward` | Extend selection to end of current paragraph |
| `extendParagraphBackward` | Extend selection to start of current paragraph |
| `highlightYellow` | Create yellow highlight |
| `highlightRed` | Create red highlight |
| `highlightGreen` | Create green highlight |
| `highlightBlue` | Create blue highlight |
| `highlightPurple` | Create purple highlight |
| `addNote` | Add note annotation |
| `copySelection` | Copy current selection to clipboard |
| `searchSelection` | Open find bar and search for current selection |
| `yankParagraph` | Copy whole paragraph to clipboard |
| `swapVisualEnds` | Swap selection anchor and focus |
| `followLink` | Show hint badges and follow a PDF hyperlink |
| `readAloud` | Toggle Zotero's text-to-speech |
| `activateVerticalSplit` | Activate vertical split (left / right) |
| `activateHorizontalSplit` | Activate horizontal split (top / bottom) |
| `closeSplit` | Close the active split view |
| `focusLeft` | Focus the left split pane |
| `focusRight` | Focus the right split pane |
| `focusUp` | Focus the top split pane |
| `focusDown` | Focus the bottom split pane |
| `enterMarkSet` | Enter mark-set mode |
| `enterMarkJump` | Enter mark-jump mode |
| `fuzzyTOC` | Open the PDF Table of Contents fuzzy picker |
| `mainFuzzyAll` | Open the main-window fuzzy picker (all items) |
| `mainFuzzyCollection` | Open the main-window fuzzy picker (current collection) |
| `mainFocusTree` | Focus the collection tree |
| `mainFocusLeft` | Focus the left pane |
| `mainFocusRight` | Focus the detail (right) pane |
| `mainFocusItems` | Focus the items list |
| `mainYankCitekey` | Copy the selected item's BetterBibTeX citekey |
| `mainOpenPDF` | Open the selected item's PDF |
| `mainClosePDF` | Close the active PDF tab |
| `mainFocusSearch` | Focus the Zotero search bar |
| `mainNavDown` | Move selection down in the items list |
| `mainNavUp` | Move selection up in the items list |
| `mainNavFirst` | Go to first item in the list |
| `mainNavLast` | Go to last item in the list |
| `mainActivate` | Open the selected item's PDF (Enter) |

---

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| **Leader key** | Space | Prefix key for chord bindings (`<leader>ff`, `<leader><space>`, etc.) |
| Enable Visual mode | on | Allow entering Visual mode with `v` |
| Enable Cursor mode | on | Allow entering Cursor mode with `V` (Shift+V) |
| Enable Insert mode | on | Allow entering Insert mode with `i` |
| Scroll step | 60 px | Pixels scrolled per `j`/`k` keypress |
| Hint timeout | 800 ms | Milliseconds to wait between keystrokes when typing a multi-letter hint label (e.g. `aa`) |
| Default highlight colour | Yellow | Colour used when no explicit colour key is pressed |
| Count prefixes in library pane | on | When on, a number typed before a motion repeats it (`5j` moves down 5 items). Turn **off** to free number keys `1`–`9` for Zotero's native tagging (toggle assigned tags on the selected items) |
| **Visual hint granularity** | Sentence | Controls how many hint badges are shown when entering Visual mode (`v`) or Cursor mode (`V`): `Sentence` (default) — sentence starts; handles per-character spans and missing whitespace by joining fragmented text into visual lines; `Paragraph` — paragraph/line-block starts, better for lists, bullet points, and heading-heavy papers; `Word` — first word of each line, for heavily fragmented or poorly OCR'd text |
| **Max visual hints** | 100 | Maximum number of hint badges per page. Lower values reduce visual clutter. |

---

## Architecture notes

These notes are intended for contributors or anyone debugging the plugin.

### Three-level iframe stack

Zotero's PDF reader is rendered inside nested iframes:

```
Zotero chrome window
  └─ reader.html          (reader._iframeWindow)
       └─ PDF.js iframe   (reader._internalReader._primaryView._iframeWindow)
```

Key events are captured at the innermost (PDF.js) level using a `keydown`
listener registered with `capture: true` on `pdfWin.addEventListener`.

### Cross-compartment security

`reader._internalReader` and the PDF.js viewer objects live in different
JavaScript security compartments from the Zotero chrome context.  Any
JavaScript object or array passed as an argument across this boundary must be
cloned first:

```js
Components.utils.cloneInto(value, targetWindow)
```

Primitive values (numbers, strings, booleans) cross compartments freely.
Forgetting `cloneInto` produces `"Permission denied to access property"` errors
that are easy to miss because they are often caught and silently swallowed.

### Annotation navigation

`reader._internalReader.setSelectedAnnotations(Cu.cloneInto([key], readerWin))`
is the single call that handles everything — it scrolls the PDF to the
annotation, shows the selection outline, and scrolls the sidebar card into
view.  Do **not** also call `currentPageNumber = N` or `scrollPageIntoView`;
those compete with the internal navigation and cause jarring page jumps.

### Text selection in Visual mode

PDF.js renders each visual line as an absolutely-positioned `<span>` in a
`.textLayer` element (one `.textLayer` per page).  Browser APIs such as
`Selection.modify('extend', 'line')` are unreliable in this context.

The plugin implements its own line extension (`_extendByLine`) using
`document.caretPositionFromPoint` and a fallback span-geometry scan.
Sentence and paragraph extensions (`_extendBySentence`, `_extendByParagraph`)
scan all `.textLayer span` elements from *all pages* using
`document.querySelectorAll('.textLayer span')` — **not**
`document.querySelector('.textLayer')` which returns only the first page.

Selections are tracked with `state.visualCursor = { textNode, offset }` as the
anchor so that `sel.addRange()` can rebuild the correct range after PDF.js
occasionally clears the browser selection.

### Text post-processing (yank operations)

All clipboard operations pass the raw `sel.toString()` or `annotationText`
through:

1. `text.normalize('NFKC')` — decomposes Unicode ligatures (`ﬁ` → `fi`, etc.)
2. `text.replace(/\n/g, ' ')` — collapses PDF line-wrap newlines into spaces
3. `text.replace(/ {2,}/g, ' ').trim()` — normalises whitespace

### Annotation comment field

The annotation comment is a `contenteditable` div with
`aria-label="Annotation comment"` inside a sidebar card identified by
`[data-sidebar-annotation-id="${key}"]`.  It is focused with `.focus()` only —
calling `.click()` from the chrome context creates a privileged `MouseEvent`
that content code cannot read, causing a security wrapper error.
