/**
 * The fight as a pure `(state, inputs) -> state`, one tick at a time. `stepFight` copies what it is
 * given and works on the copy, so an old state can be gone back to when an input turns up late.
 */
import { GRAB, JAB_AGAIN, MOVES, PUMMEL, SHOT, THROWS, TOGETHER, WELD_JUMP, WINCH, WIND_UP, type Hit, type MoveName } from './moves.ts';
import { ALL_BUTTONS, bit, BUTTONS, clamp, ease, REST, STOCKS, type Button, type EventKind, type FightEvent, type Input, type Kind, type Pad, type Player } from './rules.ts';
import { centreOf, DEPTH, dropOf, heightOf, over, placeOf, siteFor, SLAB, type Site, type StageId } from './site.ts';
import { ALL_TARGETS, isUp, spotOf, TARGET_SIZE, TARGETS, type Run } from './targets.ts';

export const ACTS = [
  'stand', 'walk', 'dash', 'run', 'brake', 'crouch', 'squat', 'land', 'move',
  'shield', 'unshield', 'dodge', 'roll', 'dazed',
  'air', 'airDodge', 'helpless',
  'hurt', 'tumble', 'down', 'getUp', 'held', 'holding',
  'hang', 'climb', 'out', 'ride',
] as const;
export type Act = (typeof ACTS)[number];

export interface Fighter {
  kind: Kind;
  act: Act;
  /** Ticks since `act` began. */
  t: number;
  /** How long this landing, stun or hold lasts. */
  wait: number;
  move: MoveName | null;
  x: number;
  y: number;
  /** Their own speed, and what they were hit with. */
  vx: number;
  vy: number;
  kx: number;
  ky: number;
  face: 1 | -1;
  /** What they stand on. */
  floor: number | null;
  /** Jumps left in the air. */
  jumps: number;
  damage: number;
  stocks: number;
  shield: number;
  /** Ticks of standing still because a hit has just landed. */
  freeze: number;
  /** What sends them flying when that is over. */
  launch: { speed: number; angle: number } | null;
  /** Ticks that nothing can hit them. */
  safe: number;
  /** Ticks before they can take hold of the edge again. */
  cool: number;
  fast: boolean;
  /** Has used the weld to stop falling since leaving the ground. */
  stalled: boolean;
  /** Which groups of the current move have landed on whom, a bit each: see `blow`. */
  struck: number;
  /** Ticks a heavy hit has been held back. While holding somebody, ticks into a knee. */
  charge: number;
  /** Whom they hold, or who holds them. It only counts while both sides say so: see `captive`. */
  partner: Player | null;
  /** Which way the winch goes. */
  aim: { x: number; y: number };
  /** Which edge the winch has hold of. */
  hook: 1 | -1 | 0;
  /** Everything their controller says, and the parts it says it in. */
  pad: Pad;
  hands: readonly [Pad, Pad, Pad];
  /** Has slid, and the thumb is still where that swipe ended. It means nothing until it goes somewhere else. */
  slid: boolean;
  /** Where the second stick was when a button last went down: which way that press was meant. */
  swipe: { x: number; y: number };
  /** Ticks since each button went down, in the order of BUTTONS. */
  since: number[];
  /** Ticks since the stick was near the middle, across and up. */
  flickX: number;
  flickY: number;
  /** The same for the second stick, either way. */
  flickC: number;
  /** Hits in a row that they couldn't get out of. */
  combo: { hits: number; damage: number };
}

export interface Shot {
  owner: Player;
  x: number;
  y: number;
  vx: number;
  life: number;
}

export interface Fight {
  tick: number;
  phase: 'idle' | 'ready' | 'play' | 'over';
  /** Ticks left of `ready` or `over`. */
  clock: number;
  /** How many stocks each of them started with. */
  stocks: number;
  /** Alone: no stocks, and nobody to win. */
  practice: boolean;
  /** Target test, or how the last one went. */
  run: Run | null;
  site: Site;
  /** Two at least. */
  fighters: readonly Fighter[];
  shots: readonly Shot[];
  winner: Player | null;
  /** The last quarter of a second of them. */
  events: readonly FightEvent[];
  /** How many of each there have been, for their ids. */
  said: Readonly<Record<string, number>>;
}

const READY = 100;
const READY_ALONE = 50;
export const OVER = 170;
const KEEP_EVENTS = 15;

// ---------- How a rigger moves ----------
const GRAVITY = 0.13;
const FALL = 2.2;
const FAST_FALL = 3.1;
const GRIP = 0.11;
const WALK = 1.05;
const DASH = 1.9;
const DASH_TICKS = 13;
const SQUAT = 4;
const HOP = 1.95;
const JUMP = 2.95;
const AIR_JUMP = 2.8;
const DRIFT = 0.085;
const AIR_SPEED = 1.15;
const DODGE_SPEED = 2.75;
export const SHIELD = 60;
/** A press still counts this many ticks later. */
const EARLY = 6;
/** Shield pressed this shortly before landing halves the landing. */
const CLEAN = 8;
const TECH = 18;
/** Landing on your feet with nothing going on. */
const LIGHT = 3;
const BEND = (18 * Math.PI) / 180;
const DECAY = 0.051;
/** Knockback from here on knocks people over. */
const TUMBLE = 80;
const WEIGHT: Record<Kind, number> = { rigger: 100, sandbag: 106, nobody: 100 };
/** The body: from `low` to `top` above the feet, `r` around. */
export const BODY: Record<Kind, { low: number; top: number; r: number }> = { rigger: { low: 3.5, top: 13, r: 3.4 }, sandbag: { low: 4.5, top: 10.5, r: 4.6 }, nobody: { low: 0, top: 0, r: 0 } };
/** As close as two people stand. */
const ROOM = 7;
const CROUCHED = 8;
const TALL = 16;
/** This far above the slab, past its side, the winch still goes for the edge. */
const CHEST = 8;
/** Feet to edge while hanging. */
export const HANG = { x: 3.2, y: 14.5 };
const NEVER = 999;

const spawn = (x: number, kind: Kind, stocks = STOCKS): Fighter => ({
  kind, act: kind === 'nobody' ? 'out' : 'stand', t: 0, wait: 0, move: null, x, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, face: x > 0 ? -1 : 1, floor: SLAB,
  jumps: 1, damage: 0, stocks, shield: SHIELD, freeze: 0, launch: null, safe: 0, cool: 0, fast: false, stalled: false, struck: 0, charge: 0, partner: null,
  aim: { x: 0, y: 1 }, hook: 0, pad: REST, hands: [REST, REST, REST], slid: false, swipe: { x: 0, y: 0 }, since: BUTTONS.map(() => NEVER), flickX: NEVER, flickY: NEVER, flickC: NEVER, combo: { hits: 0, damage: 0 },
});

export const initialFight = (): Fight => ({
  tick: 0, phase: 'idle', clock: 0, stocks: STOCKS, practice: true, run: null, site: siteFor(2), fighters: [spawn(-24, 'rigger'), spawn(24, 'sandbag')], shots: [], winner: null, events: [], said: {},
});

// ---------- Small questions ----------

