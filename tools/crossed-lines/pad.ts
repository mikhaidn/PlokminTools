/**
 * One player's page: read what you were given, then write or draw. It fills whatever element it
 * gets and reports through `tell`, so it works on a phone of your own and on one that goes around.
 */
import type { Command } from '../../src/shared/commands.ts';
import { handheld } from '../../src/motion/touch.ts';
import { h, toast } from '../../src/shared/dom.ts';
import { LONGEST_WORDS } from './game.ts';
import { change, changes, COLOURS, encode, hasRoom, isBlank, PAPER, PENS, simplify, type Ink, type Point } from './ink.ts';
import { fit, paint, paintLine } from './paint.ts';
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
  /** This player's drawing, what the screen has of it, and how it was before each change. */
  let ink: Ink = [];
  let sent: Ink = [];
  let before: Ink[] = [];
  /** Nothing done here yet, so what the screen kept from before a reload is welcome. */
  let untouched = true;
  /** The box's words are chosen, not the ones in the text box. */
  let taken = false;
  let colour = 0;
  let pen = 1;

  // ---------- Elements ----------

  const from = h('span', { className: 'slip-from' });
  const time = h('span', { className: 'slip-time', role: 'timer' });
  const title = h('h1', { className: 'slip-title' });
  const words = h('p', { className: 'hand slip-words' });
  const picture = h('canvas', { className: 'paper', role: 'img', ariaLabel: 'The drawing to guess' });
  const box = h('textarea', { className: 'hand slip-box', maxLength: LONGEST_WORDS, rows: 2, ariaLabel: 'Your words', enterKeyHint: 'send', autocomplete: 'off' });
  const sheet = h('canvas', { className: 'paper', role: 'img', ariaLabel: 'Your drawing' });
  const offer = h('span', { className: 'hand' });
  const card = h('button', { className: 'offer', type: 'button', dataset: { cmd: 'take' } }, h('span', { className: 'offer-from' }, 'Or take this from the box'), offer);
  const button = (label: string, cmd: string, className = 'btn', text = label) => h('button', { className, type: 'button', ariaLabel: label, dataset: { cmd } }, text);
  const inks = COLOURS.map((c, i) => {
    const b = button(c.name === 'eraser' ? 'Eraser' : `${c.name} pen`, `ink ${c.name}`, `btn pot${i === COLOURS.length - 1 ? ' is-eraser' : ''}`, '');
    b.style.setProperty('--ink', c.css);
    return b;
  });
  const pens = PENS.map((p) => {
    const b = button(`${p.name} line`, `pen ${p.name}`, 'btn nib', '');
    b.style.setProperty('--nib', `${Math.max(4, p.width / 2.4)}px`);
    return b;
  });
  const send = button('Pass it on', 'send', 'btn btn-primary');
  const waiting = h('p', { role: 'status' });
  const parts = {
    words,
    picture: h('div', { className: 'paper-room' }, picture),
    write: h('div', { className: 'write' }, box, card),
    sheet: h('div', { className: 'paper-room' }, sheet),
    tools: h('div', { className: 'pots' }, ...inks, button('Undo', 'undo', 'btn', '↶'), button('Clear the page', 'clear', 'btn', '✕')),
    foot: h('div', { className: 'foot' }, h('div', { className: 'nibs' }, ...pens), send),
    sent: h('div', { className: 'sent' }, h('h1', {}, 'Passed on'), waiting, button('Change it', 'change')),
  };
  const slip = h('div', { className: 'pad' }, h('div', { className: 'slip-head' }, from, time), title, parts.words, parts.picture, parts.write, parts.sheet, parts.tools, parts.foot, parts.sent);
  slip.hidden = true;
  root.append(slip);
  fit(picture, () => paint(picture, given));
  fit(sheet, repaint);

  function layout(): void {
    if (!task) return;
    const { kind, done } = task;
    slip.dataset.kind = kind;
    parts.words.hidden = done || kind !== 'draw';
    parts.picture.hidden = done || kind !== 'guess';
    parts.write.hidden = done || kind === 'draw';
    parts.sheet.hidden = done || kind !== 'draw';
    parts.tools.hidden = parts.sheet.hidden;
    parts.foot.hidden = done;
    parts.foot.firstElementChild!.toggleAttribute('hidden', kind !== 'draw');
    parts.sent.hidden = !done;
    title.hidden = done;
    card.hidden = kind !== 'write';
    card.ariaPressed = String(taken);
    parts.write.toggleAttribute('data-taken', taken);
    inks.forEach((b, i) => (b.ariaPressed = String(i === colour)));
    pens.forEach((b, i) => (b.ariaPressed = String(i === pen)));
    waiting.textContent = task.waiting.length ? `Waiting for ${list(task.waiting)}` : '';
  }

  // ---------- Drawing ----------

  let live: { id: number; points: Point[] } | null = null;
  function repaint(): void {
    paint(sheet, ink);
    if (live) paintLine(sheet, colour, pen, live.points);
  }
  function sync(): void {
    if (!task) return;
    for (const piece of changes(sent, ink)) if (!tell({ k: 'ink', turn: task.turn, ...piece })) return;
    sent = ink;
  }
  function set(next: Ink, undoable = true): void {
    if (undoable) before.push(ink);
    ink = next;
    untouched = false;
    repaint();
    sync();
  }
  function lift(): void {
    if (!live) return;
    const p = encode(simplify(live.points));
    live = null;
    if (hasRoom(ink)) return set([...ink, { c: colour, w: pen, p }]);
    toast('This page is full');
    repaint();
  }
  /** A line that leaves the paper ends at the edge, and another starts where it comes back. */
  function to(e: PointerEvent): void {
    const { left, top, width } = sheet.getBoundingClientRect();
    const point = { x: ((e.clientX - left) / width) * PAPER, y: ((e.clientY - top) / width) * PAPER };
    const inside = point.x >= 0 && point.y >= 0 && point.x < PAPER && point.y < PAPER;
    if (!inside) return lift();
    if (live) live.points.push(point);
    else live = { id: e.pointerId, points: [point] };
    paintLine(sheet, colour, pen, live.points.slice(-2));
  }
  let finger: number | null = null;
  sheet.addEventListener('pointerdown', (e) => {
    // One finger draws; a palm that lands beside it doesn't.
    if (finger !== null || e.button !== 0) return;
    finger = e.pointerId;
    sheet.setPointerCapture(e.pointerId);
    to(e);
  });
  sheet.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [e]) to(one);
  });
  for (const end of ['pointerup', 'pointercancel'] as const) {
    sheet.addEventListener(end, (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      lift();
    });
  }
  // Otherwise a long press magnifies, and a swipe from the edge can leave the page.
  sheet.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  sheet.addEventListener('contextmenu', (e) => e.preventDefault());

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

  // iOS lays its keyboard over the page and scrolls. Make room for it instead, so the drawing and the button stay in sight.
  const view = window.visualViewport;
  view?.addEventListener('resize', () => {
    const covered = view.scale > 1 ? 0 : innerHeight - view.height;
    root.style.paddingBottom = covered > 1 ? `${covered}px` : '';
    if (document.activeElement === box) scrollTo(0, 0);
  });

  // ---------- Clock ----------

  setInterval(() => {
    if (!task || ends === null) return;
    const left = ends - performance.now();
    time.textContent = clock(left);
    time.classList.toggle('is-short', left < HURRY_MS);
    // Hand in the line that is still under the finger.
    if (left <= 0) lift();
  }, 200);

  const drawing = () => task?.kind === 'draw' && !task.done;
  const option = <T extends { name: string }>(options: readonly T[], name: string): number => {
    const i = options.findIndex((o) => o.name === name.toLowerCase());
    if (i < 0) throw new Error(`Choose ${options.map((o) => o.name).join(', ')}`);
    return i;
  };

  return {
    show(next) {
      const fresh = next.turn !== task?.turn;
      task = next;
      ends = next.left === null ? null : performance.now() + next.left;
      slip.hidden = false;
      if (fresh) {
        clearTimeout(typing);
        given = [];
        ink = sent = [];
        before = [];
        live = null;
        finger = null;
        untouched = true;
        colour = 0;
        pen = 1;
        taken = next.offer !== '' && next.mine === next.offer;
        box.value = taken ? '' : next.mine;
        box.placeholder = TASKS[next.kind].hint;
        offer.textContent = next.offer;
        from.textContent = [next.from ? `From ${next.from}` : next.kind === 'write' ? 'A new line' : 'From the box', `${next.step + 1} of ${next.steps}`].join(' · ');
        time.textContent = '';
        title.textContent = TASKS[next.kind].title;
        words.textContent = next.words;
        paint(picture, given);
        repaint();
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
      } else if (untouched) {
        ink = sent = change(ink, { from, strokes });
        repaint();
      }
    },
    again() {
      if (!task || untouched || task.done) return;
      say();
      if (task.kind !== 'draw') return;
      tell({ k: 'ink', turn: task.turn, from: 0, strokes: [] });
      sent = [];
      sync();
    },
    hide() {
      task = null;
      slip.hidden = true;
    },
    commands: [
      { id: 'send', title: 'Pass your page on', enabled: () => task !== null && !task.done, run: () => {
        if (!task) return;
        lift();
        if (task.kind === 'draw' && isBlank(ink)) throw new Error('Draw something first. Anything.');
        if (task.kind !== 'draw' && !chosen().trim()) throw new Error(task.offer ? 'Write something, or take the words from the box.' : 'Write something first. Anything.');
        say();
        sync();
        if (!tell({ k: 'done', turn: task.turn, done: true })) throw new Error('Not connected right now. Try again in a moment.');
        box.blur();
      } },
      { id: 'change', title: 'Take your page back and change it', enabled: () => !!task?.done, run: () => {
        if (task && !tell({ k: 'done', turn: task.turn, done: false })) throw new Error('Not connected right now. Try again in a moment.');
      } },
      { id: 'undo', title: 'Undo the last stroke', enabled: drawing, run: () => {
        const last = before.pop();
        if (last) set(last, false);
        // After a reload only the strokes are left, so take those back one by one.
        else if (ink.length) set(ink.slice(0, -1), false);
      } },
      { id: 'clear', title: 'Clear the page; undo brings it back', enabled: drawing, run: () => {
        if (ink.length) set([]);
      } },
      { id: 'ink', title: 'Choose a colour', args: `<${COLOURS.map((c) => c.name).join(' | ')}>`, enabled: drawing, run: (a) => {
        colour = option(COLOURS, a);
        layout();
      } },
      { id: 'pen', title: 'Choose a line width', args: `<${PENS.map((p) => p.name).join(' | ')}>`, enabled: drawing, run: (a) => {
        pen = option(PENS, a);
        layout();
      } },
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
