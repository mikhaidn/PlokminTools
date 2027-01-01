/** Draws a ballpark in a cornfield for each player: from behind the plate, and then after the ball. Reads state, never changes it. */
import type { Seat } from '../../src/motion/seats.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import { live, pitchAt, playing, secs, TICKS_PER_SECOND, type GameState, type Pitch, type Play } from './game.ts';
import { Lens, type Eye, type Frame, type Seen } from './lens.ts';
import { ballAt, BASES, CROWS, crowAt, fenceAt, FENCE_HIGH, STEPS, ZONE, type Flight, type Spot } from './park.ts';

export interface Dot {
  x: number;
  y: number;
}
/** Somebody at the plate, in upper bodies from between the shoulders: right and up. */
export interface Figure {
  head: Dot;
  /** Shoulders and hips, all the way round. */
  trunk: readonly Dot[];
  arms: readonly (readonly Dot[])[];
  legs: readonly (readonly Dot[])[];
  /** Where they hold the bat. */
  grip: Dot;
}
export interface Batter {
  seat: Seat;
  /** Null for somebody the camera doesn't show, who is drawn anyway. */
  figure: Figure | null;
  side: 1 | -1;
  /** On the page's clock. */
  swungAt: number;
}
export interface Scene {
  state: GameState;
  /** Of the next tick, 0 to 1. */
  part: number;
  /** The page's clock. */
  time: number;
  /** One for each park. */
  batters: readonly Batter[];
  /** Who moves the scarecrow's arms, when that is a player. */
  pitcher: Batter | null;
}

const COLORS = ['sky', 'sky-mid', 'sky-low', 'sun', 'hill', 'corn', 'corn-dark', 'corn-top', 'grass', 'grass-light', 'dirt', 'line', 'fence', 'fence-top', 'ink', 'straw', 'shirt', 'patch', 'hat', 'crow', 'beak', 'ball', 'seam', 'wild', 'wood', 'barn', 'roof', 'steel', 'lamp', 'pop', 'pop-dark'] as const;
type Color = (typeof COLORS)[number];

const TAU = Math.PI * 2;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, part: number) => a + part * (b - a);
/** The same numbers every time, for things that only have to look scattered. */
const scatter = (n: number) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1;

/** Behind the catcher, and further back and up for a ball that is on its way. */
const HOME: Eye = { x: 0, y: 1.75, z: -4.4, yaw: 0, pitch: -0.045, zoom: 2.05 };
const [FOLLOW_MS, RETURN_MS] = [260, 170];
/** The bat stays on the ball for a moment, so that everybody sees it. */
const HOLD_S = 0.07;
/** A hit is often known late. It is shown from the bat on, and this much faster until it has caught up. */
const CATCH_UP = 1.4;
const SWING_MS = 230;
/** Upper body in metres, and how high the shoulders are. */
const [BODY, SHOULDERS] = [0.54, 1.42];

const flat = (x: number, z: number): Spot => ({ x, y: 0, z });
const round = (x: number, z: number, r: number, n = 26, from = 0, to = TAU): Spot[] => Array.from({ length: n }, (_, i) => flat(x + r * Math.sin(from + ((to - from) * i) / (n - 1)), z + r * Math.cos(from + ((to - from) * i) / (n - 1))));
const arc = (from: number, to: number, steps: number, r: (a: number) => number): Spot[] => Array.from({ length: steps + 1 }, (_, i) => {
  const a = mix(from, to, i / steps);
  return flat(Math.sin(a) * r(a), Math.cos(a) * r(a));
});
/** The fence goes on a little past the foul lines. */
const WIDE = 1.02;
const QUARTER = Math.PI / 4;
const STRIPES = Array.from({ length: 14 }, (_, i) => [flat(0, 0), ...arc(mix(-WIDE, WIDE, i / 14), mix(-WIDE, WIDE, (i + 1) / 14), 4, fenceAt)]);
const FENCE = arc(-WIDE, WIDE, 40, fenceAt);
const DIRT = [flat(0, -3), ...round(0, 18.4, 29, 30, -1.72, 1.72)];
const INNER = [flat(0, 3.6), flat(16.6, 19.4), flat(0, 35.6), flat(-16.6, 19.4)];
const CORN = [1.5, 4.5, 9].map((back) => arc(-1.25, 1.25, 150, (a) => fenceAt(a) + back));