export const holds = (f: Fighter, b: Button): boolean => (f.pad.b & bit(b)) !== 0;
const age = (f: Fighter, b: Button) => f.since[BUTTONS.indexOf(b)]!;
/** Uses up a press, if there was one just now. */
function take(f: Fighter, b: Button): boolean {
  if (age(f, b) > EARLY) return false;
  f.since[BUTTONS.indexOf(b)] = NEVER;
  return true;
}
const flicked = (value: number, since: number) => Math.abs(value) >= 0.6 && since <= 5;
const go = (f: Fighter, act: Act, wait = 0) => Object.assign(f, { act, wait, t: 0, move: null });
function begin(f: Fighter, move: MoveName): void {
  Object.assign(f, { act: 'move', move, t: 0, wait: 0, struck: 0, charge: 0 });
}
export const cannotAct = (f: Fighter): boolean => f.act === 'held' || f.launch !== null || ((f.act === 'hurt' || f.act === 'tumble') && f.t < f.wait);

/** All hands together. */
const addUp = (hands: readonly Pad[]): Pad => {
  const first = (axis: 'x' | 'y' | 'cx' | 'cy') => hands.find((h) => h[axis])?.[axis] ?? 0;
  return { x: first('x'), y: first('y'), cx: first('cx'), cy: first('cy'), b: hands.reduce((b, h) => b | h.b, 0) };
};

type Way = 'none' | 'up' | 'down' | 'forward' | 'back';
function wayOf(x: number, y: number, face: number): Way {
  if (Math.max(Math.abs(x), Math.abs(y)) < 0.4) return 'none';
  if (Math.abs(y) >= Math.abs(x)) return y > 0 ? 'up' : 'down';
  return x * face > 0 ? 'forward' : 'back';
}

/** Knockback, the way platform fighters have always worked it out. */
export function knockback(hit: Pick<Hit, 'damage' | 'base' | 'growth'>, before: number, weight: number): number {
  const p = before + hit.damage;
  return ((((p / 10 + (p * hit.damage) / 20) * 200) / (weight + 100)) * 1.4 + 18) * (hit.growth / 100) + hit.base;
}

/** Pushing the stick across the way you fly bends it, by 18 degrees at most. */
export function bend(angle: number, pad: Pick<Pad, 'x' | 'y'>): number {
  const across = clamp(pad.y * Math.cos(angle) - pad.x * Math.sin(angle), -1, 1);
  return angle + BEND * Math.sign(across) * across ** 2;
}

// ---------- One tick ----------

export function stepFight(prev: Fight, inputs: readonly Input[]): Fight {
  const s = { ...prev, tick: prev.tick + 1 };
  const events = prev.events.filter((e) => s.tick - e.tick < KEEP_EVENTS);
  let said = prev.said;
  const say = (kind: EventKind, player: Player, x: number, y: number, power = 0.5, angle = Math.PI / 2, whom?: Player) => {
    const key = `${kind}-${player}`;
    said = { ...said, [key]: (said[key] ?? 0) + 1 };
    events.push({ id: `${key}-${said[key]}`, tick: s.tick, kind, player, x, y, power, angle, ...(whom !== undefined && { whom }) });
  };

  const fighters = prev.fighters.map((f) => ({ ...f, since: f.since.map((n) => (f.freeze ? n : Math.min(NEVER, n + 1))) }));
  let shots = prev.shots.map((shot) => ({ ...shot }));

  const place = (kinds: readonly Kind[], stage?: StageId) => {
    s.site = siteFor(kinds.length, stage);
    // Whoever was in the last one may be holding something already.
    const hands = kinds.map((_, p) => ({ pad: fighters[p]?.pad ?? REST, hands: fighters[p]?.hands ?? ([REST, REST, REST] as const) }));
    fighters.splice(0, fighters.length, ...kinds.map((kind, p) => ({ ...spawn(placeOf(p, kinds.length, s.site), kind, s.stocks), ...hands[p] })));
    shots = [];
  };
  const start = (kinds: readonly Kind[], stage?: StageId, stocks = STOCKS) => {
    s.stocks = stocks;
    place(kinds, stage);
    const targets = kinds.includes('nobody');
    const atOnce = kinds.includes('sandbag');
    Object.assign(s, { practice: targets || atOnce, run: targets ? { left: ALL_TARGETS, ticks: 0 } : null, winner: null, phase: atOnce ? 'play' : 'ready', clock: atOnce ? 0 : targets ? READY_ALONE : READY });
    say(atOnce ? 'go' : 'ready', 0, 0, 0);
  };
  for (const input of inputs) {
    if (input.k === 'start') start(input.kinds, input.stage, input.stocks);
    else if (input.k === 'stage') s.phase === 'idle' && place(s.fighters.map((f) => f.kind), input.stage);
    else if (input.k === 'stop') s.phase = 'idle';
    else if (input.k === 'reset' && s.run) start(['rigger', 'nobody']);
    else if (input.k === 'reset') {
      fighters.forEach((f, p) => f.kind === 'sandbag' && (fighters[p] = { ...spawn(0, 'sandbag'), face: -1 }));
    } else {
      const f = fighters[input.player];
      if (!f) continue; // in the next one
      f.hands = f.hands.map((h, i) => (i === (input.hand ?? 0) ? input.pad : h)) as unknown as Fighter['hands'];
      const pad = addUp(f.hands);
      const pressed = pad.b & ~f.pad.b & ALL_BUTTONS;
      if (pressed) f.swipe = { x: pad.cx, y: pad.cy };
      BUTTONS.forEach((b, i) => pressed & bit(b) && (f.since[i] = 0));
      // From one side straight to the other is a flick too, though it never rests in the middle.
      if (pad.x * f.pad.x < 0) f.flickX = 0;
      if (pad.y * f.pad.y < 0) f.flickY = 0;
      // So is going from a walk to flat out in one go.
      if (Math.abs(pad.x) >= 0.95 && Math.abs(pad.x) - Math.abs(f.pad.x) >= 0.3) f.flickX = 0;
      f.pad = pad;
    }
  }
  if (s.phase === 'ready' && --s.clock <= 0) {
    s.phase = 'play';
    say('go', 0, 0, 0);
  }
  if (s.phase === 'over' && --s.clock <= 0) s.phase = 'idle';

  if (s.phase === 'play' || s.phase === 'over') {
    const scene: Scene = { site: s.site, tick: s.tick, practice: s.practice, fighters };
    for (const [p, f] of fighters.entries()) {
      const say1: Say = (kind, power, angle, at = f, whom) => say(kind, p, at.x, at.y, power, angle, whom);
      f.flickX = Math.abs(f.pad.x) < 0.35 ? 0 : Math.min(NEVER, f.flickX + 1);
      f.flickY = Math.abs(f.pad.y) < 0.35 ? 0 : Math.min(NEVER, f.flickY + 1);
      f.flickC = Math.max(Math.abs(f.pad.cx), Math.abs(f.pad.cy)) < 0.35 ? 0 : Math.min(NEVER, f.flickC + 1);
      if (f.floor === null) f.since[BUTTONS.indexOf('slide')] = NEVER;
      if (Math.max(Math.abs(f.pad.x), Math.abs(f.pad.y)) < 0.35 || f.pad.x * f.aim.x < 0) f.slid = false;
      if (f.freeze > 0) {
        if (f.floor !== null) f.y = heightOf(s.site, f.floor, s.tick);
        if (--f.freeze > 0) continue;
        if (f.launch) fly(f);
      }
      f.t++;
      f.safe = Math.max(0, f.safe - 1);
      f.cool = Math.max(0, f.cool - 1);
      if (f.act !== 'shield') f.shield = Math.min(SHIELD, f.shield + 0.12);
      if (!cannotAct(f)) f.combo = f.combo.hits && f.act !== 'down' ? { hits: 0, damage: 0 } : f.combo;
      think(f, p, scene, say1);
      travel(f, scene, say1);
      if (f.act === 'move' && f.move === 'rivet' && f.t === SHOT.at) {
        shots.push({ owner: p, x: f.x + f.face * SHOT.x, y: f.y + SHOT.y, vx: f.face * SHOT.speed, life: SHOT.life });
        say1('shot');
      }
    }
    follow(fighters);
    fighters.forEach((a, p) => fighters.slice(p + 1).forEach((b) => makeRoom(a, b, s)));
    shots = meet(fighters, shots, s.site, say);
    if (s.phase === 'play') leave(fighters, s, say);
    if (s.phase === 'play' && s.run) {
      const run = { ...s.run, ticks: s.run.ticks + 1 };
      shots = smash(fighters[0]!, shots, run, say);
      s.run = run;
      if (!run.left) {
        Object.assign(s, { phase: 'over', clock: OVER });
        say('over', 0, 0, 0);
      }
    }
  }
  return { ...s, fighters, shots, events, said };
}

