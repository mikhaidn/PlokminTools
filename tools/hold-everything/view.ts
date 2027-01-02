/** Draws a job: the kitchen, what people draw in it, and what came of it. For the big screen, for a phone, and for one screen that does both. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { CREAM, drawEgg, drawFried, drawMelon, drawPipe, drawShine, FONT, HOT, INK, IRON, letter, SHELL, SOUP, wrap, YOLK, type Mood } from './egg.ts';
import { LINE, MELON, ZONE, type JobId, type Setup } from './jobs.ts';
import type { Line } from './line.ts';
import { COUNT, type Phase } from './shift.ts';
import { poseAt, surface, type Take } from './trial.ts';
import type { Spot } from './world.ts';

/** One colour a room, and its tiles. Nothing in a room is yellow until an egg breaks. */
const ROOMS: Readonly<Record<JobId, readonly [wall: string, band: string, band2: string]>> = {
  bridge: ['#1f6a68', '#2b8480', '#175553'],
  roof: ['#35507f', '#45659b', '#293f66'],
  table: ['#6a3f63', '#82507a', '#54304e'],
  catch: ['#58622f', '#6f7b3e', '#454d23'],
  hook: ['#2c6143', '#3a7a56', '#214b33'],
  stand: ['#215a75', '#2e7391', '#18465c'],
  hill: ['#73503a', '#8d654b', '#5b3e2c'],
  fall: ['#4d5b9e', '#6373bb', '#3d4982'],
  twins: ['#7a3b4a', '#934c5d', '#62303c'],
  half: ['#2f5d8a', '#3f73a5', '#254b70'],
  belt: ['#4a4f58', '#5d636e', '#3b3f47'],
  melon: ['#7c4a72', '#95608a', '#643b5c'],
  draught: ['#3f6e73', '#528389', '#33595d'],
  boat: ['#5b6b3a', '#71834b', '#49562e'],
};
export const wallOf = (id: JobId): string => ROOMS[id][0];

export interface Drawing {
  line: Line;
  colour: string;
  /** Shown at the end of it while it is being drawn. */
  name?: string;
  /** How much ink is left, from 1 to 0, while the finger is down. */
  ink?: number | null;
}
export interface Hud {
  title: string;
  brief: string;
  /** The same in a few words, where there is little room. */
  short: string;
  /** Null for practice, where they don't run out. */
  eggs: number | null;
  of: number;
  job: number;
  jobs: number;
  /** Everybody who draws, for the side of a large screen. */
  people: readonly { name: string; colour: string; ink: number; here: boolean }[];
  verdict?: { title: string; text: string; ok: boolean };
}
export interface Look {
  setup: Setup;
  phase: Phase;
  /** In ms, since this phase began. */
  at: number;
  /** How much is left to draw with, or until the timer rings. 1 to 0. */
  left: number;
  take: Take | null;
  frame: number;
  lines: readonly Drawing[];
  ghosts: readonly Line[];
  gravity: number;
  hud: Hud | null;
  time: number;
  /** Says this across the picture. */
  shout?: string;
  /** What the countdown is at, or 0. */
  count: number;
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** 0 to 1 and a little beyond, for things that pop up. */
const pop = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);
/** The part of the kitchen that has to be on the screen. */
const SEE = { x: ZONE.x - 0.3, y: ZONE.y - 0.3, w: ZONE.w + 0.6, h: ZONE.h + 1.5 };

