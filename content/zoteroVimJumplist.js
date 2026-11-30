/* global Zotero, Components */
/* eslint-disable no-unused-vars */

/**
 * Zotero Vim — one Vim-style jumplist across reader tabs for Ctrl+o / Ctrl+i.
 * Loaded by bootstrap.js after zoteroVimMain.js; every method here is merged
 * onto the ZoteroVim object.
 *
 * A jump records the position it leaves, as in Vim.  Three sources record:
 * each hard point Zotero saves to a view's native history (gg/G, marks,
 * outline, links, annotations, mouse navigation), the search commands, and
 * leaving a reader tab for another tab.  Entries keep the item, so Ctrl+o
 * switches back to its tab, or reopens it when the tab was closed (Vim
 * without 'jumpoptions' "clean").
 */

Object.assign(ZoteroVim, {
  JUMPLIST_MAX: 100,

  _jumplist: null,

  _jumplistState() {
    if (!this._jumplist) {
      this._jumplist = {
        entries: [], index: 0,
        tabID: null, suppressTabRecord: false, observerID: null,
      };
    }
    return this._jumplist;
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

  /** The position of reader's pane pdfWin, or of its last-focused pane when pdfWin is null. */
  _jumpHere(reader, pdfWin) {
    const ir = reader?._internalReader;
    const view = pdfWin ? this._readerHistoryView(reader, pdfWin) : ir?._lastView;
    return this._jumpEntry(reader?.itemID, view?._history?._currentLocation);
  },

  _jumplistMark(reader, pdfWin) {
    const here = this._jumpHere(reader, pdfWin);
    if (here) this._jumplistPush(this._jumplistState(), here);
  },

  /**
   * Wrap each view's History#save so every hard point also records the
   * position it leaves.  Zotero suspends the transient saves while a jump
   * settles, so _currentLocation is still the pre-jump position here.
   */
  _patchJumplistHistory(reader, state) {
    const ir = reader?._internalReader;
    const patches = state.zvHistoryPatches = state.zvHistoryPatches || new Map();
    for (let view of [ir?._primaryView, ir?._secondaryView]) {
      if (!view) continue;
      try { view = Components.utils.unwrap(view); } catch (_) {}
      const history = view._history;
      if (!history || patches.has(history) || typeof history.save !== 'function') continue;
      const zv = this;
      const orig = history.save;
      const save = function (location, transient) {
        try {
          const from = transient ? null : zv._jumpEntry(reader.itemID, history._currentLocation);
          if (from) zv._jumplistPush(zv._jumplistState(), from);
        } catch (e) {
          Zotero.debug('[ZoteroVim] jumplist record: ' + e);
        }
        return orig.call(history, location, transient);
      };
      let exported;
      try {
        exported = Components.utils.exportFunction(save, history);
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
        if (event !== 'select' || type !== 'tab') return;
        const left = jl.tabID;
        jl.tabID = ids[0];
        if (jl.suppressTabRecord) {
          jl.suppressTabRecord = false;
          return;
        }
        if (!left || left === ids[0]) return;
        const reader = Zotero.Reader.getByTabID(left);
        if (reader) this._jumplistMark(reader, null);
      },
    }, ['tab'], 'zoteroVimJumplist');
  },

  _unregisterJumplistTabObserver() {
    const jl = this._jumplist;
    if (jl?.observerID) {
      try { Zotero.Notifier.unregisterObserver(jl.observerID); } catch (_) {}
    }
    this._jumplist = null;
  },

  /** Ctrl+o / Ctrl+i: go count entries older or newer in the jumplist. */
  _navigateReaderHistory(reader, state, pdfWin, forward, count = 1) {
    const jl = this._jumplistState();
    const entry = this._jumplistStep(jl, this._jumpHere(reader, pdfWin), forward,
      Math.max(1, count));
    if (!entry) {
      this._showStatus(state, forward ? 'No later reading position' : 'No earlier reading position',
        1200);
      return;
    }
    state.lastAnnotationKey = null;
    this._goToJump(entry, reader, pdfWin)
      .catch(e => Zotero.debug('[ZoteroVim] jumplist navigate: ' + e));
  },

  async _goToJump(entry, reader, pdfWin) {
    const jl = this._jumplistState();
    let target = reader?.itemID === entry.itemID ? reader
      : (Zotero.Reader._readers || []).find(r => r.itemID === entry.itemID);
    if (!target) {
      if (!Zotero.Items.get(entry.itemID)) return;
      jl.suppressTabRecord = true;
      target = await Zotero.Reader.open(entry.itemID);
      if (!target) return;
    } else if (target !== reader) {
      jl.suppressTabRecord = true;
      Zotero.getMainWindow()?.Zotero_Tabs?.select(target.tabID);
    }
    await target._initPromise;
    const view = target === reader && pdfWin
      ? this._readerHistoryView(target, pdfWin)
      : target._internalReader?._lastView;
    if (!view) return;
    await view.initializedPromise;
    const win = target._iframeWindow;
    view.navigate(
      Components.utils.cloneInto(entry.location, win),
      Components.utils.cloneInto({ skipHistory: true }, win));
  },
});
