/** Everybody in the picture: the engines and their cars, who is against them, and the four at the ends. */
import { COACH, ENTRANCE, type Boss } from './bosses.ts';
import { FOES, jaws } from './foes.ts';
import { box, cut, dot, faint, glow, hash, shape, type Colours } from './look.ts';
import { H, W, type CarKind } from './rules.ts';
import { walls, type Engine, type Foe, type Run, type Spot } from './state.ts';

type Pen = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

// ---------- Yours ----------

function wheels(c: Pen, k: Colours, xs: readonly number[], y: number, r: number, turn: number): void {
  for (const x of xs) {
    dot(c, x, y, r);
    cut(c, k.ironLit, k.ink, 1.2);
    shape(c, [[x - Math.cos(turn) * r, y - Math.sin(turn) * r], [x + Math.cos(turn) * r, y + Math.sin(turn) * r]], false);
    c.stroke();
  }
}

export function drawCar(c: Pen, k: Colours, kind: CarKind, { x, y }: Spot, tilt: number, colour: string, t: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  wheels(c, k, [-4, 4], 5.5, 2.3, t / 5);
  if (kind === 'lantern') {
    glow(c, k.lamp, 0, -1, 17, 0.55 + 0.1 * Math.sin(t / 9 + x));
    box(c, -6.5, -6, 13, 10, 2);
    cut(c, k.lamp, k.ink);
    shape(c, [[-2, -6], [-2, 4]], false);
    c.stroke();
    shape(c, [[2.2, -6], [2.2, 4]], false);
    c.stroke();
    shape(c, [[-7.5, -6], [0, -10], [7.5, -6]]);
    cut(c, colour, k.ink);
  } else if (kind === 'rocket') {
    box(c, -7, 0, 14, 4.5, 1);
    cut(c, k.iron, k.ink);
    for (const [dx, fill] of [[-4.6, k.red], [0, k.paper], [4.6, colour]] as const) {
      c.save();
      c.translate(dx, 0);
      c.rotate(0.35);
      shape(c, [[-1.9, 1], [-1.9, -6], [0, -9.5], [1.9, -6], [1.9, 1]]);
      cut(c, fill, k.ink, 1.1);
      c.restore();
    }
  } else {
    box(c, -7, -1, 14, 5.5, 1.5);
    cut(c, colour, k.ink);
    dot(c, 0, -3, 5);
    cut(c, k.iron, k.ink);
    glow(c, k.bubble, 5, -3, 9, 0.8);
    c.beginPath();
    c.ellipse(4, -3, 1.9, 4, 0, 0, TAU);
    cut(c, k.paper, k.ink, 1.1);
  }
  c.restore();
}

