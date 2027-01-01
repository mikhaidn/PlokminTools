/** Draws the play on a canvas, as a toy theatre of cut paper. Reads states, never changes them; what it remembers is only for looks. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { BEAR, LOFT, lastSet, present, READY, type Fencer, type Loose, type Play } from './play.ts';
import { bend, blend, bowing, poseOf, running, startled, type P, type Pose } from './puppet.ts';
import { clamp, mix, PLAYERS, wayOf, type Player, type PlayEvent } from './rules.ts';
import { Cutter, sceneOf } from './sets.ts';
import { boardsOf, CELLAR, doorOf, floorAt, HALF, setAt, WIDE } from './stage.ts';

const INK = '#1f1530';
const PAPER = '#fff8e6';
const BRASS = '#e8b84a';
const STEEL = '#dfe6ee';
const WOOD = '#c98a52';
const WOOD_TOP = '#e6b277';
const WOOD_LOW = '#7a4a34';
const CELLAR_BACK = '#2a1a33';
const VELVET = ['#8f1c3a', '#a92747', '#74142e'] as const;
const SKINS = ['#a9714c', '#f0c39d'] as const;
const HAIR = ['#2b1c22', '#b5562c'] as const;

/** How much is below the boards, at least, and how thick they are. */
const BELOW = 49;
const THICK = 6;
/** The least of a set that is shown when the picture is narrow. */
const CLOSEST = 250;
const LOWEST = 122;

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  size: number;
  color: string;
  life: number;
  full: number;
  /** A feather sways, a petal turns, dust only fades. */
  kind: 'petal' | 'dust' | 'feather';
}
interface Burst {
  x: number;
  y: number;
  size: number;
  color: string;
  word: string;
  life: number;
  full: number;
  turn: number;
}

