import { h } from '../../src/shared/dom.ts';
import { describePages } from './pages.ts';
import { MAX_COLS, pageGap, pageWidth } from './layout.ts';
import { LazyRenderer, PageView } from './page-view.ts';
import type { LoadedDoc } from './pdf.ts';
import type { PaneSnapshot } from './session.ts';
import { anchorAt, labelFor, scrollTopFor, stepAnchor, type Anchor, type PageBox } from './viewport.ts';

export interface PaneCallbacks {
  onFocus(pane: Pane): void;
  /** Zoom, pages-per-row or scroll position changed (used to persist the session). */
  onChange?(pane: Pane): void;
}

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

/** One scrollable view of a subset of a document's pages. Zoom is relative to "fit width". */
export class Pane {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private zoomLabel: HTMLButtonElement;
  private colsButton: HTMLButtonElement;
  private positionLabel: HTMLElement;
  private numberLabel: HTMLElement;
  private views: PageView[] = [];
  /** Beside each page: where its notes go in Overlay mode. */
  private margins = new Map<number, HTMLElement>();
  private overlay = false;
  /** Skim mode replaces the pages with an outline of the notes (see skim.ts). */
  private skim: { el: HTMLElement; destroy(): void } | null = null;
  private renderer: LazyRenderer;
  private resizeObs: ResizeObserver;
  private zoom = 1;
  private cols = 1;
  /** What the pane is looking at. Layout changes re-pin to it; only user scrolling moves it. */
  private anchor: Anchor;
  /** scrollTop we set ourselves, so the resulting scroll event doesn't move the anchor. */
  private pinnedTop = -1;

