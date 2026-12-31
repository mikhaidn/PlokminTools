/** Draws a floor of the tower. The rigger, the city and the dust are Topping Out's. Reads states, never changes them. */
import type { Fighter } from '../topping-out/fight.ts';
import type { Joints } from '../topping-out/rig.ts';
import { clamp, mix } from '../topping-out/rules.ts';
import type { Site } from '../topping-out/site.ts';
import { SiteView, type Frame } from '../topping-out/view.ts';
import { hookAt, LOOSE, planHere, riggerOf, SUMMIT, TARGET, type Climb, type Noise } from './climb.ts';
import { dropAt, DROPS, floodAt, HIGH, liftAt, nailsAt, popOut, SAW, sawAt, TILE, wayTo, wireAt, wireEnd, WIDE, type Box, type Loose, type Placed, type Way } from './plan.ts';

export interface ClimbFrame extends Pick<Frame, 'part' | 'ms' | 'boxes'> {
  from: Climb;
  to: Climb;
}
type P = readonly [x: number, y: number];

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** No smaller than this many pixels to a unit, or nobody can see their feet. The picture follows them instead. */
const LEAST = 2.15;
/** Concrete is painted this far down from its top. */
const CAP = 2;

export class TowerView extends SiteView {
  private now!: Climb;
  /** Of this floor. */
  private high = HIGH;
  protected override sink = 0.4;
  private part = 1;
  /** Ticks into the try, in between ticks too. */
  private t = 0;
  /** Where the last one came to rest, for each hat. */
  private readonly rests = new WeakMap<object, number | null>();
  /** Thumbs lie over the bottom of the picture, so there is more of it. */
  under = 0;
  /** Pixels at the right under the buttons. The floor moves out from under them as far as there is room. */
  aside = 0;

  drawClimb(f: ClimbFrame): void {
    this.now = f.to;
    this.high = planHere(f.to).high;
    this.part = f.part;
    this.t = f.to.phase === 'play' ? Math.max(0, f.to.t - 1 + f.part) : f.to.t;
    // A new try starts where it starts, not on the way there from the last one.
    const from = f.from.floor === f.to.floor && f.from.phase === f.to.phase ? f.from : f.to;
    this.draw({ from: from.fight, to: f.to.fight, part: f.part, ms: f.ms, tags: [], boxes: false });
    if (f.to.phase === 'play' || f.to.phase === 'dead') this.wayToHook();
    if (f.boxes) this.grid();
  }

  /** Whatever a noise leaves in the air. */
  heard(n: Noise): void {
    const { c } = this;
    const spray = (many: number, colors: readonly string[], speed: number, fall = 170) => {
      for (let i = 0; i < many; i++) {
        const a = Math.random() * 7;
        this.puff(n.x, n.y, Math.cos(a) * speed * Math.random(), Math.sin(a) * speed * Math.random() + speed * 0.4, 0.6 + Math.random() * 1.3, colors[i % colors.length]!, 420 + Math.random() * 300, fall);
      }
    };
    const ring = (power: number, color: string, life = 260) => this.flashes.push({ kind: 'ring', x: n.x, y: n.y, angle: 0, power, color, life, full: life });
    if (n.kind === 'dead') {
      this.shake = calm.matches ? 0 : 13;
      spray(26, [this.players[0]!, c.hat, c.denim, c.metal], 85);
      ring(0.8, this.players[0]!, 380);
      this.flashes.push({ kind: 'hit', x: n.x, y: n.y, angle: Math.PI / 2, power: 0.8, color: this.players[0]!, life: 300, full: 300 });
    } else if (n.kind === 'crash') {
      this.shake = calm.matches ? 0 : 7;
      spray(14, [c.dust, c['concrete-low'], c.metal], 60);
    } else if (n.kind === 'pop') this.shake = calm.matches ? 0 : 3;
    else if (n.kind === 'smash') {
      spray(12, [c.hat, this.players[0]!], 55);
      ring(0.5, c.hat);
    } else if (n.kind === 'glass') ring(0.3, c.hat);
    else if (n.kind === 'hook' || n.kind === 'shy' || n.kind === 'gate') ring(n.kind === 'hook' ? 0.8 : 0.5, c.warn, 340);
    else if (n.kind === 'loose') spray(3, [c.dust], 14, 40);
    else if (n.kind === 'top') spray(60, [c.hat, c.warn, this.players[0]!, this.players[1]!, this.players[2]!], 110, 60);
  }

