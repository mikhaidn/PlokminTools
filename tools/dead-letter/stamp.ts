/** Everybody is a postage stamp in their own colour. It gets a postmark when something happens to them. */
import type { Seat } from '../../src/motion/seats.ts';
import { h } from '../../src/shared/dom.ts';

/** Eight people of the time, by what they wear: two hats and a bun are enough to tell them apart. */
const WEARS: readonly string[] = [
  '<path d="M18 19h28v4H18zM23 3h18v17H23z"/>',
  '<path d="M17 27C15 10 26 6 32 6s17 4 15 21l-5-7H22z"/><circle cx="32" cy="5" r="5"/>',
  '<path d="M17 21h30v4H17zM22 21c0-9 4-13 10-13s10 4 10 13z"/>',
  '<path d="M13 21c10-5 28-5 38 0l-3 4H16zM24 19c0-7 3-9 8-9s8 2 8 9z"/><path d="M42 12c4-8 9-8 11-5-3 1-6 4-8 9z"/>',
  '<path d="M19 24c-2-9 4-15 13-15s15 6 13 15c-3-6-5-7-13-7s-10 1-13 7z"/><path d="M24 35c3-3 6-2 8 0 2-2 5-3 8 0-2 4-6 3-8 1-2 2-6 3-8-1z" class="cut"/>',
  '<path d="M16 42C10 20 20 8 32 8s22 12 16 34l-6-3c3-10 2-17-3-20H25c-5 3-6 10-3 20z"/>',
  '<path d="M18 22c1-8 7-13 14-13s13 5 14 13l6 3H18z"/>',
  '<path d="M18 22 32 15l14 7zM32 4l6 6-6 7-6-7z"/><path d="M19 21h26v4H19z"/>',
];

export interface StampParts {
  el: HTMLElement;
  name: HTMLElement;
  note: HTMLElement;
  mark: HTMLElement;
}
export function stampParts(seat: Seat, tag: 'li' | 'button'): StampParts {
  const picture = h('span', { className: 'stamp-picture', ariaHidden: 'true' });
  picture.innerHTML = `<svg viewBox="0 0 64 64"><g fill="currentColor"><circle cx="32" cy="28" r="12"/><path d="M10 64c1-15 9-21 22-21s21 6 22 21z"/>${WEARS[seat % WEARS.length]}</g></svg>`;
  const name = h('span', { className: 'stamp-name' });
  const note = h('span', { className: 'stamp-note' });
  const mark = h('span', { className: 'stamp-mark' });
  const el = h(tag, { className: 'stamp', dataset: { player: String(seat + 1) } }, h('span', { className: 'stamp-face' }, picture, name), mark, note);
  if (el instanceof HTMLButtonElement) el.type = 'button';
  return { el, name, note, mark };
}
/** Says it only when it is news, so an animation that is running isn't started over. */
export function say(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