interface Eyes extends Eye {
  time: number;
}

export class ParkView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly c: Record<Color, string>;
  private readonly players: readonly string[];
  private readonly sharp = new Sharpness();
  private readonly eyes: Eyes[] = [];
  /** When each hit was first known here. */
  private readonly known = new Map<string, number>();
  private readonly grips: { p: number }[] = [];
  private lens = new Lens(HOME, { x: 0, y: 0, w: 1, h: 1 });
  private frame: Frame = { x: 0, y: 0, w: 1, h: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--lg-${n}`).trim()])) as Record<Color, string>;
    this.players = [1, 2].map((n) => css.getPropertyValue(`--player-${n}`).trim());
  }

  /** Whose park a point on the page is in. */
  seatAt(clientX: number, players: number): Seat {
    const box = this.canvas.getBoundingClientRect();
    return Math.min(players - 1, Math.max(0, Math.floor(((clientX - box.left) / box.width) * players)));
  }

  draw({ state: s, part, time, batters, pitcher }: Scene): void {
    const { canvas, ctx } = this;
    this.sharp.keepUp();
    const ratio = this.sharp.ratio();
    const [w, h] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    ctx.lineCap = ctx.lineJoin = 'round';
    const count = batters.length;
    batters.forEach((batter, n) => {
      this.frame = { x: (w * n) / count, y: 0, w: w / count, h };
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.frame.x, 0, this.frame.w, h);
      ctx.clip();
      this.park(s, s.tick + part, time, batter, pitcher);
      ctx.restore();
      if (n) {
        ctx.fillStyle = this.c.ink;
        ctx.fillRect(this.frame.x - 3 * ratio, 0, 6 * ratio, h);
      }
    });
  }

  /** Seconds since the bat, as shown: a hit that was reported late starts at the bat all the same. */
  private shown(s: GameState, seat: Seat, play: Play, now: number, time: number): number {
    const key = `${s.game}.${seat}.${play.pitch}`;
    if (!this.known.has(key)) this.known.set(key, time);
    const since = (time - this.known.get(key)!) / 1000 - HOLD_S;
    return clamp((now - play.at) / TICKS_PER_SECOND, 0, Math.max(0, since) * CATCH_UP);
  }

  private park(s: GameState, now: number, time: number, batter: Batter, pitcher: Batter | null): void {
    const { seat } = batter;
    const play = s.players[seat]?.play;
    const pitch = live(s);
    const current = pitch && play?.pitch === pitch.n && playing(s) ? play : null;
    const flight = current?.flight ?? null;
    const t = flight ? this.shown(s, seat, current!, now, time) : 0;
    const ball = flight ? ballAt(flight, t) : null;
    this.look(seat, flight && t > 0.12 ? ball : null, time);

    this.sky(time);
    this.ground();
    this.beyond(time);
    if (flight?.outcome === 'homer') this.popcorn(flight, t);
    if (ball && Math.hypot(ball.x, ball.z) > fenceAt(Math.atan2(ball.x, ball.z)) && t < this.lands(flight!)) this.ball(ball, null, time);
    this.fence();

    // Furthest first.
    const things: { z: number; draw(): void }[] = CROWS.map((_, n) => {
      const at = crowAt(flight, n, t);
      return { z: at.z, draw: () => this.crow(at, n, time, flight?.crow?.n === n && t > 0.3 && t < flight.crow.at) };
    });
    things.push({ z: 18.4, draw: () => this.scarecrow(pitch, now, time, pitcher) });
    if (ball && Math.hypot(ball.x, ball.z) <= fenceAt(Math.atan2(ball.x, ball.z))) things.push({ z: ball.z - 0.1, draw: () => this.ball(ball, null, time) });
    if (pitch && !flight && now >= pitch.thrown && playing(s)) this.thrown(pitch, now, things, time);
    things.sort((a, b) => b.z - a.z).forEach((x) => x.draw());

    const near = clamp(1 - (this.eyes[seat]!.y - HOME.y) / 2);
    if (near > 0) {
      this.zone(near * (pitch && playing(s) ? 0.9 : 0.35));
      this.batter(batter, seat, time, near);
    }
    if (flight && t < 0.14) this.spark(flight, t);
  }

  /** Turns to the ball, without a jerk. */
  private look(seat: Seat, ball: Spot | null, time: number): void {
    const eye = (this.eyes[seat] ??= { ...HOME, time });
    let to = HOME;
    if (ball) {
      const [x, y, z] = [ball.x * 0.12, 7.5, -9];
      const away = Math.hypot(ball.x - x, ball.z - z);
      // Between the ball and the ground below it, and never so high that the park is gone.
      to = { x, y, z, yaw: Math.atan2(ball.x - x, ball.z - z), pitch: clamp(Math.atan2(ball.y * 0.62 - y, away), -0.5, 0.3), zoom: mix(1.7, 3.1, clamp((away - 25) / 80)) };
    }
    const part = 1 - Math.exp(-Math.min(100, time - eye.time) / (ball ? FOLLOW_MS : RETURN_MS));
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'zoom'] as const) eye[k] = mix(eye[k], to[k], part);
    eye.time = time;
    // Half as wide, so everything has to be a little smaller to fit.
    const narrow = clamp(this.frame.w / this.frame.h / 1.15, 0.6, 1);
    this.lens = new Lens({ ...eye, zoom: eye.zoom * narrow }, this.frame);
  }

  // ---------- Shapes ----------

  private get unit(): number {
    return this.frame.h / 720;
  }
  private fill(points: readonly Dot[], color: string, line = 0): void {
    if (points.length < 3) return;
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    if (line) {
      ctx.strokeStyle = this.c.ink;
      ctx.lineWidth = line * 2;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
  private lay(shape: readonly Spot[], color: string): void {
    this.fill(this.lens.outline(shape), color);
  }
  private stroke(points: readonly Dot[], color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  private disc(x: number, y: number, r: number, color: string, ry = r, turn = 0): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.ellipse(x, y, r, ry, turn, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  /** Upright, with its feet at a place: from here on in metres, up being less. Things far away are drawn larger than they are, or nobody would see them. */
  private stand(at: Spot, larger: number, draw: (seen: Seen) => void): void {
    const p = this.lens.see(at);
    if (!p) return;
    const k = p.scale * (1 + p.far / larger);
    this.ctx.save();
    this.ctx.translate(p.x, p.y);
    this.ctx.scale(k, k);
    draw(p);
    this.ctx.restore();
  }

  // ---------- The evening ----------

  private sky(time: number): void {
    const { ctx, c, frame: f } = this;
    const low = this.lens.horizon;
    const g = ctx.createLinearGradient(0, low - f.h * 0.95, 0, low);
    g.addColorStop(0, c.sky);
    g.addColorStop(0.62, c['sky-mid']);
    g.addColorStop(1, c['sky-low']);
    ctx.fillStyle = g;
    ctx.fillRect(f.x, 0, f.w, f.h);
    const sun = this.lens.see({ x: -260, y: 34, z: 900 });
    if (sun) this.disc(sun.x, sun.y, 62 * sun.scale, c.sun);
    for (let i = 0; i < 6; i++) {
      const p = this.lens.see({ x: -700 + 280 * i + ((time / 260 + 90 * scatter(i)) % 280), y: 150 + 130 * scatter(i + 9), z: 900 });
      if (!p) continue;
      ctx.globalAlpha = 0.55;
      for (const [dx, dy, r] of [[-46, 0, 20], [-14, 10, 30], [26, 4, 26], [54, -3, 16]] as const) this.disc(p.x + dx * p.scale * 1.5, p.y - dy * p.scale, r * p.scale * 1.6, c['sky-low'], r * p.scale * 0.62);
      ctx.globalAlpha = 1;
    }
    const hills = Array.from({ length: 41 }, (_, i) => ({ x: -1500 + 75 * i, y: 26 + 22 * Math.sin(i * 0.9) + 14 * Math.sin(i * 0.37 + 2), z: 1000 }));
    this.lay([...hills, { x: 1500, y: -40, z: 1000 }, { x: -1500, y: -40, z: 1000 }], c.hill);
  }

  private ground(): void {
    const { ctx, c, frame: f } = this;
    const low = Math.max(0, this.lens.horizon);
    ctx.fillStyle = c['corn-dark'];
    ctx.fillRect(f.x, low, f.w, f.h - low + 1);
    this.lay([flat(-90, -40), flat(-90, 30), ...FENCE, flat(90, 30), flat(90, -40)], c.grass);
    STRIPES.forEach((s, i) => i % 2 && this.lay(s, c['grass-light']));
    this.lay(DIRT, c.dirt);
    this.lay(INNER, c.grass);
    this.lay(round(0, 0, 4.2), c.dirt);
    this.lay(round(0, 18.4, 2.8), c.dirt);
    for (const side of [-1, 1]) {
      const end = fenceAt(QUARTER) * Math.SQRT1_2;
      const w = 0.07;
      this.lay([flat(side * (0.75 - w), 0.75 + w), flat(side * (end - 3 * w), end + 3 * w), flat(side * (end + 3 * w), end - 3 * w), flat(side * (0.75 + w), 0.75 - w)], c.line);
      // Where the batters stand.
      const [a, b] = [side * 0.42, side * 1.55];
      const box = this.lens.outline([flat(a, -0.7), flat(b, -0.7), flat(b, 1.2), flat(a, 1.2)]);
      if (box.length > 2) this.stroke([...box, box[0]!], c.line, 2.5 * this.unit);
    }
    this.lay([flat(-0.22, 0.44), flat(0.22, 0.44), flat(0.22, 0.2), flat(0, 0), flat(-0.22, 0.2)], c.line);
    for (const b of BASES) this.lay([flat(b.x, b.z - 0.8), flat(b.x + 0.8, b.z), flat(b.x, b.z + 0.8), flat(b.x - 0.8, b.z)], c.line);
  }

  /** What stands in the corn, and the corn. */
  private beyond(time: number): void {
    const { ctx, c } = this;
    const ink = 0.45;
    this.stand(flat(-62, 128), 1e9, () => {
      ctx.lineWidth = ink * 2;
      ctx.strokeStyle = c.ink;
      const walls = new Path2D('M-11 0V-11H11V0Z');
      const roof = new Path2D('M-13-10-8-17 0-20.5 8-17 13-10Z');
      for (const [path, color] of [[walls, c.barn], [roof, c.roof]] as const) {
        ctx.stroke(path);
        ctx.fillStyle = color;
        ctx.fill(path);
      }
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = c.line;
      ctx.stroke(new Path2D('M-4 0V-8H4V0M-4-8 4 0M4-8-4 0'));
    });
    this.stand(flat(48, 132), 1e9, () => {
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 0.9;
      ctx.stroke(new Path2D('M-5 0-3.6-20M5 0 3.6-20M-4.6-7 4.2-14M4.6-7-4.2-14'));
      const tank = new Path2D('M-6.5-20V-28L0-32 6.5-28V-20Q0-17-6.5-20Z');
      ctx.lineWidth = ink * 2;
      ctx.stroke(tank);
      ctx.fillStyle = c.steel;
      ctx.fill(tank);
    });
    for (const x of [-88, -30, 26, 90]) {
      this.stand(flat(x, Math.abs(x) > 60 ? 74 : 112), 1e9, () => {
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 0.8;
        ctx.stroke(new Path2D('M0 0V-26'));
        ctx.fillStyle = c.ink;
        ctx.fillRect(-4.2, -31, 8.4, 5.4);
        for (let i = 0; i < 6; i++) this.disc(-2.7 + 2.7 * (i % 3), -29.6 + 2.6 * Math.floor(i / 3), 1.05, c.lamp);
      });
    }
    [...CORN].reverse().forEach((row, n) => {
      const top = row.map((p, i): Spot => ({ ...p, y: 2.7 + 0.35 * (2 - n) + (i % 2 ? 0.95 : 0) + 0.7 * scatter(i + 40 * n) + 0.14 * Math.sin(time / 500 + i * 0.7) }));
      this.lay([...top, ...[...row].reverse()], [c['corn-dark'], c.corn, c['corn-top']][n]!);
    });
  }

  private fence(): void {
    const { c } = this;
    const top = FENCE.map((p): Spot => ({ ...p, y: FENCE_HIGH }));
    this.lay([...top, ...[...FENCE].reverse()], c.fence);
    const edge = top.map((p) => this.lens.see(p)).filter((p) => p !== null);
    if (edge.length > 1) this.stroke(edge, c['fence-top'], Math.max(2 * this.unit, edge[edge.length >> 1]!.scale * 0.3));
  }

  // ---------- Who plays ----------

  /** With a player for a pitcher it wears their colour, and moves like them if there is a camera. */
  private scarecrow(pitch: Pitch | null, now: number, time: number, pitcher: Batter | null): void {
    const { ctx, c } = this;
    // 0 at rest, 1 as it lets go, and back again.
    const still = pitch && pitch.thrown - pitch.since > secs(0.3) ? secs(pitcher ? 0.05 : 0.25) : 0;
    const part = pitch ? clamp((now - pitch.since - still) / (pitch.thrown - pitch.since - still)) : 0;
    const shirt = pitcher ? this.players[pitcher.seat]! : c.shirt;
    const after = pitch ? clamp((now - pitch.thrown) / secs(0.5)) : 0;
    const back = part < 0.72 ? part / 0.72 : 1 - (part - 0.72) / 0.28;
    const arm = part >= 1 ? mix(-0.9, -2.2, Math.sin(after * Math.PI) ** 0.5) * (1 - after) : part < 0.72 ? mix(0, 2.7, back) : mix(2.7, -0.9, 1 - back);
    this.stand(flat(0, 18.4), pitcher ? 26 : 60, () => {
      const lean = part < 1 ? -0.16 * back : 0.2 * (1 - after);
      ctx.lineWidth = 0.1;
      ctx.strokeStyle = c.ink;
      ctx.stroke(new Path2D('M0 .1V-1'));
      ctx.translate(0, -0.75);
      ctx.rotate(lean + 0.02 * Math.sin(time / 700));
      const limb = (angle: number, side: number) => {
        ctx.save();
        ctx.translate(side * 0.2, -0.58);
        ctx.rotate(side * angle);
        for (const [w, color] of [[0.27, c.ink], [0.17, shirt]] as const) this.stroke([{ x: 0, y: 0 }, { x: side * 0.52, y: 0.1 }], color, w);
        for (const k of [-0.35, 0, 0.35]) this.stroke([{ x: side * 0.56, y: 0.11 }, { x: side * 0.76, y: 0.13 + 0.2 * k }], c.straw, 0.05);
        ctx.restore();
      };
      // Seen from the front, so their right is on the left.
      const arms = (pitcher?.figure?.arms ?? []).map((arm) => {
        const [shoulder] = arm;
        const side = shoulder!.x > 0 ? -1 : 1;
        return arm.map((p) => ({ x: side * 0.2 + 0.62 * (shoulder!.x - p.x), y: -0.58 + 0.62 * (shoulder!.y - p.y) }));
      });
      if (!arms.length) limb(-0.15 - 0.4 * back, 1);
      const body = new Path2D('M-.3-.68Q0-.8.3-.68L.36.2Q0 .32-.36.2Z');
      ctx.lineWidth = 0.1;
      ctx.stroke(body);
      ctx.fillStyle = shirt;
      ctx.fill(body);
      ctx.fillStyle = c.patch;
      ctx.fillRect(-0.2, -0.22, 0.2, 0.2);
      for (let i = -3; i < 4; i++) this.stroke([{ x: i * 0.1, y: 0.2 }, { x: i * 0.12, y: 0.42 }], c.straw, 0.05);
      for (const points of arms) {
        this.stroke(points, c.ink, 0.27);
        this.stroke(points, shirt, 0.17);
        const [a, b] = [points.at(-2)!, points.at(-1)!];
        const way = Math.atan2(b.y - a.y, b.x - a.x);
        for (const k of [-0.4, 0, 0.4]) this.stroke([b, { x: b.x + 0.2 * Math.cos(way + k), y: b.y + 0.2 * Math.sin(way + k) }], c.straw, 0.05);
      }
      if (!arms.length) limb(arm, -1);
      const holds = pitcher ? !pitch || part < 1 : pitch && part < 1 && part > 0;
      // In the hand they are most likely to throw with: the higher one.
      const hand = arms.map((points) => points.at(-1)!).sort((a, b) => a.y - b.y)[0];
      if (holds && hand) this.disc(hand.x, hand.y, 0.1, c.ball);
      else if (holds) this.disc(-0.2 - 0.74 * Math.cos(arm), -0.5 + 0.74 * Math.sin(arm), 0.09, c.ball);
      this.disc(0, -0.98, 0.31, c.ink);
      this.disc(0, -0.98, 0.26, c.straw);
      for (const x of [-0.1, 0.1]) this.disc(x, -1, 0.04, c.ink);
      ctx.lineWidth = 0.035;
      ctx.stroke(new Path2D('M-.13-.87Q0-.79.13-.87M-.06-.87V-.81M.06-.87V-.81'));
      const hat = new Path2D('M-.42-1.12Q0-1.27.42-1.12L.2-1.2 .13-1.5Q0-1.58-.16-1.48L-.2-1.2Z');
      ctx.lineWidth = 0.1;
      ctx.stroke(hat);
      ctx.fillStyle = c.hat;
      ctx.fill(hat);
    });
  }

  private crow(at: Spot, n: number, time: number, flying: boolean): void {
    const { ctx, c } = this;
    const shadow = this.lens.see({ ...at, y: 0 });
    if (shadow) this.disc(shadow.x, shadow.y, shadow.scale * (0.5 + shadow.far / 70), 'rgb(20 30 30 / 0.25)', shadow.scale * 0.16 * (1 + shadow.far / 60));
    const hop = flying ? 0.5 : 0.12 * Math.max(0, Math.sin(time / 330 + n * 2.1)) ** 4;
    this.stand({ ...at, y: at.y + hop }, 38, () => {
      const flap = flying ? Math.sin(time / 38) : -0.75;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.16, -0.55);
        ctx.scale(side, 1);
        ctx.rotate(-0.5 * flap + (flying ? 0 : 0.55));
        ctx.fillStyle = c.crow;
        ctx.fill(new Path2D(flying ? 'M0-.12Q.5-.4.95-.2L.8-.05.86.1.62.08.6.24.36.16Q.1.2 0 .14Z' : 'M0-.12Q.24-.1.24.2L.12.36Q0 .3 0 .1Z'));
        ctx.restore();
      }
      if (!flying) for (const x of [-0.1, 0.1]) this.stroke([{ x, y: -0.2 }, { x, y: 0 }], c.beak, 0.06);
      this.disc(0, -0.46, 0.25, c.crow, 0.32);
      this.disc(0, -0.86, 0.2, c.crow);
      ctx.fillStyle = c.beak;
      ctx.fill(new Path2D('M-.09-.84.09-.84 0-.66Z'));
      for (const x of [-0.08, 0.08]) this.disc(x, -0.91, 0.05, c.line);
      // Everybody on a team wears the cap.
      ctx.fillStyle = c.barn;
      ctx.fill(new Path2D('M-.2-.96Q-.18-1.14 0-1.14T.2-.96L.3-.93.2-.92Z'));
    });
  }

  private zone(strength: number): void {
    const { ctx, c } = this;
    const [x, y, w, h] = [0, ZONE.y, ZONE.w, ZONE.h];
    const box = this.lens.outline([[-w, -h], [w, -h], [w, h], [-w, h]].map(([dx, dy]) => ({ x: x + dx!, y: y + dy!, z: 0.4 })));
    ctx.globalAlpha = 0.65 * strength;
    this.stroke([...box, box[0]!], c.line, 2.5 * this.unit);
    ctx.globalAlpha = 1;
  }

  // ---------- The ball ----------

  private ball(at: Spot, color: string | null, time: number): void {
    const { ctx, c } = this;
    const p = this.lens.see(at);
    if (!p) return;
    const under = this.lens.see({ ...at, y: 0 });
    const r = Math.max(4.5 * this.unit, p.scale * 0.075);
    if (under) this.disc(under.x, under.y, r * 1.1, 'rgb(20 30 30 / 0.3)', r * 0.4);
    this.disc(p.x, p.y, r + 2 * this.unit, c.ink);
    this.disc(p.x, p.y, r, color ?? c.ball);
    if (r < 9 * this.unit) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(time / 45);
    ctx.strokeStyle = c.seam;
    ctx.lineWidth = r * 0.12;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 1.15, 0, r * 0.8, side > 0 ? 2.3 : -0.84, side > 0 ? 3.98 : 0.84);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** On its way to the plate, with a tail. A wild one shows itself by the colour. */
  private thrown(pitch: Pitch, now: number, things: { z: number; draw(): void }[], time: number): void {
    const { ctx, c } = this;
    const wild = pitch.kind === 'wild';
    const at = pitchAt(pitch, now);
    if (at.z < HOME.z) return;
    things.push({
      z: at.z,
      draw: () => {
        const tail = Array.from({ length: 9 }, (_, i) => this.lens.see(pitchAt(pitch, Math.max(pitch.thrown, now - i * secs(0.022))))).filter((p) => p !== null);
        tail.forEach((p, i) => {
          if (!i) return;
          ctx.globalAlpha = 0.6 * (1 - i / tail.length);
          this.stroke([tail[i - 1]!, p], wild ? c.wild : c.line, Math.max(4 * this.unit, p.scale * 0.12) * (1 - i / tail.length));
        });
        ctx.globalAlpha = 1;
        this.ball(at, wild ? c.wild : null, time);
      },
    });
  }

  private spark(flight: Flight, t: number): void {
    const p = this.lens.see(flight.path[0]!);
    if (!p) return;
    const size = p.scale * (0.35 + 3 * t);
    this.ctx.globalAlpha = 1 - t / 0.14;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      const [x, y] = [Math.cos(a), Math.sin(a)];
      this.stroke([{ x: p.x + x * size * 0.5, y: p.y + y * size * 0.5 }, { x: p.x + x * size, y: p.y + y * size }], this.c.lamp, 6 * this.unit);
    }
    this.ctx.globalAlpha = 1;
  }

  /** Seconds until it is down in the corn. */
  private lands(flight: Flight): number {
    const down = flight.path.findIndex((p, i) => i > 0 && p.y <= 0.01);
    return (down < 0 ? flight.path.length : down) / STEPS;
  }

  /** The corn goes off where the ball comes down. */
  private popcorn(flight: Flight, t: number): void {
    const { c } = this;
    const from = Math.min(this.lands(flight), flight.decided + 0.7);
    if (t < from) return;
    const at = ballAt(flight, from);
    for (let i = 0; i < 90; i++) {
      const [a, b, d] = [scatter(i), scatter(i + 200), scatter(i + 400)];
      const age = t - from - 1.1 * a ** 1.6;
      if (age < 0) continue;
      const y = 2 + (13 + 11 * b) * age - 7 * age * age;
      if (y < 0) continue;
      const p = this.lens.see({ x: at.x + (d - 0.5) * (8 + 26 * age), y, z: at.z + 6 * (b - 0.5) });
      if (!p) continue;
      const r = p.scale * (0.55 + 0.4 * d) * 1.5;
      this.disc(p.x, p.y, r * 1.35, c.ink);
      for (const [dx, dy] of [[-0.5, 0.1], [0.45, 0.2], [0, -0.45]] as const) this.disc(p.x + dx * r, p.y + dy * r, r * 0.68, c.pop);
      this.disc(p.x, p.y + 0.35 * r, r * 0.34, c['pop-dark']);
    }
  }

  // ---------- The batter ----------

  private batter({ figure, side, swungAt }: Batter, seat: Seat, time: number, strength: number): void {
    const { ctx, c } = this;
    const p = this.lens.see({ x: -side * 0.98, y: SHOULDERS, z: 0.3 });
    if (!p) return;
    const swung = clamp((time - swungAt) / SWING_MS);
    const drawn = figure ?? posed(side, time - swungAt < 900 ? swung : 0, time);
    // How far through the swing the hands are, which says where the bat points.
    const hold = (this.grips[seat] ??= { p: 0 });
    const through = clamp((0.42 - side * drawn.grip.x) / 1.1);
    hold.p = figure ? mix(hold.p, through, 0.5) : through;
    const k = p.scale * BODY;
    const color = this.players[seat]!;
    const flip = ({ x, y }: Dot): Dot => ({ x, y: -y });
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.translate(p.x, p.y);
    ctx.scale(k, k);
    for (const [grow, paint] of [[0.1, c.ink], [0, color]] as const) {
      for (const limb of drawn.legs) this.stroke(limb.map(flip), grow ? c.ink : c.line, 0.23 + grow);
      this.fill(drawn.trunk.map(flip), paint);
      this.stroke([...drawn.trunk, drawn.trunk[0]!].map(flip), paint, 0.2 + grow);
      for (const limb of drawn.arms) this.stroke(limb.map(flip), paint, 0.2 + grow);
    }
    // Seen from behind: a helmet, with its peak towards the plate.
    const head = flip(drawn.head);
    this.disc(head.x, head.y, 0.3, c.ink, 0.33);
    this.disc(head.x, head.y, 0.25, color, 0.28);
    this.stroke([{ x: head.x + side * 0.16, y: head.y + 0.04 }, { x: head.x + side * 0.42, y: head.y + 0.08 }], c.ink, 0.14);
    const angle = hold.p < 0.5 ? mix(1.25, 0, hold.p * 2) : mix(0, -2.6, hold.p * 2 - 1);
    const long = 1.45 * (hold.p < 0.5 ? 1 : mix(1, 0.75, hold.p * 2 - 1));
    const [bx, by] = [side * Math.cos(angle), hold.p < 0.5 ? Math.sin(angle) : 0.12 * Math.sin(-angle)];
    const grip = drawn.grip;
    const tip = { x: grip.x + long * bx, y: grip.y + long * by };
    const thick = { x: grip.x + 0.42 * long * bx, y: grip.y + 0.42 * long * by };
    for (const [grow, paint] of [[0.09, c.ink], [0, c.wood]] as const) {
      this.stroke([grip, tip].map(flip), paint, 0.09 + grow);
      this.stroke([thick, tip].map(flip), paint, 0.17 + grow);
    }
    this.disc(grip.x, -grip.y, 0.13, c.ink);
    this.disc(grip.x, -grip.y, 0.09, c.line);
    ctx.restore();
  }
}

/** Somebody nobody can see, for a phone or a key: waits with the bat up, and swings it. */
function posed(side: 1 | -1, swung: number, time: number): Figure {
  const sway = 0.02 * Math.sin(time / 420);
  const x = (v: number) => side * v;
  const grip = { x: x(mix(0.42, -0.68, swung)), y: mix(-0.05, -0.32, Math.sin(Math.min(1, swung * 1.4) * Math.PI * 0.5)) + sway };
  const limb = (from: number) => [{ x: x(from), y: -0.03 }, { x: (x(from) + grip.x) / 2 + x(0.12), y: Math.min(-0.03, grip.y) - 0.24 }, grip];
  return {
    head: { x: x(0.03), y: 0.42 + sway },
    trunk: [{ x: x(-0.3), y: 0 }, { x: x(0.3), y: 0 }, { x: x(0.2), y: -1 }, { x: x(-0.2), y: -1 }],
    arms: [limb(-0.32), limb(0.32)],
    legs: [[{ x: x(-0.18), y: -1 }, { x: x(-0.42), y: -1.65 }, { x: x(-0.46), y: -2.5 }], [{ x: x(0.18), y: -1 }, { x: x(0.42), y: -1.65 }, { x: x(0.44), y: -2.5 }]],
    grip,
  };
}
