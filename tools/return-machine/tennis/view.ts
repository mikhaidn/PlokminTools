/** Draws either game on a canvas from just behind the players. Reads state, never changes it. */
import { axisAngle, IDENTITY, mul, rotate, type Quat } from '../../../src/motion/quat.ts';
import { Sharpness } from '../../../src/shared/sharpness.ts';
import { armTo, attitude, place, type Racket } from './arm.ts';
import { COURT, netHeight, type Vec } from './physics.ts';
import type { GameState } from './game.ts';
import { STRIKE_Z, ZONES, type Contact, type SimState, type Swing } from './sim.ts';
import { alone, racketOf, WALL, type WallState } from './wall.ts';

export interface Frame {
  state: GameState;
  /** Fraction of a tick since `state`. */
  part: number;
  /** Earlier ball positions, newest first. */
  trail: readonly Vec[];
  /** Left over from the last rewind: where the ball was drawn minus where it is. Fades out. */
  slip: Vec;
  /** Each player's phone attitude (north = straight ahead), or null to animate a stock swing. */
  poses: readonly [Quat | null, Quat | null];
}

/** A player as drawn: a body, with the racket held out from its middle. */
interface Figure {
  x: number;
  z: number;
  /** Side the ball is on, and the side of the racket hand. */
  side: 1 | -1;
  hand: 1 | -1;
  pose: Quat | null;
  swing: Swing | null;
  waiting: boolean;
  color: string;
  /** Where a real racket is on the court. Otherwise it goes with the pose. */
  racket?: Racket | null;
}

interface Palette {
  [name: string]: string;
}

const NEAR = 0.3;
/** Ticks a dent in the ball, a jolt of the view and a ring on the ground last. */
const DENT = 9;
const JOLT = 10;
const RING = 34;
/** How long a swing takes to finish after the ball has gone. */
const FOLLOW_THROUGH = 45;
/** The ball turns this much slower than it really does, or it would only flicker. */
const SEEN_SPIN = 0.09;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The seam of a tennis ball, on a ball of radius 1. */
const SEAM: readonly [number, number, number][] = Array.from({ length: 41 }, (_, i) => {
  const a = (i / 20) * Math.PI;
  return [0.75 * Math.cos(a) + 0.25 * Math.cos(3 * a), 0.75 * Math.sin(a) - 0.25 * Math.sin(3 * a), 0.866 * Math.sin(2 * a)];
});
const v = (x: number, y: number, z: number): Vec => ({ x, y, z });

