/** Draws the wood for each player: from behind them, and then after the disc, with a dog running below it. Reads state, never changes it. */
import type { Seat } from '../../src/motion/seats.ts';
import { Lens, type Eye, type Frame, type Place, type Seen } from '../../src/shared/lens.ts';
import { apart, BASKET, basketOf, bearing, FAIRWAY, targetFrom, type Hole, type Spot, type Tree } from './course.ts';
import { discAt, DISCS, REACHES, STEPS, type Flight } from './disc.ts';
import { canThrow, headingFor, holeOf, playing, secs, TICKS_PER_SECOND, type GameState, type Player, type Shot } from './game.ts';

export interface Dot {
  x: number;
  y: number;
}
/** Somebody in front of the camera, in upper bodies from between the shoulders: right and up. */
export interface Figure {
  head: Dot;
  /** Shoulders and hips, all the way round. */
  trunk: readonly Dot[];
  arms: readonly (readonly Dot[])[];
  legs: readonly (readonly Dot[])[];
  hands: readonly (Dot | null)[];
}
export interface Thrower {
  /** Null for somebody the camera doesn't show, who is drawn anyway. */
  figure: Figure | null;
  /** -1 (left) to 1. */
  aim: number;
  /** The arm is drawn back, and the aim stays. */
  locked: boolean;
  /** The disc in their hand, which hand that is, and how it is tilted. */
  holds: { disc: number; hand: 0 | 1; tilt: number } | null;
  /** Discs that hang in front of them to be taken, from between the shoulders, and the one that is best here. */
  offers: readonly Dot[];
  suits: number;
  /** The one a hand is at, and how much of the wait is over. */
  nearing: { what: number; part: number } | null;
  /** How hard it would be now, 0 to 1, for somebody who winds up with a button. */
  pull: number | null;
}
export interface Scene {
  state: GameState;
  /** Of the next tick, 0 to 1. */
  part: number;
  /** The page's clock. */
  time: number;
  throwers: readonly Thrower[];
}

const COLORS = ['sky', 'sky-low', 'sun', 'hill', 'hill-far', 'floor', 'floor-dark', 'grass', 'grass-light', 'water', 'water-light', 'bank', 'bark', 'leaf', 'leaf-light', 'leaf-gold', 'pine', 'pine-light', 'trunk', 'ink', 'white', 'steel', 'band', 'dog', 'dog-light', 'dog-dark', 'collar', 'driver', 'midrange', 'putter', 'glow'] as const;
type Color = (typeof COLORS)[number];

const TAU = Math.PI * 2;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, part: number) => a + part * (b - a);
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const turnTo = (a: number, b: number, part: number) => a + part * Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** The same numbers every time, for things that only have to look scattered. */
const scatter = (n: number) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1;

/** Upper body in metres, and how high the shoulders are. */
const [BODY, SHOULDERS] = [0.54, 1.42];
/** Where the eye is behind somebody who throws: right behind them, or a straight throw wouldn't look straight, and high enough to see the basket over their head. */
const BEHIND = { back: 3.3, up: 2.75, pitch: -0.2, zoom: 1.95 };
const [FOLLOW_MS, STAND_MS] = [240, 330];
/** The dog's own pace, in metres a second, and how long it thinks about it. */
const DOG = { fast: 17, waits: 0.18 };
/** Trees closer than this to the eye would only be in the way. */
const IN_THE_WAY = 5.2;

const flat = (x: number, z: number): Place => ({ x, y: 0, z });
const ahead = (from: Spot, heading: number, far: number, right = 0): Spot => ({ x: from.x + Math.sin(heading) * far + Math.cos(heading) * right, z: from.z + Math.cos(heading) * far - Math.sin(heading) * right });
const oval = (x: number, z: number, rx: number, rz: number, n = 34): Place[] => Array.from({ length: n }, (_, i) => flat(x + rx * Math.cos((i / n) * TAU), z + rz * Math.sin((i / n) * TAU)));

/** A strip along the way from the tee to the basket, so wide to each side. */
function strip(line: readonly Spot[], wide: number): Place[] {
  const sides = [-1, 1].map((side) => line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const h = bearing(a, b);
    return flat(p.x + side * wide * Math.cos(h), p.z - side * wide * Math.sin(h));
  }));
  return [...sides[0]!, ...sides[1]!.reverse()];
}

const BIRCH = [
  new Path2D('M-1-.05C-1.12-.4-.8-.62-.82-.78C-.7-1.02-.36-.98-.2-1.06C.1-1.16.42-1 .6-.94C.86-.86.84-.6 1-.46C1.14-.2.96.06.7.06C.5.2.2.08 0 .14C-.3.22-.6.14-.72.06C-.86.08-.96.04-1-.05Z'),
  new Path2D('M-.62-.5C-.7-.8-.3-.92-.1-.92C.16-1 .4-.86.36-.7C.2-.6 0-.7-.16-.56C-.3-.44-.56-.36-.62-.5Z'),
];
const PINE = [
  new Path2D('M0-1C.12-.84.24-.76.34-.7L.2-.7C.34-.52.5-.44.64-.38L.42-.38C.6-.18.8-.08 1 0Q0 .1-1 0C-.8-.08-.6-.18-.42-.38L-.64-.38C-.5-.44-.34-.52-.2-.7L-.34-.7C-.24-.76-.12-.84 0-1Z'),
  new Path2D('M0-1C-.1-.84-.24-.76-.34-.7L-.2-.7C-.34-.52-.5-.44-.64-.38L-.42-.38C-.6-.18-.8-.08-1 0Q-.7.05-.4.06C-.3-.3-.1-.6 0-1Z'),
];

