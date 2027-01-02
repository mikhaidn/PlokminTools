/** The egg, in every state it can be in, and the few things everything else is drawn with. All sizes in units, like the rest of the world. */
import type { Line } from './line.ts';

export const INK = '#1c1412';
export const SHELL = '#fff6e4';
/** Only what is inside an egg is this colour. */
export const YOLK = '#ffb000';
export const HOT = '#ff5a1f';
export const IRON = '#241a19';
export const SOUP = '#c9331d';
export const CREAM = '#f7ead2';
export const FONT = "'Caprasimo', 'Cooper Black', Georgia, serif";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function shape(ctx: Ctx): void {
  ctx.beginPath();
  ctx.moveTo(0, -0.55);
  ctx.bezierCurveTo(0.24, -0.55, 0.44, -0.14, 0.44, 0.1);
  ctx.bezierCurveTo(0.44, 0.36, 0.25, 0.51, 0, 0.51);
  ctx.bezierCurveTo(-0.25, 0.51, -0.44, 0.36, -0.44, 0.1);
  ctx.bezierCurveTo(-0.44, -0.14, -0.24, -0.55, 0, -0.55);
  ctx.closePath();
}

export interface Mood {
  /** 0 is calm, 1 is sure that this is it. */
  worry: number;
  /** Where it looks, -1 to 1 each way, as the screen has it. */
  look?: { x: number; y: number };
  /** In ms, for blinking. */
  time: number;
  /** So that two of them don't blink together. */
  seed?: number;
  glad?: boolean;
}

function face(ctx: Ctx, turn: number, { worry, look = { x: 0, y: 0 }, time, seed = 0, glad }: Mood): void {
  const blink = (time + seed * 1700) % 3400 < 130;
  const wide = 0.055 + 0.035 * worry;
  // It looks where the screen says, however it is turned itself.
  const [c, s] = [Math.cos(-turn), Math.sin(-turn)];
  const [lx, ly] = [(c * look.x - s * look.y) * 0.03, (s * look.x + c * look.y) * 0.03];
  ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = INK;
  for (const side of [-1, 1]) {
    const x = side * 0.15;
    if (glad || blink) {
      ctx.lineWidth = 0.045;
      ctx.beginPath();
      if (glad) ctx.arc(x, 0.02, 0.065, Math.PI, TAU);
      else {
        ctx.moveTo(x - 0.06, 0);
        ctx.lineTo(x + 0.06, 0);
      }
      ctx.stroke();
      continue;
    }
    if (worry > 0.35) {
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(x, 0, wide + 0.035, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
    }
    ctx.beginPath();
    ctx.arc(x + lx, ly, worry > 0.35 ? 0.045 : wide, 0, TAU);
    ctx.fill();
    if (worry > 0.15) {
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(x - side * 0.07, -0.13 - 0.07 * worry);
      ctx.lineTo(x + side * 0.07, -0.13);
      ctx.stroke();
    }
  }
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  if (glad) ctx.arc(0, 0.11, 0.09, 0.15, Math.PI - 0.15);
  else if (worry > 0.7) ctx.ellipse(0, 0.2, 0.06, 0.08, 0, 0, TAU);
  else if (worry > 0.3) ctx.arc(0, 0.26, 0.07, Math.PI + 0.3, TAU - 0.3);
  else {
    ctx.moveTo(-0.05, 0.17);
    ctx.lineTo(0.05, 0.17);
  }
  ctx.stroke();
}

export function drawEgg(ctx: Ctx, x: number, y: number, a: number, mood: Mood): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  shape(ctx);
  ctx.fillStyle = SHELL;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // The shade stays below, however it lies.
  ctx.rotate(-a);
  ctx.fillStyle = '#e9cfae';
  ctx.beginPath();
  ctx.arc(0, 0, 0.9, 0, TAU);
  ctx.arc(-0.1, -0.16, 0.56, 0, TAU, true);
  ctx.fill('evenodd');
  ctx.restore();
  shape(ctx);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.07;
  ctx.stroke();
  face(ctx, a, mood);
  ctx.restore();
}

