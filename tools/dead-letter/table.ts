/**
 * The picture of the board, the planchette and everybody's hands. The big screen and the phones draw
 * with the same strokes. Everything is in board radiuses around 0, 0: the caller moves and scales.
 */
import { letterSpot, type Spot } from './board.ts';
import { effort, type Frame } from './game.ts';

export const INK = '#16130f';
const PAPER = '#efe3c8';
const BRASS = '#c9973f';
const RED = '#b3202c';
const FACE = '"Besley Variable", Georgia, serif';
/** How far the board goes beyond the letters. */
export const RIM = 1.27;
const LENS = 0.17;

function circle(ctx: CanvasRenderingContext2D, r: number, x = 0, y = 0): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** Card with a black edge, like notepaper for a house in mourning, and the letters round it like a postmark. */
export function paintBoard(ctx: CanvasRenderingContext2D, letters: string): void {
  ctx.save();
  circle(ctx, RIM);
  ctx.fillStyle = INK;
  ctx.fill();
  circle(ctx, RIM - 0.045);
  ctx.fillStyle = PAPER;
  ctx.fill();
  const glow = ctx.createRadialGradient(0, -0.15, 0.1, 0, 0, RIM);
  glow.addColorStop(0, 'rgb(255 250 232 / 0.9)');
  glow.addColorStop(1, 'rgb(190 160 104 / 0.34)');
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.008;
  circle(ctx, RIM - 0.075);
  ctx.stroke();
  ctx.lineWidth = 0.012;
  circle(ctx, 0.74);
  ctx.stroke();
  ctx.lineWidth = 0.005;
  circle(ctx, 0.715);
  ctx.stroke();

  // Four wavy lines, as on a cancelled stamp.
  ctx.save();
  circle(ctx, 0.7);
  ctx.clip();
  ctx.strokeStyle = 'rgb(32 48 79 / 0.17)';
  ctx.lineWidth = 0.02;
  for (const y of [-0.3, -0.1, 0.1, 0.3]) {
    ctx.beginPath();
    for (let x = -0.72; x <= 0.72; x += 0.03) ctx.lineTo(x, y + Math.sin(x * 13) * 0.035);
    ctx.stroke();
  }
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // Small sizes lose their shape in some browsers, so the type is set large and scaled down.
  ctx.fillStyle = INK;
  [...letters].forEach((c, i) => {
    const { x, y } = letterSpot(i, letters.length);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.01, 0.01);
    ctx.font = `900 27px ${FACE}`;
    ctx.fillText(c, 0, 9.5);
    ctx.restore();
    const mid = letterSpot(i + 0.5, letters.length);
    circle(ctx, 0.014, mid.x, mid.y);
    ctx.fill();
  });
  ctx.restore();
}

export interface Look {
  at: Spot;
  /** Which way its tip points, in radians, 0 to the right. */
  turn: number;
  rest: number;
  unrest: number;
}
/** The tip points out from the middle. Close to the middle it stays how it was. */
export function turnFor(at: Spot, before: number): number {
  const far = Math.hypot(at.x, at.y);
  if (far < 0.06) return before;
  const want = Math.atan2(at.y, at.x);
  const off = Math.atan2(Math.sin(want - before), Math.cos(want - before));
  return before + off * Math.min(0.2, far * 0.3);
}

