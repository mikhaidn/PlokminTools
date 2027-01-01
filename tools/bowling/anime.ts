/**
 * Anime mode: what is drawn over, behind and sometimes instead of a lane, and how the camera moves.
 * Loaded only once somebody turns it on. Flat shapes, no filters and no shadows, and lettering is
 * painted once and then stamped.
 */
import { noise, tone } from '../../src/motion/synth.ts';
import { Director, type Staging } from './director.ts';
import { afterSlash, blast, bloom, cool, cracks, crowPasses, dreamy, ghost, onlooker, slash, spotlight, stamp, strut, taunt, toBeContinued } from './endings.ts';
import { cat, glare, pinHead, teacup, wideEyes, type PinMood } from './faces.ts';
import { finished, playerUp, TICKS_PER_SECOND, type GameState, type Lane } from './game.ts';
import { bolt, chance, clamp, COLORS, dot, flames, kana, petal, polygon, pop, rays, spikes, star, TAU, twinkle, words, type Colors, type Ink } from './ink.ts';
import { zoomFor } from './layout.ts';
import { Flashes, heat, HOLD_MS, lagAt, moveName, Replay, shoutFor, titleFor, wobbling, type Moment, type Scene, type Shout, type Title } from './moments.ts';
import { BALL_R, FASTEST, HEAD_PIN } from './pins.ts';
import type { Box, Camera, Drama, LaneLook, Painter } from './view.ts';

interface Hit {
  /** Since the first picture of it, and -1 before that. */
  ms: number;
  force: number;
  flash: boolean;
}

interface LaneDrama {
  replay: Replay;
  hit: Hit | null;
  /** Which game and phase this is, and for how long. */
  game: number;
  phase: Lane['phase'];
  age: number;
  /** Since the last picture. */
  ms: number;
  zoom: number;
  tilt: number;
  title: Title | null;
  /** Whose strikes feed the fire, and what the throw is called: both settled when the ball leaves. */
  heat: number;
  move: string;
  /** How this throw is staged, and which way the camera tips over. */
  take: { throw: Staging<'throw'>; approach: Staging<'approach'>; hit: Staging<'hit'>; boom: Staging<'boom'>; way: number };
  /** How its verdict is staged, and whether the ball looks on. */
  ending: Staging<Scene>;
  watched: boolean;
  /** Somebody crosses the lane. */
  cat: boolean;
  /** Seconds into the roll when the ball went into the gutter. */
  lost: number | null;
  /** The pin that can't decide, and for how long it has been watched. */
  wobble: { id: number; lean: number; ms: number } | null;
  shout: Shout | null;
  letters: HTMLCanvasElement | null;
  /** What the lane looked like before it was cut in two. */
  cut: HTMLCanvasElement | null;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Hand-drawn things change this often, as if on twos. */
const REDRAW_MS = 84;

/** When the two pictures-in-picture are up: seconds after the throw, and metres before the pins. */
const GLARE = { from: 0.06, to: 0.95 };
const DREAD = { from: 7.2, to: 2.4 };
/** And how long the pins enjoy a ball in the gutter. */
const RELIEF_S = 1.1;
const TITLE_MS = 1900;
/** A lane that has waited this long may have a visitor, one time in so many, who takes this long to cross. */
const CAT = { from: 2200, share: 0.07, ms: 4200 };
const WOBBLE_MS = 850;
/** The blade comes first, then the words. */
const SLASH_S = 0.44;
const STAMP_S = 0.46;
/** How long there is to read a verdict, just short of CLEAR. */
const READ_S = 1.86;

/** How much a picture has to grow so that its corners stay out of sight when it is turned about a place. */
function cover(box: Readonly<Box>, x: number, y: number, tilt: number): number {
  const [sin, cos] = [Math.sin(-tilt), Math.cos(tilt)];
  let most = 1;
  for (const px of [box.x - x, box.x + box.w - x])
    for (const py of [box.y - y, box.y + box.h - y]) {
      const [qx, qy] = [px * cos - py * sin, px * sin + py * cos];
      most = Math.max(most, qx / (qx < 0 ? box.x - x : box.x + box.w - x), qy / (qy < 0 ? box.y - y : box.y + box.h - y));
    }
  return most;
}

export class Anime implements Drama {
  private readonly c: Colors;
  private readonly players: readonly string[];
  private readonly lanes: LaneDrama[] = [];
  private readonly flashes = new Flashes();
  private readonly director = new Director();
  /** Where the list of episodes starts today. */
  private readonly episode = Math.floor(Math.random() * 99);
  private clock = 0;
  private seed = 0;
  private still = calm();
  private ended = 0;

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
    const l = (this.lanes[n] ??= { replay: new Replay(), hit: null, game: 0, phase: 'ready', age: 0, ms: 0, zoom: 1, tilt: 0, title: null, heat: 0, move: '', take: { throw: 'glare', approach: 'crowd', hit: 'ring', boom: 'ドン', way: 1 }, ending: 'blast', watched: true, cat: false, lost: null, wobble: null, shout: null, letters: null, cut: null });
    l.ms = ms;
    l.age += ms;
    l.replay.add(now);
    if (l.hit) {
      l.hit.ms = l.hit.ms < 0 ? 0 : l.hit.ms + ms;
      if (now.lane.phase === 'ready') l.hit = null;
    }
    const m = l.hit && !this.still ? l.replay.before(lagAt(l.hit.ms)) : now;
    const { lane } = m;
    if (lane.phase !== l.phase || s.game !== l.game) {
      l.phase = lane.phase;
      l.game = s.game;
      l.age = 0;
      const any = Math.floor(Math.random() * 99);
      const { director } = this;
      l.shout = shoutFor(lane, any);
      l.letters = l.cut = l.wobble = null;
      l.lost = null;
      l.title = titleFor(s, lane, this.episode);
      const player = playerUp(lane);
      if (lane.phase === 'ready') {
        l.heat = heat(s, player);
        l.cat = !this.still && director.maybe(CAT.share);
      }
      if (l.title) for (const [i, f] of [196, 262, 392].entries()) setTimeout(() => tone(f, f, 0.3, 0.1, 'square'), i * 90);
      if (lane.phase === 'rolling') {
        l.move = moveName(lane, l.heat, any);
        l.take = { throw: director.pick('throw'), approach: director.pick('approach'), hit: director.pick('hit'), boom: director.pick('boom'), way: director.maybe(0.5) ? 1 : -1 };
        noise(1900, 0.3, 0.5);
        tone(300, 1500, 0.22, 0.1, 'sawtooth');
      }
      if (l.shout) {
        l.ending = director.pick(l.shout.scene);
        l.watched = director.maybe(0.6);
        slam(l.shout, l.ending, this.still);
      }
    }
    return m;
  }

