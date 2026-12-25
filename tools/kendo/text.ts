/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName } from '../../src/motion/names.ts';
import type { Cut } from './blade.ts';
import { isOpen, matchOver, WIN_AT, type DuelState } from './duel.ts';
import type { GameState } from './game.ts';
import { other, type Config, type Level, type Player } from './rules.ts';
import { LIMIT, ROUND, summarise, type Result, type SliceState } from './slice.ts';

export type Best = Partial<Record<Level, number>>;

export interface Settings {
  config: Config;
  /** Best average reaction in quick cuts, in ms, by level. */
  best: Best;
}

/** Swiping on a phone usually means playing alone, so that is where `handheld` starts. */
export function readSettings(json: string | null, handheld = false): Settings {
  let raw: { config?: Partial<Config>; best?: Record<string, unknown> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const pick = <T extends string>(value: unknown, options: readonly T[]): T => options.find((o) => o === value) ?? options[0]!;
  const best: Best = {};
  for (const level of ['calm', 'keen', 'fierce'] as const) {
    const ms = raw.best?.[level];
    if (typeof ms === 'number' && ms > 0 && ms < 5000) best[level] = ms;
  }
  return { config: { mode: pick(raw.config?.mode ?? (handheld ? 'practice' : null), ['versus', 'practice', 'slice']), level: pick(raw.config?.level, ['calm', 'keen', 'fierce']) }, best };
}

/** An average only counts as a best when most of the poles were cut. */
export function newBest(s: GameState, best: Best): number | null {
  if (s.game !== 'slice' || s.results.length < ROUND) return null;
  const { clean, average } = summarise(s.results);
  const ms = Math.round(average ?? Infinity);
  return clean >= 7 && ms < (best[s.config.level] ?? Infinity) ? ms : null;
}

export interface Call {
  title: string;
  detail: string;
  tone: 'great' | 'good' | 'plain';
}

export interface Hud {
  /** Left and right of the screen; the right one is only used in a duel. */
  chips: readonly [readonly Chip[], readonly Chip[]];
  call: Call | null;
  /** Shown between games. */
  panel: { title: string; text: string };
}
export type Chip = readonly [label: string, value: string];

export function hudFor(s: GameState, best: Best): Hud {
  return s.game === 'slice' ? sliceHud(s, best) : duelHud(s);
}

// ---------- Duel ----------

const name = (s: DuelState, p: Player) => (s.config.mode === 'practice' ? ['You', 'Sensei'][p]! : playerName(p));
/** "Player 1 wins", "You win". */
const does = (s: DuelState, p: Player, verb: string) => `${name(s, p)} ${verb}${name(s, p) === 'You' ? '' : 's'}`;
const WHERE: Record<Cut, string> = { down: 'to the head', left: 'across the body', right: 'across the body' };
const pips = (n: number) => '●'.repeat(n) + '○'.repeat(Math.max(0, WIN_AT - n));
const ms = (n: number) => `${Math.max(1, Math.round(n))} ms`;

/** How long a block or a clash stays on screen, in ticks. */
const BRIEFLY = 95;

function duelCall(s: DuelState): Call | null {
  const { last } = s;
  if (s.phase === 'ready') return { title: 'Ready', detail: 'Wait for the call', tone: 'plain' };
  if (s.phase === 'point' && last) {
    const ahead = last.gap === null ? '' : `, ${ms(last.gap)} ahead`;
    const detail = `A cut ${WHERE[last.cut]}${ahead}`;
    return matchOver(s) ? { title: does(s, last.by, 'win'), detail, tone: 'great' } : { title: does(s, last.by, 'score'), detail, tone: 'good' };
  }
  if (s.phase !== 'fight') return null;
  if (last && s.tick - last.at < BRIEFLY) {
    if (last.kind === 'clash') return { title: 'Clash', detail: last.gap! < 0.5 ? 'Exactly together' : `${ms(last.gap!)} apart`, tone: 'plain' };
    if (last.kind === 'block') return { title: 'Blocked', detail: `${name(s, other(last.by))} can strike back`, tone: 'plain' };
  }
  return s.tick - s.since < 70 ? { title: 'Begin!', detail: '', tone: 'great' } : null;
}

function duelHud(s: DuelState): Hud {
  const winner: Player = s.score[0] > s.score[1] ? 0 : 1;
  const practice = s.config.mode === 'practice';
  return {
    chips: [[[name(s, 0), pips(s.score[0])]], [[name(s, 1), pips(s.score[1])]]],
    call: duelCall(s),
    panel: matchOver(s)
      ? { title: `${does(s, winner, 'win')}, ${s.score[winner]} to ${s.score[other(winner)]}`, text: winner === 1 && practice ? 'Watch where Sensei raises the sword, and put yours there first.' : 'Again?' }
      : practice
        ? { title: 'Spar with Sensei', text: `First to ${WIN_AT} clean cuts. Sensei raises the sword before cutting, so you can see it coming.` }
        : { title: 'Two swords, one screen', text: `Both of you move at once, each on your own half. First to ${WIN_AT} clean cuts.` },
  };
}

// ---------- Quick cuts ----------

const WAY: Record<Cut, string> = { down: 'down', left: 'to the left', right: 'to the right' };

export function sliceCall(r: Result): Call {
  switch (r.outcome) {
    case 'clean':
      return { title: ms(r.ms!), detail: 'Clean cut', tone: 'great' };
    case 'wrong':
      return { title: 'Wrong way', detail: `You cut ${WAY[r.made!]}, the arrow pointed ${WAY[r.arrow]}`, tone: 'plain' };
    case 'early':
      return { title: 'Too early', detail: 'Wait for the pole', tone: 'plain' };
    case 'slow':
      return { title: 'Too slow', detail: 'It got away', tone: 'plain' };
  }
}

/** One thing to work on, from the round just played. */
export function sliceCoach(results: readonly Result[]): string {
  const count = (o: Result['outcome']) => results.filter((r) => r.outcome === o).length;
  if (count('early') >= 3) return 'You kept jumping the gun. Wait until you see the arrow.';
  if (count('wrong') >= 3) return 'Fast, but often the wrong way. Read the arrow first.';
  const byWay = (['down', 'left', 'right'] as const).flatMap((way) => {
    const { average, clean } = summarise(results.filter((r) => r.arrow === way));
    return average !== null && clean > 1 ? [{ way, average }] : [];
  });
  byWay.sort((a, b) => b.average - a.average);
  const [slowest, next] = byWay;
  if (slowest && next && slowest.average - next.average > 40) return `Cutting ${WAY[slowest.way]} is your slowest, at ${ms(slowest.average)}.`;
  return 'Even in every direction. Try the next level up.';
}

function sliceHud(s: SliceState, best: Best): Hud {
  const { clean, average, fastest } = summarise(s.results);
  const record = best[s.config.level];
  const last = s.phase === 'over' ? s.results.at(-1) : undefined;
  return {
    chips: [[['Pole', `${s.number}/${ROUND}`], ['Clean', String(clean)], ['Average', average === null ? '–' : ms(average)]], []],
    call: last ? sliceCall(last) : null,
    panel: s.results.length
      ? { title: average === null ? 'Nothing cut this time' : `${ms(average)} on average, ${clean} of ${ROUND} clean`, text: `${fastest === null ? '' : `Fastest ${ms(fastest)}. `}${sliceCoach(s.results)}${record ? ` Your best average is ${ms(record)}.` : ''}` }
      : { title: 'Cut on sight', text: `A bamboo pole springs up with an arrow on it. Cut the way it points, as fast as you can. ${ROUND} poles, ${LIMIT[s.config.level] / 120} s for each.${record ? ` Your best average is ${ms(record)}.` : ''}` },
  };
}

// ---------- Phones ----------

/** What one player's phone says. */
export function phoneStatus(s: GameState, me: Player): { playing: boolean; title: string; detail: string } {
  const playing = s.phase !== 'idle';
  if (s.game === 'slice') {
    const hud = sliceHud(s, {});
    if (!playing) return { playing, title: 'Ready', detail: s.results.length ? hud.panel.title : '' };
    return { playing, title: hud.call?.title ?? `Pole ${s.number}`, detail: hud.call?.detail ?? '' };
  }
  const over = matchOver(s);
  if (!playing) return { playing, title: over ? (s.score[me] >= WIN_AT ? 'You win' : 'You lose') : 'Ready', detail: over ? `${s.score[me]} to ${s.score[other(me)]}` : '' };
  const { last } = s;
  const title = `${s.score[me]} to ${s.score[other(me)]}`;
  if (s.phase === 'point' && last) return { playing, title: over ? (last.by === me ? 'You win' : 'You lose') : last.by === me ? 'Your point' : 'Their point', detail: title };
  if (s.phase === 'ready') return { playing, title: 'Ready', detail: 'Wait for the call' };
  if (isOpen(s, other(me)) && last?.kind === 'block') return { playing, title, detail: 'Strike back!' };
  return { playing, title, detail: isOpen(s, me) && last?.kind === 'block' ? 'You’re open!' : '' };
}
