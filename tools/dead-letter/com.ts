/**
 * A computer at the table. It goes by what a person in its seat would: what it was shown, what the
 * planchette does, and a vague feeling for whose hand is heavy. A fake lies about what it was shown.
 */
import { between as from, Pause, pickOne, slip, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { FEEL, length, letterSpot, nearest, pull, type Finger, type Spot } from './board.ts';
import { around, fingerOf, isFake, LETTERS, type Claim, type State, type Vote } from './game.ts';
import type { FromPhone } from './wire.ts';

/** How well it reads a hand, and how blurred that is. */
const EYES: Record<Skill, { sharp: number; blur: number }> = { easy: { sharp: 0.5, blur: 1 }, normal: { sharp: 1, blur: 0.8 }, hard: { sharp: 1.6, blur: 0.6 } };
/** A good fake waits for the others to lean its way, and pulls no harder than it has to. */
const NERVES: Record<Skill, { late: readonly [number, number]; hard: readonly [number, number] }> = {
  easy: { late: [0.3, 0.8], hard: [0.7, 1] },
  normal: { late: [0.4, 1.6], hard: [0.65, 1] },
  hard: { late: [0.8, 1.9], hard: [0.6, 0.85] },
};
/** How often somebody who wasn't shown a letter thinks they can guess it, once there is something to go by. */
const GUESSES = 0.35;
const TELL_MS = 60;

/** What one computer does about one letter. */
interface Plan {
  turn: number;
  /** The letter it wants, by its place on the board, or null to go along. */
  to: number | null;
  /** When it starts, in ms after the letter did. */
  start: number;
  hard: number;
  wobble: number;
  /** When it thinks of making somebody let go, if the letter goes somewhere else. */
  call: number;
}

export class Sitter {
  private plan: Plan | null = null;
  private trail: Spot = { x: 0, y: 0 };
  private last = 0;
  private told = -Infinity;
  private heavy = new Map<Seat, number>();
  private round = -1;
  private readonly pause = new Pause();

  constructor(private readonly skill: Skill, private readonly roll: Roll = Math.random) {}

  /** What it says now, looking at the game as it is. */
  think(s: State, me: Seat): FromPhone[] {
    const w = s.word;
    if (!w || !w.circle.includes(me)) return [];
    if (s.round !== this.round) {
      this.round = s.round;
      this.heavy = new Map(w.circle.filter((seat) => seat !== me).map((seat) => [seat, 0]));
    }
    const dt = Math.min(0.1, Math.max(0, (s.now - this.last) / 1000));
    this.last = s.now;
    const age = s.now - s.since;

    if (s.phase === 'touch') {
      const ready = this.pause.over(`touch ${s.turn}`, s.now, () => from(this.roll, 1200, 3400)) || fingerOf(s, me) !== null;
      return ready ? this.put(s, s.glide.at) : [];
    }
    if (s.phase === 'slide') {
      if (this.plan?.turn !== s.turn) {
        this.plan = this.decide(s, me);
        this.trail = { x: 0, y: 0 };
      }
      this.feel(s, me, dt);
      const ease = Math.min(1, dt / 0.35);
      this.trail = { x: this.trail.x + (s.glide.at.x - this.trail.x) * ease, y: this.trail.y + (s.glide.at.y - this.trail.y) * ease };
      return [...this.put(s, this.finger(s, age)), ...this.callOut(s, me, age)];
    }
    if (s.phase === 'accuse') {
      const said: FromPhone[] = [];
      if (this.pause.over(`claim ${s.turn}`, s.now, () => from(this.roll, 600, 3500))) said.push({ k: 'claim', claim: this.claim(s, me) });
      // It waits for people to think, and doesn't vote before it has said something.
      if (s.claims[me] && s.votes[me] === undefined && age > 4500 + me * 700) said.push({ k: 'vote', turn: s.turn, on: this.vote(s, me) });
      return said;
    }
    return [];
  }

  private put(s: State, at: Finger): FromPhone[] {
    if (s.now - this.told < TELL_MS) return [];
    this.told = s.now;
    return at ? [{ k: 'finger', n: Math.round(s.now), x: at.x, y: at.y }] : [];
  }

  private decide(s: State, me: Seat): Plan {
    const w = s.word!;
    const slot = w.got.length;
    const fake = isFake(s, me);
    const shown = w.shown[w.circle.indexOf(me)]![slot]!;
    const [late, hard] = fake && slot === w.weak ? [NERVES[this.skill].late, NERVES[this.skill].hard] : shown ? [[0.3, 1.1] as const, [0.6, 1] as const] : [[0.5, 1.4] as const, [0.3, 0.75] as const];
    // Anybody can see that it's either of the two by then, and not which.
    const guess = slot >= 1 && this.roll() < GUESSES * Math.min(1, slot / 2) ? (this.roll() < 0.5 ? w.truth : w.lie)[slot]! : null;
    // Now and then a fake plays dumb where it doesn't matter.
    const wanted = fake ? (slot === w.weak ? w.lie[slot]! : this.roll() < 0.3 ? null : w.truth[slot]!) : shown ? w.truth[slot]! : guess;
    return { turn: s.turn, to: wanted === null ? null : w.letters.indexOf(wanted), start: from(this.roll, ...late) * 1000, hard: from(this.roll, ...hard), wobble: this.roll() * 6, call: from(this.roll, 1800, 5000) };
  }

  /** Ahead of the planchette on the way to where it wants it, or along with it. */
  private finger(s: State, age: number): Spot {
    const plan = this.plan!;
    const { at } = s.glide;
    if (age < plan.start) return at;
    const aim = plan.to === null ? null : letterSpot(plan.to, LETTERS);
    const way = aim ? { x: aim.x - at.x, y: aim.y - at.y } : { x: at.x - this.trail.x, y: at.y - this.trail.y };
    const far = length(way);
    if (far < 0.03) return at;
    const ahead = FEEL.ride + plan.hard * (FEEL.reach - FEEL.ride);
    const by = aim ? Math.min(far, ahead) : ahead;
    const turn = Math.sin(age / 500 + plan.wobble) * 0.16;
    const [x, y] = [way.x / far, way.y / far];
    return { x: at.x + (x * Math.cos(turn) - y * Math.sin(turn)) * by, y: at.y + (x * Math.sin(turn) + y * Math.cos(turn)) * by };
  }

  /** Whoever knows the letter notices a hand that pulls the other way, more or less. */
  private feel(s: State, me: Seat, dt: number): void {
    const { to } = this.plan!;
    if (to === null || !this.knows(s, me)) return;
    const { at } = s.glide;
    const aim = letterSpot(to, LETTERS);
    const away = { x: aim.x - at.x, y: aim.y - at.y };
    const far = length(away) || 1;
    const { sharp, blur } = EYES[this.skill];
    for (const seat of around(s)) {
      if (seat === me) continue;
      const p = pull(fingerOf(s, seat), at);
      const aside = Math.abs(p.x * away.y - p.y * away.x) / far;
      this.heavy.set(seat, (this.heavy.get(seat) ?? 0) + aside * sharp * dt + slip(this.roll, blur * 0.5) * Math.sqrt(dt));
    }
  }
  private knows(s: State, me: Seat): boolean {
    const w = s.word!;
    return !isFake(s, me) && w.shown[w.circle.indexOf(me)]![w.got.length]!;
  }

  private heaviest(s: State): Seat | undefined {
    return around(s).filter((seat) => this.heavy.has(seat)).toSorted((a, b) => this.heavy.get(b)! - this.heavy.get(a)!)[0];
  }
  private callOut(s: State, me: Seat, age: number): FromPhone[] {
    const plan = this.plan!;
    const sure = this.knows(s, me) || (isFake(s, me) && s.word!.got.length === s.word!.weak);
    if (!sure || plan.to === null || !s.calls[me] || age < plan.call || s.off || length(s.glide.at) < 0.4 || nearest(s.glide.at, LETTERS) === plan.to) return [];
    // One try for each letter.
    plan.call = Infinity;
    const on = isFake(s, me) ? pickOne(this.roll, around(s).filter((seat) => seat !== me && !isFake(s, seat))) : this.heaviest(s);
    return on === undefined || this.roll() < 0.35 ? [] : [{ k: 'call', on }];
  }

  private claim(s: State, me: Seat): Claim {
    const w = s.word!;
    const wrong = [...w.got].findIndex((c, i) => c !== w.truth[i]);
    const shown = w.shown[w.circle.indexOf(me)]!;
    if (isFake(s, me)) {
      const roll = this.roll();
      // It stands by its letter, or had nothing to do with it, or is as shocked as anybody.
      if (wrong >= 0) return roll < 0.45 ? { slot: wrong, right: true } : roll < 0.75 ? { slot: null, right: true } : { slot: this.other(w.got.length, wrong), right: true };
      return roll < 0.5 ? { slot: this.other(w.got.length, -1), right: true } : { slot: null, right: true };
    }
    if (wrong >= 0 && shown[wrong]) return { slot: wrong, right: false };
    const known = shown.flatMap((v, i) => (v ? [i] : []));
    const slot = pickOne(this.roll, known);
    return slot === undefined ? { slot: null, right: true } : { slot, right: w.got[slot] === w.truth[slot] };
  }
  private other(length: number, not: number): number {
    return pickOne(this.roll, Array.from({ length }, (_, i) => i).filter((i) => i !== not))!;
  }

  /** What it felt, and who contradicts whom. */
  private vote(s: State, me: Seat): Vote {
    const w = s.word!;
    const mine = w.shown[w.circle.indexOf(me)]!;
    const others = w.circle.filter((seat) => seat !== me);
    if (isFake(s, me)) {
      const blamed = others.filter((seat) => s.claims[seat]?.right === false);
      return pickOne(this.roll, blamed.length && this.roll() < 0.6 ? blamed : others)!;
    }
    const doubt = (seat: Seat): number => {
      const claim = s.claims[seat];
      let sum = (this.heavy.get(seat) ?? 0) + slip(this.roll, EYES[this.skill].blur * 0.5);
      if (!claim || claim.slot === null) return sum;
      const truth = w.got[claim.slot] === w.truth[claim.slot];
      // It knows better, so this one is lying.
      if (mine[claim.slot] && claim.right !== truth) sum += 3;
      const against = Object.entries(s.claims).some(([who, c]) => Number(who) !== seat && c.slot === claim.slot && c.right !== claim.right);
      return sum + (against ? 0.9 : 0);
    };
    const sure = others.map((seat) => ({ seat, doubt: doubt(seat) })).toSorted((a, b) => b.doubt - a.doubt)[0]!;
    const quiet = Object.values(s.claims).every((c) => c.right);
    return sure.doubt < 0.6 && quiet && s.round > 0 && this.roll() < 0.6 ? null : sure.seat;
  }
}

/** In the lobby each of them is one more phone. */
export const comSitter = (now: () => State, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  const sitter = new Sitter(skill, roll);
  return () => {
    const me = seat();
    if (me !== null) for (const msg of sitter.think(now(), me)) out.tell(msg);
  };
};
