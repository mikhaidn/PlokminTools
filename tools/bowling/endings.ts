/** What is acted out around a verdict. Each takes the seconds since it began, and `still` for somebody who wants less motion. */
import { ballFace, crow, pinHead, turkey, wholePin, type BallMood } from './faces.ts';
import { chance, clamp, dot, kana, petal, pop, rays, star, TAU, twinkle, words, type Colors, type Ink } from './ink.ts';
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
export function onlooker(ctx: Ink, c: Colors, box: Box, t: number, color: string, mood: BallMood, still: boolean): void {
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

/** It doesn't look back at the explosion. Goes on a plain background. */
export function cool(ctx: Ink, c: Colors, box: Box, t: number, color: string, still: boolean): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  const grow = still ? 1 : 0.35 + 0.65 * (1 - Math.exp(-t * 4)) + t * 0.06;
  // A cloud of fire, in three layers.
  for (const [share, fill] of [[1, c.ink], [0.96, c['gold-deep']], [0.78, c.gold], [0.52, c.paper]] as const)
    for (let i = 0; i < 11; i++) {
      const a = (i / 10) * Math.PI;
      const reach = w * 0.34 * grow * share;
      dot(ctx, x + w * 0.5 + reach * Math.cos(a) * (0.9 + 0.3 * chance(i, 2)), y + h * 0.86 - reach * Math.sin(a) * (0.75 + 0.3 * chance(i, 4)), size * 0.25 * grow * share * (0.8 + 0.5 * chance(i, 6)), fill);
    }
  ctx.fillStyle = c.ink;
  ctx.fillRect(x, y + h * 0.9, w, h * 0.1);
  const r = size * (0.1 + (still ? 0.03 : 0.022 * t));
  const step = still ? 1 : t * 8;
  const [bx, by] = [x + w * 0.5, y + h * 0.96 - r * 1.35 - (still ? 0 : Math.abs(Math.sin(step)) * r * 0.16)];
  ctx.lineWidth = r * 0.24;
  ctx.strokeStyle = c.paper;
  for (const side of [-1, 1]) {
    const lift = Math.max(0, Math.sin(step + (side > 0 ? Math.PI : 0))) * r * 0.3;
    ctx.beginPath();
    ctx.moveTo(bx + side * r * 0.35, by + r * 0.8);
    ctx.lineTo(bx + side * r * 0.35, by + r * 1.4 - lift);
    ctx.lineTo(bx + side * r * 0.62, by + r * 1.4 - lift);
    ctx.stroke();
  }
  ballFace(ctx, c, bx, by, r, color, 'cool', still ? 0 : Math.sin(step) * 0.06);
}

/** Petals drift down, and ten pins are at peace. */
export function bloom(ctx: Ink, c: Colors, box: Box, t: number, color: string, out: number, still: boolean): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1;
    const rise = still ? 0.55 : t * (0.28 + 0.2 * chance(i, 3));
    const [px, py] = [x + w * (0.5 + side * (0.24 + 0.24 * chance(i, 1))) + (still ? 0 : Math.sin(t * 2 + i) * size * 0.015), y + h * (1.12 - rise - 0.3 * chance(i, 8))];
    const tall = size * 0.2;
    ctx.globalAlpha = 0.9 * out;
    ctx.save();
    ctx.translate(px, py);
    wholePin(ctx, c, tall, 'smug');
    ctx.beginPath();
    ctx.ellipse(0, -tall * 0.6, tall * 0.16, tall * 0.045, 0, 0, TAU);
    ctx.lineWidth = tall * 0.035;
    ctx.strokeStyle = c['gold-deep'];
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = out;
  drift(ctx, c, box, t, 34, still);
  ballFace(ctx, c, x + w * 0.5, y + h * 0.9, size * 0.12, color, 'serene', still ? 0 : Math.sin(t * 2) * 0.06);
}

