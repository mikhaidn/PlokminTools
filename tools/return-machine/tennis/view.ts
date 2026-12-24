/** Draws a SimState on a canvas from just behind the returner. Reads state, never changes it. */
import { axisAngle, mul, rotate, type Quat } from '../engine/quat.ts';
import { COURT, netHeight, type Vec } from './physics.ts';
import { STRIKE_Z, ZONES, type SimState } from './sim.ts';

export interface Frame {
  state: SimState;
  /** Fraction of a tick since `state`. */
  part: number;
  /** Earlier ball positions, newest first. */
  trail: readonly Vec[];
  /** Left over from the last rewind: where the ball was drawn minus where it is. Fades out. */
  slip: Vec;
  /** The phone's attitude (north = towards the net), or null to animate a stock swing. */
  pose: Quat | null;
}

interface Palette {
  [name: string]: string;
}

const NEAR = 0.3;
const v = (x: number, y: number, z: number): Vec => ({ x, y, z });

export class CourtView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly colors: Palette;
  private w = 0;
  private h = 0;
  private eye = v(0, 2.4, 17);
  private aimX = 0;
  private focal = 1;
  private readonly tilt = 0.17;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.colors = Object.fromEntries(
      ['sky', 'sky-low', 'hills', 'wall', 'wall-text', 'surround', 'court', 'line', 'ball', 'ball-edge', 'net', 'tape', 'metal', 'metal-dark', 'lamp', 'lamp-on', 'frame', 'grip', 'zone', 'good', 'bad'].map((n) => [n, css.getPropertyValue(`--rm-${n}`).trim()]),
    );
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * ratio);
    this.canvas.height = Math.round(this.h * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Keep the whole service box in view on narrow screens and don't zoom in on wide ones.
    this.focal = Math.min(this.h * 1.25, this.w * 1.05);
  }

  // ---------- Projection ----------

  private toEye(p: Vec): Vec {
    const heading = Math.atan2(this.aimX - this.eye.x, this.eye.z);
    const dx = p.x - this.eye.x;
    const dy = p.y - this.eye.y;
    const dz = this.eye.z - p.z;
    const x = dx * Math.cos(heading) - dz * Math.sin(heading);
    const d = dx * Math.sin(heading) + dz * Math.cos(heading);
    return v(x, dy * Math.cos(this.tilt) + d * Math.sin(this.tilt), d * Math.cos(this.tilt) - dy * Math.sin(this.tilt));
  }

  private toScreen(e: Vec): [number, number] {
    return [this.w / 2 + (e.x / e.z) * this.focal, this.h * 0.41 - (e.y / e.z) * this.focal];
  }

  private point(p: Vec): { x: number; y: number; scale: number } | null {
    const e = this.toEye(p);
    if (e.z < NEAR) return null;
    const [x, y] = this.toScreen(e);
    return { x, y, scale: this.focal / e.z };
  }

  /** Projects a polygon, cutting off whatever is behind the camera. */
  private trace(points: readonly Vec[], close = true): boolean {
    const eyes = points.map((p) => this.toEye(p));
    const out: Vec[] = [];
    eyes.forEach((b, i) => {
      const a = eyes[i ? i - 1 : eyes.length - 1]!;
      if ((i || close) && a.z < NEAR !== b.z < NEAR) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push(v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, NEAR));
      }
      if (b.z >= NEAR) out.push(b);
    });
    if (out.length < 2) return false;
    this.ctx.beginPath();
    out.forEach((e, i) => this.ctx[i ? 'lineTo' : 'moveTo'](...this.toScreen(e)));
    if (close) this.ctx.closePath();
    return true;
  }

  private fill(points: readonly Vec[], color: string): void {
    if (!this.trace(points)) return;
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  private stroke(points: readonly Vec[], color: string, metres: number, close = false): void {
    const at = this.point(points[0]!) ?? this.point(points.at(-1)!);
    if (!at || !this.trace(points, close)) return;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = Math.max(0.75, metres * at.scale);
    this.ctx.stroke();
  }

  private ground(x0: number, z0: number, x1: number, z1: number, color: string): void {
    this.fill([v(x0, 0, z0), v(x1, 0, z0), v(x1, 0, z1), v(x0, 0, z1)], color);
  }

  private disc(x: number, z: number, r: number): Vec[] {
    return Array.from({ length: 28 }, (_, i) => v(x + Math.cos((i / 14) * Math.PI) * r, 0.005, z + Math.sin((i / 14) * Math.PI) * r));
  }

  // ---------- Scene ----------

  draw(f: Frame): void {
    const { state: s } = f;
    const { ctx } = this;
    this.eye = v(s.playerX * 0.8, 3.4, STRIKE_Z + 6);
    this.aimX = s.playerX * 0.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    this.backdrop();
    this.courtLines();
    this.marks(s);
    this.machine(s);
    const ball = s.ball && this.ballAt(f, s.ball.p, s.ball.v);
    const beyondNet = !ball || ball.z < 0;
    if (ball && beyondNet) this.ball(ball, f);
    this.net();
    const inFront = ball && ball.z > STRIKE_Z;
    if (ball && !beyondNet && !inFront) this.ball(ball, f);
    this.arrival(s, f.part);
    this.racket(f);
    if (ball && inFront) this.ball(ball, f);
  }

  private ballAt(f: Frame, p: Vec, vel: Vec): Vec {
    const dt = f.part / 120;
    return v(p.x + vel.x * dt + f.slip.x, Math.max(0.033, p.y + vel.y * dt + f.slip.y), p.z + vel.z * dt + f.slip.z);
  }

  private backdrop(): void {
    const { ctx, colors: c } = this;
    const horizon = this.toScreen(this.toEye(v(this.eye.x, 0, -400)))[1];
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, c.sky!);
    sky.addColorStop(1, c['sky-low']!);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.w, this.h);

    const ridge = [0, 9, 5, 16, 11, 22, 13, 19, 8, 14, 6, 11, 0];
    this.fill([...ridge.map((y, i) => v(-150 + i * 25, y * 1.1, -170)), v(150, -2, -170), v(-150, -2, -170)], c.hills!);
    this.ground(-60, -60, 60, 60, c.surround!);

    const back = -COURT.halfLength - 6.5;
    this.fill([v(-60, 0, back), v(60, 0, back), v(60, 4.2, back), v(-60, 4.2, back)], c.wall!);
    const sign = this.point(v(-9, 2.1, back));
    if (sign) {
      ctx.fillStyle = c['wall-text']!;
      ctx.font = `700 ${1.6 * sign.scale}px ${getComputedStyle(this.canvas).fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.letterSpacing = `${0.35 * sign.scale}px`;
      ctx.fillText('PLOKMIN', sign.x, sign.y);
      ctx.letterSpacing = '0px';
    }
  }

  private courtLines(): void {
    const { halfLength: L, halfWidth: W, serviceLine: S } = COURT;
    const D = 5.485; // doubles sideline
    const line = this.colors.line!;
    const t = 0.03;
    this.ground(-D, -L, D, L, this.colors.court!);
    for (const x of [-D, -W, W, D]) this.ground(x - t, -L, x + t, L, line);
    for (const z of [-S, S]) this.ground(-W, z - t, W, z + t, line);
    this.ground(-t, -S, t, S, line);
    for (const z of [-L, L]) {
      this.ground(-D, z - 0.05, D, z + 0.05, line);
      this.ground(-t, z - 0.15 * Math.sign(z), t, z, line);
    }
  }

  private marks(s: SimState): void {
    const { ctx, colors: c } = this;
    if (s.phase !== 'idle') {
      const zone = ZONES[s.zone]!;
      const won = s.phase === 'over' && s.results.at(-1)?.outcome === 'target';
      ctx.globalAlpha = won ? 0.75 : 0.34;
      this.fill(this.disc(zone.x, zone.z, zone.r), c.zone!);
      ctx.globalAlpha = 1;
      this.stroke(this.disc(zone.x, zone.z, zone.r), c.zone!, 0.07, true);
    }
    // Where this set's returns came down.
    for (const r of s.results) if (r.landed) this.fill(this.disc(r.landed.x, r.landed.z, 0.16), r.points ? c.good! : c.bad!);
  }

  private net(): void {
    const { ctx, colors: c } = this;
    const X = COURT.postX;
    const xs = Array.from({ length: 21 }, (_, i) => -X + (i * X) / 10);
    const top = xs.map((x) => v(x, netHeight(x), 0));
    ctx.globalAlpha = 0.28;
    this.fill([...top, v(X, 0, 0), v(-X, 0, 0)], c.net!);
    ctx.globalAlpha = 0.35;
    for (let x = -X; x <= X; x += 0.25) this.stroke([v(x, 0, 0), v(x, netHeight(x), 0)], c.net!, 0.008);
    for (const share of [0.2, 0.4, 0.6, 0.8]) this.stroke(xs.map((x) => v(x, netHeight(x) * share, 0)), c.net!, 0.008);
    ctx.globalAlpha = 1;
    this.stroke(top.map((p) => v(p.x, p.y - 0.03, 0)), c.tape!, 0.06);
    this.stroke([v(0, 0, 0), v(0, netHeight(0), 0)], c.tape!, 0.05);
    for (const x of [-X, X]) this.stroke([v(x, 0, 0), v(x, COURT.netPost + 0.04, 0)], c['metal-dark']!, 0.09);
  }

  private machine(s: SimState): void {
    const { ctx, colors: c } = this;
    const court = s.number ? (s.number % 2 === 1 ? 1 : -1) : 1;
    const x = -court * 0.7;
    const z = -COURT.halfLength + 0.1;
    ctx.globalAlpha = 0.25;
    this.fill(this.disc(x, z, 0.8), '#000');
    ctx.globalAlpha = 1;
    for (const dx of [-0.5, 0.5]) this.stroke([v(x + dx, 0, z), v(x + dx * 0.45, 2.3, z)], c['metal-dark']!, 0.08);
    this.stroke([v(x - 0.36, 1.2, z), v(x + 0.36, 1.2, z)], c['metal-dark']!, 0.05);
    // It kicks back as it fires.
    const kick = s.phase === 'serve' ? Math.exp(-(s.tick - s.since) / 8) * 0.12 : 0;
    const box = (w: number, y0: number, y1: number, color: string) => this.fill([v(x - w, y0 + kick, z), v(x + w, y0 + kick, z), v(x + w, y1 + kick, z), v(x - w, y1 + kick, z)], color);
    box(0.55, 2.25, 3.25, c.metal!);
    this.fill([v(x - 0.55, 3.25 + kick, z), v(x + 0.55, 3.25 + kick, z), v(x + 0.8, 3.7 + kick, z), v(x - 0.8, 3.7 + kick, z)], c['metal-dark']!);
    const mouth = this.point(v(x, 2.75 + kick, z + 0.05));
    if (mouth) {
      ctx.fillStyle = c['metal-dark']!;
      ctx.beginPath();
      ctx.arc(mouth.x, mouth.y, 0.27 * mouth.scale, 0, 7);
      ctx.fill();
    }
    // Three lamps count the ball in.
    const lit = s.phase === 'windup' ? Math.min(3, 1 + Math.floor((s.tick - s.since) / 33)) : 0;
    for (let i = 0; i < 3; i++) {
      const lamp = this.point(v(x + (i - 1) * 0.3, 2.38 + kick, z + 0.05));
      if (!lamp) continue;
      ctx.fillStyle = i < lit ? c['lamp-on']! : c.lamp!;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, Math.max(1.5, 0.075 * lamp.scale), 0, 7);
      ctx.fill();
    }
  }

  private ball(p: Vec, f: Frame): void {
    const { ctx, colors: c } = this;
    const at = this.point(p);
    if (!at) return;
    const shadow = this.point(v(p.x, 0, p.z));
    // Drawn larger than life: a real ball at the far end would be two pixels wide.
    const r = Math.max(3, 0.062 * at.scale);
    if (shadow) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, r * 1.1, r * 0.4, 0, 0, 7);
      ctx.fill();
    }
    let prev = at;
    ctx.lineCap = 'butt';
    f.trail.forEach((t, i) => {
      const fade = 1 - (i + 1) / (f.trail.length + 1);
      const q = this.point(v(t.x + f.slip.x * fade, t.y + f.slip.y * fade, t.z + f.slip.z * fade));
      if (!q) return;
      ctx.globalAlpha = fade * 0.5;
      ctx.strokeStyle = c.ball!;
      ctx.lineWidth = Math.max(1, 0.1 * q.scale * fade);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
      prev = q;
    });
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.ball!;
    ctx.strokeStyle = c['ball-edge']!;
    ctx.lineWidth = Math.max(0.75, r * 0.12);
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, 7);
    ctx.fill();
    ctx.stroke();
    if (r > 6) {
      ctx.beginPath();
      ctx.arc(at.x - r * 1.15, at.y, r * 0.95, -0.75, 0.75);
      ctx.stroke();
    }
  }

  /** A ring that closes on the contact point as the ball arrives. The fastest serves come without it. */
  private arrival(s: SimState, part: number): void {
    if (s.phase !== 'serve' || !s.serve || s.crossing || s.config.level === 'tour') return;
    const { at, tick } = s.serve.arrives;
    const left = (tick - s.tick - part) / 120;
    const p = this.point(at);
    if (!p || left > 0.7 || left < 0) return;
    const { ctx } = this;
    ctx.globalAlpha = 0.85 * (1 - left / 0.7);
    ctx.strokeStyle = this.colors.line!;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (0.1 + left * 1.1) * p.scale, 0, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** The racket is the phone: same attitude, held at the returner's side. */
  private racket(f: Frame): void {
    const { ctx, colors: c } = this;
    const { state: s } = f;
    const hand = s.config.hand === 'right' ? 1 : -1;
    const side = s.phase === 'idle' || s.phase === 'windup' ? hand : s.side;
    const local = f.pose ? (p: [number, number, number]) => rotate(f.pose!, p) : stockSwing(s, side);
    const head = local([0, 1, 0]);
    // World (east, north, up) to court (right, up, towards you). The arm trails the racket.
    const grip = v(s.playerX + side * 0.5 + head[0] * 0.35, 1.05 + head[2] * 0.3, STRIKE_Z + 0.5 - head[1] * 0.35);
    const size = 1.25;
    const place = (x: number, y: number): Vec => {
      const r = local([x * size, y * size, 0]);
      return v(grip.x + r[0], grip.y + r[2], grip.z - r[1]);
    };
    const oval = Array.from({ length: 32 }, (_, i) => {
      const a = (i / 16) * Math.PI;
      return place(Math.sin(a) * 0.13, 0.52 - Math.cos(a) * 0.165);
    });
    ctx.globalAlpha = 0.14;
    this.fill(oval, c.line!);
    ctx.globalAlpha = 0.6;
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.026;
      const dy = 0.165 * Math.sqrt(1 - (x / 0.13) ** 2);
      this.stroke([place(x, 0.52 - dy), place(x, 0.52 + dy)], c.line!, 0.004);
      const y = i * 0.033;
      const dx = 0.13 * Math.sqrt(1 - (y / 0.165) ** 2);
      this.stroke([place(-dx, 0.52 + y), place(dx, 0.52 + y)], c.line!, 0.004);
    }
    ctx.globalAlpha = 1;
    this.stroke(oval, c.frame!, 0.03, true);
    for (const x of [-0.06, 0.06]) this.stroke([place(0, 0.2), place(x, 0.375)], c.frame!, 0.024);
    this.stroke([place(0, 0.1), place(0, 0.22)], c.frame!, 0.032);
    this.stroke([place(0, -0.08), place(0, 0.12)], c.grip!, 0.045);
  }
}

/** Without a phone there is no attitude to copy, so play a stock swing around the peak. */
function stockSwing(s: SimState, side: 1 | -1): (p: [number, number, number]) => readonly [number, number, number] {
  const since = s.swing ? s.tick - s.swing.peak : Infinity;
  const loaded = s.phase === 'serve' && since > 60;
  // Heading from straight ahead: drawn back to the side, through the ball, across the body.
  const back = side * (loaded ? 1.9 : 0.5);
  let turn = back;
  if (since > -20 && since < 60) turn = side * (1.9 - 3.2 / (1 + Math.exp(-since / 5)));
  const lift = since > -20 && since < 60 ? (s.swing!.lift * 0.6) / (1 + Math.exp(-since / 5)) : 0.35;
  // Then lift the head, and roll the frame onto its edge so the strings face the ball.
  const q = mul(mul(axisAngle([0, 0, 1], -turn), axisAngle([1, 0, 0], lift)), axisAngle([0, 1, 0], Math.PI / 2));
  return (p) => rotate(q, p);
}
