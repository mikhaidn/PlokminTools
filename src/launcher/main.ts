import '../design/index.css';
import { $, h } from '../shared/dom.ts';
import { installPalette } from '../shared/palette.ts';
import { registerServiceWorker } from '../shared/pwa.ts';
import { toolHref, tools, type Tool } from '../tools.ts';
import { filterTools, moveIndex } from './filter.ts';

const search = $<HTMLInputElement>('#search');
const listEl = $<HTMLUListElement>('#tool-list');
const noResults = $('#no-results');

let visible: Tool[] = [];
let active = 0;

function render(): void {
  visible = filterTools(tools, search.value);
  active = visible.length ? Math.min(active, visible.length - 1) : -1;
  listEl.replaceChildren(
    ...visible.map((tool, i) => {
      const planned = tool.status === 'planned';
      return h(
        'li',
        {
          className: `list-item${planned ? ' is-disabled' : ''}`,
          role: 'option',
          id: `tool-${tool.slug}`,
          ariaSelected: String(i === active),
        },
        h(
          'a',
          { className: 'list-link', href: toolHref(tool.slug), tabIndex: -1 },
          h('span', { className: 'list-icon', ariaHidden: 'true' }, tool.icon),
          h(
            'span',
            { className: 'list-body' },
            h('span', { className: 'list-title' }, tool.name),
            h('span', { className: 'list-desc' }, tool.description),
          ),
          tool.status === 'stable' ? '' : h('span', { className: `badge${tool.status === 'beta' ? ' badge-accent' : ''}` }, tool.status),
        ),
      );
    }),
  );
  listEl.hidden = visible.length === 0;
  noResults.hidden = visible.length > 0;
  setActive(active);
}

/** Updates the highlight in place (no re-render, so hover never swaps the element under a click). */
function setActive(i: number): void {
  active = i;
  [...listEl.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === active)));
  const li = listEl.children[active];
  search.setAttribute('aria-activedescendant', li?.id ?? '');
  li?.scrollIntoView({ block: 'nearest' });
}

search.addEventListener('input', () => {
  active = 0;
  render();
});

document.addEventListener('keydown', (e) => {
  if ((e.target as Element).closest('dialog')) return; // keys typed in the command palette
  if (e.key === '/' && document.activeElement !== search) {
    e.preventDefault();
    search.focus();
    search.select();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    setActive(moveIndex(active, e.key === 'ArrowDown' ? 1 : -1, visible.length));
  } else if (e.key === 'Enter' && active >= 0) {
    const tool = visible[active]!;
    if (tool.status !== 'planned') location.href = toolHref(tool.slug);
  }
});

listEl.addEventListener('mousemove', (e) => {
  const li = (e.target as Element).closest('li');
  const i = li ? [...listEl.children].indexOf(li) : -1;
  if (i >= 0 && i !== active) setActive(i);
});

render();
installPalette();
registerServiceWorker(() => !search.value && !document.querySelector('dialog[open]'));
