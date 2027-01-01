/** Draws the mountain and the snowman. Reads what happened, never changes it. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { area, type P, type Stuff } from './ground.ts';
import type { Mountain, Piece } from './mountain.ts';
import { BASE, REACH, STANDING, TOP, type Aim, type Swing } from './swing.ts';

const COLORS = [
  'ink', 'sky', 'haze', 'sky-high', 'haze-high', 'sun', 'far', 'mid', 'near', 'far-high', 'mid-high', 'near-high',
  'soil', 'grass', 'rock', 'rock-low', 'rock-lit', 'wood', 'wood-low', 'wood-lit', 'snow', 'snow-low', 'ice', 'ice-lit',
  'steel', 'steel-lit', 'carrot', 'scarf', 'scarf-low', 'bucket', 'leaf', 'leaf-low', 'petal', 'petal-2', 'light',
] as const;
type Color = (typeof COLORS)[number];

/** As much of him as it takes to draw him. */
export type Pose = Pick<Swing, 'x' | 'y' | 'vx' | 'vy' | 'hx' | 'hy'>;
export interface Snowman {
  /** The same from one picture to the next. */
  key: number;
  from: Pose;
  to: Pose;
  /** How far between the two. */
  part: number;
  /** Of his scarf and his bucket. Without one he has his own. */
  colour?: string;
  name?: string;
}
export interface Frame {
  /** The last one is in front. */
  snowmen: readonly Snowman[];
  /** Stay close to the last one, and the others are ghosts. Or keep all of them in the picture. */
  look: 'close' | 'all';
  ms: number;
  /** Shows where the hand of the last one is. */
  hand?: Aim | null;
}

/** What of him goes on moving by itself. */
interface Loose {
  scarf: { x: number; y: number };
  rolled: number;
  blink: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  left: number;
  life: number;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** At least this much of the mountain is in the picture, in metres. */
const WIDE = 7.4;
const HIGH = 7.6;
/** How much of it when everybody has to be in it: this at least, and around them. Never more than all of it. */
const ROOM = { wide: 14, high: 8.5, aside: 5, above: 4 };
/** What is far away moves as if there were always this many pixels to a metre, or it would jump about with every zoom. */
const AFAR = 50;
const GHOST = 0.5;
const LINE = 0.06;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** The same "random" every time. */
const odd = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

const FILL: Readonly<Record<Stuff, Color>> = { turf: 'soil', rock: 'rock', wood: 'wood', snow: 'snow', ice: 'ice' };
const CHIPS: Readonly<Record<Stuff, readonly Color[]>> = { turf: ['grass', 'soil'], rock: ['rock-lit', 'rock-low'], wood: ['wood-lit', 'wood'], snow: ['snow', 'snow-low'], ice: ['ice-lit', 'ice'] };

function pathOf(points: readonly P[]): Path2D {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}

export class MountainView {
  private ctx: CanvasRenderingContext2D;
  /** Where the ghosts are drawn first, so that nobody can see through to their bones. */
  private readonly veil = document.createElement('canvas').getContext('2d')!;
  private readonly c = {} as Record<Color, string>;
  private readonly paths = new Map<Piece, { path: Path2D; tops: Path2D; marks: Path2D; box: readonly [number, number, number, number] }>();
  private readonly font: string;
  private readonly sharp = new Sharpness({ most: 3 });
  private w = 1;
  private h = 1;
  /** Pixels to a metre. */
  scale = 50;
  private close = 50;
  private cam = { x: 0, y: 3 };
  private jump = true;
  private bits: Bit[] = [];
  private shake = 0;
  private time = 0;
  private readonly loose = new Map<number, Loose>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private mountain: Mountain,
  ) {
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.font = css.fontFamily;
    for (const name of COLORS) this.c[name] = css.getPropertyValue(`--md-${name}`).trim();
    this.go(mountain);
    new ResizeObserver(() => this.fit()).observe(canvas);
    this.fit();
  }

  /** To another mountain. */
  go(mountain: Mountain): void {
    this.mountain = mountain;
    this.paths.clear();
    mountain.pieces.forEach((piece, n) => this.paths.set(piece, this.pathsOf(piece, n)));
    this.cut();
  }

