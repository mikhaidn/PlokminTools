/** Draws the courtyard, the targets and the stars on a canvas. Reads state, never changes it. */
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import type { Field, Shape } from './field.ts';
import { FALL, fieldOf, placeAt, RINGS, RISE, seatsIn, SINK, SIZE, TICKS_PER_SECOND, type GameState, type Star, type Target } from './game.ts';
import type { Aim } from './pointer.ts';

export interface Mark extends Aim {
  seat: Seat;
  /** 0 to 1, for one that is fading. */
  strength: number;
  name: string;
}
export interface Frame {
  state: GameState;
  /** Fraction of a tick since `state`. */
  part: number;
  marks: readonly Mark[];
}

const COLORS = ['sky', 'sky-low', 'glow', 'moon', 'far', 'near', 'roof', 'roof-line', 'roof-edge', 'timber', 'timber-line', 'post', 'paper', 'paper-line', 'floor', 'under', 'yard', 'yard-line', 'fence', 'fence-line', 'rope', 'ink', 'straw', 'straw-line', 'chalk', 'red', 'cloth', 'edge', 'skin', 'gold', 'china', 'lantern'] as const;
type Colors = Record<(typeof COLORS)[number], string>;

const STAR = 0.36;
/** How much bigger a star is as it leaves the hand. */
const NEAR = 3.4;
const TAU = Math.PI * 2;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
/** Comes up a little too far, then settles. */
const spring = (v: number) => 1 - (1 - clamp(v)) ** 3 * Math.cos(clamp(v) * 5);
/** The same numbers every time, for things that only have to look scattered. */
const scatter = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1;

/** Where somebody stands, in a row along the bottom of the screen. */
function handOf(seat: Seat, s: GameState): number {
  const row = seatsIn(s);
  const apart = Math.min(2.2, (1.7 * fieldOf(s).w) / row.length);
  return (row.indexOf(seat) - (row.length - 1) / 2) * apart;
}

