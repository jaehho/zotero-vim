/* global Zotero, Components */
/* eslint-disable no-unused-vars */

/**
 * Zotero Vim — opt-in Vim-style jumplist for Ctrl+o / Ctrl+i (pref
 * `reader.jumplist`, off by default).  Off, Ctrl+o / Ctrl+i keep each view's
 * native history (_navigateReaderHistory) and nothing here patches Zotero.
 *
 * On, one list spans every reader tab, as in `:help jumplist`.  A jump records
 * the position it leaves, from three sources: each hard point Zotero saves to a
 * view's native history (gg/G, marks, outline, links, annotations, mouse
 * navigation), the search commands, and leaving a reader tab for another tab.
 *
 * Entries hold an item ID and a plain location, never a reader or view, so a
 * closed tab leaves nothing dead behind: Ctrl+o reopens its PDF and goes to
 * that position (Vim without 'jumpoptions' "clean").  Entries whose item was
 * deleted or trashed are dropped, as Vim drops a wiped buffer's.
 */

Object.assign(ZoteroVim, {
  JUMPLIST_MAX: 100,
  // How many 100 ms waits _openForJump gives an unloaded tab's reader to appear.
  JUMP_OPEN_TRIES: 50,

  _jumplist: null,

  _jumplistEnabled() {
    return this.getPref('reader.jumplist', false) === true;
  },

  /** Zotero 7/8 expose a Map; Zotero 9/10 an array. */
  _jumplistReaders() {
    const all = Zotero.Reader?._readers;
    if (!all) return [];
    if (Array.isArray(all)) return all;
    if (typeof all.values === 'function') return [...all.values()];
    return [];
  },

  _jumplistState() {
    if (!this._jumplist) {
      this._jumplist = {
        entries: [], index: 0,
        tabID: null, skipLeaveTabID: null, observerID: null,
      };
    }
    return this._jumplist;
  },

  /**
   * Called from the 250 ms reader sync, so toggling the pref takes effect on
   * open readers: patch their view histories and watch tab switches while it
   * is on, and undo both (dropping the list) once it is off.
   */
  _syncJumplist(reader, state) {
    if (this._jumplistEnabled()) {
      this._registerJumplistTabObserver();
      this._patchJumplistHistory(reader, state);
      return;
    }
    if (state?.zvHistoryPatches) this._restoreJumplistHistory(state);
    if (this._jumplist) this._stopJumplist();
  },

  _stopJumplist() {
    const jl = this._jumplist;
    if (jl?.observerID) {
      try { Zotero.Notifier.unregisterObserver(jl.observerID); } catch (_) {}
    }
    this._jumplist = null;
  },

  /** Vim drops an older entry on the same line; a PDF page stands in for the line. */
  _jumpSamePlace(a, b) {
    if (a.itemID !== b.itemID) return false;
    const pageA = a.location?.dest?.[0];
    const pageB = b.location?.dest?.[0];
    if (Number.isInteger(pageA) || Number.isInteger(pageB)) return pageA === pageB;
    return JSON.stringify(a.location) === JSON.stringify(b.location);
  },

  _jumplistPush(jl, entry) {
    jl.entries = jl.entries.filter(e => !this._jumpSamePlace(e, entry));
    jl.entries.push(entry);
    if (jl.entries.length > this.JUMPLIST_MAX) {
      jl.entries.splice(0, jl.entries.length - this.JUMPLIST_MAX);
    }
    jl.index = jl.entries.length;
    Zotero.debug('[ZoteroVim] jumplist: ' + this._jumplistDescribe(jl));
  },

  _jumplistDescribe(jl) {
    return jl.entries.map((e, i) => (i === jl.index ? '>' : '') + e.itemID + ':'
      + (Number.isInteger(e.location?.dest?.[0]) ? 'p' + (e.location.dest[0] + 1) : '?'))
      .join(' ') + (jl.index >= jl.entries.length ? ' >' : '');
  },

  _jumplistPrune(jl) {
    const atEnd = jl.index >= jl.entries.length;
    let index = jl.index;
    jl.entries = jl.entries.filter((e, i) => {
      const item = Zotero.Items.get(e.itemID);
      const keep = !!item && !item.deleted;
      if (!keep && i < jl.index) index--;
      return keep;
    });
    jl.index = atEnd ? jl.entries.length : Math.max(0, Math.min(index, jl.entries.length));
  },

  /**
   * Move the pointer count entries older or newer and return that entry, or
   * null past either end.  The first Ctrl+o after a jump adds `here`, so that
   * Ctrl+i can return to it.
   */
  _jumplistStep(jl, here, forward, count) {
    if (!forward && jl.index >= jl.entries.length && here) {
      this._jumplistPush(jl, here);
      jl.index = jl.entries.length - 1;
    }
    const target = jl.index + (forward ? count : -count);
    if (target < 0 || target >= jl.entries.length) return null;
    jl.index = target;
    Zotero.debug('[ZoteroVim] jumplist: ' + this._jumplistDescribe(jl));
    return jl.entries[target];
  },

  _jumpEntry(itemID, location) {
    if (!itemID || !location) return null;
    return { itemID, location: JSON.parse(JSON.stringify(location)) };
  },

  /**
   * Where a view is now, in the form Zotero's _pushHistoryPoint saves.  Not
   * History#_currentLocation: History skips a save equal to its last back
   * entry, so after returning to that spot _currentLocation stays behind.
   */
  _viewLocation(view) {
    try {
      const loc = view?._iframeWindow?.PDFViewerApplication?.pdfViewer?._location;
      if (loc && Number.isInteger(loc.pageNumber)) {
        return { dest: [loc.pageNumber - 1, { name: 'XYZ' }, loc.left, loc.top, null] };
      }
    } catch (_) {}
    return view?._history?._currentLocation || null;
  },

  /** The position of reader's pane pdfWin, or of its last-focused pane when pdfWin is null. */
  _jumpHere(reader, pdfWin) {
    const ir = reader?._internalReader;
    const view = pdfWin ? this._readerHistoryView(reader, pdfWin) : ir?._lastView;
    return this._jumpEntry(reader?.itemID, this._viewLocation(view));
  },

  /** Record the position a search leaves; a no-op while the jumplist is off. */
  _jumplistMark(reader, pdfWin) {
    if (!this._jumplistEnabled()) return;
    const here = this._jumpHere(reader, pdfWin);
    if (here) this._jumplistPush(this._jumplistState(), here);
  },

  /**
   * Wrap each view's History#save so every hard point also records the
   * position it leaves: the last location saved before it.  Zotero suspends
   * the transient (scroll) saves while a jump settles, so that is the
   * pre-jump position.  This tracks the saves itself rather than reading
   * _currentLocation, which History leaves stale when it skips a save.  A
   * hard save of the page it is already on (a second point committed for
   * the same jump) is not a jump.
   */
  _patchJumplistHistory(reader, state) {
    const ir = reader?._internalReader;
    if (!ir || !state) return;
    const patches = state.zvHistoryPatches = state.zvHistoryPatches || new Map();
    const views = [ir._primaryView, ir._secondaryView];
    if (typeof ir._getActiveView === 'function') {
      for (const primary of [true, false]) {
        try { views.push(ir._getActiveView(primary)); } catch (_) {}
      }
    }
    for (let view of views) {
      if (!view) continue;
      try { view = Components.utils.unwrap(view); } catch (_) {}
      const history = view._history;
      if (!history || patches.has(history) || typeof history.save !== 'function') continue;
      const zv = this;
      const orig = history.save;
      let last = null;
      const save = function (location, transient) {
        try {
          const before = last || history._currentLocation;
          last = location;
          const from = transient || !zv._jumplistEnabled() ? null
            : zv._jumpEntry(reader.itemID, before);
          if (from && !zv._jumpSamePlace(from, { itemID: reader.itemID, location })) {
            zv._jumplistPush(zv._jumplistState(), from);
          }
        } catch (e) {
          Zotero.debug('[ZoteroVim] jumplist record: ' + e);
        }
        return orig.call(history, location, transient);
      };
      let exported;
      try {
        exported = Components.utils.exportFunction(save, view);
      } catch (_) {
        exported = save;
      }
      history.save = exported;
      patches.set(history, orig);
    }
  },

  _restoreJumplistHistory(state) {
    for (const [history, orig] of state?.zvHistoryPatches || []) {
      try { history.save = orig; } catch (_) {}
    }
    if (state) state.zvHistoryPatches = null;
  },

  _registerJumplistTabObserver() {
    const jl = this._jumplistState();
    if (jl.observerID || !Zotero.Notifier?.registerObserver) return;
    try { jl.tabID = Zotero.getMainWindow()?.Zotero_Tabs?.selectedID || null; } catch (_) {}
    jl.observerID = Zotero.Notifier.registerObserver({
      notify: (event, type, ids) => {
        if (event !== 'select' || type !== 'tab' || this._jumplist !== jl) return;
        const left = jl.tabID;
        jl.tabID = ids[0];
        if (!left || left === ids[0]) return;
        // Ctrl+o / Ctrl+i already placed the tab they leave in the list.
        if (left === jl.skipLeaveTabID) {
          jl.skipLeaveTabID = null;
          return;
        }
        try {
          const reader = Zotero.Reader.getByTabID(left);
          if (reader) this._jumplistMark(reader, null);
        } catch (e) {
          Zotero.debug('[ZoteroVim] jumplist tab: ' + e);
        }
      },
    }, ['tab'], 'zoteroVimJumplist');
  },

  /** Ctrl+o / Ctrl+i with the jumplist on: go count entries older or newer. */
  _navigateJumplist(reader, state, pdfWin, forward, count = 1) {
    const jl = this._jumplistState();
    this._jumplistPrune(jl);
    const entry = this._jumplistStep(jl, this._jumpHere(reader, pdfWin), forward,
      Math.max(1, count));
    if (!entry) {
      this._showStatus(state, forward ? 'No later reading position' : 'No earlier reading position',
        1200);
      return;
    }
    state.lastAnnotationKey = null;
    this._goToJump(entry, reader, pdfWin).catch((e) => {
      jl.skipLeaveTabID = null;
      Zotero.debug('[ZoteroVim] jumplist navigate: ' + e);
    });
  },

  async _goToJump(entry, reader, pdfWin) {
    const jl = this._jumplistState();
    let target = reader?.itemID === entry.itemID ? reader
      : this._jumplistReaders().find(r => r.itemID === entry.itemID && !r._isTabClosed);
    if (target !== reader) jl.skipLeaveTabID = reader?.tabID || null;
    if (!target) {
      target = await this._openForJump(entry.itemID);
      if (!target) throw new Error('no reader for item ' + entry.itemID);
    } else if (target !== reader) {
      if (target.tabID) Zotero.getMainWindow()?.Zotero_Tabs?.select(target.tabID);
      else target._window?.focus();
    }
    await target._initPromise;
    const view = target === reader && pdfWin
      ? this._readerHistoryView(target, pdfWin)
      : target._internalReader?._lastView;
    if (!view) return;
    await view.initializedPromise;
    // skipHistory: walking the list must not save a hard point, which would
    // record a new jump and move the pointer back to the end.
    const win = target._iframeWindow;
    view.navigate(
      Components.utils.cloneInto(entry.location, win),
      Components.utils.cloneInto({ skipHistory: true }, win));
  },

  /**
   * Open a closed PDF for a jump.  Not Zotero.Reader.open(itemID, location):
   * that navigates with a history point once the reader loads, which would
   * record a jump from page 1 and move the pointer to the end of the list.
   * When the item still has an unloaded tab, open() selects that tab and
   * returns nothing while Zotero loads its reader.
   */
  async _openForJump(itemID) {
    const opened = await Zotero.Reader.open(itemID);
    if (opened) return opened;
    for (let tries = 0; tries < this.JUMP_OPEN_TRIES; tries++) {
      const reader = this._jumplistReaders()
        .find(r => r.itemID === itemID && !r._isTabClosed);
      if (reader) return reader;
      await Zotero.Promise.delay(100);
    }
    return null;
  },
});
