import { expect, it } from 'vitest';
import { notesOf, secondsOf, type Score } from '../../src/motion/score.ts';
import { GAMES } from './games.ts';

const tunes = import.meta.glob<{ TUNE: Score }>('/tools/*/music.ts', { eager: true });

it.each(['lobby', ...GAMES.map((g) => g.slug)])('%s has a tune, and its parts fit together', (slug) => {
  const tune = tunes[`/tools/${slug}/music.ts`]?.TUNE;
  expect(tune).toBeDefined();
  // Long enough not to get on anybody's nerves.
  expect(secondsOf(tune!)).toBeGreaterThan(40);
  for (const part of tune!.parts) expect(notesOf(tune!, part).length).toBeGreaterThan(0);
});
