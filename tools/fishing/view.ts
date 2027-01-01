/**
 * Draws the lake on a canvas, seen from above and behind the pier. Reads state, never changes it.
 *
 * Metres: x to the right along the pier, z out over the lake, y up.
 */
import type { V3 } from '../../src/motion/quat.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import { kilos, lengthOf, SPECIES, type Kind } from './fish.ts';
import { airTime, FURTHEST, landing, placeOf, TICKS_PER_SECOND, type Fish, type LakeState, type Line } from './lake.ts';

export interface RodLook {
  /** Which way the phone points (right, ahead, up), or null when it isn't moving a rod. */
  arm: V3 | null;
  /** Where the next cast is aimed, or null when nobody is about to make one. */
  aim: number | null;
  /** The keyboard's meter, 0 to 1. */
  meter: number | null;
}

export interface Frame {
  state: LakeState;
  /** Fraction of a tick since `state`. */
  part: number;
  looks: readonly RodLook[];
}

interface XY {
  x: number;
  y: number;
}

/** The far bank, and how quickly things get smaller on the way there. */
const BANK = 29;
const DEPTH = 32;
/** Shares of the height: the far bank and the edge of the pier. */
const BANK_Y = 0.2;
const PIER_Y = 0.79;
const FEET_Y = 0.865;
/** Metres either side of the middle that must fit, at the pier. */
const HALF_WIDE = 9.4;
const ROD = 2.5;
/** Fish are flatter than the water they swim in would have them, or nobody could tell which way they go. */
const FLAT = 0.5;
/** A fish is held up for this long. */
const PROUD = 2.6 * TICKS_PER_SECOND;

const COLORS = ['sky', 'sky-low', 'sun', 'hill-1', 'hill-2', 'hill-3', 'tree', 'bank', 'water-far', 'water', 'water-near', 'glint', 'shadow', 'foam', 'wood', 'wood-dark', 'seam', 'post', 'reed', 'reed-head', 'pad', 'house', 'roof', 'letters', 'ink', 'skin', 'sleeve', 'trousers', 'hat', 'rod', 'line', 'danger', 'calm'] as const;
type Colors = Record<(typeof COLORS)[number], string>;

