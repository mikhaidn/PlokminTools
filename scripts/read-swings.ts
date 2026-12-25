/**
 * Prints a code somebody copied from "Tune my swing" and plays it through today's detectors:
 *   node scripts/read-swings.ts <code, or a file holding it>
 */
import { existsSync, readFileSync } from 'node:fs';
import { readRecording } from '../src/motion/record.ts';
import { fitSwing, SwingDetector, type SwingFeel } from '../src/motion/swing.ts';
import { rateBefore, topRate, type Take } from '../src/motion/takes.ts';
import { fitHand, Hand, type HandFeel } from '../tools/bowling/hand.ts';
import { fitPutter, Putter, type PutterFeel } from '../tools/mini-golf/putter.ts';

const given = process.argv.slice(2).join('');
if (!given) throw new Error('Give the code, or a file holding it');
const { game, feel, browser, moves } = readRecording(existsSync(given) ? readFileSync(given, 'utf8') : given);

const words = (o: object): string =>
  Object.entries(o)
    .map(([k, v]) => `${k} ${typeof v === 'number' ? Math.round(v * 100) / 100 : typeof v === 'object' && v ? `(${words(v)})` : v}`)
    .join(', ');

/** What a game's detector sees in a movement, given somebody's numbers or none. */
const readers: Record<string, (take: Take, feel?: object) => object[]> = {
  racket: (take, by) => {
    const d = new SwingDetector(by as SwingFeel | undefined);
    return take.flatMap((s) => d.feed(s) ?? []);
  },
  ball: (take, by) => {
    const hand = new Hand(by as HandFeel | undefined);
    return take.flatMap((s) => hand.feed(s) ?? []);
  },
  putter: (take, by) => {
    // Each movement stands alone here, so it is read as if the line had been chosen.
    const putter = new Putter(by as PutterFeel | undefined, true);
    return take.flatMap((s) => putter.feed(s) ?? []);
  },
};
const fits: Record<string, (takes: readonly Take[]) => { good: number; feel: object | null }> = { racket: fitSwing, ball: fitHand, putter: fitPutter };

console.log(`${game} on ${browser}\nTuned: ${feel ? words(feel) : 'no'}`);
moves.forEach(({ take, made }, i) => {
  console.log(`\n${i + 1}. ${Math.round(take.at(-1)!.t)} ms, ${take.length} readings, fastest ${topRate(take)}°/s, before that ${rateBefore(take)}°/s`);
  console.log(`   Then:     ${made.join('; ') || 'nothing'}`);
  for (const [name, by] of [['Standard', undefined], ...(feel ? [['Tuned', feel] as const] : [])] as const) console.log(`   ${`${name}:`.padEnd(9)} ${readers[game]?.(take, by).map(words).join('; ') || 'nothing'}`);
});
const fit = fits[game]?.(moves.map((m) => m.take));
if (fit?.feel) console.log(`\nTuned to these ${fit.good}: ${words(fit.feel)}`);
