/** All the mountains, from the easiest to the hardest. */
import type { Mountain } from './mountain.ts';
import { NURSERY } from './nursery.ts';
import { PEAK } from './peak.ts';
import { TIMBER } from './timber.ts';

export const MOUNTAINS: readonly Mountain[] = [NURSERY, TIMBER, PEAK];
export const isMountain = (id: unknown): id is string => MOUNTAINS.some((m) => m.id === id);
export const mountainBy = (id: string | undefined): Mountain => MOUNTAINS.find((m) => m.id === id) ?? MOUNTAINS[0]!;
