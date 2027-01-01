/**
 * Draws the alley on a canvas, one view per lane, each following its own ball down to the pins.
 * Reads state, never changes it.
 *
 * Metres: x right, y up, z down the lane from the foul line.
 */
import type { V3 } from '../../src/motion/quat.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import { CLEAR, feetOf, playerUp, TICKS_PER_SECOND, type GameState, type Lane } from './game.ts';
import { gridFor, zoomFor } from './layout.ts';
import type { Moment } from './moments.ts';
import { AIM_REACH, BALL_R, DECK_END, FASTEST, GUTTER, GUTTER_DEPTH, HEAD_PIN, LANE_HALF, PIN_H, PIN_LOW, PIT_END, rack, type Ball, type Pin } from './pins.ts';

export interface LaneLook {
  /** Where the next ball is aimed, or null when nobody is there to bowl it. */
  aim: number | null;
  /** The keyboard's meter, 0 to 1. */
  meter: number | null;
  /** Which way the phone points (right, ahead, up) while it holds the ball. */
  arm: V3 | null;
}

export interface Frame {
  state: GameState;
  /** Fraction of a tick since `state`. */
  part: number;
  looks: readonly LaneLook[];
  /** Since the last frame. */
  ms: number;
}

export type P3 = readonly [x: number, y: number, z: number];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a drama may draw with: the lane being drawn, and where things are on it. */
export interface Painter {
  readonly ctx: CanvasRenderingContext2D;
  readonly box: Readonly<Box>;
  readonly font: string;
  at(p: P3): { x: number; y: number; scale: number };
  /** The pins and the ball in a single color. */
  flat(lane: Lane, color: string): void;
}

/** Turned and enlarged about a place on the screen. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
  /** In radians. */
  tilt: number;
}

/** Somebody else's hand in the picture: anime mode (anime.ts). */
export interface Drama {
  /** A new frame, this long after the last. */
  tick(ms: number): void;
  /** The ball has just reached the pins at this speed. */
  hit(n: number, speed: number): void;
  /** The moment to draw of a lane, which may be one from a little while ago. */
  shown(n: number, now: Moment, ms: number, s: GameState): Moment;
  /** How to look at the lane, or null for straight on. */
  camera(p: Painter, n: number, m: Moment, look: LaneLook): Camera | null;
  /** Draws something in place of the lane, or returns false. */
  instead(p: Painter, n: number, m: Moment): boolean;
  /** Just before the ball is drawn there. `power` is from 0 to 1. */
  behind(p: Painter, n: number, x: number, y: number, r: number, color: string, power: number): void;
  over(p: Painter, n: number, s: GameState, m: Moment, look: LaneLook): void;
}

const EYE = 1.62;
/** The eye stays this far behind the ball, and stops this far short of the pins. */
const BEHIND = 4.6;
const STOP = HEAD_PIN - 5;
/** The horizon, as a share of the height. */
const HORIZON = 0.2;
const NEAR = 0.35;
const PITCH = 2 * (LANE_HALF + GUTTER) + 0.34;
const ARROWS_Z = 4.7;
const MASK_Z = HEAD_PIN - 0.45;
/** Wide enough to fill any screen from the foul line. */
const WIDE = 30;
const MASK_LOW = 0.72;

/** A pin's outline: height above its foot, and half its width there. */
const PROFILE: readonly (readonly [h: number, r: number])[] = [
  [0.004, 0.026], [0.03, 0.033], [0.06, 0.047], [0.09, 0.057], [0.114, 0.0605], [0.145, 0.057], [0.18, 0.044], [0.21, 0.031], [0.245, 0.0235], [0.27, 0.0235], [0.3, 0.029], [0.335, 0.0325], [0.36, 0.027], [0.374, 0.015],
];
const STRIPES = [[0.222, 0.238], [0.258, 0.274]] as const;

/** The ball reaching the pins shakes the view by this share of its height, and it dies away in about this long. */
const JOLT = 0.012;
const JOLT_MS = 110;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = ['wall', 'wall-low', 'mask', 'band-1', 'band-2', 'band-3', 'letters', 'wood', 'wood-far', 'seam', 'approach', 'approach-seam', 'mark', 'gutter', 'gutter-edge', 'cap', 'glow', 'pit', 'curtain', 'pin', 'pin-shade', 'pin-line', 'pin-far', 'stripe', 'holes', 'bar', 'meter'] as const;
type Colors = Record<(typeof COLORS)[number], string>;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const seconds = (ticks: number) => ticks / TICKS_PER_SECOND;