  private pathsOf(piece: Piece, n: number) {
    const points = area(piece.points) < 0 ? [...piece.points].reverse() : piece.points;
    const tops = new Path2D();
    const marks = new Path2D();
    points.forEach(([x, y], i) => {
      const [bx, by] = points[(i + 1) % points.length]!;
      const long = Math.hypot(bx - x, by - y);
      // Going around anticlockwise, the top is what leads left.
      if ((x - bx) / long > 0.45) {
        tops.moveTo(x, y);
        tops.lineTo(bx, by);
      }
      // A few cracks that start at the edge.
      const [nx, ny] = [-(by - y) / long, (bx - x) / long];
      for (let at = 0.5 + odd(n + i) * 0.7; at < Math.min(long, 30) - 0.3; at += 1.1 + odd(at + n) * 1.2) {
        const deep = 0.25 + odd(at * 3 + i) * 0.45;
        const [px, py] = [x + ((bx - x) * at) / long, y + ((by - y) * at) / long];
        const lean = odd(at * 7) - 0.5;
        marks.moveTo(px + nx * 0.16, py + ny * 0.16);
        marks.lineTo(px + nx * deep + ny * lean * 0.5, py + ny * deep - nx * lean * 0.5);
      }
    });
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    return { path: pathOf(points), tops, marks, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const };
  }

  private fit(): void {
    [this.w, this.h] = [this.canvas.clientWidth || 1, this.canvas.clientHeight || 1];
    this.sharpen();
    this.close = clamp(Math.min(this.w / WIDE, this.h / HIGH), 24, 92);
    this.scale = this.close;
    this.jump = true;
  }

  private sharpen(): void {
    const dpr = this.sharp.ratio();
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    [this.veil.canvas.width, this.veil.canvas.height] = [this.canvas.width, this.canvas.height];
  }

  /** From the middle of the snowman to a place on the canvas, in metres. */
  aimAt(s: Swing, px: number, py: number): Aim {
    const [x, y] = this.look(s.x, s.y);
    return { x: (px - x) / this.scale, y: (y - py) / this.scale };
  }

  private look(x: number, y: number): P {
    return [this.w / 2 + (x - this.cam.x) * this.scale, this.h * 0.55 - (y - this.cam.y) * this.scale];
  }

  /** Somewhere else at once, instead of on the way there. */
  cut(): void {
    this.jump = true;
    this.bits = [];
  }

  // ---------- What happens ----------