export class YardView {
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readonly c: Colors;
  private readonly players: readonly string[];
  private readonly font: string;
  private ratio = 1;
  private readonly sharp = new Sharpness();
  /** Pixels in a unit, and how far the canvas reaches from the middle, in units. */
  private zoom = 1;
  private ex = 8;
  private ey = 4.5;
  /** Everything behind the targets, which never changes. */
  private readonly back = document.createElement('canvas');
  private drawn = '';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--sk-${n}`).trim()])) as Colors;
    this.players = Array.from({ length: MOST_SEATS }, (_, n) => css.getPropertyValue(`--player-${n + 1}`).trim());
    this.font = css.fontFamily;
  }

  /** Where a point on the page is in the courtyard, -1 to 1. */
  aimAt(clientX: number, clientY: number, field: Field): Aim {
    const box = this.canvas.getBoundingClientRect();
    const zoom = Math.min(box.width / field.w, box.height / field.h) / 2;
    return { x: clamp((clientX - box.left - box.width / 2) / zoom / field.w, -1), y: clamp((box.top + box.height / 2 - clientY) / zoom / field.h, -1) };
  }

  draw(f: Frame): void {
    this.sharp.keepUp();
    const { state: s } = f;
    const field = fieldOf(s);
    this.fit(field, s.config.shape);
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.back, 0, 0);
    this.units();
    const now = s.tick + f.part;
    const depth = (t: Target) => (t.kind === 'ninja' ? 0.5 : 0) + ['roof', 'rope', 'post'].indexOf(field.places[t.place]?.on ?? (t.place === -1 ? 'roof' : 'rope'));
    for (const t of s.targets.toSorted((a, b) => depth(a) - depth(b) || b.y - a.y)) this.target(t, now, field);
    this.fence(field);
    for (const star of s.stars) if (star.landed) this.landed(star, now, field);
    for (const m of f.marks) this.mark(m, field);
    for (const t of s.targets) if (t.hit) this.points(t, now);
    for (const star of s.stars) if (!star.landed) this.flying(star, now, s);
    if (s.phase !== 'idle') for (const seat of seatsIn(s)) this.hand(seat, s, now);
  }

  private fit(field: Field, shape: Shape): void {
    const { canvas, back } = this;
    const ratio = this.sharp.ratio();
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const key = [w, h, ratio, shape].join();
    if (key === this.drawn || !w || !h) return;
    this.drawn = key;
    this.ratio = ratio;
    canvas.width = back.width = Math.round(w * ratio);
    canvas.height = back.height = Math.round(h * ratio);
    this.zoom = Math.min(w / field.w, h / field.h) / 2;
    this.ex = w / 2 / this.zoom;
    this.ey = h / 2 / this.zoom;
    const front = this.ctx;
    this.ctx = back.getContext('2d')!;
    this.units();
    this.yard(field);
    this.ctx = front;
  }

  /** From here on, everything is in units with y down, so heights are written as -y. */
  private units(): void {
    const k = this.zoom * this.ratio;
    this.ctx.setTransform(k, 0, 0, k, this.ex * k, this.ey * k);
    this.ctx.lineCap = this.ctx.lineJoin = 'round';
  }

  // ---------- Shapes ----------

  private box(x0: number, top: number, x1: number, bottom: number, fill: string | CanvasGradient): void {
    this.ctx.fillStyle = fill;
    this.ctx.fillRect(x0, -top, x1 - x0, top - bottom);
  }
  private disc(x: number, y: number, r: number, fill: string | null, line?: string, width = 0.07): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    this.paint(fill, line, width);
  }
  private path(d: string, fill: string | null, line?: string, width = 0.07): void {
    this.paint(fill, line, width, new Path2D(d));
  }
  private paint(fill: string | null, line: string | undefined, width: number, path?: Path2D): void {
    const { ctx } = this;
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = width;
      if (path) ctx.stroke(path);
      else ctx.stroke();
    }
    if (!fill) return;
    ctx.fillStyle = fill;
    if (path) ctx.fill(path);
    else ctx.fill();
  }
  private line(points: readonly (readonly [number, number])[], color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  // ---------- The courtyard ----------

  private yard(field: Field): void {
    const { ctx, c, ex, ey } = this;
    const { ridge, eaves, floor, w, h } = field;
    const sky = ctx.createLinearGradient(0, -Math.max(ey, h), 0, -ridge);
    sky.addColorStop(0, c.sky);
    sky.addColorStop(1, c['sky-low']);
    this.box(-ex, ey, ex, ridge - 0.2, sky);
    for (let i = 0; i < 70; i++) {
      ctx.globalAlpha = 0.25 + 0.6 * scatter(i + 0.3);
      this.disc((scatter(i) * 2 - 1) * ex, -(ridge + 1 + scatter(i + 90) * (ey - ridge)), 0.016 + 0.018 * scatter(i + 7), c.moon);
    }
    ctx.globalAlpha = 1;
    const moon = [w * 0.6, -(ridge + (h - ridge) * 0.46)] as const;
    const halo = ctx.createRadialGradient(...moon, 1, ...moon, 4.2);
    halo.addColorStop(0, c.glow);
    halo.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.5;
    this.box(-ex, ey, ex, ridge - 0.2, halo);
    ctx.globalAlpha = 1;
    this.disc(...moon, 1.25, c.moon);
    this.hills(ridge + 0.75, 1.1, c.far, 0.31);
    this.pagoda(-w * 0.6, ridge - 0.2);
    this.hills(ridge + 0.2, 0.75, c.near, 0.47);

    // The roof, with its rows of tiles.
    this.box(-ex, ridge, ex, eaves, c.roof);
    for (let x = -Math.ceil(ex / 0.32) * 0.32; x <= ex; x += 0.32) this.line([[x, -ridge], [x, -eaves]], c['roof-line'], 0.035);
    this.box(-ex, ridge + 0.13, ex, ridge - 0.06, c['roof-edge']);
    this.box(-ex, eaves + 0.06, ex, eaves - 0.09, c['roof-edge']);
    for (let x = -Math.ceil(ex / 0.32) * 0.32 + 0.16; x <= ex; x += 0.32) this.disc(x, -eaves + 0.02, 0.085, c['roof-line']);

    // The wall: dark timber, with paper screens lit from inside in every other bay.
    this.box(-ex, eaves - 0.09, ex, floor, c.timber);
    const bay = field.places[1]!.x - field.places[0]!.x;
    const bays = Math.ceil(ex / bay) + 1;
    for (let n = -bays; n <= bays; n++) {
      const [x0, x1] = [(n - 0.5) * bay, (n + 0.5) * bay];
      if (n % 2) this.screens(x0 + 0.24, x1 - 0.24, eaves - 0.42, floor + 0.42);
      else for (let y = eaves - 0.55; y > floor; y -= 0.42) this.line([[x0, -y], [x1, -y]], c['timber-line'], 0.03);
    }
    for (let n = -bays; n <= bays; n++) this.box((n + 0.5) * bay - 0.14, eaves - 0.09, (n + 0.5) * bay + 0.14, floor, c.post);
    const shade = ctx.createLinearGradient(0, -eaves + 0.09, 0, -eaves + 0.75);
    shade.addColorStop(0, 'rgb(10 8 30 / 0.6)');
    shade.addColorStop(1, 'rgb(10 8 30 / 0)');
    this.box(-ex, eaves - 0.09, ex, eaves - 0.75, shade);
    for (let n = -bays; n <= bays; n++) this.lantern((n + 0.5) * bay, -eaves + 0.62);

    // The floor in front of it, and raked gravel.
    this.box(-ex, floor, ex, floor - 0.2, c.floor);
    this.box(-ex, floor - 0.2, ex, floor - 0.45, c.under);
    this.box(-ex, floor - 0.45, ex, -ey, c.yard);
    for (let i = 0; i < 14; i++) {
      const y = floor - 0.62 - i * (0.13 + i * 0.016);
      this.line(Array.from({ length: 41 }, (_, k) => [((k / 40) * 2 - 1) * ex, -y + 0.05 * Math.sin(k * 0.7 + i * 0.4)] as const), c['yard-line'], 0.028 + i * 0.002);
    }
  }

  private hills(base: number, tall: number, color: string, step: number): void {
    const { ctx, ex } = this;
    ctx.beginPath();
    ctx.moveTo(-ex, 0);
    for (let x = -ex; x <= ex + 0.3; x += 0.25) ctx.lineTo(x, -(base + tall * (0.5 * Math.sin(x * step + step * 9) + 0.28 * Math.sin(x * step * 2.7 + 1) + 0.06 * Math.sin(x * 5))));
    ctx.lineTo(ex, 0);
    ctx.fillStyle = color;
    ctx.fill();
  }

  private pagoda(x: number, foot: number): void {
    const { c } = this;
    for (let i = 0; i < 4; i++) {
      const y = foot + 0.35 + i * 0.6;
      const half = 0.72 - i * 0.1;
      this.box(x - half * 0.62, y + 0.45, x + half * 0.62, y - 0.2, c.near);
      this.path(`M${x - half - 0.22} ${-y - 0.32}Q${x - half * 0.6} ${-y - 0.4} ${x - half * 0.45} ${-y - 0.62}H${x + half * 0.45}Q${x + half * 0.6} ${-y - 0.4} ${x + half + 0.22} ${-y - 0.32}Z`, c.near);
      if (i) this.box(x - 0.09, y + 0.22, x + 0.09, y + 0.02, c.paper);
    }
    this.line([[x, -foot - 2.6], [x, -foot - 3.35]], c.near, 0.06);
  }

  private screens(x0: number, x1: number, top: number, bottom: number): void {
    const { c } = this;
    this.box(x0, top, x1, bottom, c.paper);
    const cols = Math.round((x1 - x0) / 0.42);
    const rows = Math.round((top - bottom) / 0.42);
    for (let i = 0; i <= cols; i++) this.line([[x0 + ((x1 - x0) * i) / cols, -top], [x0 + ((x1 - x0) * i) / cols, -bottom]], c['paper-line'], i % 3 ? 0.03 : 0.07);
    for (let i = 0; i <= rows; i++) this.line([[x0, -top + ((top - bottom) * i) / rows], [x1, -top + ((top - bottom) * i) / rows]], c['paper-line'], i % rows ? 0.03 : 0.07);
  }

  private lantern(x: number, y: number): void {
    const { ctx, c } = this;
    const glow = ctx.createRadialGradient(x, y, 0.1, x, y, 0.95);
    glow.addColorStop(0, c.lantern);
    glow.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = glow;
    ctx.fillRect(x - 1, y - 0.7, 2, 1.7);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.ellipse(x, y, 0.2, 0.25, 0, 0, TAU);
    this.paint(c.lantern, c.ink, 0.06);
    this.line([[x - 0.1, y - 0.25], [x + 0.1, y - 0.25]], c.ink, 0.07);
    this.line([[x - 0.1, y + 0.25], [x + 0.1, y + 0.25]], c.ink, 0.07);
  }

  /** Bamboo along the front, over whatever stands behind it. */
  private fence({ h }: Field): void {
    const { c, ex, ey } = this;
    for (let x = -Math.ceil(ex / 0.3) * 0.3, i = 0; x <= ex; x += 0.3, i++) {
      const top = -h + 0.42 + 0.1 * scatter(i);
      this.box(x - 0.12, top, x + 0.12, -ey, c.fence);
      this.box(x + 0.05, top, x + 0.12, -ey, c['fence-line']);
    }
    this.line([[-ex, h - 0.2], [ex, h - 0.2]], c['fence-line'], 0.11);
  }

  // ---------- Targets ----------

  private target(t: Target, now: number, field: Field): void {
    const { ctx } = this;
    const { x, y } = placeAt(t, t.hit ? t.hit.at : now);
    const r = SIZE[t.kind];
    const on = t.kind === 'ninja' ? 'track' : field.places[t.place]!.on;
    const hurt = t.hit ? (now - t.hit.at) / FALL : 0;
    // It stands for a moment with the star in it, then goes over.
    const up = t.hit ? 1 - smooth((hurt - 0.5) / 0.35) : now > t.until ? 1 - smooth((now - t.until) / SINK) : on === 'track' ? 1 : spring((now - t.born) / RISE);
    if (up <= 0.01) return;
    const shake = t.hit ? Math.sin(hurt * 40) * 0.09 * (1 - clamp(hurt * 2.2)) : 0;

    ctx.save();
    if (on === 'rope') {
      // Let down from the eaves, and pulled up again.
      const top = -field.eaves + 0.09;
      ctx.beginPath();
      ctx.rect(-this.ex, top, 2 * this.ex, 2 * this.ey);
      ctx.clip();
      ctx.translate(x, top);
      ctx.rotate(shake * 0.8 + 0.02 * Math.sin(now / 50 + t.id));
      ctx.translate(0, -y - top - (1 - up) * (field.eaves - y + r + 0.2));
      this.line([[-0.3 * r, -9], [-0.3 * r, -0.5 * r]], this.c.rope, 0.055);
      this.line([[0.3 * r, -9], [0.3 * r, -0.5 * r]], this.c.rope, 0.055);
    } else {
      const foot = on === 'roof' ? -field.ridge : on === 'track' ? -y + r + 0.1 : field.h;
      ctx.translate(x, foot);
      ctx.rotate(shake * 0.5);
      ctx.scale(1, up);
      if (on !== 'track') this.line([[0, 0], [0, -y - foot]], this.c.post, 0.17);
      ctx.translate(0, -y - foot);
    }
    if (t.kind === 'round') this.round(r);
    else if (t.kind === 'ninja') this.ninja(r, Math.sign(t.vx), t.hit ? 0 : now);
    else if (t.kind === 'daruma') this.daruma(r);
    else this.cat(r, hurt, now);
    if (t.hit && t.kind !== 'cat') this.star(t.hit.dx, -t.hit.dy, STAR * 0.92, 0.5 + t.id, this.players[t.hit.seat]!);
    ctx.restore();
  }

  private round(r: number): void {
    const { c, ctx } = this;
    this.disc(0, 0, r - 0.04, c.straw, c.ink, 0.12);
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU;
      this.line([[Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7], [Math.cos(a + 0.12) * r * 0.9, Math.sin(a + 0.12) * r * 0.9]], c['straw-line'], 0.025);
    }
    ctx.globalAlpha = 1;
    this.disc(0, 0, r * RINGS[1].reach, c.chalk, c.ink, 0.05);
    this.disc(0, 0, r * RINGS[0].reach, c.red, c.ink, 0.05);
  }

  /** A painted board in the shape of somebody running. */
  private ninja(r: number, way: number, now: number): void {
    const { c, ctx } = this;
    ctx.save();
    ctx.scale(r * way, r);
    ctx.translate(0, -0.05 * Math.abs(Math.sin(now / 9)));
    const step = Math.sin(now / 9) * 0.32;
    const limbs = [[[-0.05, 0.4], [0.28 + step, 0.68], [0.22 + step * 1.3, 1.02]], [[0.05, 0.4], [-0.22 - step, 0.7], [-0.42 - step * 1.3, 0.98]], [[-0.1, 0.02], [-0.5, 0.2], [-0.72, 0.02]], [[0.12, 0.05], [0.5, 0.28], [0.74, 0.08]]] as const;
    const scarf = 'M-0.2 -0.2Q-0.6 -0.34 -0.98 -0.12L-0.9 0.04Q-0.55 -0.12 -0.18 -0.02Z';
    const body = 'M-0.3 -0.12Q0 -0.22 0.32 -0.1L0.22 0.52Q0 0.62 -0.24 0.5Z';
    // The pale edge of the board first, all the way round.
    for (const l of limbs) this.line(l, c.edge, 0.42);
    this.path(scarf, c.edge, c.edge, 0.16);
    this.path(body, c.edge, c.edge, 0.2);
    this.disc(0.06, -0.52, 0.5, c.edge);
    for (const l of limbs) this.line(l, c.cloth, 0.25);
    this.path(scarf, c.red);
    this.path(body, c.cloth);
    this.path('M-0.27 0.2H0.27L0.25 0.36H-0.26Z', c.red);
    this.disc(0.06, -0.52, 0.41, c.cloth);
    this.path('M-0.22 -0.66H0.45Q0.5 -0.5 0.42 -0.42H-0.18Q-0.3 -0.54 -0.22 -0.66Z', c.skin);
    this.disc(0.12, -0.54, 0.055, c.ink);
    this.disc(0.34, -0.54, 0.055, c.ink);
    this.line([[0.03, -0.68], [0.18, -0.63]], c.ink, 0.05);
    this.line([[0.43, -0.68], [0.29, -0.63]], c.ink, 0.05);
    ctx.restore();
  }

  private daruma(r: number): void {
    const { c, ctx } = this;
    ctx.save();
    ctx.scale(r, r);
    this.path('M0 -0.95C0.62 -0.95 0.95 -0.5 0.95 0.1C0.95 0.66 0.6 0.95 0 0.95C-0.6 0.95 -0.95 0.66 -0.95 0.1C-0.95 -0.5 -0.62 -0.95 0 -0.95Z', c.red, c.ink, 0.2);
    ctx.beginPath();
    ctx.ellipse(0, -0.2, 0.62, 0.48, 0, 0, TAU);
    this.paint(c.skin, c.gold, 0.12);
    this.disc(-0.25, -0.2, 0.17, c.chalk, c.ink, 0.05);
    this.disc(0.25, -0.2, 0.17, c.chalk, c.ink, 0.05);
    this.disc(-0.22, -0.18, 0.08, c.ink);
    this.line([[-0.42, -0.46], [-0.12, -0.42]], c.ink, 0.1);
    this.line([[0.42, -0.46], [0.12, -0.42]], c.ink, 0.1);
    this.line([[-0.14, 0.12], [0.14, 0.12]], c.ink, 0.07);
    this.path('M-0.5 0.52Q-0.2 0.78 0 0.5Q0.2 0.78 0.5 0.52', null, c.gold, 0.1);
    ctx.restore();
  }

  /** China, so it breaks. */
  private cat(r: number, hurt: number, now: number): void {
    const { c, ctx } = this;
    const pieces = hurt ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : [[0, 0]];
    for (const [sx, sy] of pieces as [number, number][]) {
      ctx.save();
      if (hurt) {
        const go = hurt * 1.6;
        ctx.globalAlpha = clamp(2.4 - hurt * 3);
        ctx.translate(sx * go * 0.7, sy * go * 0.35 + go * go * 0.9);
        ctx.rotate(sx * go * 0.7);
        ctx.beginPath();
        ctx.rect(sx < 0 ? -2 : 0, sy < 0 ? -2 : 0, 2, 2);
        ctx.clip();
      }
      ctx.scale(r, r);
      const paw = hurt ? 0 : Math.sin(now / 22) * 0.12;
      this.path(`M0.55 0.1Q0.95 ${-0.25 + paw} 0.86 ${-0.62 + paw}`, null, c.ink, 0.46);
      this.path(`M0.55 0.1Q0.95 ${-0.25 + paw} 0.86 ${-0.62 + paw}`, null, c.china, 0.32);
      this.path('M-0.62 0.98Q-0.8 0.2 0 0.12Q0.8 0.2 0.62 0.98Z', c.china, c.ink, 0.16);
      this.path('M-0.62 -0.36L-0.6 -1L-0.2 -0.76Q0 -0.8 0.2 -0.76L0.6 -1L0.62 -0.36Q0.62 0.22 0 0.22Q-0.62 0.22 -0.62 -0.36Z', c.china, c.ink, 0.16);
      this.path('M-0.52 -0.62L-0.52 -0.84L-0.36 -0.72ZM0.52 -0.62L0.52 -0.84L0.36 -0.72Z', c.red);
      this.path('M-0.38 -0.32Q-0.27 -0.44 -0.16 -0.32M0.16 -0.32Q0.27 -0.44 0.38 -0.32', null, c.ink, 0.07);
      this.path('M-0.07 -0.18H0.07L0 -0.1ZM0 -0.1Q-0.08 0.02 -0.17 -0.05M0 -0.1Q0.08 0.02 0.17 -0.05', c.red, c.ink, 0.045);
      this.path('M-0.42 0.2Q0 0.36 0.42 0.2', null, c.red, 0.13);
      this.disc(0, 0.5, 0.2, c.gold, c.ink, 0.07);
      this.line([[0, 0.42], [0, 0.58]], c.ink, 0.05);
      ctx.restore();
    }
  }

  /** What a hit was worth, rising from it in the colour of whoever threw. */
  private points(t: Target, now: number): void {
    const { ctx } = this;
    const { hit } = t;
    const age = (now - hit!.at) / FALL;
    if (age >= 1) return;
    const { x, y } = placeAt(t, hit!.at);
    const color = this.players[hit!.seat]!;
    if (age < 0.3) {
      ctx.globalAlpha = 1 - age / 0.3;
      const reach = SIZE[t.kind] + 0.15 + age * 1.6;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + t.id;
        this.line([[x + Math.cos(a) * reach, -y + Math.sin(a) * reach], [x + Math.cos(a) * (reach + 0.28), -y + Math.sin(a) * (reach + 0.28)]], color, 0.1);
      }
    }
    ctx.globalAlpha = clamp((1 - age) * 4);
    const words = hit!.points > 0 ? `+${hit!.points}` : `−${-hit!.points}`;
    this.words(words, x, -Math.min(y + 0.5 + smooth(age * 1.6) * 0.75, this.ey - 1), 0.5 + 0.35 * spring(age * 5) + (hit!.points > 4 ? 0.2 : 0), color);
    ctx.globalAlpha = 1;
  }

  private words(text: string, x: number, y: number, size: number, color: string): void {
    const { ctx, c } = this;
    // Letters this small in units lose their spacing, so they are set in pixels.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.01, 0.01);
    ctx.font = `800 ${size * 100}px ${this.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = size * 24;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // ---------- Stars and marks ----------

  private star(x: number, y: number, r: number, turn: number, color: string): void {
    const { ctx, c } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(r, r);
    this.path('M0 -1Q0.14 -0.4 0.3 -0.3Q0.4 -0.14 1 0Q0.4 0.14 0.3 0.3Q0.14 0.4 0 1Q-0.14 0.4 -0.3 0.3Q-0.4 0.14 -1 0Q-0.4 -0.14 -0.3 -0.3Q-0.14 -0.4 0 -1Z', color, c.ink, 0.26);
    this.path('M0 -1Q0.14 -0.4 0.3 -0.3L0 0ZM1 0Q0.4 0.14 0.3 0.3L0 0ZM0 1Q-0.14 0.4 -0.3 0.3L0 0ZM-1 0Q-0.4 -0.14 -0.3 -0.3L0 0Z', 'rgb(255 255 255 / 0.45)');
    this.disc(0, 0, 0.16, c.ink);
    ctx.restore();
  }

  /** Straight ahead and away: fast at first on the screen, then slower as it gets further. */
  private pathOf(star: Star, share: number, s: GameState): { x: number; y: number; scale: number } {
    const scale = NEAR / (1 + (NEAR - 1) * clamp(share));
    const near = (scale - 1) / (NEAR - 1);
    const from = { x: handOf(star.seat, s), y: this.ey + 0.6 };
    return { x: star.x + (from.x - star.x) * near, y: -star.y + (from.y + star.y) * near - Math.sin(clamp(share) * Math.PI) * 0.35, scale };
  }

  private flying(star: Star, now: number, s: GameState): void {
    const { ctx } = this;
    const share = (now - star.from) / (star.lands - star.from);
    const color = this.players[star.seat]!;
    ctx.lineCap = 'butt'; // round ends would show through each other
    for (let i = 5; i > 0; i--) {
      const [a, b] = [this.pathOf(star, share - i * 0.05, s), this.pathOf(star, share - (i - 1) * 0.05, s)];
      ctx.globalAlpha = 0.5 * (1 - i / 6);
      this.line([[a.x, a.y], [b.x, b.y]], color, STAR * 0.7 * b.scale * (1 - i / 7));
    }
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
    const p = this.pathOf(star, share, s);
    this.star(p.x, p.y, STAR * p.scale, (now / TICKS_PER_SECOND) * 26, color);
  }

  private landed(star: Star, now: number, { ridge }: Field): void {
    const { ctx } = this;
    const age = (now - star.lands) / TICKS_PER_SECOND;
    ctx.globalAlpha = clamp((1.6 - age) * 3);
    // Over the roof there is nothing to stick in.
    if (star.landed === 'wall' && star.y > ridge) this.star(star.x, -star.y - age * 0.8, STAR * 0.9 * clamp(1 - age * 1.6), age * 26, this.players[star.seat]!);
    else if (star.landed === 'wall') this.star(star.x, -star.y, STAR * 0.9, star.lands, this.players[star.seat]!);
    else this.star(star.x + age * 1.4, -star.y - age * 2.4 + age * age * 9, STAR * 0.9, age * 14, this.players[star.seat]!);
    ctx.globalAlpha = 1;
  }

  private mark({ seat, x, y, strength, name }: Mark, field: Field): void {
    const { ctx, c } = this;
    const [px, py] = [x * field.w, -y * field.h];
    ctx.globalAlpha = strength;
    for (const [color, width] of [[c.ink, 0.17], [this.players[seat]!, 0.085]] as const) {
      this.disc(px, py, 0.36, null, color, width);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) this.line([[px + dx * 0.27, py + dy * 0.27], [px + dx * 0.52, py + dy * 0.52]], color, width);
    }
    this.disc(px, py, 0.065, this.players[seat]!, c.ink, 0.06);
    if (name) this.words(name, px, py > this.ey - 1.1 ? py - 0.74 : py + 0.74, 0.3, this.players[seat]!);
    ctx.globalAlpha = 1;
  }

  /** The next star, waiting at the bottom of the screen. */
  private hand(seat: Seat, s: GameState, now: number): void {
    const p = s.players[seat]!;
    const ready = smooth(1 - (p.readyAt - now) / 20);
    this.star(handOf(seat, s), this.ey - 0.1 + (1 - ready) * 0.9, STAR * 1.5, seat, this.players[seat]!);
  }
}