/** The end of the freeze: off they go. */
function fly(f: Fighter): void {
  const { speed, angle } = f.launch!;
  const way = bend(angle, f.pad);
  f.launch = null;
  Object.assign(f, { vx: 0, vy: 0, kx: Math.cos(way) * speed, ky: Math.sin(way) * speed, t: 0 });
  if (f.floor !== null && f.ky < 0) f.ky *= -0.8; // hit into the floor, and back up
  if (f.ky > 0.35) f.floor = null;
  else f.ky = 0;
}

/** Without `at` it is where they stand. */
type Say = (kind: EventKind, power?: number, angle?: number, at?: { x: number; y: number }, whom?: Player) => void;

/** What is around somebody who is about to do something. */
interface Scene {
  site: Site;
  tick: number;
  practice: boolean;
  fighters: readonly Fighter[];
}

/** Whoever this one is holding. */
function captive(f: Fighter, { fighters }: Pick<Scene, 'fighters'>): Fighter | null {
  const foe = f.partner === null ? undefined : fighters[f.partner];
  return foe?.act === 'held' && foe.partner !== null && fighters[foe.partner] === f ? foe : null;
}

// ---------- What they do ----------

function think(f: Fighter, me: Player, scene: Scene, say: Say): void {
  const { site } = scene;
  const { x, y } = f.pad;
  const grounded = f.floor !== null;
  switch (f.act) {
    case 'stand':
    case 'walk':
    case 'dash':
    case 'run':
    case 'brake':
    case 'crouch':
      return onFeet(f, site, say);
    case 'squat':
      // The crouch before a jump can still become a grab, or something upwards.
      if (take(f, 'grab') || (holds(f, 'shield') && take(f, 'hit'))) return begin(f, 'grab');
      if (meant(f) === 'up') {
        if (take(f, 'special')) return hoist(f);
        if (take(f, 'heavy')) return begin(f, 'heavyUp');
      }
      if (take(f, 'slide')) Object.assign(f, { wait: 1, aim: { ...f.swipe } });
      if (f.t < SQUAT) return;
      f.floor = null;
      if (f.wait) {
        f.slid = true;
        return skim(f, f.aim);
      }
      f.vy = holds(f, 'jump') ? JUMP : HOP;
      f.vx = clamp(f.vx * 0.75 + x * 0.7, -1.75, 1.75);
      go(f, 'air');
      say('jump', f.vy / JUMP);
      return inAir(f, say);
    case 'land':
    case 'unshield':
      if (f.t >= f.wait) onFeet(go(f, 'stand'), site, say);
      else if (f.act === 'unshield' && take(f, 'jump')) go(f, 'squat');
      return;
    case 'move':
      return during(f, scene, say);
    case 'shield':
      if (f.wait > 0) return void f.wait--;
      f.shield -= 0.26;
      if (f.shield <= 0) return broken(f, say);
      if (take(f, 'jump')) return void go(f, 'squat');
      if (take(f, 'hit') || take(f, 'grab')) return begin(f, 'grab');
      const { cx, cy } = f.pad;
      const swiped = f.flickC > 0 && f.flickC <= 5;
      const sideways = swiped && Math.abs(cx) > Math.abs(cy);
      if (swiped && !sideways && cy > 0) return begin(f, 'grab');
      if (sideways || flicked(x, f.flickX)) {
        f.face = (sideways ? cx : x) > 0 ? -1 : 1; // rolls backwards, and comes up facing the other one
        return void go(f, 'roll', 30);
      }
      if (swiped || (flicked(y, f.flickY) && y < 0)) return void go(f, 'dodge', 26);
      if (!holds(f, 'shield') && f.t > 5) go(f, 'unshield', 9);
      return;
    case 'dodge':
      if (f.t === 2) f.safe = 15;
      if (f.t >= f.wait) go(f, 'stand');
      return;
    case 'roll':
      if (f.t === 3) f.safe = 17;
      f.vx = f.t > 3 && f.t < 23 ? -f.face * 1.65 : 0;
      if (f.t >= f.wait) go(f, 'stand');
      return;
    case 'dazed':
      if (f.t >= f.wait) go(f, 'stand');
      return;
    case 'air':
      return inAir(f, say);
    case 'airDodge':
      // On glass the shield comes first and the swipe that aims it just after.
      if (f.t <= 7 && f.flickC === 1) dodgeTo(f, f.pad.cx, f.pad.cy);
      if (f.t === 3) f.safe = 25;
      if (f.t < 28) {
        f.vx *= 0.92;
        f.vy = f.vy * 0.92 + GRAVITY; // cancels the fall in `travel`
      }
      if (f.t >= 46) go(f, 'helpless');
      return;
    case 'helpless':
      return void drift(f);
    case 'hurt':
      if (f.t >= f.wait) go(f, grounded ? 'stand' : 'air');
      return;
    case 'tumble':
      if (f.t < f.wait) return;
      if (f.kind === 'sandbag') return void go(f, 'air');
      return inAir(f, say);
    case 'down':
      if (f.t < 22 || (f.t < 130 && !f.pad.b && Math.abs(x) < 0.5 && Math.abs(y) < 0.5)) return;
      f.vx = Math.abs(x) >= 0.5 ? Math.sign(x) * 2.6 : 0;
      f.safe = 22;
      return void go(f, 'getUp', 28);
    case 'getUp':
      if (f.t >= f.wait) go(f, 'stand');
      return;
    case 'holding': {
      const foe = captive(f, scene);
      if (!foe) return void go(f, 'stand');
      if (f.t >= f.wait) {
        go(f, 'land', 18);
        Object.assign(go(foe, 'land', 18), { vx: f.face * 1.4 });
        return;
      }
      if (f.charge) {
        if (f.charge === PUMMEL.at) {
          foe.damage = Math.min(999, foe.damage + PUMMEL.damage);
          foe.combo = { hits: foe.combo.hits + 1, damage: foe.combo.damage + PUMMEL.damage };
          say('hit', 0.1, 0, { x: foe.x, y: foe.y + 6 }, f.partner!);
        }
        f.charge = f.charge < PUMMEL.ticks ? f.charge + 1 : 0;
      }
      if (f.t < 6 || f.charge) return;
      // Only a direction that is new. The one you ran in with doesn't throw anybody.
      const swipe = f.flickC <= f.t ? wayOf(f.pad.cx, f.pad.cy, f.face) : 'none';
      const lean = wayOf(f.flickX <= f.t ? x : 0, f.flickY <= f.t ? y : 0, f.face);
      const way = swipe === 'none' ? lean : swipe;
      if (way !== 'none') begin(f, ({ up: 'throwUp', down: 'throwDown', forward: 'throwForward', back: 'throwBack' } as const)[way]);
      else if (take(f, 'hit') || take(f, 'heavy') || take(f, 'grab')) f.charge = 1;
      return;
    }
    case 'hang':
      if (f.t < 8) return;
      if (take(f, 'jump')) {
        f.vy = JUMP;
        f.vx = f.face * 0.5;
        f.cool = 24;
        say('jump', 1);
        return void go(f, 'air');
      }
      if (y > 0.5 || x * f.face > 0.5 || take(f, 'hit') || take(f, 'shield')) return void go(f, 'climb', 30);
      if (y < -0.5 || x * f.face < -0.5 || f.t > 420) {
        f.cool = 30;
        go(f, 'air');
      }
      return;
    case 'climb': {
      f.safe = Math.max(f.safe, 1);
      const edge = -f.face * site.floors[SLAB]!.half;
      f.y = -HANG.y * (1 - clamp(f.t / 16));
      f.x = f.t < 16 ? edge - f.face * HANG.x : edge + f.face * (-HANG.x + ((f.t - 16) / 14) * 12);
      if (f.t < f.wait) return;
      f.floor = SLAB;
      return void go(f, 'stand');
    }
    case 'out':
      if (f.kind === 'nobody' || f.t < 55 || (!scene.practice && f.stocks <= 0)) return;
      Object.assign(f, { ...spawn(placeOf(me, scene.fighters.length, site), f.kind), stocks: f.stocks, pad: f.pad, hands: f.hands, since: f.since });
      f.floor = null;
      f.y = dropOf(site) + 76;
      return void go(f, 'ride');
    case 'ride': {
      // The Sandbag is let down to where it can be reached.
      const high = dropOf(site);
      const low = f.kind === 'sandbag' ? 3 : high;
      f.y = low + (high + 76 - low) * (1 - clamp(f.t / 45)) ** 2;
      f.safe = 2;
      const move = f.pad.b || Math.abs(x) > 0.5 || Math.abs(y) > 0.5;
      if (f.t < 45 || (f.kind === 'rigger' && !move && f.t < 240)) return;
      f.safe = f.kind === 'sandbag' ? 0 : 110;
      return void go(f, 'air');
    }
  }
}