/** `alpha` is less than 1 while nothing can hurt it. */
export function drawEngine(c: Pen, k: Colours, e: Engine, t: number, colour: string, alpha: number): void {
  c.globalAlpha = alpha;
  // Couplings first, then cars from the back.
  c.strokeStyle = k.ink;
  c.lineWidth = 2.4;
  shape(c, [[e.x - 6, e.y + 2], ...e.cars.map(({ x, y }) => [x, y + 2] as const)], false);
  c.stroke();
  for (let i = e.cars.length - 1; i >= 0; i--) {
    const car = e.cars[i]!;
    const ahead = e.cars[i - 1] ?? e;
    const tilt = Math.atan2(ahead.y - car.y, Math.max(6, ahead.x - car.x)) * 0.7;
    drawCar(c, k, car.kind, car, tilt, colour, t);
  }
  c.save();
  c.translate(e.x, e.y);
  c.rotate(Math.max(-0.4, Math.min(0.4, e.lean)));
  // What its lamp reaches.
  const beam = c.createLinearGradient(14, 0, 96, 0);
  beam.addColorStop(0, faint(k.lamp, 0.3));
  beam.addColorStop(1, faint(k.lamp, 0));
  shape(c, [[14, -2], [96, -22], [96, 24], [14, 3]]);
  c.fillStyle = beam;
  c.fill();
  wheels(c, k, [-7, 1, 8], 7, 3.1, t / 4);
  shape(c, [[13, 9], [17, 9], [13.500, 2]]);
  cut(c, k.brass, k.ink, 1.2);
  // Chimney, dome, boiler, cab.
  shape(c, [[6, -5], [5, -12], [11.5, -12], [10.500, -5]]);
  cut(c, k.iron, k.ink);
  dot(c, 1, -5.500, 2.800);
  cut(c, k.brass, k.ink, 1.2);
  box(c, -8, -6, 22, 12, 5);
  cut(c, colour, k.ink);
  c.fillStyle = faint('#ffffff', 0.32);
  c.fillRect(-3, -4, 13, 1.7);
  c.fillStyle = k.brass;
  c.fillRect(-1, -5.4, 1.5, 10.6);
  c.fillRect(6, -5.4, 1.5, 10.6);
  box(c, -14, -11, 9.5, 17, 1.5);
  cut(c, k.iron, k.ink);
  c.fillStyle = k.lamp;
  c.fillRect(-11.700, -8, 5, 5);
  box(c, -16, -13, 13, 3, 1);
  cut(c, colour, k.ink, 1.3);
  glow(c, k.lamp, 14, 0, 10, 0.9);
  dot(c, 14, 0, 2.6);
  cut(c, k.paper, k.ink, 1.1);
  c.restore();
  // What counts, for anybody who is counting.
  glow(c, k.paper, e.x, e.y, 7, 0.55);
  dot(c, e.x, e.y, 1.8);
  c.fillStyle = k.paper;
  c.fill();
  c.globalAlpha = 1;
}

/** An old train that isn't there any more. */
export function drawGhost(c: Pen, k: Colours, at: Spot, t: number): void {
  const e = { ...at, lean: Math.sin(t / 40) * 0.1, cars: [1, 2, 3].map((i) => ({ kind: 'lantern' as const, wait: 0, x: at.x - i * 18, y: at.y - Math.sin((t - i * 10) / 48) * 4 })) } as unknown as Engine;
  glow(c, k.ghost, at.x - 20, at.y, 60, 0.35);
  drawEngine(c, { ...k, iron: k.ghost, ironLit: k.ghost, brass: k.ghost, lamp: k.bubble, ink: k.sea }, e, -t, k.ghost, 0.42 + 0.1 * Math.sin(t / 12));
}

export function drawParcel(c: Pen, k: Colours, x: number, y: number, t: number, size = 1): void {
  c.save();
  c.translate(x, y);
  glow(c, k.lamp, 0, 0, (15 + 3 * Math.sin(t / 7)) * size, 0.75);
  c.rotate(Math.sin(t / 15) * 0.2);
  c.scale(size, size);
  box(c, -6.5, -5.5, 13, 11, 1.5);
  cut(c, k.paper, k.ink);
  c.fillStyle = k.red;
  c.fillRect(-1.2, -4.8, 2.4, 9.6);
  c.fillRect(-5.800, -1.2, 11.6, 2.4);
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(s * 2.6, -7, 2.6, 1.6, s * 0.5, 0, TAU);
    cut(c, k.red, k.ink, 0.9);
  }
  c.restore();
}

// ---------- Theirs ----------

function wings(c: Pen, fill: string, ink: string, size: number, flap: number): void {
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-size * 0.5, s * size * (0.5 + flap), size * 0.5, s * size * (1.5 * flap + 0.4), size * 0.95, s * size * (0.9 * flap + 0.1));
    c.quadraticCurveTo(size * 0.8, s * size * 0.2, 0, 0);
    cut(c, fill, ink, 1.4);
  }
}

