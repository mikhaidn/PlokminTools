/**
 * Overlay mode's margin cards: one per note on a page, each an editable paragraph of the PDF's
 * notes buffer, plus "+ Note". DOM only; what a card's text does is up to `save` (main.ts).
 */
import { h } from '../../src/shared/dom.ts';
import { describePlace, type Note } from '../../src/shared/notes/model.ts';

/** Saves a card: `id` undefined = a new note. Resolves to the note's id (null once it's deleted). */
export type SaveCard = (page: number, id: string | undefined, text: string) => Promise<string | null>;

const SAVE_DELAY = 400;

function grow(input: HTMLTextAreaElement): void {
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;
}

/** One note as an editable card (a new one when `note` is null). */
export function noteCard(page: number, note: Note | null, save: SaveCard): HTMLElement {
  const input = h('textarea', {
    className: 'input margin-input',
    rows: 1,
    value: note?.body ?? '',
    placeholder: 'Note on this page…',
    ariaLabel: `Note on page ${page}`,
    title: 'Edits go straight into this PDF’s notes · empty it to delete',
  });
  const place = h('span', {}, note ? describePlace(note) : `p. ${page}`);
  const status = h('span', { className: 'margin-status' });
  const el = h('div', { className: 'margin-card', dataset: note ? { note: note.id } : {} }, h('div', { className: 'margin-card-head text-xs faint' }, place, status), input);

  // Saves run one after another, so a new card is created once and then edited.
  let chain = Promise.resolve();
  let timer = 0;
  const flush = (allowEmpty: boolean) => {
    clearTimeout(timer);
    const text = input.value;
    chain = chain.then(async () => {
      const id = el.dataset.note;
      if (!text.trim() && (!allowEmpty || !id)) return;
      status.textContent = 'Saving…';
      try {
        const saved = await save(page, id, text);
        if (saved) el.dataset.note = saved;
        else delete el.dataset.note;
        status.textContent = '';
      } catch (err) {
        status.textContent = (err as Error).message;
      }
    });
    return chain;
  };
  input.addEventListener('input', () => {
    grow(input);
    clearTimeout(timer);
    timer = window.setTimeout(() => void flush(false), SAVE_DELAY);
  });
  input.addEventListener('blur', () => {
    void flush(true).then(() => {
      if (!input.value.trim() && document.activeElement !== input) el.remove();
    });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') input.blur();
  });
  requestAnimationFrame(() => grow(input));
  return el;
}

/**
 * Fills a page's margin with its notes. A margin you're typing in is left alone (moving the card
 * would blur it); it catches up on the next render.
 */
export function renderMargin(margin: HTMLElement, page: number, notes: readonly Note[], save: SaveCard): void {
  if (margin.contains(document.activeElement)) return;
  const existing = new Map<string, HTMLElement>();
  const drafts: HTMLElement[] = [];
  for (const el of margin.querySelectorAll<HTMLElement>('.margin-card')) {
    if (el.dataset.note) existing.set(el.dataset.note, el);
    else drafts.push(el);
  }
  const cards = notes.map((n) => {
    const el = existing.get(n.id);
    if (!el) return noteCard(page, n, save);
    existing.delete(n.id);
    const input = el.querySelector('textarea')!;
    if (input.value !== n.body) {
      input.value = n.body;
      grow(input);
    }
    return el;
  });
  const add = h('button', { className: 'btn btn-ghost btn-sm margin-add', type: 'button', title: `Add a note on page ${page} (n)`, dataset: { cmd: `note p.${page}` } }, '+ Note');
  margin.replaceChildren(...cards, ...drafts, add);
}

/** Adds an empty card to a page's margin and focuses it. */
export function addDraft(margin: HTMLElement, page: number, save: SaveCard): void {
  const draft = noteCard(page, null, save);
  const add = margin.querySelector('.margin-add');
  if (add) add.before(draft);
  else margin.append(draft);
  // After the palette (if that's where this came from) has closed and handed focus back.
  setTimeout(() => draft.querySelector('textarea')!.focus());
}