/** Which way the last press was meant: where it was swiped, or where the stick is. */
function meant(f: Fighter): Way {
  const swipe = wayOf(f.swipe.x, f.swipe.y, f.face);
  return swipe === 'none' ? wayOf(f.pad.x, f.pad.y, f.face) : swipe;
}

/** Whether the stick went over at the same moment as a hit that is `age` ticks old. */
function together(f: Fighter, way: Way, age: number): boolean {
  if (way === 'none' || wayOf(f.swipe.x, f.swipe.y, f.face) !== 'none') return false;
  const [value, since] = way === 'up' || way === 'down' ? [f.pad.y, f.flickY] : [f.pad.x, f.flickX];
  return Math.abs(value) >= 0.6 && Math.abs(since - age) <= TOGETHER;
}

const HEAVY = { none: 'heavySide', forward: 'heavySide', back: 'heavySide', up: 'heavyUp', down: 'heavyDown' } as const;

/** The winch, on its way to wherever it was swiped. */
function hoist(f: Fighter): void {
  f.aim = { ...f.swipe };
  f.hook = 0;
  begin(f, 'winch');
}

/** An air dodge down at an angle. Off the ground and straight back into it, what is left of it sideways is the slide: the flatter, the further. */
function skim(f: Fighter, way: { x: number; y: number }): void {
  go(f, 'airDodge');
  f.fast = false;
  dodgeTo(f, way.x, way.y);
}

function dodgeTo(f: Fighter, x: number, y: number): void {
  const far = Math.hypot(x, y);
  f.vx = far > 0.3 ? (x / far) * DODGE_SPEED : 0;
  f.vy = far > 0.3 ? (y / far) * DODGE_SPEED : 0;
}

function onFeet(f: Fighter, { floors }: Site, say: Say): void {
  if (f.kind === 'sandbag') return;
  const { x, y } = f.slid ? REST : f.pad;
  const way = meant(f);
  const turn = () => way === 'back' && (f.face = -f.face as 1 | -1);

  if (take(f, 'grab') || (holds(f, 'shield') && take(f, 'hit'))) return begin(f, 'grab');
  if (take(f, 'special')) {
    turn();
    if (way === 'up') return hoist(f);
    return begin(f, way === 'down' ? 'weld' : way === 'none' ? 'rivet' : 'haul');
  }
  const pressed = age(f, 'hit');
  if (take(f, 'heavy') || (together(f, way, pressed) && take(f, 'hit'))) {
    turn();
    say('swing', 0.9);
    return begin(f, HEAVY[way]);
  }
  if (age(f, 'slide') <= EARLY) return void go(f, 'squat');
  if (take(f, 'jump')) return void go(f, 'squat');
  if (take(f, 'hit')) {
    turn();
    say('swing', 0.4);
    const rushing = f.act === 'run' || (f.act === 'dash' && f.t > 3);
    return begin(f, way === 'up' ? 'up' : way === 'down' ? 'down' : rushing ? 'dashing' : way === 'none' ? 'jab' : 'side');
  }
  if (holds(f, 'shield')) return void go(f, 'shield');

  // Down lets you through a plank, and ducks anywhere else.
  if (y < -0.55 && Math.abs(x) < 0.75) {
    if (f.act !== 'crouch') go(f, 'crouch');
    if (f.t >= 6 && floors[f.floor!]!.thin) {
      f.floor = null;
      f.y -= 0.5;
      f.vy = -0.6;
      go(f, 'air');
    }
    return;
  }
  const side = Math.sign(x) as 1 | -1 | 0;
  const full = Math.abs(x) >= 0.6;
  switch (f.act) {
    case 'dash':
      if (full && side === -f.face && flicked(x, f.flickX)) {
        f.face = side as 1 | -1;
        go(f, 'dash');
      } else if (f.t >= DASH_TICKS) go(f, full && side === f.face ? 'run' : 'brake', 10);
      if (f.act === 'dash') f.vx = f.face * DASH;
      return;
    case 'run':
      if (full && side === f.face) f.vx = f.face * DASH;
      else go(f, 'brake', 10);
      return;
    case 'brake':
      if (f.t < f.wait) return;
      go(f, 'stand');
  }
  if (Math.abs(x) < 0.1) {
    if (f.act !== 'stand') go(f, 'stand');
    return;
  }
  f.face = side as 1 | -1;
  if (full && (f.flickX <= 5 || (Math.abs(x) >= 0.95 && f.act === 'walk' && f.t > 14))) {
    f.vx = f.face * DASH;
    return void go(f, 'dash');
  }
  if (f.act !== 'walk') go(f, 'walk');
  f.vx = ease(f.vx, x * WALK, 0.14);
}