/** Cherry blossom on the wind. */
export function drift(ctx: Ink, c: Colors, box: Box, t: number, count: number, still: boolean): void {
  const size = Math.min(box.w, box.h);
  for (let i = 0; i < count; i++) {
    const along = (chance(i, 1) + (still ? 0 : t * (0.16 + 0.2 * chance(i, 4)))) % 1;
    const sway = still ? 0 : Math.sin(t * 2.5 + i) * 0.03;
    petal(ctx, box.x + box.w * (1.1 - ((chance(i, 2) + along * 0.5) % 1.2) + sway), box.y + box.h * (along * 1.15 - 0.08), size * (0.018 + 0.02 * chance(i, 6)), i + (still ? 0 : t * 3), i % 3 ? c.nice : c['nice-deep']);
  }
}

/** Approved. The stamp itself is on its way out again by the time you read it. */
export function stamp(ctx: Ink, c: Colors, box: Box, t: number, still: boolean): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h * 1.3);
  ctx.fillStyle = c.paper;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = c.calm;
  for (let i = 1; i < 14; i++) ctx.fillRect(x, y + (h * i) / 14, w, h * 0.003);
  ctx.fillStyle = c.nice;
  ctx.fillRect(x + w * 0.09, y, h * 0.005, h);
  const [mx, my] = [x + w / 2, y + h * 0.53];
  const down = still ? 1 : clamp(t / 0.16);
  if (down === 1) {
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.16);
    ctx.strokeStyle = c.hot;
    for (const [r, wide] of [[0.43, 0.03], [0.375, 0.01]] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, size * r, 0, TAU);
      ctx.lineWidth = size * wide;
      ctx.stroke();
    }
    for (let i = 0; i < 10; i++) {
      // All ten, ticked off.
      const a = Math.PI * (0.22 + 0.56 * (i / 9));
      const [tx, ty, k] = [Math.cos(a) * size * 0.3, Math.sin(a) * size * 0.3, size * 0.018];
      ctx.beginPath();
      ctx.moveTo(tx - k, ty);
      ctx.lineTo(tx - k * 0.2, ty + k * 0.8);
      ctx.lineTo(tx + k * 1.3, ty - k);
      ctx.lineWidth = size * 0.01;
      ctx.stroke();
    }
    ctx.restore();
  }
  if (still || t > 0.62) return;
  const away = t < 0.24 ? 0 : ((t - 0.24) / 0.38) ** 2;
  const lift = (1 - down) ** 2 * 1.3 + away * 1.6;
  ctx.save();
  ctx.translate(mx, my - h * lift);
  ctx.rotate(-0.1);
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = size * 0.014;
  ctx.fillStyle = c['gold-deep'];
  for (const [px, py, pw, ph, r] of [[-0.13, -0.62, 0.26, 0.5, 0.12], [-0.4, -0.2, 0.8, 0.18, 0.05]] as const) {
    ctx.beginPath();
    ctx.roundRect(px * size, py * size, pw * size, ph * size, r * size);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = c.hot;
  ctx.fillRect(-0.38 * size, -0.03 * size, 0.76 * size, 0.06 * size);
  ctx.strokeRect(-0.38 * size, -0.03 * size, 0.76 * size, 0.06 * size);
  ctx.restore();
}

const FLOWERS = [[0.02, 0.06, 0.13, true], [0.16, -0.01, 0.1, false], [-0.01, 0.3, 0.09, false], [0.98, 0.94, 0.14, true], [0.83, 1.01, 0.1, false], [1.01, 0.68, 0.09, false]] as const;

/** Bubbles, flowers and a soft light, for somebody who may be in love. */
export function dreamy(ctx: Ink, c: Colors, box: Box, t: number, out: number, still: boolean): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c.nice);
  g.addColorStop(1, c.paper);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 26; i++) {
    ctx.globalAlpha = out * (0.25 + 0.35 * chance(i, 9));
    dot(ctx, x + w * chance(i, 1), y + h * (1.1 - ((chance(i, 2) + (still ? 0 : t * 0.14)) % 1.2)), size * (0.02 + 0.08 * chance(i, 3) ** 2), i % 3 ? c.paper : c.gold);
  }
  ctx.globalAlpha = out;
  const open = still ? 1 : pop(t / 0.5);
  for (const [fx, fy, r, warm] of FLOWERS)
    for (const [share, tint] of [[1.14, c.ink], [1, warm ? c.hot : c['nice-deep']]] as const)
      for (let k = 0; k < 6; k++) dot(ctx, x + w * fx + Math.cos((k / 6) * TAU) * r * size * 0.55 * open, y + h * fy + Math.sin((k / 6) * TAU) * r * size * 0.55 * open, r * size * 0.5 * open * share, tint);
  for (const [fx, fy, r] of FLOWERS) dot(ctx, x + w * fx, y + h * fy, r * size * 0.3 * open, c.gold);
}