export function drawFoe(c: Pen, k: Colours, run: Run, f: Foe): void {
  const t = f.t + f.turn;
  const white = f.hurt < 4;
  const fill = (colour: string) => (white ? k.paper : colour);
  c.save();
  c.translate(f.x, f.y);
  switch (f.kind) {
    case 'moth': {
      const flap = 0.45 + 0.55 * Math.abs(Math.sin(t / 4));
      glow(c, k.dust, 0, 0, 13, 0.3);
      wings(c, fill(k.velvetLit), k.ink, 11, flap);
      c.beginPath();
      c.ellipse(-1, 0, 6, 2.8, 0, 0, TAU);
      cut(c, fill(k.velvet), k.ink, 1.2);
      c.fillStyle = k.lamp;
      c.fillRect(-6, -2.4, 1.800, 1.800);
      c.fillRect(-6, 0.8, 1.8, 1.8);
      break;
    }
    case 'bat': {
      if (t > 110) c.scale(-1, 1);
      const flap = Math.sin(t / 5) * 7;
      for (const s of [-1, 1]) {
        shape(c, [[0, 0], [s * 5 - 2, -5 - flap * 0.6], [s * 14, -3 - flap], [s * 10, 2], [s * 7, 0], [s * 4, 4]]);
        cut(c, fill(k.iron), k.ink, 1.3);
      }
      dot(c, 0, 0, 4.6);
      cut(c, fill(k.iron), k.ink, 1.3);
      shape(c, [[-3, -3], [-3, -8], [0, -4], [3, -8], [3, -3]]);
      cut(c, fill(k.iron), k.ink, 1.1);
      c.fillStyle = k.hot;
      c.fillRect(-2.6, -1.4, 1.7, 1.7);
      c.fillRect(0.800, -1.4, 1.7, 1.7);
      break;
    }
    case 'kite': {
      const a = Math.atan2(f.vy, f.vx || -2);
      c.rotate(a);
      c.strokeStyle = k.paper;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(-9, 0);
      for (let i = 1; i < 5; i++) c.lineTo(-9 - i * 5, Math.sin(t / 5 + i) * 3);
      c.stroke();
      shape(c, [[12, 0], [-1, 9], [-10, 0], [-1, -9]]);
      cut(c, fill(k.red), k.ink);
      shape(c, [[12, 0], [-1, 9], [-1, -9]]);
      cut(c, fill(k.lamp), k.ink, 1);
      break;
    }
    case 'lamp': {
      glow(c, k.ember, 0, 0, 22 + 3 * Math.sin(t / 8), 0.6);
      box(c, -7, -9, 14, 18, 6);
      cut(c, fill(k.hot), k.ink);
      c.strokeStyle = faint(k.ink, 0.5);
      for (const y of [-4, 0, 4]) {
        shape(c, [[-6.5, y], [6.5, y]], false);
        c.stroke();
      }
      box(c, -4, -12, 8, 3, 1);
      cut(c, k.iron, k.ink, 1.2);
      dot(c, -2.5, 0, 1.3);
      c.fillStyle = k.ink;
      c.fill();
      dot(c, 2.5, 0, 1.3);
      c.fill();
      break;
    }
    case 'porter': {
      // Somebody small under somebody else's parcel.
      const flap = 0.35 + 0.65 * Math.abs(Math.sin(t / 3));
      c.save();
      c.translate(0, -8);
      wings(c, fill(k.leaf), k.ink, 12, flap);
      dot(c, -2, 0, 4);
      cut(c, fill(k.leaf), k.ink, 1.3);
      c.fillStyle = k.ink;
      c.fillRect(-5, -1.2, 1.6, 2);
      c.restore();
      drawParcel(c, k, 0, 6, t);
      break;
    }
    case 'signal': {
      const s = f.up ? -1 : 1;
      c.fillStyle = k.ink;
      c.fillRect(-1.700, 0, 3.4, s * 18);
      box(c, -7, -8, 14, 16, 3);
      cut(c, fill(k.iron), k.ink);
      const angry = Math.sin(t / 9) > 0;
      for (const [y, on, colour] of [[-3.4, angry, k.hot], [3.4, !angry, k.lamp]] as const) {
        if (on) glow(c, colour, -1, y, 11, 0.9);
        dot(c, -1, y, 2.7);
        cut(c, on ? colour : k.ink, k.ink, 1);
      }
      break;
    }
    case 'burr': {
      c.rotate(t / 50);
      const n = 11;
      shape(c, Array.from({ length: n * 2 }, (_, i) => [Math.cos((i * Math.PI) / n) * (i % 2 ? 8 : 14), Math.sin((i * Math.PI) / n) * (i % 2 ? 8 : 14)] as const));
      cut(c, fill(k.leaf), k.ink);
      dot(c, 0, 0, 4.500);
      cut(c, k.hot, k.ink, 1.2);
      glow(c, k.hot, 0, 0, 12 + 3 * Math.sin(t / 7), 0.6);
      break;
    }
    case 'crate': {
      box(c, -11, -11, 22, 22, 1.5);
      cut(c, fill(k.brass), k.ink);
      shape(c, [[-8, -8], [8, 8]], false);
      c.stroke();
      shape(c, [[8, -8], [-8, 8]], false);
      c.stroke();
      box(c, -8, -8, 16, 16);
      c.stroke();
      break;
    }
    case 'puffer': {
      const big = 1 + 0.12 * Math.sin(t / 12);
      c.scale(big, 2 - big);
      glow(c, k.bubble, 0, 0, 24, 0.4);
      dot(c, 0, -1, 12);
      cut(c, fill(k.sea), k.ink);
      c.strokeStyle = fill(k.bubble);
      c.lineWidth = 1.8;
      for (let i = -2; i <= 2; i++) {
        c.beginPath();
        c.moveTo(i * 4, 9);
        c.quadraticCurveTo(i * 4 + Math.sin(t / 8 + i) * 4, 15, i * 4 - 2, 21);
        c.stroke();
      }
      dot(c, -4, -2, 1.8);
      c.fillStyle = k.ink;
      c.fill();
      dot(c, 2, -2, 1.8);
      c.fill();
      break;
    }
    case 'meteor':
      glow(c, k.ember, 6, -5, 26, 0.6);
      c.rotate(t / 9);
      shape(c, [[9, 1], [4, 8], [-5, 8], [-9, 0], [-4, -8], [5, -7]]);
      cut(c, fill(k.iron), k.ink);
      dot(c, 2, 2, 2);
      c.fillStyle = k.ink;
      c.fill();
      break;
    case 'crusher': {
      const { top, bottom } = jaws(run, f);
      const { r } = FOES.crusher;
      c.translate(0, -f.y);
      const room = walls(run, f.x);
      for (const [y, edge, s] of [[top, Math.min(0, room.top), -1], [bottom, Math.max(H, room.bottom), 1]] as const) {
        c.beginPath();
        c.rect(-r, Math.min(y, edge), r * 2, Math.abs(y - edge));
        cut(c, k.iron, k.ink);
        c.fillStyle = k.lamp;
        for (let i = 0; i < 4; i++) {
          const at = y + s * (1 + i * 9);
          shape(c, [[-r + 1, at], [r - 1, at + s * 4.5], [r - 1, at + s * 9], [-r + 1, at + s * 4.5]]);
          if (i % 2 === 0) c.fill();
        }
        glow(c, k.hot, 0, y, 16, 0.5);
      }
      break;
    }
  }
  c.restore();
}

