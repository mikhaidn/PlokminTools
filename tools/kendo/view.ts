/**
 * Draws the dojo on a canvas, from each player's own eyes: your sword in your hands and the
 * other one coming at you. A duel for two splits the screen, so left and right are always your
 * own. Reads state, never changes it.
 *
 * Metres: x right, y up, z away from the viewer.
 */
import type { V3 } from '../../src/motion/quat.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import type { Cut, Guard } from './blade.ts';
import { isOpen, matchOver, TRAVEL, type DuelState, type MadeCut } from './duel.ts';
import type { GameState } from './game.ts';
import { other, type Player } from './rules.ts';
import type { SliceState } from './slice.ts';

export interface Frame {
  state: GameState;
  /** Fraction of a tick since `state`. */
  part: number;
  /** Where each player's phone points (right, ahead, up), or null to act the sword out. */
  tips: readonly [V3 | null, V3 | null];
  /** The latest cut in quick cuts, which the state doesn't keep. */
  sliced: { cut: Cut; at: number } | null;
  /** Since the last frame. */
  ms: number;
}

type P2 = readonly [x: number, y: number];
type P3 = readonly [x: number, y: number, z: number];

const EYE = 1.52;
/** Between two fighters at rest, and how far a cut brings them together. */
const APART = 2.35;
const LUNGE = 0.75;
const NEAR = 0.2;
const POLE_Z = 1.75;

