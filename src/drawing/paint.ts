/** Puts strokes on a canvas, all at once or as they were drawn. */
import { COLOURS, decode, PAPER, PENS, type Ink, type Point } from './ink.ts';

/** A dot takes as long to draw as a short line. */
const PER_STROKE = 40;
const between = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function lengthOf(points: readonly Point[]): number {
  let length = PER_STROKE;
  for (let i = 1; i < points.length; i++) length += between(points[i - 1]!, points[i]!);
  return length;
}

/** Draws one line, or as much of it as `length` reaches. */
export function paintLine(canvas: HTMLCanvasElement, c: number, w: number, points: readonly Point[], length = Infinity): void {
  const ctx = canvas.getContext('2d')!;
  const scale = canvas.width / PAPER;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = COLOURS[c]!.css;
  ctx.lineWidth = PENS[w]!.width * scale;
  ctx.beginPath();
  const first = points[0]!;
  ctx.moveTo(first.x * scale, first.y * scale);
  // On its own this is a dot.
  ctx.lineTo(first.x * scale, first.y * scale);
  let left = length - PER_STROKE;
  for (let i = 1; i < points.length && left > 0; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const step = between(a, b);
    const part = step > left ? left / step : 1;
    ctx.lineTo((a.x + (b.x - a.x) * part) * scale, (a.y + (b.y - a.y) * part) * scale);
    left -= step;
  }
  ctx.stroke();
}

export function paint(canvas: HTMLCanvasElement, ink: Ink): void {
  canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
  for (const s of ink) paintLine(canvas, s.c, s.w, decode(s.p));
}

/** Keeps the canvas as sharp as the screen it's on, whatever its size, and calls back to paint it again. */
export function fit(canvas: HTMLCanvasElement, repaint: () => void): void {
  new ResizeObserver(() => {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 3));
    if (!size || canvas.width === size) return;
    canvas.width = canvas.height = size;
    repaint();
  }).observe(canvas);
}

/** Draws it again in the order it was drawn. */
export function replay(canvas: HTMLCanvasElement, ink: Ink): void {
  const strokes = ink.map((s) => ({ ...s, points: decode(s.p) })).map((s) => ({ ...s, length: lengthOf(s.points) }));
  const total = strokes.reduce((n, s) => n + s.length, 0);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Longer drawings take longer, up to a point: people are waiting to laugh.
  const lasts = still ? 0 : Math.min(3200, 500 + total / 5);
  let begun: number | null = null;
  let done = false;
  fit(canvas, () => done && paint(canvas, ink));
  const frame = (time: number) => {
    begun ??= time;
    if (!canvas.isConnected) return;
    done = time - begun >= lasts;
    if (done) return paint(canvas, ink);
    let left = ((time - begun) / lasts) * total;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) {
      if (left <= 0) break;
      paintLine(canvas, s.c, s.w, s.points, left);
      left -= s.length;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
