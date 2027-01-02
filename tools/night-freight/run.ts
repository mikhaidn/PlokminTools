/** A run down the line, one tick at a time: `step` changes the run it is given. The same seed and the same hands give the same run. */
import { BOSSES, ENTRANCE, moveBoss, partsOf, summon } from './bosses.ts';
import { add, burst, enter, FOES, jaws, move } from './foes.ts';
import { clamp, CORE, DELIVERED, giftFor, H, LEVELS, FIRST_LINK, LINK, MOST_CARS, MOST_COAL, MOST_PARCELS, STRIDE, W, type CarKind, type LevelId } from './rules.ts';
import { dropParcel, flying, levelOf, nearest, roll, stageOf, walls, type Engine, type Foe, type Oddity, type Run, type Shot, type Spot } from './state.ts';
import { STAGES } from './stages.ts';

/** What one pair of hands wants during one tick: how far to go, and whether to open what is held. */
export interface Hand {
  dx: number;
  dy: number;
  open: boolean;
}
export const STILL: Hand = { dx: 0, dy: 0, open: false };

const READY = 110;
const FELL = 170;
const CLEAR = 250;
const MERCY = 90;
const BACK = 120;
const HELD_ON = 600;
/** Where in a stage something odd may happen. */
const ODD_FROM = 0.3;
const ODD_TO = 0.62;
/** Nothing falls where there is a roof. */
const ODDITIES: readonly (readonly Oddity[])[] = [['ghost', 'meteors', 'letters'], ['ghost', 'letters']];

const startAt = (seat: number): Spot => ({ x: 74 - (seat % 2) * 22, y: H / 2 + [0, 34, -34, 62][seat % 4]! });

export function couple(engine: Engine, kind: CarKind): void {
  if (engine.cars.length >= MOST_CARS) engine.cars.shift();
  const last = engine.cars.at(-1) ?? engine;
  engine.cars.push({ kind, x: last.x - LINK, y: last.y, wait: 20 });
}

function newEngine(seat: number, level: LevelId): Engine {
  const engine: Engine = { seat, ...startAt(seat), lean: 0, owedX: 0, owedY: 0, coal: 1, cars: [], parcels: 0, wait: 0, mercy: MERCY, down: 0, out: false, kills: 0 };
  for (const kind of LEVELS[level].cars) couple(engine, kind);
  return engine;
}

export function newRun(level: LevelId, seats: readonly number[], seed: number, stage = 0): Run {
  return {
    level, stage, phase: 'ready', since: 0, t: 0, ticks: 0, at: 0, seed, dice: seed, next: 0, ids: 1,
    spare: LEVELS[level].spare, score: 0, delivered: 0,
    engines: seats.map((seat) => newEngine(seat, level)),
    foes: [], shots: [], embers: [], parcels: [], groups: new Map(), boss: null, lamps: [], odd: null,
    happened: [{ k: 'stage' }],
  };
}

/** Somebody comes in while it is going on. */
export function joinRun(run: Run, seat: number): void {
  if (!run.engines.some((e) => e.seat === seat)) run.engines.push(newEngine(seat, run.level));
}
export function leaveRun(run: Run, seat: number): void {
  run.engines = run.engines.filter((e) => e.seat !== seat);
}

export function step(run: Run, hands: ReadonlyMap<number, Hand>): void {
  run.happened = [];
  run.ticks++;
  run.since++;
  if (run.phase === 'over' || run.phase === 'done') {
    run.t++;
    run.at += stageOf(run).pace * 0.4;
    return;
  }
  run.t++;
  run.at += stageOf(run).pace;
  for (const engine of run.engines) drive(run, engine, hands.get(engine.seat) ?? STILL);
  come(run);
  moveThings(run);
  meet(run);
  turn(run);
}

function phase(run: Run, to: Run['phase']): void {
  run.phase = to;
  run.since = 0;
}

// ---------- Engines ----------