/** Lacquered wood with a glass to read through. `board` is the finished board as a picture, for what is under the glass. */
export function paintPlanchette(ctx: CanvasRenderingContext2D, { at, turn, rest, unrest }: Look, board: CanvasImageSource | null): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.save();
  ctx.rotate(turn);
  const shape = new Path2D('M.3 0C.24 .13 .12 .215 0 .225C-.16 .24 -.3 .26 -.42 .2C-.52 .14 -.5 .04 -.44 0C-.5 -.04 -.52 -.14 -.42 -.2C-.3 -.26 -.16 -.24 0 -.225C.12 -.215 .24 -.13 .3 0Z');
  ctx.save();
  ctx.translate(0.015, 0.03);
  ctx.fillStyle = 'rgb(20 14 6 / 0.34)';
  ctx.fill(shape);
  ctx.restore();
  ctx.fillStyle = '#1d1815';
  ctx.fill(shape);
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 0.014;
  ctx.save();
  ctx.scale(0.9, 0.86);
  ctx.stroke(shape);
  ctx.restore();
  for (const y of [-0.12, 0.12]) {
    circle(ctx, 0.022, -0.4, y);
    ctx.fillStyle = BRASS;
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  circle(ctx, LENS);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.clip();
  if (board) {
    const zoom = 1.35;
    ctx.translate(-at.x * zoom, -at.y * zoom);
    ctx.drawImage(board, -RIM * zoom, -RIM * zoom, 2 * RIM * zoom, 2 * RIM * zoom);
    ctx.translate(at.x * zoom, at.y * zoom);
  }
  ctx.fillStyle = `rgb(179 32 44 / ${0.3 * unrest})`;
  ctx.fillRect(-LENS, -LENS, 2 * LENS, 2 * LENS);
  ctx.beginPath();
  ctx.ellipse(-0.06, -0.085, 0.06, 0.028, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgb(255 255 255 / 0.5)';
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 0.03;
  ctx.strokeStyle = BRASS;
  circle(ctx, LENS);
  ctx.stroke();
  if (rest > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, LENS + 0.004, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rest);
    ctx.strokeStyle = RED;
    ctx.lineWidth = 0.05;
    ctx.stroke();
  }
  ctx.restore();
}

