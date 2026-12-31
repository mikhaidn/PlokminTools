/** For tests: a fight to poke at. */
import { expect } from 'vitest';
import { initialFight, stepFight, type Fight, type Fighter } from './fight.ts';
import { bit, REST, type Button, type Input, type Kind, type Pad, type Player } from './rules.ts';

export const pad = (x = 0, y = 0, ...buttons: Button[]): Pad => ({ ...REST, x, y, b: buttons.reduce((b, name) => b | bit(name), 0) });

/** A fight to poke at: hold a pad for some ticks, or put somebody somewhere. */
export class Ring {
  s: Fight;
  constructor(kinds: readonly Kind[] = ['rigger', 'sandbag']) {
    this.s = stepFight(initialFight(), [{ k: 'start', kinds }]);
    while (this.s.phase === 'ready') this.step();
  }
  get me(): Fighter {
    return this.s.fighters[0]!;
  }
  get foe(): Fighter {
    return this.s.fighters[1]!;
  }
  step(...inputs: Input[]): this {
    this.s = stepFight(this.s, inputs);
    return this;
  }
  hold(p: Pad, ticks = 1, player: Player = 0): this {
    this.step({ k: 'pad', player, pad: p });
    for (let i = 1; i < ticks; i++) this.step();
    return this;
  }
  tap(...buttons: Button[]): this {
    return this.hold(pad(0, 0, ...buttons), 2).hold(REST);
  }
  put(player: Player, change: Partial<Fighter>): this {
    this.s = { ...this.s, fighters: this.s.fighters.map((f, p) => (p === player ? { ...f, ...change } : f)) };
    return this;
  }
  /** Until it is so, or a few seconds have gone by. */
  until(so: (r: Ring) => boolean, ticks = 400): this {
    for (let i = 0; i < ticks && !so(this); i++) this.step();
    expect(so(this)).toBe(true);
    return this;
  }
}
