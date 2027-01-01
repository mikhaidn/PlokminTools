/** The shapes and colours that everything is drawn with. Lengths are in page units: the page is 20 across. */
export type Ink = CanvasRenderingContext2D;

/** From the --sm-… properties in style.css. */
export const INKS = ['desk', 'desk-2', 'paper', 'paper-2', 'ink', 'pencil', 'pencil-2', 'red', 'gold', 'hot', 'white'] as const;
export type Inks = Record<(typeof INKS)[number], string>;
export const FONT = "'Knewave', 'Arial Black', system-ui, sans-serif";

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Shoots past the end and settles. */
export const pop = (v: number): number => 1 + 2.7 * (clamp(v) - 1) ** 3 + 1.7 * (clamp(v) - 1) ** 2;
export const ease = (v: number): number => 1 - (1 - clamp(v)) ** 3;
/** The same few numbers for the same seeds, so a drawing holds still until its seed changes. */
export const chance = (i: number, seed: number): number => {
  const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export function inksOf(el: Element): Inks {
  const css = getComputedStyle(el);
  return Object.fromEntries(INKS.map((n) => [n, css.getPropertyValue(`--sm-${n}`).trim()])) as Inks;
}

const parts = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Any colour as #rrggbb. */
export function plain(ctx: Ink, color: string): string {
  ctx.fillStyle = '#808080';
  ctx.fillStyle = color;
  return String(ctx.fillStyle);
}
export function mix(a: string, b: string, part: number): string {
  const [p, q] = [parts(a), parts(b)];
  return `#${p.map((v, i) => Math.round(lerp(v, q[i]!, part)).toString(16).padStart(2, '0')).join('')}`;
}

export function dot(ctx: Ink, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function shape(ctx: Ink, points: readonly { x: number; y: number }[]): void {
  ctx.beginPath();
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.closePath();
}

/** Lines from outside that all point at one place, and stop about `from` short of it. */
export function rush(ctx: Ink, x: number, y: number, from: number, to: number, count: number, thick: number, seed: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = ((i + chance(i, seed)) / count) * TAU;
    const r = from * (0.85 + 0.9 * chance(i, seed + 3));
    const half = thick * (0.25 + chance(i, seed + 7));
    ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
    ctx.lineTo(x + to * Math.cos(a - half), y + to * Math.sin(a - half));
    ctx.lineTo(x + to * Math.cos(a + half), y + to * Math.sin(a + half));
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A jagged burst. */
export function burst(ctx: Ink, x: number, y: number, inner: number, outer: number, points: number, seed: number, fill: string, line?: string, width = 0.2): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * TAU + seed;
    const r = i % 2 ? inner * (0.85 + 0.3 * chance(i, seed)) : outer * (0.7 + 0.5 * chance(i, seed + 1));
    ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (!line) return;
  ctx.lineJoin = 'miter';
  ctx.lineWidth = width;
  ctx.strokeStyle = line;
  ctx.stroke();
  ctx.lineJoin = 'round';
}

/** Printer's dots, larger towards one side. */
export function halftone(ctx: Ink, x: number, y: number, w: number, h: number, step: number, fill: string, size: (u: number, v: number) => number): void {
  ctx.beginPath();
  for (let row = 0, py = y; py < y + h; py += step * 0.5, row++)
    for (let px = x + (row % 2 ? step / 2 : 0); px < x + w; px += step) {
      const r = size((px - x) / w, (py - y) / h) * step * 0.5;
      if (r < 0.03) continue;
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, TAU);
    }
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Spilt ink: a blob with drops flung one way. */
export function splat(ctx: Ink, x: number, y: number, r: number, way: number, seed: number, fill: string): void {
  ctx.beginPath();
  const points = 14;
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * TAU;
    const along = Math.max(0, Math.cos(a - way));
    const out = r * (0.7 + 0.5 * chance(i % points, seed) + along * 0.7 * chance(i % points, seed + 5));
    ctx.lineTo(x + out * Math.cos(a), y + out * Math.sin(a));
  }
  for (let i = 0; i < 7; i++) {
    const a = way + (chance(i, seed + 9) - 0.5) * 1.6;
    const far = r * (1.5 + 2.4 * chance(i, seed + 11));
    const size = r * (0.1 + 0.2 * chance(i, seed + 13));
    ctx.moveTo(x + far * Math.cos(a) + size, y + far * Math.sin(a));
    ctx.arc(x + far * Math.cos(a), y + far * Math.sin(a), size, 0, TAU);
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

export interface Lettering {
  size: number;
  fill: string;
  line?: string;
  /** How thick the outline is next to the letters. */
  heavy?: number;
  turn?: number;
  /** No wider than this. */
  most?: number;
  align?: CanvasTextAlign;
  /** A second colour behind it, down and to the right. */
  shade?: string;
  alpha?: number;
}
/** Brush lettering around its middle. Canvas text misbehaves when it is tiny, so it is set large and scaled. */
export function letter(ctx: Ink, text: string, x: number, y: number, { size, fill, line, heavy = 0.22, turn = 0, most = Infinity, align = 'center', shade, alpha = 1 }: Lettering): void {
  if (size <= 0 || alpha <= 0) return;
  const EM = 100;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.font = `400 ${EM}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const scale = Math.min(size / EM, most / ctx.measureText(text).width);
  ctx.scale(scale, scale);
  if (shade) {
    ctx.fillStyle = ctx.strokeStyle = shade;
    ctx.lineWidth = EM * heavy;
    ctx.strokeText(text, EM * 0.09, EM * 0.1);
  }
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = EM * heavy;
    ctx.strokeText(text, 0, 0);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
export function widthOf(ctx: Ink, text: string, size: number): number {
  ctx.save();
  ctx.font = `400 100px ${FONT}`;
  const w = (ctx.measureText(text).width * size) / 100;
  ctx.restore();
  return w;
}
