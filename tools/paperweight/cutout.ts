/** Cuts a drawing out of its sheet: a paper figure with a white edge, as if somebody had been round it with scissors. */
import { COLOURS, type Ink } from '../../src/drawing/ink.ts';
import { paint } from '../../src/drawing/paint.ts';

export interface Cutout {
  picture: HTMLCanvasElement;
  width: number;
  height: number;
}

const SIZE = 800;
const EDGE = 15;
/** Where its shadow falls. */
const SHADOW = 9;
const PAPER = COLOURS.at(-1)!.css;

const sheet = (size: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
};

/** Null when there is nothing to see. */
export function cutOut(ink: Ink): Cutout | null {
  const full = SIZE + 2 * (EDGE + SHADOW);
  const drawing = sheet(SIZE);
  paint(drawing.canvas, ink);
  // The eraser is paint the colour of the paper, so look at the colours rather than at what is covered.
  const under = drawing.ctx;
  under.globalCompositeOperation = 'destination-over';
  under.fillStyle = PAPER;
  under.fillRect(0, 0, SIZE, SIZE);
  const seen = under.getImageData(0, 0, SIZE, SIZE);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(PAPER.slice(i, i + 2), 16)) as [number, number, number];
  for (let i = 0; i < seen.data.length; i += 4) {
    const off = Math.abs(seen.data[i]! - r) + Math.abs(seen.data[i + 1]! - g) + Math.abs(seen.data[i + 2]! - b);
    seen.data[i + 3] = off > 60 ? 255 : 0;
  }
  const marks = sheet(SIZE);
  marks.ctx.putImageData(seen, 0, 0);

  // The scissors keep their distance.
  const mask = sheet(full);
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * 2 * Math.PI;
    mask.ctx.drawImage(marks.canvas, EDGE + SHADOW + EDGE * Math.cos(angle), EDGE + SHADOW + EDGE * Math.sin(angle));
  }
  const cut = mask.ctx.getImageData(0, 0, full, full);
  const box = fillInside(cut);
  if (!box) return null;
  mask.ctx.putImageData(cut, 0, 0);
  mask.ctx.globalCompositeOperation = 'source-in';
  mask.ctx.fillStyle = PAPER;
  mask.ctx.fillRect(0, 0, full, full);
  mask.ctx.globalCompositeOperation = 'source-atop';
  mask.ctx.drawImage(drawing.canvas, EDGE + SHADOW, EDGE + SHADOW);

  const picture = document.createElement('canvas');
  const width = (picture.width = box.right - box.left + 1 + SHADOW);
  const height = (picture.height = box.bottom - box.top + 1);
  const ctx = picture.getContext('2d')!;
  ctx.drawImage(mask.canvas, SHADOW - box.left, -box.top);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgb(40 12 40 / 0.4)';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(mask.canvas, -box.left, -box.top);
  return { picture, width, height };
}

/** Whatever the outside can't reach is paper too. Returns how far the figure goes, or null for an empty one. */
function fillInside({ data, width, height }: ImageData): { left: number; top: number; right: number; bottom: number } | null {
  const outside = new Uint8Array(width * height);
  const next = [0];
  outside[0] = 1;
  while (next.length) {
    const at = next.pop()!;
    const x = at % width;
    for (const to of [x ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
      if (to < 0 || to >= outside.length || outside[to] || data[to * 4 + 3]! > 127) continue;
      outside[to] = 1;
      next.push(to);
    }
  }
  const box = { left: width, top: height, right: -1, bottom: -1 };
  for (let at = 0; at < outside.length; at++) {
    if (outside[at]) continue;
    data[at * 4 + 3] = 255;
    const [x, y] = [at % width, Math.floor(at / width)];
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  }
  return box.right < 0 ? null : box;
}