/** A white glove with one finger out, lying at 0, 0 and coming from the left. */
function glove(ctx: CanvasRenderingContext2D, cuff: string): void {
  ctx.lineJoin = ctx.lineCap = 'round';
  const line = (width: number, colour: string, path: () => void) => {
    ctx.beginPath();
    path();
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const finger = () => (ctx.moveTo(-0.12, -0.02), ctx.lineTo(0, 0));
  const fist = () => (ctx.moveTo(-0.19, 0.005), ctx.lineTo(-0.14, 0.012));
  const sleeve = () => (ctx.moveTo(-0.33, 0), ctx.lineTo(-0.27, 0));
  line(0.15, INK, sleeve);
  line(0.118, cuff, sleeve);
  line(0.13, INK, fist);
  line(0.066, INK, finger);
  line(0.1, '#fffaf0', fist);
  line(0.038, '#fffaf0', finger);
  line(0.01, INK, () => (ctx.moveTo(-0.17, 0.03), ctx.lineTo(-0.12, 0.035)));
}

export interface Hand {
  colour: string;
  /** 1 when it lies on the planchette, 0 when it has let go. In between on the way. */
  on: number;
}
/** Everybody's hands, side by side behind the planchette, so that the letter in front of it can be read. */
export function paintHands(ctx: CanvasRenderingContext2D, { at, turn }: Look, hands: readonly Hand[]): void {
  const spread = Math.min(3.9, 0.62 * hands.length);
  hands.forEach(({ colour, on }, i) => {
    const way = turn + Math.PI + (hands.length > 1 ? (i / (hands.length - 1) - 0.5) * spread : 0);
    const off = 1 - on;
    ctx.save();
    ctx.globalAlpha = 1 - off * 0.35;
    ctx.translate(at.x, at.y);
    // They hold the wide end, not the glass.
    ctx.translate(Math.cos(turn) * -0.13, Math.sin(turn) * -0.13);
    ctx.rotate(way);
    ctx.translate(0.13 + off * 0.24, 0);
    ctx.rotate(Math.PI + off * 0.5);
    glove(ctx, colour);
    ctx.restore();
  });
}

export interface Puller {
  name: string;
  colour: string;
  fake: boolean;
}
/** The truth about one letter: a thread from the planchette to every finger. */
export function paintThreads(ctx: CanvasRenderingContext2D, frame: Frame, who: readonly Puller[], size: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  // Fakes on top.
  const order = who.map((_, i) => i).toSorted((a, b) => Number(who[a]!.fake) - Number(who[b]!.fake));
  const names: { name: string; fake: boolean; x: number; y: number; wide: number }[] = [];
  for (const i of order) {
    const finger = frame.fingers[i];
    const { name, colour, fake } = who[i]!;
    if (!finger) continue;
    const hard = effort(frame, i);
    const line = (width: number, stroke: string) => {
      ctx.beginPath();
      ctx.moveTo(frame.at.x, frame.at.y);
      ctx.lineTo(finger.x, finger.y);
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };
    line(0.026 + 0.05 * hard, INK);
    line(0.01 + 0.045 * hard, fake ? RED : colour);
    circle(ctx, fake ? 0.06 : 0.042, finger.x, finger.y);
    ctx.fillStyle = fake ? RED : colour;
    ctx.fill();
    ctx.lineWidth = 0.014;
    ctx.strokeStyle = INK;
    ctx.stroke();
    if (fake || hard >= 0.15) names.push({ name, fake, x: finger.x, y: finger.y - 0.09, wide: name.length * size * 0.32 });
  }
  // Names that would lie on top of each other go above one another, the fakes' next to their fingers.
  const placed: typeof names = [];
  for (const tag of names.toReversed()) {
    while (placed.some((p) => Math.abs(p.x - tag.x) < p.wide + tag.wide && Math.abs(p.y - tag.y) < size * 1.05)) tag.y -= size * 0.25;
    placed.push(tag);
    ctx.save();
    ctx.translate(tag.x, tag.y);
    // Small sizes lose their shape in some browsers, so the type is set large and scaled down.
    ctx.scale(size / 20, size / 20);
    ctx.font = `800 20px ${FACE}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = PAPER;
    ctx.strokeText(tag.name, 0, 0);
    ctx.fillStyle = tag.fake ? RED : INK;
    ctx.fillText(tag.name, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

/** Rings the letter it should have been, and the one it became. */
export function paintAnswer(ctx: CanvasRenderingContext2D, letters: string, truth: string, got: string): void {
  for (const [c, colour] of got === truth ? [[truth, '#20304f']] : [[truth, '#20304f'], [got, RED]]) {
    const { x, y } = letterSpot(letters.indexOf(c!), letters.length);
    circle(ctx, 0.185, x, y);
    ctx.lineWidth = 0.022;
    ctx.strokeStyle = colour!;
    ctx.stroke();
  }
}

/** Plays a letter back. Long ones go faster, and the end stays for a moment. */
export function frameAt(frames: readonly Frame[], ms: number): Frame | undefined {
  const long = Math.max(4200, Math.min(7000, frames.length * 100));
  const t = Math.min(1, Math.max(0, ms) / long) * (frames.length - 1);
  const [a, b] = [frames[Math.floor(t)], frames[Math.ceil(t)]];
  if (!a || !b) return a;
  const mix = (p: Spot, q: Spot): Spot => ({ x: p.x + (q.x - p.x) * (t % 1), y: p.y + (q.y - p.y) * (t % 1) });
  return { at: mix(a.at, b.at), fingers: a.fingers.map((f, i) => (f && b.fingers[i] ? mix(f, b.fingers[i]!) : f)) };
}

/** The board as a picture of its own, painted again only when the letters or the size change. */
export class BoardPicture {
  private readonly canvas = document.createElement('canvas');
  private made = '';
  get(letters: string, pixels: number): HTMLCanvasElement {
    const size = Math.max(2, Math.round(pixels));
    const key = `${letters} ${size}`;
    if (key !== this.made) {
      this.made = key;
      this.canvas.width = this.canvas.height = size;
      const ctx = this.canvas.getContext('2d')!;
      ctx.translate(size / 2, size / 2);
      ctx.scale(size / 2 / RIM, size / 2 / RIM);
      paintBoard(ctx, letters);
    }
    return this.canvas;
  }
  /** The type has arrived. */
  refresh(): void {
    this.made = '';
  }
}
