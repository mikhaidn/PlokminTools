/** What the machine says about a ball or a set, and the settings it remembers. Pure. */
import { COURT } from './tennis/physics.ts';
import { SET_SIZE, summarise, type Config, type Result } from './tennis/sim.ts';

const early = (ms: number) => (Math.abs(ms) < 15 ? 'perfect timing' : `${Math.round(Math.abs(ms))} ms ${ms < 0 ? 'early' : 'late'}`);

export function callFor(r: Result): { title: string; detail: string } {
  const detail = r.timing === null ? '' : [early(r.timing), r.kmh ? `${Math.round(r.kmh)} km/h` : ''].filter(Boolean).join(', ');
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

/** One thing to work on, from the set just played. */
export function coach(results: readonly Result[]): Coaching {
  const s = summarise(results);
  const title = `${s.points} points, ${s.returned} of ${results.length} back in`;
  const facts = s.returned ? ` Fastest return ${Math.round(s.fastest)} km/h, best streak ${s.bestStreak}.` : '';
  const timings = results.flatMap((r) => (r.timing === null ? [] : [r.timing]));
  if (s.timing === null) return { title, text: `No swings reached the machine. Swing as the ball gets to you.${facts}`, maybeLag: 0 };

  // Late by a similar amount almost every time is how a laggy TV looks from here.
  const steady = timings.filter((t) => Math.abs(t - s.timing!) < 45).length >= timings.length * 0.7;
  if (s.timing > 35 && steady && timings.length >= SET_SIZE / 2) {
    return { title, text: `You were about ${Math.round(s.timing)} ms late nearly every time. A TV can add that much delay by itself.${facts}`, maybeLag: Math.round(s.timing) };
  }
  const long = results.filter((r) => r.outcome === 'out' && Math.abs(r.landed?.x ?? 0) <= COURT.halfWidth).length;
  if (s.timing > 35) return { title, text: `You were mostly late. Start your swing as the ball bounces.${facts}`, maybeLag: 0 };
  if (s.timing < -35) return { title, text: `You were mostly early. Let the ball come to you.${facts}`, maybeLag: 0 };
  if (long >= 3) return { title, text: `${long} went long. Swing up the back of the ball for topspin, or swing easier.${facts}`, maybeLag: 0 };
  return { title, text: `Your timing is centred. Now use it: a touch early or late steers the ball to a corner.${facts}`, maybeLag: 0 };
}

export interface Settings {
  config: Config;
  /** Milliseconds between the simulation and what you see. */
  screenLag: number;
}

export function readSettings(json: string | null): Settings {
  let raw: { config?: Partial<Config>; screenLag?: unknown } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const pick = <T extends string>(value: unknown, options: readonly T[]): T => options.find((o) => o === value) ?? options[0]!;
  const c = raw.config ?? {};
  return {
    config: {
      level: pick(c.level, ['rally', 'club', 'tour']),
      spin: pick(c.spin, ['mix', 'flat', 'kick', 'slice']),
      place: pick(c.place, ['mix', 'wide', 'body', 't']),
      hand: pick(c.hand, ['right', 'left']),
    },
    screenLag: typeof raw.screenLag === 'number' && raw.screenLag >= 0 && raw.screenLag <= 400 ? raw.screenLag : 0,
  };
}
