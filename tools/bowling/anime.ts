/**
 * Anime mode: what is drawn over, behind and sometimes instead of a lane. Loaded only once somebody
 * turns it on. Flat shapes and no filters or shadows, because it has to run on a weak TV: an impact
 * frame is less work than the alley it replaces, and lettering is painted once and then stamped.
 */
import { noise, tone } from '../../src/motion/synth.ts';
import { playerUp, TICKS_PER_SECOND, type GameState, type Lane } from './game.ts';
import { KANA } from './kana.ts';
import { Flashes, heat, HOLD_MS, lagAt, LATE_MS, Replay, shoutFor, type Moment, type Shout, type Tone } from './moments.ts';
import { BALL_R, FASTEST, HEAD_PIN } from './pins.ts';
import type { Box, Drama, LaneLook, Painter } from './view.ts';

interface Hit {
  /** Since the first picture of it, and -1 before that. */
  ms: number;
  force: number;
  flash: boolean;
}

interface LaneDrama {
  replay: Replay;
  hit: Hit | null;
  phase: Lane['phase'];
  /** Whose strikes feed the fire, settled when the ball leaves. */
  heat: number;
  /** Seconds into the roll when the ball went into the gutter. */
  lost: number | null;
  shout: Shout | null;
  letters: HTMLCanvasElement | null;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const TAU = Math.PI * 2;
/** The same few numbers for the same seeds, so a drawing holds still until its seed changes. */
const chance = (i: number, seed: number) => {
  const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Shoots past the end and settles. */
const pop = (v: number) => 1 + 2.7 * (clamp(v) - 1) ** 3 + 1.7 * (clamp(v) - 1) ** 2;

/** Hand-drawn things change this often, as if on twos. */
const REDRAW_MS = 84;

/** When the two pictures-in-picture are up: seconds after the throw, and metres before the pins. */
const GLARE = { from: 0.06, to: 0.85 };
const DREAD = { from: 7.2, to: 2.4 };
/** And how long the pins enjoy a ball in the gutter. */
const RELIEF_S = 1.1;

const COLORS = ['ink', 'paper', 'gold', 'gold-deep', 'nice', 'nice-deep', 'calm', 'calm-deep', 'gloom', 'gloom-deep', 'hot', 'panel'] as const;
type Colors = Record<(typeof COLORS)[number], string>;

export class Anime implements Drama {
  private readonly c: Colors;
  private readonly players: readonly string[];
  private readonly lanes: LaneDrama[] = [];
  private readonly flashes = new Flashes();
  private clock = 0;
  private seed = 0;
  private still = calm();

  constructor(stage: HTMLElement) {
    const css = getComputedStyle(stage);
    this.c = Object.fromEntries(COLORS.map((n) => [n, css.getPropertyValue(`--an-${n}`).trim()])) as Colors;
    this.players = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => css.getPropertyValue(`--player-${n}`).trim());
  }

  // ---------- What happens when ----------

  tick(ms: number): void {
    this.clock += ms;
    this.still = calm();
    this.seed = this.still ? 1 : Math.floor(this.clock / REDRAW_MS) % 997;
  }

  hit(n: number, speed: number): void {
    const l = this.lanes[n];
    if (!l) return;
    l.hit = { ms: -1, force: speed / FASTEST, flash: !this.still && this.flashes.take(this.clock) };
    // A big drum.
    tone(120, 34, 0.7, 0.8);
    tone(62, 30, 0.9, 0.5);
    noise(190, 0.3, 1.2);
  }

  /** What this lane looks like now, which is a little while ago after a hit. */
  shown(n: number, now: Moment, ms: number, s: GameState): Moment {
    const l = (this.lanes[n] ??= { replay: new Replay(), hit: null, phase: 'ready', heat: 0, lost: null, shout: null, letters: null });
    l.replay.add(now);
    if (l.hit) {
      l.hit.ms = l.hit.ms < 0 ? 0 : l.hit.ms + ms;
      if (l.hit.ms > LATE_MS || now.lane.phase === 'ready') l.hit = null;
    }
    const m = l.hit && !this.still ? l.replay.before(lagAt(l.hit.ms)) : now;
    const { phase } = m.lane;
    if (phase !== l.phase) {
      l.phase = phase;
      l.shout = shoutFor(m.lane);
      l.letters = null;
      l.lost = null;
      if (phase === 'rolling') {
        l.heat = heat(s, playerUp(m.lane));
        noise(1900, 0.3, 0.5);
        tone(300, 1500, 0.22, 0.1, 'sawtooth');
      }
      if (l.shout) slam(l.shout.tone);
    }
    return m;
  }

  /** Draws an impact frame in place of the lane. False when it is time for the lane itself. */
  instead(p: Painter, n: number, { lane }: Moment): boolean {
    const hit = this.lanes[n]?.hit;
    if (!hit?.flash || hit.ms >= HOLD_MS || !lane.ball) return false;
    const { ctx, box } = p;
    const color = this.players[playerUp(lane)]!;
    const at = p.at([lane.ball.x, BALL_R, Math.min(lane.ball.z, HEAD_PIN)]);
    const [back, front] = hit.ms < 62 ? [this.c.paper, this.c.ink] : hit.ms < 128 ? [this.c.ink, this.c.paper] : [color, this.c.ink];
    const size = Math.max(box.w, box.h);
    ctx.fillStyle = back;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    const seed = hit.ms < 62 ? 3 : hit.ms < 128 ? 8 : 5;
    spikes(ctx, at.x, at.y, size * 0.17, size * 1.2, 54, 0.032, seed, front);
    star(ctx, at.x, at.y, size * 0.125, size * 0.27, 13, seed, front);
    star(ctx, at.x, at.y, size * 0.108, size * 0.22, 13, seed, back);
    p.flat(lane, front);
    return true;
  }

  /** Fire around the ball, drawn before the ball itself. */
  behind(p: Painter, n: number, x: number, y: number, r: number, color: string, power: number): void {
    const { ctx } = p;
    const level = this.lanes[n]?.heat ?? 0;
    const size = (0.7 + 1.1 * power + 0.28 * Math.min(4, level)) * r;
    const outer = level > 1 ? this.c.gold : color;
    const inner = level > 1 ? this.c.hot : this.c.paper;
    ctx.globalAlpha = 0.85;
    flames(ctx, x, y, r, size, this.seed, outer);
    ctx.globalAlpha = 0.9;
    flames(ctx, x, y, r * 0.98, size * 0.5, this.seed + 31, inner);
    ctx.globalAlpha = 1;
  }

  /** Everything over a lane. */
  over(p: Painter, n: number, s: GameState, { lane, tick, part }: Moment, look: LaneLook): void {
    const l = this.lanes[n];
    if (!l || s.phase !== 'playing') return;
    const color = this.players[playerUp(lane)]!;
    const t = (tick + part - lane.since) / TICKS_PER_SECOND;
    if (lane.phase === 'ready' && (lane.held || look.meter !== null)) this.windUp(p, look.meter ?? 0.6, color);
    if (lane.phase === 'rolling') this.rolling(p, l, lane, t, color);
    if (lane.phase === 'clear' && l.shout) this.verdict(p, l, l.shout, t, color);
  }

  private windUp({ ctx, box }: Painter, power: number, color: string): void {
    const [x, y, size] = [box.x + box.w / 2, box.y + box.h * 0.86, Math.hypot(box.w, box.h)];
    ctx.globalAlpha = 0.25 + 0.45 * power;
    spikes(ctx, x, y, size * (0.5 - 0.16 * power), size, 34, 0.012 + 0.012 * power, this.seed, color);
    ctx.globalAlpha = 1;
    // The rumble climbs either side of the ball.
    const big = Math.min(box.w, box.h) * 0.085;
    for (let i = 0; i < 6; i++) {
      const rise = this.still ? i / 6 : (i / 6 + this.clock / 2600) % 1;
      const side = i % 2 ? 1 : -1;
      const shiver = this.still ? 0 : (chance(i, this.seed) - 0.5) * big * 0.14 * power;
      ctx.globalAlpha = Math.sin(rise * Math.PI) * (0.35 + 0.65 * power);
      kana(ctx, 'ゴ', x + side * (box.w * 0.27 + (i % 3) * big * 0.5) + shiver, y - rise * box.h * 0.5 + shiver, big * (0.8 + 0.5 * power), this.c.ink, color);
    }
    ctx.globalAlpha = 1;
  }

  private rolling(p: Painter, l: LaneDrama, lane: Lane, t: number, color: string): void {
    const { ctx, box } = p;
    const ball = lane.ball;
    if (!ball) return;
    const size = Math.hypot(box.w, box.h);
    const force = lane.speed / FASTEST;
    if (!l.hit && !ball.gone && !ball.gutter) {
      const goal = p.at([0, 0.2, HEAD_PIN]);
      ctx.globalAlpha = 0.5 * clamp(t / 0.15);
      spikes(ctx, goal.x, goal.y, size * (0.52 - 0.14 * force), size, 46, 0.014, this.seed, this.c.paper);
      ctx.globalAlpha = 1;
    }
    if (t > GLARE.from && t < GLARE.to) {
      const u = (t - GLARE.from) / (GLARE.to - GLARE.from);
      this.band(p, u, -0.1, color, (w, h) => this.glare(ctx, w, h, color, u, l.heat));
    }
    const away = HEAD_PIN - ball.z;
    const left = lane.pins.filter((pin) => !pin.down).length;
    if (ball.gutter) l.lost ??= t;
    if (l.lost !== null) {
      const u = (t - l.lost) / RELIEF_S;
      if (u < 1 && !l.hit) this.band(p, u, 0.08, this.c.calm, (w, h) => this.pinFaces(ctx, w, h, left, true));
    } else if (!l.hit && !ball.gone && away < DREAD.from && away > DREAD.to) {
      const u = (DREAD.from - away) / (DREAD.from - DREAD.to);
      this.band(p, u, 0.08, this.c.gloom, (w, h) => this.pinFaces(ctx, w, h, left, false));
    }
    if (l.hit) this.shockwave(p, l.hit, color);
  }

  private shockwave(p: Painter, hit: Hit, color: string): void {
    const { ctx, box } = p;
    const from = hit.flash ? HOLD_MS : 0;
    const u = (hit.ms - from) / 520;
    if (u < 0 || u > 1) return;
    const at = p.at([0, 0.2, HEAD_PIN]);
    const size = Math.max(box.w, box.h);
    const fade = 1 - u;
    ctx.globalAlpha = fade;
    if (!this.still) spikes(ctx, at.x, at.y, size * (0.16 + 0.4 * u), size * 1.2, 40, 0.02 * fade, this.seed, this.c.paper);
    for (const [grow, thick, fill] of [[1, 0.035, color], [0.8, 0.018, this.c.paper]] as const) {
      ctx.beginPath();
      ctx.ellipse(at.x, at.y, size * 0.5 * grow * u ** 0.5, size * 0.2 * grow * u ** 0.5, 0, 0, TAU);
      ctx.lineWidth = size * thick * fade;
      ctx.strokeStyle = fill;
      ctx.stroke();
    }
    ctx.globalAlpha = Math.min(1, fade * 2);
    const big = Math.min(box.w, box.h) * 0.24 * (this.still ? 1 : pop(u * 4)) * (0.7 + 0.3 * hit.force);
    kana(ctx, 'ド', box.x + box.w * 0.24, box.y + box.h * 0.5, big, this.c.ink, this.c.gold, -0.16);
    kana(ctx, 'ン', box.x + box.w * 0.76, box.y + box.h * 0.44, big, this.c.ink, this.c.gold, 0.1);
    ctx.globalAlpha = 1;
  }

  private verdict(p: Painter, l: LaneDrama, shout: Shout, t: number, color: string): void {
    const { ctx, box } = p;
    const far = Math.hypot(box.w, box.h);
    const size = Math.min(far, box.w * 1.25);
    const [x, y] = [box.x + box.w / 2, box.y + box.h * 0.53];
    const out = clamp((1.86 - t) / 0.2);
    const inn = clamp(t / 0.16);
    const turn = this.still ? 0 : t * 0.22;
    if (shout.tone === 'gold') {
      // Nothing is left standing, so the whole lane can go behind the rays.
      ctx.globalAlpha = Math.min(inn, out);
      ctx.fillStyle = this.c['gold-deep'];
      ctx.fillRect(box.x, box.y, box.w, box.h);
      rays(ctx, x, y, far, 14, turn, this.c.gold);
      star(ctx, x, y, size * 0.25, size * 0.37, 17, 4, color);
      star(ctx, x, y, size * 0.21, size * 0.33, 17, 4, this.c.paper);
      this.sparkles(ctx, box, t, 18, color);
    } else if (shout.tone === 'nice') {
      ctx.globalAlpha = Math.min(inn, out);
      const grow = this.still ? 1 : pop(t / 0.22);
      star(ctx, x, y, size * 0.2 * grow, size * 0.32 * grow, 15, 6, this.c.ink);
      star(ctx, x, y, size * 0.185 * grow, size * 0.3 * grow, 15, 6, this.c.paper);
      star(ctx, x, y, size * 0.165 * grow, size * 0.265 * grow, 15, 6, this.c['nice-deep']);
      this.sparkles(ctx, box, t, 10, this.c.gold);
    } else if (shout.tone === 'gloom') this.gloom(ctx, box, Math.min(clamp(t / 0.35), out));
    ctx.globalAlpha = out;
    l.letters ??= lettering(shout, this.c, box, p.font);
    const art = l.letters;
    // Slams in from close by, then hardly moves.
    const slammed = shout.tone === 'gloom' ? 1 : 1 + 2.4 * (1 - inn) ** 2;
    const scale = (box.w / art.width) * (this.still ? 1 : slammed * (1 + 0.02 * t));
    const settle = this.still ? 0 : Math.exp(-t * 14) * Math.sin(t * 70) * box.h * 0.02;
    const sink = shout.tone === 'gloom' && !this.still ? (1 - clamp(t / 0.35)) * -0.1 * box.h : 0;
    ctx.drawImage(art, x - (art.width * scale) / 2, y - (art.height * scale) / 2 + settle + sink, art.width * scale, art.height * scale);
    ctx.globalAlpha = 1;
  }

  /** Four-pointed twinkles that fly outwards. */
  private sparkles(ctx: CanvasRenderingContext2D, box: Box, t: number, count: number, color: string): void {
    const size = Math.min(box.w, box.h);
    const far = this.still ? 0.8 : 1 - Math.exp(-t * 3.2);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + chance(i, 2);
      const out = far * (0.45 + 0.55 * chance(i, 5));
      const r = size * 0.05 * (0.5 + chance(i, 7)) * (this.still ? 1 : 0.6 + 0.4 * Math.sin(t * 9 + i * 2));
      twinkle(ctx, box.x + box.w * (0.5 + 0.52 * out * Math.cos(angle)), box.y + box.h * (0.45 + 0.5 * out * Math.sin(angle)), r, i % 2 ? color : this.c.paper, this.c.ink);
    }
  }

