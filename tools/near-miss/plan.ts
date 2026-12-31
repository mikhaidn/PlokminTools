/** What a floor is made of: a map in letters, and the things in it that move. Everything here is a pure function of time. */
import type { FighterKind } from '../topping-out/rules.ts';
import type { StageId } from '../topping-out/site.ts';

/** One letter of a map is this wide and tall. A rigger is one letter wide and two tall. */
export const TILE = 8;
export const COLS = 30;
/** As many as fit on a screen. A floor can have more: then the picture follows them up. */
export const ROWS = 17;
export const WIDE = COLS * TILE;
export const HIGH = ROWS * TILE;

/** Columns count from the left and rows from the top, as in the map. */
type Cell = readonly [col: number, row: number];
/** From this column and row to that one, both included. Whoever is in it sets something off. */
export type Zone = readonly [col0: number, row0: number, col1: number, row1: number];

export type Thing =
  /** Goes there and back, or `round` in circles of that many letters. */
  | { k: 'saw'; r?: number; to?: Cell; round?: number; ticks?: number; phase?: number }
  /** Carries people. `wide` in letters, from its anchor to the right. */
  | { k: 'lift'; wide: number; to: Cell; ticks: number; phase?: number }
  /** Hangs there until somebody is in the zone, and then doesn't. */
  | { k: 'drop'; what: 'loo' | 'beam' | 'bucket'; zone: Zone; delay?: number; hid?: boolean }
  /** Rebar that comes up out of its holes, or down out of the ceiling. */
  | { k: 'pop'; zone: Zone; way?: 'up' | 'down' | 'left' | 'right'; delay?: number }
  | { k: 'nailer'; way: 'up' | 'down' | 'left' | 'right'; every: number; phase?: number; speed?: number }
  /** A live wire from its anchor to there. Without `off` it is always on. */
  | { k: 'wire'; to: Cell; on?: number; off?: number; phase?: number }
  /** Break all of them and the gate opens. */
  | { k: 'target' };