function drive(run: Run, engine: Engine, hand: Hand): void {
  if (engine.down !== 0) {
    if (engine.down > 0 && --engine.down === 0) {
      Object.assign(engine, startAt(engine.seat), { mercy: BACK, out: false, owedX: 0, owedY: 0, lean: 0 });
      run.happened.push({ k: 'back', seat: engine.seat, x: engine.x, y: engine.y });
    }
    return;
  }
  if (engine.mercy > 0) engine.mercy--;
  const [x0, y0] = [engine.x, engine.y];
  // What a fast swipe couldn't do in one tick it does in the next, so the finger and the engine never drift apart.
  engine.owedX += hand.dx;
  engine.owedY += hand.dy;
  const far = Math.hypot(engine.owedX, engine.owedY);
  const k = far > STRIDE ? STRIDE / far : 1;
  const [dx, dy] = [engine.owedX * k, engine.owedY * k];
  engine.owedX -= dx;
  engine.owedY -= dy;
  const to = { x: clamp(engine.x + dx, 22, W - 26), y: clamp(engine.y + dy, 10, H - 10) };
  // Past the edge of the picture nothing is owed, so it turns round at once.
  if (to.x !== engine.x + dx) engine.owedX = 0;
  if (to.y !== engine.y + dy) engine.owedY = 0;
  Object.assign(engine, to);

  const { top, bottom } = walls(run, engine.x);
  if (engine.y < top + CORE + 2 || engine.y > bottom - CORE - 2) {
    engine.y = clamp(engine.y, top + CORE + 2, bottom - CORE - 2);
    engine.owedY = 0;
    if (!levelOf(run).soft && !calm(run)) hurt(run, engine);
    else if (run.t % 8 === 0) run.happened.push({ k: 'bump', seat: engine.seat, x: engine.x, y: engine.y });
  }
  engine.lean += ((engine.y - y0) * 0.11 + (engine.x - x0) * 0.01 - engine.lean) * 0.25;

  // Cars hang on a chain and the wind blows them back.
  let ahead: Spot = engine;
  for (const car of engine.cars) {
    car.x -= 1.5;
    const [cx, cy] = [car.x - ahead.x, car.y - ahead.y];
    const gap = Math.hypot(cx, cy) || 1;
    const link = ahead === engine ? FIRST_LINK : LINK;
    car.x = ahead.x + (cx / gap) * link;
    car.y = ahead.y + (cy / gap) * link;
    ahead = car;
  }
  if (hand.open) open(run, engine);
  if (!calm(run)) fire(run, engine);
}

/** Nothing can go wrong between stages. */
const calm = (run: Run): boolean => run.phase === 'clear' || run.phase === 'fell' || run.phase === 'done';

const shoot = (run: Run, engine: Engine, from: Spot, kind: Shot['kind'], vx: number, vy: number, harm: number): void => {
  run.shots.push({ kind, x: from.x, y: from.y, vx, vy, harm, seat: engine.seat, t: 0, met: [] });
};
const COAL: readonly (readonly (readonly [dy: number, vy: number])[])[] = [[[0, 0]], [[-3.5, 0], [3.5, 0]], [[-3.5, 0], [3.5, 0]], [[-3.5, 0], [3.5, 0], [-5, -0.9], [5, 0.9]]];

function fire(run: Run, engine: Engine): void {
  if (--engine.wait <= 0) {
    engine.wait = engine.coal >= 3 ? 7 : 9;
    for (const [dy, vy] of COAL[engine.coal - 1]!) shoot(run, engine, { x: engine.x + 15, y: engine.y + dy }, 'bolt', 9, vy, 1);
    run.happened.push({ k: 'fire', what: 'bolt', x: engine.x + 16, y: engine.y });
  }
  for (const car of engine.cars) {
    if (--car.wait > 0) continue;
    if (car.kind === 'lantern') {
      car.wait = 24;
      for (const vy of [-2.6, 0, 2.6]) shoot(run, engine, car, 'glim', 6.4, vy, 1);
    } else if (car.kind === 'rocket') {
      car.wait = 54;
      for (const vy of [-2.2, 2.2]) shoot(run, engine, car, 'rocket', 1.2, vy, 3);
    } else {
      car.wait = 62;
      shoot(run, engine, car, 'beam', 15, 0, 8);
    }
    if (car.kind !== 'lantern') run.happened.push({ k: 'fire', what: car.kind, x: car.x, y: car.y });
  }
}