export class AlleyView implements Painter {
  drama: Drama | null = null;
  private readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  private readonly c: Colors;
  private readonly players: readonly string[];
  readonly font: string;
  private ratio = 1;
  private readonly sharp = new Sharpness();
  private w = 0;
  private h = 0;
  /** The part of the canvas being drawn on, its zoom, and where the eye is along the lane. */
  box: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** The lane being drawn, and how much power its ball has. */
  private n = 0;
  private power = 0;
  private focal = 1;
  private eye = -BEHIND;
  private readonly eyes: number[] = [];
  /** How hard each lane was hit and how long ago, and how far that moves the lane being drawn. */
  private readonly jolts: ({ force: number; ms: number } | undefined)[] = [];
  private shake = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--bw-${n}`).trim()])) as Colors;
    this.players = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => css.getPropertyValue(`--player-${n}`).trim());
    this.font = css.fontFamily;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    this.ratio = this.sharp.ratio();
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * this.ratio);
    this.canvas.height = Math.round(this.h * this.ratio);
  }

  /** A ball of this speed has just reached the pins. */
  jolt(lane: number, speed: number): void {
    if (!calm()) this.jolts[lane] = { force: speed / FASTEST, ms: 0 };
    this.drama?.hit(lane, speed);
  }

  private shaken(lane: number, ms: number): number {
    const j = this.jolts[lane];
    if (!j) return 0;
    j.ms += ms;
    if (j.ms > JOLT_MS * 5) this.jolts[lane] = undefined;
    return j.force * JOLT * this.box.h * Math.exp(-j.ms / JOLT_MS) * Math.sin(j.ms / 14);
  }

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.resize();
    const { ctx } = this;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.lineCap = ctx.lineJoin = 'round';
    this.drama?.tick(f.ms);
    const { lanes } = f.state;
    const { cols, rows } = gridFor(lanes.length, this.w, this.h);
    ctx.fillStyle = this.c.pit;
    ctx.fillRect(0, 0, this.w, this.h);
    lanes.forEach((live, i) => {
      const [w, h] = [this.w / cols, this.h / rows];
      this.box = { x: (i % cols) * w, y: Math.floor(i / cols) * h, w, h };
      this.focal = zoomFor(w, h);
      this.shake = this.shaken(i, f.ms);
      const now: Moment = { tick: f.state.tick, part: f.part, lane: live };
      const m = this.drama?.shown(i, now, f.ms, f.state) ?? now;
      this.eye = this.eyes[i] = this.follow(this.eyes[i] ?? -BEHIND, m, f.ms);
      this.n = i;
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.box.x, this.box.y, w, h);
      ctx.clip();
      const look = f.looks[i]!;
      this.power = m.lane.ball ? m.lane.speed / FASTEST : (look.meter ?? (m.lane.held ? 0.5 : 0));
      if (!this.drama?.instead(this, i, m)) {
        const camera = this.drama?.camera(this, i, m, look);
        ctx.save();
        if (camera) {
          ctx.translate(camera.x, camera.y);
          ctx.rotate(camera.tilt);
          ctx.scale(camera.zoom, camera.zoom);
          ctx.translate(-camera.x, -camera.y);
        }
        this.scene(f.state, m, look);
        ctx.restore();
        this.drama?.over(this, i, f.state, m, look);
      }
      ctx.restore();
    });
    ctx.fillStyle = this.c.pit;
    for (let i = 1; i < cols; i++) ctx.fillRect((this.w * i) / cols - 3, 0, 6, this.h);
    for (let i = 1; i < rows; i++) ctx.fillRect(0, (this.h * i) / rows - 3, this.w, 6);
  }

  /** Runs after the ball, watches the pins fall, then comes back for the next one. */
  private follow(eye: number, { tick, lane }: Moment, ms: number): number {
    const watching = lane.phase === 'rolling' || (lane.phase === 'clear' && tick - lane.since < CLEAR * 0.72);
    const target = watching ? Math.min(STOP, (lane.ball?.z ?? 0) - BEHIND) : -BEHIND;
    if (watching && calm()) return target > STOP - 6 ? STOP : -BEHIND;
    return eye + (target - eye) * (1 - Math.exp(-ms / (watching ? 90 : 160)));
  }

  // ---------- Projection and shapes ----------

  at([x, y, z]: P3): { x: number; y: number; scale: number } {
    const scale = this.focal / Math.max(NEAR, z - this.eye);
    return { x: this.box.x + this.box.w / 2 + x * scale, y: this.box.y + this.box.h * HORIZON - (y - EYE) * scale + this.shake, scale };
  }

  private shape(points: readonly P3[], fill: string | CanvasGradient): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) {
      const q = this.at(p);
      ctx.lineTo(q.x, q.y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /** A flat strip along the lane, cut off at the eye. */
  private strip(x0: number, x1: number, z0: number, z1: number, fill: string | CanvasGradient, y0 = 0, y1 = y0): void {
    const from = Math.max(z0, this.eye + NEAR);
    if (from >= z1) return;
    this.shape([[x0, y0, from], [x1, y1, from], [x1, y1, z1], [x0, y0, z1]], fill);
  }

  /** Something upright facing the bowler. */
  private board(x0: number, x1: number, y0: number, y1: number, z: number, fill: string): void {
    this.shape([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], fill);
  }

  private oval([x, y, z]: P3, r: number, fill: string): void {
    const p = this.at([x, y, z]);
    const depth = Math.max(0.12, (EYE - y) / Math.max(NEAR, z - this.eye));
    this.ctx.beginPath();
    this.ctx.ellipse(p.x, p.y, r * p.scale, r * p.scale * Math.min(1, depth), 0, 0, Math.PI * 2);
    this.ctx.fillStyle = fill;
    this.ctx.fill();
  }

  // ---------- The alley ----------

  private scene(s: GameState, { tick, part, lane }: Moment, look: LaneLook): void {
    this.room();
    const beside = Math.ceil(this.box.w / 2 / (PITCH * this.at([0, 0, HEAD_PIN]).scale));
    for (let n = Math.min(5, beside); n > 0; n--) for (const x of [-n * PITCH, n * PITCH]) this.lane(x);
    this.lane(0);

    const color = this.players[playerUp(lane)]!;
    const feet = feetOf(s, lane);
    const since = tick + part - lane.since;
    if (lane.phase === 'ready' && look.aim !== null && s.phase === 'playing') this.line(feet, look.aim, color, lane.aimed || lane.held !== null || look.meter !== null);
    this.pins(lane, since);
    this.masks();

    if (lane.ball && !lane.ball.gone) {
      // Between ticks the ball keeps going, so it moves smoothly on any display.
      const ahead = lane.phase === 'rolling' ? seconds(part) : 0;
      const b = lane.ball;
      if (b.z < HEAD_PIN - 0.3) this.ball([b.x + b.vx * ahead, b.y, b.z + b.vz * ahead], b.z / BALL_R, color);
    } else if (lane.phase === 'ready' && s.phase === 'playing') {
      const a = lane.held ? look.arm : null;
      this.ball(a ? [feet + a[0] * 0.3, Math.max(0, 0.72 + a[2] * 0.72), -0.35 + a[1] * 0.75] : [feet, 0, 0], 0, color);
    }
    if (look.meter !== null) this.meter(look.meter, feet);
  }

  private room(): void {
    const { ctx, c, box } = this;
    const g = ctx.createLinearGradient(0, box.y, 0, box.y + box.h * 0.4);
    g.addColorStop(0, c.wall);
    g.addColorStop(1, c['wall-low']);
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    // Ceiling lights run towards the pins, so moving down the lane shows overhead too.
    for (let z = Math.ceil((this.eye + 1.5) / 3) * 3; z < HEAD_PIN - 2; z += 3)
      for (let n = -3; n <= 3; n++) this.shape([[n * PITCH - 0.45, 2.75, z], [n * PITCH + 0.45, 2.75, z], [n * PITCH + 0.45, 2.75, z + 0.25], [n * PITCH - 0.45, 2.75, z + 0.25]], c.glow);
    this.board(-WIDE, WIDE, -0.35, 1.1, PIT_END + 0.05, c.curtain);
  }

  private lane(x: number): void {
    const { c, ctx } = this;
    const outer = LANE_HALF + GUTTER;
    // Approach, up to the foul line.
    this.strip(x - PITCH / 2, x + PITCH / 2, -8, 0, c.approach);
    // Gutters, then the wood between them.
    for (const side of [-1, 1]) {
      this.strip(x + side * LANE_HALF, x + side * outer, 0, PIT_END, c.gutter);
      this.strip(x + side * (LANE_HALF + GUTTER * 0.28), x + side * (LANE_HALF + GUTTER * 0.72), 0, PIT_END, c['gutter-edge']);
      this.strip(x + side * outer, x + (side * PITCH) / 2, 0, PIT_END, c.cap);
      this.strip(x + side * (outer + 0.05), x + side * (outer + 0.075), 0, MASK_Z, c.glow);
    }
    const [near, far] = [this.at([0, 0, Math.max(0, this.eye + NEAR)]).y, this.at([0, 0, DECK_END]).y];
    const wood = ctx.createLinearGradient(0, Math.min(this.box.y + this.box.h, near), 0, far);
    wood.addColorStop(0, c.wood);
    wood.addColorStop(1, c['wood-far']);
    this.strip(x - LANE_HALF, x + LANE_HALF, 0, DECK_END, wood);
    this.strip(x - outer, x + outer, DECK_END, PIT_END, c.pit);
    ctx.globalAlpha = 0.5;
    for (let i = 1; i < 13; i++) {
      const b = x - LANE_HALF + (i * 2 * LANE_HALF) / 13;
      this.strip(b - 0.0022, b + 0.0022, 0, DECK_END, c.seam);
      this.strip(b - 0.0022, b + 0.0022, -8, 0, c['approach-seam']);
    }
    ctx.globalAlpha = 1;
    this.strip(x - outer, x + outer, -0.03, 0.02, c.pit);
    for (let i = -3; i <= 3; i++) {
      const [ax, az] = [x + i * 0.133, ARROWS_Z - Math.abs(i) * 0.17];
      if (az - 0.1 > this.eye + NEAR) this.shape([[ax - 0.028, 0, az - 0.1], [ax, 0, az + 0.12], [ax + 0.028, 0, az - 0.1]], c.mark);
      if (i && 2.1 > this.eye + NEAR) this.oval([x + i * 0.12, 0, 2.1], 0.011, c.mark);
      if (-3.6 > this.eye + NEAR) this.oval([x + i * 0.133, 0, -0.55], 0.012, c.mark);
    }
    // Walls either side of the pins.
    for (const side of [-1, 1]) this.shape([[x + side * outer, -GUTTER_DEPTH, MASK_Z], [x + side * outer, MASK_LOW, MASK_Z], [x + side * outer, MASK_LOW, PIT_END], [x + side * outer, -GUTTER_DEPTH, PIT_END]], c.pit);
    if (x) for (const p of rack().reverse()) this.pin({ ...p, x: p.x + x }, { flat: c['pin-far'] });
  }

  /** The panel over the pins, with its stripes, across every lane. */
  private masks(): void {
    const { c, ctx } = this;
    this.board(-WIDE, WIDE, MASK_LOW, 2.6, MASK_Z, c.mask);
    const top = MASK_LOW + 0.05;
    (['band-1', 'band-2', 'band-3'] as const).forEach((band, i) => this.board(-WIDE, WIDE, top + i * 0.075, top + 0.055 + i * 0.075, MASK_Z, c[band]));
    for (let n = -6; n <= 5; n++) this.board(n * PITCH + PITCH / 2 - 0.05, n * PITCH + PITCH / 2 + 0.05, -GUTTER_DEPTH, MASK_LOW + 0.02, MASK_Z, c.cap);
    const p = this.at([0, top + 0.42, MASK_Z]);
    ctx.save();
    ctx.fillStyle = c.letters;
    ctx.font = `800 ${0.27 * p.scale}px ${this.font}`;
    ctx.letterSpacing = `${0.1 * p.scale}px`;
    ctx.textAlign = 'center';
    ctx.fillText('PLOKMIN', p.x + 0.05 * p.scale, p.y);
    ctx.restore();
  }

  // ---------- Pins ----------

  private pins(lane: Lane, since: number): void {
    const { c } = this;
    const t = since / CLEAR;
    // The machine: a bar comes down, the pins still up are lifted out of its way, and it sweeps.
    const clearing = lane.phase === 'clear';
    const barZ = clearing && t > 0.4 ? HEAD_PIN - 0.3 + smooth((t - 0.52) / 0.22) * (DECK_END - HEAD_PIN + 0.5) : null;
    const lift = clearing ? smooth((t - 0.4) / 0.12) * 0.9 : lane.phase === 'ready' ? (1 - smooth(seconds(since) / 0.45)) * 0.9 : 0;

    const shown = lane.pins.filter((p) => !(p.down && ((barZ !== null && p.z < barZ + 0.05) || p.y < -0.25)));
    const { ctx } = this;
    ctx.globalAlpha = 0.16;
    for (const p of shown) if (p.y > -0.01 && p.z < DECK_END - 0.03) this.pin(p.down ? p : { ...p, y: p.y + lift }, { mirrored: true });
    ctx.globalAlpha = 1;
    for (const p of shown) if (p.y > -0.01) this.oval([p.x, 0, p.z], 0.055, 'rgb(40 20 5 / 0.25)');

    const ball: Ball | null = lane.ball && !lane.ball.gone && lane.ball.z >= HEAD_PIN - 0.3 ? lane.ball : null;
    const things = shown.map((p) => ({ z: p.z, draw: () => this.pin(p.down ? p : { ...p, y: p.y + lift }) }));
    if (ball) things.push({ z: ball.z, draw: () => this.ball([ball.x, ball.y, ball.z], ball.z / BALL_R, this.players[playerUp(lane)]!) });
    if (barZ !== null) things.push({ z: barZ, draw: () => {
      const drop = (1 - smooth((t - 0.4) / 0.12)) * 0.7;
      this.board(-LANE_HALF - GUTTER + 0.02, LANE_HALF + GUTTER - 0.02, 0.02 + drop, 0.2 + drop, barZ, c.bar);
      this.board(-LANE_HALF - GUTTER + 0.02, LANE_HALF + GUTTER - 0.02, 0.15 + drop, 0.2 + drop, barZ, c['band-1']);
    } });
    for (const thing of things.sort((a, b) => b.z - a.z)) thing.draw();
  }

  flat(lane: Lane, color: string): void {
    for (const p of lane.pins) if (!p.down || p.y > -0.25) this.pin(p, { flat: color });
    const b = lane.ball;
    if (!b || b.gone) return;
    const p = this.at([b.x, b.y + BALL_R, b.z]);
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, BALL_R * p.scale, 0, Math.PI * 2);
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  /** A turned shape on any axis: discs along it, joined up, so it holds from every angle. */
  private pin(p: Pin, { mirrored = false, flat = '' } = {}): void {
    const { ctx, c } = this;
    const lean = Math.hypot(p.tx, p.tz);
    const [sin, cos] = [Math.sin(lean), Math.cos(lean)];
    const [dx, dz] = lean > 1e-6 ? [(p.tx / lean) * sin, (p.tz / lean) * sin] : [0, 0];
    const middle = p.y + PIN_LOW * cos + 0.058 * sin;
    const flip = mirrored ? -1 : 1;
    const at = (h: number) => this.at([p.x + dx * (h - PIN_LOW), flip * (middle + cos * (h - PIN_LOW)), p.z + dz * (h - PIN_LOW)]);
    const [foot, head] = [at(0), at(PIN_H)];
    const length = Math.hypot(head.x - foot.x, head.y - foot.y) || 1;
    const sideways = length > PIN_H * foot.scale * 0.8;
    const [nx, ny] = [-(head.y - foot.y) / length, (head.x - foot.x) / length];

    const body = (grow: number, share: number, shift: number, fill: string) => {
      ctx.beginPath();
      const rings = PROFILE.map(([h, r]) => {
        const q = at(h);
        return { x: q.x - r * shift * q.scale, y: q.y, r: r * share * q.scale + grow };
      });
      for (const q of rings) ctx.lineTo(q.x + nx * q.r, q.y + ny * q.r);
      for (const q of rings.toReversed()) ctx.lineTo(q.x - nx * q.r, q.y - ny * q.r);
      ctx.closePath();
      // Seen from the side the outline is enough; the discs round off the ends, and fill in one that points at you.
      for (const q of sideways ? [rings[0]!, rings.at(-1)!] : rings) {
        ctx.moveTo(q.x + q.r, q.y);
        ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2, true); // the way round the outline goes, or they cancel out
      }
      ctx.fillStyle = fill;
      ctx.fill();
    };
    if (flat) return body(0, 1, 0, flat);
    const thin = Math.min(2, 0.006 * foot.scale);
    body(thin, 1, 0, c['pin-line']);
    body(0, 1, 0, c['pin-shade']);
    body(0, 0.74, 0.22, c.pin);
    ctx.strokeStyle = c.stripe;
    for (const [lo, hi] of STRIPES) {
      const [a, b] = [at(lo), at(hi)];
      const r = 0.026 * a.scale;
      ctx.beginPath();
      ctx.moveTo((a.x + b.x) / 2 - nx * r, (a.y + b.y) / 2 - ny * r);
      ctx.lineTo((a.x + b.x) / 2 + nx * r, (a.y + b.y) / 2 + ny * r);
      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(0.8, 0.014 * a.scale);
      ctx.stroke();
      ctx.lineCap = 'round';
    }
  }

  // ---------- The ball ----------

  private ball([x, y, z]: P3, turned: number, color: string): void {
    const { ctx, c } = this;
    const floor = Math.abs(x) > LANE_HALF ? -GUTTER_DEPTH : 0;
    this.oval([x + 0.02, floor, z], BALL_R * 0.95, `rgb(40 20 5 / ${0.4 * (1 - clamp(y / 1.2) * 0.7)})`);
    const p = this.at([x, y + BALL_R, z]);
    const r = BALL_R * p.scale;
    if (this.power > 0) this.drama?.behind(this, this.n, p.x, p.y, r, color, this.power);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.clip();
    // Its own shadow side, then the finger holes, which show how fast it rolls.
    ctx.beginPath();
    ctx.arc(p.x - r * 0.28, p.y - r * 0.3, r * 1.12, 0, Math.PI * 2);
    ctx.rect(p.x + r * 1.5, p.y - r * 1.5, -r * 3, r * 3);
    ctx.fillStyle = 'rgb(20 10 40 / 0.28)';
    ctx.fill('evenodd');
    for (const [hx, angle] of [[-0.17, 0.95], [0.17, 0.95], [0, 0.45]] as const) {
      const a = angle + turned;
      const [up, facing] = [Math.cos(a), Math.sin(a)];
      if (facing < 0.1) continue;
      ctx.beginPath();
      ctx.ellipse(p.x + hx * r, p.y - up * r * 0.95, r * 0.1, r * 0.1 * facing, 0, 0, Math.PI * 2);
      ctx.fillStyle = c.holes;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(p.x - r * 0.42, p.y - r * 0.5, r * 0.2, r * 0.13, -0.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(255 255 255 / 0.55)';
    ctx.fill();
    ctx.restore();
  }

  /** The line a straight ball would take, as far as the eye can judge it. */
  private line(feet: number, aim: number, color: string, sure: boolean): void {
    const { ctx } = this;
    const reach = 11;
    const across = (z: number) => feet + (aim * AIM_REACH * z) / HEAD_PIN;
    for (let z = 0.35; z < reach; z += 0.55) {
      ctx.globalAlpha = (sure ? 0.95 : 0.6) * (1 - z / reach);
      const [w, x0, x1] = [0.02, across(z), across(z + 0.3)];
      this.shape([[x0 - w, 0, z], [x0 + w, 0, z], [x1 + w, 0, z + 0.3], [x1 - w, 0, z + 0.3]], color);
    }
    ctx.globalAlpha = 1;
  }

  private meter(power: number, feet: number): void {
    const { ctx, c } = this;
    const p = this.at([feet, 0, 0]);
    const [w, h] = [18, Math.min(190, this.box.h * 0.28)];
    const x = p.x + BALL_R * p.scale + 24;
    const y = p.y - h + 16;
    ctx.fillStyle = 'rgb(16 19 28 / 0.78)';
    ctx.beginPath();
    ctx.roundRect(x - 6, y - 6, w + 12, h + 12, 10);
    ctx.fill();
    ctx.fillStyle = c.meter;
    ctx.beginPath();
    ctx.roundRect(x, y + h * (1 - power), w, Math.max(4, h * power), 5);
    ctx.fill();
  }
}
