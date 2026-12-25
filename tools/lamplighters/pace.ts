/** When the town moves on by itself, at a pace that a room full of people can follow. */
import { allBet, here, planned, watching, type News, type Town } from './town.ts';

/** From one space to the next. The figures take as long to get there. */
export const STEP_MS = 300;
/** How long there is to throw and pick a way. */
export const PLAN_MS = 25_000;

function reading(news: News): number {
  switch (news.k) {
    case 'lamp':
      return 1500;
    case 'door':
      return 3200;
    case 'duel':
      return 1800;
    default:
      return 1100;
  }
}

export function dueFor(t: Town): number | null {
  // Nobody is here to see it.
  if (!here(t).length) return null;
  switch (t.phase) {
    case 'intro':
      return 6500;
    case 'plan':
      return planned(t) ? 900 : PLAN_MS;
    case 'walk': {
      const { gone, news } = t.walk!;
      // A big room has more walks to sit through.
      const brisk = here(t).length > 5 ? 0.7 : 1;
      return news ? reading(news) * brisk : gone ? STEP_MS : 500 * brisk;
    }
    case 'challenge':
      return 12_000;
    case 'bet':
      return watching(t).length && !allBet(t) ? 10_000 : 4000;
    case 'spin':
      return 5000;
    case 'pay':
      return t.pays.length ? 5000 : 2500;
    case 'dawn':
      return 7000;
    case 'aside':
    case 'over':
      return null;
  }
}

/** Two towns with the same key are waiting for the same thing, so the clock keeps running. */
export const dueKey = (t: Town): string => JSON.stringify([t.beat, t.phase, dueFor(t)]);
