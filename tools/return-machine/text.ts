/** What the machine says about a ball or a set, and the settings it remembers. Pure. */
import { playerName } from '../../src/motion/names.ts';
import type { SwingFeel } from '../../src/motion/swing.ts';
import { COURT } from './tennis/physics.ts';
import type { GameState } from './tennis/game.ts';
import { SET_SIZE, summarise, type Config, type Player, type Result, type SimState } from './tennis/sim.ts';
import { alone, isReal, LIVES, matchOver, WIN_AT, type Fault, type WallState } from './tennis/wall.ts';

const early = (ms: number) => (Math.abs(ms) < 15 ? 'perfect timing' : `${Math.round(Math.abs(ms))} ms ${ms < 0 ? 'early' : 'late'}`);

export function callFor(r: Result): { title: string; detail: string } {
  const detail = r.timing === null ? '' : [early(r.timing), r.kmh ? `${Math.round(r.kmh)} km/h` : '', r.spin].filter(Boolean).join(', ');
  switch (r.outcome) {
    case 'target':
      return { title: 'On target, 3 points', detail };
    case 'in':
      return { title: 'In, 1 point', detail };
    case 'out':
      return { title: Math.abs(r.landed?.x ?? 0) > COURT.halfWidth ? 'Wide' : 'Long', detail };
    case 'net':
      return { title: 'Into the net', detail };
    case 'miss':
      if (r.timing === null) return { title: 'No swing', detail: 'Swing as the ball reaches you' };
      return { title: r.timing < 0 ? 'Too early' : 'Too late', detail };
  }
}

export interface Coaching {
  title: string;
  text: string;
  /** Milliseconds of steady lateness that look like the screen's fault, or 0. */
  maybeLag: number;
}

export function median(values: readonly number[]): number | null {
  return values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]! : null;
}

/** Late by a similar amount almost every time is how a laggy TV looks from here. */
function steadyLateness(timings: readonly number[]): number {
  const middle = median(timings) ?? 0;
  const steady = timings.filter((t) => Math.abs(t - middle) < 45).length >= timings.length * 0.7;
  return middle > 35 && steady && timings.length >= SET_SIZE / 2 ? Math.round(middle) : 0;
}

/** One thing to work on, from the set just played. */
export function coach(results: readonly Result[]): Coaching {
  const s = summarise(results);
  const title = `${s.points} points, ${s.returned} of ${results.length} back in`;
  const facts = s.returned ? ` Fastest return ${Math.round(s.fastest)} km/h, best streak ${s.bestStreak}.` : '';
  const timings = results.flatMap((r) => (r.timing === null ? [] : [r.timing]));
  if (s.timing === null) return { title, text: `No swings reached the machine. Swing as the ball gets to you.${facts}`, maybeLag: 0 };

  const maybeLag = steadyLateness(timings);
  if (maybeLag) return { title, text: `You were about ${maybeLag} ms late nearly every time. A TV can add that much delay by itself.${facts}`, maybeLag };
  const long = results.filter((r) => r.outcome === 'out' && Math.abs(r.landed?.x ?? 0) <= COURT.halfWidth).length;
  if (s.timing > 35) return { title, text: `You were mostly late. Start your swing as the ball bounces.${facts}`, maybeLag: 0 };
  if (s.timing < -35) return { title, text: `You were mostly early. Let the ball come to you.${facts}`, maybeLag: 0 };
  if (long >= 3) return { title, text: `${long} went long. Swing up the back of the ball for topspin, or swing easier.${facts}`, maybeLag: 0 };
  return { title, text: `Your timing is centred. Now use it: a touch early or late steers the ball to a corner.${facts}`, maybeLag: 0 };
}

export interface Settings {
  config: Config;
}

