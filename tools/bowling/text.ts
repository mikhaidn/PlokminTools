/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName as seatName } from '../../src/motion/names.ts';
import { cardOf, finished, LENGTHS, MODES, playerUp, PLAYERS, type Config, type GameState, type Lane } from './game.ts';
import type { HandFeel } from './hand.ts';
import { STYLES, type Style } from './moments.ts';

/** Best score alone, by length of game. */
export type Best = Partial<Record<Config['frames'], number>>;

export interface Settings {
  config: Config;
  best: Best;
  /** How it is drawn. Not part of the game, so it can change in the middle of one. */
  style: Style;
}

/** Swiping on a phone usually means playing alone, or passing it around, so that is where `handheld` starts. */
export function readSettings(json: string | null, handheld = false): Settings {
  let raw: { config?: Partial<Config>; best?: Record<string, unknown>; style?: unknown } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const pick = <T>(value: unknown, options: readonly T[]): T => options.find((o) => o === value) ?? options[0]!;
  const best: Best = {};
  for (const n of LENGTHS) {
    const score = raw.best?.[n];
    if (typeof score === 'number' && score > 0 && score <= 300) best[n] = score;
  }
  return { config: { mode: pick(raw.config?.mode ?? (handheld ? 'turns' : null), MODES), players: PLAYERS.find((n) => n === raw.config?.players) ?? (handheld ? 1 : 2), frames: pick(raw.config?.frames, LENGTHS) }, best, style: pick(raw.style, STYLES) };
}

export function newBest(s: GameState, best: Best): number | null {
  if (s.config.players > 1 || !finished(s)) return null;
  const { total } = cardOf(s, 0);
  return total > (best[s.config.frames] ?? 0) ? total : null;
}

export const playerName = (s: GameState, player: number) => (s.config.players === 1 ? 'You' : seatName(player));

export interface Call {
  title: string;
  detail: string;
  tone: 'great' | 'plain';
}

const pins = (n: number) => `${n} ${n === 1 ? 'pin' : 'pins'}`;
const RUNS = ['Strike!', 'Double!', 'Turkey!'];

/** The result of a ball, while the pins are cleared. */
export function laneCall(s: GameState, lane: Lane): Call | null {
  if (s.phase !== 'playing') return null;
  if (lane.phase === 'done') {
    const others = s.lanes.some((l) => l.phase !== 'done');
    return { title: lane.roster.length > 1 ? 'That’s the game' : `${cardOf(s, lane.roster[0]!).total} points`, detail: others ? 'Waiting for the others' : '', tone: 'plain' };
  }
  if (lane.phase !== 'clear' || !lane.outcome) return null;
  const { kind, pins: n, streak } = lane.outcome;
  const speed = `${Math.round(lane.speed * 3.6)} km/h`;
  switch (kind) {
    case 'strike':
      return { title: RUNS[streak - 1] ?? `${streak} strikes in a row!`, detail: speed, tone: 'great' };
    case 'spare':
      return { title: 'Spare!', detail: speed, tone: 'great' };
    case 'gutter':
      return { title: 'Gutter ball', detail: speed, tone: 'plain' };
    case 'split':
      return { title: 'Split', detail: `${pins(n)}, and a gap between the rest`, tone: 'plain' };
    case 'pins':
      return { title: n ? pins(n) : 'Missed', detail: speed, tone: 'plain' };
  }
}

export interface Panel {
  title: string;
  text: string;
}

export function panelFor(s: GameState, best: Best): Panel {
  const { mode, players, frames } = s.config;
  if (finished(s)) return resultPanel(s, best);
  if (players === 1) return { title: 'Just you', text: `${frames} frames.${best[frames] ? ` Your best is ${best[frames]}.` : ''}` };
  if (mode === 'together') return { title: 'A lane each', text: `${players} players, ${players} lanes, and nobody waits for a turn. ${frames} frames, highest score wins.` };
  return { title: 'One lane, taking turns', text: `Pass one phone around, or use one each. ${frames} frames, highest score wins.` };
}

/** Whoever has the most pins. More than one when it's a tie. */
export function leaders(s: GameState): number[] {
  const totals = s.rolls.map((_, player) => cardOf(s, player).total);
  return totals.flatMap((n, player) => (n === Math.max(...totals) ? [player] : []));
}

