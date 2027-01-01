/** The cast of anime mode: a ball that has made up its mind, and ten pins with a lot to lose. */
import { chance, clamp, dot, polygon, TAU, twinkle, type Colors, type Ink } from './ink.ts';

/** Filling a strip `w` by `h` around the middle: the ball's eyes as it leaves. `u` runs from 0 to 1. */
export function glare(ctx: Ink, c: Colors, w: number, h: number, color: string, u: number, strikes: number, seed: number, still: boolean): void {
  // Everything rushes past.
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const y = (chance(i, seed) - 0.5) * h;
    const x = (chance(i, seed + 9) - 0.5) * w;
    const long = w * (0.15 + 0.3 * chance(i, 4));
    const thick = h * 0.012 * (1 + chance(i, 6) * 2);
    ctx.moveTo(x - long, y);
    ctx.lineTo(x, y - thick);
    ctx.lineTo(x + long, y);
    ctx.lineTo(x, y + thick);
  }
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = c.paper;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(still ? 0 : (u - 0.5) * h * 0.25, h * 0.1);
  // The finger holes, on its forehead.
  for (const side of [-1, 1]) dot(ctx, side * 0.17 * h, -0.5 * h, 0.085 * h, c.ink);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    // Inner corner low, outer corner high.
    const eye = new Path2D();
    eye.moveTo(0.2 * h, 0.1 * h);
    eye.lineTo(0.98 * h, -0.26 * h);
    eye.quadraticCurveTo(0.98 * h, 0.14 * h, 0.7 * h, 0.2 * h);
    eye.quadraticCurveTo(0.4 * h, 0.24 * h, 0.2 * h, 0.1 * h);
    ctx.fillStyle = c.paper;
    ctx.fill(eye);
    ctx.save();
    ctx.clip(eye);
    dot(ctx, 0.62 * h, 0.02 * h, 0.21 * h, c.ink);
    dot(ctx, 0.62 * h, 0.02 * h, 0.17 * h, strikes > 0 ? c.gold : color);
    dot(ctx, 0.62 * h, 0.02 * h, 0.08 * h, c.ink);
    ctx.restore();
    ctx.lineWidth = 0.035 * h;
    ctx.strokeStyle = c.ink;
    ctx.stroke(eye);
    polygon(ctx, [[0.12, 0.1], [1.06, -0.36], [1.02, -0.22], [0.24, 0.13]], h, c.ink);
    polygon(ctx, [[0.1, -0.06], [0.2, -0.16], [1.14, -0.56], [1.02, -0.38]], h, c.ink);
    ctx.restore();
    dot(ctx, side * 0.62 * h - 0.06 * h, -0.05 * h, 0.05 * h, c.paper);
  }
  // A glint, at the height of it.
  const glint = Math.sin(clamp((u - 0.3) / 0.5) * Math.PI);
  if (glint > 0) twinkle(ctx, 0.98 * h, -0.24 * h, 0.34 * h * glint, c.paper, c.ink);
  ctx.restore();
}

export type PinMood = 'scared' | 'scream' | 'smug' | 'hero' | 'dizzy';

/** A pin's head and neck, `h` being the height of the strip it stands in. */
export function pinHead(ctx: Ink, c: Colors, h: number, mood: PinMood, seed = 0): void {
  const body = new Path2D();
  body.moveTo(-0.34 * h, 0.8 * h);
  body.bezierCurveTo(-0.34 * h, 0.45 * h, -0.15 * h, 0.45 * h, -0.17 * h, 0.3 * h);
  body.bezierCurveTo(-0.36 * h, 0.1 * h, -0.34 * h, -0.45 * h, 0, -0.45 * h);
  body.bezierCurveTo(0.34 * h, -0.45 * h, 0.36 * h, 0.1 * h, 0.17 * h, 0.3 * h);
  body.bezierCurveTo(0.15 * h, 0.45 * h, 0.34 * h, 0.45 * h, 0.34 * h, 0.8 * h);
  ctx.fillStyle = c.paper;
  ctx.fill(body);
  ctx.fillStyle = c.hot;
  ctx.fillRect(-0.165 * h, 0.31 * h, 0.33 * h, 0.05 * h);
  ctx.lineWidth = 0.035 * h;
  ctx.strokeStyle = c.ink;
  ctx.stroke(body);
  face(ctx, c, h, mood, seed);
}