  /** The whole floor if there is room for it, and otherwise as much as can be seen properly. */
  protected override look(f: Frame): void {
    const tall = Math.max(1, this.h - this.floor);
    const margin = 6;
    const high = HIGH + margin * 2 + this.under;
    const whole = Math.min(this.w / (WIDE + margin * 2), tall / high);
    const scale = Math.max(whole, Math.min(LEAST, tall / high));
    const [wide, deep] = [this.w / scale, tall / scale];
    const { x, y } = f.to.fighters[0]!;
    const [left, right] = [-margin + wide / 2, WIDE + margin - wide / 2];
    const spare = this.w / 2 - (WIDE / 2 + margin) * scale;
    const shift = clamp(this.aside - spare, 0, Math.max(0, spare)) / scale;
    const to = { x: left >= right ? WIDE / 2 + shift : clamp(x, left, right), y: deep >= this.high + margin * 2 + this.under ? this.high + margin - deep / 2 : clamp(y + (this.high > HIGH ? 22 : 10), -margin - this.under + deep / 2, this.high + margin - deep / 2) };
    // A new try is somewhere else at once: nobody waits for the picture.
    const k = this.now.phase === 'play' && this.now.t < 3 ? 1 : 1 - Math.exp(-f.ms / 110);
    this.cam = { x: mix(this.cam.x, to.x, k), y: mix(this.cam.y, to.y, k), wide };
    if (Math.abs(this.scale - scale) > 0.001) this.cam = { ...to, wide };
    this.scale = scale;
  }

  protected override cable(s: Fighter, j: Joints, site: Site): void {
    const hold = s.hook && this.now.grip !== null ? planHere(this.now).holds[this.now.grip] : undefined;
    if (!hold) return super.cable({ ...s, hook: 0 }, j, site);
    const hand = j.arms[0][1];
    this.limb([hand, [hold.x, hold.y - 3]], 0.6, this.c.ink);
    this.dot([hold.x, hold.y - 3], 1.5, this.c.warn);
  }

  // ---------- The floor ----------

  private box(x0: number, y0: number, x1: number, y1: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }

  protected override site(): void {
    const { ctx, c, now, t } = this;
    const plan = planHere(now);
    const since = (id: number) => (now.trips[id]! < 0 ? null : Math.max(0, t - now.trips[id]!));

    if (now.phase === 'top') return this.summit();
    this.skeleton(now.floor);
    for (const s of plan.things) if (s.k === 'saw') this.rail(s);
    const hook = hookAt(now, t);
    if (now.phase !== 'up') this.goal(hook.x, hook.y);
    for (const s of plan.things) if (s.k === 'drop') this.drop(s, plan.reach[s.id]!, since(s.id));

    for (const s of plan.rebar) this.rods((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, s.way, 1);
    for (const s of plan.things) if (s.k === 'pop') this.rods(s.x, s.y, s.way ?? 'up', popOut(s, since(s.id)));

    // All outlines first, so that what is joined looks joined.
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.2;
    for (const b of plan.solids) ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    for (const b of plan.solids) this.concrete(b);
    for (const top of plan.tops) if (!top.thin && !top.gate && !top.glass) this.cap(top.x0, top.x1, top.y);
    for (const h of plan.holds) this.stripes(h.x, h.y, h.side);
    plan.loose.forEach((b, i) => this.piece(b, i, now.gone[i]! < 0 ? null : t - now.gone[i]!));
    for (const top of plan.tops) if (top.thin && top.loose === null && top.lift === null) this.plank(top.x0, top.x1, top.y);
    plan.glass.forEach((b, i) => this.pane(b, now.smudged.includes(i), t));
    for (const b of plan.gates) this.shutter(b, now.opened < 0 ? 0 : clamp((t - now.opened) / 14));

    for (const s of plan.things) {
      if (s.k === 'lift') {
        const by = liftAt(s, t);
        this.lift(s.x - TILE / 2 + by.x, s.y + TILE / 2 + by.y, s.wide * TILE);
      } else if (s.k === 'saw') this.saw(s);
      else if (s.k === 'nailer') this.nailer(s, plan.reach[s.id]!);
      else if (s.k === 'wire') this.wire(s);
      else if (s.k === 'target' && !now.broken.includes(s.id)) [[1.12, c.ink], [1, c.hat], [0.74, this.players[0]!], [0.46, c.hat], [0.2, this.players[0]!]].forEach(([size, color]) => this.dot([s.x, s.y], TARGET * (size as number), color as string));
    }
    this.hats();
    if (plan.floor.flood) this.pour(floodAt(plan.floor, t));
  }

  /** The last beam, with a tree on it, as builders do when there is nothing left above them. */
  private summit(): void {
    const { ctx, c } = this;
    const { x, y } = SUMMIT;
    const [x0, x1] = [40, WIDE - 40];
    for (const at of [x0 + 14, x1 - 14]) this.box(at - 4, -200, at + 4, y - 9, c['steel-low']);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x0, y - 9, x1 - x0, 9);
    this.box(x0, y - 9, x1, y, c.steel);
    this.box(x0, y - 7, x1, y - 2, c['steel-low']);
    const foot = x + 34;
    this.box(foot - 1.6, y, foot + 1.6, y + 9, c.ink);
    this.box(foot - 0.9, y, foot + 0.9, y + 9, c['timber-low']);
    const sway = calm.matches ? 0 : Math.sin(performance.now() / 700) * 0.8;
    for (const [grow, color] of [[1.1, c.ink], [0, '#2f7d4f']] as const) {
      ctx.fillStyle = color;
      [[8, 15, 16], [18, 12, 14], [27, 9, 13]].forEach(([up, half, high], i) => {
        ctx.beginPath();
        ctx.moveTo(foot - half! - grow, y + up! - grow * 0.7);
        ctx.lineTo(foot + half! + grow, y + up! - grow * 0.7);
        ctx.lineTo(foot + sway * (i + 1) * 0.4, y + up! + high! + grow * 1.6);
        ctx.fill();
      });
    }
    [[-7, 11], [5, 13], [-3, 21], [6, 22], [0, 30], [-4, 31]].forEach(([dx, dy], i) => this.dot([foot + dx!, y + dy!], 1.1, this.players[i]!));
  }

  /** Steel that isn't there yet for anybody to stand on: columns, and the walls at either side. */
  private skeleton(floor: number): void {
    const { ctx, c } = this;
    ctx.globalAlpha = 0.2;
    for (let x = 36; x < WIDE; x += 56) {
      this.box(x, -60, x + 5, this.high + 60, c['steel-low']);
      this.box(x + 1.6, -60, x + 3.4, this.high + 60, c.steel);
    }
    for (let y = 0; y <= this.high; y += HIGH / 2) this.box(0, y - 2, WIDE, y + 2, c['steel-low']);
    ctx.globalAlpha = 1;
    for (const [x0, x1] of [[-300, 0], [WIDE, WIDE + 300]] as const) {
      this.box(x0, -200, x1, this.high + 200, c.ink);
      const edge = x1 === 0 ? -5 : WIDE;
      this.box(edge, -200, edge + 5, this.high + 200, c.steel);
      this.box(edge + 1.6, -200, edge + 3.4, this.high + 200, c['steel-low']);
    }
    ctx.save();
    ctx.translate(WIDE / 2, this.high * 0.5);
    ctx.scale(1, -1);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = c.ink;
    ctx.font = "84px 'Saira Stencil One', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(floor + 1), 0, 0);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  private concrete(b: Box): void {
    const { c } = this;
    this.box(b.x0, b.y0, b.x1, b.y1, c['concrete-low']);
    // Joints, where one slab was poured next to the other.
    this.ctx.globalAlpha = 0.28;
    for (let x = Math.ceil((b.x0 + 1) / 24) * 24; x < b.x1 - 1; x += 24) this.box(x - 0.25, b.y0, x + 0.25, b.y1, c.ink);
    for (let y = Math.ceil((b.y0 + 1) / 16) * 16; y < b.y1 - 1; y += 16) this.box(b.x0, y - 0.25, b.x1, y + 0.25, c.ink);
    this.ctx.globalAlpha = 1;
  }

  private cap(x0: number, x1: number, y: number): void {
    this.box(x0, y - CAP, x1, y, this.c.concrete);
    this.box(x0 - 0.3, y, x1 + 0.3, y + 0.6, this.c.ink);
  }