export interface Frame {
  /** The tick before, and this one. */
  from: Play;
  to: Play;
  /** How far from the one to the other. */
  part: number;
  /** Since the last frame. */
  ms: number;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const smooth = (k: number) => k * k * (3 - 2 * k);

export class StageView {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly live: Cutter;
  private readonly players: readonly [string, string];
  private w = 0;
  private h = 0;
  private ratio = 1;
  private readonly sharp = new Sharpness();
  /** Pixels at the bottom under somebody's thumbs. */
  floor = 0;
  private scale = 1;
  /** The middle of what is shown, and how much of it. */
  private pan = 0;
  private follow = 0;
  private wide = WIDE;
  private readonly painted = new Map<string, HTMLCanvasElement>();
  private paintedAt = 0;
  private bits: Bit[] = [];
  private bursts: Burst[] = [];
  private shake = 0;
  private curtain = 1;
  private readonly poses: [Pose | null, Pose | null] = [null, null];
  /** How far each is drawn from where they are, after history was rewritten. It fades. */
  private readonly off: [P, P] = [[0, 0], [0, 0]];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.live = new Cutter(this.ctx, 0);
    const css = getComputedStyle(canvas);
    this.players = [css.getPropertyValue('--player-1').trim(), css.getPropertyValue('--player-2').trim()];
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    this.ratio = this.sharp.ratio();
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.round(this.w * this.ratio));
    this.canvas.height = Math.max(1, Math.round(this.h * this.ratio));
  }

  /** A late input has changed where somebody is. Slide them there instead of jumping. */
  corrected(before: Play, after: Play): void {
    for (const p of PLAYERS) {
      const [a, b] = [before.fencers[p], after.fencers[p]];
      const [dx, dy] = [this.off[p][0] + a.x - b.x, this.off[p][1] + a.y - b.y];
      this.off[p] = Math.hypot(dx, dy) < 40 ? [dx, dy] : [0, 0];
    }
  }

  // ---------- What just happened ----------

  happened(e: PlayEvent): void {
    const color = this.players[e.player];
    const burst = (word: string, size: number, hue: string, y = e.y) => {
      const life = word ? 620 : 240;
      this.bursts.push({ x: e.x, y, size, color: hue, word, life, full: life, turn: (Math.random() - 0.5) * 0.24 });
    };
    const puff = (count: number, wide: number) => {
      for (let i = 0; i < count; i++) this.bit({ x: e.x + (Math.random() - 0.5) * wide, y: e.y + 1, vx: (i % 2 ? 1 : -1) * (6 + Math.random() * 20), vy: 3 + Math.random() * 9, size: 1.4 + Math.random() * 1.8, color: '#f3dfc0', life: 380, kind: 'dust' });
    };
    switch (e.kind) {
      case 'clash':
        return burst(e.power >= 0.7 ? 'Parry!' : '', 5 + e.power * 5, PAPER);
      case 'beat':
        return burst('Disarmed!', 10, color);
      case 'knock':
        this.shake = 5;
        return burst('Oof!', 9, PAPER);
      case 'touch': {
        const by = this.players[e.player === 0 ? 1 : 0];
        // Two at once are one word between them.
        const first = this.bursts.find((b) => b.word === 'Touché!' && b.life > b.full - 100);
        if (first) [first.word, first.x] = ['Both!', (first.x + e.x) / 2];
        else burst('Touché!', 14, by);
        this.shake = 9;
        // The feather off their hat, and some of its down.
        this.bit({ x: e.x, y: e.y + 22, vx: 6, vy: 16, size: 6, color, life: 2600, kind: 'feather' });
        for (let i = 0; i < 9; i++) this.bit({ x: e.x, y: e.y + 6, vx: (Math.random() - 0.5) * 70, vy: 10 + Math.random() * 40, size: 1.6, color: i % 2 ? color : PAPER, life: 900, kind: 'petal' });
        return;
      }
      case 'pick':
        return burst('Got it!', 8, BRASS, e.y + 18);
      case 'land':
        return puff(2 + e.power * 6, 6);
      case 'trap':
        return puff(6, 14);
      case 'roll':
      case 'jump':
        return puff(3, 5);
      case 'thud':
        this.shake = Math.max(this.shake, 3);
        for (let i = 0; i < 6; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 14, y: CELLAR + 2, vx: (Math.random() - 0.5) * 40, vy: 14 + Math.random() * 16, size: 1.6, color: PAPER, life: 800, kind: 'petal' });
        return;
      case 'win':
        for (let i = 0; i < 26; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 70, y: 90 + Math.random() * 60, vx: (Math.random() - 0.5) * 14, vy: -8, size: 2.4, color: i % 3 ? '#e0405a' : PAPER, life: 2600 + Math.random() * 900, kind: 'petal' });
        return;
      case 'bear':
        this.shake = 7;
        return burst('Grrraw!', 13, '#8a5a3a', 40);
    }
  }

  private bit(b: Omit<Bit, 'turn' | 'full'>): void {
    if (this.bits.length < 140) this.bits.push({ ...b, turn: Math.random() * 6, full: b.life });
  }

  // ---------- A frame ----------

  draw(f: Frame): void {
    if (this.sharp.keepUp()) this.resize();
    const { ctx } = this;
    const s = f.to;
    const time = mix(f.from.tick, s.tick, f.part);
    const spots = PLAYERS.map((p): P => {
      const [a, b] = [f.from.fencers[p], s.fencers[p]];
      const same = Math.hypot(a.x - b.x, a.y - b.y) < 14;
      const fade = Math.exp(-f.ms / 45);
      this.off[p] = [this.off[p][0] * fade, this.off[p][1] * fade];
      return [(same ? mix(a.x, b.x, f.part) : b.x) + this.off[p][0], (same ? mix(a.y, b.y, f.part) : b.y) + this.off[p][1]];
    }) as [P, P];
    const end = s.phase === 'over' && s.winner !== null ? finale(s, time - s.tick + s.clock) : null;
    this.look(f, spots, end);

    const jolt = calm.matches ? 0 : this.shake;
    this.shake *= Math.exp(-f.ms / 70);
    const k = this.scale * this.ratio;
    const middle = this.pan + this.follow;
    const [ox, oy] = [this.w / 2 - middle * this.scale + (Math.random() - 0.5) * jolt, this.boardsY() + (Math.random() - 0.5) * jolt];
    ctx.setTransform(k, 0, 0, -k, ox * this.ratio, oy * this.ratio);
    ctx.lineJoin = ctx.lineCap = 'round';

    const [left, right] = [middle - this.wide / 2, middle + this.wide / 2];
    const last = lastSet(s);
    const first = setAt(left + 1);
    const sets = Array.from({ length: setAt(right - 1) - first + 1 }, (_, i) => first + i).filter((n) => Math.abs(n) <= 3);
    ctx.fillStyle = INK;
    ctx.fillRect(left - 20, CELLAR - 200, this.wide + 40, 600);
    for (const set of sets) this.set(set, time);
    if (sets.some((n) => Math.abs(n) === last)) for (const p of PLAYERS) this.door(p, last, end && p === s.winner ? end.door : 0, time);

    // Whoever is under the boards, or on the way there.
    const falling = PLAYERS.map((p) => s.phase !== 'idle' && (s.fencers[p].act === 'away' || s.fencers[p].y < (s.fencers[p].act === 'touched' ? -1 : -3)));
    for (const p of PLAYERS) if (falling[p] && s.fencers[p].act !== 'touched') this.fencer(p, s.fencers[p], this.pose(p, s.fencers[p], time, f.ms), spots[p], time);
    for (const set of sets) this.boards(set);

    if (s.phase !== 'idle') this.light(s, spots, end);
    const bare = s.phase === 'play' && s.fencers.some((f) => !f.armed && present(f));
    for (const l of s.loose) {
      if (bare && l.how === 'lie') this.pointOut(l, time);
      this.loose(l, l.how === 'lie' ? 0 : f.part - 1);
    }
    if (end?.bear) this.bear(end.bear, s.winner ? 1 : -1, time);
    const order: readonly Player[] = s.fencers[1].act === 'lunge' ? [0, 1] : [1, 0];
    for (const p of s.phase === 'idle' ? [] : order) {
      const fencer = s.fencers[p];
      if (falling[p] && fencer.act !== 'touched') continue;
      if (end && p === s.winner) {
        this.fencer(p, { ...fencer, face: end.face, act: 'stand', armed: end.pose !== 'run' }, end.pose === 'bow' ? bowing(end.t) : end.pose === 'jump' ? startled(end.t) : running(end.x, end.face), [end.x, end.y], time);
        continue;
      }
      const pose = this.pose(p, fencer, time, f.ms);
      if (fencer.act === 'enter') this.rope(spots[p]);
      if (fencer.act === 'touched' && fencer.on && fencer.vy < 0) this.throughTheTrap(p, fencer, pose, spots[p], time);
      else this.fencer(p, fencer, pose, spots[p], time);
    }
    this.flying(f.ms);
    this.theatre(s, left, right, time, f.ms, end);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
  }

  /** Where the boards are, from the top, in pixels. */
  private boardsY(): number {
    const h = this.h - this.floor;
    const spare = Math.max(0, h / this.scale - 170);
    return h - (BELOW + spare * 0.34) * this.scale;
  }

  private look(f: Frame, spots: readonly [P, P], end: Finale | null): void {
    const h = Math.max(1, this.h - this.floor);
    const aspect = this.w / h;
    // A set is as wide as the picture. A narrow picture goes along with the two of them instead.
    this.wide = aspect > 1.25 ? Math.max(WIDE, LOWEST * aspect + BELOW * aspect * 0.3) : clamp(150 * aspect, CLOSEST, WIDE);
    this.scale = this.w / this.wide;
    const home = f.to.phase === 'idle' ? 0 : f.to.set * WIDE;
    if (Math.abs(home - this.pan) > WIDE * 1.2) this.pan = home;
    const k = 1 - Math.exp(-f.ms / 120);
    this.pan = Math.abs(home - this.pan) < 0.2 ? home : mix(this.pan, home, k);
    const room = Math.max(0, (WIDE - this.wide) / 2);
    const seen = PLAYERS.filter((p) => !['away', 'touched'].includes(f.to.fencers[p].act)).map((p) => spots[p][0]);
    const middle = end ? end.x : seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : home;
    this.follow = mix(this.follow, clamp(middle - home, -room, room), 1 - Math.exp(-f.ms / 160));
    if (!room) this.follow = 0;
  }

  // ---------- The sets ----------

  /** A set never changes, so it is painted once and kept while it is near. */
  private paint(key: string, low: number, high: number, paint: (c: Cutter) => void): HTMLCanvasElement {
    const size = this.scale * this.ratio;
    if (Math.abs(size - this.paintedAt) > 0.001) {
      this.painted.clear();
      this.paintedAt = size;
    }
    const kept = this.painted.get(key);
    if (kept) {
      this.painted.delete(key);
      this.painted.set(key, kept);
      return kept;
    }
    const el = document.createElement('canvas');
    el.width = Math.ceil(WIDE * size);
    el.height = Math.ceil((high - low) * size);
    const g = el.getContext('2d')!;
    g.setTransform(size, 0, 0, -size, HALF * size, high * size);
    g.lineJoin = 'round';
    paint(new Cutter(g, size));
    this.painted.set(key, el);
    if (this.painted.size > 10) this.painted.delete(this.painted.keys().next().value!);
    return el;
  }

  private place(picture: HTMLCanvasElement, set: number, high: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(set * WIDE - HALF, high);
    ctx.scale(1, -1);
    // A sliver wider, so no line shows between two of them.
    ctx.drawImage(picture, 0, 0, WIDE + 0.2, picture.height / (this.scale * this.ratio));
    ctx.restore();
  }

  private set(set: number, time: number): void {
    const { ctx } = this;
    const scene = sceneOf(set);
    const high = Math.ceil((this.boardsY() / this.scale + 6) / 10) * 10;
    this.place(this.paint(`back${set}/${high}`, -4, high, (c) => scene.paint(c)), set, high);
    if (scene.live) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(set * WIDE - HALF, -4, WIDE, high + 4);
      ctx.clip();
      ctx.translate(set * WIDE, 0);
      scene.live(this.live, time);
      ctx.restore();
    }
    // Under the stage: beams, and a mattress wherever somebody could land.
    const x = set * WIDE - HALF;
    ctx.fillStyle = CELLAR_BACK;
    ctx.fillRect(x, CELLAR - 200, WIDE + 0.2, 200 - CELLAR);
    ctx.fillStyle = '#3a2644';
    for (let i = 0; i < 6; i++) ctx.fillRect(x + 22 + i * 50, CELLAR - 200, 6, 200 - CELLAR);
    ctx.fillRect(x, CELLAR + 22, WIDE + 0.2, 3);
    ctx.fillStyle = '#1b1024';
    ctx.fillRect(x, CELLAR - 200, WIDE + 0.2, 193);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#d8cdb8' : '#c9d3dc';
      ctx.beginPath();
      ctx.roundRect(x + 2 + i * 50, CELLAR - 7, 46, 7, 2.6);
      ctx.fill();
      ctx.fillStyle = i % 2 ? '#c8343f' : '#5a78b8';
      for (let j = 0; j < 5; j++) ctx.fillRect(x + 6 + i * 50 + j * 9, CELLAR - 7, 2.4, 7);
    }
  }

  private boards(set: number): void {
    const [face, top, line] = sceneOf(set).block;
    const picture = this.paint(`boards${set}`, -THICK - 3, 20, (c) => {
      for (const { from, to, y } of boardsOf(set)) {
        if (y > 0) {
          c.box(face, from, -THICK, to - from, y + THICK);
          for (let x = from + 6; x < to - 3; x += 9) c.ink(line, 0.7, [[x, -THICK + 3], [x, y - 3]]);
          c.box(top, from - 1, y - 2.6, to - from + 2, 2.6);
          continue;
        }
        c.box(WOOD_LOW, from, -THICK, to - from, THICK);
        c.box(WOOD, from, -THICK + 1.8, to - from, THICK - 1.8);
        c.box(WOOD_TOP, from, -1.5, to - from, 1.5);
        for (let x = from + 12; x < to; x += 17) c.ink(WOOD_LOW, 0.35, [[x, -THICK + 2], [x, -1.8]]);
        // Footlights, in shells.
        for (let x = Math.ceil((from + 8) / 20) * 20; x < to - 6; x += 20) {
          c.g.beginPath();
          c.g.arc(x, -THICK + 1.2, 3.1, 0, Math.PI);
          c.g.closePath();
          c.fill('#ffe6a3');
          c.ink('#d99a2b', 0.35, [[x, -THICK + 1.4], [x, -THICK + 4]]);
        }
      }
    });
    this.place(picture, set, 20);
  }

  /** A painted door, with a lamp above it that says whose way out it is. */
  private door(p: Player, last: number, open: number, time: number): void {
    const { ctx, live } = this;
    const way = wayOf(p);
    const x = doorOf(p, last) + way * 11;
    ctx.save();
    ctx.translate(x, 0);
    live.box(INK, -14, 0, 28, 53);
    live.box(PAPER, -13, 0, 26, 52);
    live.box('#1b1024', -10, 0, 20, 48);
    // It swings away from whoever comes.
    const leaf = mix(20, 4, smooth(open));
    ctx.save();
    ctx.translate(way > 0 ? 10 - leaf : -10, 0);
    live.box(this.players[p], 0, 0, leaf, 48);
    ctx.globalAlpha = 0.25;
    for (const y of [5, 27]) live.box(INK, leaf * 0.16, y, leaf * 0.68, 16);
    ctx.globalAlpha = 1;
    live.dot(BRASS, way > 0 ? leaf * 0.16 : leaf * 0.84, 24, 1.2);
    ctx.restore();
    const glow = 0.8 + 0.2 * Math.sin(time / 14);
    ctx.globalAlpha = glow;
    live.box(this.players[p], -16, 56, 32, 13);
    ctx.globalAlpha = 1;
    this.write('EXIT', 0, 62.4, 8.4, INK);
    ctx.restore();
  }

  private write(text: string, x: number, y: number, size: number, color: string, edge?: string): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, -1);
    ctx.font = `${size}px Ultra, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = size * 0.24;
      ctx.strokeText(text, 0, 0);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  /** The limelight is on whoever has the right of way. */
  private light(s: Play, spots: readonly [P, P], end: Finale | null): void {
    if (s.lead === null) return;
    const { ctx } = this;
    const [x, y] = end ? [end.x, 0] : [spots[s.lead][0], Math.max(0, floorAt(spots[s.lead][0]) ?? 0)];
    if (s.fencers[s.lead].act === 'away') return;
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const beam = ctx.createLinearGradient(0, y + 130, 0, y);
    beam.addColorStop(0, 'rgb(255 248 214 / 0.2)');
    beam.addColorStop(1, 'rgb(255 248 214 / 0.85)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - 7, y + 190);
    ctx.lineTo(x + 7, y + 190);
    ctx.lineTo(x + 31, y);
    ctx.lineTo(x - 31, y);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = this.players[s.lead];
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(x, y - 0.6, 27, 1.7, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  // ---------- Who is on it ----------

  private pose(p: Player, f: Fencer, time: number, ms: number): Pose {
    const target = poseOf(f, time);
    const before = this.poses[p];
    // Lunges are quick on purpose. Everything else takes a moment to change into.
    const k = 1 - Math.exp(-ms / (f.act === 'lunge' || f.act === 'run' || f.act === 'shove' ? 12 : 36));
    const pose = before && f.act !== 'roll' ? { ...blend(before, target, k), spin: target.spin } : target;
    this.poses[p] = pose;
    return pose;
  }

  private rope([x, y]: P): void {
    this.live.ink('#e8d3a6', 0.9, [[x, y + 38], [x, LOFT + 60]]);
  }

  /** Falls through a hole in the boards, behind their front edge. */
  private throughTheTrap(p: Player, f: Fencer, pose: Pose, [x, y]: P, time: number): void {
    const { ctx } = this;
    const at = floorAt(f.x) ?? 0;
    ctx.fillStyle = '#1b1024';
    ctx.fillRect(x - 10, at - THICK, 20, THICK + 0.1);
    this.live.shape(WOOD_LOW, [[x - 10, at], [x - 8.4, at], [x - 8.4, at - 11], [x - 10, at - 11]]);
    this.live.shape(WOOD_LOW, [[x + 10, at], [x + 8.4, at], [x + 8.4, at - 11], [x + 10, at - 11]]);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 60, at, 120, 200);
    ctx.rect(x - 8.4, at - THICK, 16.8, THICK);
    ctx.rect(x - 60, CELLAR - 40, 120, -THICK - CELLAR + 40);
    ctx.clip();
    this.fencer(p, f, pose, [x, y], time);
    ctx.restore();
  }

  private fencer(p: Player, f: Fencer, pose: Pose, [x, y]: P, time: number): void {
    const { ctx, live } = this;
    const color = this.players[p];
    const skin = SKINS[p];
    const sword = f.armed && f.act !== 'away' && f.act !== 'touched';
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(f.face, 1);
    if (pose.spin) {
      ctx.translate(0, 10.5);
      ctx.rotate(pose.spin);
      ctx.translate(-2.5, -9);
    }
    const { hip, neck, hand, tip, free, front, back } = pose;
    const shoulder: P = [neck[0], neck[1] - 1.6];
    const knee = [bend(hip, [front[0], front[1] + 1.5], 7.6, 1), bend(hip, [back[0], back[1] + 1.5], 7.6, 1)] as const;
    const elbow = [bend(shoulder, hand, 7.4, -1), bend(shoulder, free, 7.4, -1)] as const;
    const head: P = [neck[0] + 1.2 - pose.nod * 4, neck[1] + 5.2 - Math.max(0, -pose.nod) * 2];
    const line = (color: string, width: number, points: readonly P[]) => live.ink(color, width, points);
    const toe = (foot: P): P => [foot[0] + 3.4, foot[1] + (foot[1] > 1 ? -0.8 : 0.4)];

    // All of it as one shape first: a hard shadow, and then the white edge that scissors leave.
    const shape = (color: string, extra: number) => {
      line(color, 3 + extra, [hip, knee[1], [back[0], back[1] + 1.6], toe([back[0], back[1] + 1.3])]);
      line(color, 3.2 + extra, [hip, knee[0], [front[0], front[1] + 1.6], toe([front[0], front[1] + 1.3])]);
      line(color, 2.8 + extra, [shoulder, elbow[1], free]);
      line(color, 3 + extra, [shoulder, elbow[0], hand]);
      this.doublet(color, hip, neck, extra);
      live.dot(color, ...head, 4.5 + extra / 2);
      this.hat(p, head, pose.nod, color, color, extra);
      if (sword) this.rapier(hand, tip, color, color, extra);
    };
    ctx.save();
    ctx.translate(0.9 * f.face, -0.9);
    shape(INK, 1.8);
    ctx.restore();
    shape(PAPER, 1.8);

    const dark = `color-mix(in oklab, ${color}, #1f1530 34%)`;
    line(skin, 2, [elbow[1], free]);
    line(dark, 2.8, [shoulder, elbow[1], [mix(elbow[1][0], free[0], 0.5), mix(elbow[1][1], free[1], 0.5)]]);
    live.dot(skin, ...free, 1.5);
    const stocking = p ? '#f6e4c4' : '#e9e4f4';
    const boot = p ? '#5b3044' : '#3a2a4a';
    for (const [i, foot] of [[1, back], [0, front]] as const) {
      line(stocking, 2.4, [knee[i], [foot[0], foot[1] + 2]]);
      line(i ? dark : color, 4.2, [hip, [mix(hip[0], knee[i][0], 0.72), mix(hip[1], knee[i][1], 0.72)]]);
      line(boot, 2.9, [[mix(knee[i][0], foot[0], 0.62), mix(knee[i][1], foot[1] + 1.6, 0.62)], [foot[0], foot[1] + 1.6], toe([foot[0], foot[1] + 1.3])]);
      live.dot(BRASS, ...knee[i], 0.75);
    }
    this.doublet(color, hip, neck, 0);
    // A row of buttons, and a sash.
    for (const k of [0.3, 0.52, 0.74]) live.dot(BRASS, mix(hip[0], neck[0], k) + 1.9, mix(hip[1], neck[1], k), 0.55);
    line(p ? '#ffd46b' : PAPER, 1.3, [[neck[0] - 2.6, neck[1] - 3], [hip[0] + 2.4, hip[1] + 1.6]]);
    // The head, over a ruff.
    ctx.save();
    ctx.translate(neck[0] + 0.5, neck[1] + 0.8);
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = '#b9a9c4';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const [a, r] = [(i / 28) * 2 * Math.PI, i % 2 ? 1 : 0.84];
      ctx.lineTo(Math.cos(a) * 5 * r, Math.sin(a) * 1.9 * r);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    this.head(p, f, head, pose.nod, skin, time);
    this.hat(p, head, pose.nod, color, dark, 0);
    if (sword) this.rapier(hand, tip, STEEL, BRASS, 0);
    line(skin, 2, [elbow[0], hand]);
    line(color, 3, [shoulder, elbow[0], [mix(elbow[0][0], hand[0], 0.55), mix(elbow[0][1], hand[1], 0.55)]]);
    line(PAPER, 2.6, [[mix(elbow[0][0], hand[0], 0.62), mix(elbow[0][1], hand[1], 0.62)], [mix(elbow[0][0], hand[0], 0.66), mix(elbow[0][1], hand[1], 0.66)]]);
    live.dot(skin, ...hand, 1.7);
    for (const pin of [shoulder, elbow[0]]) live.dot(BRASS, ...pin, 0.75);
    ctx.restore();
    if (f.act === 'down') this.dizzy([x + f.face * -8, y + 25], time);
  }

  private doublet(color: string, hip: P, neck: P, extra: number): void {
    const { ctx } = this;
    const a = Math.atan2(neck[1] - hip[1], neck[0] - hip[0]) - Math.PI / 2;
    const tall = Math.hypot(neck[0] - hip[0], neck[1] - hip[1]);
    ctx.save();
    ctx.translate(...hip);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-4.6, -2.6);
    ctx.quadraticCurveTo(-2, tall * 0.42, -4.2, tall - 0.6);
    ctx.lineTo(3.8, tall - 0.6);
    ctx.quadraticCurveTo(3.7, tall * 0.42, 4.6, -2.6);
    ctx.quadraticCurveTo(0, -4, -4.6, -2.6);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (extra) {
      ctx.strokeStyle = color;
      ctx.lineWidth = extra;
      ctx.stroke();
    }
    ctx.restore();
  }

  private head(p: Player, f: Fencer, head: P, nod: number, skin: string, time: number): void {
    const { ctx, live } = this;
    ctx.save();
    ctx.translate(...head);
    ctx.rotate(nod);
    // Hair behind, then the face.
    live.dot(HAIR[p], -1.6, -0.6, 4.1);
    if (p) live.dot(HAIR[p], -5, -2.6, 1.9);
    live.dot(skin, 0.4, 0, 4.2);
    live.dot(skin, 4.5, -0.5, 1.15);
    const out = f.act === 'down' || f.act === 'touched' || f.act === 'stagger';
    if (out) live.ink(INK, 0.6, [[1.3, 0.9], [2.9, 0.3]]);
    else if (Math.floor(time) % 210 > 6) live.dot(INK, 2.3, 0.7, 0.72);
    if (p) live.ink('#a8403c', 0.55, [[2.6, -2.4], [3.7, -2.1]]);
    else {
      live.ink(HAIR[p], 1.1, [[2.2, -1.9], [4, -1.7], [5.6, -0.9]]);
      live.ink(HAIR[p], 0.9, [[2.4, -3.6], [2.6, -4.7]]);
    }
    ctx.restore();
  }

  /** One has a wide brim with a plume, the other a tall cap with a feather. */
  private hat(p: Player, head: P, nod: number, color: string, band: string, extra: number): void {
    const { ctx, live } = this;
    ctx.save();
    ctx.translate(...head);
    ctx.rotate(nod);
    const feather = (points: readonly P[], width: number) => {
      ctx.beginPath();
      ctx.moveTo(...points[0]!);
      ctx.quadraticCurveTo(...points[1]!, ...points[2]!);
      ctx.strokeStyle = extra ? color : p ? '#ffd46b' : PAPER;
      ctx.lineWidth = width + extra;
      ctx.stroke();
      if (!extra) {
        ctx.strokeStyle = 'rgb(31 21 48 / 0.35)';
        ctx.lineWidth = 0.4;
        ctx.stroke();
      }
    };
    const felt = extra ? color : `color-mix(in oklab, ${color}, #1f1530 18%)`;
    if (p) {
      feather([[-2, 6], [-7, 14], [-12, 9.5]], 2.2);
      live.ink(felt, 5.4 + extra, [[-1.2, 4.6], [-2, 6.8]]);
      live.ink(extra ? color : band, 2 + extra, [[-4.6, 3.2], [4.4, 3]]);
    } else {
      feather([[-1, 5.6], [-8, 12], [-13.5, 4]], 3);
      live.ink(felt, 4.8 + extra, [[-1.6, 4.4], [1.4, 5]]);
      live.ink(felt, 1.7 + extra, [[-7.4, 4.3], [-3, 2.7], [3.6, 2.7], [8, 4.5]]);
      if (!extra) live.ink(PAPER, 1, [[-3.4, 4], [3.3, 4]]);
    }
    ctx.restore();
  }

  /** With a cork on the end. Nobody gets hurt. */
  private rapier(hand: P, tip: P, steel: string, guard: string, extra: number): void {
    const { ctx, live } = this;
    const a = Math.atan2(tip[1] - hand[1], tip[0] - hand[0]);
    const long = Math.max(16, Math.hypot(tip[0] - hand[0], tip[1] - hand[1]));
    ctx.save();
    ctx.translate(...hand);
    ctx.rotate(a);
    live.ink(guard, 1.2 + extra, [[-2.8, 0], [1.6, 0]]);
    live.ink(steel, 1.3 + extra * 0.6, [[1.6, 0], [long - 1, 0]]);
    live.ink(guard, 1.1 + extra, [[1.8, -2.4], [2.6, 0], [1.8, 2.4]]);
    live.dot(extra ? steel : '#d9854a', long - 0.6, 0, 1.25 + extra * 0.35);
    ctx.restore();
  }

  private loose(l: Loose, part: number): void {
    const { ctx } = this;
    ctx.save();
    const lies = l.how === 'lie';
    ctx.translate(l.x + l.vx * part, l.y + l.vy * part + (lies ? 1.6 : 0));
    ctx.rotate(l.how === 'spin' ? (l.t + part) * 0.38 * (l.vx < 0 ? 1 : -1) : 0);
    if (l.how === 'fly' && l.vx < 0) ctx.scale(-1, 1);
    const [hand, tip]: [P, P] = [[-8.5, 0], [8.5, lies ? 0.6 : 0]];
    this.rapier(hand, tip, INK, INK, 3);
    this.rapier(hand, tip, PAPER, PAPER, 1.5);
    this.rapier(hand, tip, STEEL, BRASS, 0);
    if (l.how === 'fly') {
      ctx.globalAlpha = 0.6;
      for (const [y, long] of [[2.4, 16], [-2.4, 11]] as const) this.live.ink(PAPER, 0.7, [[-12, y], [-12 - long, y]]);
    }
    ctx.restore();
  }

  /** Somebody could use this one. */
  private pointOut(l: Loose, time: number): void {
    const { ctx, live } = this;
    const y = l.y + 13 + Math.sin(time / 8) * 2;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time / 8);
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.ellipse(l.x, l.y + 1, 15, 2.6, 0, 0, 7);
    ctx.fill();
    ctx.restore();
    live.shape(INK, [[l.x - 6, y + 6.6], [l.x + 6, y + 6.6], [l.x, y - 1.8]]);
    live.shape(BRASS, [[l.x - 4.2, y + 5.6], [l.x + 4.2, y + 5.6], [l.x, y]]);
  }

  private dizzy([x, y]: P, time: number): void {
    for (let i = 0; i < 3; i++) {
      const a = time / 9 + (i * 2 * Math.PI) / 3;
      this.star(x + Math.cos(a) * 7, y + Math.sin(a) * 1.8, 1.9, 5, '#ffd46b');
    }
  }

  private star(x: number, y: number, r: number, points: number, color: string, turn = 0, inner = 0.45): void {
    this.live.shape(color, Array.from({ length: points * 2 }, (_, i): P => {
      const [a, far] = [(i * Math.PI) / points + turn, r * (i % 2 ? inner : 1)];
      return [x + Math.sin(a) * far, y + Math.cos(a) * far];
    }));
  }

  /** Two people in a bear, really. */
  private bear({ x, y }: { x: number; y: number }, face: 1 | -1, time: number): void {
    const { ctx, live } = this;
    const run = Math.sin(time / 4);
    const [fur, dark, light] = ['#8a5a3a', '#6b4229', '#c99466'];
    ctx.save();
    ctx.translate(x, y + Math.abs(run) * 2.5);
    ctx.scale(face, 1);
    ctx.rotate(-0.08 + run * 0.03);
    const all = (color: string | null, extra: number) => {
      const c = (own: string) => color ?? own;
      live.ink(c(dark), 11 + extra, [[-6, 16], [-7 - run * 9, 4]]);
      live.ink(c(dark), 9 + extra, [[4, 36], [17, 45 - run * 5]]);
      live.disc(c(fur), 0, 27, 17 + extra / 2, 22 + extra / 2);
      live.ink(c(fur), 12 + extra, [[5, 15], [7 + run * 9, 4]]);
      for (const ex of [-5, 12]) live.disc(c(dark), 1 + ex, 66, 5 + extra / 2);
      live.disc(c(fur), 5, 56, 14 + extra / 2, 12.5 + extra / 2);
      live.ink(c(fur), 10 + extra, [[-3, 36], [13, 38 + run * 6]]);
    };
    ctx.save();
    ctx.translate(1.2 * face, -1.2);
    all(INK, 2.4);
    ctx.restore();
    all(PAPER, 2.4);
    all(null, 0);
    live.disc(light, 5, 25, 10, 14);
    // The zip.
    live.ink(dark, 0.6, [[6, 12], [7, 38]]);
    for (let i = 0; i < 9; i++) live.ink(dark, 0.6, [[5 + i * 0.1, 13 + i * 2.8], [7.4 + i * 0.1, 13 + i * 2.8]]);
    // A ruff, since it is that sort of play.
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const [a, r] = [(i / 36) * 2 * Math.PI, i % 2 ? 1 : 0.86];
      ctx.lineTo(3 + Math.cos(a) * 15 * r, 45 + Math.sin(a) * 4 * r);
    }
    ctx.fill();
    live.disc(light, 13, 52.5, 7.5, 5.6);
    live.disc(INK, 18.6, 55, 2.4, 1.9);
    live.shape(INK, [[10, 50.5], [18.5, 51], [14.5, 45.5]]);
    for (const tx of [12, 16.4]) live.shape(PAPER, [[tx - 1, 50.7], [tx + 1, 50.8], [tx, 48.6]]);
    live.dot(INK, 8.6, 59, 1.4);
    live.ink(INK, 1, [[5.6, 63], [10.4, 61.6]]);
    ctx.restore();
  }

  // ---------- In the air ----------

  private flying(ms: number): void {
    const { ctx } = this;
    const dt = ms / 1000;
    this.bits = this.bits.filter((b) => (b.life -= ms) > 0);
    for (const b of this.bits) {
      const age = (b.full - b.life) / 1000;
      if (b.kind === 'dust') b.vx *= Math.exp(-dt * 5);
      else {
        b.vy = Math.max(b.vy - 150 * dt, b.kind === 'feather' ? -13 : -34);
        b.vx *= Math.exp(-dt * 1.6);
      }
      const rest = b.y > 0 && b.y + b.vy * dt < (floorAt(b.x) ?? -99) + 0.6;
      if (!rest) {
        b.x += (b.vx + (b.kind === 'feather' ? Math.sin(age * 4) * 16 : 0)) * dt;
        b.y += b.vy * dt;
      }
      ctx.globalAlpha = Math.min(1, b.life / (b.kind === 'dust' ? b.full : 300));
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.kind === 'dust') this.live.dot(b.color, 0, 0, b.size * (1 + age * 2));
      else if (b.kind === 'feather') {
        ctx.rotate(rest ? 0.1 : Math.sin(age * 4) * 0.7);
        this.live.disc(PAPER, 0, 0, b.size * 1.12, b.size * 0.36);
        this.live.disc(b.color, 0, 0, b.size, b.size * 0.26);
      } else {
        ctx.rotate(b.turn + (rest ? 0 : age * 5));
        ctx.scale(1, rest ? 0.5 : Math.cos(age * 7 + b.turn));
        this.live.disc(b.color, 0, 0, b.size, b.size * 0.62);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    this.bursts = this.bursts.filter((b) => (b.life -= ms) > 0);
    for (const b of this.bursts) {
      const age = b.full - b.life;
      const grow = clamp(age / 70) * (1 + 0.25 * Math.exp(-age / 60)) * clamp(b.life / 110);
      const size = b.size * grow;
      this.star(b.x + 0.9, b.y - 0.9, size + 1.6, 9, INK, b.turn, 0.62);
      this.star(b.x, b.y, size + 1.2, 9, PAPER, b.turn, 0.62);
      this.star(b.x, b.y, size, 9, b.color === PAPER ? '#ffd46b' : b.color, b.turn, 0.62);
      if (b.word) this.write(b.word, b.x, b.y + b.size + 6 + clamp(age / 200) * 3, 8.6 * grow, PAPER, INK);
    }
  }

  // ---------- The house ----------

  /** Everything in front of the sets: the legs at the sides, the main curtain, and the pelmet. */
  private theatre(s: Play, left: number, right: number, time: number, ms: number, end: Finale | null): void {
    const { ctx } = this;
    const goal = s.phase === 'idle' ? 1 : s.phase === 'ready' ? smooth(clamp((s.clock - READY * 0.35) / (READY * 0.45))) : end ? end.curtain : 0;
    this.curtain = mix(this.curtain, goal, 1 - Math.exp(-ms / 90));
    const top = this.boardsY() / this.scale + 4;
    const low = -2;
    const middle = this.pan;
    const cloth = (from: number, to: number, bottom: number, sway: number) => {
      const wide = to - from;
      const folds = Math.max(2, Math.round(wide / 9));
      for (let i = 0; i < folds; i++) {
        const x = from + (wide * i) / folds;
        const w = wide / folds;
        ctx.fillStyle = VELVET[i % 2]!;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + w + 0.1, top);
        ctx.lineTo(x + w + 0.1 + sway, bottom);
        ctx.quadraticCurveTo(x + w / 2 + sway, bottom - 2.4, x + sway, bottom);
        ctx.fill();
        ctx.fillStyle = VELVET[2];
        ctx.fillRect(x, bottom, w * 0.22, top - bottom);
      }
      ctx.fillStyle = BRASS;
      ctx.fillRect(from + sway, bottom, wide, 1.6);
    };
    // The legs hide where one set ends and the next begins.
    const edge = HALF - 9;
    if (left < middle - edge) cloth(left - 2, middle - edge, low, 0);
    if (right > middle + edge) cloth(middle + edge, right + 2, low, 0);
    if (this.curtain > 0.004) {
      const reach = (this.wide / 2 + 4) * this.curtain;
      const sway = Math.sin(time / 20) * 1.2 * (1 - this.curtain) * 2;
      cloth(left - 2, left - 2 + reach + 2, low - 1, sway);
      cloth(right + 2 - reach - 2, right + 2, low - 1, -sway);
    }
    // The pelmet, in scallops.
    const drop = Math.min(17, top * 0.13);
    const count = Math.round((right - left) / 26);
    const w = (right - left) / count;
    for (const [color, y] of [[INK, drop + 1.6], [BRASS, drop + 0.6], [VELVET[1], drop - 1]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(left - 2, top + 4);
      ctx.lineTo(left - 2, top - y * 0.6);
      for (let i = 0; i < count; i++) ctx.quadraticCurveTo(left + w * (i + 0.5), top - y * 1.45, left + w * (i + 1), top - y * 0.6);
      ctx.lineTo(right + 2, top + 4);
      ctx.fill();
    }
  }
}

