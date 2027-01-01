/** Draws the fight on a canvas. Reads states, never changes them; what it remembers is only for looks. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { BODY, HANG, liveHits, shieldSize, type Fight, type Fighter } from './fight.ts';
import { moveOf, paneAt, PANE, SHOTS, TORCH, WINCH } from './moves.ts';
import { blend, joints, poseOf, streakOf, type Joints, type Pose } from './rig.ts';
import { clamp, mix, MOST, type FightEvent, type Player } from './rules.ts';
import { isUp, spotOf, TARGET_SIZE, TARGETS } from './targets.ts';
import { centreOf, DEPTH, heightOf, siteFor, SLAB, STAGE_IDS, topOf, type Site, type StageId } from './site.ts';

type P = readonly [x: number, y: number];

const COLORS = ['sky', 'haze', 'sun', 'far', 'mid', 'near', 'glass', 'concrete', 'concrete-low', 'steel', 'steel-low', 'timber', 'timber-low', 'warn', 'rope', 'ink', 'denim', 'denim-low', 'boot', 'glove', 'hat', 'band', 'metal', 'skin-1', 'skin-2', 'skin-3', 'skin-4', 'sack', 'sack-low', 'patch', 'spark', 'dust', 'suit', 'suit-low', 'mask', 'pane', 'laser', 'flame'] as const;
type Colors = Record<(typeof COLORS)[number], string>;

/** A short-lived something: dust, sparks, sand. Its life is in milliseconds. */
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  full: number;
  fall: number;
}
interface Flash {
  kind: 'hit' | 'ring' | 'weld' | 'beam' | 'shine' | 'pane';
  x: number;
  y: number;
  angle: number;
  power: number;
  color: string;
  life: number;
  full: number;
}