export function readSettings(json: string | null): Settings {
  let raw: { config?: Partial<Config> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const pick = <T extends string>(value: unknown, options: readonly T[]): T => options.find((o) => o === value) ?? options[0]!;
  const c = raw.config ?? {};
  return {
    config: {
      game: pick(c.game, ['return', 'wall', 'practice']),
      players: c.players === 2 ? 2 : 1,
      racket: pick(c.racket, ['real', 'swung']),
      level: pick(c.level, ['rally', 'club', 'tour']),
      spin: pick(c.spin, ['mix', 'flat', 'kick', 'slice']),
      place: pick(c.place, ['mix', 'wide', 'body', 't']),
      hand: pick(c.hand, ['right', 'left']),
    },
  };
}

// ---------- Wall game ----------

const FAULTS: Record<Fault, (ms: number) => string> = {
  late: (ms) => `swung ${ms} ms late`,
  early: (ms) => `swung ${ms} ms early`,
  'no-swing': () => 'didn’t swing',
  beaten: () => 'couldn’t reach it',
  low: () => 'hit below the line',
  high: () => 'hit over the wall',
  wide: () => 'hit wide of the wall',
  out: () => 'landed it out',
  short: () => 'hit the floor first',
  edge: () => 'held the racket edge-on. Turn its face to the ball',
  past: () => 'let it go by',
};

/** `me` words it for that player's own phone. */
export function wallCall(s: WallState, me?: Player): { title: string; detail: string } {
  if (!s.end) return { title: '', detail: '' };
  const { player, fault, timing } = s.end;
  const what = FAULTS[fault](Math.round(Math.abs(timing ?? 0)));
  // Without a moment to be early or late for, the face is what went wrong.
  const tip = fault === 'short' && isReal(s) ? '. Tip the face up a little' : '';
  if (alone(s)) return { title: s.shots ? `Rally of ${s.shots}` : 'Have another go', detail: `You ${what}${tip}` };
  const winner: Player = player === 0 ? 1 : 0;
  const won = matchOver(s);
  const title = me === undefined ? (won ? `${playerName(winner)} wins` : `Point to ${playerName(winner)}`) : won ? (me === winner ? 'You win' : 'You lose') : me === winner ? 'Your point' : 'Their point';
  return { title, detail: `${me === player ? 'You' : playerName(player)} ${what}` };
}

// ---------- Everything around the court ----------

export interface Hud {
  chips: readonly (readonly [label: string, value: string])[];
  call: { title: string; detail: string; tone: 'great' | 'good' | 'plain' } | null;
  dots: readonly { timing: number; good: boolean; player: Player }[];
  /** Shown between games. */
  panel: Coaching;
}

const INTRO: Record<'return' | 'practice' | 'solo' | 'duo', Coaching> = {
  return: { title: 'Return ten serves', text: 'Swing as the ball reaches you. Land it in the marked circle for 3 points, anywhere in for 1.', maybeLag: 0 },
  practice: { title: 'Hit against the wall', text: 'No lines and nothing to lose. Every ball that comes back is yours again, for as long as you like.', maybeLag: 0 },
  solo: { title: 'Keep the rally going', text: `Hit the wall above the line. The ball may bounce once before you hit it again. ${LIVES} misses and it’s over.`, maybeLag: 0 },
  duo: { title: `First to ${WIN_AT}`, text: 'Take turns hitting the wall above the line. The ball may bounce once. The ring takes the colour of whoever is next.', maybeLag: 0 },
};

export function hudFor(s: GameState): Hud {
  return s.game === 'return' ? returnHud(s) : wallHud(s);
}

function returnHud(s: SimState): Hud {
  const totals = summarise(s.results);
  const last = s.phase === 'over' ? s.results.at(-1) : undefined;
  return {
    chips: [['Ball', `${s.number}/${SET_SIZE}`], ['Points', String(totals.points)], ['Streak', String(totals.streak)]],
    call: last ? { ...callFor(last), tone: last.outcome === 'target' ? 'great' : last.outcome === 'in' ? 'good' : 'plain' } : null,
    dots: s.results.flatMap((r) => (r.timing === null ? [] : [{ timing: r.timing, good: r.points > 0, player: 0 as const }])),
    panel: s.results.length ? coach(s.results) : INTRO.return,
  };
}

function wallHud(s: WallState): Hud {
  const practice = s.game === 'practice';
  const solo = alone(s);
  const over = matchOver(s);
  const maybeLag = steadyLateness(s.timings.map((t) => t.timing));
  const hint = maybeLag ? ` Swings were about ${maybeLag} ms late nearly every time. A TV can add that much delay by itself.` : '';
  const winner: Player = s.score[0] > s.score[1] ? 0 : 1;
  const finished: Coaching = practice
    ? { title: `Longest rally: ${s.longest}`, text: `Chop down for backspin, and watch it dig in where it lands.${hint}`, maybeLag }
    : solo
    ? { title: `Longest rally: ${s.longest}`, text: `Backspin drops the ball short, curve drags it wide.${hint}`, maybeLag }
    : { title: `${playerName(winner)} wins, ${Math.max(...s.score)} to ${Math.min(...s.score)}`, text: `Longest rally: ${s.longest} hits.${hint}`, maybeLag };
  return {
    chips: practice
      ? [['Rally', String(s.shots)], ['Best', String(s.longest)], ['Last hit', s.lastHit ? `${Math.round(s.lastHit.kmh)} km/h${s.lastHit.spin ? ` ${s.lastHit.spin}` : ''}` : '–']]
      : solo
      ? [['Rally', String(s.shots)], ['Best', String(s.longest)], ['Misses', `${s.score[1]}/${LIVES}`]]
      : [[playerName(0), String(s.score[0])], [playerName(1), String(s.score[1])], ['Rally', String(s.shots)]],
    call: s.phase === 'over' && s.end ? { ...wallCall(s), tone: over ? 'great' : 'plain' } : null,
    dots: s.timings,
    panel: over || (practice && s.longest) ? finished : INTRO[practice ? 'practice' : solo ? 'solo' : 'duo'],
  };
}

/** What one player's phone says. */
export function phoneStatus(s: GameState, me: Player): { playing: boolean; title: string; detail: string } {
  const playing = s.phase !== 'idle';
  const hud = hudFor(s);
  if (!playing) return { playing, title: 'Ready', detail: Object.values(INTRO).includes(hud.panel) ? '' : hud.panel.title };
  if (s.game === 'return') return { playing, title: hud.call?.title ?? `Ball ${s.number}`, detail: hud.call?.detail ?? '' };
  if (s.phase === 'over') return { playing, ...wallCall(s, me) };
  if (s.game === 'practice') return { playing, title: `Rally ${s.shots}`, detail: s.shots && s.lastHit ? [s.lastHit.timing === null ? `${Math.round(s.lastHit.kmh)} km/h` : early(s.lastHit.timing), s.lastHit.spin].filter(Boolean).join(', ') : '' };
  if (alone(s)) return { playing, title: `Rally ${s.shots}`, detail: '' };
  return { playing, title: `${s.score[me]} to ${s.score[me === 0 ? 1 : 0]}`, detail: s.shots ? `Rally ${s.shots}` : s.turn === me ? 'You hit first' : 'They hit first' };
}

// ---------- Tuning, on the phone ----------

/** What the game learned from somebody's normal swings. */
export function learned(feel: SwingFeel): string[] {
  const normal = Math.round((feel.full - feel.none) / 10) * 10;
  const roll = Math.round(Math.abs(feel.roll));
  const rise = Math.round(Math.abs(feel.rise));
  return [
    `Your normal swing turns at about ${normal}° a second. That now hits at medium pace.`,
    `Anything under ${Math.round(feel.peak / 10) * 10}° a second, such as taking the racket back, isn’t a swing.`,
    roll > 10 ? `Your wrist rolls about ${roll}° by itself, so only more or less than that curves the ball.` : 'Your wrist stays steady, so rolling it curves the ball.',
    rise > 10 ? `Your swing ${feel.rise > 0 ? 'climbs' : 'drops'} about ${rise}° by itself, and that is now a flat shot.` : 'You swing level, and that is a flat shot.',
  ];
}

/** The timing of this phone's own swing, out of what the screen says about a ball. */
export function swingOutcome(title: string, detail: string): string | null {
  const own = /^(?:You swung )?(?:perfect timing|\d+ ms (?:early|late))/.exec(detail)?.[0];
  return own ? `${/^(?:On target|In|Wide|Long|Into the net|Too early|Too late)/.exec(title)?.[0] ?? ''} ${own}`.trim() : null;
}
