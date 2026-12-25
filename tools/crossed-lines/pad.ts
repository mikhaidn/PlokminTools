/**
 * One player's page: read what you were given, then write or draw. It fills whatever element it
 * gets and reports through `tell`, so it works on a phone of your own and on one that goes around.
 */
import type { Command } from '../../src/shared/commands.ts';
import { handheld } from '../../src/motion/touch.ts';
import { change, isBlank, type Ink } from '../../src/drawing/ink.ts';
import { fit, paint } from '../../src/drawing/paint.ts';
import { mountSheet } from '../../src/drawing/sheet.ts';
import { h } from '../../src/shared/dom.ts';
import { makeRoomForKeyboard } from '../../src/shared/keyboard.ts';
import { LONGEST_WORDS } from './game.ts';
import { clock, list, TASKS } from './text.ts';
import type { FromPhone, InkFor, Task } from './wire.ts';

/** How long after the last key the words are sent, in case the phone goes before they're finished. */
const TYPING_MS = 300;
const HURRY_MS = 10_000;

export interface Pad {
  show(task: Task): void;
  ink(piece: InkFor): void;
  /** Says everything again, to a screen that may have missed some of it. */
  again(): void;
  /** Between turns. */
  hide(): void;
  commands: Command[];
}

export function mountPad(root: HTMLElement, tell: (msg: FromPhone) => boolean): Pad {
  let task: Task | null = null;
  let ends: number | null = null;
  /** The drawing to guess. */
  let given: Ink = [];
  /** Nothing written here yet. */
  let untouched = true;
  /** The box's words are chosen, not the ones in the text box. */
  let taken = false;
  const drawing = () => task?.kind === 'draw' && !task.done;
  const sheet = mountSheet(drawing, (piece) => task !== null && tell({ k: 'ink', turn: task.turn, ...piece }));

  // ---------- Elements ----------

  const from = h('span', { className: 'slip-from' });
  const time = h('span', { className: 'slip-time', role: 'timer' });
  const title = h('h1', { className: 'slip-title' });
  const words = h('p', { className: 'hand slip-words' });
  const picture = h('canvas', { className: 'paper', role: 'img', ariaLabel: 'The drawing to guess' });
  const box = h('textarea', { className: 'hand slip-box', maxLength: LONGEST_WORDS, rows: 2, ariaLabel: 'Your words', enterKeyHint: 'send', autocomplete: 'off' });
  const offer = h('span', { className: 'hand' });
  const card = h('button', { className: 'offer', type: 'button', dataset: { cmd: 'take' } }, h('span', { className: 'offer-from' }, 'Or take this from the box'), offer);
  const button = (label: string, cmd: string, className = 'btn') => h('button', { className, type: 'button', dataset: { cmd } }, label);
  const send = button('Pass it on', 'send', 'btn btn-primary');
  const waiting = h('p', { role: 'status' });
  const parts = {
    words,
    picture: h('div', { className: 'paper-room' }, picture),
    write: h('div', { className: 'write' }, box, card),
    sheet: sheet.room,
    pots: sheet.pots,
    foot: h('div', { className: 'foot' }, sheet.nibs, send),
    sent: h('div', { className: 'sent' }, h('h1', {}, 'Passed on'), waiting, button('Change it', 'change')),
  };
  const slip = h('div', { className: 'pad' }, h('div', { className: 'slip-head' }, from, time), title, parts.words, parts.picture, parts.write, parts.sheet, parts.pots, parts.foot, parts.sent);
  slip.hidden = true;
  root.append(slip);
  fit(picture, () => paint(picture, given));

  function layout(): void {
    if (!task) return;
    const { kind, done } = task;
    slip.dataset.kind = kind;
    parts.words.hidden = done || kind !== 'draw';
    parts.picture.hidden = done || kind !== 'guess';
    parts.write.hidden = done || kind === 'draw';
    parts.sheet.hidden = done || kind !== 'draw';
    parts.pots.hidden = parts.sheet.hidden;
    parts.foot.hidden = done;
    sheet.nibs.hidden = kind !== 'draw';
    parts.sent.hidden = !done;
    title.hidden = done;
    card.hidden = kind !== 'write';
    card.ariaPressed = String(taken);
    parts.write.toggleAttribute('data-taken', taken);
    waiting.textContent = task.waiting.length ? `Waiting for ${list(task.waiting)}` : '';
  }

  // ---------- Writing ----------

  let typing: ReturnType<typeof setTimeout> | undefined;
  const chosen = () => (task && taken ? task.offer : box.value);
  const say = () => {
    clearTimeout(typing);
    if (task && task.kind !== 'draw') tell({ k: 'words', turn: task.turn, text: chosen() });
  };
  box.addEventListener('input', () => {
    untouched = false;
    if (taken) {
      taken = false;
      layout();
    }
    clearTimeout(typing);
    typing = setTimeout(say, TYPING_MS);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    send.click();
  });

  makeRoomForKeyboard(root, box);

  // ---------- Clock ----------

  setInterval(() => {
    if (!task || ends === null) return;
    const left = ends - performance.now();
    time.textContent = clock(left);
    time.classList.toggle('is-short', left < HURRY_MS);
    // Hand in the line that is still under the finger.
    if (left <= 0) sheet.lift();
  }, 200);

  return {
    show(next) {
      const fresh = next.turn !== task?.turn;
      task = next;
      ends = next.left === null ? null : performance.now() + next.left;
      slip.hidden = false;
      if (fresh) {
        clearTimeout(typing);
        given = [];
        untouched = true;
        taken = next.offer !== '' && next.mine === next.offer;
        box.value = taken ? '' : next.mine;
        box.placeholder = TASKS[next.kind].hint;
        offer.textContent = next.offer;
        from.textContent = [next.from ? `From ${next.from}` : next.kind === 'write' ? 'A new line' : 'From the box', `${next.step + 1} of ${next.steps}`].join(' · ');
        time.textContent = '';
        title.textContent = TASKS[next.kind].title;
        words.textContent = next.words;
        paint(picture, given);
        sheet.fresh();
      }
      layout();
      // On a phone the keyboard would cover the drawing, or the box's words, before anyone has seen them.
      if (fresh && !next.done && next.kind !== 'draw' && !handheld) box.focus();
    },
    ink({ turn, which, from, strokes }) {
      if (turn !== task?.turn) return;
      if (which === 'given') {
        given = change(given, { from, strokes });
        paint(picture, given);
      } else sheet.restore({ from, strokes });
    },
    again() {
      if (!task || task.done) return;
      if (task.kind === 'draw') sheet.again();
      else if (!untouched) say();
    },
    hide() {
      task = null;
      slip.hidden = true;
    },
    commands: [
      { id: 'send', title: 'Pass your page on', enabled: () => task !== null && !task.done, run: () => {
        if (!task) return;
        sheet.lift();
        if (task.kind === 'draw' && isBlank(sheet.ink)) throw new Error('Draw something first. Anything.');
        if (task.kind !== 'draw' && !chosen().trim()) throw new Error(task.offer ? 'Write something, or take the words from the box.' : 'Write something first. Anything.');
        say();
        if (task.kind === 'draw') sheet.sync();
        if (!tell({ k: 'done', turn: task.turn, done: true })) throw new Error('Not connected right now. Try again in a moment.');
        box.blur();
      } },
      { id: 'change', title: 'Take your page back and change it', enabled: () => !!task?.done, run: () => {
        if (task && !tell({ k: 'done', turn: task.turn, done: false })) throw new Error('Not connected right now. Try again in a moment.');
      } },
      ...sheet.commands,
      { id: 'take', title: 'Take the words from the box, or go back to your own', enabled: () => task?.kind === 'write' && !task.done, run: () => {
        taken = !taken;
        untouched = false;
        box.blur();
        layout();
        say();
      } },
    ],
  };
}
