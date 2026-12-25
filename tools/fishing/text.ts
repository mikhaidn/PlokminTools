/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName as seatName } from '../../src/motion/names.ts';
import { kilos, SPECIES } from './fish.ts';
import type { RodFeel } from './rod.ts';
import { biggest, extraTime, finished, LENGTHS, ranking, READY, ticksLeft, TICKS_PER_SECOND, totalOf, type Config, type GameEvent, type LakeState, type Line, type LinePhase } from './lake.ts';

/** Best catch alone, in tenths of a kilo, by length of game. */
export type Best = Partial<Record<Config['minutes'], number>>;

export interface Settings {
  config: Config;
  best: Best;
}

const USUAL: Config['minutes'] = 2;

export function readSettings(json: string | null): Settings {
  let raw: { config?: { minutes?: unknown }; best?: Record<string, unknown> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const best: Best = {};
  for (const n of LENGTHS) {
    const total = raw.best?.[n];
    if (typeof total === 'number' && total > 0 && total < 1e5) best[n] = total;
  }
  return { config: { minutes: LENGTHS.find((n) => n === raw.config?.minutes) ?? USUAL }, best };
}

export function newBest(s: LakeState, best: Best): number | null {
  if (s.lines.length !== 1 || !finished(s)) return null;
  const total = totalOf(s.lines[0]!);
  return total > (best[s.config.minutes] ?? 0) ? total : null;
}

export const nameOf = (s: LakeState, seat: number): string => (s.lines.length === 1 ? 'You' : seatName(seat));

export const NOT_THROWN = 'Not thrown';

/** The clock at the top. */
export function clockText(s: LakeState): { title: string; detail: string } | null {
  if (s.phase === 'ready') return { title: String(Math.max(1, Math.ceil((READY - (s.tick - s.since)) / TICKS_PER_SECOND))), detail: 'Get ready' };
  if (s.phase === 'over') return { title: 'Time!', detail: '' };
  if (s.phase !== 'fishing') return null;
  if (extraTime(s)) return { title: 'Last fish', detail: 'Land it and it counts' };
  const left = Math.ceil(ticksLeft(s) / TICKS_PER_SECOND);
  return { title: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, detail: '' };
}

export interface Panel {
  title: string;
  text: string;
}

/** Whoever has the most. More than one when it's a tie, nobody when there is nothing to win with. */
export function leaders(s: LakeState): number[] {
  const all = ranking(s);
  const most = all[0]?.total ?? 0;
  return most && all.length > 1 ? all.filter((r) => r.total === most).map((r) => r.seat) : [];
}

const fishCount = (n: number) => `${n} fish`;

export function panelFor(s: LakeState, best: Best): Panel {
  const { minutes } = s.config;
  const record = best[minutes];
  if (!finished(s)) return { title: 'One lake, one pier', text: `${minutes === 1 ? 'One minute' : `${minutes} minutes`}, and the most kilos wins. Alone or with up to 8.${record ? ` Your best alone is ${kilos(record)}.` : ''}` };
  const all = ranking(s);
  const [first, second] = all;
  if (!first!.total) return { title: 'Nothing today', text: 'The fish will still be there.' };
  if (!second) return { title: `You caught ${kilos(first!.total)}`, text: `${fishCount(first!.count)}.${record ? ` Your best is ${kilos(record)}.` : ''}` };
  const winners = leaders(s);
  const top = biggest(s)!;
  const heaviest = `Biggest fish: ${SPECIES[top.kind].name}, ${kilos(top.weight)}, ${nameOf(s, top.seat)}.`;
  const title = winners.length > 1 ? `A tie at ${kilos(first!.total)}` : `${nameOf(s, first!.seat)} wins with ${kilos(first!.total)}`;
  return { title, text: heaviest };
}

/** What a phone needs besides words: what its thumb is for, and how the line is. */
export interface RodView {
  phase: LinePhase | 'wait';
  /** 0 to 1. */
  tension: number;
  run: -1 | 1 | null;
}

const PHASES: readonly RodView['phase'][] = ['wait', 'in', 'air', 'out', 'bite', 'fight'];

export function rodView(s: LakeState, seat: number): RodView {
  const line = s.lines[seat];
  const fishing = line && s.phase === 'fishing' && !(extraTime(s) && line.phase !== 'fight' && line.phase !== 'bite');
  return fishing ? { phase: line.phase, tension: Math.round(line.tension * 20) / 20, run: line.phase === 'fight' ? line.run : null } : { phase: 'wait', tension: 0, run: null };
}

/** It comes from another device, so nothing is taken on trust. */
export function readRodView(data: unknown): RodView | null {
  const v = data as Partial<RodView> | null;
  const phase = PHASES.find((p) => p === v?.phase);
  if (!phase || typeof v?.tension !== 'number' || !(v.tension >= 0 && v.tension <= 1)) return null;
  return { phase, tension: v.tension, run: v.run === 1 || v.run === -1 ? v.run : null };
}

const LOST: Record<NonNullable<Line['lost']>, string> = { snap: 'The line snapped', loose: 'It shook itself loose', missed: 'Too slow' };
/** After landing a fish the phone says what it was, for this long. */
const PROUD = 4 * TICKS_PER_SECOND;

/** What the phone in someone's hand says. */
export function phoneStatus(s: LakeState, seat: number): { playing: boolean; title: string; detail: string } {
  if (s.phase === 'idle') return { playing: false, title: finished(s) ? panelFor(s, {}).title : 'Ready', detail: finished(s) ? '' : 'Start here or on the screen' };
  const playing = true;
  const line = s.lines[seat];
  if (!line) return { playing, title: 'One moment', detail: '' };
  if (s.phase === 'ready') return { playing, title: 'Get ready', detail: 'Point the phone at the lake' };
  if (s.phase === 'over') return { playing, title: 'Time!', detail: `${kilos(totalOf(line))} in all` };
  const { phase } = line;
  if (extraTime(s) && phase !== 'fight' && phase !== 'bite') return { playing, title: 'Lines in', detail: `${kilos(totalOf(line))} in all` };
  switch (phase) {
    case 'in': {
      const last = line.catches.at(-1);
      const landed = last && s.tick - last.at < PROUD ? `${SPECIES[last.kind].name}, ${kilos(last.weight)}` : null;
      return { playing, title: landed ?? (line.lost ? LOST[line.lost] : 'Cast'), detail: 'Hold, tip back, flick forward and let go' };
    }
    case 'air':
      return { playing, title: `${Math.round(line.z)} metres`, detail: 'Cast' };
    case 'out':
      if (line.fish !== null) return { playing, title: 'Something’s there', detail: 'Wait for the bite' };
      return { playing, title: line.lost === 'missed' ? LOST.missed : 'Wait for a bite', detail: 'Wind slowly to tempt them, or all the way in to cast again' };
    case 'bite':
      return { playing, title: 'Bite!', detail: 'Pull the phone up, or wind' };
    case 'fight':
      if (line.run === null) return { playing, title: 'Wind!', detail: 'Bring it in while it rests' };
      return { playing, title: 'Stop winding', detail: `It pulls. Lean ${line.run < 0 ? 'right' : 'left'} to turn it.` };
  }
}

export type HintBy = 'touch' | 'keys';

/** One line on the big screen for somebody who plays right there. */
export function hint(s: LakeState, seat: number, by: HintBy, meter: boolean): string {
  const line = s.lines[seat];
  if (!line || s.phase !== 'fishing' || extraTime(s)) return '';
  const touch = by === 'touch';
  switch (line.phase) {
    case 'in':
      return touch ? 'Pull down, then flick up to cast' : meter ? 'Space to let go' : '← → aim, Space to cast';
    case 'air':
      return '';
    case 'out':
      return touch ? 'Wait for a bite. Wind the reel to bring it in' : 'Wait for a bite. Hold ↓ to wind it in';
    case 'bite':
      return touch ? 'Wind!' : 'Press ↓ now!';
    case 'fight':
      if (line.run === null) return touch ? 'Wind it in!' : 'Hold ↓ to wind it in';
      return touch ? 'Stop! Let it run' : `Let go of ↓. Lean ${line.run < 0 ? '→' : '←'}`;
  }
}

export interface Announcement {
  title: string;
  detail: string;
}

/** Something everybody should know. */
export function announce(s: LakeState, e: GameEvent): Announcement | null {
  if (e.kind === 'legend') return { title: 'Something big is in the lake', detail: 'A sturgeon. Look for the long shadow.' };
  if (e.kind !== 'land' || e.seat === null) return null;
  const last = s.lines[e.seat]?.catches.at(-1);
  return last?.kind === 'sturgeon' ? { title: `${nameOf(s, e.seat)} landed the sturgeon!`, detail: kilos(last.weight) } : null;
}

// ---------- Tuning, on the phone ----------

/** What the game learned from somebody's normal casts. */
export const learned = (feel: RodFeel): string[] => [`You flick at about ${Math.round((feel.none + 0.55 * (feel.full - feel.none)) / 10) * 10}° a second. That now lands in the middle of the lake.`, 'Gentler lands nearer, and harder reaches the big ones.'];

/** How this phone's own cast went, out of what the screen says. */
export const castOutcome = (title: string): string | null => (title.endsWith(' metres') ? title : null);