export function drawMelon(ctx: Ctx, x: number, y: number, a: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = '#4f9a4a';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.rotate(a);
  ctx.strokeStyle = '#2b6634';
  ctx.lineWidth = r * 0.2;
  for (const bend of [-0.85, -0.4, 0.05, 0.5, 0.95]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.abs(bend) * r, r, 0, bend < 0 ? Math.PI / 2 : -Math.PI / 2, bend < 0 ? Math.PI * 1.5 : Math.PI / 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#c9b06a';
  ctx.beginPath();
  ctx.arc(0, -r * 0.92, r * 0.16, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgb(255 255 255 / 0.35)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.5, r * 0.24, r * 0.13, -0.7, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.09;
  ctx.stroke();
  ctx.restore();
}

/** What is left of it. `t` is how long ago, in seconds. On its back, seen a little from above. */
export function drawFried(ctx: Ctx, x: number, y: number, a: number, t: number, time: number, wet = false): void {
  const open = Math.min(1, t / 0.16);
  const wobble = Math.exp(-t * 5) * Math.sin(t * 34) * 0.16;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(open * (1 + wobble), 1 - wobble);
  if (wet) ctx.translate(0, 0.06 * Math.sin(time / 260));
  ctx.beginPath();
  ctx.moveTo(-1.05, 0.02);
  ctx.bezierCurveTo(-1.12, -0.2, -0.78, -0.2, -0.62, -0.17);
  ctx.bezierCurveTo(-0.4, -0.32, 0.3, -0.3, 0.5, -0.18);
  ctx.bezierCurveTo(0.76, -0.24, 1.14, -0.16, 1.06, 0.03);
  ctx.bezierCurveTo(0.9, 0.14, 0.5, 0.08, 0.3, 0.1);
  ctx.bezierCurveTo(0, 0.16, -0.3, 0.07, -0.5, 0.1);
  ctx.bezierCurveTo(-0.8, 0.15, -1, 0.1, -1.05, 0.02);
  ctx.closePath();
  ctx.fillStyle = '#fffdf6';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.07;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -0.17, 0.42, 0.36, 0, Math.PI, 0);
  ctx.bezierCurveTo(0.42, -0.04, -0.42, -0.04, -0.42, -0.17);
  ctx.fillStyle = YOLK;
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgb(255 255 255 / 0.85)';
  ctx.lineWidth = 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -0.16, 0.28, Math.PI + 0.35, Math.PI + 1);
  ctx.stroke();
  // It isn't angry. It is disappointed.
  ctx.strokeStyle = ctx.fillStyle = INK;
  for (const side of [-1, 1]) {
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(side * 0.15 - 0.07, -0.3);
    ctx.lineTo(side * 0.15 + 0.07, -0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * 0.15, -0.28, 0.045, 0, Math.PI);
    ctx.fill();
  }
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.moveTo(-0.05, -0.15);
  ctx.lineTo(0.06, -0.16);
  ctx.stroke();
  ctx.restore();
}

export function trace(ctx: Ctx, line: Line): void {
  ctx.beginPath();
  if (line.length === 2) line = [...line, line[0]! + 0.001, line[1]!];
  // Through the middles, so that what a finger did looks as round as it was meant.
  ctx.moveTo(line[0]!, line[1]!);
  for (let i = 2; i < line.length - 2; i += 2) ctx.quadraticCurveTo(line[i]!, line[i + 1]!, (line[i]! + line[i + 2]!) / 2, (line[i + 1]! + line[i + 3]!) / 2);
  ctx.lineTo(line[line.length - 2]!, line[line.length - 1]!);
}
/** A line as a fat enamelled pipe. */
export function drawPipe(ctx: Ctx, line: Line, colour: string, thick: number): void {
  if (line.length < 2) return;
  ctx.lineCap = ctx.lineJoin = 'round';
  trace(ctx, line);
  ctx.strokeStyle = INK;
  ctx.lineWidth = thick + 0.13;
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.lineWidth = thick;
  ctx.stroke();
}
export function drawShine(ctx: Ctx, line: Line, thick: number): void {
  if (line.length < 2) return;
  ctx.save();
  ctx.translate(-0.045, -0.05);
  trace(ctx, line);
  ctx.strokeStyle = 'rgb(255 255 255 / 0.55)';
  ctx.lineWidth = thick * 0.2;
  ctx.stroke();
  ctx.restore();
}

/** Large letters with an edge. `size` in the units of the canvas as it is now. Returns how much it had to shrink. */
export function letter(ctx: Ctx, text: string, x: number, y: number, size: number, { fill = CREAM, edge = INK, most = Infinity, align = 'center' as CanvasTextAlign, heavy = 0.2 } = {}): number {
  ctx.font = `${size}px ${FONT}`;
  const fit = Math.min(1, most / Math.max(1, ctx.measureText(text).width));
  ctx.font = `${size * fit}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  if (heavy) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = size * fit * heavy;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  return fit;
}
/** Breaks a text into lines that fit. */
export function wrap(ctx: Ctx, text: string, most: number): string[] {
  const lines: string[] = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (ctx.measureText(longer).width > most && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  return lines;
}
