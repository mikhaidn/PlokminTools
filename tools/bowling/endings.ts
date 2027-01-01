/** What is acted out around a verdict. Each takes the seconds since it began, and `still` for somebody who wants less motion. */
import { ballFace, turkey, wholePin } from './faces.ts';
import { chance, clamp, kana, pop, rays, star, TAU, twinkle, words, type Colors, type Ink } from './ink.ts';
import type { Box } from './view.ts';

/** The pins take off. Most become a twinkle in the sky, and some come right at you. */
export function blast(ctx: Ink, c: Colors, box: Box, t: number): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  const flight = t / 0.95;
  for (let i = 0; i < 10; i++) {
    const close = i % 4 === 1;
    const side = i % 2 ? 1 : -1;
    const spin = (t * (7 + 6 * chance(i, 1)) + i) * side;
    const u = close ? t / 0.62 : flight - 0.12 * chance(i, 3);
    const gone = 1 - (1 - clamp(u)) ** 2;
    const goal = [x + w * (0.5 + side * (close ? 0.75 : 0.2 + 0.27 * chance(i, 5))), y + h * (close ? 0.9 : 0.1 + 0.26 * chance(i, 7))] as const;
    const from = x + w * (0.5 + side * 0.34 * chance(i, 9));
    const at = [from + (goal[0] - from) * gone, y + h * 0.72 + (goal[1] - y - h * 0.72) * gone] as const;
    if (u < 1) {
      const tall = size * (close ? 0.25 + 1.1 * clamp(u) ** 2 : 0.42 * (1 - clamp(u)) + 0.02);
      ctx.save();
      ctx.translate(...at);
      ctx.rotate(spin);
      wholePin(ctx, c, tall, 'dizzy');
      ctx.restore();
    } else if (!close) twinkle(ctx, goal[0], goal[1], size * 0.085 * Math.sin(clamp((u - 1) / 0.35) * Math.PI), c.paper, c.ink);
  }
  const ping = clamp((t - 0.95) / 0.12) * clamp((1.6 - t) / 0.15);
  if (ping > 0) [...'キラーン'].forEach((ch, i) => kana(ctx, ch, x + w * (0.66 + i * 0.075), y + h * (0.25 - i * 0.02), size * 0.06 * ping, c.ink, c.paper, -0.15));
}

/** The picture is cut in two, and the halves slide apart. `cut` is what it was. */
export function slash(ctx: Ink, c: Colors, box: Box, t: number, cut: CanvasImageSource): void {
  const { x, y, w, h } = box;
  const [mx, my] = [x + w / 2, y + h / 2];
  const far = Math.hypot(w, h);
  const angle = -0.36;
  const apart = clamp((t - 0.2) / 0.34) ** 2;
  if (apart < 1)
    for (const side of [-1, 1]) {
      ctx.save();
      // Along the cut, and away from it.
      ctx.translate(mx, my);
      ctx.rotate(angle);
      ctx.translate(side * apart * far * 0.3, side * apart * far * 0.62);
      ctx.beginPath();
      ctx.rect(-far, side < 0 ? -far : 0, far * 2, far);
      ctx.clip();
      ctx.rotate(-angle);
      ctx.drawImage(cut, -w / 2, -h / 2, w, h);
      ctx.restore();
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(angle);
      ctx.translate(side * apart * far * 0.3, side * apart * far * 0.62);
      ctx.fillStyle = c.paper;
      ctx.fillRect(-far, -far * 0.004, far * 2, far * 0.008);
      ctx.restore();
    }
  // The blade itself, gone before you have seen it.
  const draw = clamp(t / 0.09);
  const thin = clamp((0.34 - t) / 0.24);
  if (thin > 0) {
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(angle);
    for (const [thick, fill] of [[0.034, c.ink], [0.022, c.paper]] as const) {
      ctx.beginPath();
      ctx.moveTo(-far * 0.6, 0);
      ctx.quadraticCurveTo(0, -far * thick * thin, far * (1.2 * draw - 0.6), 0);
      ctx.quadraticCurveTo(0, far * thick * thin, -far * 0.6, 0);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.restore();
  }
  const size = Math.min(w, h) * 0.17;
  ctx.globalAlpha = clamp((0.52 - t) / 0.12);
  [...'ズバッ'].forEach((ch, i) => kana(ctx, ch, mx + (i - 1) * size * 1.25, my - h * 0.24 - i * size * 0.3, size * pop(t / 0.14 - i * 0.3), c.ink, c.hot, -0.2));
  ctx.globalAlpha = 1;
}

/** What is behind a spare once the picture has come apart. */
export function afterSlash(ctx: Ink, c: Colors, box: Box, t: number, turn: number): void {
  const [x, y, far] = [box.x + box.w / 2, box.y + box.h * 0.53, Math.hypot(box.w, box.h)];
  ctx.fillStyle = c['nice-deep'];
  ctx.fillRect(box.x, box.y, box.w, box.h);
  rays(ctx, x, y, far, 14, -turn, c.nice);
  const size = Math.min(far, box.w * 1.25) * clamp(t / 0.3);
  star(ctx, x, y, size * 0.22, size * 0.34, 16, 6, c.ink);
  star(ctx, x, y, size * 0.205, size * 0.32, 16, 6, c.paper);
}

/** The ball's soul leaves it, and a leaf blows by. */
export function ghost(ctx: Ink, c: Colors, box: Box, t: number, color: string, out: number, still: boolean): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  const rise = still ? 0.6 : 1 - Math.exp(-t * 1.5);
  ctx.globalAlpha = 0.92 * out * clamp(t / 0.25);
  const sway = still ? 0 : Math.sin(t * 3.4);
  ballFace(ctx, c, x + w * (0.84 + 0.025 * sway), y + h * (0.98 - 0.52 * rise), size * 0.085, color, 'soul', 0.12 * sway);
  ctx.globalAlpha = out;
  if (still) return;
  const along = t / 1.7;
  const [lx, ly] = [x + w * (1.05 - 1.15 * along), y + h * (0.86 - 0.12 * Math.abs(Math.sin(along * 9)))];
  ctx.save();
  ctx.translate(lx, ly);
  ctx.rotate(-t * 6);
  ctx.beginPath();
  ctx.moveTo(-size * 0.045, 0);
  ctx.quadraticCurveTo(0, -size * 0.04, size * 0.045, 0);
  ctx.quadraticCurveTo(0, size * 0.04, -size * 0.045, 0);
  ctx.fillStyle = c['gold-deep'];
  ctx.fill();
  ctx.lineWidth = size * 0.007;
  ctx.strokeStyle = c.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.065, 0);
  ctx.lineTo(size * 0.03, 0);
  ctx.stroke();
  ctx.restore();
  // The wind that carries it.
  ctx.lineWidth = size * 0.006;
  ctx.strokeStyle = c.paper;
  for (const k of [0, 1, 2]) {
    const [sx, sy] = [lx + size * (0.12 + 0.07 * k), ly + size * (k - 1) * 0.06];
    ctx.beginPath();
    ctx.moveTo(sx + size * 0.34, sy);
    ctx.bezierCurveTo(sx + size * 0.2, sy - size * 0.02, sx + size * 0.1, sy + size * 0.02, sx, sy);
    ctx.stroke();
  }
}