export interface Frame {
  /** The tick before, and this one. */
  from: Fight;
  to: Fight;
  /** How far from the one to the other. */
  part: number;
  /** Since the last frame. */
  ms: number;
  /** What to write over each head, in a crowd. */
  tags: readonly string[];
  /** Shows where hits land, and where bodies are. */
  boxes: boolean;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** The least of the site that is ever shown, in units. */
const CLOSEST = 198;
const HEAD = 2.6;
const MARGIN = { x: 44, up: 40, down: 30 };
/** In a crowd, the picture follows people this far past the slab. From there on, an arrow does. */
const STRAY = { side: 58, up: 60, down: -56 };
/** Skins to go round, by player. */
const SKINS = ['skin-1', 'skin-2', 'skin-3', 'skin-4'] as const;

export class SiteView {
  private readonly canvas: HTMLCanvasElement;
  protected readonly ctx: CanvasRenderingContext2D;
  /** Every stage has its own hour of the day. */
  private readonly hours: Record<StageId, Colors>;
  private stage: StageId = 'slab';
  protected c: Colors;
  protected readonly players: readonly string[];
  protected w = 0;
  protected h = 0;
  private ratio = 1;
  private readonly sharp = new Sharpness();
  /** Pixels at the bottom under somebody's thumbs, or under the cards of a crowd. */
  floor = 0;
  /** Shows this much more of the site, where thumbs cover its sides. */
  room = 1;
  private edge = siteFor(2).edge;
  protected cam = { x: 0, y: 26, wide: 230 };
  protected scale = 1;
  protected shake = 0;
  private layers: HTMLCanvasElement[] = [];
  private bits: Bit[] = [];
  protected flashes: Flash[] = [];
  private readonly poses: (Pose | null)[] = Array.from({ length: MOST }, () => null);
  /** How far each is drawn from where they are, after history was rewritten. It fades. */
  private readonly off: P[] = Array.from({ length: MOST }, () => [0, 0]);
  private squash = 0;
  private sackTurn = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    const css = getComputedStyle(canvas);
    this.hours = Object.fromEntries(
      STAGE_IDS.map((stage) => {
        canvas.dataset.stage = stage;
        return [stage, Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--to-${n}`).trim()]))];
      }),
    ) as Record<StageId, Colors>;
    this.c = this.hours[this.stage];
    canvas.dataset.stage = this.stage;
    this.players = Array.from({ length: MOST }, (_, p) => css.getPropertyValue(`--player-${p + 1}`).trim());
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    this.ratio = this.sharp.ratio();
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    // On a page that isn't shown yet.
    if (!this.w || !this.h) return;
    this.canvas.width = Math.max(1, Math.round(this.w * this.ratio));
    this.canvas.height = Math.max(1, Math.round(this.h * this.ratio));
    this.layers = this.paintCity();
  }

  /** A late input has changed where somebody is. Slide them there instead of jumping. */
  corrected(before: Fight, after: Fight): void {
    after.fighters.forEach((b, p) => {
      const a = before.fighters[p] ?? b;
      const [dx, dy] = [this.off[p]![0] + a.x - b.x, this.off[p]![1] + a.y - b.y];
      this.off[p] = Math.hypot(dx, dy) < 40 ? [dx, dy] : [0, 0];
    });
  }

  // ---------- What just happened ----------

  happened(e: FightEvent): void {
    const color = this.players[e.player]!;
    if (e.kind === 'hit') {
      const life = 160 + e.power * 260;
      this.flashes.push({ kind: 'hit', x: e.x, y: e.y, angle: e.angle, power: e.power, color, life, full: life });
      if (e.power > 0.45) this.flashes.push({ kind: 'ring', x: e.x, y: e.y, angle: 0, power: e.power, color: this.c.spark, life: 340, full: 340 });
      this.shake = Math.max(this.shake, e.power * 9);
      this.squash = Math.max(this.squash, 0.2 + e.power * 0.5);
    }
    if (e.kind === 'target') {
      this.flashes.push({ kind: 'ring', x: e.x, y: e.y, angle: 0, power: 0.5, color: this.c.hat, life: 260, full: 260 });
      for (let i = 0; i < 12; i++) this.puff(e.x, e.y, Math.cos(i * 0.52) * (20 + Math.random() * 40), Math.sin(i * 0.52) * 40 + 20, 0.8 + Math.random() * 1.2, i % 2 ? this.c.hat : this.players[0]!, 500, 160);
    }
    if (e.kind === 'guard') this.flashes.push({ kind: 'ring', x: e.x, y: e.y, angle: 0, power: 0.25 + e.power * 0.3, color, life: 200, full: 200 });
    if (e.kind === 'weld') this.flashes.push({ kind: 'weld', x: e.x, y: e.y + 8, angle: Math.random() * 6, power: 1, color, life: 190, full: 190 });
    if (e.kind === 'shine') this.flashes.push({ kind: 'pane', x: e.x, y: e.y + 8, angle: 0, power: 1, color, life: 210, full: 210 });
    if (e.kind === 'mirror') this.flashes.push({ kind: 'pane', x: e.x, y: e.y, angle: 0, power: 0.6, color: this.c.spark, life: 260, full: 260 });
    if (e.kind === 'flare') this.flashes.push({ kind: 'ring', x: e.x, y: e.y + 8, angle: 0, power: 0.3 + e.power * 0.5, color: this.c.flame, life: 260, full: 260 });
    if (e.kind === 'swap') this.flashes.push({ kind: 'ring', x: e.x, y: e.y, angle: 0, power: 0.7, color, life: 260, full: 260 });
    if (e.kind === 'wall') for (let i = 0; i < 7; i++) this.puff(e.x, e.y + 2 + i * 1.6, Math.cos(e.angle) * -6, 4 - Math.random() * 14, 1.2 + Math.random() * 1.4, this.c.dust, 320, 0);
    if (e.kind === 'clean' || e.kind === 'tech') this.flashes.push({ kind: 'shine', x: e.x, y: e.y, angle: 0, power: 1, color: this.c.hat, life: 220, full: 220 });
    if (e.kind === 'break') {
      this.flashes.push({ kind: 'ring', x: e.x, y: e.y + 8, angle: 0, power: 1.2, color, life: 450, full: 450 });
      this.shake = 8;
    }
    if (e.kind === 'out') {
      this.flashes.push({ kind: 'beam', x: clamp(e.x, -this.edge.side, this.edge.side), y: clamp(e.y, this.edge.bottom, this.edge.top), angle: e.angle, power: 1, color, life: 750, full: 750 });
      this.shake = 16;
    }
    const puffs = e.kind === 'land' || e.kind === 'clean' ? 3 + e.power * 7 : e.kind === 'jump' ? 5 : 0;
    for (let i = 0; i < puffs; i++) {
      const side = i % 2 ? 1 : -1;
      this.puff(e.x + side * 2, e.y + 0.5, side * (6 + Math.random() * 16), 2 + Math.random() * 7, 1.2 + Math.random() * 1.6, this.c.dust, 260 + Math.random() * 220, 0);
    }
  }

  protected puff(x: number, y: number, vx: number, vy: number, size: number, color: string, life: number, fall: number): void {
    if (this.bits.length < 160) this.bits.push({ x, y, vx, vy, size, color, life, full: life, fall });
  }

  // ---------- A frame ----------

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.resize();
    const { ctx } = this;
    if (!this.layers.length) return;
    const time = mix(f.from.tick, f.to.tick, f.part);
    this.edge = f.to.site.edge;
    if (this.stage !== f.to.site.stage) {
      this.stage = f.to.site.stage;
      this.canvas.dataset.stage = this.stage;
      this.c = this.hours[this.stage];
      this.layers = this.paintCity();
    }
    const spots = f.to.fighters.map((b, p): P => {
      const a = f.from.fighters[p] ?? b;
      const same = Math.hypot(a.x - b.x, a.y - b.y) < 12;
      const fade = Math.exp(-f.ms / 45);
      const off: P = [this.off[p]![0] * fade, this.off[p]![1] * fade];
      this.off[p] = off;
      return [(same ? mix(a.x, b.x, f.part) : b.x) + off[0], (same ? mix(a.y, b.y, f.part) : b.y) + off[1]];
    });
    this.look(f, spots);

    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.city();
    const jolt = calm.matches ? 0 : this.shake;
    this.shake *= Math.exp(-f.ms / 70);
    const mid = (this.h - this.floor) / 2;
    const s = this.scale * this.ratio;
    ctx.setTransform(s, 0, 0, -s, (this.w / 2 - this.cam.x * this.scale + (Math.random() - 0.5) * jolt) * this.ratio, (mid + this.cam.y * this.scale + (Math.random() - 0.5) * jolt) * this.ratio);
    ctx.lineCap = ctx.lineJoin = 'round';

    this.site(f.to.site, time);
    this.dust(f.ms);
    // Whoever is swinging is in front.
    const front = (p: Player) => ({ held: 0, move: 2 } as Partial<Record<string, number>>)[f.to.fighters[p]!.act] ?? 1;
    const order = spots.map((_, p) => p).sort((a, b) => front(a) - front(b));
    for (const p of order) this.fighter(p, f, spots[p]!, time);
    this.targets(f);
    this.shots(f, time);
    this.effects(f.ms);
    if (f.boxes) this.boxes(f.to);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    f.tags.forEach((tag, p) => this.tag(tag, p, f.to.fighters[p], spots[p], mid));
    f.to.fighters.forEach((s, p) => this.outOfSight(p, s, spots[p]!, mid));
    this.targetsOutOfSight(f.to, mid);
  }

  /** Keeps everybody in the picture, without showing much of what is past the edge. */
  protected look(f: Frame, spots: readonly P[]): void {
    const { edge, floors } = f.to.site;
    const { half } = floors[SLAB]!;
    const aspect = this.w / Math.max(1, this.h - this.floor);
    const top = topOf(f.to.site) + STRAY.up;
    const seen = (f.to.phase === 'idle' ? [] : spots.filter((_, p) => f.to.fighters[p]!.act !== 'out')).map(([x, y]): P => (spots.length > 2 ? [clamp(x, -half - STRAY.side, half + STRAY.side), clamp(y, STRAY.down, top)] : [x, y]));
    // Wherever they are, the middle of the slab stays part of the picture.
    const xs = [...seen.map(([x]) => x), seen.length ? clamp(seen.reduce((sum, [x]) => sum + x, 0) / Math.max(2, seen.length), -30, 30) : 0];
    const ys = [...seen.map(([, y]) => y), 4];
    const left = Math.max(-edge.side + 6, Math.min(...xs) - MARGIN.x);
    const right = Math.min(edge.side - 6, Math.max(...xs) + MARGIN.x);
    const low = Math.max(edge.bottom + 20, Math.min(...ys) - MARGIN.down);
    const high = Math.min(edge.top + 6, Math.max(...ys, seen.length ? 0 : 60) + MARGIN.up);
    const wide = Math.min(this.room * Math.max(right - left, (high - low) * aspect, Math.min(CLOSEST, 116 * aspect), seen.length ? 0 : half * 2 + 54), edge.side * 2 - 12);
    const k = 1 - Math.exp(-f.ms / (f.to.phase === 'idle' ? 600 : 170));
    this.cam = { x: mix(this.cam.x, (left + right) / 2, k), y: mix(this.cam.y, (low + high) / 2, k), wide: mix(this.cam.wide, wide, k) };
    this.scale = this.w / this.cam.wide;
  }

  // ---------- The place ----------

  /** The city never changes, so each layer is painted once and slid along. */
  private paintCity(): HTMLCanvasElement[] {
    const { w, h, c } = this;
    // Another part of town for each.
    let seed = 7 + STAGE_IDS.indexOf(this.stage) * 1000;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const layer = (paint: (g: CanvasRenderingContext2D, wide: number) => void) => {
      const el = document.createElement('canvas');
      const wide = Math.ceil(w * 1.25);
      el.width = Math.max(1, Math.round(wide * this.ratio));
      el.height = Math.max(1, Math.round(h * 1.15 * this.ratio));
      const g = el.getContext('2d')!;
      g.scale(this.ratio, this.ratio);
      paint(g, wide);
      return el;
    };
    const crane = (g: CanvasRenderingContext2D, x: number, y: number, size: number, way: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = Math.max(1.5, size * 0.028);
      g.beginPath();
      g.moveTo(x, h * 1.15);
      g.lineTo(x, y - size * 0.16);
      g.lineTo(x + way * size, y);
      g.moveTo(x - way * size * 0.34, y);
      g.lineTo(x + way * size, y);
      g.moveTo(x, y - size * 0.16);
      g.lineTo(x - way * size * 0.34, y);
      g.moveTo(x + way * size * 0.72, y);
      g.lineTo(x + way * size * 0.72, y + size * 0.3);
      g.stroke();
      g.fillStyle = color;
      g.fillRect(x - way * size * 0.34 - size * 0.05, y, size * 0.1, size * 0.11);
    };
    const blocks = (g: CanvasRenderingContext2D, wide: number, color: string, top: number, spread: number, least: number, most: number, lit: number) => {
      for (let x = -20; x < wide; ) {
        const width = least + random() * (most - least);
        const y = h * (top + random() * spread);
        g.fillStyle = color;
        g.fillRect(x, y, width + 1, h * 1.15 - y);
        if (random() < 0.35) g.fillRect(x + width * 0.3, y - h * 0.03, width * 0.25, h * 0.04);
        if (lit) {
          g.fillStyle = c.glass;
          g.globalAlpha = lit;
          const step = Math.max(9, width / 6);
          for (let wy = y + step; wy < h * 1.15; wy += step * 1.5) for (let wx = x + step * 0.7; wx < x + width - step * 0.7; wx += step) if (random() < 0.7) g.fillRect(wx, wy, step * 0.45, step * 0.75);
          g.globalAlpha = 1;
        }
        x += width + (random() < 0.3 ? random() * most * 0.5 : 0);
      }
    };
    return [
      layer((g, wide) => {
        const air = g.createLinearGradient(0, 0, 0, h);
        air.addColorStop(0, c.sky);
        air.addColorStop(0.75, c.haze);
        g.fillStyle = air;
        g.fillRect(0, 0, wide, h * 1.15);
        g.fillStyle = c.sun;
        g.beginPath();
        g.arc(wide * 0.68, h * 0.27, h * 0.075, 0, 7);
        g.fill();
        blocks(g, wide, c.far, 0.52, 0.2, w * 0.02, w * 0.06, 0);
        crane(g, wide * 0.17, h * 0.4, h * 0.24, 1, c.far);
      }),
      layer((g, wide) => {
        blocks(g, wide, c.mid, 0.64, 0.2, w * 0.04, w * 0.09, 0.35);
        crane(g, wide * 0.82, h * 0.44, h * 0.34, -1, c.mid);
      }),
      layer((g, wide) => blocks(g, wide, c.near, 0.84, 0.16, w * 0.06, w * 0.13, 0.4)),
    ];
  }

  /** How much of the picture the city goes down by, at most, for somebody high up. */
  protected sink = 0.12;

  private city(): void {
    const { ctx, w, h, cam } = this;
    this.layers.forEach((layer, i) => {
      const depth = [0.02, 0.05, 0.1][i]!;
      const x = -w * 0.125 - clamp(cam.x * depth * 4, -w * 0.12, w * 0.12);
      // The sky has nothing behind it, so that one never leaves the top.
      const y = Math.min(i ? h : 0, clamp((cam.y - 26) * depth * 5, -h * 0.02, h * this.sink) - h * 0.02);
      ctx.drawImage(layer, x, y, w * 1.25, h * 1.15);
    });
  }

  protected site(site: Site, time: number): void {
    const { ctx, c } = this;
    const line = (x0: number, y0: number, x1: number, y1: number, color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    };
    const box = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };
    const { half } = site.floors[SLAB]!;
    const above = site.floors.map((floor, i) => ({ ...floor, x: centreOf(site, i, time), y: heightOf(site, i, time) })).slice(1);
    const planks = above.filter((floor) => !floor.sway && !floor.rise);
    const lifts = above.filter((floor) => floor.rise);
    const beams = above.filter((floor) => floor.sway);

    // What it all hangs from.
    for (const side of [-1, 1]) line(side * (half - 5), 0, side * (half - 44), 300, c.rope, 0.6);
    for (const { x, y, half: r } of planks) {
      line(x - r + 3, y, x, y + 18, c.rope, 0.45);
      line(x + r - 3, y, x, y + 18, c.rope, 0.45);
      line(x, y + 18, x * 0.92, 300, c.rope, 0.6);
    }
    for (const { x, y, half: r } of beams) {
      line(x - r + 4, y, x, y + 14, c.rope, 0.45);
      line(x + r - 4, y, x, y + 14, c.rope, 0.45);
      line(x, y + 14, x, 300, c.rope, 0.7);
      box(x - 1.6, y + 13, 3.2, 3.4, c.warn);
    }

    // Lifts run between two rails.
    for (const { x, y, half: r } of lifts) {
      for (const side of [-1, 1]) line(x + side * (r - 5), 0, x + side * (r - 5), 300, c.rope, 0.8);
      for (let rung = 8; rung < 200; rung += 12) line(x - r + 5, rung, x + r - 5, rung, c.rope, 0.35);
      line(x, y, x, 300, c.warn, 0.6);
    }

    // The slab: concrete on two girders, with a warning on each edge where hands can hold on.
    ctx.lineWidth = 1;
    ctx.strokeStyle = c.ink;
    ctx.beginPath();
    ctx.rect(-half, -5.4, half * 2, 5.4);
    ctx.rect(-half + 5, -DEPTH, half * 2 - 10, DEPTH - 5.4);
    ctx.stroke();
    box(-half + 5, -DEPTH, half * 2 - 10, DEPTH - 5.4, c.steel);
    box(-half + 5, -DEPTH + 1.6, half * 2 - 10, 4.6, c['steel-low']);
    for (let x = -half + 13; x < half - 8; x += 13.5) box(x - 0.7, -DEPTH, 1.4, DEPTH - 5.4, c.steel);
    box(-half, -5.4, half * 2, 5.4, c['concrete-low']);
    box(-half, -1.7, half * 2, 1.7, c.concrete);
    for (let x = -34 * Math.floor((half - 20) / 34); x < half - 20; x += 34) box(x - 0.2, -5.4, 0.4, 3.7, c.steel);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-half, -5.4, 9, 3.7);
    ctx.rect(half - 9, -5.4, 9, 3.7);
    ctx.clip();
    box(-half, -5.4, half * 2, 3.7, c.warn);
    for (let x = -half - 6; x < half + 8; x += 4.4) if (Math.abs(x) > half - 16) line(x, -6.4, x + 5, -0.6, c.ink, 1.5);
    ctx.restore();

    // The planks, and the beam that slides.
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1;
    for (const { x, y, half: r } of planks) {
      ctx.strokeRect(x - r, y - 2.2, r * 2, 2.2);
      box(x - r, y - 2.2, r * 2, 2.2, c['timber-low']);
      box(x - r, y - 1.1, r * 2, 1.1, c.timber);
      for (const at of [4 - r, r - 4]) box(x + at - 0.5, y - 2.2, 1, 2.2, c.ink);
    }
    for (const { x, y, half: r } of lifts) {
      ctx.strokeRect(x - r, y - 3.6, r * 2, 3.6);
      box(x - r, y - 3.6, r * 2, 3.6, c.warn);
      box(x - r, y - 1.1, r * 2, 1.1, c.metal);
      for (let at = -r + 3; at < r - 2; at += 5) line(x + at, y - 3, x + at + 1.6, y - 1.7, c.ink, 1.1);
    }
    for (const { x, y, half: r } of beams) {
      ctx.strokeRect(x - r, y - 3.4, r * 2, 3.4);
      box(x - r, y - 3.4, r * 2, 3.4, c.steel);
      box(x - r, y - 2.6, r * 2, 1.7, c['steel-low']);
    }
  }

  // ---------- Who is on it ----------

  private fighter(p: Player, f: Frame, [x, y]: P, time: number): void {
    const { ctx } = this;
    const s = f.to.fighters[p]!;
    if (s.act === 'out') {
      this.poses[p] = null;
      return;
    }
    const tremble = s.freeze && s.launch ? Math.sin(time * 3.1) * 0.7 : 0;
    const speed = Math.hypot(s.kx, s.ky);
    if (speed > 1.5 && Math.random() < f.ms / 22) this.puff(x, y + 8, 0, 0, 1.4 + speed * 0.5, s.kind === 'sandbag' ? this.c.sack : this.c.dust, 340, 0);
    if (s.act === 'ride') this.hook(x, y);
    if (s.act === 'move' && s.move === 'slip') this.smear(p, s, x, y);
    if (s.act === 'move' && s.move === 'torch' && s.t < TORCH.until + 3) this.flames(s, x, y, f.ms);
    ctx.save();
    // Nothing can hit them right now.
    if (s.safe > 2) ctx.globalAlpha = 0.62 + 0.3 * Math.sin(time * 0.9);
    if (s.kind === 'sandbag') this.sandbag(s, x + tremble, y, f.ms, speed);
    else this.rigger(p, s, f.to.site, x + tremble, y, time, f.ms);
    ctx.restore();
    if (s.act === 'move' && s.move === 'shine') this.mirror(p, s, x, y, time);
    if (s.act === 'shield') this.bubble(p, s, x, y);
    if (s.act === 'dazed') this.stars(x, y + 19, time);
  }

  private hook(x: number, y: number): void {
    const { ctx, c } = this;
    ctx.strokeStyle = c.rope;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y + 18);
    ctx.lineTo(x, 400);
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x, y + 18);
    ctx.lineTo(x + 6, y);
    ctx.stroke();
    ctx.fillStyle = c.warn;
    ctx.fillRect(x - 7, y - 1.6, 14, 1.6);
  }

  private bubble(p: Player, s: Fighter, x: number, y: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y + 7.5, shieldSize(s), 0, 7);
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = this.players[p]!;
    ctx.fill();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = s.wait > 0 ? this.c.hat : this.players[p]!;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private stars(x: number, y: number, time: number): void {
    const { ctx } = this;
    ctx.fillStyle = this.c.warn;
    for (let i = 0; i < 3; i++) {
      const a = time / 9 + (i * 2 * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 1.4, 0.8, 0, 7);
      ctx.fill();
    }
  }

  protected limb(points: readonly P[], width: number, color: string): void {
    const { ctx } = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }

  /** Where somebody has just been, all at once. */
  private smear(p: Player, s: Fighter, x: number, y: number): void {
    const [from, to] = moveOf(s.kind, 'slip').push!;
    if (s.t < from || s.t > to + 8) return;
    const { ctx } = this;
    const long = Math.min(s.t - from + 1, to - from + 1) * 11 * clamp((to + 9 - s.t) / 8);
    for (const [up, wide, color, solid] of [[3, 1.6, this.c.pane, 0.5], [6.5, 3.4, this.players[p]!, 0.6], [9.5, 2.4, this.c.pane, 0.75], [12.5, 1.2, this.players[p]!, 0.5]] as const) {
      ctx.globalAlpha = solid;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y + up - wide / 2);
      ctx.lineTo(x - s.face * long, y + up);
      ctx.lineTo(x, y + up + wide / 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private flames(s: Fighter, x: number, y: number, ms: number): void {
    const { ctx, c } = this;
    const flying = s.t >= TORCH.at;
    const way = flying ? Math.atan2(s.aim.y, s.aim.x) : Math.PI / 2;
    const size = flying ? 1 : 0.35 + (0.5 * s.t) / TORCH.at;
    ctx.save();
    ctx.translate(x, y + 8);
    ctx.rotate(way);
    for (const [big, color] of [[1, c.flame], [0.68, c.spark], [0.36, c.hat]] as const) {
      const flicker = 1 + Math.sin(s.t * 2.3 + big * 9) * 0.12;
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-(flying ? 27 : 9) * big * size * flicker, 0);
      ctx.quadraticCurveTo(-4 * big, -10 * big * size, 9 * big * size, -5 * big * size);
      ctx.quadraticCurveTo(15 * big * size * flicker, 0, 9 * big * size, 5 * big * size);
      ctx.quadraticCurveTo(-4 * big, 10 * big * size, -(flying ? 27 : 9) * big * size * flicker, 0);
      ctx.fill();
    }
    ctx.restore();
    if (Math.random() < ms / 20) this.puff(x - Math.cos(way) * 8 * size, y + 8 - Math.sin(way) * 8 * size, (Math.random() - 0.5) * 30, 10 + Math.random() * 20, 0.8 + Math.random() * 1.4, Math.random() < 0.5 ? c.flame : c.spark, 320, -40);
  }

  /** The mirror on its way out or back: a square of glass on edge, with a sucker in the middle to kick it by. */
  private mirror(p: Player, s: Fighter, x: number, y: number, time: number): void {
    const ahead = paneAt(s.t);
    if (ahead === null) return;
    const { ctx, c } = this;
    const at = x + s.face * ahead;
    ctx.globalAlpha = 0.45;
    this.limb([[at - s.face * 9, y + PANE.y], [at, y + PANE.y]], 2.4, c.pane);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(at, y + PANE.y);
    ctx.rotate(-s.face * time * 0.32);
    const square = (r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) ctx.lineTo(Math.cos((i * Math.PI) / 2) * r, Math.sin((i * Math.PI) / 2) * r);
      ctx.fill();
    };
    square(6.9, c.ink);
    square(6, this.players[p]!);
    square(4.9, c.pane);
    ctx.globalAlpha = 0.85;
    this.limb([[-1.8, 0.8], [0.8, -1.8]], 0.7, c.hat);
    this.limb([[-0.6, 2.2], [2.2, -0.6]], 0.45, c.hat);
    ctx.globalAlpha = 1;
    this.dot([0, 0], 1.25, c.ink);
    ctx.restore();
  }

  private rigger(p: Player, s: Fighter, site: Site, x: number, y: number, time: number, ms: number): void {
    const { ctx, c } = this;
    const target = poseOf(s, time);
    const before = this.poses[p] ?? null;
    // Moves are quick on purpose. Everything else takes a moment to change into.
    const k = s.freeze ? 1 : 1 - Math.exp(-ms / (s.act === 'move' || s.act === 'dash' || s.act === 'run' ? 6 : 34));
    const pose = before ? { ...blend(before, target, k), spin: target.spin } : target;
    this.poses[p] = pose;
    const j = joints(pose, x, y, s.face);
    this.streak(s, x, y, time);
    if (s.act === 'move' && s.move === 'winch' && s.t >= WINCH.at && s.t < WINCH.until + 4) this.cable(s, j, site);

    const jacket = this.players[p]!;
    // The Glazier is slighter, in one dark suit under a waistcoat, and carries a squeegee.
    const slim = s.kind === 'glazier';
    const wide = slim ? 3.7 : 4.4;
    const [near1, far1, sleeve] = slim ? [c.suit, c['suit-low'], c.suit] : [c.denim, c['denim-low'], jacket];
    const hold = (color: string, extra: number) => (slim ? this.squeegee(j.tool, color, extra) : this.spanner(j.tool, color, extra));
    const [front, back] = j.arms;
    const [near, far] = j.legs;
    const shoulder: P = [mix(j.hip[0], j.neck[0], 0.86), mix(j.hip[1], j.neck[1], 0.86)];
    const body: P[] = [j.hip, [mix(j.hip[0], j.neck[0], 0.8), mix(j.hip[1], j.neck[1], 0.8)]];
    const boot = (leg: readonly [P, P]): P[] => {
      const [knee, foot] = leg;
      // Flat on the ground, or square to the shin.
      const flat = pose.spin === 0 && foot[1] - y < 1.6;
      const [dx, dy] = flat ? [s.face, 0] : [(-(foot[1] - knee[1]) / 3.7) * s.face, ((foot[0] - knee[0]) / 3.7) * s.face];
      return [foot, [foot[0] + dx * 1.5, foot[1] + dy * 1.5]];
    };

    // The outline of all of it first, so it reads as one shape against anything.
    const ink = 1.1;
    this.limb([j.hip, ...far], 2.1 + ink, c.ink);
    this.limb([j.hip, ...near], 2.3 + ink, c.ink);
    this.limb(boot(far), 2.2 + ink, c.ink);
    this.limb(boot(near), 2.3 + ink, c.ink);
    this.limb([shoulder, ...back], 1.9 + ink, c.ink);
    this.limb(body, wide + ink, c.ink);
    hold(c.ink, ink);
    this.limb([shoulder, ...front], 2 + ink, c.ink);
    ctx.fillStyle = c.ink;
    ctx.beginPath();
    ctx.arc(...j.head, HEAD + ink / 2, 0, 7);
    ctx.fill();

    this.limb([shoulder, ...back], 1.9, sleeve);
    this.limb([shoulder, ...back], 1.9, 'rgb(0 0 0 / 0.28)');
    this.dot(back[1], 1.15, c.glove);
    if (s.act === 'move' && (s.move === 'rivet' || s.move === 'laser')) this.gun(back[1], s.face);
    this.limb([j.hip, ...far], 2.1, far1);
    this.limb(boot(far), 2.2, c.boot);
    this.limb([j.hip, ...near], 2.3, near1);
    this.limb(boot(near), 2.3, c.boot);
    this.limb(body, wide, jacket);
    // Hi-vis.
    const [bx, by] = [mix(j.hip[0], j.neck[0], 0.42), mix(j.hip[1], j.neck[1], 0.42)];
    const across = Math.atan2(j.neck[1] - j.hip[1], j.neck[0] - j.hip[0]) + Math.PI / 2;
    ctx.lineCap = 'butt';
    const [bandX, bandY] = [(Math.cos(across) * wide) / 2, (Math.sin(across) * wide) / 2];
    if (slim) {
      // A tool belt low down, instead.
      const [low, lower] = [mix(j.hip[0], j.neck[0], 0.08), mix(j.hip[1], j.neck[1], 0.08)];
      this.limb([[low - bandX, lower - bandY], [low + bandX, lower + bandY]], 1.2, c.suit);
    } else this.limb([[bx - bandX, by - bandY], [bx + bandX, by + bandY]], 1.3, c.band);
    ctx.lineCap = 'round';
    const hurt = s.act === 'hurt' || s.act === 'tumble' || s.act === 'dazed' || s.act === 'held';
    if (slim) this.mask(j, s.face, jacket, hurt, clamp((Math.hypot(s.vx + s.kx, s.vy + s.ky) - 0.5) / 3), time);
    else this.head(j, s.face, c[SKINS[p % SKINS.length]!], jacket, hurt);
    hold(c.metal, 0);
    this.limb([shoulder, ...front], 2, sleeve);
    this.dot(front[1], 1.25, c.glove);
  }

  protected dot([x, y]: P, r: number, color: string): void {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
  }

  private head(j: Joints, face: number, skin: string, stripe: string, hurt: boolean): void {
    const { ctx, c } = this;
    this.dot(j.head, HEAD, skin);
    ctx.save();
    ctx.translate(...j.head);
    ctx.scale(face, 1);
    ctx.rotate(-j.tip);
    // The hat: a dome with a peak, and a stripe that says whose it is.
    ctx.beginPath();
    ctx.arc(-0.2, 1.1, 2.85, 0, Math.PI);
    ctx.lineTo(-3.1, 0.75);
    ctx.lineTo(4.2, 0.75);
    ctx.lineTo(4, 1.45);
    ctx.closePath();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = c.hat;
    ctx.fill();
    ctx.fillStyle = stripe;
    ctx.fillRect(-0.9, 1.45, 1.4, 2.35);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    if (hurt) {
      ctx.moveTo(0.9, 0);
      ctx.lineTo(1.8, -1);
      ctx.moveTo(1.8, 0);
      ctx.lineTo(0.9, -1);
      ctx.stroke();
    } else {
      ctx.fillStyle = c.hat;
      ctx.ellipse(1.35, -0.45, 0.72, 0.85, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = c.ink;
      ctx.beginPath();
      ctx.arc(1.65, -0.45, 0.42, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A welder's mask that comes to a point in front, with mirrors for eyes and three quills swept back over it, which the wind lays flat. */
  private mask(j: Joints, face: number, quills: string, hurt: boolean, wind: number, time: number): void {
    const { ctx, c } = this;
    ctx.save();
    ctx.translate(...j.head);
    ctx.scale(face, 1);
    ctx.rotate(-j.tip);
    const flutter = Math.sin(time / 3) * 0.35 * wind;
    for (const [i, [long, up]] of ([[5.4, 4.4], [6.4, 2.6], [5.2, 0.7]] as const).entries()) {
      ctx.beginPath();
      ctx.moveTo(0.6 - i * 0.7, 2.7 - i * 0.5);
      ctx.quadraticCurveTo(-2.6, up * (1 - wind * 0.3) + 0.9, -long, up * (1 - wind * 0.55) + flutter);
      ctx.quadraticCurveTo(-2.8, up * (1 - wind * 0.4) - 0.9, -1.9, 0.9 - i * 0.7);
      ctx.closePath();
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = quills;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(-0.1, 0.1, 2.75, 0.62, 5.2);
    ctx.lineTo(2.9, -1.7);
    ctx.quadraticCurveTo(4.6, -1.5, 5, -2.2);
    ctx.quadraticCurveTo(4.9, 0.6, 2.2, 1.7);
    ctx.closePath();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = c.mask;
    ctx.fill();
    ctx.fillStyle = c.warn;
    ctx.beginPath();
    ctx.moveTo(2.6, -1.55);
    ctx.quadraticCurveTo(4.6, -1.5, 5, -2.2);
    ctx.quadraticCurveTo(4.95, -0.1, 3.1, 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? c.ink : c.pane;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(-0.5, 0.9);
    ctx.lineTo(2.5, 0.35);
    ctx.lineTo(2.1, -0.85);
    ctx.lineTo(-0.1, -0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** A handle with a blade across the end. */
  private squeegee([hand, end]: readonly [P, P], color: string, extra: number): void {
    const a = Math.atan2(end[1] - hand[1], end[0] - hand[0]);
    const at = (along: number, side: number): P => [end[0] + Math.cos(a) * along - Math.sin(a) * side, end[1] + Math.sin(a) * along + Math.cos(a) * side];
    this.limb([[hand[0] - Math.cos(a) * 1.4, hand[1] - Math.sin(a) * 1.4], at(-0.6, 0)], 0.95 + extra, color);
    this.limb([at(0, -2.7), at(0, 2.7)], 1.15 + extra, extra ? color : this.c.pane);
  }

  /** A shaft with an open jaw at the end. */
  private spanner([hand, end]: readonly [P, P], color: string, extra: number): void {
    const { ctx } = this;
    const a = Math.atan2(end[1] - hand[1], end[0] - hand[0]);
    const at = (along: number, side: number): P => [end[0] + Math.cos(a) * along - Math.sin(a) * side, end[1] + Math.sin(a) * along + Math.cos(a) * side];
    this.limb([[hand[0] - Math.cos(a) * 1.6, hand[1] - Math.sin(a) * 1.6], at(-1.4, 0)], 1.05 + extra, color);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25 + extra;
    ctx.beginPath();
    ctx.arc(...at(0.6, 0), 1.75, a + 0.95, a - 0.95 + 2 * Math.PI);
    ctx.stroke();
  }

  private gun([x, y]: P, face: number): void {
    const { ctx, c } = this;
    ctx.fillStyle = c.ink;
    ctx.fillRect(Math.min(x - face, x + face * 4.4), y - 0.4, 5.4, 2.2);
    ctx.fillStyle = c.warn;
    ctx.fillRect(Math.min(x, x + face * 2.4), y + 0.1, 2.4, 1.2);
  }

  protected cable(s: Fighter, j: Joints, site: Site): void {
    const { ctx, c } = this;
    const hand = j.arms[0][1];
    const long = 30 * clamp((WINCH.until + 4 - s.t) / 14);
    // With hold of the edge, it is as long as it takes.
    const tip: P = s.hook ? [s.hook * site.floors[SLAB]!.half, -3] : [hand[0] + s.aim.x * long, hand[1] + s.aim.y * long];
    const way = Math.atan2(tip[1] - hand[1], tip[0] - hand[0]);
    this.limb([hand, tip], 0.6, c.ink);
    ctx.strokeStyle = c.warn;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(...tip, 1.5, way - 0.6, way + 3.4);
    ctx.stroke();
  }

  /** What a swing leaves in the air: where the end of it was over the last few ticks, narrowing to nothing. */
  private streak(s: Fighter, x: number, y: number, time: number): void {
    const which = s.act === 'move' && s.move ? streakOf(s.kind, s.move) : undefined;
    const hits = which ? moveOf(s.kind, s.move!).hits : [];
    const current = hits.findLast((h) => s.t >= h.from && s.t <= h.to + 3);
    if (!which || !current) return;
    const outer: P[] = [];
    const inner: P[] = [];
    const STEPS = 12;
    for (let i = 0; i <= STEPS; i++) {
      const t = s.t - i * 0.4;
      if (t < hits[0]!.from - 2.4) break;
      const j = joints(poseOf({ ...s, t }, time), x, y, s.face);
      const [from, end] = { tool: j.tool, front: j.legs[0], back: j.legs[1], fist: j.arms[1] }[which];
      const thin = 0.5 * (1 - i / STEPS);
      outer.push([mix(from[0], end[0], 1.12), mix(from[1], end[1], 1.12)]);
      inner.unshift([mix(from[0], end[0], 1.12 - thin), mix(from[1], end[1], 1.12 - thin)]);
    }
    const { ctx } = this;
    ctx.globalAlpha = 0.72 * clamp((current.to + 4 - s.t) / 4);
    ctx.fillStyle = this.c.hat;
    ctx.beginPath();
    for (const p of [...outer, ...inner]) ctx.lineTo(...p);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private sandbag(s: Fighter, x: number, y: number, ms: number, speed: number): void {
    const { ctx, c } = this;
    this.squash *= Math.exp(-ms / 110);
    const loose = s.floor === null && (s.act === 'hurt' || s.act === 'tumble');
    if (loose && !s.freeze) this.sackTurn += -Math.sign(s.kx || 1) * Math.min(0.55, speed * 0.11) * (ms / 16.7);
    else if (!s.freeze) this.sackTurn = Math.atan2(Math.sin(this.sackTurn), Math.cos(this.sackTurn)) * Math.exp(-ms / 60);
    // The more it has taken, the more it leaks.
    if (s.damage > 30 && Math.random() < (s.damage / 200) * (ms / 16.7) * 0.6) this.puff(x + 3, y + 5, (Math.random() - 0.2) * 5, 0, 0.45, c['sack-low'], 520, 70);
    ctx.save();
    ctx.translate(x, y + 7.5);
    ctx.rotate(this.sackTurn);
    ctx.scale(1 + this.squash * 0.35, 1 - this.squash * 0.35);
    ctx.translate(0, -7.5);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = c.ink;
    // The gathered neck, then the sack under it.
    ctx.beginPath();
    ctx.moveTo(-1.6, 13);
    ctx.lineTo(-3.4, 17);
    ctx.quadraticCurveTo(0, 15.8, 3.2, 17.2);
    ctx.lineTo(1.6, 13);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = c['sack-low'];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-1.8, 13.4);
    ctx.bezierCurveTo(-6.6, 12, -6.4, 5, -5.8, 1.2);
    ctx.quadraticCurveTo(-5.4, 0, -4, 0);
    ctx.lineTo(4, 0);
    ctx.quadraticCurveTo(5.4, 0, 5.8, 1.2);
    ctx.bezierCurveTo(6.4, 5, 6.6, 12, 1.8, 13.4);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = c.sack;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = c['sack-low'];
    ctx.fillRect(-8, 0, 16, 1.7);
    ctx.fillRect(3.6, 0, 5, 14);
    ctx.fillStyle = c.patch;
    ctx.fillRect(-4.6, 2.6, 3.8, 3.6);
    ctx.restore();
    ctx.lineWidth = 0.35;
    ctx.setLineDash([0.7, 0.6]);
    ctx.strokeRect(-4.6, 2.6, 3.8, 3.6);
    ctx.setLineDash([]);
    ctx.strokeStyle = this.players[1]!;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-2, 13.3);
    ctx.lineTo(2, 13.3);
    ctx.stroke();
    ctx.scale(1, -1);
    ctx.fillStyle = c.ink;
    ctx.font = "3.1px 'Saira Stencil One', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText('SAND', 0, -8);
    ctx.restore();
  }

  /** Painted boards on ropes. */
  private targets(f: Frame): void {
    const { run, phase, site } = f.to;
    if (!run || phase === 'idle') return;
    const { ctx, c } = this;
    TARGETS.forEach((target, i) => {
      if (!isUp(run, i)) return;
      const { x, y } = spotOf(target, run.ticks - 1 + f.part);
      ctx.strokeStyle = c.rope;
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(x, y + TARGET_SIZE);
      ctx.lineTo(x, y < 0 && Math.abs(x) < site.floors[SLAB]!.half ? -DEPTH : 400);
      ctx.stroke();
      const rings = [[1.12, c.ink], [1, c.hat], [0.74, this.players[0]!], [0.46, c.hat], [0.2, this.players[0]!]] as const;
      for (const [size, color] of rings) this.dot([x, y], TARGET_SIZE * size, color);
    });
  }

  /** A small mark at the edge of the picture for each target past it. */
  private targetsOutOfSight({ run, phase }: Fight, mid: number): void {
    if (!run || phase === 'idle') return;
    const { ctx } = this;
    TARGETS.forEach((target, i) => {
      if (!isUp(run, i)) return;
      const { x, y } = spotOf(target, run.ticks);
      const [px, py] = [this.w / 2 + (x - this.cam.x) * this.scale, mid - (y - this.cam.y) * this.scale];
      const [qx, qy] = [clamp(px, 14, this.w - 14), clamp(py, 14, this.h - this.floor - 14)];
      if (Math.hypot(px - qx, py - qy) < 8) return;
      ctx.fillStyle = this.c.hat;
      ctx.strokeStyle = this.c.ink;
      ctx.lineWidth = 2;
      ctx.save();
      ctx.translate(qx, qy);
      ctx.rotate(Math.atan2(py - qy, px - qx));
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-6, -8);
      ctx.lineTo(-6, 8);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    });
  }

  private shots(f: Frame, time: number): void {
    const { ctx, c } = this;
    for (const shot of f.to.shots) {
      const x = shot.x - shot.vx * (1 - f.part);
      const way = Math.sign(shot.vx);
      if (shot.kind === 'laser') {
        ctx.globalAlpha = 0.45;
        this.limb([[x - way * 11, shot.y], [x + way * 2, shot.y]], 2.6, this.players[shot.owner]!);
        ctx.globalAlpha = 1;
        this.limb([[x - way * 10, shot.y], [x + way * 1.6, shot.y]], 1.3, c.laser);
        this.limb([[x - way * 8, shot.y], [x + way, shot.y]], 0.5, c.hat);
        continue;
      }
      ctx.globalAlpha = 0.5;
      this.limb([[x - way * 9, shot.y], [x, shot.y]], 1, c.spark);
      ctx.globalAlpha = 1;
      this.limb([[x - way * 2, shot.y], [x + way * SHOTS[shot.kind].r, shot.y]], 2.2, c.ink);
      this.limb([[x - way * 2, shot.y], [x + way * SHOTS[shot.kind].r, shot.y]], 1.2, c.metal);
      this.dot([x - way * 2.2, shot.y + Math.sin(time) * 0.1], 1.3, this.players[shot.owner]!);
    }
  }

  // ---------- What it leaves behind ----------

  private dust(ms: number): void {
    const { ctx } = this;
    const dt = Math.min(0.05, ms / 1000);
    this.bits = this.bits.filter((b) => (b.life -= ms) > 0);
    for (const b of this.bits) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.94;
      b.vy -= b.fall * dt;
      const k = b.life / b.full;
      ctx.globalAlpha = 0.75 * k;
      this.dot([b.x, b.y], b.size * (b.fall ? 1 : 1.5 - k * 0.6), b.color);
    }
    ctx.globalAlpha = 1;
  }

  private effects(ms: number): void {
    const { ctx, c } = this;
    this.flashes = this.flashes.filter((f) => (f.life -= ms) > 0);
    for (const f of this.flashes) {
      const k = 1 - f.life / f.full;
      ctx.save();
      ctx.translate(f.x, f.y);
      if (f.kind === 'hit') {
        const size = (6 + f.power * 17) * (0.55 + 0.45 * Math.min(1, k * 4));
        ctx.rotate(f.angle);
        ctx.globalAlpha = 1 - k ** 3;
        this.burst(size, size * 0.42, k, f.color);
        this.burst(size * 0.66, size * 0.3, k, c.spark);
      } else if (f.kind === 'ring') {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2.4 * (1 - k) + 0.2;
        ctx.beginPath();
        ctx.arc(0, 0, 5 + f.power * 26 * Math.sqrt(k), 0, 7);
        ctx.stroke();
      } else if (f.kind === 'weld') {
        ctx.rotate(f.angle);
        ctx.globalAlpha = 1 - k;
        this.dot([0, 0], 10, 'rgb(255 255 255 / 0.55)');
        this.burst(13, 6, k, f.color);
        this.burst(9, 4, k, c.hat);
      } else if (f.kind === 'pane') {
        // Light off a mirror: a square on its corner that opens up.
        const r = (7 + 9 * Math.sqrt(k)) * f.power;
        const corners = [0, 1, 2, 3, 4].map((i): P => [Math.cos((i * Math.PI) / 2) * r, Math.sin((i * Math.PI) / 2) * r]);
        ctx.globalAlpha = 0.5 * (1 - k);
        ctx.fillStyle = c.pane;
        ctx.beginPath();
        for (const corner of corners) ctx.lineTo(...corner);
        ctx.fill();
        ctx.globalAlpha = 1 - k;
        this.limb(corners, 2.2 * (1 - k) + 0.3, f.color);
        this.limb(corners.map(([x, y]): P => [x * 0.62, y * 0.62]), 1.2 * (1 - k) + 0.2, c.hat);
      } else if (f.kind === 'shine') {
        ctx.globalAlpha = 1 - k;
        this.limb([[-4 - k * 10, 0.6], [4 + k * 10, 0.6]], 1.4 * (1 - k), f.color);
      } else {
        // Out: a beam from the edge, back towards the middle.
        ctx.rotate(f.angle);
        const long = 150 * Math.sqrt(Math.min(1, k * 3));
        for (const [wide, color] of [[26, f.color], [13, c.spark], [5, c.hat]] as const) {
          ctx.globalAlpha = (1 - k) * 0.9;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(-20, -wide * (1 - k * 0.6));
          ctx.lineTo(long, 0);
          ctx.lineTo(-20, wide * (1 - k * 0.6));
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** A star with its longest points along x, the way things were sent. */
  private burst(size: number, inner: number, k: number, color: string): void {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const long = i % 2 ? inner * (1 - k * 0.7) : size * (i === 0 ? 1.5 : i % 4 === 0 ? 1 : 0.7);
      ctx.lineTo(Math.cos(a) * long, Math.sin(a) * long);
    }
    ctx.fill();
  }

  /** Who that is, over their head. */
  private tag(text: string, p: Player, s: Fighter | undefined, at: P | undefined, mid: number): void {
    if (!s || !at || s.act === 'out') return;
    const { ctx } = this;
    const size = clamp(this.w / 100, 11, 18);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = size / 4;
    ctx.strokeStyle = this.c.ink;
    ctx.fillStyle = this.players[p]!;
    const spot = [this.w / 2 + (at[0] - this.cam.x) * this.scale, mid - (at[1] + 21 - this.cam.y) * this.scale] as const;
    ctx.strokeText(text, ...spot);
    ctx.fillText(text, ...spot);
  }

  /** An arrow at the edge of the picture for whoever is past it. */
  private outOfSight(p: Player, s: Fighter, [x, y]: P, mid: number): void {
    if (s.act === 'out' || s.act === 'ride') return;
    const [px, py] = [this.w / 2 + (x - this.cam.x) * this.scale, mid - (y + 8 - this.cam.y) * this.scale];
    const r = 22;
    const [qx, qy] = [clamp(px, r + 10, this.w - r - 10), clamp(py, r + 10, this.h - this.floor - r - 10)];
    if (Math.hypot(px - qx, py - qy) < 26) return;
    const { ctx } = this;
    ctx.save();
    ctx.translate(qx, qy);
    ctx.rotate(Math.atan2(py - qy, px - qx));
    ctx.fillStyle = this.players[p]!;
    ctx.strokeStyle = this.c.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, 0.7, 2 * Math.PI - 0.7);
    ctx.lineTo(r * 1.25, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  private boxes(s: Fight): void {
    const { ctx } = this;
    for (const f of s.fighters) {
      const { low, top, r } = BODY[f.kind];
      ctx.globalAlpha = 0.45;
      this.limb([[f.x, f.y + low], [f.x, f.y + top]], r * 2, '#ffe14a');
      for (const { hit, x, y } of liveHits(f)) this.dot([x, y], hit.r, '#ff2038');
    }
    ctx.globalAlpha = 0.6;
    this.dot([s.site.floors[SLAB]!.half + HANG.x, -HANG.y], 1, '#ff2038');
    ctx.globalAlpha = 1;
  }
}
