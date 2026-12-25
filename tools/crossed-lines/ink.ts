/**
 * A drawing as pen strokes, small enough to send from a phone while it is being drawn, and in
 * order, so the reveal can draw it again. Pure: no canvas.
 */

/** The paper is a square, this many steps along each side. Two base-32 digits reach the last one. */
export const PAPER = 1024;
/** How each colour looks and what it's called. The last one is the paper itself: an eraser. */
export const COLOURS = [
  { name: 'black', css: '#1f2230' },
  { name: 'red', css: '#d8342f' },
  { name: 'orange', css: '#ef8420' },
  { name: 'yellow', css: '#f5c92b' },
  { name: 'green', css: '#36974a' },
  { name: 'blue', css: '#2a6fd6' },
  { name: 'purple', css: '#7a4fbf' },
  { name: 'pink', css: '#f090b4' },
  { name: 'brown', css: '#8a5a35' },
  { name: 'eraser', css: '#fffdf7' },
] as const;
/** Pen widths, in steps of the paper. */
export const PENS = [
  { name: 'thin', width: 8 },
  { name: 'medium', width: 22 },
  { name: 'thick', width: 64 },
] as const;

export interface Point {
  x: number;
  y: number;
}
export interface Stroke {
  /** Which of COLOURS. */
  c: number;
  /** Which of PENS. */
  w: number;
  /** Four base-32 digits a point: two for x, two for y. */
  p: string;
}
export type Ink = readonly Stroke[];

/** Far more than anyone draws in a turn, and few enough to keep. In characters. */
const MOST_INK = 48_000;
const MOST_STROKES = 1000;
/** Well inside what one message may hold. One stroke never needs more. */
const MOST_AT_ONCE = 12_000;

const digits = (n: number) => Math.min(PAPER - 1, Math.max(0, Math.round(n))).toString(32).padStart(2, '0');
export const encode = (points: readonly Point[]): string => points.map(({ x, y }) => digits(x) + digits(y)).join('').slice(0, MOST_AT_ONCE);

export function decode(p: string): Point[] {
  return Array.from({ length: p.length / 4 }, (_, i) => ({ x: parseInt(p.slice(i * 4, i * 4 + 2), 32), y: parseInt(p.slice(i * 4 + 2, i * 4 + 4), 32) }));
}

/** Leaves out the points a line would pass through anyway (Ramer–Douglas–Peucker). */
export function simplify(points: readonly Point[], tolerance = 1.5): Point[] {
  const keep = new Set([0, points.length - 1]);
  const spans: [number, number][] = [[0, points.length - 1]];
  while (spans.length) {
    const [from, to] = spans.pop()!;
    const [a, b] = [points[from]!, points[to]!];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    let [far, at] = [tolerance, 0];
    for (let i = from + 1; i < to; i++) {
      const { x, y } = points[i]!;
      const off = length ? Math.abs((b.x - a.x) * (a.y - y) - (a.x - x) * (b.y - a.y)) / length : Math.hypot(x - a.x, y - a.y);
      if (off > far) [far, at] = [off, i];
    }
    if (!at) continue;
    keep.add(at);
    spans.push([from, at], [at, to]);
  }
  return points.filter((_, i) => keep.has(i));
}

export const sizeOf = (ink: Ink) => ink.reduce((n, s) => n + s.p.length, 0);
/** Whether there is anything to see: rubbing out an empty page isn't a drawing. */
export const isBlank = (ink: Ink) => ink.every((s) => s.c === COLOURS.length - 1);
export const hasRoom = (ink: Ink) => ink.length < MOST_STROKES && sizeOf(ink) < MOST_INK;

/** "Keep your first `from` strokes, then add these." Undoing keeps fewer and adds none. */
export interface InkChange {
  from: number;
  strokes: Stroke[];
}

/** What turns `before` into `after`, in pieces that each fit in a message. */
export function changes(before: Ink, after: Ink): InkChange[] {
  let same = 0;
  while (same < before.length && same < after.length && before[same] === after[same]) same++;
  if (same === before.length && same === after.length) return [];
  const out: InkChange[] = [{ from: same, strokes: [] }];
  let size = 0;
  for (let i = same; i < after.length; i++) {
    const stroke = after[i]!;
    // The few characters around each stroke count too.
    size += stroke.p.length + 24;
    if (size > MOST_AT_ONCE && out.at(-1)!.strokes.length) {
      out.push({ from: i, strokes: [] });
      size = stroke.p.length + 24;
    }
    out.at(-1)!.strokes.push(stroke);
  }
  return out;
}

export function change(ink: Ink, { from, strokes }: InkChange): Ink {
  // A gap means a piece went missing; what follows would land in the wrong place.
  if (from > ink.length) return ink;
  const next = [...ink.slice(0, from), ...strokes];
  return next.length <= MOST_STROKES && sizeOf(next) <= MOST_INK + MOST_AT_ONCE ? next : ink;
}

const index = (v: unknown, size: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < size;

/** Null unless every stroke could have been drawn here. */
export function readChange(m: Record<string, unknown>): InkChange | null {
  if (!index(m.from, MOST_STROKES + 1) || !Array.isArray(m.strokes) || m.strokes.length > MOST_STROKES) return null;
  const strokes = m.strokes.map((s: Partial<Stroke> | null): Stroke | null =>
    index(s?.c, COLOURS.length) && index(s.w, PENS.length) && typeof s.p === 'string' && s.p.length <= MOST_AT_ONCE && /^(?:[0-9a-v]{4})+$/.test(s.p) ? { c: s.c, w: s.w, p: s.p } : null,
  );
  return strokes.includes(null) ? null : { from: m.from, strokes: strokes as Stroke[] };
}
