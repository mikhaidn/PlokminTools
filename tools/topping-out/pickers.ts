/** What somebody who plays on this very screen chooses: whom to be, and where the buttons are. */
import { h } from '../../src/shared/dom.ts';
import { LAYOUT_IDS, LAYOUTS, TALL, type LayoutId } from './layouts.ts';
import { FIGHTER_NAMES, FIGHTERS, type FighterKind } from './rules.ts';

function mount<T extends string>(box: HTMLElement, name: string, all: readonly T[], label: (value: T) => (Node | string)[], pick: (value: T) => void): (value: T) => void {
  const inputs = all.map((value) => {
    const input = h('input', { type: 'radio', name, value });
    input.addEventListener('change', () => pick(value));
    box.append(h('label', {}, input, ...label(value)));
    return input;
  });
  return (value) => inputs.forEach((input) => (input.checked = input.value === value));
}

export const mountFighters = (box: HTMLElement, pick: (kind: FighterKind) => void, about = (kind: FighterKind) => FIGHTER_NAMES[kind].about) =>
  mount(box, 'fighter', FIGHTERS, (kind) => [h('span', { className: 'fighter-about' }, h('strong', {}, FIGHTER_NAMES[kind].name), h('span', { className: 'muted' }, about(kind)))], pick);

/** Half a phone's width for each thumb, in the measure of layouts.ts. */
const HALF = 4.4;
const COLORS: Partial<Record<string, string>> = { hit: 'var(--to-warn)', shield: 'var(--player-2)', grab: 'var(--player-1)', heavy: 'var(--player-1)', jump: 'var(--player-3)' };
function picture(id: LayoutId): string {
  const keys = LAYOUTS[id].keys.map(({ button, x, y, w, h: tall, side, round }) => {
    const left = side ? x - w / 2 : 2 * HALF - x - w / 2;
    return `<rect x="${left}" y="${TALL + 0.2 - y - tall / 2}" width="${w}" height="${tall}" rx="${round ? w / 2 : 0.35}" fill="${COLORS[button] ?? 'var(--to-hat)'}"/>`;
  });
  return `<svg viewBox="0 0 ${2 * HALF} ${TALL + 0.3}" aria-hidden="true"><circle cx="2" cy="${TALL + 0.2 - 2.2}" r="1.15" fill="none" stroke="var(--to-hat)" stroke-width="0.14" opacity="0.7"/><circle cx="2" cy="${TALL + 0.2 - 2.2}" r="0.55" fill="var(--to-hat)" opacity="0.7"/>${keys.join('')}</svg>`;
}
export const mountLayouts = (box: HTMLElement, pick: (id: LayoutId) => void) =>
  mount(box, 'layout', LAYOUT_IDS, (id) => {
    const view = h('span', { className: 'stage-view layout-view', title: LAYOUTS[id].about });
    view.innerHTML = picture(id);
    return [view, LAYOUTS[id].name];
  }, pick);