  /** The air goes cold, and lines hang from the top. */
  private gloom(ctx: CanvasRenderingContext2D, box: Box, amount: number): void {
    const g = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
    g.addColorStop(0, this.c['gloom-deep']);
    g.addColorStop(1, 'transparent');
    ctx.globalAlpha = amount * 0.9;
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.beginPath();
    const lines = 34;
    for (let i = 0; i < lines; i++) {
      const x = box.x + (box.w * (i + 0.2 + 0.6 * chance(i, 1))) / lines;
      const thick = (box.w / lines) * (0.08 + 0.2 * chance(i, 3));
      ctx.moveTo(x - thick, box.y);
      ctx.lineTo(x + thick, box.y);
      ctx.lineTo(x, box.y + box.h * amount * (0.25 + 0.4 * chance(i, 9)));
    }
    ctx.fillStyle = this.c.gloom;
    ctx.fill();
  }

  // ---------- Pictures in the picture ----------

  /** A slanted strip across the lane, between the ball and the pins, that opens and shuts like an eye. `u` runs from 0 to 1. */
  private band({ ctx, box }: Painter, u: number, slant: number, color: string, paint: (w: number, h: number) => void): void {
    const open = this.still ? 1 : Math.min(pop(u / 0.16), clamp((1 - u) / 0.12));
    if (open <= 0) return;
    const { w } = box;
    const h = Math.min(box.h * 0.25, w * 0.3);
    ctx.save();
    ctx.translate(box.x + w / 2, box.y + box.h * 0.53);
    ctx.transform(1, slant, 0, 1, 0, 0);
    const edge = h * 0.05;
    ctx.fillStyle = this.c.ink;
    ctx.fillRect(-w / 2, (-h / 2 - edge * 2) * open, w, (h + edge * 4) * open);
    ctx.fillStyle = this.c.paper;
    ctx.fillRect(-w / 2, (-h / 2 - edge) * open, w, (h + edge * 2) * open);
    ctx.beginPath();
    ctx.rect(-w / 2, (-h / 2) * open, w, h * open);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    paint(w, h);
    ctx.restore();
  }

