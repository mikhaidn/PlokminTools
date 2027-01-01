/** The board: shows a position, and turns taps, drags and a gamepad's steps into moves. The same on the big screen and on a phone. */
import type { Way } from '../../src/motion/gamepad.ts';
import type { Command, CommandSource } from '../../src/shared/commands.ts';
import { h } from '../../src/shared/dom.ts';
import { pieceSvg } from './pieces.ts';
import { columnOf, inCheck, kingOf, movesFrom, nameOf, pieceAt, PROMOTIONS, readMove, rowOf, sideOf, squareOf, type Move, type Piece, type Position, type Side, type Square } from './rules.ts';
import { KINDS, pieceText } from './text.ts';

export interface Showing {
  position: Position;
  last: Move | null;
  /** Which side is at the bottom. */
  bottom: Side;
  /** Whether whoever looks at it can make the next move. */
  can: boolean;
  /** Whether that is somebody with a gamepad, who needs to see where they are. */
  cursor?: boolean;
}

/** Further than this, a tap is a drag. */
const DRAG_PX = 6;

export interface Board {
  show(now: Showing): void;
  /** What a click or a tap does, and a pawn's choice, and a move as it is written. For whoever types instead. */
  readonly commands: Command[];
  /** A gamepad: to the next square, or to another piece that a pawn can become. */
  step(way: Way): void;
  /** Its A, and its B. */
  press(): void;
  back(): void;
}