export interface Floor {
  name: string;
  hour: StageId;
  /** What the foreman has to say about it beforehand. */
  note: string;
  /** Special does nothing here: no winch, no rivets. */
  legs?: boolean;
  /**
   * `#` concrete, `%` concrete with an edge to hold on to, `=` a plank, `~` a loose one, `,` something that only looks
   * like concrete, `?` glass, `^` `v` `<` `>` rebar, `G` the gate, `S` the start, `H` the hook, and small letters for `things`.
   */
  map: readonly string[];
  things?: Readonly<Record<string, Thing>>;
  /** Where the hook goes when somebody gets this close to it, in letters. It has only so many places to go. */
  shy?: { near: number; spots: readonly Cell[] };
  /** Wet concrete comes up from below, from this tick on, this much a tick. */
  flood?: { from: number; speed: number };
  /** What is different when somebody else climbs it. */
  instead?: Partial<Record<FighterKind, Partial<Omit<Floor, 'instead'>>>>;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** Something to stand on. */
export interface Top {
  x0: number;
  x1: number;
  y: number;
  thin: boolean;
  /** Which loose piece it is, or which lift. */
  loose: number | null;
  lift: number | null;
  gate: boolean;
  /** Is there, but not to be seen. */
  glass: boolean;
}
/** An edge that can be held, with the whole top it belongs to. */
export interface Hold {
  side: 1 | -1;
  x: number;
  y: number;
  top: number;
}
export type Way = 'up' | 'down' | 'left' | 'right';
export type Placed<K extends Thing['k'] = Thing['k']> = Extract<Thing, { k: K }> & { x: number; y: number; id: number };

/** `deep` is how thick a fake one has to look, to look like what is beside it. */
export type Loose = Box & { fake: boolean; deep: number };

export interface Plan {
  floor: Floor;
  /** How tall it is, in letters and in units. */
  rows: number;
  high: number;
  solids: readonly Box[];
  gates: readonly Box[];
  glass: readonly Box[];
  tops: readonly Top[];
  /** Loose pieces. `fake` ones look like concrete. */
  loose: readonly Loose[];
  holds: readonly Hold[];
  rebar: readonly (Box & { way: Way })[];
  things: readonly Placed[];
  /** How far each nailer reaches, and how far down each drop falls. By `id`. */
  reach: readonly number[];
  start: { x: number; y: number };
  spots: readonly { x: number; y: number }[];
}

export const inZone = ([c0, r0, c1, r1]: Zone, rows: number, x: number, y: number): boolean => x >= c0 * TILE && x <= (c1 + 1) * TILE && y >= (rows - r1 - 1) * TILE && y < (rows - r0) * TILE;

const REBAR: Readonly<Record<string, Way>> = { '^': 'up', v: 'down', '<': 'left', '>': 'right' };
const AHEAD: Readonly<Record<Way, readonly [number, number]>> = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
/** What rebar takes up of its letter. It is kinder than it looks. */
export function spikes(b: Box, way: Way, out = 1): Box {
  const long = 5.6 * out;
  const side = 1.3;
  if (way === 'up') return { x0: b.x0 + side, x1: b.x1 - side, y0: b.y0, y1: b.y0 + long };
  if (way === 'down') return { x0: b.x0 + side, x1: b.x1 - side, y0: b.y1 - long, y1: b.y1 };
  if (way === 'left') return { x0: b.x1 - long, x1: b.x1, y0: b.y0 + side, y1: b.y1 - side };
  return { x0: b.x0, x1: b.x0 + long, y0: b.y0 + side, y1: b.y1 - side };
}

export function planOf(floor: Floor): Plan {
  const rowsHere = floor.map.length;
  const middle = (col: number, row: number): { x: number; y: number } => ({ x: (col + 0.5) * TILE, y: (rowsHere - row - 0.5) * TILE });
  const cellBox = (col: number, row: number): Box => ({ x0: col * TILE, x1: (col + 1) * TILE, y0: (rowsHere - row - 1) * TILE, y1: (rowsHere - row) * TILE });
  const at = (col: number, row: number) => floor.map[row]?.[col] ?? '.';
  const hard = (col: number, row: number) => '#%?G'.includes(at(col, row));
  const cells = floor.map.flatMap((line, row) => [...line].map((ch, col) => ({ ch, col, row })));
  if (rowsHere < ROWS || floor.map.some((line) => line.length !== COLS)) throw new Error(`${floor.name}: the map has to be ${COLS} wide, and at least ${ROWS} high`);
  const find = (ch: string) => cells.filter((c) => c.ch === ch);
  const only = (ch: string) => {
    const [c, more] = find(ch);
    if (!c || more) throw new Error(`${floor.name}: there has to be one ${ch}`);
    return c;
  };

  /** As few boxes as it takes, near enough: rows first, then rows of the same width on top of each other. */
  const boxes = (kinds: string): Box[] => {
    const open: Box[] = [];
    for (let row = 0; row < rowsHere; row++) {
      for (let col = 0; col < COLS; col++) {
        if (!kinds.includes(at(col, row))) continue;
        const from = col;
        while (col + 1 < COLS && kinds.includes(at(col + 1, row))) col++;
        const box = { ...cellBox(from, row), x1: (col + 1) * TILE };
        const above = open.find((b) => b.x0 === box.x0 && b.x1 === box.x1 && b.y0 === box.y1);
        if (above) above.y0 = box.y0;
        else open.push(box);
      }
    }
    return open;
  };

  const tops: Top[] = [];
  const holds: Hold[] = [];
  const loose: Loose[] = [];
  const rows = (kinds: string, bare: boolean, make: (from: number, to: number, row: number) => void) => {
    for (let row = 0; row < rowsHere; row++)
      for (let col = 0; col < COLS; col++) {
        const fits = (c: number) => c < COLS && kinds.includes(at(c, row)) && !(bare && hard(c, row - 1));
        if (!fits(col)) continue;
        const from = col;
        while (fits(col + 1)) col++;
        make(from, col, row);
      }
  };
  const top = (from: number, to: number, row: number): Top => ({ x0: from * TILE, x1: (to + 1) * TILE, y: (rowsHere - row) * TILE, thin: false, loose: null, lift: null, gate: false, glass: false });
  rows('#%?', true, (from, to, row) => {
    const t = { ...top(from, to, row), glass: at(from, row) === '?' };
    if (floor.map[row]!.slice(from, to + 1).includes('?') && /[#%]/.test(floor.map[row]!.slice(from, to + 1))) throw new Error(`${floor.name}: glass next to concrete gives itself away at ${from}, ${row}`);
    for (const [col, side] of [[from, -1], [to, 1]] as const) {
      if (at(col, row) !== '%') continue;
      if ([-1, 0, 1].some((down) => hard(col + side, row + down)) || hard(col, row - 1) || hard(col, row - 2)) throw new Error(`${floor.name}: no room to hang at ${col}, ${row}`);
      holds.push({ side, x: side < 0 ? t.x0 : t.x1, y: t.y, top: tops.length });
    }
    tops.push(t);
  });
  rows('G', true, (from, to, row) => tops.push({ ...top(from, to, row), gate: true }));
  rows('=', false, (from, to, row) => tops.push({ ...top(from, to, row), thin: true }));
  for (const { ch, col, row } of cells) {
    if (ch !== '~' && ch !== ',') continue;
    tops.push({ ...top(col, col, row), thin: ch === '~', loose: loose.length });
    // As thick as the concrete at the end of the row it is in.
    let side = col;
    while (at(side, row) === ch) side--;
    loose.push({ ...cellBox(col, row), fake: ch === ',', deep: hard(side, row + 1) ? TILE * 2 : TILE });
  }

  const things: Placed[] = [];
  for (const { ch, col, row } of cells) {
    if (!/[a-uw-z]/.test(ch)) continue;
    const thing = floor.things?.[ch];
    if (!thing) throw new Error(`${floor.name}: nothing says what ${ch} is`);
    const id = things.length;
    things.push({ ...thing, ...middle(col, row), id });
    if (thing.k === 'lift') tops.push({ x0: col * TILE, x1: (col + thing.wide) * TILE, y: (rowsHere - row) * TILE, thin: true, loose: null, lift: id, gate: false, glass: false });
  }
  const reach = things.map((t) => {
    if (t.k !== 'nailer' && t.k !== 'drop') return 0;
    const [dx, dy] = AHEAD[t.k === 'drop' ? 'down' : t.way];
    let [col, row] = [Math.floor(t.x / TILE), rowsHere - 1 - Math.floor(t.y / TILE)];
    let far = 0;
    // A nailer sits in the wall, so its own letter doesn't count.
    do {
      col += dx;
      row -= dy;
      far += TILE;
    } while (col >= 0 && col < COLS && row >= 0 && row < rowsHere && !hard(col, row));
    return far - TILE / 2;
  });

  const start = only('S');
  const hook = only('H');
  if (!hard(start.col, start.row + 1)) throw new Error(`${floor.name}: S has to stand on something`);
  return {
    floor, rows: rowsHere, high: rowsHere * TILE, tops, holds, loose, things, reach,
    solids: boxes('#%'),
    gates: boxes('G'),
    glass: find('?').map(({ col, row }) => cellBox(col, row)),
    rebar: cells.filter(({ ch }) => ch in REBAR).map(({ ch, col, row }) => ({ ...cellBox(col, row), way: REBAR[ch]! })),
    start: { x: (start.col + 0.5) * TILE, y: (rowsHere - start.row - 1) * TILE },
    spots: [middle(hook.col, hook.row), ...(floor.shy?.spots ?? []).map(([c, r]) => middle(c, r))],
  };
}

// ---------- Where things are, `t` ticks into a try ----------

export const wayTo = (way: Way): readonly [number, number] => AHEAD[way];
/** There and back, slowest at the ends. 0 to 1. */
const swing = (t: number, ticks: number, phase = 0) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / ticks + phase));

export const SAW = 7;
export function sawAt(s: Placed<'saw'>, t: number): { x: number; y: number } {
  if (s.round) {
    const a = 2 * Math.PI * (t / (s.ticks ?? 180) + (s.phase ?? 0));
    return { x: s.x + Math.cos(a) * s.round * TILE, y: s.y + Math.sin(a) * s.round * TILE };
  }
  const k = s.to ? swing(t, s.ticks ?? 120, s.phase) : 0;
  return { x: s.x + (s.to?.[0] ?? 0) * TILE * k, y: s.y - (s.to?.[1] ?? 0) * TILE * k };
}
/** How far a lift is from where it is drawn on the map. */
export function liftAt(l: Placed<'lift'>, t: number): { x: number; y: number } {
  const k = swing(t, l.ticks, l.phase);
  return { x: l.to[0] * TILE * k, y: -l.to[1] * TILE * k };
}

export const DROPS = { loo: { w: 11, h: 19 }, beam: { w: 26, h: 5 }, bucket: { w: 7, h: 7 } } as const;
const HEAVY = { pull: 0.2, most: 5.2 };
/** The middle of what falls, `since` ticks after it was set off, or null once it has landed. Before that it hangs. */
export function dropAt(d: Placed<'drop'>, far: number, since: number | null): { x: number; y: number; falling: boolean } | null {
  const t = since === null ? 0 : Math.max(0, since - (d.delay ?? 6));
  const gain = HEAVY.most / HEAVY.pull;
  const fell = t < gain ? (HEAVY.pull * t * t) / 2 : HEAVY.most * (t - gain / 2);
  return fell > far - DROPS[d.what].h / 2 ? null : { x: d.x, y: d.y - fell, falling: t > 0 };
}
/** How far out popping rebar is, 0 to 1. */
export const popOut = (p: Placed<'pop'>, since: number | null): number => (since === null ? 0 : Math.min(1, Math.max(0, (since - (p.delay ?? 8)) / 3)));

export const NAIL_SPEED = 2.1;
export function nailsAt(n: Placed<'nailer'>, far: number, t: number): { x: number; y: number }[] {
  const [dx, dy] = AHEAD[n.way];
  const speed = n.speed ?? NAIL_SPEED;
  const nails = [];
  for (let from = (n.phase ?? 0) * n.every; from <= t; from += n.every) {
    const gone = (t - from) * speed + TILE / 2;
    if (gone < far) nails.push({ x: n.x + dx * gone, y: n.y + dy * gone });
  }
  return nails;
}

/** 1 while a wire is live, and 0 to 1 just before it is, as a warning. */
export function wireAt(w: Placed<'wire'>, t: number): number {
  if (!w.off) return 1;
  const all = (w.on ?? 60) + w.off;
  const now = (((t + (w.phase ?? 0) * all) % all) + all) % all;
  return now < (w.on ?? 60) ? 1 : Math.max(0, 1 - (all - now) / 20) * 0.9;
}
export const wireEnd = (w: Placed<'wire'>): { x: number; y: number } => ({ x: w.x + w.to[0] * TILE, y: w.y - w.to[1] * TILE });

/** How high the wet concrete stands. */
export const floodAt = ({ flood }: Floor, t: number): number => (flood ? Math.max(-8, (t - flood.from) * flood.speed - 8) : -99);
