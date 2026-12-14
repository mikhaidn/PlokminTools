import { RenderingCancelledException, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import { h } from '../../src/shared/dom.ts';

/**
 * A lazily rendered page. Creates a placeholder sized by aspect ratio; renders into a canvas
 * when `render()` is called (driven by an IntersectionObserver in the owner).
 */
export class PageView {
  readonly el: HTMLDivElement;
  private canvas: HTMLCanvasElement | null = null;
  private task: RenderTask | null = null;
  private renderedWidth = 0;
  private generation = 0;
  aspect: number;

  constructor(
    private pdf: PDFDocumentProxy,
    readonly pageNumber: number,
    aspect: number,
    className = 'page',
  ) {
    this.aspect = aspect;
    this.el = h('div', { className, dataset: { page: String(pageNumber) } });
    this.el.style.aspectRatio = String(aspect);
  }

  /** Renders at the element's current CSS width. No-op if already rendered at that width. */
  async render(): Promise<void> {
    const cssWidth = this.el.clientWidth;
    if (!cssWidth || Math.abs(cssWidth - this.renderedWidth) < 1) return;
    this.task?.cancel();
    const gen = ++this.generation;

    const page = await this.pdf.getPage(this.pageNumber);
    if (gen !== this.generation) return; // superseded by a newer render/release
    const base = page.getViewport({ scale: 1 });
    this.aspect = base.width / base.height;
    this.el.style.aspectRatio = String(this.aspect);

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr });
    const canvas = h('canvas', { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
    const task = page.render({ canvas, viewport });
    this.task = task;
    try {
      await task.promise;
    } catch (err) {
      if (err instanceof RenderingCancelledException) return;
      throw err;
    } finally {
      if (this.task === task) this.task = null;
    }
    this.canvas?.remove();
    this.canvas = canvas;
    this.el.append(canvas);
    this.el.classList.add('is-rendered');
    this.renderedWidth = cssWidth;
  }

  /** Mark stale (e.g. after zoom) so the next render() redraws. Keeps the old bitmap meanwhile. */
  invalidate(): void {
    this.renderedWidth = 0;
  }

  /** Free canvas memory for far-offscreen pages. */
  release(): void {
    this.generation++;
    this.task?.cancel();
    this.canvas?.remove();
    this.canvas = null;
    this.renderedWidth = 0;
    this.el.classList.remove('is-rendered');
  }
}

/** Observes PageViews inside a scroll root and renders the ones near the viewport. */
export class LazyRenderer {
  private io: IntersectionObserver;
  private views = new Map<Element, PageView>();
  private visible = new Set<PageView>();

  constructor(root: HTMLElement, margin = '800px') {
    this.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = this.views.get(e.target);
          if (!v) continue;
          if (e.isIntersecting) {
            this.visible.add(v);
            void v.render();
          } else {
            this.visible.delete(v);
            v.release();
          }
        }
      },
      { root, rootMargin: margin },
    );
  }

  observe(view: PageView): void {
    this.views.set(view.el, view);
    this.io.observe(view.el);
  }

  /** Re-render everything currently near the viewport (after zoom/resize). */
  refresh(): void {
    for (const v of this.visible) {
      v.invalidate();
      void v.render();
    }
  }

  disconnect(): void {
    this.io.disconnect();
    for (const v of this.views.values()) v.release();
    this.views.clear();
    this.visible.clear();
  }
}