export class CourtView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly colors: Palette;
  private readonly sharp = new Sharpness();
  private w = 0;
  private h = 0;
  private eye = v(0, 2.4, 17);
  private aimX = 0;
  private focal = 1;
  private readonly tilt = 0.17;
  /** How the ball has turned so far, and when it was last drawn. */
  private turned: Quat = IDENTITY;
  private turnedAt = 0;
  private jolt = 0;
  /** Where the view stands when it follows somebody playing alone. */
  private follow = { x: 0, z: 9.9, at: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.colors = Object.fromEntries(
      ['sky', 'sky-low', 'hills', 'wall', 'wall-text', 'surround', 'court', 'line', 'ball', 'ball-edge', 'net', 'tape', 'metal', 'metal-dark', 'lamp', 'lamp-on', 'grip', 'body', 'sleeve', 'topspin', 'backspin', 'curve', 'concrete', 'tin', 'zone', 'good', 'bad'].map((n) => [n, css.getPropertyValue(`--rm-${n}`).trim()]),
    );
    for (const n of [1, 2]) this.colors[`p${n}`] = css.getPropertyValue(`--player-${n}`).trim();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    const ratio = this.sharp.ratio();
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
    return [this.w / 2 + (e.x / e.z) * this.focal, this.h * 0.41 - (e.y / e.z) * this.focal + this.jolt];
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

  /** The same, standing up against the wall. */
  private upright(x: number, y: number, r: number): Vec[] {
    return Array.from({ length: 24 }, (_, i) => v(x + Math.cos((i / 12) * Math.PI) * r, y + Math.sin((i / 12) * Math.PI) * r, 0.01));
  }

  /** Spreads from where the ball struck the floor or the wall, wider for a harder ball. Backspin that bites leaves a mark of its own. */
  private ring(contact: Contact | null, tick: number): void {
    const age = contact ? (tick - contact.tick) / RING : 1;
    if (!contact || contact.on === 'strings' || age < 0 || age >= 1) return;
    const { at, force, bite } = contact;
    const r = 0.1 + (0.2 + 0.7 * force) * (1 - (1 - age) ** 3);
    const color = bite ? this.colors.backspin! : this.colors.line!;
    this.ctx.globalAlpha = (1 - age) * (bite ? 0.95 : 0.3 + 0.5 * force);
    this.stroke(contact.on === 'wall' ? this.upright(at.x, at.y, r) : this.disc(at.x, at.z, r), color, 0.05, true);
    // Scuffed towards the player: where it was going before it was held back.
    if (bite) for (const dx of [-0.12, 0, 0.12]) this.stroke([v(at.x + dx, 0.005, at.z + 0.1), v(at.x + dx * 1.6, 0.005, at.z + 0.35 + 0.5 * age)], color, 0.05);
    this.ctx.globalAlpha = 1;
  }

  // ---------- Scene ----------

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.resize();
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.jolt = this.jolted(f.state);
    if (f.state.game === 'return') this.drawReturn(f, f.state);
    else this.drawWall(f, f.state);
  }

  /** A hit, and the ball against the wall, knock the view a little. Harder is more. */
  private jolted({ contact, tick, phase }: GameState): number {
    if (!contact || contact.on === 'floor' || phase === 'idle' || calm()) return 0;
    const age = tick - contact.tick;
    return age < 0 || age > JOLT * 4 ? 0 : this.h * 0.009 * contact.force ** 2 * Math.exp(-age / JOLT) * Math.cos(age * 0.8);
  }

  private drawReturn(f: Frame, s: SimState): void {
    this.eye = v(s.playerX * 0.92, 3.4, STRIKE_Z + 6);
    this.aimX = s.playerX * 0.3;
    this.backdrop();
    this.sign(v(-9, 2.1, -COURT.halfLength - 6.5), 1.6, this.colors['wall-text']!);
    this.courtLines();
    this.marks(s);
    this.ring(s.contact, s.tick + f.part);
    this.machine(s);
    const waiting = s.phase !== 'serve' && s.phase !== 'return';
    const hand = s.config.hand === 'right' ? 1 : -1;
    this.inDepthOrder([
      { z: 0, draw: () => this.net() },
      ...this.ballItem(f),
      this.figureItem({ x: s.playerX, z: STRIKE_Z + 0.4, side: waiting ? hand : s.side, hand, pose: f.poses[0], swing: s.swing, waiting, color: this.colors.p1! }, s.tick),
    ]);
    if (s.phase === 'serve' && s.serve && !s.crossing && s.config.level !== 'tour') this.arrival(s.serve.arrives.at, s.serve.arrives.tick - s.tick - f.part, this.colors.line!);
  }

  /** One player can have the view to themselves: close behind them, and closer to the ball. */
  private walkAlong(p: { x: number; z: number }, tick: number): void {
    const c = this.follow;
    const part = 1 - Math.exp(-Math.min(30, Math.abs(tick - c.at)) / 22);
    this.follow = { x: c.x + (p.x - c.x) * part, z: c.z + (p.z - c.z) * part, at: tick };
    this.eye = v(this.follow.x * 0.6, 3.3, this.follow.z + 5.6);
    this.aimX = this.follow.x * 0.4;
  }

  private drawWall(f: Frame, s: WallState): void {
    const { colors: c } = this;
    if (alone(s)) this.walkAlong(s.players[0], s.tick + f.part);
    else {
      this.eye = v(0, 3.9, 17.6);
      this.aimX = 0;
    }
    this.backdrop();
    const { halfWidth: W, back: B, top: T, line: L } = WALL;
    this.ground(-W, 0, W, B, c.court!);
    for (const x of [-W, W]) this.ground(x - 0.04, 0, x + 0.04, B, c.line!);
    this.ground(-W, B - 0.05, W, B + 0.05, c.line!);
    this.fill([v(-W, 0, 0), v(W, 0, 0), v(W, T, 0), v(-W, T, 0)], c.concrete!);
    this.fill([v(-W, 0, 0), v(W, 0, 0), v(W, L, 0), v(-W, L, 0)], c.tin!);
    this.sign(v(0, 3.5, 0), 0.8, c.tin!);
    this.stroke([v(-W, L, 0), v(W, L, 0)], c.p1!, 0.08);
    this.stroke([v(-W, 0, 0), v(-W, T, 0), v(W, T, 0), v(W, 0, 0)], c.line!, 0.07);

    for (const [i, m] of s.marks.entries()) {
      this.ctx.globalAlpha = 0.12 + (0.4 * (i + 1)) / s.marks.length;
      this.fill(this.upright(m.x, m.y, 0.09), c.ball!);
    }
    this.ctx.globalAlpha = 1;
    this.ring(s.contact, s.tick + f.part);

    const people = alone(s) ? ([0] as const) : ([0, 1] as const);
    const hand = s.config.hand === 'right' ? 1 : -1;
    this.inDepthOrder([
      ...this.ballItem(f),
      ...people.map((p) => {
        const me = s.players[p];
        const due = s.arrival && s.turn === p;
        const tick = s.tick + f.part;
        const racket = racketOf(s, p, tick, s.phase === 'rally' && s.ball ? this.ballAt(f, s.ball.p, s.ball.v) : null);
        const pose = racket && me.held ? attitude(me.held, tick) : f.poses[p];
        const struck = s.lastHit?.player === p && s.tick - s.lastHit.tick < FOLLOW_THROUGH ? s.lastHit.side : null;
        return this.figureItem({ x: me.x, z: me.z, side: struck ?? (due ? s.arrival!.side : hand), hand, pose, racket, swing: me.swing, waiting: !due && struck === null, color: p ? c.p2! : c.p1! }, s.tick);
      }),
    ]);
    if (s.phase === 'rally' && s.arrival) this.arrival(s.arrival.at, s.arrival.tick - s.tick - f.part, s.turn ? c.p2! : c.p1!);
  }

  private inDepthOrder(items: { z: number; draw(): void }[]): void {
    for (const i of items.sort((a, b) => a.z - b.z)) i.draw();
  }

  private ballItem(f: Frame): { z: number; draw(): void }[] {
    const { ball } = f.state;
    if (!ball) return [];
    const at = this.ballAt(f, ball.p, ball.v);
    return [{ z: at.z, draw: () => this.ball(at, f) }];
  }

  private figureItem(p: Figure, tick: number): { z: number; draw(): void } {
    return { z: p.z, draw: () => this.figure(p, tick) };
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
  }

  private sign(p: Vec, size: number, color: string): void {
    const { ctx } = this;
    const at = this.point(p);
    if (!at) return;
    ctx.fillStyle = color;
    ctx.font = `700 ${size * at.scale}px ${getComputedStyle(this.canvas).fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = `${0.25 * size * at.scale}px`;
    ctx.fillText('PLOKMIN', at.x, at.y);
    ctx.letterSpacing = '0px';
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
    const r = Math.max(this.h * 0.0075, 0.098 * at.scale);
    const high = Math.max(0, p.y);
    if (shadow) {
      // Small and dark when it is about to land, wide and faint when it is high.
      ctx.globalAlpha = 0.5 / (1 + high * 0.6);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      const wide = r * (1.05 + high * 0.18);
      ctx.ellipse(shadow.x, shadow.y, wide, wide * 0.38, 0, 0, 7);
      ctx.fill();
    }
    const trail = this.spinColor(f);
    let prev = at;
    ctx.lineCap = 'butt';
    f.trail.forEach((t, i) => {
      const fade = 1 - (i + 1) / (f.trail.length + 1);
      const q = this.point(v(t.x + f.slip.x * fade, t.y + f.slip.y * fade, t.z + f.slip.z * fade));
      if (!q) return;
      ctx.globalAlpha = fade * 0.6;
      ctx.strokeStyle = trail;
      ctx.lineWidth = Math.max(1, 0.1 * q.scale * fade);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
      prev = q;
    });
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(at.x, at.y);
    this.dent(f.state, f.part, r);
    const light = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.05);
    light.addColorStop(0, c.ball!);
    light.addColorStop(0.6, c.ball!);
    light.addColorStop(1, c['ball-edge']!);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.fill();
    this.seam(f, r);
    ctx.restore();
  }

  /** Pressed flat against whatever it has just struck, and springing back. */
  private dent({ contact, tick }: GameState, part: number, r: number): void {
    const age = contact ? tick + part - contact.tick : DENT;
    if (!contact || age < 0 || age >= DENT) return;
    const flat = (0.15 + 0.35 * contact.force) * (1 - age / DENT);
    // The floor flattens it from below. The wall and the strings do so along the line of sight, which looks like spreading.
    if (contact.on === 'floor') {
      this.ctx.translate(0, r * flat);
      this.ctx.scale(1 + flat * 0.6, 1 - flat);
    } else this.ctx.scale(1 + flat * 0.7, 1 + flat * 0.7);
  }

  /** The seam turns the way the ball does, slowly enough to follow. */
  private seam(f: Frame, r: number): void {
    const { ctx } = this;
    const { w } = f.state.ball!;
    const now = f.state.tick + f.part;
    const spin = Math.hypot(w.x, w.y, w.z);
    const angle = ((spin * SEEN_SPIN) / 120) * Math.min(20, Math.max(0, now - this.turnedAt));
    this.turnedAt = now;
    if (angle > 1e-6) this.turned = mul(axisAngle([w.x / spin, w.y / spin, w.z / spin], angle), this.turned);
    if (r < 5) return;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1.2, r * 0.17);
    ctx.beginPath();
    let down = false;
    for (const s of SEAM) {
      const [x, y, z] = rotate(this.turned, [...s]);
      if (z > 0.08) ctx[down ? 'lineTo' : 'moveTo'](x * r, -y * r);
      down = z > 0.08;
    }
    ctx.stroke();
  }

  /** The trail shows the spin: which way the ball will bend, dip or bite. */
  private spinColor(f: Frame): string {
    const { colors: c } = this;
    const { v: vel, w } = f.state.ball!;
    const top = (w.x * Math.sign(vel.z)) / (2 * Math.PI);
    if (Math.abs(w.y) / (2 * Math.PI) > 9) return c.curve!;
    return top > 24 ? c.topspin! : top < -8 ? c.backspin! : c.ball!;
  }

  /** A ring that closes on the contact point as the ball arrives. */
  private arrival(at: Vec, ticks: number, color: string): void {
    const left = ticks / 120;
    const p = this.point(at);
    if (!p || left > 0.7 || left < 0) return;
    const { ctx } = this;
    ctx.globalAlpha = 0.9 * (1 - left / 0.7);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (0.1 + left * 1.1) * p.scale, 0, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /**
   * A player seen from behind. The racket hangs off the middle of the body and reaches out
   * whichever way the phone points, so left and right of the body look the way they feel.
   */
  private figure(p: Figure, tick: number): void {
    const { ctx, colors: c } = this;
    const q = p.pose ?? stockSwing(p, tick);
    const local = (at: [number, number, number]) => rotate(q, at);
    const at = (a: Vec) => v(p.x + a.x, a.y, p.z + a.z);
    const held = p.racket?.grip;
    const reach = held ? v(held.x - p.x, held.y, held.z - p.z) : place(q).grip;
    const { shoulder, elbow } = armTo(reach, p.hand);
    const grip = at(reach);
    // What the arm can't reach, the body leans to.
    const lean = Math.max(-0.45, Math.min(0.45, shoulder.x - p.hand * 0.2));
    const neck = Math.max(1.05, Math.min(1.45, shoulder.y + 0.04));

    ctx.globalAlpha = 0.25;
    this.fill(this.disc(p.x, p.z, 0.42), '#000');
    ctx.globalAlpha = 1;
    const reaching = () => {
      this.stroke([at(shoulder), at(elbow)], c.sleeve!, 0.12);
      this.stroke([at(elbow), grip], c.sleeve!, 0.09);
      this.racket(local, grip, p.color);
    };
    const inFront = reach.z < 0 && local([0, 1, 0])[1] > 0;
    if (inFront) reaching();
    for (const side of [-1, 1]) this.stroke([v(p.x + side * 0.1, 0.85, p.z), v(p.x + side * 0.2, 0.06, p.z)], c.body!, 0.15);
    this.fill([v(p.x + lean - 0.24, neck, p.z), v(p.x + lean + 0.24, neck, p.z), v(p.x + 0.17, 0.82, p.z), v(p.x - 0.17, 0.82, p.z)], p.color);
    this.stroke([v(p.x + lean - 0.22, neck, p.z), v(p.x + lean + 0.22, neck, p.z)], p.color, 0.1);
    this.stroke([v(p.x + lean - p.hand * 0.24, neck - 0.04, p.z), v(p.x + lean - p.hand * 0.36, neck - 0.37, p.z - 0.1)], c.sleeve!, 0.09);
    const skull = this.point(v(p.x + lean * 1.2, neck + 0.24, p.z));
    if (skull) {
      ctx.fillStyle = c.body!;
      ctx.beginPath();
      ctx.arc(skull.x, skull.y, 0.125 * skull.scale, 0, 7);
      ctx.fill();
    }
    if (!inFront) reaching();
  }

  private racket(local: (p: [number, number, number]) => readonly [number, number, number], grip: Vec, color: string): void {
    const { ctx, colors: c } = this;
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
    this.stroke(oval, color, 0.03, true);
    for (const x of [-0.06, 0.06]) this.stroke([place(0, 0.2), place(x, 0.375)], color, 0.024);
    this.stroke([place(0, 0.1), place(0, 0.22)], color, 0.032);
    this.stroke([place(0, -0.08), place(0, 0.12)], c.grip!, 0.045);
  }
}

/** Without a phone there is no attitude to copy, so play a stock swing around the peak. */
function stockSwing({ side, swing, waiting }: Figure, tick: number): Quat {
  const since = swing ? tick - swing.peak : Infinity;
  const swinging = since > -20 && since < 60;
  const through = 1 / (1 + Math.exp(-since / 5)); // 0 drawn back, 1 followed through
  // Heading from straight ahead: drawn back to the side, through the ball, across the body.
  const turn = side * (swinging ? 1.9 - 3.2 * through : waiting ? 0.5 : 1.9);
  const lift = swinging ? swing!.lift * 0.6 * through : 0.35;
  // Then lift the head, and roll the frame onto its edge so the strings face the ball.
  return mul(mul(axisAngle([0, 0, 1], -turn), axisAngle([1, 0, 0], lift)), axisAngle([0, 1, 0], Math.PI / 2));
}