/** All of a pin, `h` tall, around its middle. */
export function wholePin(ctx: Ink, c: Colors, h: number, mood: PinMood): void {
  const body = new Path2D();
  body.moveTo(-0.1 * h, 0.5 * h);
  body.bezierCurveTo(-0.15 * h, 0.34 * h, -0.2 * h, 0.24 * h, -0.18 * h, 0.08 * h);
  body.bezierCurveTo(-0.16 * h, -0.08 * h, -0.07 * h, -0.14 * h, -0.075 * h, -0.26 * h);
  body.bezierCurveTo(-0.13 * h, -0.38 * h, -0.08 * h, -0.5 * h, 0, -0.5 * h);
  body.bezierCurveTo(0.08 * h, -0.5 * h, 0.13 * h, -0.38 * h, 0.075 * h, -0.26 * h);
  body.bezierCurveTo(0.07 * h, -0.14 * h, 0.16 * h, -0.08 * h, 0.18 * h, 0.08 * h);
  body.bezierCurveTo(0.2 * h, 0.24 * h, 0.15 * h, 0.34 * h, 0.1 * h, 0.5 * h);
  body.closePath();
  ctx.fillStyle = c.paper;
  ctx.fill(body);
  ctx.fillStyle = c.hot;
  ctx.fillRect(-0.074 * h, -0.25 * h, 0.148 * h, 0.03 * h);
  ctx.fillRect(-0.08 * h, -0.19 * h, 0.16 * h, 0.03 * h);
  ctx.lineWidth = 0.022 * h;
  ctx.strokeStyle = c.ink;
  ctx.stroke(body);
  ctx.save();
  ctx.translate(0, 0.1 * h);
  face(ctx, c, h * 0.55, mood, 0);
  ctx.restore();
}

function face(ctx: Ink, c: Colors, h: number, mood: PinMood, seed: number): void {
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 0.032 * h;
  if (mood === 'smug') {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * 0.12 * h, -0.08 * h, 0.07 * h, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0.02 * h, 0.03 * h, 0.1 * h, 0.1 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    return;
  }
  if (mood === 'dizzy') {
    for (const side of [-1, 1])
      for (const lean of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo((side * 0.12 - 0.055) * h, (-0.1 - lean * 0.055) * h);
        ctx.lineTo((side * 0.12 + 0.055) * h, (-0.1 + lean * 0.055) * h);
        ctx.lineWidth = 0.045 * h;
        ctx.stroke();
      }
    ctx.beginPath();
    ctx.ellipse(0, 0.11 * h, 0.08 * h, 0.065 * h, 0, 0, TAU);
    ctx.fillStyle = c.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.03 * h, 0.17 * h, 0.04 * h, 0.06 * h, -0.3, 0, TAU);
    ctx.fillStyle = c.nice;
    ctx.fill();
    return;
  }
  if (mood === 'hero') {
    // A headband, its ends in the wind, and eyes that have accepted it.
    ctx.fillStyle = c.hot;
    ctx.fillRect(-0.27 * h, -0.34 * h, 0.54 * h, 0.1 * h);
    for (const k of [0, 1]) {
      const flap = Math.sin(seed * 1.7 + k * 2) * 0.05;
      polygon(ctx, [[0.25, -0.31], [0.62, -0.42 + k * 0.16 + flap], [0.58, -0.3 + k * 0.16 + flap], [0.25, -0.25]], h, c.hot);
    }
    for (const side of [-1, 1]) {
      polygon(ctx, [[side * 0.03, -0.1], [side * 0.2, -0.2], [side * 0.19, -0.03], [side * 0.07, -0.02]], h, c.ink);
      dot(ctx, side * 0.13 * h, -0.1 * h, 0.022 * h, c.paper);
      polygon(ctx, [[side * 0.02, -0.15], [side * 0.22, -0.27], [side * 0.23, -0.22], [side * 0.03, -0.1]], h, c.ink);
    }
    ctx.beginPath();
    ctx.moveTo(-0.07 * h, 0.11 * h);
    ctx.lineTo(0.08 * h, 0.09 * h);
    ctx.stroke();
    return;
  }
  for (const side of [-1, 1]) {
    dot(ctx, side * 0.115 * h, -0.12 * h, 0.1 * h, c.ink);
    dot(ctx, side * 0.115 * h, -0.12 * h, 0.08 * h, c.paper);
    dot(ctx, side * 0.115 * h, -0.12 * h, 0.022 * h, c.ink);
    polygon(ctx, [[side * 0.05, -0.31], [side * 0.06, -0.27], [side * 0.22, -0.22], [side * 0.21, -0.26]], h, c.ink);
  }
  ctx.beginPath();
  if (mood === 'scream') {
    ctx.ellipse(0, 0.11 * h, 0.065 * h, 0.09 * h, 0, 0, TAU);
    ctx.fillStyle = c.ink;
    ctx.fill();
  } else {
    for (let k = 0; k <= 6; k++) ctx.lineTo((k / 6 - 0.5) * 0.24 * h, (0.09 + (k % 2 ? 0.035 : 0)) * h);
    ctx.lineWidth = 0.028 * h;
    ctx.stroke();
  }
  for (const [x, y] of [[0.29, -0.3], [-0.3, -0.16]] as const) drop(ctx, c, x * h, y * h, 0.1 * h);
}