function open(run: Run, engine: Engine): void {
  const gift = giftFor(engine.parcels);
  const { x, y, seat } = engine;
  if (!gift) return void run.happened.push({ k: 'empty', x, y, seat });
  engine.parcels = 0;
  run.happened.push({ k: 'open', gift, x, y, seat });
  if (gift === 'coal') {
    if (engine.coal >= MOST_COAL) run.score += 500;
    engine.coal = Math.min(MOST_COAL, engine.coal + 1);
  } else if (gift === 'whistle') {
    engine.mercy = Math.max(engine.mercy, 110);
    for (const e of run.embers.splice(0)) run.score += e.t > 0 ? 10 : 0;
    for (const foe of [...run.foes]) if (foe.x < W + 5) harm(run, foe, 12, engine);
    if (run.boss) harmBoss(run, 24);
  } else couple(engine, gift);
}

function hurt(run: Run, engine: Engine): void {
  if (engine.mercy > 0 || engine.down !== 0 || calm(run)) return;
  const { seat } = engine;
  const car = engine.cars.pop();
  if (car) {
    engine.mercy = MERCY;
    run.happened.push({ k: 'uncouple', seat, x: car.x, y: car.y }, { k: 'boom', what: 'car', size: 16, x: car.x, y: car.y });
    return;
  }
  // Half of what it carried can still be caught.
  for (let i = 0; i < Math.ceil(engine.parcels / 2); i++) dropParcel(run, { x: engine.x + 30, y: engine.y }, 2.4);
  engine.parcels = 0;
  engine.coal = Math.max(1, engine.coal - 1);
  engine.owedX = engine.owedY = 0;
  run.happened.push({ k: 'derail', seat, x: engine.x, y: engine.y }, { k: 'boom', what: 'engine', size: 34, x: engine.x, y: engine.y });
  if (run.spare > 0) {
    run.spare--;
    engine.down = 100;
  } else {
    // With company you are only out until they have held on for long enough.
    engine.out = true;
    engine.down = run.engines.length > 1 ? HELD_ON : -1;
  }
}

// ---------- Whoever else is out ----------

function come(run: Run): void {
  const stage = stageOf(run);
  if (run.phase !== 'fly') return;
  while (run.next < stage.spawns.length && stage.spawns[run.next]!.at <= run.at) {
    const spawn = stage.spawns[run.next++]!;
    if (spawn.extra && run.level === 'milk') continue;
    enter(run, spawn);
    if (spawn.group && !run.groups.has(spawn.group)) run.groups.set(spawn.group, stage.spawns.filter((s) => s.group === spawn.group).length);
  }
  // Once on every stretch, something you can't plan for.
  if (!run.odd && run.at > stage.length * ODD_FROM) {
    const some = ODDITIES[run.stage === 0 ? 0 : 1]!;
    const what = some[Math.floor(roll({ dice: run.seed ^ (run.stage * 7919 + 13) }) * some.length)]!;
    run.odd = { what, at: stage.length * (ODD_FROM + roll(run) * (ODD_TO - ODD_FROM)), t: -1 };
  }
  const { odd } = run;
  if (!odd || run.at < odd.at) return;
  odd.t++;
  if (odd.t === 0) run.happened.push({ k: 'odd', what: odd.what });
  if (odd.what === 'meteors' && odd.t < 420 && odd.t % 24 === 12) {
    const y = -20;
    add(run, 'meteor', W * (0.45 + roll(run) * 0.75), y, { vx: -2.3 - roll(run), vy: 1.7 + roll(run) * 0.8 });
  }
  if (odd.what === 'letters' && odd.t < 300 && odd.t % 60 === 30) run.parcels.push({ x: W + 10, y: 60 + roll(run) * 150, vx: -1.6, vy: 0, t: 0 });
  if (odd.what === 'ghost') {
    const at = ghostAt(odd.t);
    if (at && odd.t % 11 === 0) run.shots.push({ kind: 'ghost', x: at.x + 20, y: at.y, vx: 8, vy: 0, harm: 1.5, seat: -1, t: 0, met: [] });
  }
}
export const GHOST_TICKS = 620;
/** An old train that went this way once. It means well. */
export function ghostAt(t: number): Spot | null {
  if (t < 0 || t > GHOST_TICKS) return null;
  const into = Math.min(1, t / 90);
  const out = Math.max(0, (t - (GHOST_TICKS - 90)) / 90);
  return { x: -60 + 190 * (1 - (1 - into) ** 3) + 480 * out ** 2, y: H / 2 + Math.sin(t / 48) * 66 };
}