  /** The ball has made up its mind. */
  private glare(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, u: number, level: number): void {
    // Everything rushes past.
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const y = (chance(i, this.seed) - 0.5) * h;
      const x = (chance(i, this.seed + 9) - 0.5) * w;
      const long = w * (0.15 + 0.3 * chance(i, 4));
      const thick = h * 0.012 * (1 + chance(i, 6) * 2);
      ctx.moveTo(x - long, y);
      ctx.lineTo(x, y - thick);
      ctx.lineTo(x + long, y);
      ctx.lineTo(x, y + thick);
    }
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = this.c.paper;
    ctx.fill();
    ctx.globalAlpha = 1;
    const push = this.still ? 0 : (u - 0.5) * h * 0.25;
    ctx.translate(push, h * 0.1);
    // The finger holes, on its forehead.
    for (const [x, y, r] of [[-0.17, -0.5, 0.085], [0.17, -0.5, 0.085]] as const) dot(ctx, x * h, y * h, r * h, this.c.ink);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      // Inner corner low, outer corner high.
      const eye = new Path2D();
      eye.moveTo(0.2 * h, 0.1 * h);
      eye.lineTo(0.98 * h, -0.26 * h);
      eye.quadraticCurveTo(0.98 * h, 0.14 * h, 0.7 * h, 0.2 * h);
      eye.quadraticCurveTo(0.4 * h, 0.24 * h, 0.2 * h, 0.1 * h);
      ctx.fillStyle = this.c.paper;
      ctx.fill(eye);
      ctx.save();
      ctx.clip(eye);
      dot(ctx, 0.62 * h, 0.02 * h, 0.21 * h, this.c.ink);
      dot(ctx, 0.62 * h, 0.02 * h, 0.17 * h, level > 0 ? this.c.gold : color);
      dot(ctx, 0.62 * h, 0.02 * h, 0.08 * h, this.c.ink);
      ctx.restore();
      ctx.lineWidth = 0.035 * h;
      ctx.strokeStyle = this.c.ink;
      ctx.stroke(eye);
      polygon(ctx, [[0.12, 0.1], [1.06, -0.36], [1.02, -0.22], [0.24, 0.13]], h, this.c.ink);
      polygon(ctx, [[0.1, -0.06], [0.2, -0.16], [1.14, -0.56], [1.02, -0.38]], h, this.c.ink);
      ctx.restore();
      dot(ctx, side * 0.62 * h - 0.06 * h, -0.05 * h, 0.05 * h, this.c.paper);
    }
    // A glint, at the height of it.
    const glint = Math.sin(clamp((u - 0.3) / 0.5) * Math.PI);
    if (glint > 0) twinkle(ctx, 0.98 * h, -0.24 * h, 0.34 * h * glint, this.c.paper, this.c.ink);
  }

  /** The pins that are left see it coming, or see it miss. */
  private pinFaces(ctx: CanvasRenderingContext2D, w: number, h: number, left: number, safe: boolean): void {
    const room = Math.max(3, Math.min(7, Math.round(w / (h * 0.62))));
    const count = Math.min(room, left);
    const gap = w / room;
    for (let i = 0; i < count; i++) {
      const shiver = this.still || safe ? 0 : h * 0.025;
      const x = (i - (count - 1) / 2) * gap + (chance(i, this.seed) - 0.5) * shiver * 2;
      const y = h * (0.06 + 0.08 * chance(i, 1)) + (chance(i, this.seed + 5) - 0.5) * shiver;
      ctx.save();
      ctx.translate(x, y);
      const body = new Path2D();
      body.moveTo(-0.34 * h, 0.8 * h);
      body.bezierCurveTo(-0.34 * h, 0.45 * h, -0.15 * h, 0.45 * h, -0.17 * h, 0.3 * h);
      body.bezierCurveTo(-0.36 * h, 0.1 * h, -0.34 * h, -0.45 * h, 0, -0.45 * h);
      body.bezierCurveTo(0.34 * h, -0.45 * h, 0.36 * h, 0.1 * h, 0.17 * h, 0.3 * h);
      body.bezierCurveTo(0.15 * h, 0.45 * h, 0.34 * h, 0.45 * h, 0.34 * h, 0.8 * h);
      ctx.fillStyle = this.c.paper;
      ctx.fill(body);
      ctx.fillStyle = this.c.hot;
      ctx.fillRect(-0.165 * h, 0.31 * h, 0.33 * h, 0.05 * h);
      ctx.lineWidth = 0.035 * h;
      ctx.strokeStyle = this.c.ink;
      ctx.stroke(body);
      if (safe) this.smug(ctx, h);
      else this.scared(ctx, h, i);
      ctx.restore();
    }
  }

  private scared(ctx: CanvasRenderingContext2D, h: number, i: number): void {
    for (const side of [-1, 1]) {
      dot(ctx, side * 0.115 * h, -0.12 * h, 0.1 * h, this.c.ink);
      dot(ctx, side * 0.115 * h, -0.12 * h, 0.08 * h, this.c.paper);
      dot(ctx, side * 0.115 * h, -0.12 * h, 0.022 * h, this.c.ink);
      polygon(ctx, [[side * 0.05, -0.31], [side * 0.06, -0.27], [side * 0.22, -0.22], [side * 0.21, -0.26]], h, this.c.ink);
    }
    // A mouth that wobbles, or a scream.
    ctx.beginPath();
    if (i % 2) {
      ctx.ellipse(0, 0.11 * h, 0.065 * h, 0.09 * h, 0, 0, TAU);
      ctx.fillStyle = this.c.ink;
      ctx.fill();
    } else {
      for (let k = 0; k <= 6; k++) ctx.lineTo((k / 6 - 0.5) * 0.24 * h, (0.09 + (k % 2 ? 0.035 : 0)) * h);
      ctx.lineWidth = 0.028 * h;
      ctx.stroke();
    }
    // Sweat.
    for (const [x, y] of [[0.29, -0.3], [-0.3, -0.16]] as const) {
      ctx.beginPath();
      ctx.moveTo(x * h, (y - 0.1) * h);
      ctx.quadraticCurveTo((x + 0.07) * h, (y + 0.06) * h, x * h, (y + 0.06) * h);
      ctx.quadraticCurveTo((x - 0.07) * h, (y + 0.06) * h, x * h, (y - 0.1) * h);
      ctx.fillStyle = this.c.calm;
      ctx.fill();
      ctx.lineWidth = 0.016 * h;
      ctx.stroke();
    }
  }

  private smug(ctx: CanvasRenderingContext2D, h: number): void {
    ctx.lineWidth = 0.032 * h;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * 0.12 * h, -0.08 * h, 0.07 * h, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0.02 * h, 0.03 * h, 0.1 * h, 0.1 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }
}