// ---------- The end ----------

interface Finale {
  x: number;
  y: number;
  t: number;
  face: 1 | -1;
  pose: 'bow' | 'jump' | 'run';
  bear: { x: number; y: number } | null;
  /** How far open the door is, and how far closed the curtain. */
  door: number;
  curtain: number;
}

/** Over gaps and steps in one go, as people do who are chased by a bear. */
function leaping(x: number): number {
  const set = setAt(x);
  const local = x - set * WIDE;
  const plan = boardsOf(set);
  let y = floorAt(x) ?? 0;
  const over = (from: number, to: number, high: number) => {
    if (local > from && local < to) y = Math.max(y, high * Math.sqrt(Math.sin((Math.PI * (local - from)) / (to - from))));
  };
  plan.forEach((b, i) => {
    if (b.y) over(b.from - 16, b.to + 16, b.y + 12);
    const next = plan[i + 1];
    if (next && next.from - b.to > 1) over(b.to - 6, next.from + 6, 24);
  });
  return y;
}

/** Whoever won takes a bow at the door. Then the door opens. */
export function finale(s: Play, t: number): Finale {
  const p = s.winner!;
  const way = wayOf(p);
  const door = doorOf(p, lastSet(s));
  const fled = Math.max(0, t - BEAR.seen - 10) * BEAR.speed;
  const x = door - way * (2 + fled);
  const bearX = t < BEAR.seen + 6 ? door + way * mix(16, 7, clamp((t - BEAR.at) / 14)) : door + way * 7 - way * Math.max(0, t - BEAR.seen - 22) * BEAR.speed * 1.04;
  const pose = t < BEAR.seen ? 'bow' : fled ? 'run' : 'jump';
  return {
    x, t: pose === 'bow' ? t : t - BEAR.seen, pose,
    y: pose === 'jump' ? Math.sin(clamp((t - BEAR.seen) / 10) * Math.PI) * 9 : fled ? leaping(x) : 0,
    face: pose === 'bow' ? (-way as 1 | -1) : pose === 'jump' ? way : (-way as 1 | -1),
    bear: t < BEAR.at ? null : { x: bearX, y: t < BEAR.seen + 22 ? 0 : leaping(bearX) },
    door: clamp((t - BEAR.at) / 12),
    curtain: smooth(clamp((t - 262) / 42)),
  };
}
