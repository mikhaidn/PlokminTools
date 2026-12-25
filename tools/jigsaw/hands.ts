/** Fingers, or a mouse, on the table: they move pieces, and where the camera is free also the table itself. */
import { slide, zoomAt } from './camera.ts';
import { gridOf } from './cut.ts';
import { holderOf, keepOn, pieceAt, piecesIn, type Hand, type Table } from './table.ts';
import type { View } from './view.ts';

export interface HandsOptions {
  view: View;
  /** Whether fingers can move and zoom the table. A TV always shows all of it. */
  roams: boolean;
  table(): Table | null;
  /** False when the piece can't be had. */
  grab(piece: number): boolean;
  move(x: number, y: number): void;
  drop(): void;
  /** They reached for a piece in somebody else's hand. */
  taken?(by: Hand): void;
}

/** How close to a piece a finger has to come, and a mouse, in pixels. */
const REACH = { touch: 18, mouse: 3 };
/** A finger covers what it holds, so a small piece sits above it. */
const ABOVE = 46;
const SMALL = 130;
/** Two fingers that land one after the other were meant to zoom, not to pick up. */
const TOGETHER_MS = 280;

interface Finger {
  x: number;
  y: number;
}

export interface Hands {
  /** Call it with every frame: the table slides along under a piece at the edge. */
  tick(now: number): void;
  /** The piece has gone from the hand by itself. */
  letGo(): void;
}

export function watchHands(canvas: HTMLElement, on: HandsOptions): Hands {
  const { view } = on;
  const fingers = new Map<number, Finger>();
  let holding: { id: number; piece: number; start: Finger; from: { x: number; y: number }; since: number; above: number; moved: boolean } | null = null;
  let last = 0;
  /** Since when the held piece is on its way up from under the finger. */
  let risen = 0;

  const local = (e: PointerEvent): Finger => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function down(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const at = local(e);
    fingers.set(e.pointerId, at);
    const now = performance.now();
    if (fingers.size > 1) {
      if (holding && on.roams && !holding.moved && now - holding.since < TOGETHER_MS) {
        on.move(holding.from.x, holding.from.y);
        release();
      }
      return;
    }
    const t = on.table();
    if (!t || view.spreading) return;
    const spot = view.toTable(at.x, at.y);
    const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    const piece = pieceAt(t, spot.x, spot.y, reach / view.camera.scale);
    if (piece === null) return;
    const other = holderOf(t, piece);
    if (other) return on.taken?.(other.hand);
    const group = t.of[piece]!;
    const from = t.groups.get(group)!;
    const tall = height(t, group) * view.camera.scale;
    if (!on.grab(piece)) return;
    holding = { id: e.pointerId, piece, start: spot, from: { x: from.x, y: from.y }, since: now, above: e.pointerType !== 'mouse' && tall < SMALL ? ABOVE : 0, moved: false };
    view.wake();
  }

  /** How high a group is, in table units. */
  function height(t: Table, group: number): number {
    const { cols, h } = gridOf(t.size);
    const rows = piecesIn(t, group).map((p) => Math.floor(p / cols));
    return (Math.max(...rows) - Math.min(...rows) + 1) * h;
  }

  function release(): void {
    if (!holding) return;
    holding = null;
    on.drop();
    view.wake();
  }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', (e) => {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    const at = local(e);
    if (holding) {
      if (holding.id === e.pointerId && !holding.moved) {
        const spot = view.toTable(at.x, at.y);
        holding.moved = Math.hypot(spot.x - holding.start.x, spot.y - holding.start.y) * view.camera.scale > 8;
      }
    } else if (on.roams && !view.spreading) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      let camera = { ...view.camera };
      if (other) {
        // The points under both fingers stay under them.
        const [was, is] = [Math.hypot(before.x - other.x, before.y - other.y), Math.hypot(at.x - other.x, at.y - other.y)];
        const shift = { x: (at.x - before.x) / 2, y: (at.y - before.y) / 2 };
        camera = { ...camera, x: camera.x - shift.x / camera.scale, y: camera.y - shift.y / camera.scale };
        camera = zoomAt(camera, (at.x + other.x) / 2, (at.y + other.y) / 2, is / Math.max(1, was), view.box);
      } else camera = zoomAt({ ...camera, x: camera.x - (at.x - before.x) / camera.scale, y: camera.y - (at.y - before.y) / camera.scale }, 0, 0, 1, view.box);
      view.look(camera);
    }
    fingers.set(e.pointerId, at);
    // Not only with the next frame, so the others hear of it sooner.
    if (holding?.id === e.pointerId) follow(performance.now());
  });
  const up = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    if (holding?.id === e.pointerId) {
      // The last bit of the way may not have been drawn yet.
      if (e.type === 'pointerup') {
        fingers.set(e.pointerId, local(e));
        follow(performance.now());
      }
      release();
    }
    fingers.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    if (!on.roams || view.spreading) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    view.look(zoomAt(view.camera, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY / 400), view.box));
  }, { passive: false });
  // A long press selects or magnifies, and a swipe from the edge can leave the page.
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  /** Brings the piece to the finger. */
  function follow(now: number): void {
    const t = on.table();
    const finger = holding && fingers.get(holding.id);
    if (!t || !holding || !finger) return;
    // It rises once it is clear that the finger is moving.
    if (holding.moved && !risen) risen = now;
    const rise = holding.moved ? holding.above * Math.min(1, (now - risen) / 140) : 0;
    const spot = view.toTable(finger.x, finger.y - rise);
    const { from, start, piece } = holding;
    const at = keepOn(t, t.of[piece]!, from.x + spot.x - start.x, from.y + spot.y - start.y);
    on.move(at.x, at.y);
    if (!holding.moved || rise < holding.above) view.wake();
  }

  return {
    tick(now) {
      const ms = Math.min(100, now - last);
      last = now;
      if (!holding) return void (risen = 0);
      const finger = fingers.get(holding.id);
      if (finger && on.roams && holding.moved) {
        const speed = slide(finger.x, finger.y, view.box);
        if (speed.x || speed.y) {
          const { x, y, scale } = view.camera;
          view.look(zoomAt({ scale, x: x + (speed.x * ms) / 1000 / scale, y: y + (speed.y * ms) / 1000 / scale }, 0, 0, 1, view.box));
        }
      }
      follow(now);
    },
    letGo: () => (holding = null),
  };
}
