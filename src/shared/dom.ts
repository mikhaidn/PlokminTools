/** Tiny DOM helpers so tools don't need a framework. */
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

export type Props<K extends keyof HTMLElementTagNameMap> = Omit<Partial<HTMLElementTagNameMap[K]>, 'style' | 'dataset'> & {
  dataset?: Record<string, string>;
  /** Inline CSS text, e.g. "width: var(--space-4)". */
  style?: string;
};

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {} as Props<K>, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const { dataset, style, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest);
  if (dataset) Object.assign(el.dataset, dataset);
  if (style) el.style.cssText = style;
  el.append(...children);
  return el;
}

let toastTimer: number | undefined;
export function toast(message: string, ms = 2200): void {
  let el = document.querySelector<HTMLElement>('.toast');
  if (!el) {
    el = h('div', { className: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), ms);
}

/** "⌘" on Apple platforms, "Ctrl" elsewhere — for shortcut hints. */
export const modKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

/** Shortcut label: "⌘O" on Apple platforms, "Ctrl+O" elsewhere. */
export const shortcut = (key: string) => (modKey === '⌘' ? `⌘${key}` : `Ctrl+${key}`);
