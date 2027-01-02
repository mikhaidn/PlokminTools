/** The colours, read once from style.css, and small pictures that are drawn so often that they are kept. */
import type { StageId } from './stages.ts';

export interface Air {
  high: string;
  low: string;
  far: string;
  mid: string;
  near: string;
  rim: string;
  light: string;
}
export interface Colours {
  ink: string;
  paper: string;
  lamp: string;
  hot: string;
  ember: string;
  dust: string;
  bubble: string;
  coal: string;
  iron: string;
  ironLit: string;
  brass: string;
  red: string;
  velvet: string;
  velvetLit: string;
  leaf: string;
  sea: string;
  ghost: string;
  players: readonly string[];
  air: Readonly<Record<StageId, Air>>;
}
const STAGE_IDS: readonly StageId[] = ['yard', 'orchard', 'tide', 'line'];

export function readColours(el: HTMLElement): Colours {
  const css = getComputedStyle(el);
  const get = (name: string) => css.getPropertyValue(`--${name}`).trim();
  const air = (id: StageId): Air => ({ high: get(`nf-${id}-high`), low: get(`nf-${id}-low`), far: get(`nf-${id}-far`), mid: get(`nf-${id}-mid`), near: get(`nf-${id}-near`), rim: get(`nf-${id}-rim`), light: get(`nf-${id}-light`) });
  return {
    ink: get('nf-ink'), paper: get('nf-paper'), lamp: get('nf-lamp'), hot: get('nf-hot'), ember: get('nf-ember'), dust: get('nf-dust'), bubble: get('nf-bubble'), coal: get('nf-coal'),
    iron: get('nf-iron'), ironLit: get('nf-iron-lit'), brass: get('nf-brass'), red: get('nf-red'), velvet: get('nf-velvet'), velvetLit: get('nf-velvet-lit'), leaf: get('nf-leaf'), sea: get('nf-sea'), ghost: get('nf-ghost'),
    players: Array.from({ length: 8 }, (_, i) => get(`player-${i + 1}`)),
    air: Object.fromEntries(STAGE_IDS.map((id) => [id, air(id)])) as Record<StageId, Air>,
  };
}

/** The same number for the same place, 0 to 1. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** A colour that lets this much through. By hand, because a TV's browser may not know `color-mix`. */
export function faint(colour: string, alpha: number): string {
  const n = parseInt(colour.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const glows = new Map<string, HTMLCanvasElement>();
const GLOW = 64;
/** A soft round light. Kept by colour. */
export function glowOf(colour: string): HTMLCanvasElement {
  let made = glows.get(colour);
  if (!made) {
    made = Object.assign(document.createElement('canvas'), { width: GLOW, height: GLOW });
    const c = made.getContext('2d')!;
    const mid = GLOW / 2;
    c.fillStyle = colour;
    c.fillRect(0, 0, GLOW, GLOW);
    // The colour everywhere, and only how much of it there is changes.
    const fade = c.createRadialGradient(mid, mid, 0, mid, mid, mid);
    for (const [at, a] of [[0, 1], [0.25, 0.55], [0.55, 0.18], [1, 0]] as const) fade.addColorStop(at, `rgb(0 0 0 / ${a})`);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = fade;
    c.fillRect(0, 0, GLOW, GLOW);
    glows.set(colour, made);
  }
  return made;
}
export function glow(c: CanvasRenderingContext2D, colour: string, x: number, y: number, r: number, alpha = 1): void {
  const before = c.globalAlpha;
  c.globalAlpha = before * alpha;
  c.globalCompositeOperation = 'lighter';
  c.drawImage(glowOf(colour), x - r, y - r, r * 2, r * 2);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = before;
}

/** Filled, with an outline in ink. */
export function cut(c: CanvasRenderingContext2D, fill: string, ink: string, width = 1.6): void {
  c.fillStyle = fill;
  c.fill();
  if (!width) return;
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke();
}
export function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
}
export function shape(c: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], close = true): void {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (close) c.closePath();
}
export function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 0): void {
  c.beginPath();
  // Older TVs have no rounded rectangles.
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