/** Seen from the side, held up: back, belly and fins. */
const COATS: Record<Kind, readonly [back: string, belly: string, fin: string]> = {
  perch: ['#6f8f3c', '#e7dc8f', '#f0702e'],
  trout: ['#b98456', '#f6dcb4', '#d95f4b'],
  pike: ['#4f7d4a', '#dfe6b6', '#a4633a'],
  catfish: ['#5b5a72', '#cfc9d2', '#47465c'],
  sturgeon: ['#4a5d78', '#e6ecef', '#35455c'],
};

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
/** The same every time for the same number. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

export class LakeView {
  private readonly canvas: HTMLCanvasElement;
  private readonly screen: CanvasRenderingContext2D;
  /** What is being drawn on: the screen, or the picture of everything that keeps still. */
  private ctx: CanvasRenderingContext2D;
  private readonly still = document.createElement('canvas');
  private readonly c: Colors;
  private readonly players: readonly string[];
  private readonly font: string;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private ratio = 1;
  private readonly sharp = new Sharpness();
  private w = 0;
  private h = 0;
  /** Pixels per metre at the pier, and for people, who stay big enough to see on a phone. */
  private near = 1;
  private person = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.screen = this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--fi-${n}`).trim()])) as Colors;
    this.players = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => css.getPropertyValue(`--player-${n}`).trim());
    this.font = css.fontFamily;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    this.ratio = this.sharp.ratio();
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.near = Math.min(this.h * 0.095, this.w / 2 / HALF_WIDE);
    this.person = Math.max(this.near, this.h * 0.062);
    for (const c of [this.canvas, this.still]) {
      c.width = Math.max(1, Math.round(this.w * this.ratio));
      c.height = Math.max(1, Math.round(this.h * this.ratio));
    }
    this.ctx = this.still.getContext('2d')!;
    this.ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.ctx.lineCap = this.ctx.lineJoin = 'round';
    this.scenery();
    this.ctx = this.screen;
  }

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.resize();
    const { ctx } = this;
    const { state: s } = f;
    const time = (s.tick + f.part) / TICKS_PER_SECOND;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.still, 0, 0);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.lineCap = ctx.lineJoin = 'round';
    this.glints(this.calm.matches ? 0 : time);

    for (const fish of s.fish) this.shadow(fish, s, time);
    if (s.phase === 'ready' || s.phase === 'fishing') s.lines.forEach((l, seat) => l.phase === 'in' && this.aimLine(s, seat, f.looks[seat]!));
    this.pier();
    s.lines.forEach((l, seat) => this.angler(f, l, seat, time));
    s.lines.forEach((l, seat) => this.proud(s, l, seat, f.part));
  }

  // ---------- Where things are ----------

  private scaleAt(z: number): number {
    return (this.near * DEPTH) / (z + DEPTH);
  }
  private at(x: number, z: number, y = 0): XY {
    // Straight lines stay straight: the same perspective in both directions.
    const far = 1 - DEPTH / (z + DEPTH);
    const end = 1 - DEPTH / (BANK + DEPTH);
    const s = this.scaleAt(z);
    return { x: this.w / 2 + x * s, y: this.h * mix(PIER_Y, BANK_Y, far / end) - y * s };
  }

  private path(points: readonly XY[], fill: string | CanvasGradient): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  private oval(p: XY, rx: number, ry: number, fill: string): void {
    this.ctx.beginPath();
    this.ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
    this.ctx.fillStyle = fill;
    this.ctx.fill();
  }
  private stroke(points: readonly XY[], width: number, color: string): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // ---------- What keeps still ----------

  private scenery(): void {
    const { ctx, c, w, h } = this;
    const bank = h * BANK_Y;
    const sky = ctx.createLinearGradient(0, 0, 0, bank);
    sky.addColorStop(0, c.sky);
    sky.addColorStop(1, c['sky-low']);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, bank + 1);
    const sun = { x: w * 0.68, y: bank * 0.62 };
    this.oval(sun, h * 0.055, h * 0.055, c.sun);

    const hill = (base: number, high: number, waves: number, seed: number, color: string) => {
      const points: XY[] = [{ x: 0, y: bank }];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * waves + seed;
        points.push({ x: (w * i) / 48, y: bank - h * (base + high * (0.55 + 0.3 * Math.sin(a) + 0.15 * Math.sin(a * 2.7 + seed))) });
      }
      this.path([...points, { x: w, y: bank }], color);
    };
    hill(0.035, 0.1, 3.1, 0.4, c['hill-1']);
    hill(0.02, 0.07, 4.3, 2.2, c['hill-2']);
    hill(0.008, 0.035, 6.1, 4, c['hill-3']);

    const house = { x: w * 0.27, w: h * 0.13, h: h * 0.042 };
    const trees = Math.ceil(w / (h * 0.026));
    for (let i = 0; i < trees; i++) {
      const x = (i + chance(i) * 0.8) * h * 0.026;
      const tall = h * (0.022 + 0.035 * chance(i + 50) ** 2);
      if (Math.abs(x - house.x) < house.w * 0.62) continue;
      const wide = tall * 0.3;
      this.path([{ x: x - wide, y: bank }, { x, y: bank - tall }, { x: x + wide, y: bank }], c.tree);
    }
    ctx.fillStyle = c.house;
    ctx.fillRect(house.x - house.w / 2, bank - house.h, house.w, house.h);
    this.path([{ x: house.x - house.w * 0.56, y: bank - house.h }, { x: house.x - house.w * 0.42, y: bank - house.h * 1.75 }, { x: house.x + house.w * 0.42, y: bank - house.h * 1.75 }, { x: house.x + house.w * 0.56, y: bank - house.h }], c.roof);
    ctx.fillStyle = c.letters;
    ctx.font = `700 ${h * 0.018}px ${this.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P L O K M I N', house.x, bank - house.h * 0.5);

    const water = ctx.createLinearGradient(0, bank, 0, h * PIER_Y);
    water.addColorStop(0, c['water-far']);
    water.addColorStop(0.22, c.water);
    water.addColorStop(1, c['water-near']);
    ctx.fillStyle = water;
    ctx.fillRect(0, bank, w, h - bank);
    // The hills and the sun in the water.
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = c['hill-3'];
    ctx.fillRect(0, bank, w, h * 0.016);
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.bank;
    ctx.fillRect(0, bank - h * 0.004, w, h * 0.008);
    for (let i = 0; i < 9; i++) {
      ctx.globalAlpha = 0.6 * (1 - i / 9);
      const wide = h * (0.05 + 0.012 * i) * (0.6 + 0.5 * chance(i + 7));
      this.oval({ x: sun.x + h * 0.02 * (chance(i) - 0.5), y: bank + h * (0.014 + 0.017 * i) }, wide, h * 0.0024, c.sun);
    }
    ctx.globalAlpha = 1;

    for (const [x, z, r] of [[-13.5, 19, 0.7], [-12.4, 18.2, 0.5], [-12.9, 20.5, 0.45], [14.2, 24, 0.7], [15.3, 23, 0.55], [12.6, 9.5, 0.6], [13.6, 8.6, 0.75]] as const) {
      const p = this.at(x, z);
      const s = this.scaleAt(z);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.ellipse(p.x, p.y, r * s, r * s * 0.42, 0, 0.5, Math.PI * 2 + 0.05);
      ctx.fillStyle = c.pad;
      ctx.fill();
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 13; i++) {
        const foot = { x: w / 2 + side * (w / 2 - h * (0.005 + 0.13 * chance(i + side * 20) ** 1.6)), y: h * (0.62 + 0.17 * chance(i * 3 + side)) };
        const tall = h * (0.1 + 0.09 * chance(i + 31 * side));
        const top = { x: foot.x - side * tall * (0.05 + 0.22 * chance(i + 9)), y: foot.y - tall };
        this.stroke([foot, top], h * 0.0045, c.reed);
        if (i % 3 === 0) this.stroke([top, { x: top.x + side * tall * 0.02, y: top.y + tall * 0.2 }], h * 0.011, c['reed-head']);
      }
    }
  }

  private pier(): void {
    const { ctx, c, w, h } = this;
    const edge = h * PIER_Y;
    const rim = h * 0.02;
    // Its shadow on the water, then the boards.
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, edge - h * 0.012, w, h * 0.02);
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.wood;
    ctx.fillRect(0, edge, w, h - edge);
    ctx.lineWidth = Math.max(1, h * 0.002);
    ctx.strokeStyle = c.seam;
    ctx.beginPath();
    const board = this.near * 0.62;
    for (let i = -Math.ceil(w / 2 / board); i * board < w / 2; i++) {
      ctx.moveTo(w / 2 + i * board, edge + rim);
      ctx.lineTo(w / 2 + i * board * 1.16, h);
    }
    ctx.stroke();
    ctx.fillStyle = c['wood-dark'];
    ctx.fillRect(0, edge, w, rim);
    for (let x = w / 2 - Math.ceil(w / 2 / (this.near * 4.4)) * this.near * 4.4 + this.near * 2.2; x < w + this.near; x += this.near * 4.4) {
      const r = this.near * 0.2;
      ctx.fillStyle = c.post;
      ctx.fillRect(x - r, edge - h * 0.035, r * 2, h * 0.055);
      this.oval({ x, y: edge - h * 0.035 }, r, r * 0.45, c.wood);
    }
  }

  // ---------- Water and fish ----------

  private glints(time: number): void {
    const { ctx, c } = this;
    ctx.strokeStyle = c.glint;
    for (let i = 0; i < 46; i++) {
      const z = 1.5 + 27 * chance(i * 5 + 2);
      const life = (time * (0.16 + 0.1 * chance(i)) + chance(i + 90)) % 1;
      const x = (chance(i + 40) * 2 - 1) * 24 + Math.sin(time * 0.3 + i) * 0.4;
      const p = this.at(x, z);
      const long = this.scaleAt(z) * (0.35 + 0.7 * chance(i + 13)) * Math.sin(life * Math.PI);
      ctx.globalAlpha = 0.34 * Math.sin(life * Math.PI);
      ctx.lineWidth = Math.max(1, this.scaleAt(z) * 0.05);
      ctx.beginPath();
      ctx.moveTo(p.x - long, p.y);
      ctx.quadraticCurveTo(p.x, p.y - this.scaleAt(z) * 0.08, p.x + long, p.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** A fish under the water. On the hook its nose is at the line, otherwise its middle is where it is. */
  private shadow(fish: Fish, s: LakeState, time: number): void {
    const { ctx, c } = this;
    const line = fish.after === null ? null : s.lines[fish.after]!;
    const on = line?.phase === 'fight' || line?.phase === 'bite';
    const long = lengthOf(fish.kind, fish.weight);
    const size = this.scaleAt(fish.z);
    const p = this.at(fish.x, fish.z);
    const [cos, sin] = [Math.cos(fish.heading), Math.sin(fish.heading)];
    const busy = on ? (line!.run === null ? 12 : 26) : line ? 11 : 5;
    const swing = Math.sin(time * busy + fish.id * 2) * (on ? 0.16 : 0.08);
    const nose = on ? 0.05 : 0.5;
    /** `u` from the tail (0) to the nose (1), `v` to the side. */
    const spot = (u: number, v: number): XY => {
      const along = (u - 1 + nose) * long;
      const aside = v * long + swing * long * (1 - u) ** 1.6;
      return { x: p.x + (along * cos - aside * sin) * size, y: p.y - (along * sin + aside * cos) * size * FLAT };
    };
    const slim = fish.kind === 'pike' || fish.kind === 'sturgeon' ? 0.095 : 0.165;
    ctx.globalAlpha = fish.kind === 'sturgeon' ? 0.72 : 0.55;
    const half = [[0.16, 0.2], [0.3, 0.5], [0.5, 0.92], [0.68, 1], [0.84, 0.75], [0.95, 0.42], [1, 0.05]] as const;
    this.path([spot(0, 0.14), spot(0.09, 0.02), ...half.map(([u, v]) => spot(u, v * slim)), ...half.toReversed().map(([u, v]) => spot(u, -v * slim)), spot(0.09, -0.02), spot(0, -0.14), spot(0.045, 0)], c.shadow);
    // Fins to either side.
    for (const v of [1, -1]) this.path([spot(0.74, v * slim * 0.8), spot(0.58, v * slim * 1.6), spot(0.6, v * slim * 0.8)], c.shadow);
    ctx.globalAlpha = 1;
  }

  /** A ring that spreads and fades, `age` in seconds. */
  private ring(x: number, z: number, age: number, size = 1): void {
    if (age < 0 || age > 1) return;
    const { ctx, c } = this;
    const p = this.at(x, z);
    const r = this.scaleAt(z) * (0.2 + 1.1 * age ** 0.6) * size;
    ctx.globalAlpha = 0.8 * (1 - age);
    ctx.lineWidth = Math.max(1, this.scaleAt(z) * 0.07);
    ctx.strokeStyle = c.foam;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Drops thrown up, `age` from 0 to 1. */
  private drops(x: number, z: number, age: number, seed: number, high: number): void {
    if (age < 0 || age > 1) return;
    const s = this.scaleAt(z);
    for (let i = 0; i < 7; i++) {
      const p = this.at(x + (chance(seed + i) - 0.5) * 1.8 * age, z, high * (0.5 + chance(seed + i + 9)) * 4 * age * (1 - age));
      const r = Math.max(1.2, s * 0.07 * (1.2 - age));
      this.oval(p, r, r, this.c.foam);
    }
  }

  // ---------- People, rods and lines ----------

  /** Where somebody stands, in pixels from the left. */
  footX(seat: number, people: number): number {
    return this.w / 2 + placeOf(seat, people) * this.near;
  }
  private feet(s: LakeState, seat: number): XY {
    return { x: this.footX(seat, s.lines.length), y: this.h * FEET_Y };
  }

  private aimLine(s: LakeState, seat: number, look: RodLook): void {
    if (look.aim === null) return;
    const { ctx } = this;
    const from = placeOf(seat, s.lines.length);
    ctx.fillStyle = this.players[seat]!;
    for (let k = 0; k <= 1.001; k += 1 / 16) {
      const { x, z } = landing(from, { power: k, aim: look.aim });
      const p = this.at(x, z);
      const r = this.scaleAt(z) * 0.08;
      ctx.globalAlpha = 0.85 - 0.5 * k;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, Math.max(1.5, r), Math.max(1.2, r * 0.6), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (look.meter === null) return;
    const { x, z } = landing(from, { power: look.meter, aim: look.aim });
    const p = this.at(x, z);
    const r = this.scaleAt(z) * 0.55;
    ctx.lineWidth = Math.max(2, r * 0.22);
    ctx.strokeStyle = this.players[seat]!;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** The way a rod is held when no phone says so. */
  private posture(line: Line, look: RodLook, age: number): V3 {
    const side = Math.sin((look.aim ?? line.lean * 0.6) * 0.56);
    // Tipped back for the meter, and thrown forward as the line leaves.
    const up = look.meter !== null ? 1.75 : line.phase === 'air' ? mix(1.75, 0.35, smooth(age / 0.16)) : line.phase === 'fight' ? 1.05 : line.phase === 'bite' ? 0.5 : 0.65;
    return [side, Math.cos(up), Math.sin(up)];
  }

  private angler(f: Frame, line: Line, seat: number, time: number): void {
    const { ctx, c } = this;
    const { state: s } = f;
    const color = this.players[seat]!;
    const u = this.person;
    const foot = this.feet(s, seat);
    const age = (s.tick + f.part - line.since) / TICKS_PER_SECOND;
    const look = f.looks[seat]!;
    const [ax, ay, az] = look.arm ?? this.posture(line, look, age);
    const pulling = line.phase === 'fight' ? line.tension : line.phase === 'bite' ? 0.3 : 0;

    const body = { x: foot.x - u * 0.14, y: foot.y };
    this.oval({ x: body.x, y: foot.y + u * 0.02 }, u * 0.5, u * 0.12, 'rgb(0 0 0 / 0.25)');
    const hip = { x: body.x, y: foot.y - u * 0.72 };
    for (const side of [-1, 1]) this.stroke([{ x: hip.x + side * u * 0.11, y: hip.y }, { x: hip.x + side * u * 0.16, y: foot.y - u * 0.05 }], u * 0.2, c.trousers);
    const neck = { x: body.x - ax * u * 0.06, y: foot.y - u * 1.34 };

    // Both hands on the rod, in front of the body.
    const hand = { x: foot.x + u * 0.3 + ax * u * 0.25, y: foot.y - u * (0.98 + az * 0.12) };
    const long = ROD * u;
    const straight = { x: hand.x + ax * long, y: hand.y - (az * 0.92 + ay * 0.4) * long };
    const lure = this.lure(line, seat, straight, age, time);
    const reach = lure ? Math.hypot(lure.x - straight.x, lure.y - straight.y) || 1 : 1;
    const bend = pulling * 0.85 * u;
    const tip = lure ? { x: straight.x + ((lure.x - straight.x) / reach) * bend, y: straight.y + ((lure.y - straight.y) / reach) * bend + bend * 0.35 } : straight;

    if (lure) this.line(tip, lure, line);
    const butt = { x: hand.x - ax * u * 0.28, y: hand.y + (az * 0.92 + ay * 0.4) * u * 0.28 };
    const middle = { x: mix(hand.x, straight.x, 0.62), y: mix(hand.y, straight.y, 0.62) };
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.quadraticCurveTo(middle.x, middle.y, tip.x, tip.y);
    ctx.lineWidth = u * 0.085;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    ctx.lineWidth = u * 0.045;
    ctx.strokeStyle = c.rod;
    ctx.stroke();

    // Shirt and hat in the player's colour.
    ctx.beginPath();
    ctx.moveTo(neck.x - u * 0.27, neck.y + u * 0.02);
    ctx.lineTo(neck.x + u * 0.27, neck.y + u * 0.02);
    ctx.lineTo(hip.x + u * 0.21, hip.y + u * 0.06);
    ctx.lineTo(hip.x - u * 0.21, hip.y + u * 0.06);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = u * 0.12;
    ctx.stroke();
    ctx.fill();
    for (const side of [-1, 1]) this.stroke([{ x: neck.x + side * u * 0.28, y: neck.y + u * 0.08 }, { x: neck.x + side * u * 0.36, y: neck.y + u * 0.38 }, { x: hand.x - (side < 0 ? u * 0.05 : 0), y: hand.y + (side < 0 ? u * 0.08 : 0) }], u * 0.13, c.sleeve);
    this.stroke([butt, hand], u * 0.12, c.ink);
    this.oval({ x: hand.x, y: hand.y + u * 0.06 }, u * 0.12, u * 0.12, c.ink);
    this.oval(hand, u * 0.08, u * 0.08, c.skin);
    const head = { x: neck.x, y: neck.y - u * 0.22 };
    this.oval(head, u * 0.185, u * 0.2, c.skin);
    this.oval({ x: head.x, y: head.y - u * 0.05 }, u * 0.34, u * 0.115, c.hat);
    this.path([{ x: head.x - u * 0.2, y: head.y - u * 0.06 }, { x: head.x - u * 0.15, y: head.y - u * 0.27 }, { x: head.x + u * 0.15, y: head.y - u * 0.27 }, { x: head.x + u * 0.2, y: head.y - u * 0.06 }], c.hat);
    this.path([{ x: head.x - u * 0.205, y: head.y - u * 0.04 }, { x: head.x - u * 0.185, y: head.y - u * 0.12 }, { x: head.x + u * 0.185, y: head.y - u * 0.12 }, { x: head.x + u * 0.205, y: head.y - u * 0.04 }], color);

    if (line.phase === 'fight') this.gauge({ x: foot.x + u * 0.3, y: foot.y - u * 0.3 }, u, line, time);
  }

  /** Where the end of the line is on the screen, and everything in the water around it. */
  private lure(line: Line, seat: number, tip: XY, age: number, time: number): XY | null {
    const { ctx } = this;
    const color = this.players[seat]!;
    if (line.phase === 'in') return null;
    const { x, z } = line;
    const size = Math.max(this.scaleAt(z), this.h * 0.045) * 0.2;
    if (line.phase === 'air') {
      const k = clamp((age * TICKS_PER_SECOND) / airTime(line));
      const to = this.at(x, z);
      const p = { x: mix(tip.x, to.x, k), y: mix(tip.y, to.y, k) - Math.sin(k * Math.PI) * this.h * (0.05 + 0.1 * (z / FURTHEST)) };
      this.float(p, size, color);
      return p;
    }
    if (line.phase === 'fight') {
      const p = this.at(x, z);
      for (let i = 0; i < 2; i++) this.ring(x, z, (time * 1.5 + i / 2) % 1, 1.1);
      if (line.run !== null) {
        const beat = time * 2.6;
        this.drops(x, z, beat % 1, Math.floor(beat) * 13 + seat, 0.9);
      }
      this.float(p, size * 0.8, color, 0.5);
      return p;
    }
    if (line.phase === 'bite') {
      this.ring(x, z, (age * 1.8) % 1, 1.3);
      this.drops(x, z, age * 1.7, seat * 31, 0.8);
      const p = this.at(x, z);
      this.float({ x: p.x, y: p.y + size * 0.4 }, size * 0.8, color, 0.75);
      const hop = Math.abs(Math.sin(age * 9)) * size;
      ctx.font = `800 ${Math.max(26, this.h * 0.075)}px ${this.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = this.h * 0.011;
      ctx.strokeStyle = this.c.ink;
      ctx.strokeText('!', p.x, p.y - size * 2 - hop);
      ctx.fillStyle = color;
      ctx.fillText('!', p.x, p.y - size * 2 - hop);
      return p;
    }
    this.ring(x, z, age * 1.3);
    this.ring(x, z, age * 1.3 - 0.25);
    this.drops(x, z, age * 2, seat * 17 + (line.since % 100), 0.6);
    const nibbled = line.bitesAt !== null;
    if (nibbled) this.ring(x, z, (time * 1.3) % 1, 0.6);
    const p = this.at(x, z, Math.sin(time * (nibbled ? 13 : 2.2) + seat) * (nibbled ? 0.07 : 0.03));
    this.float(p, size, color);
    return p;
  }

  /** A float: the player's colour above, white below, sunk by `under`. */
  private float(p: XY, r: number, color: string, under = 0): void {
    const { ctx, c } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x - r * 3, p.y - r * 6, r * 6, r * 6 + r * 0.6 * (1 - under));
    ctx.clip();
    const y = p.y - r * 0.4 + under * r;
    ctx.lineWidth = r * 0.36;
    ctx.strokeStyle = c.ink;
    ctx.beginPath();
    ctx.moveTo(p.x, y - r);
    ctx.lineTo(p.x, y - r * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = c.foam;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, y, r, Math.PI, 0);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  private line(from: XY, to: XY, line: Line): void {
    const { ctx, c } = this;
    const tight = line.phase === 'fight' ? 0.5 + line.tension * 0.5 : line.phase === 'bite' ? 0.8 : 0;
    const sag = (1 - tight) * Math.hypot(to.x - from.x, to.y - from.y) * (line.phase === 'air' ? -0.08 : 0.16);
    const shake = line.phase === 'fight' ? Math.sin(performance.now() / 18) * line.tension ** 2 * this.h * 0.004 : 0;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo((from.x + to.x) / 2 + shake, (from.y + to.y) / 2 + sag, to.x, to.y);
    ctx.lineWidth = Math.max(1.25, this.h * 0.0022);
    ctx.strokeStyle = line.phase === 'fight' && line.tension > 0.65 ? c.danger : c.line;
    ctx.stroke();
  }

  /** How tight the line is, beside whoever holds it. */
  private gauge(p: XY, u: number, line: Line, time: number): void {
    const { ctx, c } = this;
    const tight = line.tension;
    const color = tight > 0.65 ? c.danger : line.run !== null ? c.sun : c.calm;
    const [x, tall] = [p.x + u * 0.32, u * 1.05];
    const top = p.y - tall;
    ctx.lineWidth = u * 0.2;
    ctx.strokeStyle = c.ink;
    ctx.beginPath();
    ctx.moveTo(x, p.y);
    ctx.lineTo(x, top);
    ctx.stroke();
    ctx.lineWidth = u * 0.11;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, p.y);
    ctx.lineTo(x, p.y - tall * tight);
    ctx.stroke();
    if (line.run === null) return;
    // An arrow for the way to lean.
    const way = -line.run;
    const a = { x: x + way * u * 0.07 * Math.sin(time * 12), y: top - u * 0.4 };
    const arrow = [{ x: a.x - way * u * 0.16, y: a.y - u * 0.2 }, { x: a.x + way * u * 0.16, y: a.y }, { x: a.x - way * u * 0.16, y: a.y + u * 0.2 }];
    this.stroke(arrow, u * 0.2, c.ink);
    this.stroke(arrow, u * 0.1, c.sun);
  }

  /** The last fish, out of the water and up over their head, with its name and weight. */
  private proud(s: LakeState, line: Line, seat: number, part: number): void {
    const last = line.catches.at(-1);
    const age = last ? s.tick + part - last.at : Infinity;
    if (!last || age > PROUD) return;
    const { ctx, c, person: u } = this;
    const foot = this.feet(s, seat);
    const up = smooth(age / (0.4 * TICKS_PER_SECOND));
    const long = Math.min(lengthOf(last.kind, last.weight) * u * 0.8, this.w * 0.4);
    const x = clamp(foot.x, long * 0.55, this.w - long * 0.55);
    const start = this.at(line.x, 1.7);
    const p = { x: mix(start.x, x, up), y: mix(start.y, foot.y - u * 2.15, up) - Math.sin(up * Math.PI) * u * 0.8 };
    ctx.globalAlpha = clamp((PROUD - age) / 12);
    this.fish(last.kind, p, long, Math.sin(age * 0.45) * 0.12 * (1 - clamp(age / 70)) - (1 - up) * 0.9);
    if (up === 1) {
      const text = `${SPECIES[last.kind].name} ${kilos(last.weight)}`;
      // Next to each other they have to fit side by side.
      const room = Math.abs(this.footX(1, s.lines.length) - this.footX(0, s.lines.length));
      const size = Math.max(12, Math.min(this.h * 0.03, s.lines.length > 1 ? room / 7.6 : Infinity));
      ctx.font = `700 ${size}px ${this.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const wide = ctx.measureText(text).width + size;
      const cx = clamp(p.x, wide / 2 + 6, this.w - wide / 2 - 6);
      const y = p.y - long * 0.17 - size * 1.15;
      ctx.fillStyle = c.ink;
      ctx.beginPath();
      ctx.roundRect(cx - wide / 2, y - size * 0.8, wide, size * 1.6, size * 0.5);
      ctx.fill();
      ctx.fillStyle = c.letters;
      ctx.fillText(text, cx, y + size * 0.05);
    }
    ctx.globalAlpha = 1;
  }

  /** From the side, nose to the right. */
  private fish(kind: Kind, p: XY, long: number, angle: number): void {
    const { ctx, c } = this;
    const [back, belly, fin] = COATS[kind];
    const deep = kind === 'pike' || kind === 'sturgeon' ? 0.11 : kind === 'perch' ? 0.19 : 0.15;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.scale(long, long);
    ctx.lineWidth = Math.max(0.012, 2.5 / long);
    ctx.strokeStyle = c.ink;
    const shape = (fill: string, draw: () => void) => {
      ctx.beginPath();
      draw();
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
    };
    const outline = () => {
      ctx.moveTo(0.5, 0.01);
      ctx.bezierCurveTo(0.38, -deep, 0.05, -deep * 1.25, -0.34, -0.03);
      ctx.lineTo(-0.34, 0.03);
      ctx.bezierCurveTo(0.05, deep * 1.2, 0.36, deep, 0.5, 0.01);
    };
    shape(fin, () => {
      ctx.moveTo(-0.3, 0);
      ctx.lineTo(-0.5, -0.14);
      ctx.quadraticCurveTo(-0.42, 0, -0.5, 0.14);
    });
    shape(fin, () => {
      const at = kind === 'pike' ? -0.2 : 0;
      ctx.moveTo(at + 0.14, -deep * 0.8);
      ctx.lineTo(at - 0.02, -deep * 1.75);
      ctx.lineTo(at - 0.14, -deep * 0.6);
    });
    shape(back, outline);
    ctx.save();
    ctx.beginPath();
    outline();
    ctx.clip();
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(0.1, deep * 0.95, 0.5, deep * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = c.ink;
    if (kind === 'perch') for (const x of [-0.16, -0.03, 0.1, 0.23]) ctx.fillRect(x, -deep, 0.05, deep * 1.15);
    if (kind === 'trout' || kind === 'pike') {
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.arc(-0.26 + i * 0.047, -deep * (0.15 + 0.45 * chance(i + 3)), 0.011, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (kind === 'sturgeon') for (let x = -0.28; x < 0.3; x += 0.075) ctx.fillRect(x, -deep * 0.18, 0.035, deep * 0.2);
    ctx.restore();
    shape(fin, () => {
      ctx.moveTo(0.22, deep * 0.25);
      ctx.lineTo(0.06, deep * 0.85);
      ctx.lineTo(0.12, deep * 0.2);
    });
    if (kind === 'catfish' || kind === 'sturgeon') {
      for (const y of [0.09, 0.15]) {
        ctx.beginPath();
        ctx.moveTo(0.46, 0.025);
        ctx.quadraticCurveTo(0.5, y, 0.42, y + 0.03);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(0.36, -deep * 0.2, 0.024, 0, Math.PI * 2);
    ctx.fillStyle = c.foam;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.366, -deep * 0.2, 0.013, 0, Math.PI * 2);
    ctx.fillStyle = c.ink;
    ctx.fill();
    ctx.restore();
  }
}