/** Alone on an empty stage, in the rain. */
export function spotlight(ctx: Ink, c: Colors, box: Box, t: number, color: string, out: number, seed: number, still: boolean): void {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  ctx.globalAlpha = 0.86 * out * clamp(t / 0.12);
  ctx.fillStyle = c.ink;
  ctx.fillRect(x, y, w, h);
  const lit = still || t > 0.3 ? 1 : 0;
  const [bx, by, r] = [x + w * 0.5, y + h * 0.86, size * 0.09];
  ctx.globalAlpha = 0.28 * out * lit;
  ctx.fillStyle = c.paper;
  ctx.beginPath();
  ctx.moveTo(bx - r * 0.6, y);
  ctx.lineTo(bx + r * 0.6, y);
  ctx.lineTo(bx + r * 2.6, by + r);
  ctx.lineTo(bx - r * 2.6, by + r);
  ctx.fill();
  ctx.globalAlpha = 0.8 * out * lit;
  ctx.beginPath();
  ctx.ellipse(bx, by + r, r * 2.6, r * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = out * lit;
  ballFace(ctx, c, bx, by, r, color, 'weep', still ? 0 : Math.sin(t * 16) * 0.03);
  ctx.globalAlpha = 0.4 * out;
  ctx.lineWidth = size * 0.004;
  ctx.strokeStyle = c.calm;
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const [rx, ry] = [x + w * chance(i, seed), y + h * chance(i, seed + 3)];
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - size * 0.012, ry + size * 0.07);
  }
  ctx.stroke();
}

/** A crow goes by, and leaves only silence behind it. */
export function crowPasses(ctx: Ink, c: Colors, box: Box, t: number, still: boolean): void {
  const size = Math.min(box.w, box.h) * 0.17;
  const along = still ? 0.45 : t / 1.75;
  const at = (u: number) => [box.x + box.w * (1.1 - 1.2 * u), box.y + box.h * (0.24 + 0.025 * Math.sin(u * 14))] as const;
  for (let u = 0.1; u < along - 0.1; u += 0.085) {
    const [dx, dy] = at(u);
    dot(ctx, dx, dy, size * 0.085, c.ink);
    dot(ctx, dx, dy, size * 0.055, c.paper);
  }
  ctx.save();
  ctx.translate(...at(along));
  // Light around it, or nobody would see it at night.
  const light = { ...c, ink: c.paper, 'gold-deep': c.paper };
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(Math.cos((i / 8) * TAU) * size * 0.045, Math.sin((i / 8) * TAU) * size * 0.045);
    crow(ctx, light, size, still ? 1 : t * 13);
    ctx.restore();
  }
  crow(ctx, c, size, still ? 1 : t * 13);
  ctx.restore();
}

/** The pins that are left find this very funny. */
export function taunt(ctx: Ink, c: Colors, box: Box, t: number, family: string, still: boolean): void {
  const h = Math.min(box.h * 0.5, box.w * 0.42);
  const up = still ? 1 : pop(t / 0.3);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(box.x + box.w / 2 + side * box.w * 0.37, box.y + box.h * 1.02 - h * 0.42 * up - (still ? 0 : Math.abs(Math.sin(t * 11 + side)) * h * 0.07));
    ctx.rotate(-side * 0.22 + (still ? 0 : Math.sin(t * 11 + side) * 0.05));
    pinHead(ctx, c, h, 'taunt');
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const on = still ? 1 : clamp((t - 0.25 - i * 0.16) / 0.08);
      if (on > 0) words(ctx, 'HA', box.x + box.w / 2 + side * box.w * (0.4 - 0.055 * i), box.y + box.h * (0.5 - 0.1 * i), h * (0.17 - 0.02 * i) * on, box.w * 0.2, family, c.gold, c.ink);
    }
  }
}