function moveThings(run: Run): void {
  for (const foe of run.foes) move(run, foe);
  const out = (f: Foe) => f.x < -40 || f.y > H + 50 || f.y < -60 || f.x > W + 260 || (f.kind === 'bat' && f.t > 150 && f.x > W + 20);
  run.foes = run.foes.filter((foe) => {
    if (!out(foe)) return true;
    // One got away, so there is no parcel for the others.
    if (foe.group) run.groups.set(foe.group, Infinity);
    return false;
  });

  for (const s of run.shots) {
    s.t++;
    if (s.kind === 'rocket') steer(run, s);
    s.x += s.vx;
    s.y += s.vy;
  }
  run.shots = run.shots.filter((s) => {
    if (s.x > W + 20 || s.y < -10 || s.y > H + 10 || s.x < -20 || s.t > 200) return false;
    if (s.kind === 'beam' || s.kind === 'ghost') return true;
    const { top, bottom } = walls(run, s.x);
    return s.y > top && s.y < bottom;
  });

  for (const e of run.embers) {
    e.t++;
    e.vy += e.g;
    e.x += e.vx;
    e.y += e.vy;
  }
  const buried = (e: Spot) => {
    const { top, bottom } = walls(run, e.x);
    return e.y < top - 2 || e.y > bottom + 2;
  };
  run.embers = run.embers.filter((e) => !(run.phase === 'fly' && buried(e)) && e.x > -12 && e.x < W + 30 && e.y > -60 && e.y < H + 12 && e.t < 900);

  for (const lamp of run.lamps) lamp.t++;
  run.lamps = run.lamps.filter((l) => l.t < LAMP_ON + LAMP_FOR);

  for (const p of run.parcels) {
    p.t++;
    const to = nearest(run, p);
    const d = Math.hypot(to.x - p.x, to.y - p.y);
    if (d < 58 && flying(run).length) {
      p.x += ((to.x - p.x) / d) * 4.2;
      p.y += ((to.y - p.y) / d) * 4.2;
    } else {
      p.vx += (-0.62 - p.vx) * 0.04;
      p.vy *= 0.96;
      p.x += p.vx;
      p.y = clamp(p.y + p.vy + Math.sin(p.t / 20) * 0.3, 16, H - 16);
      const { top, bottom } = walls(run, p.x);
      p.y = clamp(p.y, top + 10, bottom - 10);
    }
  }
  run.parcels = run.parcels.filter((p) => p.x > -15);
  if (run.boss) moveBoss(run, run.boss);
}

/** The engine's lamp is announced for this long, and then it is on for this long. */
export const LAMP_ON = 52;
export const LAMP_FOR = 42;
export const LAMP_HIGH = 11;

function steer(run: Run, s: Shot): void {
  let best: Spot | null = null;
  let least = 220 ** 2;
  const see = (spot: Spot) => {
    const d = (spot.x - s.x) ** 2 + (spot.y - s.y) ** 2;
    if (d < least && spot.x > s.x - 20) [best, least] = [spot, d];
  };
  for (const foe of run.foes) if (!FOES[foe.kind].solid && foe.x < W) see(foe);
  if (run.boss && run.boss.t > ENTRANCE) see(run.boss);
  const speed = Math.min(6.2, 2.2 + s.t * 0.14);
  const want = best ? Math.atan2((best as Spot).y - s.y, (best as Spot).x - s.x) : 0;
  const now = Math.atan2(s.vy, s.vx);
  const turn = Math.atan2(Math.sin(want - now), Math.cos(want - now));
  const a = now + clamp(turn, -0.13, 0.13);
  [s.vx, s.vy] = [Math.cos(a) * speed, Math.sin(a) * speed];
}

