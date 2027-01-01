/**
 * The fighters. Everybody is a thumbprint: the mark that a finger leaves on glass, with arms, legs and a grudge. Each
 * seat has its own ridges and something on its head, so nobody depends on telling colours apart.
 */
import { clamp, dot, mix, TAU, type Ink, type Inks } from './ink.ts';

export type Face = 'calm' | 'keen' | 'strain' | 'panic' | 'dizzy' | 'smug' | 'shock' | 'flat';

export interface Figure {
  seat: number;
  /** Where the feet are. */
  x: number;
  y: number;
  z: number;
  face: Face;
  /** -1 to 1, and -1 to 1: where they look. */
  lookX: number;
  lookY: number;
  /** Steps taken, for the legs. */
  step: number;
  /** How fast they go, 0 to 1, and which way. */
  rush: number;
  way: number;
  hurt: number;
  braced: boolean;
  /** Radians, for somebody who was sent flying. */
  spin: number;
  size: number;
  alpha: number;
  /** As a pencil sketch: somebody else, while you draw. */
  sketch?: boolean;
}

export const still = (seat: number, x: number, y: number): Figure => ({ seat, x, y, z: 0, face: 'calm', lookX: 0, lookY: 0.2, step: 0, rush: 0, way: 0, hurt: 0, braced: false, spin: 0, size: 1, alpha: 1 });

const W = 1.02;
const H = 1.36;

/** A thumb: flat-ish at the bottom, round at the top. */
function body(ctx: Ink, grow = 0): void {
  const [w, h] = [W + grow, H + grow];
  ctx.beginPath();
  ctx.moveTo(-w * 0.86, h * 0.35);
  ctx.bezierCurveTo(-w * 1.16, -h * 0.5, -w * 0.72, -h, 0, -h);
  ctx.bezierCurveTo(w * 0.72, -h, w * 1.16, -h * 0.5, w * 0.86, h * 0.35);
  ctx.bezierCurveTo(w * 0.72, h * 0.98, -w * 0.72, h * 0.98, -w * 0.86, h * 0.35);
  ctx.closePath();
}

/** A loop, a whorl, an arch or a double loop, as on real thumbs. */
function ridges(ctx: Ink, seat: number, line: string): void {
  ctx.strokeStyle = line;
  ctx.lineWidth = 0.085;
  const kind = seat % 4;
  const tilt = seat > 3 ? -0.5 : 0.35;
  ctx.beginPath();
  for (let i = 1; i <= 7; i++) {
    const r = i * 0.235;
    const ring = (x: number, y: number, w: number, h: number, turn: number) => {
      ctx.moveTo(x + w * Math.cos(turn), y + w * Math.sin(turn));
      ctx.ellipse(x, y, w, h, turn, 0, TAU);
    };
    if (kind === 0) {
      ring(0, 0.28, r * 0.8, r, tilt * 0.4);
    } else if (kind === 1) {
      ctx.moveTo(-r, 1.5);
      ctx.bezierCurveTo(-r, 0.5 - r, r, 0.3 - r, r * 0.9, 1.5);
    } else if (kind === 2) {
      ctx.moveTo(-1.4, 1.5 - i * 0.33);
      ctx.quadraticCurveTo(0, 0.55 - i * 0.43, 1.4, 1.5 - i * 0.33);
    } else {
      ring(-0.3, 0.1, r * 0.6, r * 0.62, tilt);
      ring(0.35, 0.75, r * 0.55, r * 0.5, tilt);
    }
  }
  ctx.stroke();
}