  /** Never quite still: leans in with the arm, tips over with the throw, and is thrown forward by the hit. */
  camera(p: Painter, n: number, { lane }: Moment, look: LaneLook): Camera | null {
    const l = this.lanes[n];
    if (!l || this.still) return null;
    const { box } = p;
    const { way } = l.take;
    const t = l.age / 1000;
    let [zoom, tilt] = [1, 0];
    let [x, y] = [box.x + box.w / 2, box.y + box.h * 0.86];
    if (lane.phase === 'ready') {
      const power = look.meter ?? (lane.held ? 0.6 : 0);
      zoom = 1 + 0.13 * power;
      tilt = 0.012 * power * Math.sin(this.clock / 260);
    } else if (lane.phase === 'rolling') {
      const goal = p.at([0, 0.2, HEAD_PIN]);
      [x, y] = [goal.x, clamp(goal.y, box.y + box.h * 0.2, box.y + box.h * 0.8)];
      const late = l.hit ? l.hit.ms - (l.hit.flash ? HOLD_MS : 0) : -1;
      if (late >= 0) {
        // Thrown forward, then creeps closer while the last pins make up their minds.
        l.zoom = 1.06 + 0.34 * Math.exp(-late / 150) + 0.16 * clamp((late - 300) / 1500);
        l.tilt = -way * 0.07 * Math.exp(-late / 260);
      }
      zoom = late >= 0 ? l.zoom : 1.04;
      tilt = late >= 0 ? l.tilt : way * 0.075 * clamp(1 - t / 1.15) ** 1.5;
    }
    const near = 1 - Math.exp(-l.ms / 85);
    l.zoom += (zoom - l.zoom) * near;
    l.tilt += (tilt - l.tilt) * near;
    return { x, y, tilt: l.tilt, zoom: Math.max(l.zoom, cover(box, x, y, l.tilt)) };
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
    const l = this.lanes[n];
    const level = l?.heat ?? 0;
    const size = (0.7 + 1.1 * power + 0.28 * Math.min(4, level)) * r;
    const outer = level > 1 ? this.c.gold : color;
    const inner = level > 1 ? this.c.hot : this.c.paper;
    if (l?.phase === 'rolling' && !l.hit && !this.still)
      // Where it was a moment ago.
      for (const k of [3, 2, 1]) {
        ctx.globalAlpha = 0.34 - 0.08 * k;
        dot(ctx, x, y + r * 0.62 * k, r * (1 + 0.1 * k), outer);
      }
    ctx.globalAlpha = 0.85;
    flames(ctx, x, y, r, size, this.seed, outer);
    ctx.globalAlpha = 0.9;
    flames(ctx, x, y, r * 0.98, size * 0.5, this.seed + 31, inner);
    ctx.globalAlpha = 1;
    if (this.still || (power < 0.8 && level < 2)) return;
    // More than it can hold.
    for (let i = 0; i < 2 + Math.min(3, level); i++) {
      const a = -Math.PI * (0.08 + 0.84 * chance(i, this.seed + 3));
      const far = r * (2.2 + 1.9 * chance(i, this.seed + 6));
      bolt(ctx, x + r * Math.cos(a), y + r * Math.sin(a), x + far * Math.cos(a), y + far * Math.sin(a), r * 0.1, this.seed + i, this.c.paper, outer);
    }
  }