  /** Where hands can hold on, as on the slab. */
  private stripes(x: number, y: number, side: number): void {
    const { ctx, c } = this;
    const [x0, x1] = side < 0 ? [x, x + 9] : [x - 9, x];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y - 6, x1 - x0, 6);
    ctx.clip();
    this.box(x0, y - 6, x1, y, c.warn);
    for (let at = x0 - 8; at < x1 + 4; at += 4.4) this.limb([[at, y - 7.4], [at + 6.5, y + 1]], 1.6, c.ink);
    ctx.restore();
  }

  private plank(x0: number, x1: number, y: number): void {
    const { ctx, c } = this;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y - 2.6, x1 - x0, 2.6);
    this.box(x0, y - 2.6, x1, y, c['timber-low']);
    this.box(x0, y - 1.3, x1, y, c.timber);
    for (const x of [x0 + 2, x1 - 2]) this.box(x - 0.5, y - 2.6, x + 0.5, y, c.ink);
  }

  /** Shakes for as long as it holds, and then falls. */
  private piece(b: Loose, i: number, since: number | null): void {
    const { ctx, c } = this;
    const holds = b.fake ? LOOSE.fake : LOOSE.plank;
    const fell = since === null ? 0 : Math.max(0, since - holds);
    if (fell > 60) return;
    ctx.save();
    ctx.translate((b.x0 + b.x1) / 2, b.y1 - 0.1 * fell * fell);
    if (fell) ctx.rotate(fell * 0.03 * (i % 2 ? 1 : -1));
    else if (since !== null) ctx.translate(Math.sin(since * 2.6) * 0.5, 0);
    const half = TILE / 2;
    if (b.fake) {
      this.box(-half - 0.1, -b.deep - 0.6, half + 0.1, 0, c.ink);
      this.box(-half - 0.1, -b.deep + 0.6, half + 0.1, 0, c['concrete-low']);
      this.box(-half, -CAP, half, 0, c.concrete);
      this.box(-half, 0, half, 0.6, c.ink);
      // The one thing that gives it away.
      ctx.globalAlpha = 0.45;
      this.limb([[-1, -CAP], [0, -3.4], [-0.4, -4.8]], 0.25, c.ink);
    } else {
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(-half + 0.4, -2.6, TILE - 0.8, 2.6);
      this.box(-half + 0.4, -2.6, half - 0.4, 0, c['timber-low']);
      this.box(-half + 0.4, -1.3, half - 0.4, 0, c.timber);
      this.dot([i % 2 ? 2 : -2, -1.3], 0.5, c.ink);
    }
    ctx.restore();
  }

  /** Nothing to see, but for a glint now and then. Once touched, it needs cleaning. */
  private pane(b: Box, smudged: boolean, t: number): void {
    const { ctx, c } = this;
    const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    ctx.save();
    if (smudged) {
      ctx.globalAlpha = 0.34;
      this.box(b.x0, b.y0, b.x1, b.y1, c.hat);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = c.hat;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(b.x0 + 0.3, b.y0 + 0.3, TILE - 0.6, TILE - 0.6);
      this.dot([x, y - 0.6], 1.2, c.hat);
      for (let i = 0; i < 4; i++) this.limb([[x - 1.2 + i * 0.8, y], [x - 1.7 + i * 1.1, y + 2]], 0.6, c.hat);
    } else {
      const k = ((t + b.x0 * 0.7) % 170) / 22;
      if (k < 1 && !calm.matches) {
        ctx.beginPath();
        ctx.rect(b.x0, b.y0, TILE, TILE);
        ctx.clip();
        ctx.globalAlpha = 0.55 * Math.sin(k * Math.PI);
        const at = mix(b.x0 - TILE, b.x1, k);
        this.limb([[at, b.y0 - 1], [at + TILE, b.y1 + 1]], 1.1, c.hat);
      } else {
        ctx.globalAlpha = 0.12;
        this.limb([[b.x1 - 2.6, b.y1 - 0.8], [b.x1 - 0.8, b.y1 - 2.6]], 0.5, c.hat);
      }
    }
    ctx.restore();
  }

  private shutter(b: Box, open: number): void {
    const { ctx, c } = this;
    const low = mix(b.y0, b.y1 - 2, open);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x0 + 2, low, TILE - 4, b.y1 - low);
    this.box(b.x0 + 2, low, b.x1 - 2, b.y1, c.metal);
    for (let y = low + 2.4; y < b.y1; y += 2.4) this.box(b.x0 + 2, y, b.x1 - 2, y + 0.5, c.ink);
    this.box(b.x0 + 1.4, low, b.x1 - 1.4, low + 1.6, c.warn);
  }

  // ---------- What hurts ----------

  /** Three rods out of the ground, a wall or the ceiling. Before they come out there are only the holes. */
  private rods(x: number, y: number, way: Way, out: number): void {
    const { ctx, c } = this;
    const [dx, dy] = wayTo(way);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    const foot = -TILE / 2;
    for (const [side, long] of [[-2.6, 6.4], [0, 7.4], [2.6, 6]] as const) {
      if (out < 0.05) {
        this.limb([[foot - 0.2, side - 0.7], [foot - 0.2, side + 0.7]], 1.1, c.ink);
        continue;
      }
      const tip = foot + long * out;
      this.limb([[foot - 1, side], [tip, side]], 2.1, c.ink);
      this.limb([[foot - 1, side], [tip, side]], 1.1, c.steel);
      for (let at = foot + 1; at < tip - 0.8; at += 1.7) this.limb([[at, side - 0.5], [at + 0.5, side + 0.5]], 0.35, c.metal);
    }
    ctx.restore();
  }

  private rail(s: Placed<'saw'>): void {
    const { ctx, c } = this;
    ctx.globalAlpha = 0.6;
    if (s.round) {
      ctx.strokeStyle = c.rope;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.round * TILE, 0, 7);
      ctx.stroke();
    } else if (s.to) {
      const end: P = [s.x + s.to[0] * TILE, s.y - s.to[1] * TILE];
      this.limb([[s.x, s.y], end], 1, c.rope);
      this.dot([s.x, s.y], 1.3, c.rope);
      this.dot(end, 1.3, c.rope);
    }
    ctx.globalAlpha = 1;
  }

  private saw(s: Placed<'saw'>): void {
    const { ctx, c, t } = this;
    const { x, y } = sawAt(s, t);
    const r = s.r ?? SAW;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-t * 0.42);
    const blade = (size: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = (i * 2 * Math.PI) / 14;
        ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
        ctx.lineTo(Math.cos(a + 0.34) * size * 0.8, Math.sin(a + 0.34) * size * 0.8);
      }
      ctx.fill();
    };
    blade(r + 0.7, c.ink);
    blade(r - 0.1, c.metal);
    this.dot([0, 0], r * 0.42, c.ink);
    this.dot([0, 0], r * 0.32, c.warn);
    this.dot([r * 0.16, 0], 0.6, c.ink);
    ctx.restore();
  }

  private nailer(s: Placed<'nailer'>, reach: number): void {
    const { ctx, c, t } = this;
    const [dx, dy] = wayTo(s.way);
    for (const n of nailsAt(s, reach, t)) {
      this.limb([[n.x - dx * 4, n.y - dy * 4], [n.x + dx, n.y + dy]], 1.9, c.ink);
      this.limb([[n.x - dx * 4, n.y - dy * 4], [n.x + dx, n.y + dy]], 1, c.metal);
      this.dot([n.x - dx * 4, n.y - dy * 4], 1.1, c.ink);
    }
    const age = (((t - (s.phase ?? 0) * s.every) % s.every) + s.every) % s.every;
    const kick = age < 6 ? 1.4 * (1 - age / 6) : 0;
    ctx.save();
    ctx.translate(s.x - dx * kick, s.y - dy * kick);
    ctx.rotate(Math.atan2(dy, dx));
    this.box(-4.6, -3.6, 3.4, 3.6, c.ink);
    this.box(3, -1.6, 5, 1.6, c.ink);
    this.box(-3.8, -2.8, 2.6, 2.8, c.warn);
    // Red just before the next one.
    this.dot([-0.6, 0], 1.3, s.every - age < 16 ? '#ff2038' : c.ink);
    ctx.restore();
  }

  private wire(s: Placed<'wire'>): void {
    const { ctx, c, t } = this;
    const end = wireEnd(s);
    const live = wireAt(s, t);
    for (const p of [s, end]) {
      this.dot([p.x, p.y], 2.6, c.ink);
      this.dot([p.x, p.y], 1.7, live === 1 ? c.spark : c.metal);
    }
    const bolt = (wild: number, seed: number): P[] => {
      const steps = Math.ceil(Math.hypot(end.x - s.x, end.y - s.y) / 5);
      const tick = calm.matches ? 0 : Math.floor(t / 3);
      return Array.from({ length: steps + 1 }, (_, i): P => {
        const off = i && i < steps ? Math.sin((i * 7.3 + tick * 5.1 + seed) * 12.9) * wild : 0;
        const k = i / steps;
        const across = Math.abs(end.x - s.x) > Math.abs(end.y - s.y);
        return [mix(s.x, end.x, k) + (across ? 0 : off), mix(s.y, end.y, k) + (across ? off : 0)];
      });
    };
    if (live === 1) {
      this.limb(bolt(1.7, 1), 2.4, this.players[1]!);
      this.limb(bolt(1.7, 1), 1, c.hat);
      ctx.globalAlpha = 0.6;
      this.limb(bolt(3, 4), 0.5, c.spark);
      ctx.globalAlpha = 1;
    } else {
      this.limb([[s.x, s.y], [end.x, end.y]], 0.5, c.ink);
      if (live > 0 && Math.sin(t * 1.4) > 0) this.limb(bolt(1, 2), 0.6, c.spark);
    }
  }

  private drop(s: Placed<'drop'>, reach: number, since: number | null): void {
    const { ctx, c } = this;
    const at = dropAt(s, reach, since);
    if (!at || (s.hid && since === null)) return;
    const { w, h } = DROPS[s.what];
    const [x, y] = [at.x, at.y];
    if (!at.falling) this.limb([[x, y + h / 2], [x, this.high + 200]], 0.7, c.rope);
    const fill = (x0: number, y0: number, x1: number, y1: number, color: string) => this.box(x + x0, y + y0, x + x1, y + y1, color);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - w / 2, y - h / 2, w, h);
    if (s.what === 'loo') {
      fill(-w / 2, -h / 2, w / 2, h / 2, this.players[1]!);
      fill(-w / 2, h / 2 - 2.6, w / 2, h / 2, c.hat);
      fill(-3.6, -h / 2 + 1, 3.6, h / 2 - 4, c.denim);
      fill(-2.9, -h / 2 + 1.7, 2.9, h / 2 - 4.7, this.players[1]!);
      this.dot([x + 1.9, y - 1], 0.6, c.ink);
      for (const dy of [2.4, 3.6]) fill(-1.6, dy, 1.6, dy + 0.5, c.ink);
    } else if (s.what === 'beam') {
      fill(-w / 2, -h / 2, w / 2, h / 2, c.steel);
      fill(-w / 2, -h / 2 + 1.3, w / 2, h / 2 - 1.3, c['steel-low']);
    } else {
      fill(-w / 2, -h / 2, w / 2, h / 2, c.metal);
      fill(-w / 2, h / 2 - 2, w / 2, h / 2, this.players[3]!);
      fill(-1.4, 0.4, 0, h / 2 - 1, this.players[3]!);
    }
  }

  private lift(x: number, y: number, wide: number): void {
    const { ctx, c } = this;
    this.limb([[x + 3, y], [x + wide / 2, y + 14]], 0.45, c.rope);
    this.limb([[x + wide - 3, y], [x + wide / 2, y + 14]], 0.45, c.rope);
    this.limb([[x + wide / 2, y + 14], [x + wide / 2, this.high + 200]], 0.5, c.rope);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y - 3.4, wide, 3.4);
    this.box(x, y - 3.4, x + wide, y, c.warn);
    this.box(x, y - 1.1, x + wide, y, c.metal);
    for (let at = 2.4; at < wide - 2; at += 5) this.limb([[x + at, y - 2.9], [x + at + 1.6, y - 1.6]], 1, c.ink);
  }

  private pour(y: number): void {
    const { ctx, c, t } = this;
    if (y < -7) return;
    for (const [up, color] of [[1.2, c.ink], [0, c.concrete], [-2.4, c['concrete-low']]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -200);
      for (let x = 0; x <= WIDE; x += 8) ctx.lineTo(x, y + up + (calm.matches ? 0 : Math.sin(x * 0.09 + t * 0.07) * 1.1 + Math.sin(x * 0.21 - t * 0.05) * 0.6));
      ctx.lineTo(WIDE, -200);
      ctx.fill();
    }
  }

  // ---------- Where to go, and who didn't get there ----------

  private goal(x: number, y: number): void {
    const { ctx, c, t } = this;
    const beat = calm.matches ? 0.5 : 0.5 + 0.5 * Math.sin(t / 11);
    ctx.globalAlpha = 0.16 + 0.14 * beat;
    this.dot([x, y], 10 + beat * 1.5, c.spark);
    ctx.globalAlpha = 1;
    this.limb([[x, y + 7], [x, this.high + 200]], 0.9, c.ink);
    this.box(x - 2.9, y + 3, x + 2.9, y + 8, c.ink);
    this.box(x - 2.2, y + 3.7, x + 2.2, y + 7.3, c.warn);
    for (const [wide, color] of [[3.2, c.ink], [1.8, c.metal]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(x, y + 3);
      ctx.lineTo(x, y + 1);
      ctx.arc(x, y - 2.2, 3.1, Math.PI / 2, -Math.PI * 0.95, true);
      ctx.stroke();
    }
  }

  /** Every accident leaves a hat behind. */
  private hats(): void {
    const { now } = this;
    const { tops } = planHere(now);
    now.hats.forEach((hat, i) => {
      if (!this.rests.has(hat)) this.rests.set(hat, tops.filter((q) => q.loose === null && q.lift === null && !q.gate && q.y <= hat.y + 6 && hat.x >= q.x0 - 1 && hat.x <= q.x1 + 1).reduce<number | null>((a, q) => Math.max(a ?? -99, q.y), null));
      const rest = this.rests.get(hat)!;
      let [x, y, turn] = [hat.x, rest ?? -99, ((i * 37) % 30) - 15];
      if (now.phase === 'dead' && i === now.hats.length - 1) {
        const k = now.clock + this.part;
        y = Math.max(rest ?? -99, hat.y + 14 + 2.4 * k - 0.13 * k * k);
        turn = y > (rest ?? -99) ? k * 14 : turn;
      }
      if (y > -20) this.hat(x, y, turn);
    });
    this.ctx.globalAlpha = 1;
  }

  private hat(x: number, y: number, turn: number): void {
    const { ctx, c } = this;
    ctx.save();
    ctx.translate(x, y + 0.4);
    ctx.rotate((turn * Math.PI) / 180);
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI);
    ctx.lineTo(3.8, 0);
    ctx.closePath();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = c.hat;
    ctx.fill();
    this.box(-0.6, 0.2, 0.6, 2.5, this.players[0]!);
    ctx.restore();
  }

  /** Where something is on the page, in pixels. */
  private onPage(x: number, y: number): P {
    return [this.w / 2 + (x - this.cam.x) * this.scale, (this.h - this.floor) / 2 - (y - this.cam.y) * this.scale];
  }

  /** An arrow at the edge of the picture, while the hook is past it. */
  private wayToHook(): void {
    const { ctx, c } = this;
    const hook = hookAt(this.now, this.t);
    const [x, y] = this.onPage(hook.x, hook.y);
    const [px, py] = [clamp(x, 24, this.w - 24), clamp(y, 56, this.h - this.floor - 24)];
    if (Math.hypot(x - px, y - py) < 14) return;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(y - py, x - px));
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-8, 11);
    ctx.closePath();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = c.warn;
    ctx.fill();
    ctx.restore();
  }

  /** For whoever builds floors: the letters of the map. */
  private grid(): void {
    const { ctx } = this;
    const at = (x: number, y: number) => this.onPage(x, y);
    ctx.save();
    ctx.strokeStyle = 'rgb(255 32 56 / 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= WIDE; x += TILE) [at(x, 0), at(x, this.high)].forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    for (let y = 0; y <= this.high; y += TILE) [at(0, y), at(WIDE, y)].forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    ctx.stroke();
    const f = riggerOf(this.now);
    ctx.fillStyle = '#ff2038';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`${Math.floor(f.x / TILE)}, ${this.high / TILE - 1 - Math.floor(f.y / TILE)}  t ${this.now.t}`, 60, 20);
    ctx.restore();
  }
}
