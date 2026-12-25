/** Scrunches a picture into a ball, by moving the corners of a net of triangles. */
import type { Cutout } from './cutout.ts';

const [COLUMNS, ROWS] = [6, 8];
/** How large the ball is, next to the longer side of the picture. */
const BALL = 0.17;

/** The same number for the same corner every time, 0 to 1. */
const chance = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43_758.5453;
  return x - Math.floor(x);
};
const mix = (a: number, b: number, by: number) => a + (b - a) * by;

let spare: HTMLCanvasElement | null = null;

export const ballSize = (c: Cutout) => Math.max(c.width, c.height) * BALL;

/** Draws it around the middle of the ball it becomes. `by` goes from 0, flat, to 1, a ball. */
export function drawCrumpled(ctx: CanvasRenderingContext2D, c: Cutout, by: number): void {
  const r = ballSize(c);
  const [w, h] = [c.width, c.height];
  const size = Math.ceil(Math.max(w, h) + 4 * r);
  spare ??= document.createElement('canvas');
  if (spare.width !== size) spare.width = spare.height = size;
  const out = spare.getContext('2d')!;
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.clearRect(0, 0, size, size);
  out.translate(size / 2, size / 2);

  const corner = (i: number, j: number) => {
    const n = j * (COLUMNS + 1) + i;
    const [u, v] = [(i / COLUMNS) * w, (j / ROWS) * h];
    // Edges give way first.
    const far = Math.max(Math.abs(i / COLUMNS - 0.5), Math.abs(j / ROWS - 0.5)) * 2;
    const t = Math.min(1, Math.max(0, by * 1.6 - (1 - far) * 0.6));
    const ease = t * t * (3 - 2 * t);
    const angle = Math.atan2(v - h / 2, u - w / 2) + (chance(n) - 0.5) * 2.4;
    const away = r * (0.45 + 0.6 * chance(n + 500));
    const shake = Math.sin(by * Math.PI) * r * 0.5 * (chance(n + 900) - 0.5);
    return { u, v, x: mix(u - w / 2, Math.cos(angle) * away, ease) + shake, y: mix(v - h / 2, Math.sin(angle) * away, ease) + shake };
  };
  const net = Array.from({ length: ROWS + 1 }, (_, j) => Array.from({ length: COLUMNS + 1 }, (_, i) => corner(i, j)));
  type Corner = ReturnType<typeof corner>;
  const triangles: [Corner, Corner, Corner][] = [];
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLUMNS; i++) {
      const [a, b, d, e] = [net[j]![i]!, net[j]![i + 1]!, net[j + 1]![i]!, net[j + 1]![i + 1]!];
      triangles.push([a, b, d], [b, e, d]);
    }
  }
  const trace = ([a, b, d]: [Corner, Corner, Corner]) => {
    out.beginPath();
    out.moveTo(a.x, a.y);
    out.lineTo(b.x, b.y);
    out.lineTo(d.x, d.y);
    out.closePath();
  };
  // Behind the folds there is more paper, so the ball has no holes.
  if (by > 0.5) {
    out.fillStyle = `rgb(236 230 218 / ${Math.min(1, (by - 0.5) * 4)})`;
    out.beginPath();
    for (let i = 0; i < 11; i++) out.lineTo(Math.cos((i / 11) * 6.283) * r * (0.82 + 0.16 * chance(i + 40)), Math.sin((i / 11) * 6.283) * r * (0.82 + 0.16 * chance(i + 40)));
    out.fill();
  }
  triangles.forEach((t, n) => {
    const [a, b, d] = t;
    const det = (b.u - a.u) * (d.v - a.v) - (d.u - a.u) * (b.v - a.v);
    const m11 = ((b.x - a.x) * (d.v - a.v) - (d.x - a.x) * (b.v - a.v)) / det;
    const m12 = ((b.y - a.y) * (d.v - a.v) - (d.y - a.y) * (b.v - a.v)) / det;
    const m21 = ((d.x - a.x) * (b.u - a.u) - (b.x - a.x) * (d.u - a.u)) / det;
    const m22 = ((d.y - a.y) * (b.u - a.u) - (b.y - a.y) * (d.u - a.u)) / det;
    out.save();
    trace(t);
    out.clip();
    out.transform(m11, m12, m21, m22, a.x - m11 * a.u - m21 * a.v, a.y - m12 * a.u - m22 * a.v);
    out.drawImage(c.picture, 0, 0);
    out.restore();
    // Each fold catches the light in its own way.
    out.save();
    out.globalCompositeOperation = 'source-atop';
    out.fillStyle = `rgb(60 30 60 / ${0.42 * chance(n + 77) * Math.min(1, by * 1.6)})`;
    trace(t);
    out.fill();
    out.restore();
  });
  ctx.drawImage(spare, -size / 2, -size / 2);
}
