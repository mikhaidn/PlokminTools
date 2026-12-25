/**
 * A sheet of paper to draw on with a finger, and its pens. It reports every stroke through `tell`
 * when the finger lifts, so the other side always has the drawing so far.
 */
import type { Command } from '../shared/commands.ts';
import { h, toast } from '../shared/dom.ts';
import { change, changes, COLOURS, encode, hasRoom, PAPER, PENS, simplify, type Ink, type InkChange, type Point } from './ink.ts';
import { fit, paint, paintLine } from './paint.ts';

export interface Sheet {
  /** The paper, as large a square as fits in here. */
  room: HTMLElement;
  /** Colours, undo and clear. */
  pots: HTMLElement;
  /** Line widths. */
  nibs: HTMLElement;
  readonly ink: Ink;
  /** A new, empty sheet. */
  fresh(): void;
  /** Ends the line that is still under the finger. */
  lift(): void;
  /** What the other side kept from before a reload. Ignored once something has been drawn here. */
  restore(piece: InkChange): void;
  /** Sends what the other side doesn't have yet. */
  sync(): void;
  /** Sends everything again, to a side that may have missed some of it. */
  again(): void;
  commands: Command[];
}

/** `drawing` says whether the sheet is in use. `tell` returns false when there is nobody to tell. */
export function mountSheet(drawing: () => boolean, tell: (piece: InkChange) => boolean): Sheet {
  /** The drawing, what the other side has of it, and how it was before each change. */
  let ink: Ink = [];
  let sent: Ink = [];
  let before: Ink[] = [];
  let untouched = true;
  let colour = 0;
  let pen = 1;

  const sheet = h('canvas', { className: 'paper', role: 'img', ariaLabel: 'Your drawing' });
  const button = (label: string, cmd: string, className = 'btn', text = '') => h('button', { className, type: 'button', ariaLabel: label, dataset: { cmd } }, text);
  const inks = COLOURS.map((c, i) => {
    const b = button(c.name === 'eraser' ? 'Eraser' : `${c.name} pen`, `ink ${c.name}`, `btn pot${i === COLOURS.length - 1 ? ' is-eraser' : ''}`);
    b.style.setProperty('--ink', c.css);
    return b;
  });
  const pens = PENS.map((p) => {
    const b = button(`${p.name} line`, `pen ${p.name}`, 'btn nib');
    b.style.setProperty('--nib', `${Math.max(4, p.width / 2.4)}px`);
    return b;
  });
  fit(sheet, repaint);
  mark();

  function mark(): void {
    inks.forEach((b, i) => (b.ariaPressed = String(i === colour)));
    pens.forEach((b, i) => (b.ariaPressed = String(i === pen)));
  }

  let live: { points: Point[] } | null = null;
  function repaint(): void {
    paint(sheet, ink);
    if (live) paintLine(sheet, colour, pen, live.points);
  }
  function sync(): void {
    for (const piece of changes(sent, ink)) if (!tell(piece)) return;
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
    else live = { points: [point] };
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

  const option = <T extends { name: string }>(options: readonly T[], name: string): number => {
    const i = options.findIndex((o) => o.name === name.toLowerCase());
    if (i < 0) throw new Error(`Choose ${options.map((o) => o.name).join(', ')}`);
    return i;
  };

  return {
    room: h('div', { className: 'paper-room' }, sheet),
    pots: h('div', { className: 'pots' }, ...inks, button('Undo', 'undo', 'btn', '↶'), button('Clear the page', 'clear', 'btn', '✕')),
    nibs: h('div', { className: 'nibs' }, ...pens),
    get ink() {
      return ink;
    },
    fresh() {
      ink = sent = [];
      before = [];
      live = null;
      finger = null;
      untouched = true;
      colour = 0;
      pen = 1;
      mark();
      repaint();
    },
    lift,
    restore(piece) {
      if (!untouched) return;
      ink = sent = change(ink, piece);
      repaint();
    },
    sync,
    again() {
      if (untouched) return;
      tell({ from: 0, strokes: [] });
      sent = [];
      sync();
    },
    commands: [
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
        mark();
      } },
      { id: 'pen', title: 'Choose a line width', args: `<${PENS.map((p) => p.name).join(' | ')}>`, enabled: drawing, run: (a) => {
        pen = option(PENS, a);
        mark();
      } },
    ],
  };
}