interface Eyes extends Eye {
  time: number;
}

export class WoodView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly c: Record<Color, string>;
  private readonly players: readonly string[];
  private readonly eyes: Eyes[] = [];
  private lens = new Lens({ x: 0, y: 2, z: 0, yaw: 0, pitch: 0, zoom: 2 }, { x: 0, y: 0, w: 1, h: 1 });
  private frame: Frame = { x: 0, y: 0, w: 1, h: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--ft-${n}`).trim()])) as Record<Color, string>;
    this.players = [1, 2].map((n) => css.getPropertyValue(`--player-${n}`).trim());
  }

  /** Whose wood a point on the page is in. */
  seatAt(clientX: number, players: number): Seat {
    const box = this.canvas.getBoundingClientRect();
    return Math.min(players - 1, Math.max(0, Math.floor(((clientX - box.left) / box.width) * players)));
  }

  draw({ state: s, part, time, throwers }: Scene): void {
    const { canvas, ctx } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    ctx.lineCap = ctx.lineJoin = 'round';
    const count = throwers.length;
    throwers.forEach((thrower, seat) => {
      this.frame = { x: (w * seat) / count, y: 0, w: w / count, h };
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.frame.x, 0, this.frame.w, h);
      ctx.clip();
      this.wood(s, seat, s.tick + part, time, thrower);
      ctx.restore();
      if (seat) {
        ctx.fillStyle = this.c.ink;
        ctx.fillRect(this.frame.x - 3 * ratio, 0, 6 * ratio, h);
      }
    });
  }

  private wood(s: GameState, seat: Seat, now: number, time: number, thrower: Thrower): void {
    const hole = holeOf(s);
    const basket = basketOf(hole);
    const p: Player | undefined = s.players[seat];
    const shot = p?.shot ?? null;
    const lie = p?.lie ?? { x: 0, z: 0 };
    // Seconds since the disc left, and whether everybody is still looking at it.
    const since = shot ? (now - shot.at) / TICKS_PER_SECOND : 0;
    const watching = !!shot && playing(s) && (p!.done !== null || !shot.settled || now < p!.ready - secs(1.1));
    const standing = !watching;
    const from = standing ? lie : shot!.from;
    const can = canThrow(s, seat);
    const aim = can ? headingFor(hole, from, thrower.aim) : bearing(from, targetFrom(hole, from));
    const heading = standing ? aim : shot!.heading;
    const disc = shot ? discAt(shot.flight, since) : null;
    this.look(seat, this.eyeFor(s, hole, now, { from, heading, base: bearing(from, targetFrom(hole, from)), disc: standing ? null : disc, shot, since }), time, standing ? STAND_MS : FOLLOW_MS);

    this.sky(time);
    this.ground(hole, time);
    if (can) this.guide(from, heading, thrower.holds?.disc ?? thrower.suits, thrower.pull, thrower.locked);

    // Furthest first.
    const things: { far: number; draw(): void }[] = [];
    const add = (at: Spot, draw: () => void, nearer = 0) => {
      const seen = this.lens.see(flat(at.x, at.z));
      if (seen) things.push({ far: seen.far - nearer, draw });
    };
    const eye = this.eyes[seat]!;
    for (const t of hole.trees) if (apart(t, eye) > IN_THE_WAY) add(t, () => this.tree(t, time, shot, since));
    const caught = !!shot && shot.flight.ends === 'in' && since > 0 && watching;
    const close = watching && !caught && apart(basket, eye) < 5.5;
    add(basket, () => this.basket(basket, close, caught && since > shot!.flight.takes - 0.5 ? since - shot!.flight.takes + 0.5 : null));
    const dog = this.dogAt(lie, heading, standing ? null : shot, since, p, now, basket);
    add(dog.at, () => this.dog(dog, time, seat));
    if (!standing && disc) {
      const color = this.c[DISCS[shot!.disc]!.id];
      const wet = shot!.flight.ends === 'wet' && since >= shot!.flight.takes;
      add(disc, () => (wet ? this.ripples(disc, since - shot!.flight.takes) : this.flying(shot!.flight, since, color, shot!.fades)), 0.4);
    }
    const near = clamp((5.8 - apart(eye, from)) / 1.6);
    if (near > 0) add(from, () => this.thrower(thrower, from, heading, seat, time, near, can, shot && !shot.settled ? shot : null, since));
    things.sort((a, b) => b.far - a.far).forEach((t) => t.draw());
    // Over everything, so that it is never lost behind a tree.
    if (!standing && disc && !caught && since < shot!.flight.takes) this.mark(disc);
    if (standing && playing(s) && s.phase === 'playing') this.pin(basket);
    if (can && !thrower.holds) this.rack(thrower, from, heading, time);
  }

  // ---------- Where it is seen from ----------

  private eyeFor(s: GameState, hole: Hole, now: number, at: { from: Spot; heading: number; base: number; disc: Place | null; shot: Shot | null; since: number }): Eye {
    const { from, heading, base, disc, shot, since } = at;
    if (s.phase === 'tee' || s.phase === 'idle') {
      // From the basket back to the tee, so that everybody has seen what is in between.
      const part = s.phase === 'idle' ? 0.55 : ease(((now - s.since) / TICKS_PER_SECOND - 0.5) / 2.6);
      const basket = basketOf(hole);
      const first = bearing(hole.line[0]!, hole.line[1]!);
      const last = bearing(hole.line.at(-2)!, basket);
      const start = ahead(basket, last, -13);
      const end = ahead(hole.line[0]!, first, -BEHIND.back);
      const swoop = Math.sin(part * Math.PI);
      const corner = hole.line.length > 2 ? hole.line[1]! : { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
      const via = (a: number, b: number, c: number) => (1 - part) ** 2 * a + 2 * part * (1 - part) * b + part ** 2 * c;
      return { x: via(start.x, corner.x, end.x), y: mix(3.4, BEHIND.up, part) + 13 * swoop, z: via(start.z, corner.z, end.z), yaw: turnTo(last, first, part), pitch: mix(-0.12, BEHIND.pitch, part) - 0.22 * swoop, zoom: BEHIND.zoom };
    }
    if (!disc) {
      // Turns along with the aim, but not all the way: then the line on the grass moves too.
      const yaw = turnTo(base, heading, 0.55);
      const eye = ahead(from, yaw, -BEHIND.back);
      return { ...eye, y: BEHIND.up, yaw, pitch: BEHIND.pitch, zoom: BEHIND.zoom };
    }
    const { flight } = shot!;
    const end = flight.path.at(-1)!;
    const going = clamp(since / 0.7);
    const before = discAt(flight, Math.max(0, since - 0.35));
    const way = apart(before, disc) > 0.4 ? bearing(before, disc) : bearing(from, end);
    const back = mix(BEHIND.back, 7.5, going);
    const behind = ahead(disc, turnTo(heading, way, 0.6), -back);
    const y = Math.max(2.3, disc.y * 0.75 + 2);
    const to = { x: disc.x, z: disc.z };
    return { ...behind, y, yaw: bearing(behind, to), pitch: clamp(Math.atan2(disc.y - y, back) + 0.05, -0.42, 0.2), zoom: 1.9 };
  }

  /** Goes there without a jerk. */
  private look(seat: Seat, to: Eye, time: number, slow: number): void {
    const eye = (this.eyes[seat] ??= { ...to, time });
    const jump = apart(eye, to) > 55 || time - eye.time > 1000;
    const part = jump ? 1 : 1 - Math.exp(-(time - eye.time) / slow);
    for (const k of ['x', 'y', 'z', 'pitch', 'zoom'] as const) eye[k] = mix(eye[k], to[k], part);
    eye.yaw = turnTo(eye.yaw, to.yaw, part);
    eye.time = time;
    // Half as wide, so everything has to be a little smaller to fit.
    const narrow = clamp(this.frame.w / this.frame.h / 1.05, 0.62, 1);
    this.lens = new Lens({ ...eye, zoom: eye.zoom * narrow }, this.frame);
  }

  // ---------- Shapes ----------

  private get unit(): number {
    return this.frame.h / 720;
  }
  private fill(points: readonly Dot[], color: string): void {
    if (points.length < 3) return;
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  private lay(shape: readonly Place[], color: string): void {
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
  private oval(x: number, y: number, r: number, color: string, ry = r, turn = 0): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0, r), Math.max(0, ry), turn, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  /** Upright, with its feet at a place: from here on in metres, up being less. */
  private stand(at: Place, larger: number, draw: (seen: Seen) => void): void {
    const p = this.lens.see(at);
    if (!p) return;
    const k = p.scale * (1 + p.far / larger);
    this.ctx.save();
    this.ctx.translate(p.x, p.y);
    this.ctx.scale(k, k);
    draw(p);
    this.ctx.restore();
  }
  private shadow(at: Spot, r: number): void {
    const p = this.lens.see(flat(at.x, at.z));
    if (p) this.oval(p.x, p.y, r * p.scale, 'rgb(14 50 48 / 0.24)', Math.max(1, r * p.scale * clamp(1.6 / p.far + 0.12, 0.12, 0.5)));
  }

  // ---------- The morning ----------

  private sky(time: number): void {
    const { ctx, c, frame: f } = this;
    const low = this.lens.horizon;
    const g = ctx.createLinearGradient(0, low - f.h * 0.8, 0, low);
    g.addColorStop(0, c.sky);
    g.addColorStop(1, c['sky-low']);
    ctx.fillStyle = g;
    ctx.fillRect(f.x, 0, f.w, f.h);
    const sun = this.lens.see({ x: 330, y: 150, z: 900 });
    if (sun) {
      ctx.globalAlpha = 0.35;
      this.oval(sun.x, sun.y, 78 * sun.scale, c.sun);
      ctx.globalAlpha = 1;
      this.oval(sun.x, sun.y, 48 * sun.scale, c.sun);
    }
    for (let i = 0; i < 9; i++) {
      const p = this.lens.see({ x: -1100 + 260 * i + ((time / 300 + 90 * scatter(i)) % 260), y: 150 + 170 * scatter(i + 9), z: 900 });
      if (!p) continue;
      for (const [dx, dy, r] of [[-46, 0, 18], [-14, 10, 28], [26, 4, 24], [54, -3, 14]] as const) this.oval(p.x + dx * p.scale * 1.5, p.y - dy * p.scale, r * p.scale * 1.6, c.white, r * p.scale * 0.7);
    }
    for (const [z, color, high, seed] of [[1000, c['hill-far'], 62, 2], [900, c.hill, 34, 0]] as const) {
      const hills = Array.from({ length: 61 }, (_, i) => ({ x: -2250 + 75 * i, y: high + high * 0.45 * Math.sin(i * 0.8 + seed) + high * 0.3 * Math.sin(i * 0.33 + seed * 2), z }));
      this.lay([...hills, { x: 2250, y: -60, z }, { x: -2250, y: -60, z }], color);
    }
  }

  private ground(hole: Hole, time: number): void {
    const { ctx, c, frame: f } = this;
    const low = Math.max(0, this.lens.horizon);
    const g = ctx.createLinearGradient(0, low, 0, f.h);
    g.addColorStop(0, c['floor-dark']);
    g.addColorStop(0.45, c.floor);
    ctx.fillStyle = g;
    ctx.fillRect(f.x, low, f.w, f.h - low + 1);

    const { line } = hole;
    const [tee, basket] = [line[0]!, basketOf(hole)];
    this.lay(oval(tee.x, tee.z, 8, 8), c.grass);
    this.lay(oval(basket.x, basket.z, 11, 11), c.grass);
    this.lay(strip(line, FAIRWAY), c.grass);
    for (const corner of line.slice(1, -1)) this.lay(oval(corner.x, corner.z, FAIRWAY, FAIRWAY), c.grass);
    // Mown across, a light stripe and a dark one.
    line.slice(1).forEach((b, i) => {
      const a = line[i]!;
      const [h, long] = [bearing(a, b), apart(a, b)];
      for (let far = 0; far < long - 2; far += 9) this.lay([[far, -1], [Math.min(long, far + 4.5), -1], [Math.min(long, far + 4.5), 1], [far, 1]].map(([z, side]) => ahead(a, h, z!, side! * FAIRWAY * 0.985)).map((p) => flat(p.x, p.z)), c['grass-light']);
    });
    this.lay(oval(basket.x, basket.z, 6.5, 6.5), c['grass-light']);
    for (const pond of hole.ponds) {
      this.lay(oval(pond.x, pond.z, pond.rx + 0.9, pond.rz + 0.9), c.bank);
      this.lay(oval(pond.x, pond.z, pond.rx, pond.rz), c.water);
      for (let i = 0; i < 9; i++) {
        const [a, r] = [i * 2.4 + 0.3, 0.25 + 0.62 * scatter(i + pond.x)];
        const at = { x: pond.x + Math.cos(a) * r * pond.rx + 0.5 * Math.sin(time / 900 + i), z: pond.z + Math.sin(a) * r * pond.rz };
        this.lay(oval(at.x, at.z, 1.7, 0.12, 10), c['water-light']);
      }
    }
    // The tee: a slab to stand on.
    const h = bearing(tee, line[1]!);
    this.lay([[-2.2, -0.95], [1.4, -0.95], [1.4, 0.95], [-2.2, 0.95]].map(([z, x]) => ahead(tee, h, z!, x!)).map((p) => flat(p.x, p.z)), c.steel);
  }

  /** Where they throw, and how far that disc goes when it is thrown softly, normally and hard. */
  private guide(from: Spot, heading: number, disc: number, pull: number | null, locked: boolean): void {
    const { ctx, c } = this;
    const color = c[DISCS[disc]!.id];
    const reaches = REACHES[disc]!;
    ctx.globalAlpha = 0.85;
    for (let far = 2.4; far < reaches[2]!; far += 2.6) {
      const wide = 0.1 + far * 0.004;
      this.lay([[far, -wide], [far + 1.3, -wide], [far + 1.3, wide], [far, wide]].map(([z, x]) => ahead(from, heading, z!, x!)).map((p) => flat(p.x, p.z)), locked ? c.glow : c.white);
    }
    reaches.forEach((far, n) => {
      const curve = (r: number) => Array.from({ length: 13 }, (_, i) => ahead(from, heading + ((i - 6) / 6) * Math.min(0.3, 4 / far), r)).map((p) => flat(p.x, p.z));
      this.lay([...curve(far + 0.5 + far * 0.012), ...curve(far - 0.5).reverse()], color);
      const at = this.lens.see({ ...ahead(from, heading, far, Math.min(4.6, far * 0.3 + 0.4)), y: 0 });
      if (!at) return;
      ctx.font = `700 ${Math.max(12, 15 * this.unit)}px system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4 * this.unit;
      ctx.strokeStyle = c.ink;
      ctx.fillStyle = c.white;
      const word = ['soft', 'medium', 'hard'][n]!;
      ctx.strokeText(word, at.x + 8 * this.unit, at.y);
      ctx.fillText(word, at.x + 8 * this.unit, at.y);
    });
    ctx.globalAlpha = 1;
    if (pull === null) return;
    // The marks are at these powers (REACHES).
    const [soft, medium, hard] = reaches as [number, number, number];
    const far = pull < 0.15 ? soft * (0.6 + (0.4 * pull) / 0.15) : pull < 0.5 ? mix(soft, medium, (pull - 0.15) / 0.35) : mix(medium, hard, (pull - 0.5) / 0.4);
    const p = this.lens.see({ ...ahead(from, heading, far), y: 0 });
    if (p) this.disc(p.x, p.y, Math.max(11 * this.unit, p.scale * 0.5), c.glow, 0, 0.4);
  }

  private tree(t: Tree, time: number, shot: Shot | null, since: number): void {
    const { ctx, c } = this;
    this.shadow(t, t.wide * 0.8);
    // It shakes for a moment when a disc goes through it.
    const rattled = shot?.flight.hits.find((h) => (h.what === 'leaves' || h.what === 'tree') && since > h.at && since < h.at + 0.7);
    const hit = rattled && apart(discAt(shot!.flight, rattled.at), t) < t.wide + 0.6 ? Math.sin((since - rattled.at) * 46) * 0.05 * (1 - (since - rattled.at) / 0.7) : 0;
    const seed = scatter(t.x * 3.1 + t.z);
    const sway = 0.012 * Math.sin(time / 900 + seed * 9) + hit;
    const ink = 0.09;
    this.stand(flat(t.x, t.z), 1e9, () => {
      ctx.lineWidth = ink * 2;
      ctx.strokeStyle = c.ink;
      if (t.kind === 'pine') {
        ctx.fillStyle = c.trunk;
        ctx.strokeRect(-t.r, -t.crown - 0.3, t.r * 2, t.crown + 0.3);
        ctx.fillRect(-t.r, -t.crown - 0.3, t.r * 2, t.crown + 0.3);
        ctx.translate(0, -t.crown);
        ctx.rotate(sway);
        const [w, h] = [t.wide, t.high - t.crown];
        ctx.scale(w, h);
        ctx.lineWidth = (ink * 2) / Math.sqrt(w * h);
        ctx.stroke(PINE[0]!);
        ctx.fillStyle = c.pine;
        ctx.fill(PINE[0]!);
        ctx.fillStyle = c['pine-light'];
        ctx.fill(PINE[1]!);
        return;
      }
      const top = -(t.crown + 1.6);
      const bark = new Path2D(`M${-t.r} 0 ${-t.r * 0.7} ${top}H${t.r * 0.7}L${t.r} 0Z`);
      ctx.stroke(bark);
      ctx.fillStyle = c.bark;
      ctx.fill(bark);
      for (let i = 0; i < 8; i++) {
        const [y, side] = [top * (0.08 + i * 0.12 + 0.05 * scatter(i + seed * 40)), i % 2 ? 1 : -1];
        this.stroke([{ x: side * t.r * 0.9, y }, { x: side * t.r * (0.1 + 0.4 * scatter(i + seed * 7)), y: y + 0.05 }], c.ink, 0.07);
      }
      ctx.translate(0, -t.crown);
      ctx.rotate(sway);
      ctx.scale(t.wide, (t.high - t.crown) / 1.12);
      ctx.lineWidth = (ink * 2) / t.wide;
      ctx.stroke(BIRCH[0]!);
      ctx.fillStyle = seed > 0.78 ? c['leaf-gold'] : seed > 0.4 ? c.leaf : c['leaf-light'];
      ctx.fill(BIRCH[0]!);
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = c.white;
      ctx.fill(BIRCH[1]!);
      ctx.globalAlpha = 1;
    });
  }

  /** `rattle` is seconds since a disc went in, for as long as it matters. */
  private basket(at: Spot, close: boolean, rattle: number | null): void {
    const { ctx, c } = this;
    // Not in front of a disc that went past it.
    ctx.globalAlpha = close ? 0.3 : 1;
    this.shadow(at, 0.6);
    // Things far away are drawn a little larger, or nobody would find it.
    this.stand(flat(at.x, at.z), 62, () => {
      const { tray, band, top, r } = BASKET;
      const w = 0.05;
      const box = (x: number, y: number, wide: number, high: number, color: string) => {
        ctx.fillStyle = c.ink;
        ctx.fillRect(x - w, y - w, wide + 2 * w, high + 2 * w);
        ctx.fillStyle = color;
        ctx.fillRect(x, y, wide, high);
      };
      box(-0.035, -top - 0.55, 0.07, top + 0.55, c.steel);
      // A flag, to find it by.
      const wave = 0.05 * Math.sin(performance.now() / 260);
      const flag = new Path2D(`M.04 ${-top - 0.52}Q.3 ${-top - 0.5 + wave} .58 ${-top - 0.36 + wave}Q.3 ${-top - 0.24 + wave} .04 ${-top - 0.2}Z`);
      ctx.lineWidth = 0.09;
      ctx.strokeStyle = c.ink;
      ctx.stroke(flag);
      ctx.fillStyle = c.collar;
      ctx.fill(flag);
      const shake = rattle === null ? 0 : 0.09 * Math.sin(rattle * 34) * Math.exp(-rattle * 2.6);
      ctx.lineCap = 'butt';
      for (let i = -3; i <= 3; i++) {
        const [x, low] = [(i / 3) * r * 0.92, (i / 3) * r * 0.25];
        for (const [color, wide] of [[c.ink, 0.055], [c.steel, 0.028]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = wide;
          ctx.beginPath();
          ctx.moveTo(x, -band);
          ctx.quadraticCurveTo(x + shake * 1.6, -(band + tray) / 2 - 0.05, low + shake * 0.5, -tray - 0.12);
          ctx.stroke();
        }
      }
      ctx.lineCap = 'round';
      box(-r - 0.03, -tray - 0.06, 2 * r + 0.06, 0.24, c.steel);
      for (let i = -3; i <= 3; i++) this.stroke([{ x: (i / 3) * r, y: -tray - 0.04 }, { x: (i / 3) * r, y: -tray + 0.16 }], c.ink, 0.025);
      box(-r - 0.05, -top, 2 * r + 0.1, top - band, c.band);
    });
    ctx.globalAlpha = 1;
  }

  /** Points at a basket that is far away or behind a tree. */
  private pin(at: Spot): void {
    const p = this.lens.see({ ...at, y: BASKET.top + 1.1 });
    if (!p || p.far < 14) return;
    const { ctx } = this;
    const [u, y] = [this.unit, p.y - 6 * this.unit - 4 * this.unit * Math.sin(performance.now() / 300)];
    ctx.beginPath();
    for (const [dx, dy] of [[-11, -17], [11, -17], [0, 0]] as const) ctx.lineTo(p.x + dx * u, y + dy * u);
    ctx.closePath();
    ctx.strokeStyle = this.c.ink;
    ctx.lineWidth = 6 * u;
    ctx.stroke();
    ctx.fillStyle = this.c.band;
    ctx.fill();
  }

  // ---------- The disc ----------

  private disc(x: number, y: number, r: number, color: string, tilt: number, flatness: number, ink = Math.max(1.5, r * 0.14)): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    this.oval(0, 0, r + ink, this.c.ink, r * flatness + ink);
    this.oval(0, 0, r, color, r * flatness);
    this.oval(0, -r * flatness * 0.12, r * 0.62, 'rgb(255 255 255 / 0.4)', r * flatness * 0.55);
    ctx.restore();
  }

  private flying(f: Flight, since: number, color: string, fades: number): void {
    const { ctx } = this;
    const at = discAt(f, since);
    const p = this.lens.see(at);
    if (!p) return;
    this.shadow(at, 0.32);
    const long = Math.min(26, Math.floor(since * STEPS * 0.8));
    const tail = Array.from({ length: long }, (_, i) => this.lens.see(discAt(f, since - (i * 1.25) / STEPS))).filter((q) => q !== null);
    tail.forEach((q, i) => {
      if (!i || since >= f.takes) return;
      ctx.globalAlpha = 0.5 * (1 - i / tail.length);
      this.stroke([tail[i - 1]!, q], this.c.white, Math.max(2, q.scale * 0.2 * (1 - i / tail.length)));
    });
    ctx.globalAlpha = 1;
    const r = Math.max(7 * this.unit, p.scale * 0.2);
    const still = since >= f.takes;
    this.disc(p.x, p.y, r, color, at.tilt * 0.9 + (still ? 0 : 0.05 * Math.sin(since * 40) * fades), 0.36);
  }
  /** A ring around something small and far away. */
  private mark(at: Place): void {
    const p = this.lens.see(at);
    if (!p || p.scale * 0.2 > 10 * this.unit) return;
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, 19 * this.unit, 0, TAU);
    this.ctx.strokeStyle = this.c.glow;
    this.ctx.lineWidth = 3 * this.unit;
    this.ctx.stroke();
  }
  private ripples(at: Place, since: number): void {
    const p = this.lens.see({ ...at, y: 0 });
    if (!p) return;
    for (const wait of [0, 0.25, 0.5]) {
      const t = since - wait;
      if (t < 0 || t > 1.3) continue;
      this.ctx.globalAlpha = 1 - t / 1.3;
      this.ctx.beginPath();
      this.ctx.ellipse(p.x, p.y, p.scale * (0.3 + 1.4 * t), p.scale * (0.3 + 1.4 * t) * 0.24, 0, 0, TAU);
      this.ctx.strokeStyle = this.c.white;
      this.ctx.lineWidth = 3 * this.unit;
      this.ctx.stroke();
      if (t < 0.5) for (let i = -3; i <= 3; i++) this.oval(p.x + i * p.scale * 0.25 * (0.5 + 2 * t), p.y - p.scale * (3.4 * t - 7 * t * t) * (1 - Math.abs(i) * 0.18), p.scale * 0.07, this.c['water-light']);
    }
    this.ctx.globalAlpha = 1;
  }

  // ---------- The dog ----------

  /** Beside whoever throws, or after the disc, or waiting at it. */
  private dogAt(lie: Spot, heading: number, shot: Shot | null, since: number, p: Player | undefined, now: number, basket: Spot): { at: Spot; pace: number; to: 1 | -1; mood: 'sits' | 'runs' | 'jumps' | 'shakes' } {
    const home = (from: Spot, h: number) => ahead(from, h, 0.5, 1.55);
    if (!shot) return { at: home(lie, heading), pace: 0, to: -1, mood: 'sits' };
    const start = home(shot.from, shot.heading);
    const { flight } = shot;
    const inside = flight.ends === 'in';
    const goal = inside ? ahead(basket, shot.heading, -0.4, 1.2) : flight.ends === 'wet' ? flight.lie : ahead(flight.path.at(-1)!, shot.heading, -0.2, 0.7);
    const far = apart(start, goal);
    // Never far behind the disc, however fast that is.
    const fast = Math.max(DOG.fast, far / (flight.takes + 0.35));
    const gone = clamp(((since - DOG.waits) * fast) / (far || 1));
    const h = bearing(start, goal);
    const at = ahead(start, h, far * gone);
    const right = Math.sin(h - this.yawNow);
    const to = gone < 1 ? (right < 0 ? -1 : 1) : -1;
    if (gone < 1) return { at, pace: since > DOG.waits ? 1 : 0, to, mood: since > DOG.waits ? 'runs' : 'sits' };
    if ((inside || (p?.done != null && !p.lifted)) && now > shot.settles - secs(0.4)) return { at, pace: 0, to, mood: 'jumps' };
    return { at, pace: 0, to, mood: flight.ends === 'wet' && since < flight.takes + 1.4 ? 'shakes' : 'sits' };
  }
  private get yawNow(): number {
    return this.lens.yaw;
  }

  private dog({ at, to, mood }: ReturnType<WoodView['dogAt']>, time: number, seat: Seat): void {
    const { ctx, c } = this;
    this.shadow(at, 0.42);
    const hop = mood === 'runs' ? 0.16 * Math.abs(Math.sin(time / 62)) : mood === 'jumps' ? 0.5 * Math.abs(Math.sin(time / 150)) : 0;
    this.stand({ x: at.x, y: hop, z: at.z }, 46, () => {
      ctx.scale(to * 0.92, 0.92);
      if (mood === 'shakes') ctx.rotate(0.09 * Math.sin(time / 28));
      const ink = 0.055;
      const limb = (points: Dot[], color: string, width: number) => {
        this.stroke(points, c.ink, width + 2 * ink);
        this.stroke(points, color, width);
      };
      const wag = Math.sin(time / (mood === 'jumps' ? 50 : 105));
      if (mood === 'sits' || mood === 'shakes') {
        limb([{ x: -0.34, y: -0.08 }, { x: -0.52, y: -0.22 - 0.1 * wag }], c['dog-light'], 0.09);
        limb([{ x: 0.12, y: -0.34 }, { x: 0.15, y: -0.03 }], c['dog-light'], 0.1);
        limb([{ x: 0.08, y: -0.5 }, { x: -0.18, y: -0.18 }], c.dog, 0.33);
        limb([{ x: -0.22, y: -0.08 }, { x: -0.02, y: -0.05 }], c.dog, 0.13);
        limb([{ x: 0.05, y: -0.4 }, { x: 0.05, y: -0.03 }], c['dog-light'], 0.1);
        ctx.translate(0.12, -0.62);
      } else {
        const run = time / 62;
        const stride = mood === 'runs' ? 0.24 : 0.07;
        limb([{ x: -0.36, y: -0.5 }, { x: -0.58, y: -0.62 - 0.1 * wag }], c['dog-light'], 0.09);
        for (const [x, phase, color] of [[-0.24, 2.6, c['dog-dark']], [0.2, 0.6, c['dog-dark']], [-0.3, 0, c.dog], [0.26, 3.4, c.dog]] as const) limb([{ x, y: -0.36 }, { x: x + stride * Math.sin(run + phase), y: -0.03 - 0.07 * Math.max(0, Math.cos(run + phase)) }], color, 0.1);
        limb([{ x: -0.26, y: -0.45 }, { x: 0.24, y: -0.47 }], c.dog, 0.29);
        ctx.translate(0.34, -0.66);
      }
      // The head: a collar in its owner's colour, an ear that flies, a nose, and a tongue.
      limb([{ x: -0.07, y: 0.15 }, { x: 0.05, y: 0.13 }], this.players[seat]!, 0.08);
      this.oval(0, 0, 0.19 + ink, c.ink, 0.17 + ink);
      limb([{ x: 0.12, y: 0.05 }, { x: 0.25, y: 0.07 }], c['dog-light'], 0.12);
      this.oval(0, 0, 0.19, c.dog, 0.17);
      if (mood !== 'sits') limb([{ x: 0.17, y: 0.14 }, { x: 0.17, y: 0.24 }], c.collar, 0.055);
      this.oval(0.31, 0.02, 0.045, c.ink);
      this.oval(0.08, -0.03, 0.028, c.ink);
      const ear = mood === 'runs' ? -0.16 : mood === 'jumps' ? -0.1 : 0.1;
      limb([{ x: -0.07, y: -0.08 }, { x: -0.19, y: ear }], c['dog-dark'], 0.11);
    });
    if (mood === 'shakes') {
      const p = this.lens.see({ x: at.x, y: 0.5, z: at.z });
      if (p) for (let i = 0; i < 10; i++) {
        const t = (time / 380 + scatter(i)) % 1;
        const a = scatter(i + 5) * TAU;
        this.oval(p.x + Math.cos(a) * p.scale * (0.3 + 0.8 * t), p.y + Math.sin(a) * p.scale * (0.2 + 0.5 * t), p.scale * 0.035, c['water-light']);
      }
    }
  }

  // ---------- Whoever throws ----------

  /** Where something of theirs is on the screen, given from between the shoulders. */
  private bodyAt(from: Spot, heading: number): { x: number; y: number; k: number } | null {
    const p = this.lens.see({ ...ahead(from, heading, 0), y: SHOULDERS });
    return p && { x: p.x, y: p.y, k: p.scale * BODY };
  }

  private thrower(t: Thrower, from: Spot, heading: number, seat: Seat, time: number, strength: number, can: boolean, shot: Shot | null, since: number): void {
    const { ctx, c } = this;
    const at = this.bodyAt(from, heading);
    if (!at) return;
    this.shadow(from, 0.5);
    const drawn = t.figure ?? posed(time, shot ? since : null, shot?.fades ?? -1);
    // The camera often sees nobody's feet.
    const [hipLeft, hipRight] = [drawn.trunk[3]!, drawn.trunk[2]!];
    const legs = drawn.legs.length === 2 && drawn.legs.every((l) => l.length > 2) ? drawn.legs : [hipLeft, hipRight].map((hip, n) => [hip, { x: hip.x + (n ? 0.06 : -0.06), y: hip.y - 0.75 }, { x: hip.x + (n ? 0.08 : -0.08), y: -2.5 }]);
    const color = this.players[seat]!;
    const flip = ({ x, y }: Dot): Dot => ({ x, y: -y });
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.translate(at.x, at.y);
    ctx.scale(at.k, at.k);
    for (const [grow, paint] of [[0.1, c.ink], [0, color]] as const) {
      for (const limb of legs) this.stroke(limb.map(flip), grow ? c.ink : c.hill, 0.23 + grow);
      this.fill(drawn.trunk.map(flip), paint);
      this.stroke([...drawn.trunk, drawn.trunk[0]!].map(flip), paint, 0.2 + grow);
      for (const limb of drawn.arms) this.stroke(limb.map(flip), paint, 0.2 + grow);
    }
    // Seen from behind: a woolly hat with a bobble.
    const head = flip(drawn.head);
    this.oval(head.x, head.y, 0.27, c.ink, 0.31);
    this.oval(head.x, head.y, 0.21, c.bark, 0.25);
    ctx.fillStyle = c.ink;
    ctx.fill(new Path2D(`M${head.x - 0.29} ${head.y + 0.05}Q${head.x - 0.3} ${head.y - 0.36} ${head.x} ${head.y - 0.36}T${head.x + 0.29} ${head.y + 0.05}Z`));
    ctx.fillStyle = color;
    ctx.fill(new Path2D(`M${head.x - 0.23} ${head.y}Q${head.x - 0.24} ${head.y - 0.3} ${head.x} ${head.y - 0.3}T${head.x + 0.23} ${head.y}Z`));
    this.oval(head.x, head.y - 0.38, 0.11, c.ink);
    this.oval(head.x, head.y - 0.38, 0.07, c.white);
    drawn.hands.forEach((hand, side) => {
      if (!hand) return;
      const [x, y] = [hand.x, -hand.y];
      const held = t.holds?.hand === side ? t.holds : null;
      if (held && can) {
        const paint = c[DISCS[held.disc]!.id];
        this.disc(x + (side ? 0.1 : -0.1), y - 0.02, 0.32, paint, held.tilt, 0.36, 0.05);
      }
      this.oval(x, y, held ? 0.12 : 0.14, c.ink);
      this.oval(x, y, held ? 0.075 : 0.095, c.bark);
    });
    ctx.restore();
  }

  /** The discs that hang there to be taken. */
  private rack(t: Thrower, from: Spot, heading: number, time: number): void {
    const { ctx, c } = this;
    const at = this.bodyAt(from, heading);
    if (!at) return;
    t.offers.forEach((o, disc) => {
      const [x, y] = [at.x + o.x * at.k, at.y - o.y * at.k + 0.03 * at.k * Math.sin(time / 420 + disc * 1.8)];
      const near = t.nearing?.what === disc ? t.nearing : null;
      const r = at.k * (near ? 0.36 : 0.3);
      if (t.suits === disc) {
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(time / 230);
        this.oval(x, y, r * 1.5, c.glow, r * 1.05);
        ctx.globalAlpha = 1;
      }
      this.disc(x, y, r, c[DISCS[disc]!.id], 0.05 * Math.sin(time / 300 + disc), 0.5);
      if (near) {
        ctx.beginPath();
        ctx.arc(x, y, r * 1.45, -Math.PI / 2, -Math.PI / 2 + TAU * near.part);
        ctx.strokeStyle = c.white;
        ctx.lineWidth = 6 * this.unit;
        ctx.stroke();
      }
      ctx.font = `700 ${Math.max(12, at.k * 0.19)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = at.k * 0.06;
      ctx.strokeStyle = c.ink;
      ctx.fillStyle = c.white;
      const label = DISCS[disc]!.name;
      ctx.strokeText(label, x, y + at.k * 0.5);
      ctx.fillText(label, x, y + at.k * 0.5);
      ctx.textAlign = 'start';
    });
  }
}

/** Somebody nobody can see, for a phone or a finger: stands there, and throws. */
function posed(time: number, since: number | null, fades: 1 | -1): Figure {
  const sway = 0.02 * Math.sin(time / 480);
  const side = -fades;
  const p = since === null ? 0 : ease(since / 0.16) - ease((since - 0.5) / 0.5);
  const hand = { x: side * mix(0.3, 1.15, p), y: mix(-0.35, 0.05, p) + sway };
  const other = { x: -side * 0.5, y: -0.95 };
  const arm = (from: number, to: Dot) => [{ x: from, y: -0.03 }, { x: (from + to.x) / 2 + Math.sign(from) * 0.12, y: (to.y - 0.03) / 2 - 0.12 }, to];
  const arms = [arm(-0.34, side < 0 ? hand : other), arm(0.34, side > 0 ? hand : other)];
  return {
    head: { x: 0, y: 0.42 + sway },
    trunk: [{ x: -0.3, y: 0 }, { x: 0.3, y: 0 }, { x: 0.2, y: -1 }, { x: -0.2, y: -1 }],
    arms,
    legs: [-1, 1].map((s) => [{ x: s * 0.17, y: -1 }, { x: s * 0.24, y: -1.7 }, { x: s * 0.24, y: -2.5 }]),
    hands: arms.map((a) => a.at(-1)!),
  };
}
