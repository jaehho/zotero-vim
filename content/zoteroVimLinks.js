/* global Zotero, Components, ZoteroVim */
/* eslint-disable no-unused-vars */

/** Visible PDF link and annotation hints, based on Zotero Neo's Reader Normal f action. */
Object.assign(ZoteroVim, {
  _readerLinkHintsCurrent(state, ui) {
    try {
      const ir = ui.reader._internalReader;
      return state._readerLinkHints === ui && state.mode === 'normal'
        && !ui.pdfWin.closed && !ui.win?.closed && ui.pdfWin.document === ui.doc
        && ui.pdfWin.PDFViewerApplication?.pdfDocument === ui.pdfDoc
        && [ir?._primaryView, ir?._secondaryView].includes(ui.view)
        && ui.view._iframeWindow === ui.pdfWin && ui.tabID === ui.win?.Zotero_Tabs?.selectedID;
    } catch (_) { return false; }
  },

  _readerLinkPosition(position, pages) {
    const index = position?.pageIndex;
    if (!Number.isInteger(index) || index < 0 || index >= pages || !Array.isArray(position.rects)) {
      return null;
    }
    // Copy into this compartment before using callbacks on the coordinates.
    const rects = [];
    for (const rect of position.rects) {
      if (!Array.isArray(rect) || rect.length !== 4) continue;
      const values = Array.from(rect);
      if (values.every(Number.isFinite)) rects.push(values);
    }
    return rects.length ? { pageIndex: index, rects } : null;
  },

  _readerLinkURL(value) {
    // Match PDF.js's supported external protocols and retain the exact destination.
    return typeof value === 'string' && /^(?:https?|ftp|mailto|tel):/i.test(value) ? value : null;
  },

  /** Resolve the visible parts of a native link in this pane's current viewport. */
  _readerLinkRects(ui, source, visible) {
    const page = ui.viewer.getPageView?.(source.pageIndex);
    if (!page?.viewport || !page.div?.isConnected) return [];
    const bounds = page.div.getBoundingClientRect();
    const x = bounds.left + (page.div.clientLeft || 0);
    const y = bounds.top + (page.div.clientTop || 0);
    const result = [];
    for (const rect of source.rects) {
      const [left, top, right, bottom] = this._readerJumpViewportRect(page.viewport, rect);
      const client = { left: x + left, top: y + top, right: x + right, bottom: y + bottom,
        width: right - left, height: bottom - top };
      if (this._flashRectVisible(client, visible)) result.push(client);
    }
    return result;
  },

  _readerVisibleLinkPages(ui, visible) {
    const displayed = ui.viewer._getVisiblePages?.()?.views;
    if (Array.isArray(displayed)) return Array.from(displayed, page => page.id - 1);
    return Array.from(ui.doc.querySelectorAll('.page[data-page-number]'))
      .filter(node => this._flashRectVisible(node.getBoundingClientRect(), visible))
      .map(node => Number(node.dataset.pageNumber) - 1);
  },

  _readerHintAnnotations(ui) {
    if (!ui.reader.itemID) return [];
    try {
      return Zotero.Items.get(ui.reader.itemID)?.getAnnotations() || [];
    } catch (e) {
      Zotero.debug('[ZoteroVim] read annotation hints: ' + e);
      return [];
    }
  },

  /** Resolve visible fragments of a Zotero annotation, including its continuation page. */
  _readerAnnotationHintRects(ui, annotation, visible, pages) {
    if (!annotation?.key || annotation.deleted) return [];
    let position;
    try { position = JSON.parse(annotation.annotationPosition); } catch (_) { return []; }
    if (!Number.isInteger(position?.pageIndex) || position.pageIndex < 0
        || position.pageIndex >= ui.pdfDoc.numPages) return [];
    const rects = [];
    for (const [pageIndex, pageRects] of [[position.pageIndex, position.rects],
      [position.pageIndex + 1, position.nextPageRects]]) {
      if (!pages.has(pageIndex)) continue;
      const source = this._readerLinkPosition({ pageIndex, rects: pageRects }, ui.pdfDoc.numPages);
      if (source) rects.push(...this._readerLinkRects(ui, source, visible));
    }
    return rects.sort((a, b) => a.top - b.top || a.left - b.left);
  },

  _readerAnnotationHintTargets(ui, pages, visible) {
    const pageSet = new Set(pages);
    const positioned = [];
    for (const annotation of this._readerHintAnnotations(ui)) {
      const rects = this._readerAnnotationHintRects(ui, annotation, visible, pageSet);
      if (rects.length) positioned.push({ target: { annotationKey: annotation.key }, rects });
    }
    return positioned;
  },

  _readerLinkPositionKey(position) {
    return position.pageIndex + ':' + position.rects
      .map(rect => rect.map(value => Math.round(value * 10)).join(',')).join(';');
  },

  /** A Zotero citation can point to several bibliography entries on the same page. */
  _readerCitationReferences(overlay, pages) {
    const references = [], seen = new Set();
    if (!Array.isArray(overlay.references)) return references;
    for (const reference of overlay.references) {
      const position = this._readerLinkPosition(reference?.position, pages);
      if (!position) continue;
      const key = this._readerLinkPositionKey(position);
      if (seen.has(key)) continue;
      seen.add(key);
      const raw = reference.text || Array.from(reference.chars || [], char => char?.ignorable
        ? '' : (char?.c || '') + (char?.spaceAfter || char?.lineBreakAfter ? ' ' : '')).join('');
      let text = String(raw).replace(/\s+/gu, ' ').trim();
      if (text && /^\d+$/u.test(reference.index) && !/^(?:\[\d+\]|\d+\.)/u.test(text)) {
        text = '[' + reference.index + '] ' + text;
      }
      references.push({ position, text });
    }
    return references;
  },

  /** Prefer Zotero's overlay targets, including its inferred citation links. */
  _readerNativeLinkTargets(ui, index) {
    const overlays = ui.view._pdfPages?.[index]?.overlays;
    if (!Array.isArray(overlays)) return [];
    const result = [];
    for (const overlay of overlays) {
      const source = this._readerLinkPosition(overlay?.position, ui.pdfDoc.numPages);
      if (!source || source.pageIndex !== index) continue;
      if (overlay.type === 'external-link') {
        const url = this._readerLinkURL(overlay.url);
        if (url) result.push({ source, url, parsed: overlay.source === 'parsed' });
      } else if (overlay.type === 'citation') {
        const references = this._readerCitationReferences(overlay, ui.pdfDoc.numPages);
        if (references.length) result.push({ source, references });
      } else if (overlay.type === 'internal-link') {
        const position = this._readerLinkPosition(overlay.destinationPosition, ui.pdfDoc.numPages);
        if (position) result.push({ source, position });
      }
    }
    const groups = result.filter(target => target.references);
    const references = groups.flatMap(target => target.references);
    // Replace a PDF's whole-group link when Zotero knows its individual references.
    // A narrower authored link on one of the numbers still has its own target.
    const coversCitation = target => groups.some(group => {
      if (!group.references.some(ref => ref.position.pageIndex === target.position.pageIndex)) return false;
      const [left, bottom, right, top] = target.source.rects.reduce(this._readerUnionRects);
      return group.source.rects.every(([x1, y1, x2, y2]) => {
        const width = Math.max(0, Math.min(right, x2) - Math.max(left, x1));
        const height = Math.max(0, Math.min(top, y2) - Math.max(bottom, y1));
        return x2 > x1 && y2 > y1 && width * height >= (x2 - x1) * (y2 - y1) * 0.8;
      });
    });
    const other = result.filter(target => !target.references
      && (!target.position || !coversCitation(target)));
    for (const target of other) {
      if (!target.position) continue;
      const destOverlays = ui.view._pdfPages?.[target.position.pageIndex]?.overlays || [];
      const nearby = Array.from(destOverlays)
        .filter(overlay => overlay.type === 'reference')
        .flatMap(overlay => this._readerCitationReferences(overlay, ui.pdfDoc.numPages));
      const ref = this._readerReferenceAt(target.position, [...references, ...nearby]);
      if (ref) target.references = [ref];
    }
    return [...groups, ...other];
  },

  /** Match authored destinations to bibliography entries that Zotero has already resolved. */
  _readerReferenceAt(position, references) {
    const samePage = references.filter(ref => ref.position.pageIndex === position.pageIndex);
    const key = this._readerLinkPositionKey(position);
    return samePage.find(ref => this._readerLinkPositionKey(ref.position) === key)
      || samePage.find(ref => position.rects.some(([x1, y1, x2, y2]) =>
        ref.position.rects.some(([left, bottom, right, top]) =>
          x1 < right && x2 > left && y1 < top && y2 > bottom)));
  },

  /** Older views or pages whose overlay data is still loading can use authored PDF links. */
  async _readerAuthoredLinkTargets(ui, index) {
    const page = await this._readerPdfPage(ui.pdfDoc, index);
    if (typeof page?.getAnnotations !== 'function') return [];
    const annotations = await page.getAnnotations(Components.utils.cloneInto({
      intent: 'display',
    }, ui.pdfWin));
    const result = [];
    for (const annotation of annotations || []) {
      if (annotation?.subtype !== 'Link' || annotation.hidden) continue;
      const source = this._readerLinkPosition({ pageIndex: index,
        rects: [annotation.rect] }, ui.pdfDoc.numPages);
      if (!source) continue;
      const dest = annotation.dest;
      if ((typeof dest === 'string' && dest) || (Array.isArray(dest) && dest.length >= 2)) {
        // Explicit bibliography destinations can still be previewed before Zotero parses the page.
        const reference = typeof dest === 'string' && /^(?:cite[.:_-]|bib(?:[.:_-]|\d))/iu.test(dest);
        result.push({ source, dest, text: reference ? dest : '' });
      } else {
        const url = this._readerLinkURL(annotation.url);
        if (url) result.push({ source, url });
      }
    }
    return result;
  },

  /** Keep balanced URL/DOI punctuation and remove sentence punctuation and outer wrappers. */
  _readerIdentifierEnd(text, start, end) {
    const brackets = { ')': '(', ']': '[', '}': '{', '>': '<', "'": "'" };
    let wordStart = start;
    while (wordStart > 0 && !/\s/u.test(text[wordStart - 1])) wordStart--;
    let prefix = text.slice(wordStart, start);
    while (end > start) {
      while (end > start && /[.,]/u.test(text[end - 1])) end--;
      const close = text[end - 1], open = brackets[close];
      if (!open) break;
      const wrapper = prefix.lastIndexOf(open);
      if (wrapper < 0 || (open !== close && wrapper < prefix.lastIndexOf(close))) break;
      if (open !== close) {
        let balance = 0;
        for (let i = start; i < end; i++) {
          if (text[i] === open) balance++;
          else if (text[i] === close) balance--;
        }
        if (balance >= 0) break;
      }
      prefix = prefix.slice(0, wrapper) + prefix.slice(wrapper + 1);
      end--;
    }
    return end;
  },

  /** Scan original UTF-16 offsets so a URL opens with exactly the spelling on the page. */
  *_readerTextIdentifiers(text) {
    // Consume full URI tokens first, including unsupported schemes, to shield embedded IDs.
    const pattern = /([A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s"“”‘’，。；、！？]+)|(10(?:\.\d{4,}(?:\.\d+)*)?\/[^\s"“”‘’，。；、！？]+)|((?:[A-Za-z][A-Za-z-]*(?:\.[A-Za-z]{2})?\/\d{2}(?:0[1-9]|1[0-2])\d{3}|\d{2}(?:0[1-9]|1[0-2])\.\d{4,5})(?:v\d+)?)/gu;
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      if (start && /[\p{L}\p{N}_.\/@%+-]/u.test(text[start - 1])) continue;
      const end = this._readerIdentifierEnd(text, start, start + match[0].length);
      const raw = text.slice(start, end);
      if (match[1]) {
        if (/^https?:\/\/[^/?#]+/iu.test(raw)) yield { start, end, url: raw };
        continue;
      }
      const arxiv = !!match[3];
      if (arxiv && (/^[\p{L}\p{N}_\/-]/u.test(text.slice(end))
          || /^\.\d/u.test(text.slice(end)))) continue;
      if (!arxiv && !/\/[^\s]+$/u.test(raw)) continue;
      // A bare numeric fraction may resemble a shortDOI. A DOI label disambiguates it.
      if (raw.startsWith('10/') && !/^10\/\d*[a-z][a-z0-9]*$/iu.test(raw)
          && !/\bdoi\s*:?\s*$/iu.test(text.slice(0, start))) continue;
      const value = !arxiv && /%3c.*%3e/iu.test(raw)
        ? raw.replace(/%3c/giu, '<').replace(/%3e/giu, '>') : raw;
      try {
        const encoded = encodeURIComponent(value).replace(/%2f/giu, '/');
        const resolver = arxiv ? 'https://arxiv.org/abs/' : 'https://doi.org/';
        yield { start, end, url: resolver + encoded };
      } catch (_) {} // A malformed UTF-16 identifier has no usable destination.
    }
  },

  /** Assemble independent visual lines with exact source offsets across adjacent PDF spans. */
  *_readerTextLinkTargets(ui, pages, visible, readablePages) {
    for (const pageIndex of pages) {
      const layer = ui.viewer.getPageView?.(pageIndex)?.div?.querySelector('.textLayer');
      if (!layer?.isConnected || layer.hidden) continue;
      const bounds = layer.getBoundingClientRect();
      if (!this._flashRectVisible(bounds, visible)
          || ui.pdfWin.getComputedStyle?.(layer)?.visibility === 'hidden') continue;
      const { lines } = this._readerPageTextLayout(layer, bounds);
      const visualLines = new Set(lines.map(line => line.geometry || line));
      for (const line of visualLines) {
        if (line.bottom + bounds.top <= visible.top || line.top + bounds.top >= visible.bottom) continue;
        readablePages.add(pageIndex);
        let text = '', previous = null;
        const spans = [];
        for (const item of line.spans) {
          const { node, span, rect } = item;
          if (previous && (item.wordBreakBefore === previous.domIndex
              || this._pdfTextHasGap(previous.rect, rect)
              || rect.left < previous.rect.right - Math.min(1, rect.height * 0.1))) text += ' ';
          const value = node.data;
          spans.push({ node, span, value, start: text.length, end: text.length + value.length });
          text += value;
          previous = item;
        }
        for (const { start, end, url } of this._readerTextIdentifiers(text)) {
          const parts = spans.filter(span => span.start < end && span.end > start).map(span => ({
            node: span.node, span: span.span, value: span.value,
            start: Math.max(0, start - span.start), end: Math.min(span.end, end) - span.start,
          }));
          if (parts.length) yield { pageIndex, url, layer, parts, text: text.slice(start, end) };
        }
      }
    }
  },

  /** Recheck the text nodes and read only the exact link substring, even across styled spans. */
  _readerTextLinkRects(ui, target, visible) {
    try {
      if (!target.layer.isConnected || target.layer.hidden
          || ui.pdfWin.getComputedStyle?.(target.layer)?.visibility === 'hidden') return [];
      const rects = [];
      const range = ui.doc.createRange();
      for (const { node, span, value, start, end } of target.parts) {
        if (!node.isConnected || node.ownerDocument !== ui.doc || node.parentElement !== span
            || node.data !== value || !target.layer.contains(span)) return [];
        range.setStart(node, start);
        range.setEnd(node, end);
        for (const rect of range.getClientRects()) {
          if (this._flashRectVisible(rect, visible)) rects.push(rect);
        }
      }
      return rects;
    } catch (_) { return []; } // PDF.js can replace a text layer while it is being measured.
  },

  _readerLinkRectsOverlap(a, b) {
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return width > 0 && height > 0
      && width * height >= Math.min(a.width * a.height, b.width * b.height) * 0.5;
  },

  async _openReaderLinkHints(state, reader, pdfWin) {
    if (state.mode !== 'normal') return;
    this._closeReaderLinkHints(state);
    const app = pdfWin?.PDFViewerApplication;
    const ir = reader._internalReader;
    const view = [ir?._primaryView, ir?._secondaryView]
      .find(candidate => candidate && candidate._iframeWindow === pdfWin);
    const zh = this._isZhLocale();
    if (!view || !app?.pdfDocument || !app.pdfViewer) {
      this._showStatus(state, zh ? '提示需要已加载的 PDF' : 'Hints need a loaded PDF');
      return;
    }
    const win = reader._window || reader._iframe?.ownerDocument?.defaultView;
    const ui = { reader, view, win, pdfWin, doc: pdfWin.document, viewer: app.pdfViewer,
      pdfDoc: app.pdfDocument, tabID: win?.Zotero_Tabs?.selectedID, badges: [], prefix: '', zh };
    state._readerLinkHints = ui;
    try {
      this._stopSmoothHoldScroll(state, pdfWin);
      const visible = this._flashViewport(pdfWin);
      const pages = [...new Set(this._readerVisibleLinkPages(ui, visible))].filter(index =>
        Number.isInteger(index) && index >= 0 && index < ui.pdfDoc.numPages);
      const targets = [], missing = [];
      for (const index of pages) {
        const native = this._readerNativeLinkTargets(ui, index);
        if (native.length) targets.push(...native);
        else missing.push(index);
      }
      if (missing.length && typeof ui.pdfDoc.getPage === 'function') {
        const fallback = await Promise.allSettled(missing.map(index =>
          this._readerAuthoredLinkTargets(ui, index)));
        for (const page of fallback) {
          if (page.status === 'fulfilled') targets.push(...page.value);
          else Zotero.debug('[ZoteroVim] read PDF links: ' + page.reason);
        }
      }
      if (!this._readerLinkHintsCurrent(state, ui)) {
        if (state._readerLinkHints === ui) this._closeReaderLinkHints(state);
        return;
      }
      const seen = new Set();
      const positioned = [];
      const viewport = this._flashViewport(pdfWin);
      const readablePages = new Set();
      const textTargets = [...this._readerTextLinkTargets(ui, pages, viewport, readablePages)];
      for (const target of targets) {
        // On readable lines use the complete source text, including when it
        // rejects a fragment guessed by Zotero. Keep its wrapped-link fallback.
        if (target.parsed && target.source.rects.length === 1
            && readablePages.has(target.source.pageIndex)) continue;
        const rects = this._readerLinkRects(ui, target.source, viewport);
        if (!rects.length) continue;
        const key = this._readerLinkPositionKey(target.source);
        if (seen.has(key)) continue;
        seen.add(key);
        positioned.push({ target, rects });
      }
      // Overprinted text may expose both a URL and a shorter prefix at the same coordinates.
      textTargets.sort((a, b) => b.url.length - a.url.length);
      for (const target of textTargets) {
        const rects = this._readerTextLinkRects(ui, target, viewport);
        if (!rects.length) continue;
        const overlaps = item => (item.target.source?.pageIndex === target.pageIndex
          || (item.target.pageIndex === target.pageIndex && item.target.url.startsWith(target.url)))
          && rects.some(rect => item.rects.some(earlier => this._readerLinkRectsOverlap(rect, earlier)));
        if (positioned.some(overlaps)) continue;
        positioned.push({ target, rects });
      }
      // An annotation can cover a link; retain both as independently selectable targets.
      positioned.push(...this._readerAnnotationHintTargets(ui, pages, viewport));
      if (!positioned.length) {
        this._closeReaderLinkHints(state);
        this._showStatus(state, zh ? '当前窗格没有可见链接或标注' : 'No visible links or annotations');
        return;
      }
      positioned.sort((a, b) => a.rects[0].top - b.rects[0].top || a.rects[0].left - b.rects[0].left);
      const labels = this._flashLabels(positioned.length, new Set());
      for (const [i, item] of positioned.entries()) {
        const rect = item.rects[0];
        const badge = this._createHintBadge(ui.doc, labels[i], null, 0, rect);
        badge.target = item.target;
        badge.el.setAttribute('data-zv-link-hint', '');
        if (item.target.annotationKey) {
          badge.el.setAttribute('data-zv-annotation-hint', '');
          badge.el.style.background = 'var(--zv-theme-accent, #2563eb)';
          badge.el.style.color = 'var(--zv-theme-surface, #fff)';
          badge.el.style.borderColor = 'var(--zv-theme-border, #1d4ed8)';
          badge.prefixEl.style.color = 'var(--zv-theme-control, #bfdbfe)';
          badge.restEl.style.color = 'var(--zv-theme-surface, #fff)';
        } else if (this._readerLinkHasPreview(item.target)) {
          badge.restEl.textContent += ' ›';
        }
        ui.badges.push(badge);
      }
      this._layoutHintBadges(ui.doc, ui.badges, false);
      this._showStatus(state, zh ? '输入标签（蓝色：标注） · Esc 取消'
        : 'Type a label (blue: annotation) · Esc cancels');
      ui.statusTimer = state._statusTimer;
    } catch (e) {
      if (state._readerLinkHints !== ui) return;
      this._closeReaderLinkHints(state);
      Zotero.debug('[ZoteroVim] open link hints: ' + e);
      this._showStatus(state, zh ? '无法读取链接或标注' : 'Could not read links or annotations');
    }
  },

  _readerLinkHintOwnsKey(state, key, pdfWin) {
    const ui = state._readerLinkHints;
    return ui && (!pdfWin || ui.pdfWin === pdfWin)
      && (/^[a-z]$/i.test(key) || ['escape', 'backspace', 'enter', 'return'].includes(key)
        || (ui.linkPreview?.choices.length > 1
          && (key === ' ' || this._readerLinkPreviewMove(key) !== 0)));
  },

  _readerLinkPreviewMove(key) {
    if (['ctrl+j', 'ctrl+\n', 'arrowdown'].includes(key)) return 1;
    if (['ctrl+k', 'ctrl+\v', 'arrowup'].includes(key)) return -1;
    return 0;
  },

  _readerLinkHasPreview(target) {
    return !!(target.references || target.url || target.text);
  },

  _readerLinkSourceVisible(ui, target) {
    const visible = this._flashViewport(ui.pdfWin);
    const rects = target.source ? this._readerLinkRects(ui, target.source, visible)
      : this._readerTextLinkRects(ui, target, visible);
    return rects.length > 0;
  },

  _onReaderLinkHintKeyDown(event, state, pdfWin) {
    const ui = state._readerLinkHints;
    if (!ui) return false;
    if (ui.pdfWin !== pdfWin || !this._readerLinkHintsCurrent(state, ui)
        || this._isEditableNode(this._realEventTarget?.(event) || event.target)) {
      this._closeReaderLinkHints(state);
      return false;
    }
    if (event.isComposing || event.keyCode === 229) return false;
    const key = this._keyString(event);
    if (!key) return false;
    if (!this._readerLinkHintOwnsKey(state, key, pdfWin)) {
      this._closeReaderLinkHints(state);
      return false;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const preview = ui.linkPreview;
    if (key === 'escape') {
      if (event.repeat) return true;
      if (preview?.marked.size) {
        preview.marked.clear();
        preview.message = '';
        preview.copying = false;
        ui.prefix = '';
        this._refreshReaderLinkChoices(ui, preview.choices);
      } else {
        this._closeReaderLinkHints(state);
      }
      return true;
    }
    const choices = preview?.choices || ui.badges;
    const direction = preview && this._readerLinkPreviewMove(key);
    if (preview && !event.repeat) preview.message = '';
    if (key === 'backspace') {
      if (ui.prefix) {
        ui.prefix = ui.prefix.slice(0, -1);
        if (preview) preview.selected = null;
      } else if (preview?.copying) {
        preview.copying = false;
      } else if (preview) {
        preview.el.remove();
        ui.linkPreview = null;
        this._refreshReaderLinkChoices(ui, ui.badges);
        return true;
      }
    } else if (direction) {
      const visible = choices.filter(choice => !choice.el.hidden);
      const index = visible.indexOf(preview.selected);
      const next = index < 0 ? (direction > 0 ? 0 : visible.length - 1)
        : Math.max(0, Math.min(index + direction, visible.length - 1));
      preview.selected = visible[next] || null;
      preview.selected?.el.scrollIntoView(Components.utils.cloneInto({ block: 'nearest' }, ui.pdfWin));
    } else if (preview && key === ' ' && !event.repeat) {
      const selected = preview.selected || choices.find(choice => !choice.el.hidden);
      if (selected) {
        preview.selected = selected;
        if (preview.marked.has(selected)) preview.marked.delete(selected);
        else preview.marked.add(selected);
        preview.copying = false;
        ui.prefix = '';
      }
    } else if (preview && !preview.copying && !event.repeat && (key === 'enter' || key === 'return')) {
      const selected = choices.length === 1 ? choices[0] : preview.selected;
      if (selected) void this._followReaderLinkHint(state, ui, selected.target);
      if (state._readerLinkHints !== ui) return true;
    } else if (preview && !event.repeat && !ui.prefix && key.toLowerCase() === 'y') {
      if (preview.marked.size) {
        this._copyReaderLinkChoices(state, ui, choices.filter(choice => preview.marked.has(choice)));
      } else if (choices.length === 1 || preview.copying) {
        this._copyReaderLinkChoices(state, ui, choices);
      } else {
        preview.copying = true;
      }
      if (state._readerLinkHints !== ui) return true;
    } else if (!event.repeat && /^[a-z]$/i.test(key)) {
      const next = ui.prefix + this._hintKey(key);
      const exact = choices.find(choice => choice.label === next);
      if (exact) {
        if (preview?.copying) {
          this._copyReaderLinkChoices(state, ui, [exact]);
          if (state._readerLinkHints === ui) this._refreshReaderLinkChoices(ui, choices);
        } else if (!preview && this._readerLinkHasPreview(exact.target)) {
          this._openReaderLinkPreview(state, ui, exact.target);
        } else {
          void this._followReaderLinkHint(state, ui, exact.target);
        }
        return true;
      }
      ui.prefix = choices.some(choice => choice.label.startsWith(next)) ? next : '';
      if (preview) preview.selected = null;
    }
    this._refreshReaderLinkChoices(ui, choices);
    return true;
  },

  _refreshReaderLinkChoices(ui, choices) {
    const preview = ui.linkPreview;
    for (const choice of choices) {
      choice.el.hidden = !choice.label.startsWith(ui.prefix);
      choice.prefixEl.textContent = ui.prefix;
      choice.restEl.textContent = choice.label.slice(ui.prefix.length)
        + (!preview && this._readerLinkHasPreview(choice.target) ? ' ›' : '');
      if (preview) {
        choice.el.style.background = preview.selected === choice ? 'var(--zv-theme-control, #313244)' : '';
        choice.el.style.boxShadow = preview.marked.has(choice) ? 'inset 3px 0 var(--zv-theme-success, #a6e3a1)' : '';
      }
    }
    if (preview) this._updateReaderLinkPreviewFooter(ui);
  },

  /** Preview a URL or reference without leaving the current reading position. */
  _openReaderLinkPreview(state, ui, target) {
    if (!this._readerLinkHintsCurrent(state, ui)) return;
    try {
      if (!this._readerLinkSourceVisible(ui, target)) {
        this._closeReaderLinkHints(state);
        return;
      }
      const { doc, zh } = ui;
      const el = doc.createElement('div');
      const titleText = target.url ? (zh ? '链接' : 'Link') : (zh ? '参考文献' : 'References');
      el.setAttribute('data-zv-link-preview', '');
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', titleText);
      el.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:100001;'
        + 'width:min(540px,calc(100vw - 28px));box-sizing:border-box;'
        + 'padding:10px;border:1px solid var(--zv-theme-border, #585b70);border-radius:8px;background:var(--zv-theme-surface, #1e1e2e);'
        + 'color:var(--zv-theme-text, #cdd6f4);box-shadow:0 3px 16px #0006;font:13px/1.45 sans-serif;pointer-events:none;';
      const title = doc.createElement('div');
      title.textContent = titleText;
      title.style.cssText = 'font-weight:bold;margin-bottom:6px;';
      const list = doc.createElement('div');
      list.style.cssText = 'max-height:40vh;overflow:auto;color-scheme:dark;'
        + 'scrollbar-width:thin;scrollbar-color:var(--zv-theme-border, #585b70) transparent;';
      const entries = target.references?.map(ref => ({ text: ref.text,
        target: { source: target.source, position: ref.position } }))
        || [{ text: target.text || target.url, target }];
      // Reserve the copy key's initial letter so yy cannot collide with a label.
      const labels = entries.length > 1
        ? this._flashLabels(entries.length, new Set([this._hintKey('y')])) : [''];
      const choices = entries.map((entry, i) => {
        const row = doc.createElement('div');
        row.style.cssText = 'padding:5px;border-radius:4px;overflow-wrap:anywhere;';
        const badge = doc.createElement('kbd');
        badge.style.cssText = 'color:var(--zv-theme-hint-text, #f9e2af);font-weight:bold;margin-right:8px;';
        const prefixEl = doc.createElement('span');
        prefixEl.style.opacity = '0.48';
        const restEl = doc.createElement('span');
        restEl.textContent = labels[i];
        badge.appendChild(prefixEl);
        badge.appendChild(restEl);
        const text = doc.createElement('span');
        const page = entry.target.position?.pageIndex + 1;
        text.textContent = entry.text || (zh ? '第 ' + page + ' 页' : 'p. ' + page);
        if (labels[i]) row.appendChild(badge);
        row.appendChild(text);
        list.appendChild(row);
        return { ...entry, label: labels[i], el: row, prefixEl, restEl };
      });
      const footer = doc.createElement('div');
      footer.setAttribute('aria-live', 'polite');
      footer.style.cssText = 'margin-top:6px;color:var(--zv-theme-muted, #a6adc8);font-size:11px;';
      el.appendChild(title);
      el.appendChild(list);
      el.appendChild(footer);
      doc.body.appendChild(el);
      ui.prefix = '';
      ui.linkPreview = { el, choices, footer, target, selected: null, marked: new Set() };
      this._updateReaderLinkPreviewFooter(ui);
      for (const badge of ui.badges) badge.el.hidden = true;
    } catch (e) {
      this._closeReaderLinkHints(state);
      Zotero.debug('[ZoteroVim] open link preview: ' + e);
    }
  },

  _updateReaderLinkPreviewFooter(ui) {
    const { zh, linkPreview: preview } = ui;
    const count = preview.marked.size;
    let help;
    if (preview.choices.length === 1) {
      help = zh ? 'Enter 打开 · y 复制' : 'Enter open · y copy';
    } else if (count) {
      help = zh ? `Ctrl+j/k 移动 · 空格切换标记 · y 复制已标记（${count} 条）`
        : `Ctrl+j/k move · Space toggle mark · y copy marked (${count})`;
    } else if (preview.copying) {
      help = zh ? '输入标签复制一条 · y 复制全部 · Ctrl+j/k 移动'
        : 'Type a label to copy one · y copy all · Ctrl+j/k move';
    } else {
      help = zh ? '标签或 Ctrl+j/k + Enter 跳转 · y + 标签复制一条 · yy 复制全部 · 空格标记'
        : 'Label or Ctrl+j/k + Enter jump · y + label copy one · yy copy all · Space mark';
    }
    const escape = count ? (zh ? 'Esc 清除标记' : 'Esc clear marks')
      : (zh ? 'Esc 关闭' : 'Esc close');
    preview.footer.textContent = (preview.message ? preview.message + ' · ' : '')
      + help + (zh ? ' · Backspace 返回 · ' : ' · Backspace back · ') + escape;
  },

  _copyReaderLinkChoices(state, ui, choices) {
    const { linkPreview: preview, zh } = ui;
    if (!this._readerLinkSourceVisible(ui, preview.target)) {
      this._closeReaderLinkHints(state);
      return;
    }
    ui.prefix = '';
    preview.copying = false;
    const texts = choices.map(choice => choice.text).filter(Boolean);
    if (!texts.length) {
      preview.message = zh ? '没有可复制的文字' : 'No text to copy';
      return;
    }
    try {
      Components.classes['@mozilla.org/widget/clipboardhelper;1']
        .getService(Components.interfaces.nsIClipboardHelper).copyString(texts.join('\n'));
      preview.message = zh ? '已复制 ' + texts.length + ' 条' : 'Copied ' + texts.length;
    } catch (e) {
      Zotero.debug('[ZoteroVim] copy link preview: ' + e);
      preview.message = zh ? '复制失败' : 'Copy failed';
    }
  },

  _closeReaderLinkHints(state, pdfWin = null) {
    const ui = state._readerLinkHints;
    if (!ui || (pdfWin && ui.pdfWin !== pdfWin)) return;
    state._readerLinkHints = null;
    if (ui.statusTimer && ui.statusTimer === state._statusTimer) {
      clearTimeout(ui.statusTimer);
      state._statusTimer = null;
      state._statusActive = false;
      this._updateIndicator(state);
    }
    try { ui.linkPreview?.el.remove(); } catch (_) {}
    for (const badge of ui.badges) {
      try { badge.el.remove(); } catch (_) {}
    }
  },

  async _followReaderLinkHint(state, ui, target) {
    if (!this._readerLinkHintsCurrent(state, ui)) return;
    this._closeReaderLinkHints(state);
    const { reader, view, pdfWin } = ui;
    const request = {};
    state._readerJumpRequest = request;
    const current = () => state._readerJumpRequest === request && !pdfWin.closed
      && pdfWin.PDFViewerApplication?.pdfDocument === ui.pdfDoc
      && [reader._internalReader?._primaryView, reader._internalReader?._secondaryView].includes(view)
      && ui.tabID === ui.win?.Zotero_Tabs?.selectedID;
    try {
      if (target.annotationKey) {
        // Recheck the item and its visibility: it may have been edited or deleted
        // while hints were open. Use the same selection path as [a / ]a.
        const annotation = this._readerHintAnnotations(ui)
          .find(item => item.key === target.annotationKey);
        const visible = this._flashViewport(pdfWin);
        const pages = new Set(this._readerVisibleLinkPages(ui, visible));
        if (!this._readerAnnotationHintRects(ui, annotation, visible, pages).length) return;
        this._clearReaderJumpCue(state, pdfWin);
        if (this._navigateToAnnotationKey(state, reader, annotation, pdfWin)) {
          state.lastAnnotationKey = annotation.key;
          state._readerAnnotationJumpWin = pdfWin;
        }
        return;
      }
      if (!this._readerLinkSourceVisible(ui, target)) return;
      if (target.url) {
        if (typeof view._onOpenLink === 'function') await view._onOpenLink(target.url);
        else Zotero.launchURL(target.url);
        return;
      }
      this._clearReaderJumpCue(state, pdfWin);
      if (target.position) {
        const outer = reader._iframeWindow;
        await view.navigate(Components.utils.cloneInto({ position: target.position }, outer),
          Components.utils.cloneInto({ behavior: 'instant' }, outer));
        if (!current()) return;
        const { pageIndex, rects } = target.position;
        const page = ui.viewer.getPageView?.(pageIndex);
        this._showReaderJumpCue(state, pdfWin, page, rects.reduce(this._readerUnionRects));
      } else {
        const linkService = pdfWin.PDFViewerApplication.pdfLinkService;
        const dest = typeof target.dest === 'string'
          ? target.dest : Components.utils.cloneInto(target.dest, pdfWin);
        await this._recordReaderHistoryPoint(reader, state, pdfWin, linkService.goToDestination(dest));
        if (!current()) return;
        const position = await this._readerOutlineHeadingPosition({ dest: target.dest }, ui.pdfDoc);
        if (!current() || !Number.isInteger(position.pageIndex)) return;
        const page = ui.viewer.getPageView?.(position.pageIndex);
        const region = this._readerJumpAnchorRect(page, position);
        if (region) this._showReaderJumpCue(state, pdfWin, page, region);
      }
      if (current()) state.lastAnnotationKey = null;
    } catch (e) {
      Zotero.debug('[ZoteroVim] follow PDF link: ' + e);
      if (current()) this._showStatus(state, ui.zh ? '无法打开链接或标注'
        : 'Could not open link or annotation');
    }
  },

  // ── Reader geometry/text helpers used by visible-link hints ───────────────
  // Adapted from upstream zoteroVimReader.js / zoteroVimFlash.js; kept here
  // so the link module stays self-contained in this tree.
  /** Use safe first letters and fixed-length labels, so none prefixes another. */
  _flashLabels(count, continuations, alphabet = this._hintAlphabet()) {
    const first = [...alphabet].filter(letter => !continuations.has(letter));
    if (!first.length) return [];
    let suffixCapacity = 1;
    while (first.length * suffixCapacity < count) suffixCapacity *= alphabet.length;
    return Array.from({ length: count }, (_, index) => {
      let label = first[Math.floor(index / suffixCapacity)];
      let remainder = index % suffixCapacity;
      for (let place = suffixCapacity / alphabet.length; place >= 1; place /= alphabet.length) {
        label += alphabet[Math.floor(remainder / place)];
        remainder %= place;
      }
      return label;
    });
  },

  _flashViewport(pdfWin) {
    const container = this._getScrollContainer(pdfWin);
    const rect = container?.getBoundingClientRect?.();
    return { left: Math.max(0, rect?.left ?? 0), top: Math.max(0, rect?.top ?? 0),
      right: Math.min(pdfWin.innerWidth, rect?.right ?? pdfWin.innerWidth),
      bottom: Math.min(pdfWin.innerHeight, rect?.bottom ?? pdfWin.innerHeight) };
  },

  _flashRectVisible(rect, viewport) {
    return rect.width > 0 && rect.height > 0 && rect.right > viewport.left
      && rect.left < viewport.right && rect.bottom > viewport.top && rect.top < viewport.bottom;
  },

  _readerUnionRects(a, b) {
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  },

  _readerJumpViewportRect(viewport, rect) {
    // PDF.js runs in the reader iframe and cannot read a privileged array.
    const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1]);
    const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3]);
    return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
  },

  _readerJumpAnchorRect(page, position) {
    const box = page?.viewport?.viewBox;
    if (box?.length !== 4) return null;
    const left = Number.isFinite(position.left) ? position.left : box[0] + 20;
    const top = Number.isFinite(position.top) ? position.top - 8 : box[3] - 18;
    const x = Math.max(box[0] + 8, Math.min(left, box[2] - 30));
    const y = Math.max(box[1] + 23, Math.min(top, box[3] - 8));
    return [x, y - 13, Math.min(x + 120, box[2] - 8), y];
  },

  /** A brief, non-interactive outline follows the PDF page in its own pane. */
  _showReaderJumpCue(state, pdfWin, page, region) {
    const repeated = state._readerJumpCues?.get(pdfWin)?.node === page?.div;
    this._clearReaderJumpCue(state, pdfWin);
    const viewport = page?.viewport;
    const node = page?.div;
    if (!node || !viewport || !(viewport.width > 0) || !(viewport.height > 0)) return;
    try {
      const [left, top, right, bottom] = this._readerJumpViewportRect(viewport, region);
      if (![left, top, right, bottom].every(Number.isFinite)) return;
      // A pseudo-element survives PDF.js replacing the page's rendered layers.
      if (repeated) void node.offsetWidth;
      const inset = [
        top / viewport.height, 1 - right / viewport.width,
        1 - bottom / viewport.height, left / viewport.width,
      ].map(ratio => (ratio * 100) + '%').join(' ');
      node.style.setProperty('--zv-jump-cue-inset', inset);
      node.setAttribute('data-zv-jump-cue', '');
      const hints = state._readerJumpCues || (state._readerJumpCues = new Map());
      const timer = setTimeout(() => this._clearReaderJumpCue(state, pdfWin), 1450);
      hints.set(pdfWin, { node, timer });
    } catch (e) {
      Zotero.debug('[ZoteroVim] show reader jump cue: ' + e);
    }
  },

  _clearReaderJumpCue(state, pdfWin) {
    const hint = state._readerJumpCues?.get(pdfWin);
    if (!hint) return;
    state._readerJumpCues.delete(pdfWin);
    clearTimeout(hint.timer);
    try {
      hint.node?.removeAttribute('data-zv-jump-cue');
      hint.node?.style.removeProperty('--zv-jump-cue-inset');
    } catch (_) {} // The pane may already have torn down its PDF document.
  },

  async _readerPdfPage(pdfDoc, pageIndex) {
    const page = await pdfDoc.getPage(pageIndex + 1);
    return typeof page?.getTextContent === 'function' ? page
      : Components.utils.waiveXrays?.(page) || page;
  },

  async _readerOutlineHeadingPosition(entry, pdfDoc) {
    const position = { pageIndex: Number.isInteger(entry.pageIndex) && entry.pageIndex >= 0
      ? entry.pageIndex : null, left: null, top: null };
    try {
      let dest = entry.dest;
      if (!dest && entry.url) {
        const info = await this._resolveReaderOutlineUrlInfo(entry.url, pdfDoc);
        if (position.pageIndex === null) position.pageIndex = info.pageIndex;
        dest = info.dest;
      }
      if (typeof dest === 'string' && typeof pdfDoc?.getDestination === 'function') {
        dest = await pdfDoc.getDestination(dest);
      }
      if (position.pageIndex === null) {
        position.pageIndex = await this._resolveReaderOutlinePageIndex(entry, dest, pdfDoc);
      }
      if (!Array.isArray(dest)) return position;
      const mode = dest[1]?.name;
      const left = mode === 'XYZ' || mode === 'FitR' ? dest[2] : null;
      const top = mode === 'XYZ' ? dest[3]
        : mode === 'FitH' || mode === 'FitBH' ? dest[2] : mode === 'FitR' ? dest[5] : null;
      if (Number.isFinite(left)) position.left = left;
      if (Number.isFinite(top)) position.top = top;
    } catch (_) {} // Broken destinations retain any usable page metadata.
    return position;
  },

  _readerPageTextLayout(layer, bounds) {
    const win = layer.ownerDocument?.defaultView;
    const Observer = win?.MutationObserver;
    const rotation = layer.getAttribute?.('data-main-rotation');
    let layout = this._readerPageTextLayouts.get(layer);
    const size = [bounds.width, bounds.height, rotation].join(':');
    if (layout && layout.size === size && !layout.dirty && !layout.observer.takeRecords().length) {
      return layout;
    }
    layout?.observer.disconnect();

    const selector = layer.nodeType === 1 ? 'span' : '.textLayer span';
    const items = [];
    let precedingSpace = null;
    for (const [domIndex, span] of Array.from(layer.querySelectorAll(selector)).entries()) {
      const node = span.firstChild;
      if (node?.nodeType !== 3 || !node.data) continue;
      if (/^[\p{White_Space}\u200B\uFEFF]+$/u.test(node.data)) {
        precedingSpace = items.at(-1)?.domIndex ?? null;
        continue;
      }
      const wordBreakBefore = precedingSpace;
      precedingSpace = null;
      const r = span.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) continue;
      items.push({ span, node, domIndex, wordBreakBefore, rect: { left: r.left - bounds.left,
        right: r.right - bounds.left, top: r.top - bounds.top, bottom: r.bottom - bounds.top,
        width: r.width, height: r.height } });
    }
    layout = { size, lines: this._readerPageTextLines(items, bounds.width) };
    if (Observer) {
      const observer = new Observer(() => { layout.dirty = true; });
      observer.observe(layer, Components.utils.cloneInto({
        subtree: true, childList: true, characterData: true,
      }, win));
      layout.observer = observer;
      this._readerPageTextLayouts.set(layer, layout);
    }
    return layout;
  },

  _readerPageTextLayouts: new WeakMap(),

  /** Group by baseline first, then detect recurring gaps between chunks on this page. */
  _readerPageTextLines(items, pageWidth) {
    if (!items.length) return [];
    const heights = items.map(it => it.rect.height).sort((a, b) => a - b);
    const unit = heights[Math.floor(heights.length / 2)] || items[0].rect.height;
    const tolerance = unit * 0.45;
    const center = it => (it.rect.top + it.rect.bottom) / 2;
    const rows = [];
    const sideText = [];
    const sorted = [...items].sort((a, b) => center(a) - center(b)
      || a.rect.left - b.rect.left || a.domIndex - b.domIndex);
    for (const item of sorted) {
      const { width, height } = item.rect;
      // Rotated margin text can overlap dozens of baselines. Keep it available
      // after the page's horizontal text without joining it to a body line.
      if (height >= unit * 3 && height >= width * 2) {
        sideText.push(item);
        continue;
      }
      const row = rows.at(-1);
      if (row && center(item) - row.midY <= tolerance) row.spans.push(item);
      else rows.push({ midY: center(item), spans: [item] });
    }
    for (const row of rows) {
      row.spans.sort((a, b) => a.rect.left - b.rect.left || a.domIndex - b.domIndex);
      row.chunks = [];
      for (const it of row.spans) {
        const last = row.chunks.at(-1);
        if (last && it.rect.left - last.right <= unit * 1.25) {
          last.right = Math.max(last.right, it.rect.right);
        } else row.chunks.push({ left: it.rect.left, right: it.rect.right, y: row.midY });
      }
    }

    const chunks = rows.flatMap(row => row.chunks);
    const width = pageWidth || (Math.max(...chunks.map(r => r.right))
      - Math.min(...chunks.map(r => r.left)));
    const columns = this._readerPageColumns(chunks, width, unit);
    const lines = [];
    let block = 0;
    for (const row of rows) {
      const byColumn = new Map();
      const spanning = columns.some(edge => row.chunks.some(chunk =>
        chunk.left <= edge - unit * 2 && chunk.right >= edge + unit * 2));
      for (const it of row.spans) {
        const x = (it.rect.left + it.rect.right) / 2;
        const colIdx = spanning ? -1 : columns.filter(edge => x >= edge).length;
        if (!byColumn.has(colIdx)) byColumn.set(colIdx, []);
        byColumn.get(colIdx).push(it);
      }
      if (spanning) block++;
      for (const [colIdx, spans] of byColumn) {
        lines.push({ colIdx, block, midY: row.midY, spans,
          top: Math.min(...spans.map(it => it.rect.top)),
          bottom: Math.max(...spans.map(it => it.rect.bottom)) });
      }
      if (spanning) block++;
    }
    for (const it of sideText) {
      lines.push({ colIdx: -1, block: ++block, midY: center(it), spans: [it],
        top: it.rect.top, bottom: it.rect.bottom, vertical: true });
    }

    // Preserve the source sequence, including publisher-chosen figure and footnote
    // placement. A geometric line can occur in more than one native fragment.
    const lineByItem = new Map();
    for (const line of lines) {
      for (const item of line.spans) lineByItem.set(item, line);
    }
    const native = [];
    for (const item of items) {
      const line = lineByItem.get(item);
      const previous = native.at(-1);
      if (previous?.geometry === line) previous.spans.push(item);
      else native.push({ ...line, geometry: line, spans: [item] });
    }
    return this._repairReaderColumnInterleaving(native, unit);
  },

  /** Reorder local column runs only when repeated returns prove row-major source order. */
  _repairReaderColumnInterleaving(lines, unit) {
    const runs = [];
    for (const [index, line] of lines.entries()) {
      const last = runs.at(-1);
      if (last?.block === line.block && last.col === line.colIdx && line.colIdx >= 0) {
        last.end = index + 1;
      } else runs.push({ start: index, end: index + 1, block: line.block, col: line.colIdx });
    }

    const broad = line => {
      const spans = line.geometry.spans;
      return Math.max(...spans.map(it => it.rect.right)) - Math.min(...spans.map(it => it.rect.left))
        >= unit * 4;
    };
    const repairs = [];
    for (let i = 1; i + 1 < runs.length; i++) {
      const [left, across, right] = [runs[i - 1], runs[i], runs[i + 1]];
      if (left.col < 0 || across.col < 0 || left.col !== right.col
          || left.block !== across.block || left.block !== right.block) continue;
      const a = lines[left.end - 1], b = lines[right.start];
      const before = a.midY, after = b.midY;
      if (after - before < unit * 0.45 || after - before > unit * 4 || !broad(a) || !broad(b)) continue;
      const crossing = lines.slice(across.start, across.end);
      if (!crossing.some(broad)) continue;
      const other = crossing.map(line => line.midY);
      const tolerance = unit * 3;
      if (Math.min(...other) < before - tolerance || Math.max(...other) > after + tolerance) {
        continue;
      }
      const previous = repairs.at(-1);
      if (previous && across.start < previous.end) {
        previous.end = right.start + 1;
        previous.returns++;
      } else {
        repairs.push({ start: left.end - 1, end: right.start + 1, returns: 1 });
      }
    }
    const ordered = lines.slice();
    for (const { start, end, returns } of repairs) {
      if (returns < 2) continue;
      const local = lines.slice(start, end).sort((a, b) => a.colIdx - b.colIdx);
      ordered.splice(start, end - start, ...local);
    }
    return ordered;
  },

  /** A gutter must separate real text on several rows, not just short indents or a sparse figure. */
  _readerPageColumns(chunks, width, unit) {
    const eligible = chunks.filter(chunk => chunk.right - chunk.left <= width * 0.6);
    const split = (parts, depth = 0) => {
      if (parts.length < 6) return [];
      const changes = new Map();
      for (const { left, right } of parts) {
        changes.set(left, (changes.get(left) || 0) + 1);
        changes.set(right, (changes.get(right) || 0) - 1);
      }
      const edges = [...changes].filter(([, delta]) => delta).sort(([a], [b]) => a - b);
      const lo = edges[0][0], hi = edges.at(-1)[0];
      if (hi - lo < unit * 9) return [];

      // Sweep the actual text edges. Binning them can reject the same gutter
      // at a different zoom when one narrow valley straddles a bucket boundary.
      const bands = [];
      let count = 0, max = 0;
      for (let i = 0; i < edges.length - 1; i++) {
        const [left, delta] = edges[i];
        count += delta;
        max = Math.max(max, count);
        bands.push({ left, right: edges[i + 1][0], count });
      }

      let best = null;
      for (const [i, band] of bands.entries()) {
        const { count } = band;
        const gap = band.right - band.left;
        const x = (band.left + band.right) / 2;
        if (x < lo + (hi - lo) * 0.15 || x > lo + (hi - lo) * 0.85
            || gap < unit * 0.75 || count > max * 0.25
            || bands[i - 1]?.count < count || bands[i + 1]?.count < count) continue;
        const leftRows = new Set(parts.filter(p => p.right <= x).map(p => p.y));
        const rightRows = new Set(parts.filter(p => p.left >= x).map(p => p.y));
        if (leftRows.size < 3 || rightRows.size < 3) continue;
        const upper = Math.max(Math.min(...leftRows), Math.min(...rightRows));
        const lower = Math.min(Math.max(...leftRows), Math.max(...rightRows));
        const support = [...leftRows].filter(y => rightRows.has(y)).length;
        // Columns with different line spacing can still share a gutter. A few
        // crossing title or caption lines are compatible with two sustained tracks.
        if (support < 3 && (lower - upper < unit * 2
            || count > Math.min(leftRows.size, rightRows.size) * 0.15)) continue;
        if (!best || count < best.count || (count === best.count
            && (support > best.support || (support === best.support && gap > best.gap)))) {
          best = { x, count, support, gap };
        }
      }
      if (!best) return [];
      const { x } = best;
      if (depth) return [x];
      return [...split(parts.filter(p => p.right <= x), depth + 1), x,
        ...split(parts.filter(p => p.left >= x), depth + 1)];
    };
    return split(eligible);
  },

  _pdfTextHasGap(prev, next) {
    if (!prev || !next) return false;
    const height = Math.min(prev.height, next.height);
    if (!(height > 0)) return false;
    const overlap = Math.min(prev.bottom, next.bottom) - Math.max(prev.top, next.top);
    return overlap < height * 0.35 || next.left - prev.right > Math.max(2, height * 0.25)
      || next.left < prev.left - Math.max(2, height * 0.3);
  },


});