/** What each of them wears. Around the top of the head, which is at -H. */
function hat(ctx: Ink, seat: number, c: Inks, color: string, flap: number): void {
  const line = () => {
    ctx.lineWidth = 0.13;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
  };
  const fill = (with_: string) => {
    ctx.fillStyle = with_;
    ctx.fill();
    line();
  };
  switch (seat % 8) {
    case 0: {
      // A headband with tails that fly.
      ctx.beginPath();
      ctx.moveTo(0.85, -0.78);
      ctx.quadraticCurveTo(1.5, -1.1 + flap * 0.2, 1.95, -0.7 - flap * 0.35);
      ctx.lineTo(1.75, -0.42 - flap * 0.3);
      ctx.quadraticCurveTo(1.35, -0.72, 0.9, -0.55);
      ctx.closePath();
      fill(c.red);
      ctx.beginPath();
      ctx.moveTo(-0.95, -0.8);
      ctx.quadraticCurveTo(0, -1.02, 0.95, -0.8);
      ctx.lineTo(0.99, -0.52);
      ctx.quadraticCurveTo(0, -0.74, -0.99, -0.52);
      ctx.closePath();
      fill(c.red);
      break;
    }
    case 1:
      // A topknot.
      ctx.beginPath();
      ctx.ellipse(0.02, -H - 0.38, 0.3, 0.42, 0.15 + flap * 0.15, 0, TAU);
      fill(c.ink);
      ctx.beginPath();
      ctx.ellipse(0, -H - 0.02, 0.34, 0.13, 0, 0, TAU);
      fill(c.gold);
      break;
    case 2:
      // A leaf, still growing.
      ctx.beginPath();
      ctx.moveTo(0, -H + 0.05);
      ctx.quadraticCurveTo(0.05, -H - 0.4, 0.1 + flap * 0.1, -H - 0.5);
      line();
      ctx.beginPath();
      ctx.moveTo(0.1, -H - 0.45);
      ctx.quadraticCurveTo(0.45, -H - 1.05, 1.05, -H - 0.75 - flap * 0.2);
      ctx.quadraticCurveTo(0.7, -H - 0.25, 0.1, -H - 0.45);
      fill(mix(color, c.ink, 0.25));
      break;
    case 3:
      // A bow.
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0.35, -H + 0.02);
        ctx.lineTo(0.35 + side * 0.72, -H - 0.42 - flap * 0.1);
        ctx.lineTo(0.35 + side * 0.68, -H + 0.3);
        ctx.closePath();
        fill(c.white);
      }
      ctx.beginPath();
      ctx.arc(0.35, -H - 0.02, 0.19, 0, TAU);
      fill(c.red);
      break;
    case 4:
      // A paper crown.
      ctx.beginPath();
      ctx.moveTo(-0.66, -H + 0.3);
      ctx.lineTo(-0.78, -H - 0.48);
      ctx.lineTo(-0.34, -H - 0.12);
      ctx.lineTo(0, -H - 0.66);
      ctx.lineTo(0.34, -H - 0.12);
      ctx.lineTo(0.78, -H - 0.48);
      ctx.lineTo(0.66, -H + 0.3);
      ctx.quadraticCurveTo(0, -H + 0.06, -0.66, -H + 0.3);
      fill(c.white);
      break;
    case 5:
      // Horns.
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 0.3, -H + 0.08);
        ctx.quadraticCurveTo(side * 0.5, -H - 0.35, side * 1, -H - 0.55);
        ctx.quadraticCurveTo(side * 0.98, -H + 0.05, side * 0.68, -H + 0.36);
        ctx.closePath();
        fill(c.paper);
      }
      break;
    case 6:
      // A cap, the wrong way round.
      ctx.beginPath();
      ctx.moveTo(-0.84, -0.84);
      ctx.bezierCurveTo(-0.8, -H - 0.42, 0.8, -H - 0.42, 0.84, -0.84);
      ctx.quadraticCurveTo(0, -1.12, -0.84, -0.84);
      fill(c.pencil);
      ctx.beginPath();
      ctx.moveTo(0.78, -0.98);
      ctx.quadraticCurveTo(1.35, -1.1, 1.55, -0.72);
      ctx.quadraticCurveTo(1.2, -0.68, 0.84, -0.76);
      fill(c.pencil);
      break;
    default:
      // A mohawk.
      ctx.beginPath();
      ctx.moveTo(-0.5, -H + 0.2);
      for (const [x, y] of [[-0.62, -0.38], [-0.28, -0.1], [-0.22, -0.68], [0.04, -0.18], [0.26, -0.7], [0.32, -0.08], [0.68, -0.34], [0.5, 0.2]] as const) ctx.lineTo(x + flap * 0.06, -H + y);
      ctx.closePath();
      fill(c.ink);
  }
}