// ---------- What meets what ----------

const near = (a: Spot, b: Spot, r: number): boolean => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < r * r;

function meet(run: Run): void {
  const shots: Shot[] = [];
  for (const s of run.shots) {
    const through = s.kind === 'beam';
    const size = s.kind === 'rocket' ? 5 : through ? 6 : 3.5;
    const engine = run.engines.find((e) => e.seat === s.seat);
    let stopped = false;
    for (const foe of run.foes) {
      if (stopped && !through) break;
      if (foe.hp <= 0 || foe.x > W + 8 || s.met.includes(foe.id)) continue;
      const rule = FOES[foe.kind];
      if (rule.solid) {
        const { top, bottom } = jaws(run, foe);
        if (!through && Math.abs(s.x - foe.x) < rule.r && (s.y < top || s.y > bottom)) stopped = true;
        continue;
      }
      // A beam is as long as it goes in a tick, so nothing is skipped.
      if (!near({ x: clamp(foe.x, s.x - Math.abs(s.vx), s.x), y: s.y }, foe, rule.r + size)) continue;
      stopped = true;
      s.met.push(foe.id);
      harm(run, foe, s.harm, engine);
    }
    const { boss } = run;
    if (boss && boss.t > ENTRANCE && boss.hp > 0 && (!stopped || through) && !s.met.includes(0) && partsOf(boss).some((p) => p.x < W + 30 && near(s, p, p.r + size))) {
      stopped = true;
      s.met.push(0);
      run.happened.push({ k: 'hit', x: s.x, y: s.y });
      harmBoss(run, s.harm);
    }
    if (!stopped || through) shots.push(s);
  }
  run.shots = shots;

  for (const engine of run.engines) {
    if (engine.down !== 0) continue;
    run.parcels = run.parcels.filter((p) => {
      if (!near(p, engine, 15)) return true;
      if (engine.parcels < MOST_PARCELS) engine.parcels++;
      else run.score += 250;
      run.happened.push({ k: 'parcel', x: p.x, y: p.y, held: engine.parcels, seat: engine.seat });
      return false;
    });
    if (engine.mercy > 0) continue;
    const ember = run.embers.findIndex((e) => near(e, engine, e.r * 0.75 + CORE));
    if (ember >= 0) {
      run.embers.splice(ember, 1);
      hurt(run, engine);
      continue;
    }
    for (const foe of run.foes) {
      const { r, solid } = FOES[foe.kind];
      if (solid) {
        const { top, bottom } = jaws(run, foe);
        if (Math.abs(engine.x - foe.x) < r + CORE && (engine.y < top + CORE || engine.y > bottom - CORE)) {
          hurt(run, engine);
          break;
        }
      } else if (foe.hp > 0 && near(foe, engine, r * 0.8 + CORE)) {
        hurt(run, engine);
        harm(run, foe, 4, engine);
        break;
      }
    }
    const { boss } = run;
    if (boss && boss.hp > 0 && boss.t > ENTRANCE * (boss.kind === 'express' ? 1.7 : 1) && (partsOf(boss).some((p) => near(p, engine, p.r * 0.86 + CORE)) || (boss.loose && near(boss.loose, engine, 24)))) hurt(run, engine);
    if (run.lamps.some((l) => l.t > LAMP_ON && Math.abs(l.y - engine.y) < LAMP_HIGH + CORE)) hurt(run, engine);
  }
  run.foes = run.foes.filter((f) => f.hp > 0);
}

function harm(run: Run, foe: Foe, by: number, engine?: Engine): void {
  if (foe.hp <= 0 || FOES[foe.kind].solid) return;
  foe.hp -= by;
  foe.hurt = 0;
  if (foe.hp > 0) return void run.happened.push({ k: 'hit', x: foe.x, y: foe.y });
  run.score += FOES[foe.kind].score;
  if (engine) engine.kills++;
  run.happened.push({ k: 'boom', what: foe.kind, size: FOES[foe.kind].r * 1.6, x: foe.x, y: foe.y });
  burst(run, foe);
  if (foe.kind === 'porter') dropParcel(run, foe);
  if (!foe.group) return;
  const left = (run.groups.get(foe.group) ?? Infinity) - 1;
  run.groups.set(foe.group, left);
  if (left === 0) {
    run.score += 300;
    dropParcel(run, foe);
  }
}