// ---------- At the ends ----------

export function drawBoss(c: Pen, k: Colours, b: Boss, t: number, faces: Spot): void {
  const white = b.hurt < 3;
  const fill = (colour: string) => (white ? k.paper : colour);
  if (b.kind === 'express') return drawExpress(c, k, b, t, faces);
  c.save();
  c.translate(b.x, b.y);
  if (b.hp <= 0) c.rotate(Math.sin(t) * 0.05);
  if (b.kind === 'clock') {
    glow(c, k.lamp, 0, 0, 92, 0.35);
    // A coat, a cap, and a clock for a face.
    shape(c, [[-24, 30], [-40, 84], [40, 84], [24, 30]]);
    cut(c, fill(k.iron), k.ink, 2.4);
    for (const y of [50, 64]) {
      dot(c, 0, y, 2.6);
      cut(c, k.brass, k.ink, 1.2);
    }
    dot(c, 0, 0, 43);
    cut(c, fill(k.brass), k.ink, 2.6);
    dot(c, 0, 0, 35);
    cut(c, k.paper, k.ink, 2);
    c.fillStyle = k.ink;
    for (let i = 0; i < 12; i++) {
      c.save();
      c.rotate((i * TAU) / 12);
      c.fillRect(28, -1.2, i % 3 ? 4 : 6, i % 3 ? 1.8 : 3);
      c.restore();
    }
    // He keeps an eye on you.
    const look = Math.atan2(faces.y - b.y, faces.x - b.x);
    for (const s of [-1, 1]) {
      dot(c, s * 11, -8, 6);
      cut(c, '#ffffff', k.ink, 1.5);
      dot(c, s * 11 + Math.cos(look) * 2.8, -8 + Math.sin(look) * 2.8, 2.500);
      c.fillStyle = k.ink;
      c.fill();
      shape(c, [[s * 4, -13 - (b.hp < b.most * 0.4 ? -3 : 0)], [s * 18, -18]], false);
      c.lineWidth = 2.6;
      c.stroke();
    }
    // A moustache at ten to two.
    c.beginPath();
    c.moveTo(0, 7);
    c.quadraticCurveTo(-10, 4, -20, 12);
    c.quadraticCurveTo(-8, 15, 0, 10);
    c.quadraticCurveTo(8, 15, 20, 12);
    c.quadraticCurveTo(10, 4, 0, 7);
    cut(c, k.ink, k.ink, 1);
    const hands = b.trick === 0 && b.t > ENTRANCE ? [[b.a, 33], [b.a * 0.4 + 2, 22]] : [[t / 40 - 1.57, 33], [t / 480, 22]];
    for (const [a, long] of hands as [number, number][]) {
      c.save();
      c.rotate(a);
      shape(c, [[-8, -1.6], [long - 6, -2.6], [long, 0], [long - 6, 2.600], [-8, 1.6]]);
      cut(c, k.red, k.ink, 1.3);
      c.restore();
    }
    dot(c, 0, 0, 3);
    cut(c, k.brass, k.ink, 1.3);
    box(c, -27, -48, 54, 13, 4);
    cut(c, k.red, k.ink, 2.2);
    box(c, -21, -64, 42, 19, 5);
    cut(c, fill(k.iron), k.ink, 2.2);
    dot(c, 0, -50, 5);
    cut(c, k.brass, k.ink, 1.4);
  } else if (b.kind === 'moth') {
    const looks = b.trick === 1 && b.since < 58;
    const flap = 0.55 + 0.45 * Math.sin(t / (looks ? 3 : 9));
    glow(c, k.dust, 0, 0, 120, 0.3);
    for (const s of [-1, 1]) {
      c.save();
      c.scale(1, s * (0.5 + 0.5 * flap));
      c.beginPath();
      c.moveTo(4, 2);
      c.bezierCurveTo(-34, 36, -26, 98, 18, 92);
      c.bezierCurveTo(58, 88, 62, 40, 10, 2);
      cut(c, fill(k.velvetLit), k.ink, 2.4);
      c.beginPath();
      c.moveTo(12, 4);
      c.bezierCurveTo(50, 20, 76, 46, 56, 66);
      c.bezierCurveTo(40, 72, 20, 40, 12, 4);
      cut(c, fill(k.velvet), k.ink, 2);
      // An eye on each wing, and they don't blink.
      dot(c, 12, 60, 14);
      cut(c, k.lamp, k.ink, 2);
      dot(c, 12, 60, 8);
      cut(c, looks ? k.hot : k.red, k.ink, 1.5);
      dot(c, 10, 58, 3);
      c.fillStyle = k.ink;
      c.fill();
      c.restore();
    }
    c.beginPath();
    c.ellipse(14, 0, 30, 11, 0, 0, TAU);
    cut(c, fill(k.velvet), k.ink, 2.2);
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.ellipse(8 + i * 9, 0, 2, 9 - i, 0, 0, TAU);
      c.fillStyle = k.dust;
      c.fill();
    }
    dot(c, -16, 0, 13);
    cut(c, fill(k.paper), k.ink, 2);
    for (const s of [-1, 1]) {
      dot(c, -21, s * 5, 4.2);
      cut(c, looks ? k.hot : k.ink, k.ink, 1);
      c.beginPath();
      c.moveTo(-20, s * 10);
      c.quadraticCurveTo(-34, s * 18, -42, s * (26 + Math.sin(t / 13) * 3));
      c.strokeStyle = k.ink;
      c.lineWidth = 2.4;
      c.stroke();
    }
    if (looks) glow(c, k.hot, -20, 0, 26, 0.8);
  } else {
    const gape = b.trick === 1 && b.since % 150 > 62 && b.since % 150 < 112 ? 1 : 0.35 + 0.1 * Math.sin(t / 20);
    c.beginPath();
    c.moveTo(-30, -18);
    c.bezierCurveTo(-10, -62, 52, -60, 66, -8);
    c.quadraticCurveTo(84, -20 + Math.sin(t / 12) * 8, 100, -30 + Math.sin(t / 12) * 8);
    c.quadraticCurveTo(92, 2, 102, 30 + Math.sin(t / 12) * 8);
    c.quadraticCurveTo(84, 18, 66, 10);
    c.bezierCurveTo(50, 56, 0, 58, -26, 34);
    c.closePath();
    cut(c, fill(k.sea), k.ink, 2.6);
    shape(c, [[20, -50], [34, -70], [48, -44]]);
    cut(c, fill(k.iron), k.ink, 2);
    c.beginPath();
    c.moveTo(18, 12);
    c.quadraticCurveTo(44, 16 + Math.sin(t / 10) * 8, 40, 32);
    c.quadraticCurveTo(22, 30, 18, 12);
    cut(c, fill(k.iron), k.ink, 1.8);
    // The mouth: two rows of things you would rather not see.
    const [jawUp, jawDown] = [-8 - gape * 18, 14 + gape * 22];
    shape(c, [[-46, jawUp], [14, 2], [-44, jawDown]]);
    cut(c, k.ink, k.ink, 2);
    c.fillStyle = k.paper;
    for (let i = 0; i < 5; i++) {
      const f = i / 5;
      const [ux, uy] = [-44 + 50 * f, jawUp + (2 - jawUp) * f * 0.86];
      shape(c, [[ux, uy], [ux + 8, uy + 1], [ux + 4, uy + 11 - i * 1.5]]);
      c.fill();
      const dy = jawDown + (2 - jawDown) * f * 0.86;
      shape(c, [[ux, dy], [ux + 8, dy - 1], [ux + 4, dy - 11 + i * 1.5]]);
      c.fill();
    }
    dot(c, -4, -24, 9);
    cut(c, k.paper, k.ink, 2);
    const look = Math.atan2(faces.y - b.y, faces.x - b.x);
    dot(c, -4 + Math.cos(look) * 4, -24 + Math.sin(look) * 4, 3.4);
    c.fillStyle = k.ink;
    c.fill();
    const light = lureOf(b, t);
    c.beginPath();
    c.moveTo(12, -50);
    c.quadraticCurveTo(-30, -92, light.x - b.x, light.y - b.y);
    c.strokeStyle = k.ink;
    c.lineWidth = 2.6;
    c.stroke();
  }
  c.restore();
  if (b.kind === 'glim') {
    const light = lureOf(b, t);
    glow(c, k.bubble, light.x, light.y, 44 + 5 * Math.sin(t / 9), 0.9);
    dot(c, light.x, light.y, 6);
    cut(c, k.paper, k.ink, 1.5);
  }
}
/** What Old Glim carries in front of him. */
export const lureOf = (b: Boss, t: number): Spot => ({ x: b.x - 74 + Math.sin(t / 26) * 5, y: b.y - 34 + Math.sin(t / 19) * 7 });