/** Steering in the air, and falling faster on purpose. */
function drift(f: Fighter): void {
  const { x, y } = f.pad;
  if (Math.abs(x) >= 0.1) {
    // Whoever left the ground faster than this keeps it, until they push the other way.
    if (Math.abs(f.vx) <= AIR_SPEED || f.vx * x < 0) f.vx = ease(f.vx, x * AIR_SPEED, DRIFT);
    else f.vx = ease(f.vx, Math.sign(x) * AIR_SPEED, 0.012);
  } else f.vx = ease(f.vx, 0, 0.02);
  if (!f.fast && f.vy < 0 && y < -0.55 && f.flickY <= 5) {
    f.fast = true;
    f.vy = -FAST_FALL;
  }
}

function inAir(f: Fighter, say: Say): void {
  if (f.kind === 'sandbag') return;
  const { x, y, cx, cy } = f.pad;
  const way = meant(f);
  if (take(f, 'special')) {
    if (way === 'back') f.face = -f.face as 1 | -1;
    if (way === 'down' && !f.stalled) {
      f.vy = Math.max(0, f.vy * 0.3);
      f.vx *= 0.6;
      f.stalled = true;
    }
    f.fast = false;
    if (way === 'up') return hoist(f);
    return begin(f, way === 'down' ? 'weld' : way === 'none' ? 'rivet' : 'haul');
  }
  if (take(f, 'hit') || take(f, 'heavy') || take(f, 'grab')) {
    say('swing', 0.6);
    return begin(f, ({ none: 'airNeutral', up: 'airUp', down: 'airDown', forward: 'airForward', back: 'airBack' } as const)[way]);
  }
  if (f.jumps > 0 && take(f, 'jump')) {
    f.jumps--;
    f.vy = AIR_JUMP;
    f.vx = Math.abs(x) > 0.25 ? x * 1.1 : f.vx * 0.5;
    f.fast = false;
    say('jump', 0.7);
    return void go(f, 'air');
  }
  // Out of a tumble, shield is for landing on your feet.
  if (f.act === 'air' && take(f, 'shield')) {
    const swiped = Math.hypot(cx, cy) > 0.4;
    dodgeTo(f, swiped ? cx : x, swiped ? cy : y);
    // Straight out of a jump, sideways is meant to be a slide along the ground.
    if (f.t <= 3 && f.vx && Math.abs(f.vy) < DODGE_SPEED * 0.3) f.vy = -DODGE_SPEED;
    f.fast = false;
    return void go(f, 'airDodge');
  }
  if (f.act === 'tumble' && Math.abs(x) >= 0.6 && f.flickX <= 5) go(f, 'air');
  drift(f);
}

/** In the middle of a move. */
function during(f: Fighter, scene: Scene, say: Say): void {
  const name = f.move!;
  const m = MOVES[name];
  const { x, y } = f.pad;
  const grounded = f.floor !== null;

  // The other way round: the hit first, and the direction a moment later.
  if (name === 'jab' && f.t < TOGETHER && !f.struck) {
    const way = wayOf(x, y, f.face);
    if (together(f, way, f.t)) {
      if (way === 'back') f.face = -f.face as 1 | -1;
      return begin(f, HEAVY[way]);
    }
  }
  if (m.windUp !== undefined && f.t <= m.windUp && f.flickC === 1) {
    // Pressed first and swiped after: still time to say which way.
    const way = wayOf(f.pad.cx, f.pad.cy, f.face);
    if (HEAVY[way] !== name || way === 'back') {
      const { charge } = f;
      if (way === 'back') f.face = -f.face as 1 | -1;
      begin(f, HEAVY[way]);
      f.charge = charge;
      return;
    }
  }
  if (m.windUp === f.t && (holds(f, 'heavy') || holds(f, 'hit')) && f.charge < WIND_UP.ticks) {
    f.charge++;
    f.t--; // time stands still while it winds up
    return;
  }
  if (name === 'jab' && f.t >= JAB_AGAIN && take(f, 'hit')) {
    say('swing', 0.5);
    return begin(f, 'jab2');
  }
  if (name === 'weld') {
    if (f.t === 1) say('weld');
    if (f.t >= WELD_JUMP && (grounded || f.jumps > 0) && take(f, 'jump')) {
      if (grounded) return void go(f, 'squat');
      f.since[BUTTONS.indexOf('jump')] = 0;
      go(f, 'air');
      return inAir(f, say);
    }
  }
  if (name === 'winch') {
    if (f.t < WINCH.at) f.vx *= 0.9;
    if (f.t === WINCH.at) {
      // A swipe says where to, and the stick leans on it. Without one, it is the stick alone.
      const swiped = Math.hypot(f.aim.x, f.aim.y) > 0.4;
      const [ax, ay] = swiped ? [f.aim.x + x * 0.7, f.aim.y + y * 0.7] : [x, y];
      const far = Math.hypot(ax, ay);
      f.aim = far > 0.4 ? { x: ax / far, y: ay / far } : { x: 0, y: 1 };
      if (f.floor !== null && f.aim.y < 0) f.aim = { x: f.aim.x < 0 ? -1 : 1, y: 0 };
      if (Math.abs(f.aim.x) > 0.2) f.face = f.aim.x > 0 ? 1 : -1;
      if (f.aim.y > 0) f.floor = null;
      say('swing', 1);
    }
    if (reelIn(f, scene, say)) return;
    if (f.t >= WINCH.at && f.t < WINCH.until) {
      f.vx = f.aim.x * WINCH.speed;
      f.vy = f.aim.y * WINCH.speed;
    } else if (f.t === WINCH.until) {
      f.vx *= 0.35;
      f.vy *= 0.35;
    }
  }
  if (m.push && f.t >= m.push[0] && f.t <= m.push[1]) {
    f.vx = f.face * m.push[2];
    if (name === 'haul') f.vy = 0;
  } else if (name === 'haul' && f.t < m.push![0]) {
    f.vx *= 0.88;
    f.vy = Math.max(f.vy, -0.4);
  }
  if (name === 'haul' && f.t === m.push![1] + 1) f.vx = f.face * 1;

  const release = THROWS[name];
  const foe = release && f.t === release.at ? captive(f, scene) : null;
  if (release && foe) {
    const angle = (release.angle * Math.PI) / 180;
    if (name === 'throwBack') foe.x = f.x - f.face * 9;
    if (over(scene.site, SLAB, foe.x, 0) && foe.y < 0.5) foe.y = 0.5;
    strike(foe, release, f.face > 0 ? angle : Math.PI - angle, 0);
    say('throw', 0.7, f.face > 0 ? angle : Math.PI - angle);
    if (name === 'throwBack') f.face = -f.face as 1 | -1;
  }

  if (!grounded && !release && name !== 'haul' && name !== 'winch') drift(f);
  if (f.t < (m.free ?? m.ticks)) return;
  if (f.floor !== null) onFeet(go(f, 'stand'), scene.site, say);
  else if (name === 'haul' || name === 'winch') go(f, 'helpless');
  else inAir(go(f, 'air'), say);
}

