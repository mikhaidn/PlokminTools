/** Fingers (or a mouse) drawing on an element: on a phone standing in for a racket, or on the game itself. */
import type { SwipePoint } from './swing.ts';

/** A phone or a tablet: it can't scan its own code, but it can be swiped. */
export const handheld = matchMedia('(pointer: coarse)').matches;

export type Area = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** A finger that came and went in one place. One that rests on the glass, or was taken away, isn't a tap. */
export function isTap(points: readonly SwipePoint[]): boolean {
  const [a, b] = [points[0]!, points.at(-1)!];
  return points.length > 1 && b.t - a.t < 350 && Math.hypot(b.x - a.x, b.y - a.y) < 16;
}

export interface StrokeWatcher {
  /** Whether a finger put down here counts. */
  wanted(e: PointerEvent): boolean;
  /**
   * First touch, each move, and lifting off (`done`). Each finger draws its own. One the system
   * took away ends as its first point alone, so whatever it was holding can be let go.
   */
  stroke(points: readonly SwipePoint[], done: boolean): void;
}

export function watchStrokes(el: HTMLElement, on: StrokeWatcher): void {
  const strokes = new Map<number, SwipePoint[]>();
  const point = (e: PointerEvent): SwipePoint => ({ t: e.timeStamp, x: e.clientX, y: e.clientY });
  el.addEventListener('pointerdown', (e) => {
    if (!on.wanted(e)) return;
    el.setPointerCapture(e.pointerId);
    const points = [point(e)];
    strokes.set(e.pointerId, points);
    on.stroke(points, false);
  });
  el.addEventListener('pointermove', (e) => {
    const points = strokes.get(e.pointerId);
    if (!points) return;
    points.push(point(e));
    on.stroke(points, false);
  });
  const end = (e: PointerEvent, last: (points: SwipePoint[]) => SwipePoint[]) => {
    const points = strokes.get(e.pointerId);
    strokes.delete(e.pointerId);
    if (points) on.stroke(last(points), true);
  };
  el.addEventListener('pointerup', (e) => end(e, (points) => [...points, point(e)]));
  el.addEventListener('pointercancel', (e) => end(e, (points) => points.slice(0, 1)));
}

/** The same on a game's canvas, where the browser's own gestures would get in the way. */
export function playOn(canvas: HTMLCanvasElement, on: { playing(): boolean; stroke: StrokeWatcher['stroke'] }): void {
  watchStrokes(canvas, { wanted: (e) => e.button === 0 && on.playing(), stroke: on.stroke });
  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  canvas.addEventListener('touchstart', (e) => on.playing() && e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => on.playing() && e.preventDefault());
}