function coach(c: Pen, k: Colours, x: number, y: number, kind: number, t: number, white: boolean): void {
  c.save();
  c.translate(x, y);
  wheels(c, k, [-34, -24, 24, 34], 25, 6, t / 5);
  const fill = white ? k.paper : k.coal;
  box(c, -COACH / 2 + 4, -22, COACH - 8, 44, 4);
  cut(c, fill, k.ink, 2.6);
  c.fillStyle = k.red;
  c.fillRect(-COACH / 2 + 6, 12, COACH - 12, 3);
  if (kind === 3) {
    // Coal, heaped.
    c.beginPath();
    c.moveTo(-42, -21);
    for (let i = 0; i < 8; i++) c.lineTo(-36 + i * 10.500, -28 - hash(i) * 8);
    c.lineTo(42, -21);
    cut(c, k.ink, k.ironLit, 1.4);
    glow(c, k.ember, 0, -24, 34, 0.5 + 0.2 * Math.sin(t / 7));
  } else {
    box(c, -COACH / 2 + 1, -27, COACH - 2, 7, 3);
    cut(c, white ? k.paper : k.iron, k.ink, 2);
    const n = kind === 4 ? 2 : 5;
    for (let i = 0; i < n; i++) {
      const wx = -38 + (i + 0.5) * (76 / n);
      const lit = kind === 4 ? k.brass : k.hot;
      if (kind !== 4) glow(c, k.hot, wx, -4, 14, 0.5);
      box(c, wx - (kind === 4 ? 13 : 5), -13, kind === 4 ? 26 : 10, kind === 4 ? 24 : 14, 2);
      cut(c, lit, k.ink, 1.5);
    }
  }
  c.restore();
}