function harmBoss(run: Run, by: number): void {
  const { boss } = run;
  if (!boss || boss.hp <= 0 || boss.t <= ENTRANCE * (boss.kind === 'express' ? 1.6 : 1)) return;
  boss.hp -= by;
  boss.hurt = 0;
}

// ---------- How it goes on ----------

function turn(run: Run): void {
  const stage = stageOf(run);
  switch (run.phase) {
    case 'ready':
      if (run.since > READY) phase(run, 'fly');
      break;
    case 'fly':
      // The stretch ends where the ground does, and whoever was left behind clears off first.
      if (run.at > stage.length && (!run.foes.length || run.since > 20_000 || run.at > stage.length + 500)) {
        phase(run, 'boss');
        run.boss = summon(run, stage.boss);
        run.embers = [];
        run.happened.push({ k: 'warn' }, { k: 'stage-boss' });
      }
      break;
    case 'boss':
      if (run.boss!.t === 420 || (run.boss!.t > 420 && run.boss!.t % 840 === 0)) add(run, 'porter', W + 16, H / 2 + (roll(run) - 0.5) * 120);
      if (run.boss!.hp > 0) break;
      run.score += BOSSES[run.boss!.kind].score;
      run.embers = [];
      run.lamps = [];
      for (const foe of run.foes) run.happened.push({ k: 'boom', what: foe.kind, size: 14, x: foe.x, y: foe.y });
      run.foes = [];
      phase(run, 'fell');
      break;
    case 'fell': {
      const boss = run.boss!;
      boss.y += 0.22;
      boss.dark = Math.max(0, boss.dark - 0.03);
      if (run.since % 9 === 1 && run.since < FELL - 30) run.happened.push({ k: 'boom', what: 'boss', size: 12 + roll(run) * 22, x: boss.x + (roll(run) - 0.5) * 80, y: boss.y + (roll(run) - 0.5) * 70 });
      if (run.since === FELL - 20) run.happened.push({ k: 'boom', what: 'boss', size: 120, x: boss.x, y: boss.y });
      if (run.since > FELL) {
        run.boss = null;
        phase(run, 'clear');
        for (const e of run.engines) {
          run.delivered += e.parcels;
          run.score += e.parcels * DELIVERED;
          e.parcels = 0;
        }
        run.happened.push({ k: 'clear' });
      }
      break;
    }
    case 'clear':
      if (run.since < CLEAR) break;
      if (run.stage + 1 === STAGES.length) {
        phase(run, 'done');
        run.happened.push({ k: 'done' });
        return;
      }
      goTo(run, run.stage + 1);
  }
  if (run.engines.length && run.engines.every((e) => e.down !== 0 && e.out) && run.phase !== 'clear' && run.phase !== 'fell') {
    phase(run, 'over');
    run.happened.push({ k: 'over' });
  }
}

/** Everybody is back on the line for the next stretch, with what they have. */
function goTo(run: Run, stage: number): void {
  Object.assign(run, { stage, t: 0, at: 0, next: 0, odd: null, foes: [], shots: [], embers: [], parcels: [], lamps: [], groups: new Map(), boss: null });
  phase(run, 'ready');
  for (const e of run.engines) {
    if (e.down === 0) continue;
    Object.assign(e, startAt(e.seat), { down: 0, out: false, mercy: BACK, owedX: 0, owedY: 0 });
  }
  run.happened.push({ k: 'stage' });
}

/** How fast time goes, for whoever turns the clock: a big one comes apart slowly. */
export const rateOf = (run: Run): number => (run.phase === 'fell' && run.since < 26 ? 0.25 : run.phase === 'fell' && run.since > FELL - 22 ? 0.4 : 1);
