/** Everything there is to read. Pure. */
import type { JobId } from './jobs.ts';
import { CARTON, JOBS_A_DAY, type Record, type Shift } from './shift.ts';

export const JOB_TEXT: Readonly<globalThis.Record<JobId, { name: string; brief: string; short: string }>> = {
  bridge: { name: 'Mind the gap', brief: 'It is about to roll off the worktop. Get it across, or at least get in its way.', short: 'Get it across.' },
  roof: { name: 'Bad weather', brief: 'It is fine where it is. Then it hails. Keep everything off it.', short: 'Keep the hail off.' },
  table: { name: 'Wobbly table', brief: 'The table has one leg, and it gets worse. Keep the egg on top.', short: 'Keep it on the table.' },
  catch: { name: 'Incoming!', brief: 'Three eggs, over the counter. Two will do.', short: 'Catch two of the three.' },
  hook: { name: 'Hang in there', brief: 'Hang it from the rail. The rail was put up by a friend.', short: 'Hang it from the rail.' },
  stand: { name: 'Soup’s up', brief: 'The soup rises to the dashes. Hold the egg higher than that.', short: 'Hold it above the dashes.' },
  hill: { name: 'Buttered stairs', brief: 'There is no staying up here. Wrap it up well.', short: 'Wrap it up well.' },
  fall: { name: 'A long way down', brief: 'There is nothing to stand on. Slow it down, and keep it in.', short: 'Slow it down, keep it in.' },
  twins: { name: 'Two at once', brief: 'Both shelves are on their way out. Hold both eggs.', short: 'Hold both of them.' },
  half: { name: 'Half a dozen', brief: 'Six eggs, off the top shelf. One may break.', short: 'Catch five of the six.' },
  belt: { name: 'Last orders', brief: 'It goes wherever the belt goes, and the belt goes off the end.', short: 'Mind the end of the belt.' },
  melon: { name: 'Mind the melon', brief: 'The melon was on the top shelf. Keep the egg on the lower one.', short: 'Don’t let it be knocked off.' },
  draught: { name: 'Who left that open?', brief: 'There is a gust coming, and the shelf is narrow. Tie it down.', short: 'Tie it down.' },
  boat: { name: 'Gravy boat', brief: 'Eggs can’t swim. Lines can.', short: 'Build it a boat.' },
};

const SAVED = ['Held!', 'Not a crack', 'That’ll hold', 'Solid', 'As planned', 'Obviously', 'Look at that'];
const SAVED_LUCKY = ['Somehow!', 'Don’t touch it', 'Nobody breathe', 'It counts'];
const LOST = ['Fried', 'Sunny side up', 'Well, breakfast', 'So close', 'It’s an omelette now', 'Order up', 'Who wanted one?'];
const LOST_SOON = ['Already?', 'That was quick', 'Did anybody draw?'];
const pick = (from: readonly string[], n: number) => from[((n % from.length) + from.length) % from.length]!;

/** What it says in large letters when it is over. */
export function verdict(shift: Shift): string {
  const take = shift.take!;
  const n = take.setup.seed + shift.turn;
  if (!take.ok) return take.setup.rails.some((r) => r.wet) ? pick(['Poached', 'Soft-boiled', 'Three minutes, please'], n) : pick(take.decided < 110 ? LOST_SOON : LOST, n);
  // Something broke, or came down, and it still worked.
  return pick(take.happened.some((h) => h.kind === 'fried') || take.happened.filter((h) => h.kind === 'bump').length > 24 ? SAVED_LUCKY : SAVED, n);
}
export function tallyText(shift: Shift): string {
  const { take, eggs } = shift;
  if (shift.practice) return take!.ok ? 'Another one like it.' : 'Again. Your last lines are still there.';
  if (take!.ok) return shift.no + 1 < shift.jobs.length ? `${shift.saved + 1} of ${JOBS_A_DAY} jobs done.` : 'That was the last one.';
  if (!eggs) return 'That was the last egg.';
  return shift.through ? `We’ll say it was like that. ${eggsLeft(eggs)}` : `Once more, all together. ${eggsLeft(eggs)}`;
}
export const eggsLeft = (n: number): string => (n === 1 ? 'One egg left.' : `${n} eggs left.`);

/** The end of it, for everybody at once. */
export function ending(shift: Shift): { title: string; text: string } {
  const { saved, eggs } = shift;
  const all = saved === JOBS_A_DAY;
  const title = all ? (eggs === CARTON ? 'Not one broken' : 'Everything held') : saved >= 4 ? 'Most of it held' : saved >= 2 ? 'Some of it held' : 'Breakfast for everybody';
  const broke = CARTON - eggs;
  return { title, text: `${saved} of ${JOBS_A_DAY} jobs done, ${broke ? `${broke} ${broke === 1 ? 'egg' : 'eggs'} fried` : 'and no egg fried'}.` };
}

export interface Award {
  seat: number;
  title: string;
  why: string;
}
/** One for everybody, for what their lines really did. */
export function awards(records: ReadonlyMap<number, Record>): Award[] {
  const who = [...records].filter(([, r]) => r.drew > 0);
  if (who.length < 2) return [];
  const part = (r: Record) => r.carried / r.fair;
  const kinds: { title: string; why: (r: Record) => string; score: (r: Record) => number }[] = [
    { title: 'Load-bearing', why: (r) => `carried ${times(part(r))} their share`, score: (r) => part(r) - 1.15 },
    { title: 'Mostly decorative', why: (r) => `carried ${Math.round((100 * r.carried) / r.drew)}% of it, and looked good doing so`, score: (r) => 0.75 - part(r) },
    { title: 'Straight to the point', why: (r) => `left ${Math.round(100 * (1 - r.ink / r.drew))}% of their ink in the pen`, score: (r) => 0.85 - r.ink / r.drew },
    { title: 'Independent', why: () => 'was hardly ever attached to anybody', score: (r) => 0.45 - r.stuck / r.drew },
    { title: 'Well connected', why: () => 'was always stuck to somebody', score: (r) => (r.stuck / r.drew - 0.95) * 2 },
    { title: 'Dependable', why: () => 'carried exactly their share', score: (r) => 0.1 - Math.abs(part(r) - 1) * 0.3 },
  ];
  const out: Award[] = [];
  const left = new Map(who);
  // Whoever fits something best gets it first.
  while (left.size) {
    let best: { seat: number; kind: (typeof kinds)[number] | null; score: number } | null = null;
    for (const [seat, r] of left)
      for (const kind of kinds) {
        if (out.some((a) => a.title === kind.title)) continue;
        const score = kind.score(r);
        if (score > 0 && (!best || score > best.score)) best = { seat, kind, score };
      }
    if (!best?.kind) break;
    out.push({ seat: best.seat, title: best.kind.title, why: best.kind.why(left.get(best.seat)!) });
    left.delete(best.seat);
  }
  for (const [seat] of left) out.push({ seat, title: 'Also held something', why: 'was there the whole time' });
  return out.sort((a, b) => a.seat - b.seat);
}
const times = (n: number) => (n >= 1.9 ? `${Math.round(n * 10) / 10} times` : `${Math.round((n - 1) * 100)}% more than`);