function eyes(ctx: Ink, f: Figure, c: Inks): void {
  const { face, lookX, lookY } = f;
  const y = -0.32;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const x = side * 0.38;
    if (face === 'dizzy') {
      ctx.beginPath();
      for (const s of [-1, 1]) {
        ctx.moveTo(x - 0.2, y - 0.2 * s);
        ctx.lineTo(x + 0.2, y + 0.2 * s);
      }
      ctx.lineWidth = 0.14;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
      continue;
    }
    const wide = face === 'panic' || face === 'shock' ? 1.3 : face === 'smug' || face === 'flat' ? 0.95 : 1;
    ctx.beginPath();
    ctx.ellipse(x, y, 0.27 * wide, 0.33 * wide, 0, 0, TAU);
    ctx.fillStyle = c.white;
    ctx.fill();
    ctx.lineWidth = 0.09;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    dot(ctx, x + lookX * 0.13, y + lookY * 0.15, face === 'panic' ? 0.075 : face === 'shock' ? 0.1 : 0.14, c.ink);
    ctx.lineWidth = 0.15;
    ctx.beginPath();
    if (face === 'keen' || face === 'strain') {
      ctx.moveTo(x - side * 0.3, y - 0.14);
      ctx.lineTo(x + side * 0.3, y - 0.46);
    } else if (face === 'panic' || face === 'shock') {
      ctx.moveTo(x - side * 0.14, y - 0.66);
      ctx.lineTo(x + side * 0.26, y - 0.52);
    } else if (face === 'smug' || face === 'flat') {
      ctx.moveTo(x - 0.3, y - 0.12);
      ctx.lineTo(x + 0.3, y - 0.12);
    }
    ctx.stroke();
  }
}
function mouth(ctx: Ink, f: Figure, c: Inks): void {
  const y = 0.26;
  ctx.lineWidth = 0.12;
  ctx.strokeStyle = c.ink;
  ctx.beginPath();
  switch (f.face) {
    case 'strain':
      ctx.rect(-0.3, y - 0.09, 0.6, 0.24);
      ctx.fillStyle = c.white;
      ctx.fill();
      for (const x of [-0.1, 0.1]) {
        ctx.moveTo(x, y - 0.09);
        ctx.lineTo(x, y + 0.15);
      }
      break;
    case 'panic':
    case 'shock':
    case 'dizzy':
      ctx.ellipse(0, y + 0.08, 0.18, f.face === 'shock' ? 0.16 : 0.27, 0, 0, TAU);
      ctx.fillStyle = c.ink;
      ctx.fill();
      break;
    case 'smug':
      ctx.moveTo(-0.2, y + 0.06);
      ctx.quadraticCurveTo(0.15, y + 0.18, 0.34, y - 0.1);
      break;
    case 'keen':
      ctx.moveTo(-0.2, y + 0.08);
      ctx.quadraticCurveTo(0, y - 0.06, 0.2, y + 0.08);
      break;
    case 'flat':
      ctx.moveTo(-0.18, y + 0.04);
      ctx.lineTo(0.18, y + 0.04);
      break;
    default:
      ctx.moveTo(-0.16, y);
      ctx.quadraticCurveTo(0, y + 0.14, 0.16, y);
  }
  ctx.stroke();
}