  /** Everything over a lane. */
  over(p: Painter, n: number, s: GameState, { lane, tick, part }: Moment, look: LaneLook): void {
    const l = this.lanes[n];
    if (!l) return;
    const t = (tick + part - lane.since) / TICKS_PER_SECOND;
    if (finished(s) && lane.phase === 'done' && (s.overAt !== null || s.phase === 'idle')) {
      const since = s.phase === 'idle' ? 9 : (tick + part - s.overAt!) / TICKS_PER_SECOND;
      if (n === 0 && this.ended !== s.game) {
        this.ended = s.game;
        [110, 131, 165, 147].forEach((f, i) => setTimeout(() => tone(f, f * 0.99, 0.3, 0.16, 'sawtooth'), i * 170));
      }
      return toBeContinued(p.ctx, this.c, p.box, since, p.font, this.still);
    }
    if (s.phase !== 'playing') return;
    const color = this.players[playerUp(lane)]!;
    if (lane.phase === 'ready') {
      if (lane.held || look.meter !== null) {
        l.title = null;
        this.windUp(p, look.meter ?? 0.6, color);
        l.cat = false;
      } else if (l.title && l.age < TITLE_MS) this.card(p, l.title, l.age / TITLE_MS, color);
      const walked = (l.age - CAT.from) / CAT.ms;
      if (l.cat && walked > 0 && walked < 1) {
        const size = Math.min(p.box.w, p.box.h) * 0.17;
        p.ctx.save();
        p.ctx.translate(p.box.x + p.box.w * (1.14 * walked - 0.07), p.box.y + p.box.h * 0.66);
        cat(p.ctx, this.c, size, walked * 62);
        p.ctx.restore();
      }
    }
    if (lane.phase === 'rolling') this.rolling(p, l, lane, t, color);
    if (lane.phase === 'clear' && l.shout) this.verdict(p, l, l.shout, t, color);
  }

  /** The name of the episode. */
  private card(p: Painter, { small, big }: Title, u: number, color: string): void {
    const { ctx } = p;
    this.band(p, u, -0.05, this.c.ink, (w, h) => {
      this.streaks(ctx, w, h, color);
      const slide = this.still ? 0 : (0.5 - u) * w * 0.05;
      words(ctx, small, -slide, -h * 0.27, h * 0.16, w * 0.8, p.font, this.c.gold, this.c.ink);
      words(ctx, big, slide, h * 0.1, h * 0.38, w * 0.86, p.font, this.c.paper, color);
    });
  }

