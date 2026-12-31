import { describe, expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { dice, seated } from '../../src/motion/com-testing.ts';
import { comRigger } from './com.ts';
import { initialFight, stepFight, type Fight } from './fight.ts';
import { MS_PER_TICK, TICKS_PER_SECOND, type FighterKind, type Input } from './rules.ts';
import { STAGE_IDS, type StageId } from './site.ts';
import { readFromPhone } from './wire.ts';

/** One stock each. Stops when somebody has won, or never. */
function fight(skills: readonly Skill[], stage: StageId, seed: number, seen: (s: Fight) => void = () => undefined, kinds: readonly FighterKind[] = ['rigger']): Fight {
  let s = initialFight();
  const inputs: Input[] = [{ k: 'start', kinds: skills.map((_, p) => kinds[p % kinds.length]!), stage, stocks: 1 }];
  const hands = skills.map((skill, player) =>
    seated(comRigger(() => ({ fight: s, playerOf: (seat) => seat }), dice(seed + player)), player, skill, {
      tell: (data) => {
        // It says what a phone could have said.
        const msg = readFromPhone(data);
        if (msg?.k !== 'pad') throw new Error('That is no controller');
        inputs.push({ k: 'pad', player, pad: msg.pad });
      },
    }),
  );
  for (let tick = 0; s.phase !== 'over' && tick < 240 * TICKS_PER_SECOND; tick++) {
    for (const think of hands) think(tick * MS_PER_TICK);
    s = stepFight(s, inputs.splice(0));
    seen(s);
  }
  return s;
}

describe('a computer player on the slab', () => {
  it('fights until somebody wins, on every stage and with everybody', () => {
    for (const stage of STAGE_IDS) {
      for (const n of [2, 4, 8]) {
        const s = fight(Array.from({ length: n }, () => 'normal' as const), stage, n);
        expect(s.winner).not.toBeNull();
        expect(s.tick / TICKS_PER_SECOND).toBeLessThan(150);
      }
    }
  });
  it('doesn’t fall off by itself', () => {
    for (let seed = 0; seed < 8; seed++) {
      let before: Fight | null = null;
      fight(['normal', 'normal', 'normal'], 'lifts', seed * 10, (s) => {
        s.fighters.forEach((f, p) => f.act === 'out' && before!.fighters[p]!.act !== 'out' && expect(before!.fighters[p]!.damage).toBeGreaterThan(0));
        before = s;
      });
    }
  });
  it('knows its way back as the Glazier too, and uses the mirror', () => {
    const used = new Set<string>();
    for (let seed = 0; seed < 8; seed++) {
      let before: Fight | null = null;
      const s = fight(['normal', 'normal', 'hard'], 'slab', seed * 10, (now) => {
        now.fighters.forEach((f, p) => {
          if (f.move) used.add(f.move);
          if (f.act === 'out' && before!.fighters[p]!.act !== 'out') expect(before!.fighters[p]!.damage).toBeGreaterThan(0);
        });
        before = now;
      }, ['glazier']);
      expect(s.winner).not.toBeNull();
    }
    expect([...used]).toEqual(expect.arrayContaining(['shine', 'laser', 'torch', 'airDown']));
  });
  it('is an even fight between the two of them', () => {
    const wins = Array.from({ length: 60 }, (_, n) => fight(['normal', 'normal'], 'slab', n * 10, undefined, n % 2 ? ['glazier', 'rigger'] : ['rigger', 'glazier']).winner === (n + 1) % 2);
    expect(wins.filter(Boolean).length).toBeGreaterThan(15);
    expect(wins.filter(Boolean).length).toBeLessThan(45);
  });
  it('wins more often the better it is', () => {
    const wins = Array.from({ length: 40 }, (_, n) => fight(n % 2 ? ['easy', 'hard'] : ['hard', 'easy'], 'span', n * 10).winner === n % 2);
    expect(wins.filter(Boolean).length).toBeGreaterThan(26);
  });
});
