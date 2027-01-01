/** Draws the orchard, the washing, whoever stands behind it, and what the wind brings. Reads state, never changes it. */
import type { Seat } from '../../src/motion/seats.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import { fieldOf, type Field, type Shape } from './field.ts';
import { inGale, placeAt, SIZE, TICKS_PER_SECOND, type Fruit, type GameState, type Kind, type Player } from './game.ts';

export interface Dot {
  x: number;
  y: number;
}
/** Somebody's shadow, in units of their own sheet. Points that can't be seen are missing. */
export interface Figure {
  head: Dot;
  shoulders: readonly [Dot, Dot];
  hips: readonly [Dot, Dot];
  limbs: readonly (readonly Dot[])[];
}
/** Where a blade has just been, oldest first. */
export interface Trail {
  seat: Seat;
  points: readonly (Dot & { t: number })[];
  /** Fast enough to cut. */
  cutting: boolean;
}
export interface Frame {
  state: GameState;
  /** Fraction of a tick since `state`. */
  part: number;
  /** The page's clock. */
  time: number;
  /** How many sheets to hang while nobody plays. */
  players: number;
  figures: readonly (Figure | null)[];
  trails: readonly Trail[];
}

const COLORS = ['sky', 'sky-low', 'cloud', 'far', 'near', 'tree', 'tree-dark', 'trunk', 'grass', 'grass-dark', 'line', 'sheet', 'fold', 'shadow', 'ink', 'white', 'leaf', 'red', 'red-dark', 'pear', 'pear-dark', 'plum', 'plum-dark', 'gold', 'gold-dark', 'pumpkin', 'pumpkin-dark', 'nest', 'nest-dark', 'wasp', 'flesh', 'flesh-plum', 'flesh-pumpkin', 'juice-apple', 'juice-pear', 'juice-plum', 'juice-pumpkin', 'juice-gold'] as const;
type Color = (typeof COLORS)[number];

const LOOKS: Record<Kind, { skin: Color; dark: Color; flesh: Color; juice: Color }> = {
  apple: { skin: 'red', dark: 'red-dark', flesh: 'flesh', juice: 'juice-apple' },
  pear: { skin: 'pear', dark: 'pear-dark', flesh: 'flesh', juice: 'juice-pear' },
  plum: { skin: 'plum', dark: 'plum-dark', flesh: 'flesh-plum', juice: 'juice-plum' },
  golden: { skin: 'gold', dark: 'gold-dark', flesh: 'flesh', juice: 'juice-gold' },
  pumpkin: { skin: 'pumpkin', dark: 'pumpkin-dark', flesh: 'flesh-pumpkin', juice: 'juice-pumpkin' },
  nest: { skin: 'nest', dark: 'nest-dark', flesh: 'nest-dark', juice: 'nest' },
};
const APPLE = 'M0-.76C.36-1.02 1-.9 1-.1C1 .6.52 1 .22.94Q0 .87-.22.94C-.52 1-1 .6-1-.1C-1-.9-.36-1.02 0-.76Z';
const SHAPES: Record<Kind, Path2D> = {
  apple: new Path2D(APPLE),
  golden: new Path2D(APPLE),
  pear: new Path2D('M0-1.1C.3-1.1.42-.8.46-.5C.52-.15.92.05.92.48C.92.94.45 1.06 0 1.06S-.92.94-.92.48C-.92.05-.52-.15-.46-.5C-.42-.8-.3-1.1 0-1.1Z'),
  plum: new Path2D('M0-.94C.6-.98.94-.5.94.04C.94.62.52 1 0 1S-.94.62-.94.04C-.94-.5-.6-.98 0-.94Z'),
  pumpkin: new Path2D('M0-.72C.2-.86.5-.86.66-.7C1.04-.6 1.12-.2 1.1.06C1.08.5.86.8.56.8C.36.92-.36.92-.56.8C-.86.8-1.08.5-1.1.06C-1.12-.2-1.04-.6-.66-.7C-.5-.86-.2-.86 0-.72Z'),
  nest: new Path2D('M0-1.08C.3-1.08.4-.92.62-.72C.96-.42 1.02.1.84.46C.66.86.34 1.02 0 1.02S-.66.86-.84.46C-1.02.1-.96-.42-.62-.72C-.4-.92-.3-1.08 0-1.08Z'),
};

