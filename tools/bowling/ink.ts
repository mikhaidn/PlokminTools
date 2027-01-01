/** The shapes that anime mode is made of. Flat, so that they are cheap, and the same for the same seed. */
import { KANA } from './kana.ts';

export type Ink = CanvasRenderingContext2D;
export const COLORS = ['ink', 'paper', 'gold', 'gold-deep', 'nice', 'nice-deep', 'calm', 'calm-deep', 'gloom', 'gloom-deep', 'hot', 'sepia'] as const;
export type Colors = Record<(typeof COLORS)[number], string>;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const TAU = Math.PI * 2;
/** The same few numbers for the same seeds, so a drawing holds still until its seed changes. */
export const chance = (i: number, seed: number) => {
  const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Shoots past the end and settles. */
export const pop = (v: number) => 1 + 2.7 * (clamp(v) - 1) ** 3 + 1.7 * (clamp(v) - 1) ** 2;

export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function polygon(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], size: number, fill: string): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x * size, y * size);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Lines from outside that point at a place, and stop at about `from` of it. */
export function spikes(ctx: CanvasRenderingContext2D, x: number, y: number, from: number, to: number, count: number, thick: number, seed: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = ((i + chance(i, seed)) / count) * TAU;
    const r = from * (0.85 + 0.6 * chance(i, seed + 3));
    const half = thick * (0.3 + chance(i, seed + 7));
    ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
    ctx.lineTo(x + to * Math.cos(a - half), y + to * Math.sin(a - half));
    ctx.lineTo(x + to * Math.cos(a + half), y + to * Math.sin(a + half));
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A jagged burst, wider than it is tall. */
export function star(ctx: CanvasRenderingContext2D, x: number, y: number, inner: number, outer: number, points: number, seed: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * TAU;
    const r = i % 2 ? inner : outer * (0.78 + 0.34 * chance(i, seed));
    ctx.lineTo(x + r * 1.25 * Math.cos(a), y + r * 0.8 * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Every other slice of a turning sun. */
export function rays(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, count: number, turn: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + turn;
    ctx.moveTo(x, y);
    ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    ctx.lineTo(x + r * Math.cos(a + Math.PI / count), y + r * Math.sin(a + Math.PI / count));
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

export function flames(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, size: number, seed: number, fill: string): void {
  const tongues = 15;
  ctx.beginPath();
  for (let i = 0; i < tongues * 2; i++) {
    const a = (i / (tongues * 2)) * TAU;
    // They reach up, and hardly go below the ball.
    const up = 0.5 - 0.5 * Math.sin(a);
    const out = i % 2 ? r * 1.06 : r * 1.06 + size * (0.25 + 1.15 * up ** 2) * (0.55 + 0.6 * chance(i, seed));
    ctx.lineTo(x + out * Math.cos(a) * (1 - 0.18 * up), y + out * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function twinkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, line: string): void {
  if (r <= 0) return;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) ctx.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
  ctx.lineWidth = r * 0.16;
  ctx.strokeStyle = line;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** One character, `size` across, around its middle. */
export function kana(ctx: CanvasRenderingContext2D, c: string, x: number, y: number, size: number, line: string, fill: string, turn = 0): void {
  const path = new Path2D();
  for (const stroke of KANA[c] ?? []) stroke.forEach(([px, py], i) => (i ? path.lineTo(px * size, py * size) : path.moveTo(px * size, py * size)));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.transform(1, 0, -0.16, 1, 0, 0);
  ctx.translate(-size / 2, -size / 2);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  for (const [width, style] of [[0.34, line], [0.17, fill]] as const) {
    ctx.lineWidth = width * size;
    ctx.strokeStyle = style;
    ctx.stroke(path);
  }
  ctx.restore();
}

/** A line of capitals that leans forward, no wider than `most`. */
export function words(ctx: Ink, text: string, x: number, y: number, size: number, most: number, family: string, fill: string, line: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.2, 1, 0, 0);
  ctx.font = `900 ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const fit = Math.min(1, most / ctx.measureText(text).width);
  ctx.scale(fit, fit);
  ctx.lineWidth = size * 0.28;
  ctx.strokeStyle = line;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** A bolt from one place to another, with a kink wherever it likes. */
export function bolt(ctx: Ink, x0: number, y0: number, x1: number, y1: number, width: number, seed: number, fill: string, line: string): void {
  const steps = 6;
  const long = Math.hypot(x1 - x0, y1 - y0);
  const [nx, ny] = [-(y1 - y0) / long, (x1 - x0) / long];
  const path = new Path2D();
  for (let i = 0; i <= steps; i++) {
    const off = i === 0 || i === steps ? 0 : (chance(i, seed) - 0.5) * long * 0.32;
    path.lineTo(x0 + ((x1 - x0) * i) / steps + nx * off, y0 + ((y1 - y0) * i) / steps + ny * off);
  }
  ctx.lineJoin = 'miter';
  for (const [w, style] of [[width * 2.2, line], [width, fill]] as const) {
    ctx.lineWidth = w;
    ctx.strokeStyle = style;
    ctx.stroke(path);
  }
  ctx.lineJoin = 'round';
}

/** A petal with a notch in its tip. */
export function petal(ctx: Ink, x: number, y: number, r: number, turn: number, fill: string): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (px: number, py: number) => [x + (px * cos - py * sin) * r, y + (px * sin + py * cos) * r] as const;
  ctx.beginPath();
  ctx.moveTo(...at(0, 1));
  ctx.quadraticCurveTo(...at(-1, 0), ...at(-0.35, -1));
  ctx.lineTo(...at(0, -0.65));
  ctx.lineTo(...at(0.35, -1));
  ctx.quadraticCurveTo(...at(1, 0), ...at(0, 1));
  ctx.fillStyle = fill;
  ctx.fill();
}