/** The screen has taken it badly. */
export function cracks(ctx: Ink, c: Colors, box: Box, x: number, y: number, t: number): void {
  const far = Math.hypot(box.w, box.h);
  const grown = clamp(t / 0.14);
  const path = new Path2D();
  for (let i = 0; i < 11; i++) {
    let a = ((i + chance(i, 2) * 0.7) / 11) * TAU;
    let [px, py] = [x, y];
    path.moveTo(px, py);
    for (let k = 0; k < 7; k++) {
      a += (chance(i * 9 + k, 4) - 0.5) * 0.7;
      const long = far * 0.11 * grown * (0.5 + chance(i * 7 + k, 6));
      [px, py] = [px + long * Math.cos(a), py + long * Math.sin(a)];
      path.lineTo(px, py);
      if (chance(i * 5 + k, 8) > 0.62) {
        const b = a + (k % 2 ? 0.9 : -0.9);
        path.lineTo(px + long * 0.7 * Math.cos(b), py + long * 0.7 * Math.sin(b));
        path.moveTo(px, py);
      }
    }
  }
  ctx.lineJoin = 'miter';
  for (const [wide, style] of [[0.009, c.ink], [0.0035, c.paper]] as const) {
    ctx.lineWidth = far * wide;
    ctx.strokeStyle = style;
    ctx.stroke(path);
  }
  ctx.lineJoin = 'round';
}

/** The ball leans into the picture from a lower corner to see how that went. */
export function onlooker(ctx: Ink, c: Colors, box: Box, t: number, color: string, mood: 'wink' | 'stars' | 'awkward', still: boolean): void {
  const r = Math.min(box.w, box.h) * 0.13;
  const up = still ? 1 : pop((t - 0.25) / 0.3) * clamp((t - 0.25) / 0.05);
  const bounce = still || mood === 'awkward' ? 0 : Math.abs(Math.sin(t * 7)) * r * 0.25;
  ballFace(ctx, c, box.x + box.w * 0.13 + r * 0.2, box.y + box.h + r * 1.2 - up * r * 2.3 - bounce, r, color, mood, still ? 0 : Math.sin(t * 7) * 0.12);
}

export function strut(ctx: Ink, c: Colors, box: Box, t: number, still: boolean): void {
  const h = Math.min(box.w, box.h) * 0.46;
  const up = still ? 1 : pop((t - 0.3) / 0.35) * clamp((t - 0.3) / 0.05);
  ctx.save();
  ctx.translate(box.x + box.w * 0.84, box.y + box.h + h * 0.5 - up * h * 0.88 - (still ? 0 : Math.abs(Math.sin(t * 6)) * h * 0.06));
  ctx.rotate(still ? 0 : Math.sin(t * 6) * 0.1);
  turkey(ctx, c, h);
  ctx.restore();
}

/** Old photograph, and an arrow. */
export function toBeContinued(ctx: Ink, c: Colors, box: Box, t: number, family: string, still: boolean): void {
  ctx.globalCompositeOperation = 'color';
  ctx.globalAlpha = 0.9 * clamp(t / 0.12);
  ctx.fillStyle = c.sepia;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const wide = Math.min(box.w * 0.72, box.h * 0.75);
  const h = wide * 0.16;
  const slide = still ? 1 : 1 - (1 - clamp((t - 0.1) / 0.28)) ** 3;
  ctx.save();
  ctx.translate(box.x + box.w * 0.04 - (1 - slide) * wide * 1.2, box.y + box.h * 0.86);
  const arrow = new Path2D();
  for (const [ax, ay] of [[0, 0], [1.1, -1], [1.1, -0.58], [wide / h, -0.58], [wide / h, 0.58], [1.1, 0.58], [1.1, 1]] as const) arrow.lineTo(ax * h, ay * h);
  arrow.closePath();
  ctx.lineWidth = h * 0.16;
  ctx.strokeStyle = c.ink;
  ctx.stroke(arrow);
  ctx.fillStyle = c.sepia;
  ctx.fill(arrow);
  words(ctx, 'TO BE CONTINUED', wide / 2 + h * 0.45, h * 0.04, h * 0.62, wide - h * 1.9, family, c.paper, c.ink);
  ctx.restore();
}
