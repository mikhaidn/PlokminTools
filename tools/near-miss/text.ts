/** The foreman's words. */
import type { FighterKind } from '../topping-out/rules.ts';
import type { Cause } from './climb.ts';

export const CLIMBERS: Readonly<Record<FighterKind, string>> = {
  rigger: 'Steady, with a winch that takes hold of striped edges by itself',
  glazier: 'Jumps higher, kicks off walls, and flies a torch any way you point it',
};

const LINES: Readonly<Record<Cause | 'gave-up', readonly string[]>> = {
  fell: ['That was the edge.', 'Down is the other way.', 'We do have stairs planned.', 'Mind the gap. Any gap.'],
  rebar: ['That is what the caps are for.', 'Rebar one, you nil.', 'Yes, it is sharp.', 'You found the rebar.'],
  saw: ['The saw was on.', 'It goes the same way every time.', 'Please do not hug the saw.', 'Clean cut, at least.'],
  loo: ['Occupied.', 'Look up more.', 'When you have to go.', 'We will need another one of those.'],
  beam: ['Heads.', 'That beam was load-bearing.', 'It was up there the whole time.'],
  bucket: ['It was a full one, too.', 'Welcome to the site.', 'That colour suits you.'],
  nail: ['Nailed it.', 'Count to three, then go.', 'The little light goes red first.'],
  wire: ['Still live.', 'Dodge through it. Do not think about it.', 'That tingles.'],
  flood: ['You are part of the building now.', 'It sets in an hour.', 'Faster than the concrete, please.'],
  'gave-up': ['That counts as well.', 'Paperwork is the same.'],
};
/** A different one every time, for as long as there are any. */
export function lineFor(how: Cause | null, falls: number): string {
  const lines = LINES[how ?? 'gave-up'];
  return lines[falls % lines.length]!;
}
export const accidents = (n: number): string => (n === 1 ? '1 accident' : `${n} accidents`);
