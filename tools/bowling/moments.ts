/** Anime mode, the part without drawing: what gets shouted, how time stops when the ball hits, and how often the picture may flash. Pure. */
import { TICKS_PER_SECOND, type GameState, type Lane } from './game.ts';

export const STYLES = ['normal', 'anime'] as const;
export type Style = (typeof STYLES)[number];

// ---------- Time ----------

/** The picture stands still while the impact frames are up, goes on in slow motion, then catches up with the game, which never waited. */
export const HOLD_MS = 190;
const SLOW_MS = 240;
const SLOW = 0.35;
const FAST = 1.7;
const PEAK = HOLD_MS + SLOW_MS * (1 - SLOW);
/** From the hit until the picture is back in step. */
export const LATE_MS = HOLD_MS + SLOW_MS + PEAK / (FAST - 1);

/** How far the picture is behind the game, this long after the ball hit the pins. */
export function lagAt(ms: number): number {
  if (ms < HOLD_MS) return Math.max(0, ms);
  const slow = ms - HOLD_MS;
  if (slow < SLOW_MS) return HOLD_MS + slow * (1 - SLOW);
  return Math.max(0, PEAK - (slow - SLOW_MS) * (FAST - 1));
}

/** One moment of a lane, `part` of a tick after `tick`. */
export interface Moment {
  tick: number;
  part: number;
  lane: Lane;
}

/** The moments of a lane that were drawn lately, to look back at. */
export class Replay {
  private readonly past: Moment[] = [];

  add(m: Moment): void {
    const oldest = m.tick - (LATE_MS / 1000) * TICKS_PER_SECOND;
    while (this.past[0] && this.past[0].tick < oldest) this.past.shift();
    this.past.push(m);
  }

  /** What there was to see this many milliseconds before the last moment. */
  before(ms: number): Moment {
    const last = this.past.at(-1)!;
    const at = last.tick + last.part - (ms / 1000) * TICKS_PER_SECOND;
    return this.past.findLast((m) => m.tick + m.part <= at) ?? this.past[0]!;
  }
}

// ---------- Flashes ----------

/** Impact frames go from light to dark and back once or twice. More than three flashes a second can bring on a seizure, so all lanes together get one set in this long. */
export const FLASH_EVERY_MS = 1500;

export class Flashes {
  private last = -Infinity;

  /** Whether the picture may flash now. If so, this counts as one. */
  take(now: number): boolean {
    if (now - this.last < FLASH_EVERY_MS) return false;
    this.last = now;
    return true;
  }
}

// ---------- Words ----------

/** What the lettering looks like, and what happens around it. */
export type Tone = 'gold' | 'nice' | 'calm' | 'gloom';

export interface Shout {
  text: string;
  /** The same feeling in katakana, or '' for none. Drawn from strokes (kana.ts), because many TVs have no Japanese font. */
  kana: string;
  detail: string;
  tone: Tone;
}

const RUNS = ['STRIKE!', 'DOUBLE!!', 'TURKEY!!!'];

/** What a ball deserves, while the pins are cleared. */
export function shoutFor(lane: Lane): Shout | null {
  if (lane.phase !== 'clear' || !lane.outcome) return null;
  const { kind, pins, streak } = lane.outcome;
  const speed = `${Math.round(lane.speed * 3.6)} km/h`;
  const detail = `${pins} ${pins === 1 ? 'pin' : 'pins'} · ${speed}`;
  const left = lane.faced - pins;
  switch (kind) {
    case 'strike':
      return { text: RUNS[streak - 1] ?? `${streak} IN A ROW!!!`, kana: streak > 2 ? 'ゴゴゴゴ' : 'ストライク', detail: speed, tone: 'gold' };
    case 'spare':
      return { text: 'NICE SPARE!', kana: 'ナイス', detail: speed, tone: 'nice' };
    case 'gutter':
      return { text: 'GUTTER…', kana: 'ガーン', detail: speed, tone: 'gloom' };
    case 'split':
      return { text: 'NO WAY!', kana: 'ガーン', detail: `Split · ${detail}`, tone: 'gloom' };
    case 'pins':
      if (!pins) return { text: 'MISSED…', kana: 'シーン', detail: speed, tone: 'gloom' };
      if (lane.faced === 10) return pins > 7 ? { text: 'NICE!', kana: 'ナイス', detail, tone: 'nice' } : { text: pins > 4 ? 'NOT BAD!' : 'HMM…', kana: '', detail, tone: 'calm' };
      return { text: left === 1 ? 'SO CLOSE!' : 'OH WELL…', kana: '', detail, tone: 'calm' };
  }
}

/** Strikes in a row that somebody has going into their next ball. It feeds the fire around it. */
export function heat(s: GameState, player: number): number {
  const rolls = s.rolls[player] ?? [];
  // Ten after a gutter ball is a spare, so go through them in order.
  let run = 0;
  for (let i = 0; i < rolls.length; i++) {
    if (rolls[i] === 10) run++;
    else {
      run = 0;
      i++;
    }
  }
  return run;
}