/** Each verdict lands with a sound of its own. */
function slam(mood: Tone): void {
  switch (mood) {
    case 'gold':
      tone(90, 36, 0.6, 0.7);
      noise(4200, 0.5, 0.35);
      [1047, 1319, 1568, 2093].forEach((f, i) => setTimeout(() => tone(f, f, 0.4, 0.09, 'square'), 120 + i * 60));
      return;
    case 'nice':
      tone(110, 50, 0.3, 0.5);
      [1319, 1976].forEach((f, i) => setTimeout(() => tone(f, f, 0.35, 0.09, 'square'), i * 80));
      return;
    case 'calm':
      return tone(140, 70, 0.2, 0.4);
    case 'gloom':
      [392, 370, 349, 262].forEach((f, i) => setTimeout(() => tone(f, f * 0.94, i === 3 ? 0.7 : 0.24, 0.12, 'sawtooth'), i * 210));
  }
}

// ---------- Shapes ----------

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], size: number, fill: string): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x * size, y * size);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Lines from outside that point at a place, and stop at about `from` of it. */
function spikes(ctx: CanvasRenderingContext2D, x: number, y: number, from: number, to: number, count: number, thick: number, seed: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = ((i + chance(i, seed)) / count) * TAU;
    const r = from * (0.85 + 0.6 * chance(i, seed + 3));
    const half = thick * (0.3 + chance(i, seed + 7));
    ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
    ctx.lineTo(x + to * Math.cos(a - half), y + to * Math.sin(a - half));
    ctx.lineTo(x + to * Math.cos(a + half), y + to * Math.sin(a + half));
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A jagged burst, wider than it is tall. */
function star(ctx: CanvasRenderingContext2D, x: number, y: number, inner: number, outer: number, points: number, seed: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * TAU;
    const r = i % 2 ? inner : outer * (0.78 + 0.34 * chance(i, seed));
    ctx.lineTo(x + r * 1.25 * Math.cos(a), y + r * 0.8 * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Every other slice of a turning sun. */
function rays(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, count: number, turn: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + turn;
    ctx.moveTo(x, y);
    ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    ctx.lineTo(x + r * Math.cos(a + Math.PI / count), y + r * Math.sin(a + Math.PI / count));
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

function flames(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, size: number, seed: number, fill: string): void {
  const tongues = 15;
  ctx.beginPath();
  for (let i = 0; i < tongues * 2; i++) {
    const a = (i / (tongues * 2)) * TAU;
    // They reach up, and hardly go below the ball.
    const up = 0.5 - 0.5 * Math.sin(a);
    const out = i % 2 ? r * 1.06 : r * 1.06 + size * (0.25 + 1.15 * up ** 2) * (0.55 + 0.6 * chance(i, seed));
    ctx.lineTo(x + out * Math.cos(a) * (1 - 0.18 * up), y + out * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function twinkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, line: string): void {
  if (r <= 0) return;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) ctx.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
  ctx.lineWidth = r * 0.16;
  ctx.strokeStyle = line;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** One character, `size` across, around its middle. */
function kana(ctx: CanvasRenderingContext2D, c: string, x: number, y: number, size: number, line: string, fill: string, turn = 0): void {
  const path = new Path2D();
  for (const stroke of KANA[c] ?? []) stroke.forEach(([px, py], i) => (i ? path.lineTo(px * size, py * size) : path.moveTo(px * size, py * size)));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.transform(1, 0, -0.16, 1, 0, 0);
  ctx.translate(-size / 2, -size / 2);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  for (const [width, style] of [[0.34, line], [0.17, fill]] as const) {
    ctx.lineWidth = width * size;
    ctx.strokeStyle = style;
    ctx.stroke(path);
  }
  ctx.restore();
}

/** Paints the words once, as wide as the lane. */
function lettering({ text, kana: sound, detail, tone: mood }: Shout, c: Colors, box: Box, family: string): HTMLCanvasElement {
  const art = document.createElement('canvas');
  const ratio = Math.min(devicePixelRatio || 1, 1600 / box.w, 2);
  const [w, h] = [box.w * ratio, Math.min(box.h, box.w * 0.9) * ratio];
  art.width = Math.round(w);
  art.height = Math.round(h);
  const ctx = art.getContext('2d')!;
  const fontOf = (size: number) => `900 ${size}px ${family}`;
  const big = mood === 'gold' ? 0.84 : mood === 'nice' ? 0.7 : 0.58;
  ctx.font = fontOf(100);
  const widths = [...text].map((ch) => ctx.measureText(ch).width * 0.96);
  const size = Math.min((w * big * 100) / widths.reduce((a, b) => a + b, 0), h * 0.33);
  ctx.font = fontOf(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const total = (widths.reduce((a, b) => a + b, 0) * size) / 100;
  let x = (w - total) / 2;
  const letters = [...text].map((ch, i) => {
    const wide = (widths[i]! * size) / 100;
    const middle = x + wide / 2;
    x += wide;
    // Uphill, and no two quite alike.
    const along = (middle - w / 2) / w;
    return { ch, x: middle, y: h * 0.5 - along * size * (mood === 'gloom' ? -0.2 : 0.5), turn: (chance(i, 3) - 0.5) * 0.14, grow: 1 + (chance(i, 8) - 0.5) * 0.2 };
  });
  const each = (paint: (ch: string) => void, dx = 0, dy = 0) => {
    for (const l of letters) {
      ctx.save();
      ctx.translate(l.x + dx, l.y + dy);
      ctx.rotate(l.turn);
      ctx.transform(l.grow, 0, -0.2, l.grow, 0, 0);
      paint(l.ch);
      ctx.restore();
    }
  };
  const outline = (width: number, style: string, dx = 0, dy = 0) => {
    ctx.lineWidth = width * size;
    ctx.strokeStyle = style;
    each((ch) => ctx.strokeText(ch, 0, 0), dx, dy);
  };
  const deep = c[`${mood}-deep`];
  // Katakana behind it, half hidden.
  const step = Math.min(size * 0.62, (w * 0.8) / Math.max(1, sound.length));
  [...sound].forEach((ch, i) => kana(ctx, ch, w / 2 + (i - (sound.length - 1) / 2) * step * 1.12, h * 0.5 - size * 0.92 - (i - (sound.length - 1) / 2) * step * 0.14, step * 0.82, c.ink, mood === 'gloom' ? c.gloom : mood === 'gold' ? c.hot : c.paper, -0.08));
  outline(0.4, c.ink, size * 0.05, size * 0.07);
  outline(0.34, c.ink);
  outline(0.2, c.paper);
  outline(0.08, deep);
  const fill = ctx.createLinearGradient(0, -size * 0.42, 0, size * 0.42);
  fill.addColorStop(0, c.paper);
  fill.addColorStop(0.42, c[mood]);
  fill.addColorStop(1, deep);
  ctx.fillStyle = fill;
  each((ch) => ctx.fillText(ch, 0, 0));

  const small = Math.max(size * 0.2, 13 * ratio);
  ctx.font = `800 ${small}px ${family}`;
  const [dx, dy] = [w / 2, h * 0.5 + size * 0.84];
  ctx.lineWidth = small * 0.42;
  ctx.strokeStyle = c.ink;
  ctx.strokeText(detail, dx, dy);
  ctx.fillStyle = c.paper;
  ctx.fillText(detail, dx, dy);
  return art;
}
