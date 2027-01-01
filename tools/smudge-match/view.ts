/** Draws the page and everything on it: in pencil while people plan, and in ink while it happens. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import type { Fighter, Frame, Happening, Take } from './fight.ts';
import { HALF, middle, room, type Paper } from './paper.ts';
import type { Pen, Track } from './pen.ts';
import { burst, chance, clamp, dot, ease, halftone, inksOf, lerp, letter, mix, plain, pop, rush, shape, splat, TAU, type Ink, type Inks } from './ink.ts';
import type { Cue, Reel } from './reel.ts';
import { glare, smudge, still, type Face, type Figure } from './smudge.ts';

/** A part of the canvas, in CSS pixels, and which way up it is: a second player can sit across the table. */
export interface Port {
  x: number;
  y: number;
  w: number;
  h: number;
  turn?: number;
}
interface Camera {
  x: number;
  y: number;
  zoom: number;
  tilt: number;
}
const WHOLE: Camera = { x: 0, y: 0, zoom: 1, tilt: 0 };
/** How much there is to see around the page, on both sides together. */
const AROUND = 3.4;
/** Pixels to a unit on the sheet that the ink dries on. */
const SHEET = 36;

/** What there is before anything happens. */
export interface Board {
  paper: Paper;
  /** What is left of it after this. */
  next: Paper;
  fighters: readonly Fighter[];
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class PageView {
  readonly c: Inks;
  readonly colors: string[];
  private readonly trails: string[];
  /** A weak TV gets fewer pixels, until it keeps up. */
  private readonly sharp = new Sharpness();
  private ctx: Ink;
  /** Everything that was spilt on this page so far. */
  private readonly sheet = document.createElement('canvas');
  private readonly spare = document.createElement('canvas');
  private readonly table = document.createElement('canvas');
  private tableFor = '';
  /** How far the page goes from its middle, at its largest. It is shown as large as fits. */
  reach = HALF;
  private w = 1;
  private h = 1;

  constructor(private readonly canvas: HTMLCanvasElement, themed: Element = canvas) {
    this.ctx = canvas.getContext('2d')!;
    this.c = inksOf(themed);
    const css = getComputedStyle(themed);
    this.colors = Array.from({ length: 8 }, (_, i) => plain(this.ctx, css.getPropertyValue(`--player-${i + 1}`).trim() || '#ff6a2b'));
    // Pale colours would vanish on paper.
    this.trails = this.colors.map((color) => mix(color, this.c.ink, 0.12));
    this.sheet.width = this.sheet.height = HALF * 2 * SHEET;
  }

  /** Call it before drawing a frame. Gives the whole canvas. */
  fit(): Port {
    this.sharp.keepUp();
    const sharp = this.sharp.ratio();
    this.w = this.canvas.clientWidth || this.canvas.width;
    this.h = this.canvas.clientHeight || this.canvas.height;
    const [w, h] = [Math.round(this.w * sharp), Math.round(this.h * sharp)];
    if (this.canvas.width !== w || this.canvas.height !== h) [this.canvas.width, this.canvas.height] = [w, h];
    this.ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    this.ctx.globalAlpha = 1;
    return { x: 0, y: 0, w: this.w, h: this.h };
  }

  /** From a place on the canvas to one on the page. */
  toPage(port: Port, x: number, y: number): { x: number; y: number } {
    const s = Math.min(port.w, port.h) / (this.reach * 2 + AROUND);
    const [dx, dy] = [(x - port.x - port.w / 2) / s, (y - port.y - port.h / 2) / s];
    const [cos, sin] = [Math.cos(-(port.turn ?? 0)), Math.sin(-(port.turn ?? 0))];
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }

  /** Draws in page units, with the middle of the page in the middle of the port. */
  private within(port: Port, camera: Camera, draw: (half: { w: number; h: number }) => void): void {
    const { ctx } = this;
    const s = Math.min(port.w, port.h) / (this.reach * 2 + AROUND);
    ctx.save();
    ctx.beginPath();
    ctx.rect(port.x, port.y, port.w, port.h);
    ctx.clip();
    ctx.translate(port.x + port.w / 2, port.y + port.h / 2);
    ctx.rotate(port.turn ?? 0);
    ctx.scale(s, s);
    ctx.save();
    ctx.scale(camera.zoom, camera.zoom);
    ctx.rotate(camera.tilt);
    ctx.translate(-camera.x, -camera.y);
    ctx.lineJoin = 'round';
    const [w, h] = [port.w / 2 / s, port.h / 2 / s];
    draw((port.turn ?? 0) % Math.PI ? { w: h, h: w } : { w, h });
    ctx.restore();
    ctx.restore();
  }

  // ---------- Paper ----------

  clean(): void {
    this.sheet.getContext('2d')!.clearRect(0, 0, this.sheet.width, this.sheet.height);
  }

  /** The table is drawn once and kept, a bit larger than the screen, for when the camera moves. Its dots may be soft: nobody looks at them. */
  private desk(half: { w: number; h: number }): void {
    const { ctx, c, table } = this;
    ctx.fillStyle = c.desk;
    ctx.fillRect(-60, -60, 120, 120);
    const [w, h] = [Math.ceil(half.w) + 9, Math.ceil(half.h) + 9];
    const s = Math.min(SHEET, 1400 / w) / 2;
    const key = `${w} ${h}`;
    if (this.tableFor !== key) {
      this.tableFor = key;
      [table.width, table.height] = [w * 2 * s, h * 2 * s];
      const to = table.getContext('2d')!;
      to.setTransform(s, 0, 0, s, w * s, h * s);
      halftone(to, -w, -h, w * 2, h * 2, 1.1, c['desk-2'], (_, v) => 0.25 + 0.6 * v);
    }
    ctx.drawImage(table, -w, -h, w * 2, h * 2);
  }

  /** `torn` is the page before, while the edges come off. `part` goes from 0 to 1. */
  private page(paper: Paper, next: Paper | null, sketching: boolean, torn: Paper | null, part: number): void {
    const { ctx, c } = this;
    if (torn && part < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - ease(part);
      for (const panel of torn) {
        const m = middle(panel);
        ctx.save();
        ctx.translate(m.x, m.y + part * part * 3);
        ctx.rotate(part * 0.03);
        ctx.translate(-m.x, -m.y);
        shape(ctx, panel);
        ctx.fillStyle = c['paper-2'];
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    for (const panel of paper) {
      ctx.save();
      ctx.translate(0.22, 0.34);
      shape(ctx, panel);
      ctx.fillStyle = '#00000055';
      ctx.fill();
      ctx.restore();
      shape(ctx, panel);
      ctx.fillStyle = c.paper;
      ctx.fill();
      ctx.save();
      ctx.clip();
      if (sketching) this.guides();
      ctx.drawImage(this.sheet, -HALF, -HALF, HALF * 2, HALF * 2);
      if (next) this.doomed(next);
      ctx.restore();
      shape(ctx, panel);
      ctx.lineWidth = 0.3;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
    }
  }
  /** The faint blue lines that a page is laid out on, which never get printed. */
  private guides(): void {
    const { ctx, c } = this;
    ctx.beginPath();
    for (const at of [-HALF / 3, HALF / 3]) {
      ctx.moveTo(at, -HALF);
      ctx.lineTo(at, HALF);
      ctx.moveTo(-HALF, at);
      ctx.lineTo(HALF, at);
    }
    ctx.moveTo(-HALF, -HALF);
    ctx.lineTo(HALF, HALF);
    ctx.moveTo(HALF, -HALF);
    ctx.lineTo(-HALF, HALF);
    ctx.lineWidth = 0.06;
    ctx.strokeStyle = c.pencil;
    ctx.globalAlpha *= 0.45;
    ctx.stroke();
    ctx.globalAlpha /= 0.45;
  }
  /** Hatches what comes off next. */
  private doomed(next: Paper): void {
    const { ctx, c } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-HALF, -HALF, HALF * 2, HALF * 2);
    for (const panel of next) {
      panel.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
    }
    ctx.clip('evenodd');
    ctx.beginPath();
    for (let at = -HALF * 3; at < HALF; at += 0.62) {
      ctx.moveTo(at, -HALF);
      ctx.lineTo(at + HALF * 2, HALF);
    }
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = c.red;
    ctx.globalAlpha *= 0.32;
    ctx.stroke();
    ctx.restore();
  }

  // ---------- Before ----------

  /** Everybody as they stand. `torn` is the page before this one, for the first moment after it got smaller. */
  drawBoard(port: Port, board: Board, o: { time: number; torn?: Paper | null; part?: number; pop?: number; names?: readonly (string | null)[]; left?: number }): void {
    this.within(port, WHOLE, (half) => {
      this.desk(half);
      this.page(board.paper, board.next, true, o.torn ?? null, o.part ?? 1);
      const on = board.fighters.flatMap((f, seat) => (f.on ? [{ ...f, seat }] : [])).sort((a, b) => a.y - b.y);
      for (const f of on) {
        const size = pop(clamp(((o.pop ?? 1) * (on.length + 3) - f.seat) / 3));
        smudge(this.ctx, { ...still(f.seat, f.x, f.y), ...facing(f, board.fighters, f.seat), hurt: f.hurt, size, face: room(board.paper, f.x, f.y) < 1.2 ? 'panic' : 'calm' }, this.colors[f.seat]!, this.c, o.time);
      }
      if (o.names) for (const f of on) if (o.names[f.seat]) this.name(o.names[f.seat]!, f.x, f.y, f.seat);
      if (o.left !== undefined) this.fuse(o.left, this.c.gold);
    });
  }
  /** Says something across the whole port. `into` is how long it has been there, `stays` for how long it does, in ms. */
  shout(port: Port, text: string, into: number, stays: number, o: { y?: number; size?: number; fill?: string; turn?: number } = {}): void {
    if (into < 0 || into > stays) return;
    this.within(port, WHOLE, () => {
      const grow = calm() ? 1 : into < 260 ? pop(into / 260) : 1 + (into / stays) * 0.06;
      letter(this.ctx, text, 0, o.y ?? 0, { size: (o.size ?? 4.6) * grow, fill: o.fill ?? this.c.white, line: this.c.ink, heavy: 0.24, shade: this.c.red, turn: o.turn ?? -0.05, most: 21, alpha: clamp((stays - into) / 160) });
    });
  }
  private name(text: string, x: number, y: number, seat: number): void {
    letter(this.ctx, text, clamp(x, -8, 8), y + 1.75, { size: 1, fill: this.colors[seat]!, line: this.c.ink, heavy: 0.3, most: 5 });
  }

  /**
   * Somebody's own view while they draw: themselves in colour, where their finger has them, and everybody else in pencil.
   * `left` is how much of the time is left, 1 to 0.
   */
  drawPad(port: Port, board: Board, seat: number, pen: Pen | null, o: { time: number; left: number; going: boolean; thump?: { x: number; y: number } | null; ghosts?: readonly (Track | null)[]; tick?: number }): void {
    const { ctx, c } = this;
    const color = this.colors[seat]!;
    this.within(port, WHOLE, (half) => {
      this.desk(half);
      this.page(board.paper, board.next, true, null, 1);
      o.ghosts?.forEach((track, who) => track && board.fighters[who]?.on && this.pencilled(track, this.colors[who]!, o.tick ?? 0));
      const others = board.fighters.flatMap((f, i) => (f.on && i !== seat ? [{ ...f, seat: i }] : [])).sort((a, b) => a.y - b.y);
      for (const f of others) {
        const now = o.ghosts?.[f.seat]?.[Math.min(o.tick ?? 0, (o.ghosts[f.seat]?.length ?? 1) - 1)];
        if (now) smudge(ctx, { ...still(f.seat, now.x, now.y), z: now.z, hurt: f.hurt, braced: now.braced === true, face: now.braced ? 'strain' : 'keen', alpha: 0.85 }, this.colors[f.seat]!, c, o.time);
        else {
          smudge(ctx, { ...still(f.seat, f.x, f.y), ...facing(f, board.fighters, f.seat), sketch: true }, mix(this.colors[f.seat]!, c.paper, 0.4), c, o.time);
          dot(ctx, f.x, f.y + 0.85, 0.34, this.colors[f.seat]!);
        }
      }
      const me = board.fighters[seat];
      if (me?.on) {
        if (pen) this.mine(pen, color);
        const at = pen?.track.at(-1) ?? { x: me.x, y: me.y, z: 0 };
        const before = pen?.track.at(-4) ?? at;
        const quick = Math.hypot(at.x - before.x, at.y - before.y) / 1.2;
        const way = Math.atan2(at.y - before.y, at.x - before.x);
        // How much ink is left, around them.
        const ink = pen ? clamp(pen.ink / (pen.full || 1)) : 1;
        ctx.beginPath();
        ctx.arc(at.x, at.y, 2, -TAU / 4, -TAU / 4 + TAU * ink);
        ctx.lineWidth = 0.34;
        ctx.strokeStyle = ink < 0.25 ? c.red : color;
        ctx.stroke();
        if (!o.going) {
          const beat = 0.5 + 0.5 * Math.sin(o.time / 130);
          ctx.beginPath();
          ctx.arc(me.x, me.y, 2.35 + beat * 0.35, 0, TAU);
          ctx.lineWidth = 0.14;
          ctx.strokeStyle = c.ink;
          ctx.stroke();
        }
        const braced = 'braced' in at && at.braced === true;
        smudge(ctx, { ...still(seat, at.x, at.y), z: at.z, hurt: me.hurt, braced, rush: clamp(quick), way, lookX: Math.cos(way) * clamp(quick * 3), lookY: Math.sin(way) * clamp(quick * 3), step: (pen?.track.length ?? 0) / 4, face: braced ? 'strain' : quick > 0.1 ? 'keen' : 'calm' }, color, c, o.time);
      } else if (o.thump) this.thumb(o.thump.x, o.thump.y, seat, 1, 0.8);
      if (o.going) this.fuse(o.left, color);
    });
  }
  /** What they have drawn so far, with a mark at every half second. */
  private mine(pen: Pen, color: string): void {
    const { ctx } = this;
    this.line(pen.track, pen.track.length, color, 0.55);
    this.beats(pen.track, pen.track.length, this.c.ink);
    if (!pen.leap) return;
    const { to } = pen.leap;
    ctx.beginPath();
    ctx.arc(to.x, to.y, 1.2, 0, TAU);
    ctx.lineWidth = 0.16;
    ctx.setLineDash([0.5, 0.35]);
    ctx.strokeStyle = this.c.ink;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  private beats(track: Track, until: number, fill: string): void {
    for (let i = 30; i < until; i += 30) {
      const p = track[i]!;
      const q = track[i - 30]!;
      if (Math.hypot(p.x - q.x, p.y - q.y) > 0.5) dot(this.ctx, p.x, p.y, 0.17, fill);
    }
  }
  /** What somebody is going to do, for when you have read ahead. */
  private pencilled(track: Track, color: string, tick: number): void {
    const { ctx, c } = this;
    ctx.beginPath();
    track.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = mix(color, c.paper, 0.55);
    ctx.stroke();
    ctx.lineWidth = 0.12;
    ctx.strokeStyle = c['pencil-2'];
    ctx.stroke();
    this.beats(track, track.length, c['pencil-2']);
    track.forEach((p, i) => {
      if (!p.lands || i < tick) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.5, 0, TAU);
      ctx.lineWidth = 0.14;
      ctx.setLineDash([0.45, 0.3]);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  /** The time that is left burns away around the page. */
  private fuse(left: number, color: string): void {
    const { ctx, c } = this;
    const r = this.reach + 0.75;
    const whole = r * 8;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      for (const [x, y] of [[r, -r], [r, r], [-r, r], [-r, -r], [0, -r]] as const) ctx.lineTo(x, y);
    };
    ctx.lineCap = 'butt';
    path();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = c['desk-2'];
    ctx.stroke();
    path();
    ctx.setLineDash([whole * left, whole]);
    ctx.strokeStyle = left < 0.34 ? c.red : color;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---------- While it happens ----------

  /** The fight, `ms` after it began. */
  drawRoll(port: Port, paper: Paper, take: Take, reel: Reel, ms: number, o: { time: number; names?: readonly (string | null)[] }): void {
    const { ctx, c } = this;
    const quiet = calm();
    const at = reel.tickAt(ms);
    const live = reel.cues.filter((cue) => ms >= cue.at - 600 && ms < cue.at + cue.hold + 1500);
    const big = live.findLast((cue) => cue.big && ms >= cue.at - 420 && ms < cue.at + cue.hold + 700) ?? null;
    const into = big ? ms - big.at : 0;
    const figures = this.figures(take, reel, ms, at);
    const camera = quiet ? WHOLE : lens(big, into);
    if (!quiet) shake(camera, live, ms);
    this.within(port, camera, (half) => {
      const held = big !== null && into >= 0 && into < big.hold;
      const negative = held && big.big === 'negative' && !quiet && into < 170 ? (into < 85 ? 1 : 2) : 0;
      if (negative) return this.silhouettes(figures, big!, negative === 1 ? [c.ink, c.white] : [c.white, c.ink], half);
      const blank = held && big.big === 'quiet';
      if (blank) {
        ctx.fillStyle = c.white;
        ctx.fillRect(-60, -60, 120, 120);
      } else {
        this.desk(half);
        this.page(paper, null, false, null, 1);
        ctx.save();
        for (const [seat, color] of this.trails.entries()) if (take.frames[0]?.[seat]) this.line(pathOf(take, seat), Math.floor(at) + 1, color, 0.5);
        ctx.restore();
      }
      if (held && big.big === 'pop') this.popArt(big);
      for (const cue of live) if (ms >= cue.at) this.under(cue, ms - cue.at);
      for (const f of figures) smudge(ctx, f, this.colors[f.seat]!, c, o.time);
      for (const cue of live) this.ghost(cue, ms - cue.at);
      for (const cue of live) if (ms >= cue.at && !cue.big) this.over(cue, ms - cue.at, cue.what, HALF);
      if (o.names && !big) for (const f of figures) if (o.names[f.seat] && f.size > 0.9 && !f.spin) this.name(o.names[f.seat]!, f.x, f.y, f.seat);
    });
    // Large words stay in the picture, wherever the camera is.
    this.within(port, WHOLE, (half) => {
      const [cos, sin] = [Math.cos(camera.tilt) * camera.zoom, Math.sin(camera.tilt) * camera.zoom];
      for (const cue of live) {
        if (!cue.big || ms < cue.at || (cue.big === 'negative' && !quiet && ms - cue.at < 170)) continue;
        const [dx, dy] = [cue.what.x - camera.x, cue.what.y - camera.y];
        this.over(cue, ms - cue.at, { x: dx * cos - dy * sin, y: dx * sin + dy * cos }, half.h);
      }
    });
    if (big?.big === 'cutin' && into < 30 && !('on' in big.what && big.what.ghost)) this.within(port, WHOLE, (half) => this.cutIn(big, into, half));
  }

  private figures(take: Take, reel: Reel, ms: number, at: number): Figure[] {
    const [i, part] = [Math.floor(at), at - Math.floor(at)];
    const now = take.frames[i]!;
    const then = take.frames[Math.min(take.frames.length - 1, i + 1)]!;
    const past = take.frames[Math.max(0, i - 3)]!;
    return now
      .flatMap((f, seat): Figure[] => {
        const out = reel.cues.find((cue) => cue.what.kind === 'out' && cue.what.who === seat && ms >= cue.at);
        if (f.state === 'off' && !out) return [];
        if (out) return this.falling(out, ms, f, seat);
        const g = then[seat]!.state === 'off' ? f : then[seat]!;
        const p = past[seat]!;
        const [x, y, z] = [lerp(f.x, g.x, part), lerp(f.y, g.y, part), lerp(f.z, g.z, part)];
        const [dx, dy] = [f.x - p.x, f.y - p.y];
        const quick = Math.hypot(dx, dy) / 1.2;
        const way = Math.atan2(dy, dx);
        const look = { lookX: Math.cos(way) * clamp(quick * 3), lookY: Math.sin(way) * clamp(quick * 3) };
        const base = { ...still(seat, x, y), ...look, z, hurt: f.hurt, braced: f.braced, way, step: i / 4 };
        if (f.state === 'hit') return [{ ...base, face: quick > 0.25 ? 'dizzy' : 'shock', spin: quick > 0.18 ? Math.sign(dx || 1) * (i * 0.16) : 0, size: 1 }];
        return [{ ...base, rush: clamp(quick), face: faceOf(seat, reel, ms, f, quick) }];
      })
      .sort((a, b) => a.y - b.y);
  }
  private falling(cue: Cue, ms: number, f: Frame, seat: number): Figure[] {
    const what = cue.what as Extract<Happening, { kind: 'out' }>;
    const base = { ...still(seat, what.x, what.y), hurt: f.hurt, lookX: 0, lookY: 0 };
    const into = ms - cue.at - cue.hold;
    // Whoever walks off by themselves has a moment to think about it.
    if (into < 0) return [{ ...base, face: into < -cue.hold * 0.55 ? 'flat' : 'shock', z: 0.01 }];
    const part = into / (what.walked ? 520 : 700);
    if (part >= 1) return [];
    const far = what.walked ? 0 : 0.16 * (1 - part * 0.5) * into * 0.06;
    const speed = Math.hypot(what.vx, what.vy) || 1;
    return [{ ...base, x: what.x + (what.vx / speed) * far, y: what.y + (what.vy / speed) * far + (what.walked ? part * part * 1.5 : 0), face: 'panic', spin: what.walked ? part * 0.5 : 0.01 + part * 9 * Math.sign(what.vx || 1), size: 1 - part * 0.85, alpha: 1 - part ** 3 }];
  }

  /** Where somebody went. Dots while they were in the air. */
  private line(track: readonly { x: number; y: number; z: number; off?: boolean }[], until: number, color: string, alpha: number): void {
    const { ctx } = this;
    const end = Math.min(until, track.length);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    for (const [width, off] of [[0.95, 0], [0.22, 0.62], [0.14, -0.66]] as const) {
      ctx.beginPath();
      let down = false;
      for (let i = 0; i < end; i += 2) {
        const p = track[i]!;
        if (p.z > 0 || p.off) {
          down = false;
          continue;
        }
        if (down) ctx.lineTo(p.x + off, p.y + 0.3 + off * 0.6);
        else ctx.moveTo(p.x + off, p.y + 0.3 + off * 0.6);
        down = true;
      }
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (let i = 0; i < end; i += 4) if (track[i]!.z > 0) dot(ctx, track[i]!.x, track[i]!.y, 0.16, color);
    ctx.restore();
  }

  /** What was spilt stays on the page for the rest of the round. */
  stain(take: Take): void {
    const ctx = this.sheet.getContext('2d')!;
    const real = this.ctx;
    ctx.save();
    ctx.setTransform(SHEET, 0, 0, SHEET, HALF * SHEET, HALF * SHEET);
    this.ctx = ctx;
    for (const [seat, color] of this.trails.entries()) if (take.frames[0]?.[seat]) this.line(pathOf(take, seat), take.frames.length, color, 0.2);
    for (const what of take.happenings) this.spill(ctx, what, 0.55);
    this.ctx = real;
    ctx.restore();
  }
  private spill(ctx: Ink, what: Happening, alpha: number): void {
    ctx.save();
    ctx.globalAlpha *= alpha;
    const way = (x: number, y: number) => Math.atan2(y, x);
    if (what.kind === 'hit') splat(ctx, what.x, what.y, 0.85 * what.force, what.tick, what.tick, this.trails[what.who]!);
    else if (what.kind === 'block') splat(ctx, what.x, what.y, 0.7, what.tick, what.tick, this.trails[what.by]!);
    else if (what.kind === 'clash') for (const seat of [what.by, what.who]) splat(ctx, what.x, what.y, 0.6, seat * 2 + what.tick, seat + what.tick, this.trails[seat]!);
    else if (what.kind === 'slam' && !what.ghost) {
      ctx.beginPath();
      ctx.arc(what.x, what.y, what.on.length ? 2.3 : 1.3, 0, TAU);
      ctx.lineWidth = 0.16;
      ctx.strokeStyle = this.trails[what.by]!;
      ctx.stroke();
    } else if (what.kind === 'out') splat(ctx, what.x, what.y, 1, way(what.vx, what.vy), what.tick, this.trails[what.who]!);
    ctx.restore();
  }

  // ---------- Effects ----------

  private silhouettes(figures: readonly Figure[], cue: Cue, [back, front]: readonly [string, string], half: { w: number; h: number }): void {
    const { ctx } = this;
    ctx.fillStyle = back;
    ctx.fillRect(-60, -60, 120, 120);
    rush(ctx, cue.what.x, cue.what.y, 3.4, 40, 46, 0.05, cue.seed, front);
    // Drawn aside, then filled with one colour.
    const size = 720;
    if (this.spare.width !== size) this.spare.width = this.spare.height = size;
    const aside = this.spare.getContext('2d')!;
    const s = size / (Math.max(half.w, half.h) * 2);
    aside.setTransform(1, 0, 0, 1, 0, 0);
    aside.globalCompositeOperation = 'source-over';
    aside.clearRect(0, 0, size, size);
    aside.setTransform(s, 0, 0, s, size / 2 - cue.what.x * s, size / 2 - cue.what.y * s);
    for (const f of figures) smudge(aside, f, front, this.c, 0);
    aside.globalCompositeOperation = 'source-in';
    aside.fillStyle = front;
    aside.fillRect(-90, -90, 180, 180);
    ctx.drawImage(this.spare, cue.what.x - size / 2 / s, cue.what.y - size / 2 / s, size / s, size / s);
  }

  private popArt(cue: Cue): void {
    const { ctx, c } = this;
    const by = this.colorOf(cue);
    ctx.fillStyle = mix(by, c.white, 0.35);
    ctx.fillRect(-60, -60, 120, 120);
    halftone(ctx, cue.what.x - 20, cue.what.y - 14, 40, 28, 0.95, by, (u, v) => clamp(Math.hypot(u - 0.5, v - 0.5) * 2.1));
  }
  private colorOf(cue: Cue): string {
    const { what } = cue;
    const seat = what.kind === 'block' ? what.who : what.by;
    return seat === null ? this.c.gold : this.colors[seat]!;
  }

  /** Behind the fighters. */
  private under(cue: Cue, into: number): void {
    const { ctx, c } = this;
    const { what } = cue;
    if (what.kind === 'close') return;
    const after = into - cue.hold;
    if (into > 20 && what.kind !== 'out') this.spill(ctx, what, 0.9);
    if (cue.big && cue.big !== 'quiet' && into < cue.hold + 220) {
      const grow = pop(clamp(into / 110));
      const size = (what.kind === 'slam' ? 1.25 : 1) * (1 + 0.12 * Math.max(0, after) * 0.01);
      if (cue.big === 'lines') rush(ctx, what.x, what.y, 3, 40, 60, 0.045, cue.seed, c.ink);
      else {
        burst(ctx, what.x, what.y, 2.6 * grow * size, 5 * grow * size, 13, cue.seed, c.red, c.ink, 0.22);
        burst(ctx, what.x, what.y, 1.7 * grow * size, 3.3 * grow * size, 11, cue.seed + 1, c.gold);
      }
    } else if (!cue.big && into < 260 && what.kind !== 'out' && !(what.kind === 'slam' && !what.on.length)) burst(ctx, what.x, what.y, 1.2, 2.5 * pop(clamp(into / 90)), 9, cue.seed, what.kind === 'block' ? c.white : c.gold, c.ink, 0.16);
    if (what.kind === 'slam' && after > 0 && after < 420) {
      const part = after / 420;
      ctx.beginPath();
      ctx.arc(what.x, what.y, 1.4 + part * 2.6, 0, TAU);
      ctx.lineWidth = 0.5 * (1 - part);
      ctx.strokeStyle = c.ink;
      ctx.stroke();
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + cue.seed;
        dot(ctx, what.x + Math.cos(a) * (1.3 + part * 2.8), what.y + Math.sin(a) * (1.3 + part * 2.8) * 0.8, 0.42 * (1 - part), c['paper-2']);
      }
    }
    if (what.kind === 'block' && into < cue.hold + 240) {
      // The one who stood firm gets lines around them, like a stone that was kicked.
      rush(ctx, what.x, what.y, 2.2, 3.6, 14, 0.07, cue.seed, c.ink);
    }
  }

  /** In front of them: what it sounded like, and what the editor thinks. */
  private over(cue: Cue, into: number, at: { x: number; y: number }, high: number): void {
    const { ctx, c } = this;
    const { what } = cue;
    const stays = cue.hold + (cue.big ? 620 : what.kind === 'out' ? 900 : 480);
    if (into < stays) {
      const quiet = cue.big === 'quiet';
      const size = quiet ? 0.9 : cue.big ? 4.4 : what.kind === 'out' ? 1.9 : what.kind === 'close' || (what.kind === 'slam' && !what.on.length) ? 0.95 : 1.6;
      const side = chance(1, cue.seed) < 0.5 ? -1 : 1;
      const grow = cue.big && !quiet ? 1.5 - 0.5 * ease(into / 90) : pop(clamp(into / 120));
      const loud = cue.big && !quiet;
      const x = clamp(at.x + side * (quiet ? 1.6 : 0.6), loud ? -2.6 : -6.4, loud ? 2.6 : 6.4);
      const y = clamp(at.y - (loud ? 5.2 : 2.6) - clamp(into / stays) * 0.5, -high + (loud ? 2.6 : 1.1), high - 1.5);
      const fill = quiet ? c.ink : cue.fatal || what.kind === 'out' ? c.white : what.kind === 'close' ? c.paper : c.gold;
      letter(ctx, cue.word, x, y, {
        size: size * grow, fill, turn: quiet ? 0 : side * (0.06 + 0.12 * chance(2, cue.seed)), most: loud ? 17 : 12, alpha: clamp((stays - into) / 140),
        ...(quiet ? {} : { line: c.ink, heavy: 0.24 }), ...(cue.big && !quiet ? { shade: c.red } : {}),
      });
    }
    if (cue.note && into > 140 && into < 1400) {
      const alpha = clamp((1400 - into) / 250);
      const part = ease((into - 140) / 260);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.beginPath();
      ctx.ellipse(at.x, at.y, 2.1, 1.75, -0.2, -0.6, -0.6 + part * (TAU + 0.5));
      ctx.lineWidth = 0.15;
      ctx.strokeStyle = c.red;
      ctx.stroke();
      const way = at.x > 0 ? -1 : 1;
      letter(ctx, cue.note, at.x + way * 2.3, at.y + 2.1, { size: 1.05, fill: c.red, line: c.paper, heavy: 0.28, align: way > 0 ? 'left' : 'right', turn: -0.06, alpha: part });
      ctx.restore();
    }
  }

  /** Somebody who is out reaches in from above. */
  private ghost(cue: Cue, into: number): void {
    const { what } = cue;
    if (what.kind !== 'slam' || !what.ghost || into < -260 || into > cue.hold + 320) return;
    const part = into < 0 ? 1 + into / 260 : 1;
    this.thumb(what.x, what.y, what.by, part * part, into > cue.hold ? clamp(1 - (into - cue.hold) / 320) : 1);
  }
  private thumb(x: number, y: number, seat: number, down: number, alpha: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha *= alpha * 0.85;
    smudge(ctx, { ...still(seat, x, y - (1 - down) * 9 - 0.2), face: 'keen', size: 1.9, lookY: 1, spin: 0.001 }, mix(this.colors[seat]!, this.c.white, 0.45), this.c, 0);
    ctx.restore();
  }

  /** Two pairs of eyes, just before they meet. */
  private cutIn(cue: Cue, into: number, half: { w: number; h: number }): void {
    const { ctx, c } = this;
    const { what } = cue;
    const other = what.kind === 'slam' ? what.on[0] : 'who' in what ? what.who : undefined;
    if (what.by === null || other === undefined) return;
    const slide = 1 - ease((into + 420) / 190);
    const wide = half.w + 2;
    [{ seat: what.by, face: 'keen' as Face, y: -half.h * 0.56, way: -1 }, { seat: other, face: (what.kind === 'clash' || what.kind === 'block' ? 'keen' : 'panic') as Face, y: half.h * 0.56, way: 1 }].forEach(({ seat, face, y, way }) => {
      ctx.save();
      ctx.translate(way * slide * wide * 2, y);
      const strip = () => shape(ctx, [{ x: -wide, y: -2.5 - way * 0.5 }, { x: wide, y: -2.5 + way * 0.5 }, { x: wide, y: 2.5 - way * 0.3 }, { x: -wide, y: 2.5 + way * 0.3 }]);
      strip();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = this.colors[seat]!;
      ctx.fillRect(-wide, -4, wide * 2, 8);
      ctx.save();
      ctx.scale(2.1, 2.1);
      glare(ctx, seat, this.colors[seat]!, face, c, -way * 0.6);
      ctx.restore();
      rush(ctx, 0, 0, 7.5, 40, 50, 0.04, cue.seed + seat, c.ink);
      ctx.restore();
      strip();
      ctx.lineWidth = 0.4;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
      ctx.restore();
    });
  }

  // ---------- One panel of a printed page ----------

  /** A moment as a picture of its own, for the page that comes out at the end. */
  panel(port: Port, paper: Paper, take: Take, cue: Cue, zoom: number): void {
    const { ctx, c } = this;
    const { what } = cue;
    const reel: Reel = { cues: [], length: 0, tickAt: () => what.tick, msAt: () => 0 };
    const figures = this.figures(take, reel, 0, Math.max(0, what.tick - (what.kind === 'out' ? 1 : 0)));
    const look = Math.floor(chance(5, cue.seed) * 4);
    const camera = { x: what.x * 0.92, y: what.y * 0.92 - 1, zoom, tilt: (chance(3, cue.seed) - 0.5) * 0.16 };
    this.within(port, camera, (half) => {
      if (look === 0) this.popArt(cue);
      else if (look === 1) {
        ctx.fillStyle = mix(this.colorOf(cue), c.paper, 0.45);
        ctx.fillRect(-60, -60, 120, 120);
        rush(ctx, what.x, what.y, 4.2, 40, 70, 0.04, cue.seed, c.white);
      } else {
        this.desk(half);
        this.page(paper, null, false, null, 1);
        for (const [seat, color] of this.trails.entries()) if (take.frames[0]?.[seat]) this.line(pathOf(take, seat), what.tick + 1, color, 0.5);
      }
      const big: Cue = { ...cue, big: 'burst', hold: 1000, word: cue.word };
      if (what.kind !== 'out') this.under(big, 200);
      for (const f of figures) {
        const hurt = f.seat === ('who' in what ? what.who : -1) || (what.kind === 'slam' && what.on.includes(f.seat));
        const face: Face = what.kind === 'out' && f.seat === what.who ? 'shock' : what.kind === 'block' ? (hurt ? 'smug' : f.seat === what.by ? 'dizzy' : 'calm') : hurt ? 'dizzy' : f.seat === what.by ? 'strain' : 'shock';
        smudge(ctx, { ...f, face, spin: f.spin && hurt ? 0.4 : 0 }, this.colors[f.seat]!, c, 0);
      }
      if (what.kind === 'slam' && what.ghost) this.thumb(what.x, what.y, what.by, 1, 1);
    });
  }

  /** One of them on their own, any size, with its feet at a place in pixels. */
  portrait(seat: number, x: number, y: number, size: number, face: Face, time = 0): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    smudge(ctx, { ...still(seat, 0, 0), face, z: face === 'smug' ? 0.01 : 0 }, this.colors[seat]!, this.c, time);
    ctx.restore();
  }
  get pencil(): Ink {
    return this.ctx;
  }
}

const paths = new WeakMap<Take, Map<number, { x: number; y: number; z: number; off?: boolean }[]>>();
/** Where somebody went, without what came after they were off. */
function pathOf(take: Take, seat: number): readonly { x: number; y: number; z: number; off?: boolean }[] {
  if (!paths.has(take)) paths.set(take, new Map());
  const known = paths.get(take)!;
  if (!known.has(seat)) known.set(seat, take.frames.map((all) => ({ x: all[seat]!.x, y: all[seat]!.y, z: all[seat]!.z, off: all[seat]!.state === 'off' })));
  return known.get(seat)!;
}

/** Everybody keeps an eye on whoever is closest. */
function facing(f: Fighter, all: readonly Fighter[], seat: number): { lookX: number; lookY: number } {
  let best: Fighter | null = null;
  for (const [i, g] of all.entries()) if (i !== seat && g.on && (!best || Math.hypot(g.x - f.x, g.y - f.y) < Math.hypot(best.x - f.x, best.y - f.y))) best = g;
  if (!best) return { lookX: 0, lookY: 0.3 };
  const far = Math.hypot(best.x - f.x, best.y - f.y) || 1;
  return { lookX: (best.x - f.x) / far, lookY: (best.y - f.y) / far };
}

function faceOf(seat: number, reel: Reel, ms: number, f: Frame, quick: number): Face {
  for (const { what, at, fatal } of reel.cues) {
    const into = ms - at;
    if (into < -420 || into > 1100) continue;
    const does = what.kind === 'block' ? what.who === seat : what.by === seat;
    const gets = (what.kind === 'slam' && what.on.includes(seat)) || (what.kind === 'hit' && what.who === seat) || (what.kind === 'block' && what.by === seat);
    if (into < 0 && gets) return 'panic';
    if (into >= 0 && does && what.kind !== 'close') return what.kind === 'slam' && !what.on.length ? 'flat' : fatal && into > 250 ? 'smug' : 'strain';
    if (into >= 0 && what.kind === 'close' && what.who === seat) return 'shock';
  }
  return f.braced ? 'strain' : quick > 0.08 || f.z > 0 ? 'keen' : 'calm';
}

/** Pushes in before a blow, and lets go after it. */
function lens(cue: Cue | null, into: number): Camera {
  if (!cue || cue.big === 'quiet') return { ...WHOLE };
  const most = cue.big === 'lines' ? 2 : cue.big === 'pop' ? 1.8 : cue.big === 'cutin' ? 1.35 : 1.6;
  const part = into < 0 ? ease((into + 420) / 420) : into < cue.hold + 120 ? 1 : 1 - ease((into - cue.hold - 120) / 520);
  const way = chance(4, cue.seed) < 0.5 ? -1 : 1;
  return { x: cue.what.x * part * 0.85, y: cue.what.y * part * 0.85, zoom: 1 + (most - 1) * part, tilt: way * 0.07 * part };
}
function shake(camera: Camera, live: readonly Cue[], ms: number): void {
  for (const cue of live) {
    const into = ms - cue.at;
    if (into < 0 || into > 260 || cue.what.kind === 'close' || cue.what.kind === 'out' || cue.big === 'quiet') continue;
    const much = (cue.big ? 0.5 : 0.14) * (1 - into / 260);
    const n = Math.floor(into / 34);
    camera.x += (chance(n, cue.seed) - 0.5) * much;
    camera.y += (chance(n, cue.seed + 2) - 0.5) * much;
  }
}