/** One fighter. `time` is in ms, for what moves by itself. */
export function smudge(ctx: Ink, f: Figure, color: string, c: Inks, time: number): void {
  if (f.alpha <= 0 || f.size <= 0) return;
  const line = f.sketch ? c['pencil-2'] : c.ink;
  ctx.save();
  ctx.globalAlpha *= f.alpha;
  // The shadow stays on the paper.
  if (f.size > 0.95 && !f.spin) {
    ctx.beginPath();
    ctx.ellipse(f.x, f.y + 0.55, 0.95 - Math.min(0.5, f.z * 0.14), 0.34 - Math.min(0.18, f.z * 0.05), 0, 0, TAU);
    ctx.fillStyle = f.sketch ? c['pencil'] : c.ink;
    ctx.globalAlpha *= f.sketch ? 0.25 : 0.22;
    ctx.fill();
    ctx.globalAlpha /= f.sketch ? 0.25 : 0.22;
  }
  const breathe = Math.sin(time / 260 + f.seat * 1.7) * 0.025;
  ctx.translate(f.x, f.y - f.z - 0.35);
  ctx.scale(f.size, f.size);
  if (f.spin) ctx.rotate(f.spin);
  else {
    // They lean into a run, and squat when they brace.
    ctx.transform(1, 0, -Math.cos(f.way) * f.rush * 0.3, 1, 0, 0);
  }
  const squat = f.braced ? 0.16 : 0;
  const tall = f.z > 0 ? 0.1 : 0;
  // Legs and arms go under the body.
  ctx.lineCap = 'round';
  const swing = Math.sin(f.step * 2.4) * f.rush;
  for (const side of [-1, 1]) {
    const foot = { x: side * (0.42 + squat * 1.6) + swing * side * 0.5 * Math.cos(f.way), y: 1.18 - Math.max(0, swing * side) * 0.28 - (f.z > 0 ? 0.25 : 0) };
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y, 0.34, 0.2, 0, 0, TAU);
    ctx.fillStyle = f.sketch ? c.paper : c.ink;
    ctx.fill();
    if (f.sketch) {
      ctx.lineWidth = 0.1;
      ctx.strokeStyle = line;
      ctx.stroke();
    }
    const up = f.braced ? -0.05 : f.face === 'panic' || f.spin ? -0.9 : f.z > 0 ? -0.75 : 0.35 - swing * side * 0.4;
    const hand = { x: side * (f.braced ? 0.72 : 1.28), y: up + (f.braced ? 0.35 : 0) };
    ctx.beginPath();
    ctx.arc(hand.x, hand.y, 0.27, 0, TAU);
    ctx.fillStyle = f.sketch ? c.paper : color;
    ctx.lineWidth = f.sketch ? 0.1 : 0.14;
    ctx.strokeStyle = line;
    ctx.stroke();
    ctx.fill();
  }
  ctx.translate(0, squat);
  ctx.scale(1 + squat * 0.8 - tall * 0.6 - breathe, 1 - squat + tall + breathe);
  body(ctx);
  ctx.fillStyle = f.sketch ? c.paper : color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ridges(ctx, f.seat, f.sketch ? mix(c.pencil, c.paper, 0.45) : mix(color, c.ink, 0.28));
  // Every hit smears them a bit more.
  if (!f.sketch)
    for (let i = 0; i < Math.min(5, f.hurt); i++) {
      ctx.beginPath();
      const y = -0.9 + i * 0.44;
      ctx.ellipse(0.25 - (i % 2) * 0.5, y, 1.05, 0.13, -0.22 + i * 0.07, 0, TAU);
      ctx.fillStyle = mix(color, c.ink, 0.5);
      ctx.globalAlpha *= 0.55;
      ctx.fill();
      ctx.globalAlpha /= 0.55;
    }
  ctx.restore();
  body(ctx);
  ctx.lineWidth = f.sketch ? 0.11 : 0.17;
  ctx.strokeStyle = line;
  ctx.stroke();
  if (f.sketch) {
    for (const side of [-1, 1]) dot(ctx, side * 0.38 + f.lookX * 0.1, -0.3, 0.13, line);
  } else {
    eyes(ctx, f, c);
    mouth(ctx, f, c);
    hat(ctx, f.seat, c, color, clamp(f.rush + 0.3 * Math.sin(time / 180 + f.seat)));
    if (f.hurt > 1) {
      // A plaster.
      ctx.save();
      ctx.translate(0.58, 0.42);
      ctx.rotate(-0.6);
      ctx.beginPath();
      ctx.rect(-0.3, -0.1, 0.6, 0.2);
      ctx.fillStyle = c.paper;
      ctx.fill();
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Only the eyes, large: for the panels that cut in before a blow. Around 0, about 2 wide. */
export function glare(ctx: Ink, seat: number, color: string, face: Face, c: Inks, lookX: number): void {
  ctx.save();
  ctx.translate(0, 0.55);
  ctx.scale(1.7, 1.7);
  ctx.beginPath();
  ctx.rect(-4, -3, 8, 6);
  ctx.fillStyle = color;
  ctx.fill();
  ridges(ctx, seat, mix(color, c.ink, 0.22));
  eyes(ctx, { ...still(seat, 0, 0), face, lookX, lookY: 0 }, c);
  ctx.restore();
}
