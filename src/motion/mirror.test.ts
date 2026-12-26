import { describe, expect, it } from 'vitest';
import { Cast } from './cast.ts';
import { LOST_MS, Mirror, type FromCast } from './mirror.ts';
import { Rollback } from './rollback.ts';

/** Order-sensitive on purpose, so any mistake changes the result. */
interface Count {
  tick: number;
  n: number;
}
const step = (s: Count, inputs: readonly number[]): Count => ({ tick: s.tick + 1, n: inputs.reduce((n, i) => (n * 31 + i) % 1_000_003, (s.n * 7 + 1) % 1_000_003) });
const read = {
  state: (d: unknown) => (typeof (d as Count | null)?.n === 'number' ? (d as Count) : null),
  input: (d: unknown) => (typeof d === 'number' ? d : null),
};
const MS = 10;

/** A screen and a phone, `lag` apart, whose clock is `skew` behind the screen's. The phone knows both. */
class Pair {
  now = 0;
  origin = 0;
  held = false;
  sim = new Rollback<Count, number>({ tick: 0, n: 1 }, step, 30);
  cast: Cast<Count, number>;
  corrections: [Count, Count][] = [];
  mirror: Mirror<Count, number>;
  private wire: { due: number; go: () => void }[] = [];
  private numbers = 0;
  private seq = 0;
  lost: (m: FromCast) => boolean = () => false;
  constructor(readonly lag = 60, wrongly = step) {
    this.cast = new Cast(this.sim, (s) => s, (_, data) => {
      if (this.lost(data)) return;
      const text = JSON.stringify(data);
      this.later(() => this.mirror.hear(JSON.parse(text), this.now));
    });
    this.mirror = new Mirror(wrongly, read, MS, (was, is) => this.corrections.push([was, is]));
    this.cast.greet(0);
  }
  private later(go: () => void) {
    this.wire.push({ due: this.now + this.lag, go });
  }
  /** Something on the screen itself. */
  key(data: number) {
    this.cast.add({ tick: this.sim.tick, source: 'keys', seq: this.seq++, data });
  }
  press(data: number, source = 'phone-0') {
    const [number, at] = [this.numbers++, this.now];
    this.mirror.act(number, source, data, at);
    this.later(() => {
      const tick = Math.max(this.sim.oldest, Math.min(this.sim.tick, Math.floor((at - this.origin) / MS)));
      this.cast.add({ tick, source, seq: number, data });
      this.cast.heard(0, number);
    });
  }
  run(ms: number, each: (now: number) => void = () => undefined) {
    for (const end = this.now + ms; this.now < end; ) {
      this.now += MS;
      const due = this.wire.filter((w) => w.due <= this.now);
      this.wire = this.wire.filter((w) => w.due > this.now);
      for (const w of due) w.go();
      each(this.now);
      if (!this.held) this.sim.advance(Math.max(0, Math.floor((this.now - this.origin) / MS) + 1 - this.sim.tick));
      this.cast.frame([0], { now: this.now, origin: this.origin, held: this.held });
      this.mirror.goTo(this.now, this.now);
    }
  }
}

describe('a match on two devices', () => {
  it('has nothing to show before the first key', () => {
    const p = new Pair();
    expect(p.mirror.goTo(0, 0)).toBe(false);
    p.run(200);
    expect(p.mirror.ready).toBe(true);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('ends up the same on both, whoever does what', () => {
    const p = new Pair(70);
    p.run(200);
    p.run(3000, (now) => {
      if (now % 130 === 0) p.key(now % 11);
      if (now % 170 === 0) p.press(now % 7);
      if (now % 510 === 0) p.press(3);
    });
    p.run(300);
    expect(p.mirror.tick).toBe(p.sim.tick);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('shows what its own player does at once, and isn’t corrected when the screen agrees', () => {
    const p = new Pair(80);
    p.run(500);
    const before = p.mirror.state;
    p.press(9);
    p.mirror.goTo(p.now, p.now);
    p.run(MS);
    expect(p.mirror.state).not.toEqual(step(before, []));
    p.run(100);
    p.corrections = [];
    // The screen has it by now, and says so.
    p.run(200);
    expect(p.corrections.every(([was, is]) => was.n === is.n)).toBe(true);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('says what changed when somebody else did something earlier', () => {
    const p = new Pair(80);
    p.run(400);
    p.corrections = [];
    p.key(5);
    p.run(200);
    expect(p.corrections.some(([was, is]) => was.tick === is.tick && was.n !== is.n)).toBe(true);
  });

  it('comes back together after its arithmetic has drifted', () => {
    const p = new Pair(50, (s, i) => (s.tick === 100 ? { ...step(s, i), n: 5 } : step(s, i)));
    p.run(1050);
    expect(p.mirror.state.n).not.toBe(p.sim.state.n);
    p.run(1500);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('stands still while the lobby holds the screen, and goes on from the same tick', () => {
    const p = new Pair(40);
    p.run(500);
    p.held = true;
    p.run(2000);
    // It was a little ahead when it heard.
    expect(p.mirror.tick - p.sim.tick).toBeLessThanOrEqual(5);
    p.held = false;
    p.origin += 2000;
    p.run(500);
    expect(p.mirror.tick).toBe(p.sim.tick);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('stops guessing when the screen goes quiet', () => {
    const p = new Pair();
    p.run(500);
    p.lost = () => true;
    p.run(LOST_MS + 200);
    expect(p.mirror.isLost(p.now)).toBe(true);
    const { tick } = p.mirror;
    p.run(1000);
    expect(p.mirror.tick).toBe(tick);
    p.lost = () => false;
    p.run(1200);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('doesn’t keep a press that the screen turned down', () => {
    const p = new Pair(50);
    p.run(500);
    p.mirror.act(0, 'phone-0', 9, p.now);
    p.run(50);
    expect(p.mirror.state).not.toEqual(p.sim.state);
    p.cast.heard(0, 0);
    p.run(200);
    expect(p.mirror.state).toEqual(p.sim.state);
  });

  it('takes no nonsense, and gets over a state that can’t go on', () => {
    const p = new Pair();
    p.run(300);
    const good = { k: 'key', at: 1, origin: 0, on: true, tick: 3, state: { tick: 3, n: 1 }, inputs: [[3, 'a', 0, 1]], seen: -1 };
    for (const bad of [null, 5, {}, { ...good, k: 'x' }, { ...good, at: 'now' }, { ...good, tick: -1 }, { ...good, state: null }, { ...good, inputs: [[3, 'a', 0, 'x']] }, { ...good, inputs: 7 }, { ...good, seen: 0.5 }]) expect(p.mirror.hear(bad, p.now)).toBe(false);
    expect(p.mirror.state).toEqual(p.sim.state);

    const fragile = new Mirror<Count, number>(() => { throw new Error('no'); }, read, MS);
    expect(fragile.hear(good, 0)).toBe(true);
    expect(fragile.goTo(100, 0)).toBe(false);
    expect(fragile.ready).toBe(false);
  });
});
