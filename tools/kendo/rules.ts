/** What both kendo games share. */
import type { Cut, Guard } from './blade.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;

export type Player = 0 | 1;
/** Two people, one person against the practice opponent, or one person against the clock. */
export type Mode = 'versus' | 'practice' | 'slice';
export type Level = 'calm' | 'keen' | 'fierce';

export interface Config {
  mode: Mode;
  level: Level;
}

export type Input =
  | { k: 'start' }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  /** `peak` is the exact moment the blade was fastest, in ticks. */
  | { k: 'cut'; player: Player; cut: Cut; power: number; peak: number }
  | { k: 'guard'; player: Player; guard: Guard | null };

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'ready' | 'begin' | 'raise' | 'cut' | 'block' | 'clash' | 'hit' | 'show' | 'slice' | 'fault';
  /** Who did it. */
  player: Player;
}

export const other = (p: Player): Player => (p === 0 ? 1 : 0);