/** Hooks the edge if it is near enough, and pulls. True while it has hold of it. */
function reelIn(f: Fighter, scene: Scene, say: Say): boolean {
  if (f.t < WINCH.at || f.t >= WINCH.until || f.floor !== null) return false;
  const { half } = scene.site.floors[SLAB]!;
  const side = f.hook || (f.x < 0 ? -1 : 1);
  const [dx, dy] = [side * (half + HANG.x) - f.x, -HANG.y - f.y];
  const far = Math.hypot(dx, dy);
  if (!f.hook) {
    // Past the side, or under the slab. Over it, the winch is for going up.
    const off = Math.abs(f.x) > half ? f.y < CHEST : f.y < -DEPTH;
    if (!off || far > WINCH.snap || f.cool || f.pad.y < -0.6 || isTaken(side, f, scene)) return false;
    f.hook = side;
    f.face = -side as 1 | -1;
  }
  if (isTaken(side, f, scene)) {
    f.hook = 0; // too late
    return false;
  }
  if (far <= WINCH.reel) {
    catchEdge(f, side, scene, say);
    return true;
  }
  // From under the slab, out from under it first.
  const under = f.x * side < half + 2 && f.y + TALL < -DEPTH + 1;
  f.aim = under ? { x: side, y: 0 } : { x: dx / far, y: dy / far };
  f.vx = f.aim.x * WINCH.reel;
  f.vy = f.aim.y * WINCH.reel;
  f.t = Math.min(f.t, WINCH.until - 2); // for as long as it takes
  return true;
}

/** Hanging from this edge already, besides `f`. */
const hangingAt = (side: number, f: Fighter, { fighters }: Scene) => fighters.filter((o) => o !== f && o.act === 'hang' && o.face === -side);
/** Between two, whoever has the edge keeps it. In a crowd nobody can, so the next one to come takes it from them. */
const isTaken = (side: number, f: Fighter, scene: Scene): boolean => scene.fighters.length <= 2 && hangingAt(side, f, scene).length > 0;

function catchEdge(f: Fighter, side: 1 | -1, scene: Scene, say: Say): void {
  for (const o of hangingAt(side, f, scene)) Object.assign(go(o, 'air'), { vx: side * 1.1, vy: 1.4, cool: 40 });
  Object.assign(go(f, 'hang'), { x: side * (scene.site.floors[SLAB]!.half + HANG.x), y: -HANG.y, vx: 0, vy: 0, kx: 0, ky: 0, face: -side, jumps: 1, fast: false, stalled: false, hook: 0 });
  f.safe = Math.max(f.safe, 32);
  say('ledge');
}

function broken(f: Fighter, say: Say): void {
  f.shield = SHIELD / 2;
  f.wait = 0;
  say('break', 1);
  go(f, 'dazed', 200);
}

// ---------- Where they go ----------

/** Things people don't slide off an edge doing. */
const CAREFUL: ReadonlySet<Act> = new Set<Act>(['walk', 'crouch', 'shield', 'unshield', 'dodge', 'roll', 'getUp', 'down', 'dazed', 'holding']);
/** Falling in one of these, you can catch the edge. */
const CATCHES: ReadonlySet<Act> = new Set<Act>(['air', 'helpless', 'airDodge', 'tumble']);

function travel(f: Fighter, scene: Scene, say: Say): void {
  const { site, tick } = scene;
  const { floors } = site;
  if (f.act === 'held' || f.act === 'hang' || f.act === 'climb' || f.act === 'out' || f.act === 'ride') return;
  const speed = Math.hypot(f.kx, f.ky);
  if (speed > 0) {
    const left = Math.max(0, speed - (f.floor === null ? DECAY : GRIP)) / speed;
    f.kx *= left;
    f.ky *= left;
  }
  if (f.floor !== null) {
    const pushing = f.act === 'dash' || f.act === 'run' || f.act === 'walk' || f.act === 'roll' || (f.act === 'move' && MOVES[f.move!].push && f.t <= MOVES[f.move!].push![1]);
    if (!pushing) f.vx = ease(f.vx, 0, f.act === 'crouch' ? GRIP * 0.7 : GRIP);
    f.x += f.vx + f.kx + centreOf(site, f.floor, tick) - centreOf(site, f.floor, tick - 1);
    f.y = heightOf(site, f.floor, tick);
    if (over(site, f.floor, f.x, tick)) return;
    if (CAREFUL.has(f.act)) {
      f.x = centreOf(site, f.floor, tick) + Math.sign(f.x - centreOf(site, f.floor, tick)) * floors[f.floor]!.half;
      f.vx = f.kx = 0;
      return;
    }
    f.floor = null;
    f.vy = 0;
    if (f.act !== 'move' && f.act !== 'hurt') go(f, 'air');
    return;
  }

  const flying = f.act === 'move' && f.move === 'winch' && f.t >= WINCH.at && f.t < WINCH.until;
  if (!flying) f.vy = f.fast ? -FAST_FALL : Math.max(f.vy - GRAVITY, -FALL);
  const from = { x: f.x, y: f.y };
  f.x += f.vx + f.kx;
  f.y += f.vy + f.ky;
  const falling = f.y < from.y;

  // Holding down goes past the planks, but not while flying out of control.
  const through = f.pad.y < -0.55 && !cannotAct(f) && f.act !== 'airDodge';
  for (let i = floors.length - 1; i >= 0; i--) {
    const [before, now] = [heightOf(site, i, tick - 1), heightOf(site, i, tick)];
    // A lift can come up under somebody who is hardly falling yet.
    if (f.y - from.y >= now - before || from.y < before - 0.001 || f.y > now || !over(site, i, f.x, tick) || (floors[i]!.thin && through)) continue;
    f.floor = i;
    f.y = now;
    return touchDown(f, say);
  }
  bump(f, from, floors[SLAB]!.half);
  const flight = CATCHES.has(f.act) || (f.act === 'move' && f.move === 'winch' && f.t > WINCH.at + 2);
  if (flight && f.kind === 'rigger' && !cannotAct(f) && !f.cool && f.pad.y > -0.5 && (falling || flying)) {
    const side = Math.sign(f.x) as 1 | -1;
    const out = f.x * side - floors[SLAB]!.half;
    if (!isTaken(side, f, scene) && out > 0 && out < 9 && f.y > -22 && f.y < -5 && (f.vx + f.kx) * side < 1.6) {
      catchEdge(f, side, scene, say);
    }
  }
}