const TAU = Math.PI * 2;
const INK = 0.075;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Comes up a little too far, then settles. */
const spring = (v: number) => 1 - (1 - clamp(v)) ** 3 * Math.cos(clamp(v) * 5);
/** The same numbers every time, for things that only have to look scattered. */
const scatter = (n: number) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1;
/** How long a blade shines, in milliseconds. */
export const SHINE_MS = 190;
/** The washing hangs from here to here, in units from the top and the bottom. */
const [TOP, HEM] = [0.62, 0.85];

export class OrchardView {
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readonly c: Record<Color, string>;
  private readonly players: readonly string[];
  private readonly font: string;
  private ratio = 1;
  private readonly sharp = new Sharpness();
  /** Pixels in a unit, and how far the canvas reaches from the middle, in units. */
  private zoom = 1;
  private ex = 8;
  private ey = 4.5;
  /** What never changes: the sky, the land under the clouds, and the grass in front of everything. */
  private readonly layers = { sky: document.createElement('canvas'), land: document.createElement('canvas'), grass: document.createElement('canvas') };
  private drawn = '';
  /** Each sheet's stains, painted again only when there is another. */
  private readonly stained = [0, 1].map(() => ({ canvas: document.createElement('canvas'), key: '' }));
  /** Runs faster in the gale. */
  private wind = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--wf-${n}`).trim()])) as Record<Color, string>;
    this.players = [1, 2].map((n) => css.getPropertyValue(`--player-${n}`).trim());
    this.font = css.fontFamily;
  }

  /** Where a point on the page is in the orchard. */
  spotAt(clientX: number, clientY: number): Dot {
    const box = this.canvas.getBoundingClientRect();
    return { x: (clientX - box.left - box.width / 2) / this.zoom, y: (box.top + box.height / 2 - clientY) / this.zoom };
  }

  draw(f: Frame): void {
    this.sharp.keepUp();
    const { state: s, time } = f;
    const field = fieldOf(s.config.shape, s.players.length || f.players);
    this.fit(field, s.config.shape);
    this.wind += (Math.min(100, time - this.last) / 1000) * (inGale(s) ? 2.4 : 1);
    this.last = time;
    const now = s.tick + f.part;

    this.layer('sky');
    this.clouds();
    this.layer('land');
    this.rope();
    field.middles.forEach((middle, seat) => {
      this.ctx.save();
      this.ctx.translate(middle, 0);
      this.sheet(field, seat, f.figures[seat] ?? null, s.players[seat]);
      this.ctx.restore();
    });
    field.middles.forEach((middle, seat) => {
      const p = s.players[seat];
      if (!p) return;
      this.ctx.save();
      this.ctx.translate(middle, 0);
      for (const x of p.fruit) if (now >= x.born) this.fruit(x, now, field);
      if (now < p.stungUntil) this.swarm(field, now);
      this.ctx.restore();
    });
    this.layer('grass');
    this.leaves();
    for (const t of f.trails) this.trail(t, field, time);
    field.middles.forEach((middle, seat) => {
      const p = s.players[seat];
      if (!p) return;
      this.ctx.save();
      this.ctx.translate(middle, 0);
      this.points(p, now, field);
      this.ctx.restore();
    });
  }

  private fit(field: Field, shape: Shape): void {
    const { canvas } = this;
    const ratio = this.sharp.ratio();
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const key = [w, h, ratio, shape].join();
    if (key !== this.drawn && w && h) {
      this.drawn = key;
      this.ratio = ratio;
      this.zoom = Math.min(w / field.w, h / field.h) / 2;
      this.ex = w / 2 / this.zoom;
      this.ey = h / 2 / this.zoom;
      const front = this.ctx;
      for (const c of [canvas, ...Object.values(this.layers), ...this.stained.map((x) => x.canvas)]) Object.assign(c, { width: Math.round(w * ratio), height: Math.round(h * ratio) });
      for (const x of this.stained) x.key = '';
      for (const name of ['sky', 'land', 'grass'] as const) {
        this.ctx = this.layers[name].getContext('2d')!;
        this.units();
        if (name === 'sky') this.sky();
        else if (name === 'land') this.land();
        else this.grass();
      }
      this.ctx = front;
    }
    this.units();
  }

  /** From here on, everything is in units with y down, so heights are written as -y. */
  private units(): void {
    const k = this.zoom * this.ratio;
    this.ctx.setTransform(k, 0, 0, k, this.ex * k, this.ey * k);
    this.ctx.lineCap = this.ctx.lineJoin = 'round';
  }
  private layer(name: keyof OrchardView['layers']): void {
    this.pixels(this.layers[name]);
  }
  private pixels(from: HTMLCanvasElement): void {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(from, 0, 0);
    this.ctx.restore();
  }

  // ---------- Shapes ----------

  private disc(x: number, y: number, r: number, fill: string, ry = r): void {
    const { ctx } = this;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, r, ry, 0, 0, TAU);
    ctx.fill();
  }
  private shape(path: Path2D, fill: string | null, line?: string, width = INK * 2): void {
    const { ctx } = this;
    // The line goes first, so only its outer half shows.
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
  }
  private line(points: readonly Dot[], color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const { x, y } of points) ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  // ---------- The orchard ----------

  private sky(): void {
    const { ctx, c, ex, ey } = this;
    const g = ctx.createLinearGradient(0, -ey, 0, ey * 0.5);
    g.addColorStop(0, c.sky);
    g.addColorStop(1, c['sky-low']);
    ctx.fillStyle = g;
    ctx.fillRect(-ex, -ey, 2 * ex, 2 * ey);
  }

  private clouds(): void {
    const { ex, ey, c } = this;
    const span = 2 * ex + 8;
    for (let i = 0; i < 5; i++) {
      const size = 0.7 + scatter(i) * 0.7;
      const x = ((scatter(i + 20) * span + this.wind * 0.35 * size) % span) - ex - 4;
      const y = -ey * (0.35 + 0.6 * scatter(i + 40));
      this.ctx.globalAlpha = 0.9;
      for (const [dx, dy, r] of [[-1.2, 0.1, 0.55], [-0.4, -0.25, 0.8], [0.5, -0.1, 0.7], [1.25, 0.15, 0.5]] as const) this.disc(x + dx * size, y + dy * size, r * size, c.cloud, r * size * 0.75);
      this.ctx.globalAlpha = 1;
    }
  }

  private hill(base: number, high: number, long: number, shift: number, fill: string): void {
    const { ctx, ex, ey } = this;
    ctx.beginPath();
    ctx.moveTo(-ex, ey);
    for (let x = -ex; x <= ex + 0.3; x += 0.3) ctx.lineTo(x, base - high * Math.sin(x / long + shift));
    ctx.lineTo(ex, ey);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  private land(): void {
    const { ex, ey, c } = this;
    const low = ey * 0.42;
    this.hill(low, 0.5, 3.1, 0.6, c.far);
    this.hill(low + 0.75, 0.35, 4.3, 2.2, c.near);
    // Rows of trees, further apart the closer they are.
    for (const [y, r, step] of [[low + 0.55, 0.32, 1.15], [low + 1.5, 0.55, 1.9]] as const) {
      for (let x = -ex - 0.4, i = 0; x < ex + 1; x += step, i++) {
        const h = y - 0.2 * scatter(i + r);
        this.line([{ x, y: h + r }, { x, y: h + 1.7 * r }], c.trunk, r * 0.24);
        this.disc(x, h, r, c['tree-dark']);
        this.disc(x - r * 0.18, h - r * 0.18, r * 0.78, c.tree);
        for (let k = 0; k < 5; k++) this.disc(x + (scatter(i * 7 + k) - 0.5) * r * 1.3, h + (scatter(i * 5 + k + 3) - 0.5) * r * 1.3, r * 0.11, c.red);
      }
    }
    // The two that hold the line.
    for (const side of [-1, 1]) {
      const x = side * (ex + 0.05);
      this.line([{ x, y: ey }, { x: x - side * 0.08, y: 0 }, { x, y: -ey }], c.ink, 1.06);
      this.line([{ x, y: ey }, { x: x - side * 0.08, y: 0 }, { x, y: -ey }], c.trunk, 0.9);
    }
  }

  /** In front of everything, and over the ends of the line. */
  private grass(): void {
    const { ctx, ex, ey, c } = this;
    for (const side of [-1, 1]) {
      for (const [dx, y, r] of [[0.1, 0.1, 1.15], [1.25, -0.25, 0.85], [-0.1, 1.15, 0.8]] as const) this.disc(side * (ex - dx), y - ey, r + INK, c.ink);
      for (const [dx, y, r] of [[0.1, 0.1, 1.15], [1.25, -0.25, 0.85], [-0.1, 1.15, 0.8]] as const) this.disc(side * (ex - dx), y - ey, r, c.tree);
      for (const [dx, y] of [[0.45, 0.75], [1.3, 0.2], [0.35, 1.45]] as const) {
        this.disc(side * (ex - dx), y - ey, 0.2 + INK, c.ink);
        this.disc(side * (ex - dx), y - ey, 0.2, c.red);
      }
    }
    for (const [n, fill, high] of [[0, c['grass-dark'], 0.95], [1, c.grass, 0.68]] as const) {
      ctx.beginPath();
      ctx.moveTo(-ex, ey);
      for (let x = -ex, i = 0; x < ex; x += 0.17, i++) {
        const tip = high * (0.65 + 0.35 * scatter(i + n * 300));
        ctx.lineTo(x, ey - high * 0.42);
        ctx.lineTo(x + 0.13 + 0.1 * scatter(i + 90), ey - tip);
      }
      ctx.lineTo(ex, ey - high * 0.4);
      ctx.lineTo(ex, ey);
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }

  private leaves(): void {
    const { ctx, ex, ey, c } = this;
    const span = 2 * ex + 3;
    for (let i = 0; i < 14; i++) {
      const speed = 1.3 + 2 * scatter(i);
      const x = ((scatter(i + 50) * span + this.wind * speed) % span) - ex - 1.5;
      const y = ey * (1.8 * scatter(i + 70) - 0.9) + 0.5 * Math.sin(this.wind * 1.4 + i);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.wind * (1 + scatter(i + 5)) + i);
      this.disc(0, 0, 0.13, [c.leaf, c['pumpkin'], c['gold-dark']][i % 3]!, 0.06);
      ctx.restore();
    }
  }

  // ---------- The washing ----------

  /** The line sags between the trees. */
  private sag(x: number): number {
    return -this.ey + TOP - 0.18 + 0.22 * (1 - (x / this.ex) ** 2);
  }
  private rope(): void {
    const points = Array.from({ length: 21 }, (_, i) => ((i - 10) / 10) * this.ex).map((x) => ({ x, y: this.sag(x) }));
    this.line(points, this.c.ink, 0.13);
    this.line(points, this.c.line, 0.07);
  }

  private sheet(field: Field, seat: Seat, figure: Figure | null, p: Player | undefined): void {
    const { ctx, c, ey } = this;
    const middle = field.middles[seat]!;
    // The outer ones reach for the trees, wherever those are on this screen.
    const wide = field.lane + (this.ex - field.w) / field.middles.length - 0.42;
    const [left, right] = [-wide, wide];
    const wave = (v: number, k: number) => Math.sin(this.wind * 2.1 + v * 1.3 + k + seat * 2);
    const bottom = ey - HEM;
    const cloth = new Path2D();
    for (let i = 0; i <= 12; i++) cloth.lineTo(left + ((right - left) * i) / 12, this.sag(middle + left + ((right - left) * i) / 12) + 0.03);
    for (let i = 1; i <= 8; i++) cloth.lineTo(right + 0.07 * (i / 8) * wave(i / 2, 1), -ey + TOP + ((bottom + ey - TOP) * i) / 8);
    for (let i = 12; i >= 0; i--) cloth.lineTo(left + ((right - left) * i) / 12, bottom + 0.1 * wave(i, 0) + 0.06 * Math.sin(i * 1.9));
    for (let i = 7; i >= 1; i--) cloth.lineTo(left + 0.07 * (i / 8) * wave(i / 2, 4), -ey + TOP + ((bottom + ey - TOP) * i) / 8);
    cloth.closePath();
    this.shape(cloth, c.sheet, c.ink, 0.13);

    ctx.save();
    ctx.clip(cloth);
    if (figure) this.figure(figure, field.body);
    // Folds: soft stripes of shade that wander with the wind.
    for (let i = 0; i < 7; i++) {
      const x = left + (right - left) * ((i + 0.5) / 7) + 0.25 * wave(i * 1.7, 2);
      const w = 0.45 + 0.5 * scatter(i + seat * 9);
      const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
      g.addColorStop(0, 'transparent');
      g.addColorStop(0.7, c.fold);
      g.addColorStop(0.74, 'transparent');
      ctx.fillStyle = g;
      ctx.fillRect(x - w, -ey, 2 * w, 2 * ey);
    }
    if (p?.stains.length) this.stains(field, seat, p);
    ctx.restore();

    // Clear of the clock and the scores.
    for (const x of [0.22, 0.78].map((part) => left + (right - left) * part)) {
      const y = this.sag(middle + x);
      this.line([{ x, y: y - 0.16 }, { x, y: y + 0.24 }], c.ink, 0.2);
      this.line([{ x, y: y - 0.16 }, { x, y: y + 0.24 }], seat ? this.players[1]! : this.players[0]!, 0.11);
    }
  }

  private figure(f: Figure, size: number): void {
    const { ctx, c } = this;
    const flip = (d: Dot): Dot => ({ x: d.x, y: -d.y });
    const color = c.shadow;
    for (const limb of f.limbs) this.line(limb.map(flip), color, size * 0.21);
    const [a, b] = f.shoulders.map(flip) as [Dot, Dot];
    const [d, e] = f.hips.map(flip) as [Dot, Dot];
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.22;
    ctx.beginPath();
    for (const q of [a, b, e, d]) ctx.lineTo(q.x, q.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const head = flip(f.head);
    this.line([{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, head], color, size * 0.2);
    this.disc(head.x, head.y - size * 0.04, size * 0.2, color, size * 0.25);
  }

  /** They are painted once, and again when there is another. */
  private stains(field: Field, seat: Seat, p: Player): void {
    const kept = this.stained[seat]!;
    const key = `${p.stains.length} ${p.stains.at(-1)!.id} ${p.stains[0]!.id}`;
    if (key !== kept.key) {
      kept.key = key;
      const front = this.ctx;
      this.ctx = kept.canvas.getContext('2d')!;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, kept.canvas.width, kept.canvas.height);
      this.units();
      this.ctx.translate(field.middles[seat]!, 0);
      p.stains.forEach((stain) => this.splat(stain.x, -stain.y, SIZE[stain.kind] * field.scale, this.c[LOOKS[stain.kind].juice], [...stain.id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 9973, 7)));
      this.ctx = front;
    }
    this.ctx.globalCompositeOperation = 'multiply';
    this.pixels(kept.canvas);
    this.ctx.globalCompositeOperation = 'source-over';
  }

  private splat(x: number, y: number, size: number, color: string, seed: number): void {
    const { ctx } = this;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = color;
    ctx.beginPath();
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const a = (i % n) / n * TAU;
      const r = size * (i % 2 ? 0.55 : 0.75 + 0.55 * scatter(seed + (i % n)));
      const [px, py] = [x + r * Math.cos(a), y + r * Math.sin(a)];
      const b = a - TAU / n / 2;
      if (i) ctx.quadraticCurveTo(x + size * 0.5 * Math.cos(b), y + size * 0.5 * Math.sin(b), px, py);
      else ctx.moveTo(px, py);
    }
    for (let i = 0; i < 7; i++) {
      const a = scatter(seed + i + 30) * TAU;
      const r = size * (1.25 + 0.9 * scatter(seed + i + 50));
      const [px, py, d] = [x + r * Math.cos(a), y + r * Math.sin(a), size * (0.05 + 0.12 * scatter(seed + i + 70))];
      ctx.moveTo(px + d, py);
      ctx.arc(px, py, d, 0, TAU);
    }
    // One that runs down.
    const run = x + size * 0.4 * (scatter(seed) - 0.5);
    ctx.rect(run, y, size * 0.13, size * (1 + 1.2 * scatter(seed + 3)));
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------- What flies ----------

  private fruit(f: Fruit, now: number, field: Field): void {
    const { ctx } = this;
    const size = SIZE[f.kind] * field.scale;
    if (f.done !== null) return this.halves(f, now, size);
    const { x, y } = placeAt(f, now);
    const chopped = f.cuts.at(-1);
    const shake = chopped ? Math.max(0, 1 - (now - chopped.at) / 30) * 0.12 * Math.sin(now * 0.9) : 0;
    ctx.save();
    ctx.translate(x + shake, -y);
    ctx.rotate(f.kind === 'nest' ? 0.16 * Math.sin(now / 14) : this.turn(f, now) + shake);
    ctx.scale(size, size);
    this.whole(f.kind, now);
    for (const cut of f.cuts) {
      ctx.save();
      ctx.clip(SHAPES[f.kind]);
      ctx.rotate(-cut.angle - this.turn(f, cut.at));
      this.line([{ x: -1.3, y: 0 }, { x: 1.3, y: 0 }], this.c['flesh-pumpkin'], 0.16);
      ctx.restore();
    }
    ctx.restore();
    if (chopped) this.juice(chopped, f, now, size * 0.6);
  }

  private turn(f: Fruit, at: number): number {
    return (f.spin * (at - f.born)) / TICKS_PER_SECOND * (f.kind === 'pumpkin' ? 0.12 : 1);
  }

  private whole(kind: Kind, now: number): void {
    const { ctx, c } = this;
    const look = LOOKS[kind];
    const path = SHAPES[kind];
    if (kind !== 'plum' && kind !== 'nest') {
      this.line([{ x: 0, y: kind === 'pear' ? -1 : -0.7 }, { x: 0.12, y: kind === 'pear' ? -1.42 : -1.16 }], c.ink, kind === 'pumpkin' ? 0.34 : 0.2);
      if (kind === 'pumpkin') this.line([{ x: 0, y: -0.7 }, { x: 0.12, y: -1.14 }], c['tree-dark'], 0.18);
    }
    this.shape(path, c[look.skin], c.ink, INK * 2.6);
    ctx.save();
    ctx.clip(path);
    if (kind === 'nest') {
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(0, -1.25 + i * 0.38, 1.1, 0.3, 0, 0, Math.PI);
        ctx.strokeStyle = c['nest-dark'];
        ctx.lineWidth = 0.1;
        ctx.stroke();
      }
      this.disc(0.12, 0.5, 0.25, c.ink, 0.2);
    } else if (kind === 'pumpkin') {
      for (const x of [-0.62, 0, 0.62]) {
        ctx.beginPath();
        ctx.ellipse(x * 0.9, 0.04, x ? 0.38 : 0.3, 0.92, 0, 0, TAU);
        ctx.strokeStyle = c['pumpkin-dark'];
        ctx.lineWidth = 0.08;
        ctx.stroke();
      }
    } else {
      // The side away from the light, then the light.
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.rect(-2, -2, 4, 4);
      ctx.ellipse(-0.22, -0.2, 1, 1.05, 0, 0, TAU, true);
      ctx.fillStyle = c[look.dark];
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.rotate(-0.5);
      this.disc(-0.1, kind === 'pear' ? 0.15 : -0.6, 0.2, c.white, 0.11);
    }
    ctx.restore();
    if (kind === 'apple' || kind === 'pear' || kind === 'golden') {
      const top = kind === 'pear' ? -1.22 : -0.94;
      const leaf = new Path2D(`M.08 ${top}q.2-.34.62-.26q-.14.42-.62.26z`);
      this.shape(leaf, c.leaf, c.ink, INK * 2);
    }
    if (kind === 'golden') {
      for (let i = 0; i < 3; i++) {
        const a = now / 40 + (i * TAU) / 3;
        const r = 0.16 + 0.1 * Math.sin(now / 9 + i * 2);
        const [x, y] = [1.35 * Math.cos(a), 1.35 * Math.sin(a)];
        this.shape(new Path2D(`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`), c.white, c['gold-dark'], 0.07);
      }
    }
    if (kind === 'nest') for (let i = 0; i < 3; i++) this.wasp(1.35 * Math.cos(now / 11 + i * 2.1), 0.8 * Math.sin(now / 8 + i * 2.4), Math.sin(now / 11 + i * 2.1) > 0 ? -1 : 1, 1);
  }

  private wasp(x: number, y: number, way: number, size: number): void {
    const { ctx, c } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(way * size, size);
    ctx.globalAlpha = 0.8;
    this.disc(-0.02, -0.15, 0.09, c.white, 0.14);
    ctx.globalAlpha = 1;
    this.disc(0, 0, 0.2, c.ink, 0.14);
    this.disc(0, 0, 0.15, c.wasp, 0.09);
    this.line([{ x: 0.02, y: -0.08 }, { x: 0.02, y: 0.08 }], c.ink, 0.05);
    ctx.restore();
  }

  /** What is inside, cut in two. */
  private inside(kind: Kind): void {
    const { ctx, c } = this;
    const look = LOOKS[kind];
    this.shape(SHAPES[kind], c[look.skin], c.ink, INK * 2.6);
    ctx.save();
    ctx.scale(0.84, 0.86);
    this.shape(SHAPES[kind], c[look.flesh]);
    ctx.restore();
    if (kind === 'plum') this.disc(0, 0, 0.3, c['plum-dark'], 0.42);
    else if (kind === 'nest') for (let i = 0; i < 9; i++) this.disc(((i % 3) - 1) * 0.42, (Math.floor(i / 3) - 1) * 0.42, 0.15, c.ink);
    else {
      const far = kind === 'pumpkin' ? 0.46 : 0.17;
      for (let i = 0; i < (kind === 'pumpkin' ? 9 : 4); i++) {
        const a = (i / (kind === 'pumpkin' ? 9 : 4)) * TAU + 0.6;
        this.disc(far * Math.cos(a) * 1.3, (kind === 'pear' ? 0.4 : 0.02) + far * Math.sin(a), 0.055, kind === 'pumpkin' ? c.flesh : c.trunk, 0.09);
      }
    }
  }

  private halves(f: Fruit, now: number, size: number): void {
    const { ctx } = this;
    const cut = f.cuts.at(-1)!;
    const t = (now - cut.at) / TICKS_PER_SECOND;
    const rising = (f.vy - (f.gravity * (cut.at - f.born)) / TICKS_PER_SECOND) * 0.35;
    const [nx, ny] = [-Math.sin(cut.angle), Math.cos(cut.angle)];
    for (const side of [-1, 1]) {
      ctx.save();
      const x = cut.x + (f.vx * 0.4 + side * nx * 2.4) * t;
      const y = cut.y + (rising + side * ny * 2) * t - 6 * t * t;
      ctx.translate(x + side * nx * 0.05, -y - side * ny * 0.05);
      ctx.rotate(side * t * 2.2);
      ctx.scale(size, size);
      // One side of the line that the blade took.
      ctx.save();
      ctx.rotate(-cut.angle);
      ctx.beginPath();
      ctx.rect(-3, side > 0 ? -3 : 0, 6, 3);
      ctx.restore();
      ctx.clip();
      ctx.rotate(this.turn(f, cut.at));
      this.inside(f.kind);
      ctx.restore();
    }
    this.juice(cut, f, now, size);
  }

  private juice(cut: Fruit['cuts'][number], f: Fruit, now: number, size: number): void {
    const t = (now - cut.at) / TICKS_PER_SECOND;
    if (t > 0.6) return;
    const color = this.c[LOOKS[f.kind].juice];
    this.ctx.globalAlpha = 1 - t / 0.6;
    for (let i = 0; i < 12; i++) {
      const seed = f.id * 13 + i;
      const a = cut.angle + (scatter(seed) - 0.5) * 2.4 + (i % 3 === 0 ? Math.PI : 0);
      const v = 2 + 6 * scatter(seed + 7);
      this.disc(cut.x + Math.cos(a) * v * t, -(cut.y + Math.sin(a) * v * t - 7 * t * t), size * (0.08 + 0.16 * scatter(seed + 3)) * (1 - t), color);
    }
    this.ctx.globalAlpha = 1;
  }

  private swarm(field: Field, now: number): void {
    for (let i = 0; i < 16; i++) {
      const [a, b] = [now / (17 + 9 * scatter(i)) + i * 1.7, now / (13 + 8 * scatter(i + 9)) + i];
      this.wasp(Math.cos(a) * field.lane * 0.8 * (0.4 + 0.6 * scatter(i + 3)), Math.sin(b) * field.h * 0.6 * (0.4 + 0.6 * scatter(i + 5)), Math.sin(a) > 0 ? -1 : 1, 1.5);
    }
  }

  // ---------- Hands and points ----------

  private trail({ seat, points, cutting }: Trail, field: Field, time: number): void {
    const { ctx } = this;
    const middle = field.middles[seat] ?? 0;
    const color = this.players[seat]!;
    const live = points.filter((p) => time - p.t < SHINE_MS);
    const tip = points.at(-1);
    if (!tip) return;
    ctx.save();
    ctx.translate(middle, 0);
    if (live.length > 1) {
      // Rounded off between the pictures of the camera, of which there are only a few in one swing.
      const curve: (Dot & { t: number })[] = [];
      for (let i = 0; i < live.length - 1; i++) {
        const [a, b, c, d] = [live[i - 1] ?? live[i]!, live[i]!, live[i + 1]!, live[i + 2] ?? live[i + 1]!];
        for (let k = 0; k < 6; k++) {
          const u = k / 6;
          const at = (p: number, q: number, r: number, z: number) => 0.5 * (2 * q + (r - p) * u + (2 * p - 5 * q + 4 * r - z) * u * u + (3 * q - p - 3 * r + z) * u ** 3);
          curve.push({ x: at(a.x, b.x, c.x, d.x), y: at(a.y, b.y, c.y, d.y), t: b.t + (c.t - b.t) * u });
        }
      }
      curve.push(tip);
      for (const [paint, wide] of [[this.c.ink, 0.5], [color, 0.38], [this.c.white, 0.17]] as const) {
        for (let i = 1; i < curve.length; i++) {
          const w = wide * clamp(1 - (time - curve[i]!.t) / SHINE_MS) * (i / curve.length) ** 0.5;
          if (w > 0.02) this.line([curve[i - 1]!, curve[i]!].map(({ x, y }) => ({ x, y: -y })), paint, w);
        }
      }
    }
    ctx.globalAlpha = clamp(2 - (time - tip.t) / 200);
    this.disc(tip.x, -tip.y, 0.25, this.c.ink);
    this.disc(tip.x, -tip.y, 0.19, color);
    this.disc(tip.x, -tip.y, cutting ? 0.13 : 0.07, this.c.white);
    ctx.restore();
  }

  private points(p: Player, now: number, field: Field): void {
    const edge = field.lane - 0.8;
    for (const f of p.fruit) {
      for (const cut of f.cuts) {
        const t = (now - cut.at) / TICKS_PER_SECOND;
        if (t < 0.9) this.words(cut.points > 0 ? `+${cut.points}` : `−${-cut.points}`, clamp(cut.x, -edge, edge), cut.y + 0.5 + t * 0.7, 0.62 * spring(t / 0.25), 1 - clamp((t - 0.5) / 0.4), cut.points > 0 ? this.c.white : this.c.wasp);
      }
    }
    for (const c of p.combos) {
      const t = (now - c.at) / TICKS_PER_SECOND;
      if (t < 1.3) this.words(`${c.n} in one go  +${c.n}`, clamp(c.x, 2.2 - field.lane, field.lane - 2.2), clamp(c.y - 0.4, -field.h + 1.5, field.h - 1.6) + t * 0.4, 0.78 * spring(t / 0.3) * Math.min(1, field.lane / 5), 1 - clamp((t - 0.9) / 0.4), this.c.gold);
    }
  }

  private words(text: string, x: number, y: number, size: number, alpha: number, color: string): void {
    const { ctx } = this;
    if (size < 0.02 || alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, -y);
    // Canvas text is laid out in whole pixels, so it is drawn large and shrunk.
    ctx.scale(size / 100, size / 100);
    ctx.font = `800 100px ${this.font}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 26;
    ctx.strokeStyle = this.c.ink;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
