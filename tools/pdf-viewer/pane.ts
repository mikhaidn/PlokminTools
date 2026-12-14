import { h } from '../../src/shared/dom.ts';
import { describePages } from './pages.ts';
import { MAX_COLS, pageGap, pageWidth } from './layout.ts';
import { LazyRenderer, PageView } from './page-view.ts';
import type { LoadedDoc } from './pdf.ts';
import type { PaneSnapshot } from './session.ts';

export interface PaneCallbacks {
  onFocus(pane: Pane): void;
  /** Zoom, pages-per-row or scroll position changed (used to persist the session). */
  onChange?(pane: Pane): void;
  onClose(pane: Pane): void;
  onPopout(pane: Pane): void;
}

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

/** One scrollable view of a subset of a document's pages. Zoom is relative to "fit width". */
export class Pane {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private zoomLabel: HTMLButtonElement;
  private colsButton: HTMLButtonElement;
  private positionLabel: HTMLElement;
  private views: PageView[] = [];
  private renderer: LazyRenderer;
  private resizeObs: ResizeObserver;
  private zoom = 1;
  private cols = 1;

  constructor(
    readonly doc: LoadedDoc,
    readonly pages: readonly number[],
    aspect: number,
    private cb: PaneCallbacks,
    opts: { popout?: boolean } = {},
  ) {
    const title = h('div', { className: 'pane-title', title: doc.name }, h('strong', {}, doc.name), h('span', { className: 'muted' }, describePages(pages, doc.pdf.numPages)));
    this.positionLabel = h('span', { className: 'pane-pos text-xs faint' });
    const btn = (label: string, aria: string, onclick: () => void, extra = '') =>
      h('button', { className: `btn btn-ghost btn-sm ${extra}`, type: 'button', ariaLabel: aria, title: aria, onclick }, label);
    this.zoomLabel = btn('100%', 'Reset zoom to fit width', () => this.setZoom(1), 'pane-zoom');
    this.colsButton = btn('▦ 1', 'Pages per row (click to cycle)', () => this.setPageCols((this.cols % 4) + 1), 'pane-cols');

    const header = h(
      'div',
      { className: 'pane-header' },
      title,
      h('span', { className: 'spacer' }),
      this.positionLabel,
      this.colsButton,
      btn('−', 'Zoom out', () => this.stepZoom(-1), 'btn-icon'),
      this.zoomLabel,
      btn('+', 'Zoom in', () => this.stepZoom(1), 'btn-icon'),
      opts.popout ? '' : btn('↗', 'Pop out into a new window', () => cb.onPopout(this), 'btn-icon'),
      opts.popout ? '' : btn('✕', 'Close pane', () => cb.onClose(this), 'btn-icon'),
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
      this.body.append(view.el);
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

    let raf = 0;
    this.body.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        this.updatePosition();
        cb.onChange?.(this);
      });
    });

    let resizeTimer = 0;
    this.resizeObs = new ResizeObserver(() => {
      this.applyWidth();
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => this.renderer.refresh(), 150);
    });
    this.resizeObs.observe(this.body);
    this.applyWidth();
    this.updatePosition();
  }

  get zoomLevel(): number {
    return this.zoom;
  }

  setZoom(z: number): void {
    const next = Math.min(4, Math.max(0.25, z));
    if (next === this.zoom) return;
    // Keep the same relative scroll position across the zoom.
    const ratio = this.body.scrollTop / Math.max(1, this.body.scrollHeight);
    this.zoom = next;
    this.applyWidth();
    this.body.scrollTop = ratio * this.body.scrollHeight;
    this.renderer.refresh();
    this.cb.onChange?.(this);
  }

  get pageCols(): number {
    return this.cols;
  }

  /** Pages per row inside this pane. */
  setPageCols(n: number): void {
    const next = Math.min(MAX_COLS, Math.max(1, Math.round(n)));
    if (next === this.cols) return;
    const anchor = this.currentPage();
    this.cols = next;
    this.colsButton.textContent = `▦ ${next}`;
    this.applyWidth();
    if (anchor) this.scrollToPage(anchor);
    this.renderer.refresh();
    this.cb.onChange?.(this);
  }

  stepZoom(dir: 1 | -1): void {
    const next = dir > 0 ? ZOOM_STEPS.find((s) => s > this.zoom + 0.001) : [...ZOOM_STEPS].reverse().find((s) => s < this.zoom - 0.001);
    this.setZoom(next ?? this.zoom);
  }

  snapshot(): PaneSnapshot {
    return { hash: this.doc.hash, pages: [...this.pages], zoom: this.zoom, pageCols: this.cols, page: this.currentPage() ?? this.pages[0]! };
  }

  /** Re-applies a saved view (after the pane is in the DOM and laid out). */
  restoreView(s: Pick<PaneSnapshot, 'zoom' | 'pageCols' | 'page'>): void {
    this.setPageCols(s.pageCols);
    this.setZoom(s.zoom);
    if (s.page !== this.pages[0]) this.scrollToPage(s.page);
  }

  scrollToPage(page: number): boolean {
    const view = this.views.find((v) => v.pageNumber === page);
    view?.el.scrollIntoView({ block: 'start' });
    return !!view;
  }

  setActive(active: boolean): void {
    this.el.classList.toggle('is-active', active);
  }

  destroy(): void {
    this.resizeObs.disconnect();
    this.renderer.disconnect();
    this.el.remove();
  }

  private applyWidth(): void {
    const style = getComputedStyle(this.body);
    const inner = this.body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const gap = pageGap(this.cols);
    this.body.style.setProperty('--page-gap', `${gap}px`);
    this.body.style.setProperty('--page-w', `${pageWidth(inner, this.cols, gap, this.zoom)}px`);
    this.zoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  private currentPage(): number | undefined {
    const top = this.body.scrollTop + this.body.clientHeight / 3;
    return (this.views.find((v) => v.el.offsetTop + v.el.offsetHeight > top) ?? this.views.at(-1))?.pageNumber;
  }

  private updatePosition(): void {
    const page = this.currentPage();
    const current = this.views.find((v) => v.pageNumber === page);
    this.positionLabel.textContent = current ? `p. ${current.pageNumber} · ${this.views.indexOf(current) + 1}/${this.views.length}` : '';
  }
}