/** Sweat, or a tear. */
function drop(ctx: Ink, c: Colors, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + 0.7 * r, y + 0.6 * r, x, y + 0.6 * r);
  ctx.quadraticCurveTo(x - 0.7 * r, y + 0.6 * r, x, y - r);
  ctx.fillStyle = c.calm;
  ctx.fill();
  ctx.lineWidth = 0.16 * r;
  ctx.strokeStyle = c.ink;
  ctx.stroke();
}

export type BallMood = 'wink' | 'stars' | 'awkward' | 'soul';

/** The ball, looking on. */
export function ballFace(ctx: Ink, c: Colors, x: number, y: number, r: number, color: string, mood: BallMood, turn = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.strokeStyle = c.ink;
  ctx.beginPath();
  if (mood === 'soul') {
    // A tail instead of a lower half.
    ctx.arc(0, 0, r, Math.PI * 0.95, Math.PI * 2.05);
    ctx.quadraticCurveTo(r * 0.9, r * 1.1, r * 0.25, r * 1.5);
    ctx.quadraticCurveTo(-r * 0.1, r * 1.75, -r * 0.5, r * 1.95);
    ctx.quadraticCurveTo(-r * 0.25, r * 1.5, -r * 0.55, r * 1.1);
    ctx.quadraticCurveTo(-r * 0.95, r * 0.7, -r * 0.98, r * 0.15);
  } else ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = mood === 'soul' ? c.paper : color;
  ctx.fill();
  ctx.lineWidth = r * 0.09;
  ctx.stroke();
  for (const [hx, hy] of [[-0.16, -0.72], [0.16, -0.72]] as const) dot(ctx, hx * r, hy * r, 0.09 * r, c.ink);
  if (mood !== 'soul') {
    ctx.beginPath();
    ctx.ellipse(-0.52 * r, -0.55 * r, 0.2 * r, 0.11 * r, -0.8, 0, TAU);
    ctx.fillStyle = c.paper;
    ctx.fill();
  }

  ctx.lineWidth = r * 0.1;
  const arch = (ex: number, up: number) => {
    ctx.beginPath();
    ctx.arc(ex * r, -0.02 * r, 0.19 * r, up > 0 ? Math.PI * 1.1 : Math.PI * 0.1, up > 0 ? Math.PI * 1.9 : Math.PI * 0.9);
    ctx.stroke();
  };
  const open = (ex: number) => {
    ctx.beginPath();
    ctx.ellipse(ex * r, -0.08 * r, 0.2 * r, 0.27 * r, 0, 0, TAU);
    ctx.fillStyle = c.paper;
    ctx.fill();
    ctx.lineWidth = r * 0.06;
    ctx.stroke();
    ctx.lineWidth = r * 0.1;
  };
  if (mood === 'stars')
    for (const side of [-1, 1]) {
      open(side * 0.38);
      twinkle(ctx, side * 0.38 * r, -0.08 * r, 0.22 * r, c.gold, c.ink);
    }
  else if (mood === 'wink') {
    open(-0.38);
    dot(ctx, -0.36 * r, -0.04 * r, 0.13 * r, c.ink);
    dot(ctx, -0.41 * r, -0.12 * r, 0.05 * r, c.paper);
    arch(0.4, 1);
  } else if (mood === 'awkward') {
    for (const side of [-1, 1]) {
      open(side * 0.38);
      // It would rather look elsewhere.
      dot(ctx, side * 0.38 * r + 0.09 * r, -0.1 * r, 0.08 * r, c.ink);
    }
    drop(ctx, c, 0.78 * r, -0.52 * r, 0.26 * r);
  } else for (const side of [-1, 1]) arch(side * 0.38, -1);

  ctx.beginPath();
  if (mood === 'stars' || mood === 'wink') {
    ctx.arc(0, 0.28 * r, 0.34 * r, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = c.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0.52 * r, 0.18 * r, 0.09 * r, 0, 0, TAU);
    ctx.fillStyle = c.hot;
    ctx.fill();
  } else if (mood === 'awkward') {
    for (let i = 0; i <= 4; i++) ctx.lineTo((i / 4 - 0.5) * 0.5 * r, (0.42 + (i % 2) * 0.08) * r);
    ctx.lineWidth = r * 0.08;
    ctx.stroke();
  } else {
    ctx.ellipse(0, 0.42 * r, 0.1 * r, 0.14 * r, 0, 0, TAU);
    ctx.fillStyle = c.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -1.32 * r, 0.52 * r, 0.15 * r, 0, 0, TAU);
    ctx.lineWidth = r * 0.24;
    ctx.stroke();
    ctx.lineWidth = r * 0.11;
    ctx.strokeStyle = c.gold;
    ctx.stroke();
  }
  ctx.restore();
}