  private streaks(ctx: Ink, w: number, h: number, color: string): void {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.6;
    for (let i = 0; i < 16; i++) {
      const long = w * (0.1 + 0.3 * chance(i, 4));
      ctx.fillRect((chance(i, this.seed) - 0.5) * w * 1.2 - long / 2, (chance(i, this.seed + 2) - 0.5) * h, long, h * 0.016);
    }
    ctx.globalAlpha = 1;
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
    const { take } = l;
    if (!l.hit && !ball.gone && !ball.gutter && !(take.throw === 'quiet' && t < GLARE.to)) {
      const goal = p.at([0, 0.2, HEAD_PIN]);
      ctx.globalAlpha = 0.5 * clamp(t / 0.15);
      spikes(ctx, goal.x, goal.y, size * (0.52 - 0.14 * force), size, 46, 0.014, this.seed, this.c.paper);
      ctx.globalAlpha = 1;
    }
    if (t > GLARE.from && t < GLARE.to) {
      const u = (t - GLARE.from) / (GLARE.to - GLARE.from);
      if (take.throw === 'quiet') this.whisper(p, u, l.move);
      else if (take.throw === 'duel') this.band(p, u, 0.05, this.c.gloom, (w, h) => this.duel(ctx, w, h, color, u, l.heat), l.move);
      else this.band(p, u, -0.1 * take.way, color, (w, h) => glare(ctx, this.c, w, h, color, u, l.heat, this.seed, this.still), l.move);
    }
    const away = HEAD_PIN - ball.z;
    const left = lane.pins.filter((pin) => !pin.down).length;
    if (ball.gutter) l.lost ??= t;
    if (l.lost !== null) {
      const u = (t - l.lost) / RELIEF_S;
      if (u < 1 && !l.hit) this.band(p, u, 0.08, this.c.calm, (w, h) => this.crowd(ctx, w, h, left, true));
    } else if (take.approach !== 'none' && !l.hit && !ball.gone && away < DREAD.from && away > DREAD.to) {
      const u = (DREAD.from - away) / (DREAD.from - DREAD.to);
      if (take.approach === 'eyes') this.band(p, u, -0.04, this.c['gloom-deep'], (w, h) => (this.streaks(ctx, w, h, this.c.gloom), wideEyes(ctx, this.c, h, color, u, this.seed, this.still)));
      else if (take.approach === 'tea') this.band(p, u, 0, this.c.nice, (w, h) => this.crowd(ctx, w, h, left, true, true));
      else this.band(p, u, 0.08 * take.way, this.c.gloom, (w, h) => this.crowd(ctx, w, h, left, false));
    }
    if (l.hit) this.shockwave(p, l.hit, color, take);
    this.suspense(p, l, lane);
  }

  /** A close look at a pin that hasn't decided yet. */
  private suspense({ ctx, box }: Painter, l: LaneDrama, lane: Lane): void {
    const now = wobbling(lane);
    if (now && !l.wobble) {
      l.wobble = { ...now, ms: 0 };
      for (const wait of [0, 150, 420, 570]) setTimeout(() => tone(64, 38, 0.13, 0.9), wait);
    }
    const w = l.wobble;
    if (!w) return;
    w.ms += l.ms;
    if (w.ms > WOBBLE_MS) return;
    const pin = lane.pins.find(({ id }) => id === w.id);
    if (pin) w.lean = Math.hypot(pin.tx, pin.tz) * (Math.sign(pin.tx) || 1);
    const beat = this.still ? 0 : Math.exp(-(w.ms % 420) / 70) + 0.7 * Math.exp(-((w.ms + 270) % 420) / 70);
    const open = this.still ? 1 : pop(w.ms / 130) * clamp((WOBBLE_MS - w.ms) / 90);
    const r = Math.min(box.w * 0.24, box.h * 0.22) * open * (1 + 0.06 * beat);
    const [x, y] = [box.x + box.w * 0.74, box.y + box.h * 0.4];
    if (r <= 1) return;
    dot(ctx, x, y, r * 1.12, this.c.ink);
    dot(ctx, x, y, r * 1.06, this.c.paper);
    dot(ctx, x, y, r, this.c['gloom-deep']);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.clip();
    spikes(ctx, x, y, r * 0.75, r * 1.3, 30, 0.05, this.seed, this.c.gloom);
    ctx.translate(x, y + r * 0.9);
    ctx.rotate(clamp(w.lean * 2.2, -0.75, 0.75));
    ctx.translate(0, -r * 0.8);
    pinHead(ctx, this.c, r * 1.25, Math.abs(w.lean) > 0.2 ? 'scream' : 'scared', this.seed);
    ctx.restore();
    const big = r * 0.36;
    [...'ドクン'].forEach((ch, i) => kana(ctx, ch, x + (i - 1) * big * 1.2, y + r * 1.12 - i * big * 0.16, big * (1 + 0.12 * beat), this.c.ink, this.c.hot, -0.1));
  }