/** The slab is solid from below and from the sides. */
function bump(f: Fighter, from: { x: number; y: number }, half: number): void {
  if (f.y >= -0.01 || f.y + TALL <= -DEPTH || Math.abs(f.x) >= half + 2) return;
  if (from.y + TALL <= -DEPTH + 0.01) {
    f.y = -DEPTH - TALL;
    f.vy = Math.min(0, f.vy);
    f.ky = Math.min(0, f.ky);
  } else {
    f.x = Math.sign(from.x || 1) * (half + 2);
    f.vx = 0;
    f.kx *= -0.6;
  }
}

/** Whether landing now ends this move for nothing: once the rivet is out, before a swing has begun to hit, and when it is as good as over. */
function cutShort(name: MoveName, t: number): boolean {
  if (name === 'rivet') return t > SHOT.at;
  const { hits, free } = MOVES[name];
  return name.startsWith('air') && (t < hits[0]!.from || t >= free! - 6);
}

function touchDown(f: Fighter, say: Say): void {
  const hard = Math.hypot(f.vx + f.kx, f.vy + f.ky);
  Object.assign(f, { jumps: 1, fast: false, stalled: false });
  const settle = () => Object.assign(f, { vy: 0, ky: 0 });
  if (f.act === 'hurt' || f.act === 'tumble') {
    if (f.kind === 'sandbag') {
      // It bounces while there is any life left in it.
      const up = -(f.vy + f.ky) * 0.42;
      if (up > 0.6) {
        f.floor = null;
        f.kx *= 0.7;
        f.vy = 0;
        f.ky = up;
        return say('land', clamp(hard / 4));
      }
      settle();
      say('land', 0.3);
      if (f.act === 'tumble') f.act = 'hurt';
      return;
    }
    settle();
    if (f.act === 'hurt') {
      say('land', 0.3);
      return;
    }
    Object.assign(f, { kx: 0, vx: clamp(f.vx + f.kx * 0.4, -1.5, 1.5) });
    if (age(f, 'shield') <= TECH) {
      f.since[BUTTONS.indexOf('shield')] = NEVER;
      f.vx = Math.abs(f.pad.x) > 0.5 ? Math.sign(f.pad.x) * 2.6 : 0;
      f.safe = 20;
      say('tech');
      return void go(f, 'getUp', 24);
    }
    say('land', 1);
    return void go(f, 'down');
  }
  settle();
  if (f.act === 'move') {
    if (f.move === 'winch' && f.t < WINCH.at) return;
    if (f.move === 'winch' && f.t < WINCH.until && f.aim.y > -0.2) return;
    if (cutShort(f.move!, f.t)) {
      say('land', 0.35);
      return void go(f, 'land', LIGHT);
    }
    // Specials that keep going on the ground.
    if (f.move === 'rivet' || f.move === 'weld' || (f.move === 'haul' && f.t < MOVES.haul.push![1])) return;
    const lag = MOVES[f.move!].lag ?? 8;
    const clean = age(f, 'shield') <= CLEAN;
    if (clean) f.since[BUTTONS.indexOf('shield')] = NEVER;
    say(clean ? 'clean' : 'land', 0.5);
    return void go(f, 'land', clean ? Math.floor(lag / 2) : lag);
  }
  say('land', 0.35);
  go(f, 'land', f.act === 'airDodge' ? 10 : f.act === 'helpless' ? 12 : LIGHT);
}

/** Whoever is held goes where the hands go. */
function follow(fighters: readonly Fighter[]): void {
  for (const f of fighters) {
    if (f.act !== 'held') continue;
    const by = fighters[f.partner!]!;
    const throwing = by.act === 'move' && by.move !== null && by.move in THROWS;
    if ((by.act !== 'holding' && !throwing) || captive(by, { fighters }) !== f) {
      go(f, f.floor === null ? 'air' : 'land', 10);
      continue;
    }
    const k = throwing ? clamp(by.t / THROWS[by.move!]!.at) : 0;
    const lift = by.move === 'throwUp' ? 9 * k : by.move === 'throwDown' ? 7 * Math.sin(k * Math.PI) : by.move === 'throwBack' ? 9 * Math.sin(k * Math.PI) : 1.5 * k;
    const ahead = by.move === 'throwBack' && throwing ? 9 * Math.cos(k * Math.PI) : by.move === 'throwUp' && throwing ? 9 - 7 * k : 9;
    Object.assign(f, { x: by.x + by.face * ahead, y: by.y + lift, face: -by.face, floor: by.floor, vx: 0, vy: 0, kx: 0, ky: 0 });
  }
}

/** People standing in the same spot shuffle apart, so that nobody swings past somebody they are inside of. */
function makeRoom(a: Fighter, b: Fighter, { site, tick }: Pick<Fight, 'site' | 'tick'>): void {
  const passing = (f: Fighter) => f.floor === null || f.freeze > 0 || f.act === 'roll' || f.act === 'dodge' || f.act === 'getUp' || f.act === 'held' || f.act === 'dash' || f.act === 'run';
  if (a.floor !== b.floor || passing(a) || passing(b)) return;
  const apart = b.x - a.x;
  if (Math.abs(apart) >= ROOM) return;
  const way = Math.sign(apart) || a.face;
  for (const [f, side] of [[a, -way], [b, way]] as const) if (over(site, f.floor!, f.x + side * 0.4, tick)) f.x += side * 0.4;
}

// ---------- Who gets hit ----------

/** How far a point is from an upright line between two heights. */
const toLine = (px: number, py: number, x: number, low: number, top: number) => Math.hypot(px - x, py - clamp(py, low, top));

export function touches(f: Fighter, x: number, y: number, r: number): boolean {
  const body = BODY[f.kind];
  const low = f.act === 'crouch' || f.act === 'down';
  return toLine(x, y, f.x, f.y + Math.min(body.low, low ? 3 : body.low), f.y + (low ? CROUCHED - body.r : body.top)) <= r + body.r;
}
export const shieldSize = (f: Fighter): number => 4.5 + 6 * (f.shield / SHIELD);

/** The hits of this fighter's move that can land right now, with where they are. */
export function liveHits(f: Fighter): { hit: Hit; x: number; y: number }[] {
  if (f.act !== 'move' || !f.move) return [];
  return MOVES[f.move].hits.filter((h) => f.t >= h.from && f.t <= h.to).map((hit) => ({ hit, x: f.x + f.face * hit.x, y: f.y + hit.y }));
}

/** Hurts them, and gets them ready to fly at `angle` once `freeze` is over. */
function strike(f: Fighter, hit: Pick<Hit, 'damage' | 'base' | 'growth'>, angle: number, freeze: number): number {
  const going = cannotAct(f);
  let k = knockback(hit, f.damage, WEIGHT[f.kind]);
  if (f.act === 'crouch') k *= 0.67;
  f.damage = Math.min(999, f.damage + hit.damage);
  f.combo = going && f.combo.hits ? { hits: f.combo.hits + 1, damage: f.combo.damage + hit.damage } : { hits: 1, damage: hit.damage };
  go(f, k >= TUMBLE ? 'tumble' : 'hurt', Math.floor(k * 0.4));
  Object.assign(f, { launch: { speed: k * 0.03, angle }, freeze, fast: false });
  if (!freeze) fly(f);
  return k;
}