export function mountBoard(el: HTMLElement, moved: (m: Move) => void): Board {
  const squares = Array.from({ length: 64 }, (_, at) => h('button', { type: 'button', className: `sq ${(columnOf(at) + rowOf(at)) % 2 ? 'is-dark' : 'is-light'}`, dataset: { at: String(at), cmd: `square ${nameOf(at)}` } }));
  const grid = h('div', { className: 'squares' });
  const layer = h('div', { className: 'pieces' });
  const choose = h('div', { className: 'become', role: 'group', ariaLabel: 'What the pawn becomes' });
  choose.hidden = true;
  el.replaceChildren(grid, layer, choose);

  let now: Showing | null = null;
  /** Each piece that is on the board, by where it is. */
  let standing = new Map<Square, { piece: Piece; el: HTMLElement }>();
  let chosen: Square | null = null;
  /** Where each player's gamepad is. They start at their kings. */
  const cursors: Record<Side, Square> = { w: 60, b: 4 };
  const cursor = () => cursors[now?.position.turn ?? 'w'];
  /** A pawn is on its way to the last row. */
  let becoming: Move | null = null;
  let option = 0;
  let drag: { from: Square; x: number; y: number; el: HTMLElement; on: boolean } | null = null;
  /** The click that ends a drag isn't a tap. */
  let dragged = false;

  const turned = () => now?.bottom === 'b';
  /** Where a square is on the screen, in squares from the upper left. */
  const spot = (at: Square) => (turned() ? { x: 7 - columnOf(at), y: 7 - rowOf(at) } : { x: columnOf(at), y: rowOf(at) });
  const squareAt = (x: number, y: number): Square => (turned() ? 63 - (y * 8 + x) : y * 8 + x);
  const mine = (at: Square) => {
    const piece = now && pieceAt(now.position, at);
    return !!now?.can && !!piece && sideOf(piece) === now.position.turn;
  };
  const targets = () => (now?.can && chosen !== null ? movesFrom(now.position, chosen) : []);

  function place(piece: HTMLElement, at: Square): void {
    const { x, y } = spot(at);
    piece.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  /** A piece that was somewhere else a moment ago walks there, and the others stay as they are. */
  function settle(position: Position, last: Move | null): void {
    const before = standing;
    standing = new Map();
    const fresh: [Square, Piece][] = [];
    for (let at = 0; at < 64; at++) {
      const piece = pieceAt(position, at);
      const there = before.get(at);
      if (piece && there?.piece === piece) {
        standing.set(at, there);
        before.delete(at);
      } else if (piece) fresh.push([at, piece]);
    }
    for (const [at, piece] of fresh) {
      const same = [...before].filter(([, p]) => p.piece === piece);
      const [from, old] = same.find(([square]) => at === last?.to && square === last.from) ?? same[0] ?? [];
      if (from !== undefined) before.delete(from);
      const now = old ?? { piece, el: h('span', { className: 'on-board' }) };
      if (!old) {
        now.el.innerHTML = pieceSvg(piece);
        layer.append(now.el);
      }
      standing.set(at, now);
    }
    for (const { el } of before.values()) el.remove();
    for (const [at, { el }] of standing) place(el, at);
  }

  function draw(): void {
    if (!now) return;
    const { position, last, can } = now;
    const open = targets();
    const check = inCheck(position) ? kingOf(position, position.turn) : null;
    for (const [at, sq] of squares.entries()) {
      const piece = pieceAt(position, at);
      const aim = open.some((m) => m.to === at);
      sq.classList.toggle('is-chosen', at === chosen);
      sq.classList.toggle('is-last', at === last?.from || at === last?.to);
      sq.classList.toggle('is-check', at === check);
      sq.classList.toggle('is-open', aim && !piece);
      sq.classList.toggle('is-taking', aim && !!piece);
      sq.classList.toggle('is-cursor', !!now.cursor && can && !becoming && at === cursor());
      sq.classList.toggle('is-mine', mine(at));
      sq.setAttribute('aria-label', `${nameOf(at)}${piece ? `, ${pieceText(piece)}` : ''}${aim ? ', can go here' : ''}`);
      sq.setAttribute('aria-pressed', String(at === chosen));
    }
    choose.hidden = !becoming;
    el.classList.toggle('is-becoming', !!becoming);
    if (becoming) {
      const pawn = pieceAt(position, becoming.from)!;
      const white = sideOf(pawn) === 'w';
      choose.replaceChildren(
        ...PROMOTIONS.map((into, i) => {
          const button = h('button', { type: 'button', className: now!.cursor && i === option ? 'is-cursor' : '', ariaLabel: `Become a ${KINDS[into]}`, dataset: { cmd: `become ${KINDS[into]}` } });
          button.innerHTML = pieceSvg((white ? into.toUpperCase() : into) as Piece);
          return button;
        }),
      );
    }
  }

  function go(m: Move): void {
    chosen = null;
    becoming = null;
    draw();
    moved(m);
  }

  /** Moves the chosen piece there, if it can. */
  function reach(to: Square): boolean {
    const ways = targets().filter((m) => m.to === to);
    if (!ways.length) return false;
    if (ways.length === 1) {
      go(ways[0]!);
      return true;
    }
    becoming = { from: ways[0]!.from, to };
    option = 0;
    draw();
    return true;
  }

  function tap(at: Square): void {
    if (!now?.can) return;
    if (becoming) becoming = chosen = null;
    else if (reach(at)) return;
    else chosen = mine(at) && at !== chosen ? at : null;
    draw();
  }

  // Squares run commands, like every button here. This one comes before that.
  grid.addEventListener('click', (e) => {
    if (dragged) e.stopPropagation();
    dragged = false;
  });

  // ---------- Dragging ----------

  /** The square under a finger, or null beside the board. */
  function under(e: PointerEvent): Square | null {
    const box = grid.getBoundingClientRect();
    const [x, y] = [Math.floor(((e.clientX - box.left) / box.width) * 8), Math.floor(((e.clientY - box.top) / box.height) * 8)];
    return x < 0 || x > 7 || y < 0 || y > 7 ? null : squareAt(x, y);
  }
  function dropBack(): void {
    if (!drag) return;
    drag.el.classList.remove('is-held');
    place(drag.el, drag.from);
    drag = null;
  }

  grid.addEventListener('pointerdown', (e) => {
    dragged = false;
    const at = under(e);
    if (drag || becoming || !e.isPrimary || e.button || at === null || !mine(at)) return;
    drag = { from: at, x: e.clientX, y: e.clientY, el: standing.get(at)!.el, on: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || !e.isPrimary) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    if (!drag.on) {
      if (Math.hypot(dx, dy) < DRAG_PX) return;
      drag.on = true;
      chosen = drag.from;
      drag.el.classList.add('is-held');
      draw();
    }
    const box = grid.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top].map((v, i) => v / (i ? box.height : box.width) * 8 - 0.5) as [number, number];
    drag.el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  });
  window.addEventListener('pointerup', (e) => {
    if (!drag || !e.isPrimary) return;
    const { on, from } = drag;
    dropBack();
    if (!on) return;
    dragged = true;
    const to = under(e);
    if (to === null || to === from || !reach(to)) {
      chosen = null;
      draw();
    }
  });
  window.addEventListener('pointercancel', () => {
    if (drag?.on) chosen = null;
    dropBack();
    draw();
  });

  /** Taps when it isn't their turn just do nothing, but somebody who types wants to know. */
  const mayType = (source: CommandSource) => {
    if (!now?.can && source !== 'button') throw new Error('You can’t move now');
    return !!now?.can;
  };
  const commands: Command[] = [
    { id: 'move', title: 'Make a move', args: '<e2e4 | Nf3 | O-O>', run: (a, { source }) => {
      if (!mayType(source)) return;
      const m = readMove(now!.position, a);
      if (!m) throw new Error(`${a} isn’t a move you can make`);
      go(m);
    } },
    { id: 'square', title: 'Tap a square', args: '<a1 to h8>', run: (a, { source }) => {
      const at = squareOf(a.toLowerCase());
      if (at === null) throw new Error('Name a square, such as e4');
      if (mayType(source)) tap(at);
    } },
    { id: 'become', title: 'Choose what the pawn becomes', args: '<queen | rook | bishop | knight>', enabled: () => becoming !== null, run: (a) => {
      const into = PROMOTIONS.find((p) => KINDS[p] === a.toLowerCase());
      if (!into) throw new Error('Choose queen, rook, bishop or knight');
      go({ ...becoming!, into });
    } },
  ];

  return {
    commands,
    show(next) {
      const changed = now?.position.board !== next.position.board || now.position.turn !== next.position.turn;
      const flipped = now?.bottom !== next.bottom;
      now = next;
      if (changed || !next.can) {
        chosen = becoming = null;
        dropBack();
      }
      // In the order they are looked at, so that Tab and a gamepad go the right way.
      if (flipped) grid.replaceChildren(...Array.from({ length: 64 }, (_, i) => squares[turned() ? 63 - i : i]!));
      if (flipped || changed) settle(next.position, next.last);
      draw();
    },
    step(way) {
      if (!now?.can) return;
      const by = way === 'left' || way === 'up' ? -1 : 1;
      if (becoming) option = (option + by + PROMOTIONS.length) % PROMOTIONS.length;
      else {
        const { x, y } = spot(cursor());
        const across = way === 'left' || way === 'right';
        cursors[now.position.turn] = squareAt(Math.min(7, Math.max(0, x + (across ? by : 0))), Math.min(7, Math.max(0, y + (across ? 0 : by))));
      }
      draw();
    },
    press() {
      if (becoming) go({ ...becoming, into: PROMOTIONS[option]! });
      else tap(cursor());
    },
    back() {
      chosen = becoming = null;
      draw();
    },
  };
}