  private shockwave(p: Painter, hit: Hit, color: string, take: LaneDrama['take']): void {
    const { ctx, box } = p;
    const from = hit.flash ? HOLD_MS : 0;
    const u = (hit.ms - from) / 520;
    if (u < 0 || u > 1) return;
    const at = p.at([0, 0.2, HEAD_PIN]);
    const size = Math.max(box.w, box.h);
    const fade = 1 - u;
    ctx.globalAlpha = fade;
    if (!this.still) spikes(ctx, at.x, at.y, size * (0.16 + 0.4 * u), size * 1.2, 40, 0.02 * fade, this.seed, this.c.paper);
    const far = 1 - (1 - u) ** 2.4;
    if (take.hit === 'ring')
      for (const [grow, thick, fill] of [[1, 0.035, color], [0.8, 0.018, this.c.paper]] as const) {
        ctx.beginPath();
        ctx.ellipse(at.x, at.y, size * 0.5 * grow * u ** 0.5, size * 0.2 * grow * u ** 0.5, 0, 0, TAU);
        ctx.lineWidth = size * thick * fade;
        ctx.strokeStyle = fill;
        ctx.stroke();
      }
    else
      for (let i = 0; i < 30; i++) {
        const a = ((i + chance(i, 2)) / 30) * TAU;
        const reach = size * (0.12 + 0.5 * chance(i, 4)) * far;
        const [x, y] = [at.x + reach * Math.cos(a), at.y + reach * Math.sin(a) * 0.75];
        ctx.globalAlpha = Math.min(1, fade * 2.5);
        if (take.hit === 'petals') petal(ctx, x, y, size * 0.014 * (0.7 + chance(i, 6)), a + u * 5, i % 3 ? this.c.nice : this.c.paper);
        else {
          const big = size * 0.045 * (0.4 + chance(i, 6)) * (1 - 0.5 * u);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + u * 6 * (chance(i, 7) - 0.5));
          polygon(ctx, [[-0.5, -0.42], [1, 0], [-0.4, 0.5]], big * 1.25, this.c.ink);
          polygon(ctx, [[-0.5, -0.42], [1, 0], [-0.4, 0.5]], big, i % 2 ? color : this.c.paper);
          ctx.restore();
        }
      }
    ctx.globalAlpha = Math.min(1, fade * 2);
    const sound = [...take.boom];
    const big = Math.min(box.w, box.h) * (sound.length > 2 ? 0.19 : 0.24) * (this.still ? 1 : pop(u * 4)) * (0.7 + 0.3 * hit.force);
    sound.forEach((ch, i) => {
      const k = i / (sound.length - 1);
      kana(ctx, ch, box.x + box.w * (0.24 + 0.52 * k), box.y + box.h * (0.5 - 0.06 * k - (k === 0.5 ? 0.12 : 0)), big, this.c.ink, this.c.gold, -0.16 + 0.26 * k);
    });
    ctx.globalAlpha = 1;
  }

  private verdict(p: Painter, l: LaneDrama, shout: Shout, since: number, color: string): void {
    const { ctx, box } = p;
    const { scene, tone: mood } = shout;
    const far = Math.hypot(box.w, box.h);
    const size = Math.min(far, box.w * 1.25);
    const [x, y] = [box.x + box.w / 2, box.y + box.h * 0.53];
    const { ending } = l;
    /** Some of them need the middle of the picture for themselves. */
    const high = ending === 'cool' ? 0.17 : ending === 'spotlight' ? 0.13 : ending === 'bloom' ? 0.07 : 0;
    const sliced = ending === 'slash' && !this.still;
    const t = sliced ? since - SLASH_S : ending === 'stamp' && !this.still ? since - STAMP_S : since;
    const out = clamp((READ_S - since) / 0.2);
    const inn = clamp(t / 0.16);
    const turn = this.still ? 0 : since * 0.22;
    if (sliced) l.cut ??= snapshot(ctx, box);
    const watch = (face: 'wink' | 'stars' | 'awkward') => {
      ctx.globalAlpha = out;
      if (l.watched) onlooker(ctx, this.c, box, t, color, face, this.still);
    };
    // A stamp lands on a page that is already there. Everything else fades in.
    ctx.globalAlpha = sliced ? out : Math.min(clamp(since / 0.1), out);
    switch (ending) {
      case 'blast':
      case 'cool':
        // Nothing is left standing, so the whole lane can go behind the rays.
        ctx.fillStyle = this.c['gold-deep'];
        ctx.fillRect(box.x, box.y, box.w, box.h);
        if (ending === 'cool') {
          ctx.fillStyle = this.c.hot;
          ctx.fillRect(box.x, box.y, box.w, box.h);
          rays(ctx, x, box.y + box.h * 0.86, far, 18, turn, this.c['gold-deep']);
          cool(ctx, this.c, box, t, color, this.still);
          break;
        }
        rays(ctx, x, y, far, 14, turn, this.c.gold);
        star(ctx, x, y, size * 0.25, size * 0.37, 17, 4, color);
        star(ctx, x, y, size * 0.21, size * 0.33, 17, 4, this.c.paper);
        this.sparkles(ctx, box, t, 12, color);
        watch('stars');
        break;
      case 'bloom': {
        const sky = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
        sky.addColorStop(0, this.c.calm);
        sky.addColorStop(0.7, this.c.paper);
        sky.addColorStop(1, this.c.nice);
        ctx.fillStyle = sky;
        ctx.fillRect(box.x, box.y, box.w, box.h);
        bloom(ctx, this.c, box, t, color, Math.min(inn, out), this.still);
        break;
      }
      case 'slash':
        afterSlash(ctx, this.c, box, this.still ? 1 : Math.max(0, t), turn);
        if (l.cut && t < 0.2) slash(ctx, this.c, box, since, l.cut);
        if (t > 0) this.sparkles(ctx, box, t, 10, this.c.gold);
        watch('wink');
        break;
      case 'stamp':
        stamp(ctx, this.c, box, since, this.still);
        watch('wink');
        break;
      case 'burst': {
        const grow = this.still ? 1 : pop(t / 0.22);
        star(ctx, x, y, size * 0.2 * grow, size * 0.32 * grow, 15, 6, this.c.ink);
        star(ctx, x, y, size * 0.185 * grow, size * 0.3 * grow, 15, 6, this.c.paper);
        star(ctx, x, y, size * 0.165 * grow, size * 0.265 * grow, 15, 6, this.c['nice-deep']);
        this.sparkles(ctx, box, t, 10, this.c.gold);
        watch('wink');
        break;
      }
      case 'dreamy':
        dreamy(ctx, this.c, box, t, Math.min(inn, out), this.still);
        this.sparkles(ctx, box, t, 8, this.c.gold);
        onlooker(ctx, this.c, box, t, color, 'dreamy', this.still);
        break;
      case 'awkward':
        ctx.globalAlpha = out;
        onlooker(ctx, this.c, box, t, color, 'awkward', this.still);
        break;
      case 'crow':
        if (mood === 'gloom') this.gloom(ctx, box, 0.7 * Math.min(clamp(t / 0.35), out));
        break;
      case 'spotlight':
        spotlight(ctx, this.c, box, t, color, out, this.seed, this.still);
        break;
      default:
        this.gloom(ctx, box, Math.min(clamp(t / 0.35), out));
        ctx.globalAlpha = out;
        if (ending === 'ghost') ghost(ctx, this.c, box, t, color, out, this.still);
        else if (ending === 'taunt') taunt(ctx, this.c, box, t, p.font, this.still);
        else {
          const at = p.at([0, 0.2, HEAD_PIN]);
          cracks(ctx, this.c, box, at.x, at.y, this.still ? 1 : t);
        }
    }
    if (t <= 0) {
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = out;
    l.letters ??= lettering(shout, scene === 'strike' || scene === 'spare' || ending === 'dreamy', this.c, box, p.font);
    const art = l.letters;
    // Slams in from close by, then hardly moves.
    const slammed = mood === 'gloom' ? 1 : 1 + 2.4 * (1 - inn) ** 2;
    const scale = (box.w / art.width) * (this.still ? 1 : slammed * (1 + 0.02 * t));
    const settle = this.still ? 0 : Math.exp(-t * 14) * Math.sin(t * 70) * box.h * 0.02;
    const sink = mood === 'gloom' && !this.still ? (1 - clamp(t / 0.35)) * -0.1 * box.h : 0;
    ctx.drawImage(art, x - (art.width * scale) / 2, y - box.h * high - (art.height * scale) / 2 + settle + sink, art.width * scale, art.height * scale);
    if (ending === 'crow') crowPasses(ctx, this.c, box, t, this.still);
    if (scene === 'strike') {
      if (shout.streak > 2) strut(ctx, this.c, box, t, this.still);
      if (ending === 'blast' && !this.still) blast(ctx, this.c, box, t);
    }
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

  /** A slanted strip across the lane, between the ball and the pins, that opens and shuts like an eye. `u` runs from 0 to 1. `name` slides in along its upper edge. */
  private band({ ctx, box, font }: Painter, u: number, slant: number, color: string, paint: (w: number, h: number) => void, name = ''): void {
    const open = this.still ? 1 : Math.min(pop(u / 0.16), clamp((1 - u) / 0.12));
    if (open <= 0) return;
    const { w } = box;
    const h = Math.min(box.h * 0.25, w * 0.3);
    // On a tall lane the ball is further up, and it has to stay in sight.
    const ball = box.h * 0.2 + 0.3 * zoomFor(w, box.h);
    ctx.save();
    ctx.translate(box.x + w / 2, box.y + Math.min(box.h * 0.53, ball - h * 0.85));
    ctx.transform(1, slant, 0, 1, 0, 0);
    const edge = h * 0.05;
    ctx.fillStyle = this.c.ink;
    ctx.fillRect(-w / 2, (-h / 2 - edge * 2) * open, w, (h + edge * 4) * open);
    ctx.fillStyle = this.c.paper;
    ctx.fillRect(-w / 2, (-h / 2 - edge) * open, w, (h + edge * 2) * open);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w / 2, (-h / 2) * open, w, h * open);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    paint(w, h);
    ctx.restore();
    if (name) {
      const slide = this.still ? 0 : (1 - clamp((u - 0.05) / 0.16)) ** 2 * w - u * w * 0.03;
      words(ctx, `${name}!`, slide, (-h / 2) * open - h * 0.1, h * 0.3, w * 0.92, font, this.c.gold, this.c.ink);
    }
    ctx.restore();
  }

  /** The pins that are left see it coming, or see it miss. */
  private crowd(ctx: Ink, w: number, h: number, left: number, safe: boolean, tea = false): void {
    const room = Math.max(3, Math.min(7, Math.round(w / (h * 0.62))));
    const count = Math.min(room, left);
    const gap = w / room;
    if (left === 1 && !safe) this.streaks(ctx, w, h, this.c.paper);
    for (let i = 0; i < count; i++) {
      const mood: PinMood = safe ? 'smug' : left === 1 ? 'hero' : i % 2 ? 'scream' : 'scared';
      const shiver = this.still || safe ? 0 : h * 0.025;
      ctx.save();
      ctx.translate((i - (count - 1) / 2) * gap + (chance(i, this.seed) - 0.5) * shiver * 2, h * (0.06 + 0.08 * chance(i, 1)) + (chance(i, this.seed + 5) - 0.5) * shiver);
      pinHead(ctx, this.c, h, mood, this.seed);
      if (tea) teacup(ctx, this.c, h, this.seed + i);
      ctx.restore();
    }
  }

  /** The ball on one side, and one of them who won't step aside. */
  private duel(ctx: Ink, w: number, h: number, color: string, u: number, strikes: number): void {
    this.streaks(ctx, w, h, this.c.paper);
    ctx.save();
    ctx.translate(w * 0.27 + (this.still ? 0 : (0.5 - u) * h * 0.2), h * 0.08);
    pinHead(ctx, this.c, h, 'hero', this.seed);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    for (const [x, y] of [[-0.5, -0.5], [0.06, -0.5], [-0.06, 0.5], [-0.5, 0.5]] as const) ctx.lineTo(x * w, y * h);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.translate(-w * 0.26, 0);
    const fit = Math.min(1, (w * 0.42) / (h * 2.2));
    ctx.scale(fit, fit);
    glare(ctx, this.c, w, h, color, u, strikes, this.seed, this.still);
    ctx.restore();
    bolt(ctx, 0.06 * w, -h / 2, -0.06 * w, h / 2, h * 0.05, this.still ? 1 : this.seed, this.c.gold, this.c.ink);
  }

  /** The world goes quiet, and somebody says it under their breath. */
  private whisper({ ctx, box, font }: Painter, u: number, name: string): void {
    const on = clamp(Math.min(u / 0.2, (1 - u) / 0.2));
    ctx.globalAlpha = 0.5 * on;
    ctx.fillStyle = this.c.ink;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.globalAlpha = on;
    words(ctx, `…${name.toLowerCase()}…`, box.x + box.w / 2, box.y + box.h * 0.5, Math.min(box.w, box.h) * 0.05, box.w * 0.8, font, this.c.paper, this.c.ink);
    ctx.globalAlpha = 1;
  }
}