/** The bit in `struck` for one group of hits and one person. There are never more than four groups. */
const blow = (group: number, whom: Player) => 1 << (whom * 4 + group);

function meet(fighters: readonly Fighter[], shots: Shot[], site: Site, say: (kind: EventKind, player: Player, x: number, y: number, power?: number, angle?: number, whom?: Player) => void): Shot[] {
  // Look at everybody before anybody is hit, so two hits at once both count.
  const landed: (() => void)[] = [];
  const open = (f: Fighter) => !f.safe && f.act !== 'out' && f.act !== 'ride' && f.act !== 'climb';

  const pairs = fighters.flatMap((f, p) => (f.freeze || f.act !== 'move' ? [] : fighters.flatMap((foe, q) => (q !== p && open(foe) ? [{ f, p, foe, q }] : []))));
  for (const { f, p, foe, q } of pairs) {
    for (const { hit, x, y } of liveHits(f)) {
      const group = blow(hit.group ?? 0, q);
      if (f.struck & group || foe.act === 'held') continue;
      const guarded = foe.act === 'shield';
      if (!(guarded ? Math.hypot(x - foe.x, y - foe.y - 7.5) <= hit.r + shieldSize(foe) : touches(foe, x, y, hit.r))) continue;
      f.struck |= group;
      const damage = hit.damage * (1 + (WIND_UP.more * f.charge) / WIND_UP.ticks);
      const freeze = Math.floor(damage / 3 + 4);
      const side = hit.around ? (foe.x >= f.x ? 1 : -1) : f.face;
      const flat = (hit.angle * Math.PI) / 180;
      const angle = side > 0 ? flat : Math.PI - flat;
      const spot = { x: (x + foe.x) / 2, y: (y + foe.y + 8) / 2 };
      landed.push(() => {
        f.freeze = freeze;
        if (guarded) {
          guard(foe, damage, side, freeze, () => say('break', q, foe.x, foe.y, 1));
          say('guard', q, spot.x, spot.y, clamp(damage / 18));
        } else {
          const k = strike(foe, { ...hit, damage }, angle, freeze);
          say('hit', p, spot.x, spot.y, clamp(k / 180), angle, q);
        }
      });
      break;
    }
    if (f.move === 'grab' && f.t >= GRAB.from && f.t <= GRAB.to && foe.floor !== null && foe.floor === f.floor && foe.act !== 'held' && foe.act !== 'down') {
      if (touches(foe, f.x + f.face * GRAB.x, f.y + GRAB.y, GRAB.r)) {
        landed.push(() => {
          // All at once: the first one has them, and a hit comes before a hand.
          if (foe.act === 'holding' || foe.act === 'held' || f.act !== 'move' || f.launch || foe.launch) return;
          Object.assign(go(f, 'holding', Math.min(150, 70 + Math.round(foe.damage * 0.6))), { charge: 0, partner: q });
          Object.assign(go(foe, 'held'), { partner: p, launch: null, freeze: 0 });
          f.vx = 0;
          say('grab', p, foe.x, foe.y + 8);
        });
      }
    }
  }
  for (const land of landed) land();

  return shots.filter((shot) => {
    shot.x += shot.vx;
    shot.life--;
    if (shot.life <= 0 || Math.abs(shot.x) > site.edge.side) return false;
    if (shot.y < 0 && shot.y > -DEPTH && over(site, SLAB, shot.x, 0)) return false;
    return !fighters.some((f, p) => p !== shot.owner && open(f) && f.act !== 'held' && stops(f, p, shot));
  });

  function stops(f: Fighter, p: Player, shot: Shot): boolean {
    const side = Math.sign(shot.vx);
    if (f.act === 'shield' && Math.hypot(shot.x - f.x, shot.y - f.y - 7.5) <= SHOT.r + shieldSize(f)) {
      guard(f, SHOT.hit.damage, side, 3, () => say('break', p, f.x, f.y, 1));
      say('guard', p, shot.x, shot.y, 0.15);
      return true;
    }
    if (!touches(f, shot.x, shot.y, SHOT.r)) return false;
    const flat = (SHOT.hit.angle * Math.PI) / 180;
    const angle = side > 0 ? flat : Math.PI - flat;
    strike(f, SHOT.hit, angle, 3);
    say('hit', shot.owner, shot.x, shot.y, 0.12, angle, p);
    return true;
  }
}

/** Breaks the targets that something has just touched, and returns the shots that are left. */
function smash(f: Fighter, shots: Shot[], run: Run, say: (kind: EventKind, player: Player, x: number, y: number, power?: number) => void): Shot[] {
  const used = new Set<Shot>();
  TARGETS.forEach((target, i) => {
    if (!isUp(run, i)) return;
    const { x, y } = spotOf(target, run.ticks);
    const near = (px: number, py: number, r: number) => Math.hypot(px - x, py - y) <= r + TARGET_SIZE;
    // Shots are fast, so look along the way they came.
    const shot = shots.find((q) => !used.has(q) && near(clamp(x, Math.min(q.x, q.x - q.vx), Math.max(q.x, q.x - q.vx)), q.y, SHOT.r));
    if (!shot && !liveHits(f).some((h) => near(h.x, h.y, h.hit.r))) return;
    if (shot) used.add(shot);
    run.left &= ~(1 << i);
    say('target', 0, x, y, 0.4);
  });
  return shots.filter((q) => !used.has(q));
}

function guard(f: Fighter, damage: number, side: number, freeze: number, broke: () => void): void {
  f.shield -= damage * 0.9;
  f.freeze = freeze;
  f.vx = side * (0.4 + damage * 0.07);
  if (f.shield <= 0) broken(f, broke);
  else f.wait = Math.floor((damage + 4.45) / 2.235);
}

/** Past the edge of the picture: out. */
function leave(fighters: readonly Fighter[], s: Fight, say: (kind: EventKind, player: Player, x: number, y: number, power?: number, angle?: number) => void): void {
  const { edge } = s.site;
  for (const [p, f] of fighters.entries()) {
    if (f.act === 'out' || f.act === 'ride') continue;
    const high = f.y > edge.top && f.ky > 0;
    if (Math.abs(f.x) < edge.side && !high && f.y > edge.bottom) continue;
    const inwards = high ? -Math.PI / 2 : f.y <= edge.bottom ? Math.PI / 2 : f.x > 0 ? Math.PI : 0;
    say('out', p, f.x, f.y, 1, inwards);
    Object.assign(go(f, 'out'), { launch: null, freeze: 0, vx: 0, vy: 0, kx: 0, ky: 0, floor: null });
    if (!s.practice) f.stocks--;
  }
  if (s.practice) return;
  const left = fighters.flatMap((f, p) => (f.stocks > 0 ? [p] : []));
  if (left.length > 1) return;
  // The last ones at the same moment: nobody won.
  s.winner = left[0] ?? null;
  s.phase = 'over';
  s.clock = OVER;
  say('over', s.winner ?? 0, 0, 0);
}
