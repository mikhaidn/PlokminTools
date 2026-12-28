/** Beside the wood while somebody practises: their own camera picture with what the game sees in it, and the three things a throw is made of. */
import type { Eyes } from '../../src/camera/eyes.ts';
import { CLOSED, OPEN } from '../../src/camera/fingers.ts';
import { NEAR, type Grab } from '../../src/camera/grab.ts';
import type { Spot } from '../../src/camera/swipe.ts';
import { h } from '../../src/shared/dom.ts';
import { adviceFor, aimText, grabText, LEAN, offText, STEADY, stepOf, type Live, type Thrown } from './coach.ts';

/** How much of the picture is shown around somebody, in upper bodies, and how much of that is above the shoulders. */
const [WIDE, HIGH, ABOVE] = [3.6, 2.5, 0.85];
const PIXELS = 520;
/** How long the line of the hand's speed is, and how much of the time a hand leaves its trail. */
const TRACE_MS = 3000;
const TRAIL_MS = 350;
/** Fingers from a fist to stretched out all the way. */
const [CURLED, FLAT] = [0.7, 2];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const percent = (v: number) => `${Math.round(100 * clamp(v))}%`;

export interface Seen {
  eyes: Eyes;
  grab: Grab;
  offers: readonly Spot[];
  throws: readonly Thrown[];
  /** Whether they can throw now. */
  can: boolean;
}

export class Coach {
  readonly el: HTMLElement;
  private readonly picture = h('canvas', { className: 'coach-eye', width: PIXELS, height: Math.round((PIXELS * HIGH) / WIDE), role: 'img', ariaLabel: 'You, as the camera sees you' });
  private readonly speeds = h('canvas', { className: 'coach-speed', width: PIXELS, height: 90, role: 'img', ariaLabel: 'How fast your hand has been' });
  private readonly says = { grab: h('span'), aim: h('span'), throw: h('span') };
  private readonly fingers = h('i');
  private readonly lean = h('i');
  private readonly steps: Record<'grab' | 'aim' | 'throw', HTMLElement>;
  private readonly advice = h('p', { className: 'coach-advice', role: 'status' });
  private trace: { at: number; speed: number; spot: Spot | null }[] = [];
  private flungAt = -Infinity;

  constructor(seat: number) {
    const meter = (kind: string, dot: HTMLElement, from: number, to: number) => {
      const zone = h('b');
      Object.assign(zone.style, { left: percent(from), width: percent(to - from) });
      return h('div', { className: `coach-meter is-${kind}`, ariaHidden: 'true' }, zone, dot);
    };
    const at = (stretch: number) => (stretch - CURLED) / (FLAT - CURLED);
    const step = (name: string, say: HTMLElement, more: HTMLElement) => h('li', {}, h('strong', {}, name), say, more);
    this.steps = {
      grab: step('Grab', this.says.grab, meter('fingers', this.fingers, 0, at(CLOSED))),
      aim: step('Aim', this.says.aim, meter('lean', this.lean, 0.5 - STEADY / LEAN / 2, 0.5 + STEADY / LEAN / 2)),
      throw: step('Throw', this.says.throw, this.speeds),
    };
    this.el = h('aside', { className: 'coach', dataset: { player: String(seat + 1) }, ariaLabel: 'What the camera sees' }, this.picture, h('ol', {}, ...Object.values(this.steps)), this.advice);
  }

  /** With every picture that has been looked at. */
  see(at: number, { grab, offers, eyes, throws, can }: Seen): void {
    const { spots, speeds, stretches, home, measure } = grab.now;
    // The hand that has a disc, or the one that is closest to one.
    const far = spots.map((s) => (s ? Math.min(...offers.map((o) => Math.hypot(o.x - s.x, o.y - s.y)), 9) : 99));
    const hand = grab.held?.hand ?? (far[0]! < far[1]! ? 0 : 1);
    const live: Live = { holds: grab.held !== null, near: grab.nearing !== null, stretch: stretches[hand]!, lean: grab.lean, locked: grab.locked };
    this.trace = [...this.trace.filter((t) => at - t.at < TRACE_MS), { at, speed: speeds[hand]!, spot: spots[hand]! }];

    const step = can ? stepOf(live) : null;
    for (const [name, el] of Object.entries(this.steps)) el.classList.toggle('is-now', name === step);
    this.says.grab.textContent = can ? grabText(live) : 'Wait for the next disc';
    this.says.aim.textContent = aimText(live);
    const last = throws.at(-1);
    this.says.throw.textContent = last ? `Last one: ${percent(last.power)} strength, ${Math.round(last.far)} m. ${offText(last.off)}` : 'Your hand has to cross the dotted line';
    this.fingers.hidden = live.stretch === null;
    if (live.stretch !== null) this.fingers.style.left = percent((live.stretch - CURLED) / (FLAT - CURLED));
    this.fingers.dataset.open = String(live.stretch !== null && live.stretch > OPEN);
    this.lean.style.left = percent(0.5 + live.lean / LEAN / 2);
    this.advice.textContent = adviceFor(throws);
    if (measure) this.look(at, eyes, grab, offers, measure, home, live, hand);
    this.speed(at, grab);
  }