function resultPanel(s: GameState, best: Best): Panel {
  const scores = s.rolls.map((_, player) => ({ player, total: cardOf(s, player).total })).sort((a, b) => b.total - a.total);
  const [first, second] = scores;
  if (!second) {
    const record = best[s.config.frames];
    return { title: `You scored ${first!.total}`, text: record ? `Your best over ${s.config.frames} frames is ${record}.` : 'Again?' };
  }
  const list = scores.map((x) => `${playerName(s, x.player)}: ${x.total}`).join(', ');
  if (first!.total === second.total) return { title: `A tie at ${first!.total}`, text: scores.length > 2 ? list : 'Play again to settle it.' };
  if (scores.length > 2) return { title: `${playerName(s, first!.player)} wins`, text: list };
  return { title: `${playerName(s, first!.player)} wins, ${first!.total} to ${second.total}`, text: 'Again?' };
}

export const HOOKS = { left: -0.6, none: 0, right: 0.6 } as const;
export type HookName = keyof typeof HOOKS;

/** One line under a lane whose ball is waiting: what to do, for whoever bowls there. `words` has what a gamepad's buttons are called. */
export function laneHint(s: GameState, lane: Lane, by: 'phone' | 'pad' | 'touch' | 'keys' | 'later', hook: HookName, meter: boolean, words = (text: string) => text): string {
  if (s.phase !== 'playing' || lane.phase !== 'ready') return '';
  const who = lane.roster.length > 1 ? `${playerName(s, playerUp(lane))}: ` : '';
  if (by === 'later') return 'Up next';
  if (by === 'pad') return who + words(lane.held ? 'Let go of A to bowl, lean the stick to hook' : 'Stick to aim, LB RB step, hold A to bowl');
  if (by === 'touch') return `${who}Flick up the lane to bowl`;
  if (by === 'keys') return who + (meter ? 'Space to let go' : `← → aim, Q E step, A D hook${hook === 'none' ? '' : ` (${hook})`}, Space to bowl`);
  return who + (lane.held || lane.aimed ? 'Swing back, then forward' : 'Point at the pins and hold still');
}

/** What the phone in someone's hand says, by its place and the lane it bowls on now, if any. */
export function phoneStatus(s: GameState, seat: number, n: number | null): { playing: boolean; title: string; detail: string } {
  const playing = s.phase === 'playing';
  if (!playing) return { playing, title: finished(s) ? resultPanel(s, {}).title : 'Ready', detail: finished(s) ? '' : 'Start here or on the screen' };
  if (n === null && seat >= s.rolls.length) return { playing, title: 'Watching', detail: 'You’re in from the next game' };
  const lane = s.lanes[n ?? 0]!;
  const shared = lane.roster.length > 1;
  if (n === null) return { playing, title: `${playerName(s, playerUp(lane))} is up`, detail: `You are player ${seat + 1}` };
  switch (lane.phase) {
    case 'ready':
      if (lane.held || lane.aimed) return { playing, title: 'Swing', detail: 'Back past your leg, then forward. The ball leaves by itself.' };
      if (lane.dropped) return { playing, title: 'Not thrown', detail: 'Point at the pins again, then swing back and forward' };
      return { playing, title: shared ? `${seatName(playerUp(lane))}’s ball` : 'Your ball', detail: 'Point at the pins and hold still' };
    case 'rolling':
      return { playing, title: 'Rolling', detail: `${Math.round(lane.speed * 3.6)} km/h` };
    default: {
      const call = laneCall(s, lane)!;
      return { playing, title: call.title, detail: call.detail };
    }
  }
}

// ---------- Tuning, on the phone ----------

const sideways = (degrees: number) => `${Math.round(Math.abs(degrees))}° to the ${degrees < 0 ? 'left' : 'right'}`;

/** What the game learned from somebody's normal throws. */
export function learned(feel: HandFeel): string[] {
  return [
    `Your arm comes forward at about ${Math.round((feel.full - feel.none) / 10) * 10}° a second. That is now a medium ball.`,
    Math.abs(feel.aside) > 5 ? `Your swing goes about ${sideways(feel.aside)} by itself. That now rolls straight.` : 'You swing straight, and the ball goes where you point.',
    Math.abs(feel.roll) > 10 ? `Your wrist turns about ${sideways(feel.roll)} by itself, so only more or less than that hooks the ball.` : 'Your wrist stays steady, so turning it hooks the ball.',
  ];
}

/** How this phone's own ball went, out of what the screen says. */
export const throwOutcome = (title: string, detail: string): string | null => (detail.endsWith('km/h') ? `${title}, ${detail}` : title === 'Not thrown' || title === 'Split' ? title : null);