export class View {
  readonly ctx: CanvasRenderingContext2D;
  w = 1;
  h = 1;
  private readonly sharp = new Sharpness();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** What is in the middle, and how large a unit is. */
  private cam = { x: 0, y: -5, s: 40 };
  private camFor: unknown = null;
  private box = { x: 0, y: 0, w: 1, h: 1 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  /** Takes the size that the page gives the canvas. */
  fit(): void {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.sharp.keepUp();
    const sharp = this.sharp.ratio(this.w, this.h);
    const [w, h] = [Math.round(this.w * sharp), Math.round(this.h * sharp)];
    if (this.canvas.width !== w || this.canvas.height !== h) [this.canvas.width, this.canvas.height] = [w, h];
    this.ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  }

  /** From a place on the canvas, in pixels of the page, to one in the kitchen. */
  toWorld(x: number, y: number): Spot {
    const { box, cam } = this;
    return { x: (x - box.x - box.w / 2) / cam.s + cam.x, y: (y - box.y - box.h / 2) / cam.s + cam.y };
  }

  /** Beside the picture, or above it? */
  private get wide(): boolean {
    return this.w > this.h * 1.3;
  }
  private frameFor(look: Look): void {
    const { hud, setup, take, phase, frame } = look;
    const top = hud && !this.wide ? clamp(this.h * 0.2, 96, 190) : 0;
    this.box = { x: 0, y: top, w: this.w, h: this.h - top };
    const s = Math.min(this.box.w / SEE.w, this.box.h / SEE.h);
    // The floor is at the bottom, whatever else there is room for.
    const to = { x: 0, y: SEE.y + SEE.h - this.box.h / s / 2, s };
    const follows = (setup.id === 'hill' || setup.id === 'fall') && take && (phase === 'roll' || phase === 'tally');
    if (follows) {
      const at = poseAt(take.actors[take.eggs[0]!]!, frame)!;
      const part = clamp(frame / 40);
      to.x += (at.x + (setup.id === 'hill' ? 1.4 : 0) - to.x) * part;
      to.y += (at.y + (setup.id === 'fall' ? 0.8 : -0.4) - to.y) * part;
      if (setup.id === 'fall') to.x = at.x * 0.6;
      this.cam = to;
    } else if (this.camFor !== setup || !take) this.cam = to;
    else this.cam = { ...this.cam, s: to.s };
    this.camFor = setup;
  }

  draw(look: Look): void {
    const { ctx, cam } = this;
    const { setup, take, phase, time } = look;
    this.frameFor(look);
    const rolling = take !== null && (phase === 'roll' || phase === 'tally');
    const t = rolling ? look.frame / 60 : 0;
    const { box } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    let [jx, jy] = [0, 0];
    if (rolling && !this.calm)
      for (const h of take.happened) {
        const ago = look.frame - h.at;
        if (ago < 0 || ago > 14 || h.kind === 'done') continue;
        const hard = h.kind === 'fried' ? 0.16 : h.who === 'hail' ? 0 : clamp((h.force - 5) / 12) * 0.14;
        jx += Math.sin(h.at * 7 + ago * 2.4) * hard * (1 - ago / 14);
        jy += Math.cos(h.at * 3 + ago * 2.9) * hard * (1 - ago / 14);
      }
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
    ctx.scale(this.cam.s, this.cam.s);
    ctx.translate(-this.cam.x + jx, -this.cam.y + jy);
    const see = { x: this.cam.x - box.w / this.cam.s / 2 - 0.5, y: this.cam.y - box.h / this.cam.s / 2 - 0.5, w: box.w / this.cam.s + 1, h: box.h / this.cam.s + 1 };
    void cam;
    this.wall(setup, see);
    this.ground(look, see, t);
    for (const g of look.ghosts) if (!rolling && phase !== 'set' && g.length > 2) this.ghost(g);
    if (!rolling) this.hints(look);
    this.things(look, t, rolling);
    this.water(look, see, t);
    if (setup.wind) this.gust(look, see, t, rolling);
    if (rolling) this.aftermath(look, t);
    if (phase === 'draw') this.tips(look);
    ctx.restore();
    if (look.hud) this.hud(look, look.hud);
    if (look.shout && look.at < 480) {
      const size = Math.min(box.w * 0.16, 110) * (this.calm ? 1 : 0.7 + 0.3 * pop(look.at / 200));
      ctx.globalAlpha = clamp((480 - look.at) / 160);
      letter(ctx, look.shout, box.x + box.w / 2, box.y + box.h * 0.2, size, { most: box.w * 0.9 });
      ctx.globalAlpha = 1;
    }
    if (look.count) {
      // Large, and gone again before anybody misses what is behind it.
      const at = look.at % COUNT;
      const size = Math.min(box.w * 0.3, box.h * 0.27, 260) * (this.calm ? 1 : 1.5 - 0.5 * pop(at / 170));
      ctx.globalAlpha = clamp((COUNT - at) / 380);
      letter(ctx, String(look.count), box.x + box.w / 2, box.y + box.h * 0.17 + size * 0.34, size, { fill: look.count === 1 ? HOT : CREAM });
      ctx.globalAlpha = 1;
    }
    void time;
  }

  // ---------- The kitchen ----------

  private wall(setup: Setup, see: { x: number; y: number; w: number; h: number }): void {
    const { ctx } = this;
    const [wall, band, dark] = ROOMS[setup.id];
    ctx.fillStyle = wall;
    ctx.fillRect(see.x, see.y, see.w, see.h);
    // A stripe as they had them in 1974. It goes around the corner and out of the window.
    ctx.lineWidth = 0.9;
    const side = setup.flip ? -1 : 1;
    if (setup.id === 'fall' || setup.id === 'hill') {
      const tall = 7;
      for (let n = Math.floor(see.y / tall); n * tall < see.y + see.h; n++) {
        for (const [i, c] of [band, dark, band].entries()) {
          ctx.strokeStyle = c;
          ctx.beginPath();
          ctx.moveTo(see.x, n * tall + i * 0.95);
          ctx.lineTo(see.x + see.w, n * tall + i * 0.95);
          ctx.stroke();
        }
      }
    } else
      for (const [i, c] of [band, dark, band].entries()) {
        const r = 4.2 + i * 0.95;
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.moveTo(-side * 60, -8.6 + i * 0.95);
        ctx.lineTo(side * 2, -8.6 + i * 0.95);
        ctx.arc(side * 2, -3.45, 6.1 - r + 4.2 - 1, -Math.PI / 2, side > 0 ? 0 : Math.PI, side < 0);
        ctx.lineTo(side * (2 + 6.1 - r + 4.2 - 1), 4);
        ctx.stroke();
      }
    ctx.strokeStyle = 'rgb(255 255 255 / 0.07)';
    ctx.lineWidth = 0.05;
    const tile = 1.25;
    ctx.beginPath();
    for (let x = Math.ceil(see.x / tile) * tile; x < see.x + see.w; x += tile) {
      ctx.moveTo(x, see.y);
      ctx.lineTo(x, see.y + see.h);
    }
    for (let y = Math.ceil(see.y / tile) * tile; y < see.y + see.h; y += tile) {
      ctx.moveTo(see.x, y);
      ctx.lineTo(see.x + see.w, y);
    }
    ctx.stroke();
    if (setup.id === 'fall')
      for (let y = Math.ceil(see.y / 7) * 7; y < see.y + see.h; y += 7) {
        const deep = setup.rails[0]!.a.y;
        if (y > deep - 1) continue;
        ctx.globalAlpha = 0.5;
        letter(ctx, `${Math.round(deep - y)} m`, 3.9, y + 1.35, 1.1, { heavy: 0, align: 'center' });
        ctx.globalAlpha = 1;
      }
  }

  /** What is hot is black, with a glow on top. What isn't is enamel. */
  private ground(look: Look, see: { x: number; y: number; w: number; h: number }, t: number): void {
    const { ctx } = this;
    const { setup, time } = look;
    const hot = setup.rails.filter((r) => r.ground);
    if (hot.length) {
      const edge = () => {
        ctx.beginPath();
        hot.forEach((r, i) => {
          if (!i) ctx.moveTo(r.a.x, r.a.y);
          ctx.lineTo(r.b.x, r.b.y);
        });
      };
      edge();
      ctx.lineTo(hot.at(-1)!.b.x, see.y + see.h + 30);
      ctx.lineTo(hot[0]!.a.x, see.y + see.h + 30);
      ctx.closePath();
      ctx.fillStyle = IRON;
      ctx.fill();
      if (hot[0]!.hot) {
        const flicker = this.calm ? 0.5 : 0.5 + 0.12 * Math.sin(time / 130) + 0.08 * Math.sin(time / 47);
        ctx.lineJoin = 'round';
        for (const [wide, alpha] of [[1.1, 0.1], [0.6, 0.18], [0.24, 1]] as const) {
          edge();
          ctx.strokeStyle = HOT;
          ctx.globalAlpha = alpha * (wide > 0.3 ? 0.6 + flicker : 1);
          ctx.lineWidth = wide;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // The knobs of the stove.
      if (setup.id !== 'hill' && setup.id !== 'fall')
        for (let x = Math.ceil(see.x / 2.6) * 2.6; x < see.x + see.w; x += 2.6) {
          ctx.fillStyle = '#4a3836';
          ctx.beginPath();
          ctx.arc(x, 0.68, 0.3, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = CREAM;
          ctx.lineWidth = 0.08;
          ctx.beginPath();
          const a = x * 1.7;
          ctx.moveTo(x, 0.68);
          ctx.lineTo(x + 0.2 * Math.cos(a), 0.68 + 0.2 * Math.sin(a));
          ctx.stroke();
        }
    }
    const cool = setup.rails.filter((r) => !r.ground && !r.wet);
    for (const [colour, more] of [[INK, 0.14], ['#efe2c8', 0]] as const)
      for (const r of cool) {
        const m = r.mount?.look(t) ?? { x: 0, y: 0, a: 0 };
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.a);
        ctx.lineCap = 'round';
        ctx.strokeStyle = colour;
        ctx.lineWidth = r.r * 2 + more;
        ctx.beginPath();
        ctx.moveTo(r.a.x, r.a.y);
        ctx.lineTo(r.b.x, r.b.y);
        ctx.stroke();
        ctx.restore();
      }
    for (const r of cool) {
      if (!r.belt) continue;
      const on = look.take && (look.phase === 'roll' || look.phase === 'tally') ? t : time / 1000;
      ctx.strokeStyle = IRON;
      ctx.lineWidth = r.r * 1.3;
      ctx.lineCap = 'butt';
      ctx.setLineDash([0.16, 0.44]);
      ctx.lineDashOffset = -(this.calm ? 0 : (on * r.belt) % 0.6);
      ctx.beginPath();
      ctx.moveTo(r.a.x, r.a.y);
      ctx.lineTo(r.b.x, r.b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /** The air, where it goes somewhere. */
  private gust({ setup, time }: Look, see: { x: number; y: number; w: number; h: number }, t: number, rolling: boolean): void {
    const blows = rolling ? setup.wind!(t) : Math.sign(setup.wind!(3)) * 1.6;
    const hard = clamp(Math.abs(blows) / 8);
    if (hard < 0.05 || this.calm) return;
    const { ctx } = this;
    ctx.strokeStyle = CREAM;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const way = Math.sign(blows);
      const along = (((time / (rolling ? 620 : 2400)) * (0.8 + ((i * 0.37) % 1) * 0.5) + i * 0.618) % 1) * (see.w + 4) - 2;
      const x = way > 0 ? see.x + along : see.x + see.w - along;
      const y = -9.8 + ((i * 0.73) % 1) * 9;
      const long = 0.6 + 2 * hard;
      ctx.globalAlpha = 0.12 + 0.3 * hard;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(x - way * long, y);
      ctx.quadraticCurveTo(x - way * long * 0.4, y - 0.16, x, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** Soup, where there is some, in front of whatever stands in it. */
  private water({ setup, time }: Look, see: { x: number; y: number; w: number; h: number }, t: number): void {
    const soup = setup.rails.find((r) => r.wet);
    if (!soup) return;
    const { ctx } = this;
    const level = surface(soup, t);
    if (Math.min(level(see.x), level(see.x + see.w)) > see.y + see.h) return;
    const wave = (x: number) => (this.calm ? 0 : 0.06 * Math.sin(x * 1.3 + time / 300) + 0.04 * Math.sin(x * 2.9 - time / 210));
    ctx.beginPath();
    ctx.moveTo(see.x, see.y + see.h);
    for (let x = see.x; x <= see.x + see.w + 0.3; x += 0.3) ctx.lineTo(x, level(x) + wave(x));
    ctx.lineTo(see.x + see.w, see.y + see.h);
    ctx.closePath();
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = SOUP;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = HOT;
    ctx.lineWidth = 0.16;
    ctx.stroke();
    if (this.calm) return;
    ctx.fillStyle = HOT;
    for (let i = 0; i < 16; i++) {
      const x = see.x + ((i * 0.618) % 1) * see.w;
      const up = (time / 1500 + i * 0.37) % 1;
      ctx.beginPath();
      ctx.arc(x, level(x) + 1.6 * (1 - up) + 0.1, 0.06 + 0.1 * up * ((i % 3) / 2 + 0.4), 0, TAU);
      ctx.fill();
    }
  }

  /** What is coming, for whoever plans ahead. */
  private hints({ setup, gravity, time }: Look): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = CREAM;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 0.09;
    ctx.lineCap = 'round';
    if (setup.tide) {
      const y = setup.tide.look(99).y;
      ctx.setLineDash([0.5, 0.4]);
      ctx.beginPath();
      ctx.moveTo(-40, y);
      ctx.lineTo(40, y);
      ctx.stroke();
    }
    for (const e of setup.eggs) {
      if (!e.at) continue;
      ctx.setLineDash([0.02, 0.36]);
      ctx.lineDashOffset = this.calm ? 0 : -((time / 500) % 0.38);
      ctx.lineWidth = 0.13;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      for (let s = 0; s < 3; s += 0.05) {
        const y = e.y + e.vy * s + (gravity * s * s) / 2;
        if (y > -0.2) break;
        ctx.lineTo(e.x + e.vx * s, y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (setup.hail.some((h) => h.at))
      for (let i = 0; i < 7; i++) {
        const x = -3.3 + i * 1.1;
        const y = -9.9 + (this.calm ? 0 : 0.5 * ((time / 700 + i * 0.37) % 1));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 0.55);
        ctx.moveTo(x - 0.18, y + 0.37);
        ctx.lineTo(x, y + 0.57);
        ctx.lineTo(x + 0.18, y + 0.37);
        ctx.stroke();
      }
    // Which way the table and the rail are going to give.
    for (const m of setup.mounts) {
      const r = setup.rails.find((q) => q.mount === m)!;
      if (r.wet) continue;
      const out = Math.sin(time / 420) ** 2 * 1.3 * Math.sign(m.look(9).x - m.look(0).x);
      const sway = setup.id === 'twins' ? 0 : setup.id === 'table' ? Math.sin(time / 420) * 0.24 : Math.abs(Math.sin(time / 900)) * (m.look(9).a || 0.3);
      if (this.calm) continue;
      const at = m.look(0);
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = r.r * 2;
      ctx.save();
      ctx.translate(at.x + out, at.y);
      ctx.rotate(sway);
      ctx.beginPath();
      ctx.moveTo(r.a.x, r.a.y);
      ctx.lineTo(r.b.x, r.b.y);
      ctx.stroke();
      ctx.restore();
    }
    if (setup.id === 'hill' || setup.id === 'fall') {
      const on = this.calm ? 0.5 : (time / 900) % 1;
      const way = setup.id === 'hill' ? { x: 2.9, y: -2.4, a: 0.35 } : { x: 0, y: -1.6, a: Math.PI / 2 };
      ctx.translate(way.x, way.y);
      ctx.rotate(way.a);
      ctx.lineWidth = 0.2;
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.25 + 0.6 * Math.max(0, Math.sin((on - i * 0.18) * TAU));
        ctx.beginPath();
        ctx.moveTo(i * 0.55 - 0.25, -0.35);
        ctx.lineTo(i * 0.55, 0);
        ctx.lineTo(i * 0.55 - 0.25, 0.35);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private ghost(line: Line): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = LINE * 2;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < line.length; i += 2) ctx.lineTo(line[i]!, line[i + 1]!);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- What moves ----------

  private things(look: Look, t: number, rolling: boolean): void {
    const { ctx } = this;
    const { setup, take, frame, lines, time, phase, at } = look;
    const thick = LINE * 2;
    if (!rolling) {
      for (const h of setup.hail) if (!h.at) drawMelon(ctx, h.x, h.y, 0, h.r);
      const order = lines.filter((l) => l.line.length > 1);
      for (const l of order) drawPipe(ctx, l.line, l.colour, thick);
      for (const l of order) drawShine(ctx, l.line, thick);
      if (phase === 'set' && take) for (const [i, j] of take.joints.entries()) this.glue(j.a, j.b, pop((at - 240 - i * 45) / 200));
      const tip = lines.find((l) => l.ink != null && l.line.length > 1)?.line.slice(-2);
      setup.eggs.forEach((e, i) => {
        if (e.at) return;
        const worry = phase === 'draw' ? 0.25 + 0.7 * (1 - look.left) ** 2 : phase === 'set' ? 0.9 : 0.2;
        const [dx, dy] = tip ? [tip[0]! - e.x, tip[1]! - e.y] : [0, 1];
        const far = Math.hypot(dx, dy) || 1;
        drawEgg(ctx, e.x, e.y, e.a, { worry, time, seed: i, look: { x: dx / far, y: dy / far } });
      });
      return;
    }
    for (const a of take!.actors) {
      const q = poseAt(a, frame);
      if (!q) continue;
      if (a.kind === 'hail' && a.r > MELON) drawMelon(ctx, q.x, q.y, q.a, a.r);
      else if (a.kind === 'hail') {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.a + a.x0);
        ctx.fillStyle = '#d8eefb';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.roundRect(-a.r * 0.88, -a.r * 0.88, a.r * 1.76, a.r * 1.76, a.r * 0.4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.fillRect(-a.r * 0.5, -a.r * 0.5, a.r * 0.4, a.r * 0.25);
        ctx.restore();
      } else if (a.kind === 'line') {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.a);
        ctx.translate(-a.x0, -a.y0);
        for (const i of a.lines) drawPipe(ctx, take!.lines[i]!, lines[i]?.colour ?? CREAM, thick);
        for (const i of a.lines) drawShine(ctx, take!.lines[i]!, thick);
        for (const j of take!.joints) if (a.lines.includes(j.line)) this.glue(j.a, j.b, 1);
        ctx.restore();
      }
    }
    const over = take!.ok && frame >= take!.decided;
    take!.eggs.forEach((which, i) => {
      const actor = take!.actors[which]!;
      const broke = take!.happened.find((h) => h.kind === 'fried' && h.egg === i);
      const q = poseAt(actor, frame);
      if (!q || (broke && broke.at <= frame)) return;
      const was = poseAt(actor, Math.max(actor.from, frame - 2))!;
      const [vx, vy] = [(q.x - was.x) * 30, (q.y - was.y) * 30];
      const fast = Math.hypot(vx, vy);
      const near = broke ? clamp(1 - (broke.at - frame) / 45) : 0;
      const mood: Mood = { worry: clamp(0.25 + fast / 9 + near), time, seed: i, look: { x: clamp(vx / 4, -1, 1), y: clamp(vy / 4, -1, 1) }, glad: over };
      // The middle of its weight isn't quite the middle of the egg.
      const start = setup.eggs[i]!;
      const [ox, oy] = [actor.x0 - start.x, actor.y0 - start.y];
      drawEgg(ctx, q.x - Math.cos(q.a) * ox + Math.sin(q.a) * oy, q.y - Math.sin(q.a) * ox - Math.cos(q.a) * oy, q.a, mood);
    });
    void t;
  }

  private glue(a: Spot, b: Spot, size: number): void {
    if (size <= 0) return;
    const { ctx } = this;
    ctx.fillStyle = SHELL;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc((a.x + b.x) / 2, (a.y + b.y) / 2, 0.19 * size, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  private aftermath({ take, frame, time, setup }: Look, t: number): void {
    const { ctx } = this;
    for (const h of take!.happened) {
      const ago = frame - h.at;
      if (ago < 0) continue;
      if (h.kind === 'bump' && ago < 12 && h.force > 3.2) {
        ctx.strokeStyle = CREAM;
        ctx.lineWidth = 0.07;
        ctx.globalAlpha = 1 - ago / 12;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + h.at;
          const r = 0.2 + ago * 0.035;
          ctx.moveTo(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r);
          ctx.lineTo(h.x + Math.cos(a) * (r + 0.16), h.y + Math.sin(a) * (r + 0.16));
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (h.kind !== 'fried') continue;
      const rail = setup.rails[h.rail]!;
      const s = ago / 60;
      const wet = rail.wet === true;
      const level = wet ? surface(rail, t)(h.x) : h.y;
      drawFried(ctx, h.x, level, wet ? 0 : Math.atan2(rail.b.y - rail.a.y, rail.b.x - rail.a.x), s, time, wet);
      // Two halves of a shell, and some of what was in it.
      for (let i = 0; i < 9 && !this.calm && s < 0.9; i++) {
        const a = -Math.PI / 2 + ((i * 0.618) % 1 - 0.5) * 2.4;
        const v = 3 + ((i * 0.37) % 1) * 4;
        const [x, y] = [h.x + Math.cos(a) * v * s, level + Math.sin(a) * v * s + 8 * s * s];
        ctx.fillStyle = i < 5 ? SHELL : YOLK;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.045;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(s * 9 + i);
        ctx.beginPath();
        if (i < 5) ctx.arc(0, 0, 0.16, 0, Math.PI);
        else ctx.arc(0, 0, 0.07, 0, TAU);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      // It sizzles.
      for (let i = 0; i < 3 && !this.calm; i++) {
        const up = (s * 1.3 + i * 0.33) % 1;
        ctx.globalAlpha = 0.5 * (1 - up) * clamp(s * 3);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        const x = h.x + (i - 1) * 0.6;
        ctx.moveTo(x, level - 0.5 - up * 1.3);
        ctx.quadraticCurveTo(x + 0.2, level - 0.8 - up * 1.3, x, level - 1.1 - up * 1.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  /** At the end of every line that isn't finished: whose it is, and how much is left. */
  private tips({ lines }: Look): void {
    const { ctx, cam } = this;
    for (const { line, colour, name, ink } of lines) {
      if (ink == null || line.length < 2) continue;
      const [x, y] = line.slice(-2) as [number, number];
      const r = Math.max(0.5, 26 / cam.s);
      ctx.lineCap = 'butt';
      ctx.lineWidth = r * 0.34;
      ctx.strokeStyle = 'rgb(0 0 0 / 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * ink);
      ctx.stroke();
      if (name) letter(ctx, name, x, y - r - 0.3, 0.55, { fill: colour });
    }
  }

  // ---------- Around it ----------

  private dial(x: number, y: number, r: number, { left, phase, time }: Look): void {
    const { ctx } = this;
    const last = phase === 'draw' && left < 0.25;
    ctx.save();
    ctx.translate(x, y);
    if (last && !this.calm) ctx.rotate(0.09 * Math.sin(time / 28));
    ctx.fillStyle = CREAM;
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = phase === 'draw' ? (last ? HOT : '#2f8f86') : '#b9a88a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 0.76, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(left));
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = r * 0.05;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
      ctx.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92);
    }
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.16, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private carton(x: number, y: number, size: number, { eggs, of }: Hud, row: number, time: number): void {
    if (eggs === null) return;
    const { ctx } = this;
    for (let i = 0; i < of; i++) {
      const [cx, cy] = [x + ((i % row) + 0.5) * size, y + (Math.floor(i / row) + 0.5) * size * 1.15];
      ctx.save();
      ctx.translate(cx, cy);
      if (i < eggs) {
        ctx.scale(size * 0.78, size * 0.78);
        drawEgg(ctx, 0, 0, 0, { worry: eggs <= 2 ? 0.6 : 0, time, seed: i });
      } else {
        ctx.scale(size * 0.46, size * 0.46);
        drawFried(ctx, 0, 0.5, 0, 9, time);
      }
      ctx.restore();
    }
  }

  private hud(look: Look, hud: Hud): void {
    const { ctx, w, h, wide } = this;
    const { phase, at } = look;
    const grow = phase === 'look' && !this.calm ? 0.8 + 0.2 * pop(at / 260) : 1;
    const count = hud.eggs === null ? 'Practice' : `Job ${hud.job} of ${hud.jobs}`;
    if (wide) {
      const side = Math.max(w * 0.17, (w - (SEE.w + 0.4) * this.cam.s) / 2);
      const u = Math.min(h / 900, side / 400);
      // The order, on its ticket.
      const [x, y, tw] = [24 * u, 24 * u, side - 44 * u];
      const pad = x + 26 * u;
      const room = tw - 52 * u;
      const size = 58 * u;
      ctx.font = `${size}px ${FONT}`;
      const title = wrap(ctx, hud.title, room);
      const small = `600 ${25 * u}px system-ui, sans-serif`;
      ctx.font = small;
      const brief = wrap(ctx, hud.brief, room);
      const egg = Math.min(56 * u, room / 6);
      const from = y + 88 * u + title.length * 58 * u;
      const eggsAt = from + brief.length * 33 * u + 2 * u;
      const tall = (hud.eggs === null ? eggsAt : eggsAt + egg * 1.15 + 10 * u) - y;
      ctx.save();
      if (grow !== 1) ctx.translate(0, (grow - 1) * 220 * u);
      ctx.fillStyle = CREAM;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5 * u;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw, y);
      // Torn off the pad.
      const teeth = 18;
      for (let i = 0; i <= teeth; i++) ctx.lineTo(x + tw - (tw * i) / teeth, y + tall + (i % 2 ? 9 : 0) * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      letter(ctx, count, pad, y + 42 * u, 24 * u, { align: 'left', heavy: 0, fill: '#a8401f' });
      title.forEach((l, i) => letter(ctx, l, pad, y + 98 * u + i * 58 * u, size, { align: 'left', most: room, heavy: 0, fill: INK }));
      ctx.font = small;
      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      brief.forEach((l, i) => ctx.fillText(l, pad, from + i * 33 * u));
      this.carton(pad - 4 * u, eggsAt - 12 * u, egg, hud, hud.of, look.time);
      ctx.restore();
      this.dial(w - side / 2, 130 * u, 84 * u, look);
      if (phase === 'look' || phase === 'draw')
        hud.people.forEach((p, i) => {
          const y = 250 * u + i * 48 * u;
          const x = w - side + 30 * u;
          const long = side - 74 * u;
          ctx.fillStyle = 'rgb(0 0 0 / 0.28)';
          ctx.beginPath();
          ctx.roundRect(x, y, long, 38 * u, 19 * u);
          ctx.fill();
          ctx.save();
          ctx.clip();
          ctx.fillStyle = p.colour;
          ctx.fillRect(x, y, long * p.ink, 38 * u);
          ctx.restore();
          letter(ctx, p.name, x + 16 * u, y + 27 * u, 23 * u, { align: 'left', most: long - 32 * u, heavy: 0.22 });
        });
    } else {
      const top = this.box.y;
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, w, top);
      const r = top * 0.26;
      const pad = Math.max(14, w * 0.035);
      // The button for holding on is in the corner.
      this.dial(w - pad - r - 52, top * 0.36, r, look);
      const room = w - pad * 2 - r * 2 - 64;
      ctx.font = `600 ${Math.max(12, top * 0.11)}px system-ui, sans-serif`;
      ctx.fillStyle = CREAM;
      ctx.textAlign = 'left';
      ctx.fillText(count, pad, top * 0.17);
      letter(ctx, hud.title, pad, top * 0.42, top * 0.25 * grow, { align: 'left', most: room, heavy: 0 });
      ctx.font = `600 ${Math.max(13, top * 0.115)}px system-ui, sans-serif`;
      ctx.fillStyle = CREAM;
      const brief = wrap(ctx, hud.brief, room);
      (brief.length > 2 ? wrap(ctx, hud.short, room) : brief).slice(0, 2).forEach((l, i) => ctx.fillText(l, pad, top * (0.57 + i * 0.13)));
      if (hud.eggs !== null) this.carton(pad - 4, top * 0.755, Math.min(top * 0.2, (w - pad * 2) / 10), hud, hud.of, look.time);
    }
    if (hud.verdict && (phase === 'tally' || (phase === 'roll' && look.take && look.frame >= look.take.decided + (look.take.ok ? 0 : 14)))) {
      const { box } = this;
      const since = phase === 'tally' ? 1 : clamp((look.frame - look.take!.decided - (look.take!.ok ? 0 : 14)) / 14);
      const size = Math.min(box.w * 0.15, box.h * 0.17, 150) * (this.calm ? 1 : pop(since));
      const y = box.y + box.h * 0.3;
      if (size > 1) letter(ctx, hud.verdict.title, box.x + box.w / 2, y, size, { most: box.w * 0.92, fill: hud.verdict.ok ? CREAM : YOLK });
      if (phase === 'tally') letter(ctx, hud.verdict.text, box.x + box.w / 2, y + Math.min(box.w * 0.08, 64), Math.min(box.w * 0.05, 40), { most: box.w * 0.9 });
    }
  }
}
