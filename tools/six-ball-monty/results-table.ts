/** The table with the results, the same on the big screen and on every phone. */
import { h } from '../../src/shared/dom.ts';
import { columnsFor, type Result } from './results.ts';

/** `mine` is which player this page belongs to. */
export function showResults(el: HTMLTableElement, results: readonly Result[], mine: number | null, inLobby = false): void {
  el.hidden = !results.length;
  const columns = columnsFor(results, inLobby);
  el.replaceChildren(
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Last game'), ...columns.map(({ name, about }) => h('th', { scope: 'col', title: about }, name)))),
    h('tbody', {}, ...results.map((r) => {
      const row = h('tr', { dataset: { side: r.player === null ? 'monty' : String(r.player + 1) } }, h('th', { scope: 'row' }, r.name), ...columns.map(({ of }) => h('td', { dataset: { of } }, String(r[of]))));
      row.toggleAttribute('data-mine', r.player !== null && r.player === mine);
      return row;
    })),
  );
}
