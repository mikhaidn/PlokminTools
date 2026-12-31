/** A whole fight as a message, so that a phone can run it too: see src/motion/mirror.ts. It comes from another device, so it is checked. */
import { ACTS, type Act, type Fight, type Fighter, type Shot } from './fight.ts';
import { MOVES, SHOT_KINDS } from './moves.ts';
import { ALL_BUTTONS, BUTTONS, FIGHTERS, isFighter, MOST, STOCKS, type Input, type Kind, type Pad, type Player } from './rules.ts';
import { STAGE_IDS, STAGES, type Site, type StageId } from './site.ts';
import { ALL_TARGETS, type Run } from './targets.ts';

/** Everything the next tick depends on. What has happened already is left out. */
export const packFight = ({ events, site, ...s }: Fight): object => ({ ...s, site: [site.stage, STAGES[site.stage].sites.indexOf(site)] });

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Fields) : null);
const MANY = Number.MAX_SAFE_INTEGER;
const num = (v: unknown, lo = -MANY, hi = MANY): v is number => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v);
const count = (v: unknown): v is number => whole(v, 0, MANY);
const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const nullOr = (v: unknown, fine: (v: unknown) => boolean): boolean => v === null || fine(v);
const all = (v: unknown, names: readonly string[], fine: (v: unknown) => boolean): v is Fields => {
  const f = fields(v);
  return f !== null && names.every((name) => fine(f[name]));
};
const pick = <T>(from: object, names: readonly (keyof T)[]): T => Object.fromEntries(names.map((name) => [name, (from as T)[name]])) as T;

const isPlayer = (v: unknown): v is Player => whole(v, 0, MOST - 1);
const KINDS: readonly Kind[] = [...FIGHTERS, 'sandbag', 'nobody'];
const isPad = (v: unknown): v is Pad => all(v, ['x', 'y', 'cx', 'cy'], (n) => num(n, -1, 1)) && whole(v.b, 0, ALL_BUTTONS);

const NUMBERS = ['t', 'wait', 'x', 'y', 'vx', 'vy', 'kx', 'ky', 'jumps', 'damage', 'stocks', 'shield', 'freeze', 'safe', 'cool', 'struck', 'charge', 'flickX', 'flickY', 'flickC'] as const;
const FLAGS = ['fast', 'stalled', 'walled', 'slid'] as const;
const REST_OF_IT = ['kind', 'act', 'move', 'face', 'floor', 'launch', 'partner', 'aim', 'hook', 'pad', 'hands', 'swipe', 'since', 'combo'] as const;
const FIGHTER: readonly (keyof Fighter)[] = [...NUMBERS, ...FLAGS, ...REST_OF_IT];

function readFighter(v: unknown, floors: number): Fighter | null {
  if (!all(v, NUMBERS, (n) => num(n)) || !all(v, FLAGS, (flag) => typeof flag === 'boolean')) return null;
  const f = v as Fields;
  const point = (p: unknown) => all(p, ['x', 'y'], (n) => num(n));
  const fine =
    oneOf(KINDS, f.kind) && oneOf<Act>(ACTS, f.act) && nullOr(f.move, (m) => typeof m === 'string' && Object.hasOwn(MOVES, m)) && (f.act !== 'move' || f.move !== null) &&
    (f.face === 1 || f.face === -1) && nullOr(f.floor, (n) => whole(n, 0, floors - 1)) && nullOr(f.launch, (l) => all(l, ['speed', 'angle'], (n) => num(n))) &&
    nullOr(f.partner, isPlayer) && point(f.aim) && whole(f.hook, -1, 1) && isPad(f.pad) && Array.isArray(f.hands) && f.hands.length === 3 && f.hands.every(isPad) &&
    point(f.swipe) && Array.isArray(f.since) && f.since.length === BUTTONS.length && f.since.every((n) => num(n)) && all(f.combo, ['hits', 'damage'], (n) => num(n));
  return fine ? pick<Fighter>(f, FIGHTER) : null;
}

function readSite(v: unknown): Site | null {
  const [stage, size] = Array.isArray(v) ? (v as unknown[]) : [];
  return oneOf<StageId>(STAGE_IDS, stage) && whole(size, 0, 2) ? STAGES[stage].sites[size]! : null;
}

export function readFight(data: unknown): Fight | null {
  const s = fields(data);
  const site = readSite(s?.site);
  if (!s || !site || !oneOf(['idle', 'ready', 'play', 'over'] as const, s.phase) || !count(s.tick) || !num(s.clock) || !whole(s.stocks, 1, STOCKS) || typeof s.practice !== 'boolean' || !nullOr(s.winner, isPlayer)) return null;
  if (!nullOr(s.run, (run) => all(run, ['left'], (n) => whole(n, 0, ALL_TARGETS)) && all(run, ['ticks'], count))) return null;
  if (!Array.isArray(s.fighters) || s.fighters.length < 2 || s.fighters.length > MOST || !Array.isArray(s.shots) || s.shots.length > 100) return null;
  const fighters = s.fighters.map((f) => readFighter(f, site.floors.length));
  if (!fighters.every((f) => f !== null) || fighters.some((f) => f.partner !== null && f.partner >= fighters.length) || (s.winner !== null && (s.winner as Player) >= fighters.length)) return null;
  if (!s.shots.every((shot) => all(shot, ['x', 'y', 'vx', 'life'], (n) => num(n)) && isPlayer(shot.owner) && oneOf(SHOT_KINDS, shot.kind))) return null;
  const said = fields(s.said);
  if (!said || Object.keys(said).length > 500 || !Object.values(said).every(count)) return null;
  return {
    tick: s.tick, phase: s.phase, clock: s.clock, stocks: s.stocks, practice: s.practice, run: s.run as Run | null, site, fighters,
    shots: s.shots as Shot[], winner: s.winner as Player | null, events: [], said: said as Record<string, number>,
  };
}

export function readInput(data: unknown): Input | null {
  const i = fields(data);
  switch (i?.k) {
    case 'stop':
    case 'reset':
      return { k: i.k };
    case 'stage':
      return oneOf<StageId>(STAGE_IDS, i.stage) ? { k: 'stage', stage: i.stage } : null;
    case 'start': {
      const { kinds, stage, stocks } = i;
      if (!Array.isArray(kinds) || kinds.length < 2 || kinds.length > MOST || !kinds.every((kind) => oneOf(KINDS, kind))) return null;
      if (!(stage === undefined || oneOf<StageId>(STAGE_IDS, stage)) || !(stocks === undefined || whole(stocks, 1, STOCKS))) return null;
      return { k: 'start', kinds: kinds as Kind[], ...(stage && { stage }), ...(stocks && { stocks }) };
    }
    case 'fighter':
      return isPlayer(i.player) && isFighter(i.kind) ? { k: 'fighter', player: i.player, kind: i.kind } : null;
    case 'pad': {
      const { player, pad, hand = 0 } = i;
      return isPlayer(player) && isPad(pad) && (hand === 0 || hand === 1 || hand === 2) ? { k: 'pad', player, pad: pick<Pad>(pad, ['x', 'y', 'cx', 'cy', 'b']), hand } : null;
    }
    default:
      return null;
  }
}