  flung(at: number): void {
    this.flungAt = at;
  }

  private look(at: number, eyes: Eyes, grab: Grab, offers: readonly Spot[], body: { x: number; y: number; size: number }, home: number | null, live: Live, hand: number): void {
    const { width: w, height: high } = this.picture;
    const c = this.picture.getContext('2d')!;
    const css = getComputedStyle(this.el);
    const paint = (name: string) => css.getPropertyValue(`--coach-${name}`).trim();
    const k = w / (WIDE * body.size);
    // Nothing below the picture, unless somebody is too close to fit.
    const [left, top] = [body.x - (WIDE * body.size) / 2, Math.max(0, Math.min(body.y - ABOVE * body.size, 1 - HIGH * body.size))];
    const x = (v: number) => (v - left) * k;
    const y = (v: number) => (v - top) * k;
    const on = (s: Spot): [number, number] => [x(body.x + s.x * body.size), y(body.y - s.y * body.size)];
    c.fillStyle = paint('dark');
    c.fillRect(0, 0, w, high);
    // In a mirror, like everything else here. The camera's own picture isn't.
    c.save();
    c.translate(w, 0);
    c.scale(-1, 1);
    const all = eyes.width;
    c.drawImage(eyes.picture, w - x(all), y(0), all * k, k);
    c.restore();
    c.fillStyle = paint('shade');
    c.fillRect(0, 0, w, high);
    c.lineWidth = 3;

    if (home !== null) {
      // Where they stand, and how far they may sway.
      c.fillStyle = paint('home');
      c.fillRect(x(home - STEADY * body.size), 0, 2 * STEADY * body.size * k, high);
      const now = x(grab.now.middle ?? home);
      c.fillStyle = live.locked ? paint('locked') : paint('line');
      c.beginPath();
      for (const [dx, dy] of [[-13, 0], [13, 0], [0, -22]] as const) c.lineTo(now + dx, high + dy);
      c.fill();
      c.fillRect(now - 1.5, high * 0.42, 3, high);
    }
    for (const [n, o] of offers.entries()) {
      c.beginPath();
      c.arc(...on(o), NEAR * grab.reach * body.size * k, 0, 7);
      c.setLineDash(grab.nearing?.what === n ? [] : [9, 9]);
      c.strokeStyle = grab.nearing?.what === n ? paint('good') : paint('line');
      c.stroke();
    }
    c.setLineDash([]);
    const trail = this.trace.filter((t) => at - t.at < TRAIL_MS && t.spot);
    trail.slice(1).forEach((t, i) => {
      c.beginPath();
      c.moveTo(...on(trail[i]!.spot!));
      c.lineTo(...on(t.spot!));
      c.lineWidth = 9;
      c.strokeStyle = t.speed > grab.least ? paint('good') : paint('line');
      c.stroke();
    });
    grab.now.spots.forEach((s, side) => {
      if (!s) return;
      const mine = side === hand;
      c.beginPath();
      c.arc(...on(s), mine ? 15 : 9, 0, 7);
      c.fillStyle = mine && (live.holds || (live.stretch !== null && live.stretch < CLOSED)) ? paint('good') : paint('line');
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = paint('dark');
      c.stroke();
    });
  }

  private speed(at: number, grab: Grab): void {
    const { width: w, height: high } = this.speeds;
    const c = this.speeds.getContext('2d')!;
    const css = getComputedStyle(this.el);
    const paint = (name: string) => css.getPropertyValue(`--coach-${name}`).trim();
    const top = 2 * grab.usual;
    const y = (speed: number) => high - 4 - (high - 8) * clamp(speed / top);
    const x = (t: number) => w * (1 - (at - t) / TRACE_MS);
    c.clearRect(0, 0, w, high);
    c.lineWidth = 3;
    c.setLineDash([9, 9]);
    c.strokeStyle = paint('line');
    c.beginPath();
    c.moveTo(0, y(grab.least));
    c.lineTo(w, y(grab.least));
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.strokeStyle = paint('good');
    c.beginPath();
    for (const t of this.trace) c.lineTo(x(t.at), y(t.speed));
    c.stroke();
    if (at - this.flungAt > TRACE_MS) return;
    c.fillStyle = paint('locked');
    c.beginPath();
    c.arc(x(this.flungAt), y(Math.max(0, ...this.trace.filter((t) => Math.abs(t.at - this.flungAt) < 120).map((t) => t.speed))), 9, 0, 7);
    c.fill();
  }
}