/** Three strikes in a row are called this, so here it is, from the chest up. `h` tall, around its middle. */
export function turkey(ctx: Ink, c: Colors, h: number): void {
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 0.02 * h;
  const fan = [c.hot, c['gold-deep'], c.gold, c.nice, c.calm];
  for (let i = 0; i < 9; i++) {
    ctx.save();
    ctx.translate(0, 0.12 * h);
    ctx.rotate(((i - 4) / 4) * 1.35);
    ctx.beginPath();
    ctx.ellipse(0, -0.38 * h, 0.1 * h, 0.27 * h, 0, 0, TAU);
    ctx.fillStyle = fan[i % fan.length]!;
    ctx.fill();
    ctx.stroke();
    dot(ctx, 0, -0.5 * h, 0.045 * h, c.paper);
    ctx.restore();
  }
  ctx.fillStyle = '#8a4b22';
  ctx.beginPath();
  ctx.ellipse(0, 0.26 * h, 0.27 * h, 0.27 * h, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-0.09 * h, -0.24 * h, 0.18 * h, 0.4 * h, 0.09 * h);
  ctx.fill();
  ctx.stroke();
  dot(ctx, 0, -0.22 * h, 0.13 * h, c.ink);
  dot(ctx, 0, -0.22 * h, 0.11 * h, '#a9602f');
  // Sunglasses, obviously.
  polygon(ctx, [[-0.15, -0.28], [0.15, -0.28], [0.13, -0.19], [0.03, -0.19], [0, -0.24], [-0.03, -0.19], [-0.13, -0.19]], h, c.ink);
  polygon(ctx, [[-0.11, -0.265], [-0.07, -0.265], [-0.09, -0.21], [-0.115, -0.21]], h, c.paper);
  polygon(ctx, [[-0.045, -0.17], [0.045, -0.17], [0, -0.08]], h, c.gold);
  ctx.beginPath();
  ctx.ellipse(0.045 * h, -0.07 * h, 0.03 * h, 0.07 * h, 0, 0, TAU);
  ctx.fillStyle = c.hot;
  ctx.fill();
}
