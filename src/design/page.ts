import './index.css';
import './page.css';
import { $, h, toast } from '../shared/dom.ts';
import { installPalette } from '../shared/palette.ts';
import { registerServiceWorker } from '../shared/pwa.ts';
import { getTheme, setTheme, type Theme } from '../shared/theme.ts';
import tokensCss from './tokens.css?raw';
import { parseTokens, type Token } from './tokens-parse.ts';

const tokens = parseTokens(tokensCss);
const of = (group: Token['group']) => tokens.filter((t) => t.group === group);

function copyable(t: Token, ...children: (Node | string)[]): HTMLButtonElement {
  return h(
    'button',
    {
      className: 'ds-token',
      type: 'button',
      title: `Copy var(--${t.name})`,
      onclick: () => {
        void navigator.clipboard?.writeText(`var(--${t.name})`);
        toast(`Copied var(--${t.name})`);
      },
    },
    ...children,
  );
}

const live = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

function renderColors(): void {
  $('#color-grid').replaceChildren(
    ...of('color').map((t) =>
      copyable(
        t,
        h('span', { className: 'ds-chip', style: `background: var(--${t.name})` }),
        h('span', { className: 'ds-name' }, `--${t.name}`),
        h('span', { className: 'ds-value faint' }, live(t.name)),
      ),
    ),
  );
}

$('#type-scale').replaceChildren(
  ...of('text').map((t) => copyable(t, h('span', { style: `font-size: var(--${t.name})` }, 'The quick brown fox'), h('span', { className: 'ds-value faint' }, `--${t.name} · ${t.value}`))),
  ...of('font').map((t) => copyable(t, h('span', { style: `font-family: var(--${t.name})` }, `--${t.name}: Aa Bb 0123`))),
);

$('#space-scale').replaceChildren(
  ...of('space').map((t) => copyable(t, h('span', { className: 'ds-bar', style: `width: var(--${t.name})` }), h('span', { className: 'ds-value faint' }, `--${t.name} · ${t.value}`))),
);

$('#shape-row').replaceChildren(
  ...of('radius').map((t) => copyable(t, h('span', { className: 'ds-box', style: `border-radius: var(--${t.name})` }), h('span', { className: 'ds-value faint' }, `--${t.name}`))),
  ...of('shadow').map((t) => copyable(t, h('span', { className: 'ds-box', style: `box-shadow: var(--${t.name})` }), h('span', { className: 'ds-value faint' }, `--${t.name}`))),
);

// Theme: same site-wide setting as the `theme` command.
const theme = $<HTMLSelectElement>('#theme');
theme.value = getTheme();
theme.addEventListener('change', () => setTheme(theme.value as Theme));
window.addEventListener('themechange', () => {
  theme.value = getTheme();
  renderColors(); // computed values change with the theme
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderColors);

$('#toast-demo').addEventListener('click', () => toast('Saved · toasts are role="status"'));

renderColors();
installPalette();
registerServiceWorker();
