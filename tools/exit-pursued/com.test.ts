import { expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { seated } from '../../src/motion/com-testing.ts';
import { comFencer } from './com.ts';
import { initialPlay, stepPlay } from './play.ts';
import { MS_PER_TICK, TICKS_PER_SECOND, type Input, type Player } from './rules.ts';
import { readFromPhone } from './wire.ts';

/** `late` makes one play different from the next: nothing else is up to chance. */
function play(skills: readonly [Skill, Skill], late: number): Player | null {
  let s = initialPlay();
  for (let i = 0; i < late; i++) s = stepPlay(s, []);
  const inputs: Input[] = [{ k: 'start', kinds: ['person', 'person'], length: 3, level: 'keen' }];
  const hands = skills.map((skill, seat) =>
    seated(comFencer(() => ({ play: s, playerOf: (n) => n as Player })), seat, skill, {
      tell: (data) => {
        const msg = readFromPhone(data);
        if (msg?.k !== 'pad') throw new Error('That is no controller');
        inputs.push({ k: 'pad', player: seat as Player, pad: msg.pad });
      },
    }),
  );
  for (let i = 0; s.winner === null && i < 180 * TICKS_PER_SECOND; i++) {
    // Now and then a frame is missing.
    if (i % 3) for (const think of hands) think(i * MS_PER_TICK);
    s = stepPlay(s, inputs.splice(0));
  }
  return s.winner;
}

it('fences its way out, and more often the better it is', () => {
  const plays = Array.from({ length: 80 }, (_, n) => ({ better: n % 2, winner: play(n % 2 ? ['easy', 'hard'] : ['hard', 'easy'], n * 7) }));
  for (const { winner } of plays) expect(winner).not.toBeNull();
  expect(plays.filter((p) => p.winner === p.better).length).toBeGreaterThan(46);
});