  private spray(x: number, y: number, many: number, speed: number, colors: readonly Color[], size = 0.06): void {
    if (calm.matches) many = Math.ceil(many / 3);
    for (let i = 0; i < many; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const life = 350 + Math.random() * 450;
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v, r: size * (0.5 + Math.random()), color: this.c[colors[i % colors.length]!], left: life, life });
    }
  }
  clang(s: Swing, on: Stuff, hard: number): void {
    this.spray(s.hx, s.hy, 2 + hard * 9, 1 + hard * 3.5, CHIPS[on]);
  }
  thud(s: Swing, hard: number): void {
    this.spray(s.x, s.y + BASE.y - BASE.r * 0.8, 3 + hard * 26, 1 + hard * 4, ['snow', 'snow', 'snow-low'], 0.08);
    if (!calm.matches) this.shake = Math.max(this.shake, hard * 0.28);
  }
  top(s: { x: number; y: number }): void {
    this.spray(s.x, s.y + 1, 70, 7, ['scarf', 'carrot', 'snow', 'petal', 'sun'], 0.09);
  }

  // ---------- The picture ----------

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.sharpen();
    const { ctx } = this;
    this.time += f.ms;
    const now = f.snowmen.map(({ from, to, part }): Pose => ({ x: mix(from.x, to.x, part), y: mix(from.y, to.y, part), hx: mix(from.hx, to.hx, part), hy: mix(from.hy, to.hy, part), vx: to.vx, vy: to.vy }));
    const last = now[now.length - 1];
    if (f.look === 'all') this.seeAll(now, f.ms);
    else if (last) this.stayWith(last, f.ms);
    this.jump = false;
    this.shake *= Math.exp(-f.ms / 90);
    const wobble = this.shake * Math.sin(this.time / 14);

    const dpr = this.canvas.width / this.w;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.sky();
    const [ox, oy] = this.look(0, 0);
    const { scale } = this;
    ctx.setTransform(dpr * scale, 0, 0, -dpr * scale, dpr * ox, dpr * (oy + wobble * scale));
    this.behind();
    this.land();
    this.around();
    const ghosts = f.look === 'close' ? f.snowmen.length - 1 : 0;
    if (ghosts > 0) this.ghosts(f.snowmen.slice(0, ghosts), now, f.ms);
    for (let i = ghosts; i < f.snowmen.length; i++) this.snowman(now[i]!, f.snowmen[i]!, f.ms);
    this.flying(f.ms);
    if (f.hand && last) this.hand(last.x, last.y, f.hand);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.flakes();
    this.tags(f.snowmen, now);
  }

  private ghosts(men: readonly Snowman[], at: readonly Pose[], ms: number): void {
    const { ctx, veil } = this;
    const all = ctx.getTransform();
    veil.setTransform(1, 0, 0, 1, 0, 0);
    veil.clearRect(0, 0, veil.canvas.width, veil.canvas.height);
    veil.setTransform(all);
    [veil.lineJoin, veil.lineCap] = ['round', 'round'];
    this.ctx = veil;
    men.forEach((man, i) => this.snowman(at[i]!, man, ms));
    this.ctx = ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = GHOST;
    ctx.drawImage(veil.canvas, 0, 0);
    ctx.globalAlpha = 1;
    ctx.setTransform(all);
  }

  private stayWith({ x, y, vx, vy }: Pose, ms: number): void {
    this.scale = this.close;
    const to = { x: x + clamp(vx * 0.06, -0.8, 0.8), y: Math.max(1.6, y + 0.35 + clamp(vy * 0.05, -1.4, 0.5)) };
    const k = this.jump ? 1 : 1 - Math.exp(-ms / (vy < -9 ? 70 : 130));
    this.cam = { x: mix(this.cam.x, to.x, k), y: mix(this.cam.y, to.y, k) };
  }

  /** As close as it gets with everybody in it. Quick to make room, and slow to come closer. */
  private seeAll(all: readonly Pose[], ms: number): void {
    const { w, h } = this;
    const whole = this.mountain.bounds;
    const [xs, ys] = [all.map((p) => p.x), all.map((p) => p.y)];
    const [left, right] = all.length ? [Math.min(...xs) - ROOM.aside, Math.max(...xs) + ROOM.aside] : [-8, 8];
    const [low, high] = all.length ? [Math.min(...ys) - ROOM.above * 0.6, Math.max(...ys) + ROOM.above] : [-2, 8];
    const least = Math.min(w / (whole.right - whole.left), h / (whole.high - whole.low));
    const scale = clamp(Math.min(w / Math.max(ROOM.wide, right - left), h / Math.max(ROOM.high, high - low)), least, 130);
    // The picture is a little lower than its middle, see `look`.
    const [wide, deep] = [w / scale, h / scale];
    const inside = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : clamp(v, lo, hi));
    const to = {
      x: inside((left + right) / 2, whole.left + wide / 2, whole.right - wide / 2),
      y: inside((low + high) / 2 - deep * 0.05, whole.low + deep * 0.45, whole.high - deep * 0.55),
    };
    const k = this.jump ? 1 : 1 - Math.exp(-ms / (scale < this.scale ? 260 : 1100));
    this.scale *= (scale / this.scale) ** k;
    const near = this.jump ? 1 : 1 - Math.exp(-ms / 320);
    this.cam = { x: mix(this.cam.x, to.x, near), y: mix(this.cam.y, to.y, near) };
  }

  /** 0 in the meadow, 1 where it is cold. */
  private get cold(): number {
    const [from, to] = this.mountain.chill;
    const t = clamp((this.cam.y - from) / (to - from), 0, 1);
    return t * t * (3 - 2 * t);
  }

  private sky(): void {
    const { ctx, w, h, c, cam } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, this.solid('sky', 'sky-high'));
    sky.addColorStop(1, this.solid('haze', 'haze-high'));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = c.sun;
    ctx.beginPath();
    ctx.arc(w * 0.72 - cam.x * 3, h * 0.24 + cam.y * 5, Math.min(w, h) * 0.085, 0, 7);
    ctx.fill();
    // Mountains further off move less.
    const ridge = (color: string, base: number, tall: number, wide: number, slow: number, seed: number) => {
      ctx.fillStyle = color;
      const left = cam.x * slow * AFAR;
      const from = Math.floor(left / wide) - 1;
      const y0 = h * base + cam.y * slow * AFAR * 0.5;
      ctx.beginPath();
      ctx.moveTo(-10, h + 10);
      for (let i = from; i <= from + Math.ceil(w / wide) + 3; i++) {
        const px = i * wide - left;
        ctx.lineTo(px, y0 - tall * (0.45 + odd(i * 3 + seed) * 0.55));
        ctx.lineTo(px + wide * (0.4 + odd(i + seed) * 0.25), y0 - tall * odd(i * 5 + seed) * 0.3);
      }
      ctx.lineTo(w + 10, h + 10);
      ctx.fill();
    };
    ridge(this.solid('far', 'far-high'), 0.62, h * 0.42, 230, 0.05, 1);
    ridge(this.solid('mid', 'mid-high'), 0.74, h * 0.34, 170, 0.1, 9);
    ridge(this.solid('near', 'near-high'), 0.9, h * 0.26, 120, 0.18, 23);
  }

  /** One colour down here and another up there. By hand, because a TV's browser may not know `color-mix`. */
  private solid(low: Color, high: Color): string {
    const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [a, b] = [parse(this.c[low]), parse(this.c[high])];
    return `rgb(${a.map((v, i) => Math.round(mix(v, b[i]!, this.cold))).join(' ')})`;
  }

  private stroke(points: readonly P[], width: number, color: string): void {
    const { ctx } = this;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  /** Inked: a line around whatever colour it has. */
  private limb(points: readonly P[], width: number, color: string): void {
    this.stroke(points, width + LINE * 2, this.c.ink);
    this.stroke(points, width, color);
  }
  private shape(points: readonly P[], fill: string, line = LINE): void {
    const { ctx } = this;
    const path = pathOf(points);
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.lineWidth = line;
    ctx.strokeStyle = this.c.ink;
    ctx.stroke(path);
  }
  private ball(x: number, y: number, r: number, fill: string, line = LINE): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!line) return;
    ctx.lineWidth = line;
    ctx.strokeStyle = this.c.ink;
    ctx.stroke();
  }

  /** What is behind him, and can't be touched. It has no ink, so that nobody tries. */
  private behind(): void {
    const { ctx, c } = this;
    const faint = this.solid('near', 'near-high');
    ctx.fillStyle = faint;
    const fir = (x: number, y: number, tall: number) => {
      ctx.fillRect(x - 0.08, y, 0.16, tall * 0.3);
      for (let i = 0; i < 3; i++) {
        const [low, half] = [y + tall * (0.16 + i * 0.24), tall * (0.26 - i * 0.06)];
        ctx.beginPath();
        ctx.moveTo(x - half, low);
        ctx.lineTo(x + half, low);
        ctx.lineTo(x, low + tall * 0.42);
        ctx.fill();
      }
    };
    const { firs = [], trunks = [], lift, mast, balloon, ropes = [] } = this.mountain.scenery;
    for (const [x, y, tall] of firs) fir(x, y, tall);
    for (const [x, y, tall] of trunks) {
      ctx.fillStyle = faint;
      fir(x, y + tall * 0.36, tall * 0.74);
      this.stroke([[x, y], [x, y + tall * 0.47]], 0.3, c['wood-low']);
    }
    if (lift) {
      const [[ax, ay], [bx, by]] = lift.cable;
      const cableAt = (x: number) => ay + ((by - ay) * (x - ax)) / (bx - ax);
      this.stroke(lift.cable, 0.05, c['steel']);
      for (const [x, y] of lift.chairs) {
        this.stroke([[x, cableAt(x)], [x, cableAt(x) - 0.2], [x - 0.62, cableAt(x) - 0.5], [x - 0.62, y]], 0.07, c['steel']);
        this.ball(x, cableAt(x), 0.12, c['steel'], 0);
      }
      this.ball(ax, ay, 0.3, c['steel'], 0);
      this.ball(bx, by, 0.3, c['steel'], 0);
    }
    for (const rope of ropes) this.stroke(rope, 0.05, c['steel']);
    if (mast) {
      const { x, from, y } = mast;
      for (const side of [-0.28, 0.28]) this.stroke([[x + side, from], [x + side * 0.8, y]], 0.07, c['steel']);
      for (let h = from + 1; h < y - 0.6; h += 0.8) this.stroke([[x - 0.27, h], [x + 0.25, h + 0.8], [x - 0.27, h + 0.8]], 0.04, c['steel']);
    }
    if (balloon) {
      const [gx, gy] = balloon.at;
      const sway = calm.matches ? 0 : Math.sin(this.time / 1700) * 0.12;
      const [cx, cy] = [gx + sway, gy + 5.6];
      for (const side of [-1, 1]) this.stroke([[gx + side, gy], [cx + side * 0.35, cy - 1.75]], 0.04, c['steel']);
      this.stroke([[gx, gy - 0.3], balloon.tied], 0.03, c['steel']);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 1.7, 1.9, 0, 0, 7);
      ctx.fillStyle = c.scarf;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 0.7, 1.9, 0, 0, 7);
      ctx.fillStyle = c.light;
      ctx.fill();
    }
  }

  private land(): void {
    const { ctx, c } = this;
    const [w, h] = [this.w / this.scale, this.h / this.scale];
    const seen = this.mountain.pieces.filter((p) => {
      const [x0, y0, x1, y1] = this.paths.get(p)!.box;
      return x1 > this.cam.x - w && x0 < this.cam.x + w && y1 > this.cam.y - h && y0 < this.cam.y + h;
    });
    // All the ink first: what overlaps grows together.
    ctx.lineWidth = LINE * 2;
    ctx.strokeStyle = c.ink;
    for (const p of seen) ctx.stroke(this.paths.get(p)!.path);
    for (const p of seen) {
      const { path, tops, marks } = this.paths.get(p)!;
      ctx.save();
      if (p.look !== 'land') {
        ctx.lineWidth = LINE * 2;
        ctx.strokeStyle = c.ink;
        ctx.stroke(path);
      }
      ctx.fillStyle = c[p.look === 'mast' ? 'steel' : FILL[p.stuff]];
      ctx.fill(path);
      ctx.clip(path);
      const [low, lit, thick] = p.stuff === 'turf' ? (['soil', 'grass', 0.5] as const) : p.stuff === 'rock' ? (['rock-low', 'rock-lit', 0.2] as const) : p.stuff === 'snow' ? (['snow-low', 'snow', 0] as const) : p.stuff === 'ice' ? (['ice-lit', 'ice-lit', 0.22] as const) : (['wood-low', 'wood-lit', p.look === 'hut' ? 0 : 0.14] as const);
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = c[low];
      if (p.look !== 'hut' && p.look !== 'mast') ctx.stroke(marks);
      if (p.look === 'hut') this.planks(this.paths.get(p)!.box, c[low]);
      if (thick) {
        ctx.lineWidth = thick;
        ctx.strokeStyle = c[lit];
        ctx.stroke(tops);
      }
      ctx.restore();
    }
  }

  private planks([x0, y0, x1, y1]: readonly [number, number, number, number], color: string): void {
    for (let y = y0 + 0.4; y < y1; y += 0.42) this.stroke([[x0, y], [x1, y]], 0.04, color);
  }

  /** Small things that make it a place. */
  private around(): void {
    const { c } = this;
    const { flowers = [], needles = [], station, icicles = [], flag, seat } = this.mountain.scenery;
    let n = 0;
    for (const [from, to, y] of flowers)
      for (let x = from + odd(n) * 0.3; x < to; x += 0.34 + odd(++n) * 0.2) {
        const tall = y + 0.2 + odd(n * 3) * 0.14;
        this.stroke([[x, y], [x, tall]], 0.03, c.leaf);
        this.ball(x, tall, 0.055, c[n % 3 ? 'petal' : 'petal-2'], 0);
      }
    for (const { at, to } of needles)
      for (let i = 0; i < 7; i++) {
        const [x, y] = [mix(at[0], to[0], i / 6), mix(at[1], to[1], i / 6)];
        this.stroke([[x, y - 0.1], [x - 0.16, y - 0.42 - odd(i) * 0.14]], 0.07, c[i % 2 ? 'leaf' : 'leaf-low']);
      }
    if (station) {
      // A door, a window with somebody in, and smoke.
      const { x, y, smoke } = station;
      this.shape([[x + 0.45, y], [x + 1.15, y], [x + 1.15, y + 1.35], [x + 0.45, y + 1.35]], c['wood-low'], 0.045);
      this.shape([[x + 2, y + 0.55], [x + 3.1, y + 0.55], [x + 3.1, y + 1.35], [x + 2, y + 1.35]], c.light, 0.045);
      this.stroke([[x + 2.55, y + 0.55], [x + 2.55, y + 1.35]], 0.04, c.ink);
      if (!calm.matches)
        for (let i = 0; i < 4; i++) {
          const t = (this.time / 3600 + i / 4) % 1;
          this.ctx.globalAlpha = 0.5 * (1 - t);
          this.ball(smoke[0] + Math.sin(t * 5 + i) * 0.16 + t * 0.6, smoke[1] + 0.1 + t * 1.8, 0.12 + t * 0.26, c.snow, 0);
          this.ctx.globalAlpha = 1;
        }
    }
    for (let i = 1; i < icicles.length; i++) {
      const [[ax, ay], [bx, by]] = [icicles[i - 1]!, icicles[i]!];
      for (let x = ax; x < bx; x += 0.2) {
        const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
        this.shape([[x - 0.06, y], [x + 0.06, y], [x, y - 0.16 - odd(x * 5) * 0.3]], c['ice-lit'], 0.03);
      }
    }
    // The top: a flag, and somewhere to sit.
    const { y } = this.mountain.top;
    this.limb([[flag, y], [flag, y + 2.3]], 0.05, c['wood-lit']);
    const wave = (d: number) => (calm.matches ? 0 : Math.sin(this.time / 240 - d * 4) * 0.07 * d);
    this.shape([[flag, y + 2.3], [flag - 0.6, y + 2.24 + wave(0.6)], [flag - 1.2, y + 1.95 + wave(1.2)], [flag - 0.6, y + 1.7 + wave(0.6)], [flag, y + 1.65]], c.scarf);
    this.limb([[seat + 0.8, y + 0.05], [seat, y + 0.95]], 0.06, c['wood-lit']);
    this.limb([[seat, y + 0.05], [seat + 0.75, y + 0.62]], 0.06, c['wood-lit']);
    this.limb([[seat + 0.07, y + 0.85], [seat + 0.25, y + 0.42], [seat + 0.67, y + 0.5]], 0.07, c.petal);
  }

  private snowman({ x, y, vx, vy, hx, hy }: Pose, man: Snowman, ms: number): void {
    const { ctx, c } = this;
    const own = this.loose.get(man.key) ?? { scarf: { x: -0.4, y: 0 }, rolled: 0, blink: 1500 };
    this.loose.set(man.key, own);
    const [dx, dy] = [hx - x, hy - y];
    const far = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / far, dy / far];
    const fast = Math.hypot(vx, vy);
    if (Math.abs(vy) < 1) own.rolled -= ((vx * ms) / 1000 / BASE.r) * 0.6;
    const face = dx >= 0 ? 1 : -1;
    const wool = man.colour ?? c.scarf;

    // The scarf hangs behind, and flies when he does.
    const wind = this.cold * 0.35 * Math.sin(this.time / 300 + man.key);
    const want = { x: clamp(-vx * 0.12, -0.6, 0.6) - face * 0.3 + wind, y: clamp(-vy * 0.1, -0.45, 0.7) - 0.3 };
    const k = 1 - Math.exp(-ms / 70);
    const scarf = (own.scarf = { x: mix(own.scarf.x, want.x, k), y: mix(own.scarf.y, want.y, k) });

    this.ball(x, y + BASE.y, BASE.r, c.snow);
    // Some of the meadow stuck to him, so it shows when he slides.
    for (let i = 0; i < 5; i++) {
      const a = own.rolled + i * 1.26 + odd(i);
      this.ball(x + Math.cos(a) * 0.33, y + BASE.y + Math.sin(a) * 0.33, 0.025 + odd(i * 2) * 0.02, c['snow-low'], 0);
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y + BASE.y, BASE.r - LINE / 2, 0, 7);
    ctx.clip();
    this.stroke([[x - 0.42, y + BASE.y - 0.34], [x, y + BASE.y - 0.5], [x + 0.42, y + BASE.y - 0.34]], 0.16, c['snow-low']);
    ctx.restore();
    this.ball(x, y + BASE.y + 0.12, 0.035, c.ink, 0);
    this.ball(x, y + BASE.y - 0.1, 0.035, c.ink, 0);

    // His head leans a little to where he wants to go.
    const [cx, cy] = [x + clamp(ux * 0.05 - vx * 0.006, -0.09, 0.09), y + TOP.y];
    const neck: P = [cx - face * 0.12, y + 0.16];
    this.limb([neck, [neck[0] + scarf.x * 0.55, neck[1] + scarf.y * 0.4], [neck[0] + scarf.x, neck[1] + scarf.y]], 0.11, man.colour ?? c['scarf-low']);
    this.ball(cx, cy, TOP.r + 0.02, c.snow);
    this.limb([[cx - 0.2, y + 0.17], [cx, y + 0.13], [cx + 0.2, y + 0.17]], 0.1, wool);
    // A bucket for a hat.
    const tip = -clamp(vx * 0.02, -0.2, 0.2) + 0.12 * -face;
    const hat = (a: number, b: number): P => [cx + a * Math.cos(tip) - b * Math.sin(tip), cy + 0.17 + a * Math.sin(tip) + b * Math.cos(tip)];
    this.shape([hat(-0.21, 0), hat(0.21, 0), hat(0.15, 0.3), hat(-0.15, 0.3)], man.colour ?? c.bucket);
    this.stroke([hat(-0.19, 0.1), hat(0.19, 0.1)], 0.035, c.ink);

    // A face, that knows what is coming.
    const scared = vy < -7;
    own.blink = own.blink <= -120 ? 1800 + Math.random() * 3000 : own.blink - ms;
    const [ex, ey] = [cx + ux * 0.05 + face * 0.05, cy + 0.03 + uy * 0.03];
    for (const side of [-0.085, 0.085]) {
      if (scared) {
        this.ball(ex + side, ey, 0.062, c.snow, 0.03);
        this.ball(ex + side, ey - 0.015, 0.024, c.ink, 0);
      } else if (own.blink < 0) this.stroke([[ex + side - 0.03, ey], [ex + side + 0.03, ey]], 0.025, c.ink);
      else this.ball(ex + side, ey, 0.036, c.ink, 0);
    }
    const nose: P = [ex + face * 0.02, ey - 0.075];
    this.shape([[nose[0], nose[1] + 0.045], [nose[0] + face * 0.24, nose[1] - 0.01 + uy * 0.04], [nose[0], nose[1] - 0.045]], c.carrot, 0.03);
    if (scared) this.ball(ex, ey - 0.17, 0.045, c.ink, 0);

    // The hammer goes through his hands, so its handle comes out behind when the head is close.
    const long = REACH * 0.94;
    const end: P = [hx - ux * long, hy - uy * long];
    this.limb([end, [hx, hy]], 0.075, c.wood);
    const grip = (d: number): P => [x + ux * d, y + uy * d];
    const reach = Math.min(0.62, Math.max(0.16, far * 0.32));
    for (const [side, d] of [[-1, reach * 0.35], [1, reach]] as const) {
      const [gx, gy] = grip(d);
      const from: P = [x + side * face * 0.17, y - 0.06];
      this.stroke([from, [(from[0] + gx) / 2, (from[1] + gy) / 2 - 0.09], [gx, gy]], 0.075, c['wood-low']);
      this.ball(gx, gy, 0.07, c['wood-low'], 0.03);
    }
    // Its head is a block on one side and a pick on the other. The pick points the way he faces down.
    const p = -face;
    const on = (a: number, b: number): P => [hx + ux * a - uy * b * p, hy + uy * a + ux * b * p];
    this.shape([on(-0.1, -0.2), on(-0.12, 0.1), on(-0.04, 0.27), on(0.03, 0.1), on(0.1, 0.06), on(0.1, -0.2)], c.steel);
    this.stroke([on(0.055, -0.15), on(0.055, 0.02)], 0.035, c['steel-lit']);

    // It is much too warm down here.
    if (y < this.mountain.snowLine - 5 && fast < 3 && !calm.matches && Math.random() < ms / 900) {
      this.bits.push({ x: x + (Math.random() - 0.5) * 0.6, y: y - 0.1, vx: 0, vy: 0, r: 0.045, color: c['ice-lit'], left: 500, life: 500 });
    }
  }

  private flying(ms: number): void {
    const { ctx } = this;
    const dt = ms / 1000;
    this.bits = this.bits.filter((b) => (b.left -= ms) > 0);
    for (const b of this.bits) {
      b.vy -= 9 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      ctx.globalAlpha = Math.min(1, (b.left / b.life) * 2);
      this.ball(b.x, b.y, b.r, b.color, 0);
    }
    ctx.globalAlpha = 1;
  }

  /** Where the hand is, and as far as the arm goes. */
  private hand(x: number, y: number, aim: Aim): void {
    const { ctx, c } = this;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.setLineDash([0.08, 0.16]);
    ctx.arc(x, y, REACH, 0, 7);
    ctx.lineWidth = 0.03;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x + aim.x, y + aim.y, 0.12, 0, 7);
    ctx.lineWidth = 0.045;
    ctx.strokeStyle = c.scarf;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** It snows up there. */
  private flakes(): void {
    const { ctx, w, h, c, cam, scale } = this;
    const many = Math.round(clamp((cam.y - this.mountain.snowLine + 3) / 10, 0, 1) * Math.min(90, (w * h) / 6000));
    if (!many) return;
    ctx.fillStyle = c.snow;
    ctx.globalAlpha = 0.85;
    const t = calm.matches ? 0 : this.time;
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    ctx.beginPath();
    for (let i = 0; i < many; i++) {
      const near = 0.5 + odd(i) * 0.9;
      const x = wrap(odd(i * 7) * w + t * 0.02 * near + Math.sin(t / 900 + i) * 12 - cam.x * scale * near * 0.7, w + 20) - 10;
      const y = wrap(odd(i * 13) * h + t * 0.045 * near + cam.y * scale * near * 0.7, h + 20) - 10;
      ctx.moveTo(x + 2 * near, y);
      ctx.arc(x, y, 2 * near, 0, 7);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Names, over their heads, and over each other where people stand together. */
  private tags(men: readonly Snowman[], now: readonly Pose[]): void {
    const { ctx, w, h } = this;
    const size = clamp(h / 46, 12, 26);
    ctx.font = `650 ${size}px ${this.font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const taken: { x: number; y: number; wide: number }[] = [];
    men.forEach((man, i) => {
      if (!man.name) return;
      const [x, foot] = this.look(now[i]!.x, now[i]!.y - STANDING);
      if (x < -60 || x > w + 60 || foot < -40 || foot > h + 200) return;
      const wide = ctx.measureText(man.name).width + size;
      const tall = size * 1.45;
      let y = foot - 1.95 * this.scale - tall / 2;
      while (taken.some((t) => Math.abs(t.x - x) < (t.wide + wide) / 2 && Math.abs(t.y - y) < tall)) y -= 2;
      taken.push({ x, y, wide });
      ctx.beginPath();
      ctx.roundRect(x - wide / 2, y - tall / 2, wide, tall, tall / 2);
      ctx.fillStyle = this.c.ink;
      ctx.fill();
      ctx.fillStyle = man.colour ?? this.c.snow;
      ctx.fillText(man.name, x, y + size * 0.06);
    });
  }
}