/** The lane as it has just been drawn. */
function snapshot(ctx: Ink, box: Readonly<Box>): HTMLCanvasElement {
  const ratio = ctx.canvas.width / ctx.canvas.clientWidth;
  const copy = document.createElement('canvas');
  [copy.width, copy.height] = [Math.max(1, Math.round(box.w * ratio)), Math.max(1, Math.round(box.h * ratio))];
  copy.getContext('2d')!.drawImage(ctx.canvas, box.x * ratio, box.y * ratio, box.w * ratio, box.h * ratio, 0, 0, copy.width, copy.height);
  return copy;
}

/** Each verdict lands with a sound of its own. */
function slam({ tone: mood }: Shout, ending: Staging<Scene>, still: boolean): void {
  if (ending === 'slash') {
    noise(5200, 0.22, 0.9);
    tone(3200, 500, 0.16, 0.1, 'sawtooth');
  }
  if (ending === 'stamp') setTimeout(() => (tone(95, 40, 0.25, 0.9), noise(300, 0.12, 1)), 150);
  if (ending === 'cool') {
    noise(150, 1.5, 1.3);
    tone(70, 28, 1.2, 0.6);
  }
  if (ending === 'ghost') noise(620, 1.4, 0.35);
  if (ending === 'crow') for (const wait of [250, 700, 1150]) setTimeout(() => tone(620, 430, 0.22, 0.09, 'sawtooth'), wait);
  if (ending === 'taunt') for (let i = 0; i < 6; i++) setTimeout(() => tone(i % 3 ? 620 : 760, 480, 0.1, 0.1, 'square'), 250 + i * 130);
  if (ending === 'cracks') for (const [i, f] of [6200, 4300, 7400].entries()) setTimeout(() => noise(f, 0.2, 0.9), i * 45);
  const wait = still ? 0 : ending === 'slash' ? SLASH_S * 1000 : ending === 'stamp' ? STAMP_S * 1000 : 0;
  const notes = (list: readonly number[], every: number, volume: number) => list.forEach((f, i) => setTimeout(() => tone(f, f, 0.38, volume, 'square'), wait + i * every));
  switch (mood) {
    case 'gold':
      tone(90, 36, 0.6, 0.7);
      noise(4200, 0.5, 0.35);
      notes([1047, 1319, 1568, 2093], 60, 0.09);
      // Up, up and away.
      if (ending === 'blast') {
        setTimeout(() => tone(700, 2600, 0.75, 0.05), 150);
        setTimeout(() => tone(3520, 3500, 0.5, 0.07), 980);
      }
      return;
    case 'nice':
      setTimeout(() => tone(110, 50, 0.3, 0.5), wait);
      return notes(ending === 'dreamy' ? [1319, 1568, 1976, 2637] : [1319, 1976], 80, 0.09);
    case 'calm':
      return tone(140, 70, 0.2, 0.4);
    case 'gloom':
      [392, 370, 349, 262].forEach((f, i) => setTimeout(() => tone(f, f * 0.94, i === 3 ? 0.7 : 0.24, 0.12, 'sawtooth'), i * 210));
  }
}

// ---------- Lettering ----------

/** Paints the words once, as wide as the lane. `bright` is for what is behind them. */
function lettering({ text, kana: sound, detail, tone: mood }: Shout, bright: boolean, c: Colors, box: Box, family: string): HTMLCanvasElement {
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
  [...sound].forEach((ch, i) => kana(ctx, ch, w / 2 + (i - (sound.length - 1) / 2) * step * 1.12, h * 0.5 - size * 0.92 - (i - (sound.length - 1) / 2) * step * 0.14, step * 0.82, c.ink, mood === 'gloom' ? c.gloom : bright ? c.hot : c.paper, -0.08));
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
