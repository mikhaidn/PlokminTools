/**
 * Skim mode: a pane shows its PDF's notes as an outline instead of the pages. Span notes are
 * chapter headings, pages with notes are rows (a small page beside its cards), and pages without
 * notes collapse into one line. Everything links back to the page (`goto`), and cards stay editable.
 */
import { h } from '../../src/shared/dom.ts';
import { skimOutline, type Note } from '../../src/shared/notes/model.ts';
import { noteCard, type SaveCard } from './margin.ts';
import { LazyRenderer, PageView } from './page-view.ts';
import type { LoadedDoc } from './pdf.ts';

const range = (from: number, to: number) => (from === to ? `p. ${from}` : `pp. ${from}–${to}`);

export function skimView(doc: LoadedDoc, pages: readonly number[], byPage: ReadonlyMap<number, readonly Note[]>, aspect: number, save: SaveCard): { el: HTMLElement; destroy(): void } {
  const el = h('div', { className: 'pane-skim', tabIndex: 0, ariaLabel: `Notes on ${doc.name}` });
  const renderer = new LazyRenderer(el, '400px');
  const items = skimOutline(byPage, pages);
  const goto = (page: number, label: string, child: Node | string, className: string) =>
    h('button', { className, type: 'button', title: `Open ${label}`, ariaLabel: `Open ${label}`, dataset: { cmd: `goto ${page}` } }, child);

  if (items.every((i) => i.kind === 'gap')) {
    el.append(h('p', { className: 'skim-empty muted' }, 'No notes on this PDF yet. Press n to add one on the page you’re on, or note pp.3-9 <title> for a chapter.'));
  }
  for (const item of items) {
    if (item.kind === 'gap') {
      el.append(goto(item.from, range(item.from, item.to), `${range(item.from, item.to)} · no notes`, 'btn btn-ghost btn-sm skim-gap'));
    } else if (item.kind === 'chapter') {
      const card = noteCard(item.from, item.note, save);
      card.classList.add('is-chapter');
      el.append(h('section', { className: 'skim-chapter' }, goto(item.from, range(item.from, item.to), range(item.from, item.to), 'btn btn-ghost btn-sm skim-range'), card));
    } else {
      const view = new PageView(doc.pdf, item.page, aspect);
      renderer.observe(view);
      el.append(
        h(
          'div',
          { className: 'skim-page' },
          goto(item.page, `page ${item.page}`, h('span', { className: 'skim-thumb' }, view.el, h('span', { className: 'thumb-num' }, String(item.page))), 'skim-thumb-btn'),
          h('div', { className: 'skim-notes' }, ...item.notes.map((n) => noteCard(item.page, n, save))),
        ),
      );
    }
  }
  return { el, destroy: () => renderer.disconnect() };
}