function drawExpress(c: Pen, k: Colours, b: Boss, t: number, faces: Spot): void {
  const white = b.hurt < 3;
  if (b.loose) {
    c.save();
    c.translate(b.loose.x, b.loose.y);
    c.rotate((b.x - b.loose.x) * -0.004);
    coach(c, k, 0, 0, b.cars + 1, t, false);
    glow(c, k.ember, 0, 0, 70, 0.7);
    c.restore();
  }
  for (let i = b.cars; i >= 1; i--) {
    const x = b.x + (b.cars - i) * COACH;
    if (x < W + COACH) coach(c, k, x, b.y + (i === b.cars ? 0 : Math.sin(t / 9 + i) * 0.8), i, t, white && i === b.cars);
  }
  const x = b.x + b.cars * COACH;
  if (x > W + 120) return;
  c.save();
  c.translate(x, b.y);
  // Once it is alone it has turned round.
  if (b.cars) c.scale(-1, 1);
  const fill = white ? k.paper : k.coal;
  wheels(c, k, [-26, -4, 18, 42], 27, 9, t / 4);
  shape(c, [[-34, 34], [-56, 36], [-38, 10]]);
  cut(c, k.red, k.ink, 2.2);
  shape(c, [[-26, -26], [-32, -50], [-10, -50], [-15, -26]]);
  cut(c, fill, k.ink, 2.4);
  box(c, -38, -28, 76, 54, 22);
  cut(c, fill, k.ink, 2.8);
  box(c, 26, -42, 42, 66, 4);
  cut(c, white ? k.paper : k.iron, k.ink, 2.6);
  c.fillStyle = k.hot;
  c.fillRect(36, -32, 20, 18);
  c.fillStyle = k.red;
  c.fillRect(-14, -27, 4, 52);
  c.fillRect(8, -27, 4, 52);
  // A face, if you have to call it that.
  dot(c, -24, 0, 23);
  cut(c, white ? k.paper : k.iron, k.ink, 2.6);
  glow(c, k.lamp, -30, -4, 46, 0.55 + 0.15 * Math.sin(t / 6));
  dot(c, -28, -4, 10);
  cut(c, k.paper, k.ink, 2.2);
  const look = Math.atan2(faces.y - b.y, faces.x - x);
  dot(c, -28 + Math.cos(look) * 4.5, -4 + Math.sin(look) * 4.5, 4);
  c.fillStyle = k.hot;
  c.fill();
  shape(c, [[-42, 9], [-36, 15], [-31, 10], [-26, 16], [-21, 10], [-16, 15], [-11, 9]], false);
  c.strokeStyle = k.paper;
  c.lineWidth = 2.2;
  c.stroke();
  c.restore();
}