const COLORS = ['plaster', 'plaster-low', 'timber', 'timber-light', 'paper', 'frame', 'floor', 'floor-far', 'seam', 'tape', 'robe', 'robe-light', 'robe-dark', 'mask', 'steel', 'skin', 'bamboo', 'bamboo-edge', 'leather', 'pole', 'pole-dark', 'pole-light', 'pole-inside', 'arrow', 'spark', 'danger'] as const;
type Colors = Record<(typeof COLORS)[number], string>;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export class DojoView {
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readonly c: Colors;
  private readonly players: readonly [string, string];
  private readonly font: string;
  /** The room never moves, so each size of it is painted once. */
  private rooms = new Map<string, HTMLCanvasElement>();
  private ratio = 1;
  private readonly sharp = new Sharpness();
  private w = 0;
  private h = 0;
  /** The part of the canvas being drawn on, and its zoom. */
  private box = { x: 0, w: 0 };
  private focal = 1;
  private shown: [V3, V3] = [rest(0), rest(0)];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--kd-${n}`).trim()])) as Colors;
    this.players = [css.getPropertyValue('--player-1').trim(), css.getPropertyValue('--player-2').trim()];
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
    this.rooms.clear();
  }

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.resize();
    const { ctx } = this;
    const s = f.state;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const p of [0, 1] as const) this.shown[p] = towards(this.shown[p], f.tips[p] ?? actedTip(f, p), f.ms, f.tips[p] || busy(f, p) ? 22 : 70);
    const views: readonly Player[] = s.game === 'duel' && s.config.mode === 'versus' ? [0, 1] : [0];
    views.forEach((me, i) => {
      const w = this.w / views.length;
      this.box = { x: i * w, w };
      this.focal = Math.min(this.h * 0.94, w * 1.15);
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.box.x, 0, w, this.h);
      ctx.clip();
      this.room();
      if (s.game === 'duel') this.duel(f, s, me);
      else this.slice(f, s);
      ctx.restore();
    });
    if (views.length > 1) {
      ctx.fillStyle = this.c['robe-dark'];
      ctx.fillRect(this.w / 2 - 3, 0, 6, this.h);
    }
  }

  // ---------- Projection and strokes ----------

  private at([x, y, z]: P3): { x: number; y: number; scale: number } {
    const scale = this.focal / Math.max(NEAR, z);
    return { x: this.box.x + this.box.w / 2 + x * scale, y: this.h * 0.43 - (y - EYE) * scale, scale };
  }

  private shape(points: readonly P3[], fill: string, line?: string, width = 0.01): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) {
      const q = this.at(p);
      ctx.lineTo(q.x, q.y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (!line) return;
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(0.75, width * this.at(points[0]!).scale);
    ctx.stroke();
  }

  private line(points: readonly P3[], color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) {
      const q = this.at(p);
      ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.75, width * this.at(points[0]!).scale);
    ctx.stroke();
  }

  private oval(p: P3, rx: number, ry: number, color: string): void {
    const { ctx } = this;
    const q = this.at(p);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, rx * q.scale, ry * q.scale, 0, 0, 7);
    ctx.fill();
  }

  /** A stroke that is as thick as it is near, from `a` to `b`. */
  private rod(a: P3, b: P3, width: number, color: string, edge?: string): void {
    const [p, q] = clip(a, b);
    if (!p || !q) return;
    const m = this.at(p);
    const n = this.at(q);
    const long = Math.hypot(n.x - m.x, n.y - m.y) || 1;
    const [ux, uy] = [-(n.y - m.y) / long, (n.x - m.x) / long];
    const { ctx } = this;
    const outline = (grow: number) => {
      const [i, j] = [(m.scale * width) / 2 + grow, (n.scale * width) / 2 + grow];
      ctx.beginPath();
      ctx.arc(m.x, m.y, i, Math.atan2(uy, ux), Math.atan2(uy, ux) + Math.PI);
      ctx.arc(n.x, n.y, j, Math.atan2(-uy, -ux), Math.atan2(-uy, -ux) + Math.PI);
      ctx.closePath();
    };
    if (edge) {
      outline(Math.max(0.75, m.scale * width * 0.1));
      ctx.fillStyle = edge;
      ctx.fill();
    }
    outline(0);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // ---------- The room ----------

  private room(): void {
    const key = `${this.box.w}x${this.h}`;
    let room = this.rooms.get(key);
    if (!room) {
      room = document.createElement('canvas');
      room.width = Math.ceil(this.box.w * this.ratio);
      room.height = Math.ceil(this.h * this.ratio);
      const { ctx, box } = this;
      this.ctx = room.getContext('2d')!;
      this.ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      this.box = { x: 0, w: box.w };
      this.paintRoom();
      this.ctx = ctx;
      this.box = box;
      this.rooms.set(key, room);
    }
    this.ctx.drawImage(room, this.box.x, 0, this.box.w, this.h);
  }

  private paintRoom(): void {
    const { ctx, c } = this;
    const W = 5.4;
    const FAR = 8.5;
    const TOP = 4.1;
    const front = 0.9;
    ctx.fillStyle = c.timber;
    ctx.fillRect(0, 0, this.box.w, this.h);

    // Floor: boards running away from you, each a slightly different brown.
    const boards = 26;
    for (let i = 0; i < boards; i++) {
      const [x0, x1] = [-W + (i * 2 * W) / boards, -W + ((i + 1) * 2 * W) / boards];
      this.shape([[x0, 0, front], [x1, 0, front], [x1, 0, FAR], [x0, 0, FAR]], i % 3 === 1 ? c['floor-far'] : c.floor);
      this.line([[x0, 0, FAR], [x0, 0, front]], c.seam, 0.006);
    }
    const shade = ctx.createLinearGradient(0, this.at([0, 0, FAR]).y, 0, this.h);
    shade.addColorStop(0, 'rgb(40 20 8 / 0.34)');
    shade.addColorStop(0.45, 'rgb(40 20 8 / 0)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, this.at([0, 0, FAR]).y, this.box.w, this.h);
    const tape = (x0: number, z0: number, x1: number, z1: number) => this.shape([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], c.tape);
    tape(-3.6, 5.6, 3.6, 5.72);
    for (const x of [-3.6, 3.52]) tape(x, front, x + 0.08, 5.72);
    tape(-0.4, APART - 0.04, 0.4, APART + 0.04);

    // Side walls, then the back one with its paper screens.
    for (const side of [-1, 1]) {
      this.shape([[side * W, 0, front], [side * W, TOP, front], [side * W, TOP, FAR], [side * W, 0, FAR]], c['plaster-low']);
      this.shape([[side * W, 0, front], [side * W, 0.9, front], [side * W, 0.9, FAR], [side * W, 0, FAR]], c.timber);
      for (const z of [2.6, 4.5, 6.4]) this.shape([[side * W, 0, z], [side * W, TOP, z], [side * W, TOP, z + 0.2], [side * W, 0, z + 0.2]], c['timber-light']);
    }
    this.shape([[-W, 0, FAR], [W, 0, FAR], [W, TOP, FAR], [-W, TOP, FAR]], c.plaster);
    for (const x of [-3.6, 3.6]) this.screen(x, FAR);
    this.shape([[-1.75, 0, FAR], [1.75, 0, FAR], [1.75, 0.55, FAR], [-1.75, 0.55, FAR]], c['timber-light']);
    for (const x of [-W + 0.1, -1.85, 1.85, W - 0.1]) this.shape([[x - 0.1, 0, FAR], [x + 0.1, 0, FAR], [x + 0.1, TOP, FAR], [x - 0.1, TOP, FAR]], c.timber);
    this.shape([[-W, 3.05, FAR], [W, 3.05, FAR], [W, 3.25, FAR], [-W, 3.25, FAR]], c.timber);
    this.shape([[-W, TOP - 0.15, FAR], [W, TOP - 0.15, FAR], [W, TOP + 3, FAR], [-W, TOP + 3, FAR]], c.timber);
    for (const z of [7, 5.2, 3.4, 1.9]) this.shape([[-W, TOP, z], [W, TOP, z], [W, TOP + 0.3, z], [-W, TOP + 0.3, z]], c['timber-light']);

    // A name board over the alcove.
    this.shape([[-1.15, 3.32, FAR], [1.15, 3.32, FAR], [1.15, 3.86, FAR], [-1.15, 3.86, FAR]], c.paper, c['timber-light'], 0.06);
    const sign = this.at([0, 3.58, FAR]);
    ctx.fillStyle = c.timber;
    ctx.font = `700 ${0.3 * sign.scale}px ${this.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = `${0.08 * sign.scale}px`;
    ctx.fillText('PLOKMIN', sign.x + 0.04 * sign.scale, sign.y);
    ctx.letterSpacing = '0px';
  }

  private screen(x: number, z: number): void {
    const { c } = this;
    const [w, low, high] = [1.55, 0.55, 3.05];
    this.shape([[x - w, 0, z], [x + w, 0, z], [x + w, low, z], [x - w, low, z]], c['timber-light']);
    this.shape([[x - w, low, z], [x + w, low, z], [x + w, high, z], [x - w, high, z]], c.paper);
    for (let i = 0; i <= 6; i++) this.line([[x - w + (i * w) / 3, low, z], [x - w + (i * w) / 3, high, z]], c.frame, i % 3 ? 0.03 : 0.08);
    for (let i = 0; i <= 5; i++) this.line([[x - w, low + (i * (high - low)) / 5, z], [x + w, low + (i * (high - low)) / 5, z]], c.frame, 0.03);
  }

  // ---------- The duel ----------

  private duel(f: Frame, s: DuelState, me: Player): void {
    const { ctx, c } = this;
    const them = other(me);
    const now = s.tick + f.part;
    const age = s.last ? now - s.last.at : Infinity;
    const lunge = Math.max(...s.fighters.map((x) => closeness(x.cut, now)));
    const struck = s.last?.kind === 'hit' && age < 60 ? Math.sin((age / 60) * Math.PI) : 0;
    const z = APART - LUNGE * lunge + (s.last?.by === me ? 0.35 * struck : 0);
    const theirs = s.fighters[them];
    const mine = s.fighters[me];

    this.figure(z, this.shown[them], them);
    if (s.phase === 'fight') {
      this.shield(mirror(theirs.guard), z - 0.45, 0.62, 1.42, this.players[them]);
      if (isOpen(s, them) && s.last?.kind === 'block') this.opening(z, now);
    }
    if (mine.cut) this.slash(mine.cut, now, onThem(mine.cut.cut, z), this.players[me]);
    this.ownSword(this.shown[me], this.players[me]);
    if (s.phase === 'fight') this.shield(mine.guard, 0.95, 0.38, 1.5, this.players[me]);
    if (theirs.cut) this.slash(theirs.cut, now, onMe(theirs.cut.cut), this.players[them]);

    if (!s.last || age > 45) return;
    const { kind, by, cut } = s.last;
    if (kind === 'clash') this.sparks([0, 1.5, 1.2], age, 0.95);
    else if (by === me) this.sparks(spotOnThem(cut, z), age, kind === 'hit' ? 1.15 : 0.9);
    else if (kind === 'block') this.sparks(spotOnMe(cut), age, 0.6);
    else {
      const red = ctx.createRadialGradient(this.box.x + this.box.w / 2, this.h / 2, this.h * 0.25, this.box.x + this.box.w / 2, this.h / 2, this.h * 0.85);
      red.addColorStop(0, 'transparent');
      red.addColorStop(1, c.danger);
      ctx.globalAlpha = 0.85 * (1 - age / 45);
      ctx.fillStyle = red;
      ctx.fillRect(this.box.x, 0, this.box.w, this.h);
      ctx.globalAlpha = 1;
    }
  }

  /** A fighter in armour, facing you. */
  private figure(z: number, tip: V3, who: Player): void {
    const { ctx, c } = this;
    const color = this.players[who];
    const p = (x: number, y: number, ahead = 0): P3 => [x, y, z - ahead];
    ctx.globalAlpha = 0.3;
    this.oval(p(0, 0), 0.52, 0.12, '#000');
    ctx.globalAlpha = 1;

    for (const side of [-1, 1]) this.oval(p(side * 0.2, 0.04, 0.05), 0.09, 0.045, c.skin);
    // Wide pleated trousers.
    this.shape([p(-0.2, 1), p(0.2, 1), p(0.4, 0.07), p(0.05, 0.05), p(0, 0.3), p(-0.05, 0.05), p(-0.4, 0.07)], c.robe, c['robe-dark']);
    for (const x of [-0.24, -0.13, 0.13, 0.24]) this.line([p(x * 0.6, 0.98), p(x, 0.09)], c['robe-dark'], 0.012);

    const { grip, tipAt, pommel } = held(tip);
    const hand = (q: P3): P3 => p(-q[0], q[1], q[2]); // their right is your left
    const [upper, lower] = [hand(grip), hand(pommel)];
    // Robe and the arm furthest from you first.
    this.shape([p(-0.27, 1.45), p(0.27, 1.45), p(0.23, 0.95), p(-0.23, 0.95)], c['robe-light']);
    const arm = (side: 1 | -1, to: P3) => {
      const shoulder = p(side * 0.27, 1.4, 0.02);
      const elbow: P3 = [mix(shoulder[0], to[0], 0.45) + side * 0.12, mix(shoulder[1], to[1], 0.5) - 0.08, mix(shoulder[2], to[2], 0.45)];
      this.rod(shoulder, elbow, 0.17, c['robe-light'], c.robe);
      this.rod(elbow, to, 0.13, c['robe-light'], c.robe);
      this.rod([mix(elbow[0], to[0], 0.55), mix(elbow[1], to[1], 0.55), mix(elbow[2], to[2], 0.55)], to, 0.13, color, c['robe-dark']);
    };
    const armour = () => {
      // Breastplate, shining, in the player's colour.
      const plate = [p(-0.2, 1.42), p(-0.09, 1.36), p(0.09, 1.36), p(0.2, 1.42), p(0.27, 1.22), p(0.24, 0.98), p(0, 0.93), p(-0.24, 0.98), p(-0.27, 1.22)];
      this.shape(plate, color, c['robe-dark'], 0.022);
      ctx.globalAlpha = 0.4;
      this.shape([p(-0.19, 1.3), p(-0.12, 1.3), p(-0.1, 1.04), p(-0.17, 1.03)], '#fff');
      ctx.globalAlpha = 1;
      for (const [x, w] of [[-0.2, 0.085], [0.2, 0.085], [0, 0.11]] as const) {
        this.shape([p(x - w, 0.98, 0.02), p(x + w, 0.98, 0.02), p(x + w * 1.1, 0.7, 0.04), p(x - w * 1.1, 0.7, 0.04)], c.robe, c['robe-light'], 0.014);
      }
      const tag = this.at(p(0, 0.84, 0.04));
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${0.13 * tag.scale}px ${this.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(who + 1), tag.x, tag.y);
    };
    const mask = () => {
      const y = 1.63;
      this.shape([p(-0.13, y + 0.02), p(0.13, y + 0.02), p(0.36, y - 0.25), p(0.12, y - 0.2), p(0, y - 0.28), p(-0.12, y - 0.2), p(-0.36, y - 0.25)], c.robe, c['robe-light'], 0.014);
      this.oval(p(0, y + 0.02), 0.165, 0.205, c.robe);
      this.oval(p(0, y), 0.125, 0.165, c.mask);
      for (let i = -4; i <= 4; i++) {
        const w = 0.12 * Math.sqrt(1 - (i / 5) ** 2);
        this.line([p(-w, y + i * 0.032), p(w, y + i * 0.032)], c.steel, 0.011);
      }
      this.line([p(0, y + 0.16), p(0, y - 0.16)], c.steel, 0.016);
      for (const side of [-1, 1]) this.line([p(side * 0.15, y + 0.12), p(side * 0.17, y - 0.12)], color, 0.022);
    };
    armour();
    mask();
    // Their right hand is the upper one.
    arm(1, lower);
    arm(-1, upper);
    this.sword(lower, upper, hand(tipAt), color, 0.042);
  }

  private sword(pommel: P3, grip: P3, tip: P3, color: string, width: number): void {
    const { c } = this;
    const along = (k: number): P3 => [mix(grip[0], tip[0], k), mix(grip[1], tip[1], k), mix(grip[2], tip[2], k)];
    this.rod(along(0.04), tip, width, c.bamboo, c['bamboo-edge']);
    this.rod(along(0.68), along(0.71), width * 1.15, c.leather, c['bamboo-edge']);
    this.rod(along(0.94), tip, width * 1.1, c.leather, c['bamboo-edge']);
    this.rod(pommel, grip, width * 1.1, c.leather, c['bamboo-edge']);
    this.rod(along(0.02), along(0.05), width * 2.6, color, c['robe-dark']);
  }

  /** Yours, held a little further out than in life so that your hands stay in the picture. */
  private ownSword(tip: V3, color: string): void {
    const { c } = this;
    const { grip, tipAt, pommel } = held(tip);
    const eyes = ([x, y, ahead]: P3): P3 => [x * 0.62, mix(1.17, 1.72, (y - 1.12) / 0.66), ahead + 0.42];
    const g = eyes(grip);
    const from = (p: P3, length: number): P3 => [g[0] + (p[0] - grip[0]) * length, g[1] + (p[1] - grip[1]) * length, g[2] + (p[2] - grip[2]) * length];
    const [t, e] = [from(tipAt, 0.85), from(pommel, 0.6)];
    const arm = (side: 1 | -1, to: P3) => {
      const elbow: P3 = [mix(side * 0.42, to[0], mix(0.4, 0.9, smooth((to[1] - 1.3) / 0.3))), Math.min(0.75, to[1] - 0.4), 0.66];
      const along = (k: number): P3 => [mix(elbow[0], to[0], k), mix(elbow[1], to[1], k), mix(elbow[2], to[2], k)];
      this.rod(elbow, along(0.75), 0.075, c['robe-light'], c.robe);
      this.rod(along(0.72), along(0.95), 0.06, color, c['robe-dark']);
      this.rod(along(0.97), to, 0.068, color, c['robe-dark']);
    };
    const near = t[2] < g[2]; // swung back over the shoulder: the blade is nearer than the hands
    if (!near) this.sword(e, g, t, color, 0.028);
    arm(-1, e);
    arm(1, g);
    if (near) this.sword(e, g, t, color, 0.028);
  }

  /** A line in the air where a guard covers, `side` being the viewer's. */
  private shield(side: Guard | null, z: number, r: number, y: number, color: string): void {
    if (!side) return;
    const middle = side === 'head' ? 90 : side === 'left' ? 180 : 0;
    const arc = Array.from({ length: 17 }, (_, i): P3 => {
      const a = ((middle - 38 + (i * 76) / 16) * Math.PI) / 180;
      return [Math.cos(a) * r, y + Math.sin(a) * r * 1.05, z];
    });
    const { ctx } = this;
    ctx.globalAlpha = 0.35;
    this.line(arc, color, 0.06);
    ctx.globalAlpha = 0.95;
    this.line(arc, '#fff', 0.014);
    ctx.globalAlpha = 1;
  }

  /** They were blocked: now is the time. */
  private opening(z: number, now: number): void {
    const { ctx, c } = this;
    const q = this.at([0, 1.22, z]);
    ctx.strokeStyle = c.spark;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(q.x, q.y, (0.62 + 0.07 * Math.sin(now / 5)) * q.scale, 0, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** The streak a blade leaves: a crescent along a curve, thickest in the middle. */
  private slash(made: Pick<MadeCut, 'at'>, now: number, [from, over, to]: readonly [P3, P3, P3], color: string): void {
    const u = (now - made.at) / TRAVEL;
    if (u < 0 || u > 1.5) return;
    const head = smooth(Math.min(1, u * 1.05));
    const tail = Math.max(0, head - 0.75);
    const spot = (k: number): P3 => [0, 1, 2].map((i) => (1 - k) ** 2 * from[i]! + 2 * k * (1 - k) * over[i]! + k * k * to[i]!) as unknown as P3;
    const pts = Array.from({ length: 22 }, (_, i) => this.at(spot(mix(tail, head, i / 21))));
    const { ctx } = this;
    const crescent = (width: number, fill: string, alpha: number) => {
      const edge = (sign: 1 | -1) =>
        pts.map((p, i): P2 => {
          const a = pts[Math.max(0, i - 1)]!;
          const b = pts[Math.min(21, i + 1)]!;
          const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const half = (sign * width * p.scale * Math.sin((i / 21) ** 1.5 * Math.PI)) / 2;
          return [p.x - ((b.y - a.y) / long) * half, p.y + ((b.x - a.x) / long) * half];
        });
      ctx.globalAlpha = alpha * (u > 1 ? 1 - (u - 1) * 2 : 1);
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (const [x, y] of [...edge(1), ...edge(-1).reverse()]) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();
    };
    crescent(0.2, color, 0.75);
    crescent(0.09, '#fff', 0.95);
    ctx.globalAlpha = 1;
  }

  /** A burst where something was struck: a star that is gone at once, and splinters that fly. */
  private sparks(p: P3, age: number, size: number): void {
    const { ctx, c } = this;
    const q = this.at(p);
    const k = clamp(age / 30);
    const point = (i: number, r: number): P2 => {
      const a = (i / 11) * Math.PI * 2 + 0.3;
      return [q.x + Math.cos(a) * r, q.y + Math.sin(a) * r];
    };
    const reach = (i: number) => size * q.scale * (0.17 + 0.08 * (i % 3));
    if (age < 16) {
      const grow = 0.7 + 0.5 * smooth(age / 8);
      const star = (scale: number, fill: string) => {
        ctx.beginPath();
        for (let i = 0; i < 11; i++) {
          ctx.lineTo(...point(i, reach(i) * grow * scale));
          ctx.lineTo(...point(i + 0.5, size * q.scale * 0.075 * grow * scale));
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      };
      ctx.globalAlpha = 1 - smooth((age - 8) / 8);
      star(1.25, c.danger);
      star(1, c.spark);
    }
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = c.spark;
    ctx.lineWidth = Math.max(2.5, 0.03 * q.scale * (1 - k * 0.6));
    for (let i = 0; i < 11; i++) {
      const r = reach(i);
      ctx.beginPath();
      ctx.moveTo(...point(i, r * (0.6 + k * 1.2)));
      ctx.lineTo(...point(i, r * (0.9 + k * 1.7)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Quick cuts ----------

  private slice(f: Frame, s: SliceState): void {
    const { ctx, c } = this;
    const now = s.tick + f.part;
    const age = now - s.since;
    const z = POLE_Z;
    ctx.globalAlpha = 0.3;
    this.oval([0, 0, z], 0.4, 0.09, '#000');
    ctx.globalAlpha = 1;
    const last = s.phase === 'over' ? s.results.at(-1) : undefined;
    if (s.phase === 'target') this.pole(z, 0.82 + 0.18 * smooth(age / 5), s.arrow);
    else if (last?.outcome === 'clean') this.halves(z, last.arrow, age / 120);
    else if (last?.made && last.outcome === 'wrong') this.pole(z, 1 - smooth((age - 40) / 25), s.arrow);
    else if (last?.outcome === 'slow') this.pole(z, 1 - smooth(age / 18), s.arrow);
    // The box it springs out of.
    this.shape([[-0.3, 0.34, z - 0.12], [0.3, 0.34, z - 0.12], [0.34, 0, z - 0.12], [-0.34, 0, z - 0.12]], c['timber-light'], c.timber, 0.02);
    this.shape([[-0.3, 0.34, z - 0.12], [0.3, 0.34, z - 0.12], [0.27, 0.36, z + 0.12], [-0.27, 0.36, z + 0.12]], c.timber);

    if (last?.outcome === 'clean' && age < 45) this.sparks([0, 1.25, z], age, 1.1);
    if (f.sliced) this.slash(f.sliced, now, onThem(f.sliced.cut, z), this.players[0]);
    this.ownSword(this.shown[0], this.players[0]);
  }

  private stem(z: number, low: number, high: number, top: 'whole' | 'cut'): void {
    const { c } = this;
    const r = 0.13;
    this.shape([[-r, low, z], [r, low, z], [r, high, z], [-r, high, z]], c.pole, c['pole-dark'], 0.015);
    this.shape([[-r * 0.65, low, z], [-r * 0.3, low, z], [-r * 0.3, high, z], [-r * 0.65, high, z]], c['pole-light']);
    this.shape([[r * 0.6, low, z], [r, low, z], [r, high, z], [r * 0.6, high, z]], c['pole-dark']);
    for (let y = Math.ceil((low + 0.02) / 0.42) * 0.42; y < high - 0.02; y += 0.42) {
      this.line([[-r - 0.012, y, z], [r + 0.012, y, z]], c['pole-dark'], 0.045);
      this.line([[-r, y + 0.012, z], [r, y + 0.012, z]], c['pole-light'], 0.012);
    }
    this.oval([0, high, z], r, 0.035, top === 'cut' ? c['pole-inside'] : c['pole-light']);
  }

  private pole(z: number, up: number, arrow: Cut): void {
    if (up <= 0) return;
    const { ctx } = this;
    const high = 0.34 + 1.62 * up;
    this.stem(z, 0.34, high, 'whole');
    // The arrow, much bigger than life: this is what you react to.
    const y = high - 0.72;
    const turn = ([x, dy]: P2): P3 => (arrow === 'down' ? [dy, y - x, z - 0.15] : [arrow === 'left' ? -x : x, y + dy, z - 0.15]);
    const shape = ([[-0.5, -0.075], [0.16, -0.075], [0.16, -0.22], [0.56, 0], [0.16, 0.22], [0.16, 0.075], [-0.5, 0.075]] as const).map(turn);
    ctx.globalAlpha = clamp(up * 1.5 - 0.5);
    this.shape(shape, this.c.arrow, this.c.danger, 0.035);
    ctx.globalAlpha = 1;
  }

  /** Two pieces part along the cut and drop. */
  private halves(z: number, arrow: Cut, t: number): void {
    const { ctx } = this;
    const fall = 4.9 * t * t;
    const turned = (about: P3, angle: number, dx: number, dy: number, draw: () => void) => {
      const q = this.at(about);
      ctx.save();
      ctx.translate(q.x + dx * q.scale, q.y - dy * q.scale);
      ctx.rotate(angle);
      ctx.translate(-q.x, -q.y);
      draw();
      ctx.restore();
    };
    if (arrow !== 'down') {
      const way = arrow === 'left' ? -1 : 1;
      this.stem(z, 0.34, 1.22, 'cut');
      turned([0, 1.6, z], way * t * 3.2, way * t * 1.5, 0.5 * t - fall, () => this.stem(z, 1.24, 1.96, 'whole'));
      return;
    }
    for (const side of [-1, 1] as const) {
      turned([side * 0.07, 0.36, z], side * Math.min(1.5, 0.15 * t + 3.4 * t * t), side * 0.03, 0, () => {
        ctx.beginPath();
        const a = this.at([side < 0 ? -0.2 : 0, 2.1, z]);
        const b = this.at([side < 0 ? 0 : 0.2, 0.3, z]);
        ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.clip();
        this.stem(z, 0.34, 1.96, 'whole');
        this.line([[side * 0.008, 0.34, z], [side * 0.008, 1.96, z]], this.c['pole-inside'], 0.04);
      });
    }
  }
}

// ---------- Where things are ----------

/** Cuts off whatever is behind the eye. */
function clip(a: P3, b: P3): [P3 | null, P3 | null] {
  if (a[2] < NEAR && b[2] < NEAR) return [null, null];
  const cut = (p: P3, q: P3): P3 => {
    if (p[2] >= NEAR) return p;
    const k = (NEAR - p[2]) / (q[2] - p[2]);
    return [mix(p[0], q[0], k), mix(p[1], q[1], k), NEAR];
  };
  return [cut(a, b), cut(b, a)];
}

const mirror = (g: Guard | null): Guard | null => (g === 'left' ? 'right' : g === 'right' ? 'left' : g);

/** 0 apart, 1 as a cut lands. */
function closeness(cut: MadeCut | null, now: number): number {
  if (!cut) return 0;
  const u = (now - cut.at) / TRAVEL;
  return u < 0 ? 0 : u < 1 ? smooth(u) : 1 - smooth((u - 1) / 2);
}

/** A cut's path on the other fighter, as the one cutting sees it: from, by way of, to. */
function onThem(cut: Cut, z: number): readonly [P3, P3, P3] {
  if (cut === 'down') return [[0.12, 2.35, z - 0.6], [0.16, 1.9, z - 0.5], [0, 1.15, z - 0.3]];
  const way = cut === 'left' ? -1 : 1;
  return [[-way * 0.75, 1.5, z - 0.5], [0, 1.05, z - 0.6], [way * 0.6, 1.25, z - 0.3]];
}
/** The same, coming at you: a blade going to their left comes in from yours. */
function onMe(cut: Cut): readonly [P3, P3, P3] {
  if (cut === 'down') return [[0.05, 2.15, 1.3], [0.12, 1.85, 1], [0, 1.1, 0.8]];
  const way = cut === 'left' ? 1 : -1;
  return [[-way * 0.85, 1.65, 1.2], [-way * 0.1, 1.15, 0.9], [way * 0.45, 1.3, 0.8]];
}
const spotOnThem = (cut: Cut, z: number): P3 => (cut === 'down' ? [0, 1.75, z - 0.2] : [cut === 'left' ? 0.22 : -0.22, 1.18, z - 0.3]);
const spotOnMe = (cut: Cut): P3 => (cut === 'down' ? [0, 1.95, 1] : [cut === 'left' ? -0.45 : 0.45, 1.5, 1]);

/**
 * Where the hands go for a sword pointing this way. The phone knows its angle, not its place, so
 * this fills in what a body would do: lift it overhead to cover the head, carry it to one side.
 */
function held([x, ahead, up]: V3): { grip: P3; pommel: P3; tipAt: P3 } {
  const across = smooth((Math.abs(x) - 0.45) / 0.4) * (1 - smooth((Math.abs(up) - 0.2) / 0.25)) * (1 - smooth((ahead - 0.35) / 0.3));
  const beside = smooth((up - 0.4) / 0.25) * clamp(x / 0.35, -1, 1) * (1 - smooth((ahead - 0.45) / 0.25));
  const raised = smooth((up - 0.6) / 0.4) * smooth((0.35 - ahead) / 0.5) * (1 - Math.abs(beside));
  const grip: P3 = [beside * 0.32 - across * x * 0.52, 1.12 + across * 0.66 + raised * 0.45 - Math.abs(beside) * 0.02, 0.4 - raised * 0.1];
  const go = (length: number): P3 => [grip[0] + x * length, grip[1] + up * length, grip[2] + ahead * length];
  return { grip, pommel: go(-0.24), tipAt: go(0.95) };
}

// ---------- Acting for whoever has no phone ----------

const direction = (up: number, right: number): V3 => {
  const [u, r] = [(up * Math.PI) / 180, (right * Math.PI) / 180];
  return [Math.sin(r) * Math.cos(u), Math.cos(r) * Math.cos(u), Math.sin(u)];
};
/** On guard, breathing. */
function rest(tick: number): V3 {
  return direction(24 + Math.sin(tick / 60) * 2, -3 + Math.sin(tick / 47) * 2);
}
const WOUND: Record<Cut, V3> = { down: direction(118, 0), left: direction(28, 88), right: direction(28, -88) };
const GUARDING: Record<Guard, V3> = { head: direction(3, -80), left: direction(63, -72), right: direction(63, 72) };

function cutting(cut: Cut, age: number): V3 {
  const k = smooth(age / (TRAVEL * 0.9));
  if (cut === 'down') return direction(mix(105, 2, k), 0);
  const way = cut === 'left' ? 1 : -1;
  return direction(mix(24, 4, k), way * mix(80, -22, k));
}

const latestCut = (f: Frame, p: Player) => (f.state.game === 'duel' ? f.state.fighters[p].cut : p === 0 ? f.sliced : null);
const busy = (f: Frame, p: Player) => {
  const cut = latestCut(f, p);
  return !!cut && f.state.tick - cut.at < TRAVEL + 12;
};

function actedTip(f: Frame, p: Player): V3 {
  const { state: s } = f;
  const now = s.tick + f.part;
  const cut = latestCut(f, p);
  if (cut && busy(f, p)) return cutting(cut.cut, now - cut.at);
  if (s.game === 'slice') return s.guard ? GUARDING[s.guard] : direction(16 + Math.sin(now / 60) * 2, 24); // out of the arrow's way
  if (p === 1 && s.bot.raised) return WOUND[s.bot.raised.cut];
  if (s.phase === 'point' && matchOver(s) && s.last?.by === p) return direction(95, 0);
  if (isOpen(s, p) && s.last?.kind === 'block') return direction(35 + Math.sin(now / 4) * 6, 40);
  const { guard } = s.fighters[p];
  return guard ? GUARDING[guard] : rest(now + p * 40);
}

function towards(from: V3, to: V3, ms: number, settle: number): V3 {
  const k = 1 - Math.exp(-ms / settle);
  const v = [0, 1, 2].map((i) => mix(from[i]!, to[i]!, k)) as [number, number, number];
  const n = Math.hypot(...v);
  // Exactly opposite directions meet in the middle; go by way of straight ahead.
  return n < 0.05 ? [0, 1, 0] : (v.map((x) => x / n) as unknown as V3);
}