  constructor(
    readonly doc: LoadedDoc,
    readonly pages: readonly number[],
    aspect: number,
    private cb: PaneCallbacks,
    opts: { popout?: boolean } = {},
  ) {
    const title = h('div', { className: 'pane-title', title: doc.name }, h('strong', {}, doc.name), h('span', { className: 'muted' }, describePages(pages, doc.pdf.numPages)));
    this.positionLabel = h('span', { className: 'pane-pos text-xs faint' });
    this.numberLabel = h('span', { className: 'badge pane-num' });
    // Buttons run commands (data-cmd); installPalette targets them at this pane.
    const btn = (label: string, aria: string, cmd: string, extra = '') =>
      h('button', { className: `btn btn-ghost btn-sm ${extra}`, type: 'button', ariaLabel: aria, title: aria, dataset: { cmd } }, label);
    this.zoomLabel = btn('100%', 'Reset zoom to fit width', 'zoom fit', 'pane-zoom');
    this.colsButton = btn('▦ 1', 'Pages per row (click to cycle)', 'page-cols next', 'pane-cols');

    const header = h(
      'div',
      { className: 'pane-header' },
      this.numberLabel,
      title,
      h('span', { className: 'spacer' }),
      this.positionLabel,
      this.colsButton,
      btn('−', 'Zoom out', 'zoom out', 'btn-icon'),
      this.zoomLabel,
      btn('+', 'Zoom in', 'zoom in', 'btn-icon'),
      opts.popout ? '' : btn('↗', 'Pop out into a new window', 'popout', 'btn-icon'),
      opts.popout ? '' : btn('✕', 'Close pane', 'close', 'btn-icon'),
    );

    this.body = h('div', { className: 'pane-body', tabIndex: 0 });
    this.el = h('section', { className: 'pane', ariaLabel: `${doc.name} ${describePages(pages, doc.pdf.numPages)}` }, header, this.body);
    this.el.addEventListener('pointerdown', () => cb.onFocus(this));
    this.el.addEventListener('focusin', () => cb.onFocus(this));

    this.renderer = new LazyRenderer(this.body);
    for (const p of pages) {
      const view = new PageView(doc.pdf, p, aspect);
      view.el.append(h('span', { className: 'page-label' }, String(p)));
      this.views.push(view);
      const margin = h('aside', { className: 'page-margin', ariaLabel: `Notes on page ${p}`, dataset: { page: String(p) } });
      this.margins.set(p, margin);
      this.body.append(h('div', { className: 'page-slot' }, view.el, margin));
      this.renderer.observe(view);
    }

    // Pinch / ctrl+wheel zoom scoped to this pane.
    this.body.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.01));
      },
      { passive: false },
    );

    this.anchor = { page: pages[0]!, offset: 0 };
    let raf = 0;
    this.body.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (Math.abs(this.body.scrollTop - this.pinnedTop) >= 1) this.anchor = anchorAt(this.boxes(), this.body.scrollTop, this.inset()) ?? this.anchor;
        this.pinnedTop = -1;
        this.updatePosition();
        cb.onChange?.(this);
      });
    });

    // Pane resizes change the page width; pages change height once rendered (real aspect
    // ratio replaces the placeholder's). Either way, keep the anchor where it was.
    let resizeTimer = 0;
    this.resizeObs = new ResizeObserver((entries) => {
      if (entries.some((e) => e.target === this.body)) {
        this.applyWidth();
        clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => this.renderer.refresh(), 150);
      }
      this.pin();
    });
    this.resizeObs.observe(this.body);
    for (const v of this.views) this.resizeObs.observe(v.el);
    for (const m of this.margins.values()) this.resizeObs.observe(m);
    this.applyWidth();
    this.updatePosition();
  }

  get zoomLevel(): number {
    return this.zoom;
  }

  setZoom(z: number): void {
    const next = Math.min(4, Math.max(0.25, z));
    if (next === this.zoom) return;
    // Vertically, stay on the anchor; horizontally, keep the same centre.
    const x = (this.body.scrollLeft + this.body.clientWidth / 2) / Math.max(1, this.body.scrollWidth);
    this.zoom = next;
    this.applyWidth();
    this.pin();
    this.body.scrollLeft = x * this.body.scrollWidth - this.body.clientWidth / 2;
    this.renderer.refresh();
    this.cb.onChange?.(this);
  }

  /** The page at the top of the pane. */
  get page(): number {
    return this.anchor.page;
  }

  get isOverlay(): boolean {
    return this.overlay;
  }

  /** Overlay mode: notes in a margin beside each page (pages shrink to make room). */
  setOverlay(on: boolean): void {
    if (on === this.overlay) return;
    this.overlay = on;
    this.el.classList.toggle('is-overlay', on);
    this.applyWidth();
    this.pin();
    this.renderer.refresh();
  }

  get isSkim(): boolean {
    return !!this.skim;
  }

  /** Shows `view` instead of the pages (null = back to the pages, where you were). */
  setSkim(view: { el: HTMLElement; destroy(): void } | null): void {
    this.skim?.destroy();
    this.skim?.el.remove();
    this.skim = view;
    this.body.hidden = !!view;
    this.el.classList.toggle('is-skim', !!view);
    if (view) this.el.append(view.el);
    else this.pin();
  }

  /** The margin beside `page` (filled by the viewer in Overlay mode). */
  margin(page: number): HTMLElement | null {
    return this.margins.get(page) ?? null;
  }

  get pageCols(): number {
    return this.cols;
  }

  /** Pages per row inside this pane. */
  setPageCols(n: number): void {
    const next = Math.min(MAX_COLS, Math.max(1, Math.round(n)));
    if (next === this.cols) return;
    this.cols = next;
    this.colsButton.textContent = `▦ ${next}`;
    this.applyWidth();
    this.pin();
    this.renderer.refresh();
    this.cb.onChange?.(this);
  }

  stepZoom(dir: 1 | -1): void {
    const next = dir > 0 ? ZOOM_STEPS.find((s) => s > this.zoom + 0.001) : [...ZOOM_STEPS].reverse().find((s) => s < this.zoom - 0.001);
    this.setZoom(next ?? this.zoom);
  }

  snapshot(): PaneSnapshot {
    const { page, offset } = this.anchor;
    return { hash: this.doc.hash, pages: [...this.pages], zoom: this.zoom, pageCols: this.cols, page, offset };
  }

  /** Re-applies a saved view (after the pane is in the DOM and laid out). */
  restoreView(s: Pick<PaneSnapshot, 'zoom' | 'pageCols' | 'page' | 'offset'>): void {
    if (this.pages.includes(s.page)) this.anchor = { page: s.page, offset: s.offset };
    this.setPageCols(s.pageCols);
    this.setZoom(s.zoom);
    this.pin();
  }

  /** Puts `page` (or the row it's in) at the top of the pane. False if the pane doesn't show it. */
  scrollToPage(page: number): boolean {
    if (!this.pages.includes(page)) return false;
    this.anchor = { page, offset: 0 };
    this.pin();
    this.cb.onChange?.(this);
    return true;
  }

  /** Position in the pane grid (1-based): what `@2 zoom fit` and `focus 2` refer to. */
  setNumber(n: number): void {
    this.numberLabel.textContent = String(n);
    this.numberLabel.title = `Pane ${n} · @${n} <command> targets it`;
  }

  /** Scrolls to the next or previous row of pages. False at either end. */
  step(dir: 1 | -1): boolean {
    const next = stepAnchor(this.boxes(), this.anchor, dir);
    if (!next) return false;
    this.anchor = next;
    this.pin();
    this.cb.onChange?.(this);
    return true;
  }

  /** "p. 5" or "pp. 5–8": what's at the top of the pane. */
  get positionText(): string {
    return labelFor(this.boxes(), this.body.scrollTop, this.inset());
  }

  setActive(active: boolean): void {
    this.el.classList.toggle('is-active', active);
  }

  destroy(): void {
    this.skim?.destroy();
    this.resizeObs.disconnect();
    this.renderer.disconnect();
    this.el.remove();
  }

  private applyWidth(): void {
    const style = getComputedStyle(this.body);
    const gap = pageGap(this.cols);
    const margin = this.overlay ? (parseFloat(getComputedStyle(this.el).getPropertyValue('--margin-w')) || 0) + gap : 0;
    const inner = this.body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - margin * this.cols;
    this.body.style.setProperty('--page-gap', `${gap}px`);
    this.body.style.setProperty('--page-w', `${pageWidth(inner, this.cols, gap, this.zoom)}px`);
    this.zoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  private boxes(): PageBox[] {
    return this.views.map((v) => ({ page: v.pageNumber, top: v.el.offsetTop, height: v.el.offsetHeight }));
  }

  /** The reference line sits below the top padding, so a page flush under it has offset 0. */
  private inset(): number {
    return parseFloat(getComputedStyle(this.body).paddingTop) || 0;
  }

  /** Scrolls so the anchor is back at the reference line. */
  private pin(): void {
    if (!this.body.isConnected) return;
    const top = scrollTopFor(this.boxes(), this.anchor, this.inset());
    if (top === null) return;
    if (Math.abs(this.body.scrollTop - top) >= 1) {
      this.body.scrollTop = top;
      this.pinnedTop = this.body.scrollTop; // may be clamped if the content is short
    }
    this.updatePosition();
  }

  private updatePosition(): void {
    const label = labelFor(this.boxes(), this.body.scrollTop, this.inset());
    const i = this.pages.indexOf(this.anchor.page);
    this.positionLabel.textContent = label && this.pages.length > 1 ? `${label} · ${i + 1}/${this.pages.length}` : label;
  }
}
