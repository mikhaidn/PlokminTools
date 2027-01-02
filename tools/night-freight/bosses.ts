/** Who waits at the end of each stretch. Each goes through its tricks in turn, and hurries once it is losing. */
import { clamp, H, W } from './rules.ts';
import { aimed, crowd, ember, fan, levelOf, nearest, ring, roll, type Run, type Spot } from './state.ts';
import { add } from './foes.ts';

export const BOSS_KINDS = ['clock', 'moth', 'glim', 'express'] as const;
export type BossKind = (typeof BOSS_KINDS)[number];

export interface Boss extends Spot {
  kind: BossKind;
  hp: number;
  most: number;
  /** Ticks since it came, and since its latest trick began. */
  t: number;
  trick: number;
  since: number;
  hurt: number;
  /** For whatever it does: an angle, or a place it is going to. */
  a: number;
  b: number;
  /** The cars that are left in front of the black engine, and where the last one that came off is. */
  cars: number;
  loose: Spot | null;
  /** How dark it is, 0 to 1. */
  dark: number;
}
/** Where it can be hit, and where it hits. */
export interface Part extends Spot {
  r: number;
}

export const BOSSES: Readonly<Record<BossKind, { name: string; line: string; hp: number; score: number }>> = {
  clock: { name: 'The Stationmaster', line: 'You are late.', hp: 210, score: 3000 },
  moth: { name: 'Gran Velvet', line: 'She came for your headlamp.', hp: 290, score: 4000 },
  glim: { name: 'Old Glim', line: 'Mind the light.', hp: 340, score: 5000 },
  express: { name: 'The 3:15', line: 'It does not stop here.', hp: 500, score: 9000 },
};
export const EXPRESS_CARS = 4;
/** One car of it, from coupling to coupling. */
export const COACH = 104;
/** Long enough to say who it is. Nothing hurts it until then. */
export const ENTRANCE = 130;

export function summon(run: Run, kind: BossKind): Boss {
  const hp = Math.round(BOSSES[kind].hp * levelOf(run).tough * crowd(run));
  return { kind, x: kind === 'express' ? -COACH * (EXPRESS_CARS + 1.5) : W + 90, y: kind === 'express' ? 205 : H / 2, hp, most: hp, t: 0, trick: 0, since: 0, hurt: 99, a: 0, b: 0, cars: kind === 'express' ? EXPRESS_CARS : 0, loose: null, dark: 0 };
}

export function partsOf(boss: Boss): Part[] {
  const { x, y } = boss;
  switch (boss.kind) {
    case 'clock': return [{ x, y, r: 42 }];
    case 'moth': return [{ x, y, r: 21 }, { x: x - 4, y: y - 24, r: 13 }, { x: x - 4, y: y + 24, r: 13 }];
    case 'glim': return [{ x: x + 14, y, r: 46 }, { x: x - 30, y: y + 8, r: 25 }];
    case 'express':
      return boss.cars ? [{ x: x - 32, y, r: 22 }, { x, y, r: 22 }, { x: x + 32, y, r: 22 }] : [{ x: x - 14, y, r: 31 }, { x: x + 36, y, r: 28 }];
  }
}

const hurried = (boss: Boss): boolean => boss.hp < boss.most * 0.4;

/** On to the next of its tricks after this long. */
function after(run: Run, boss: Boss, ticks: number, tricks: number): void {
  if (boss.since < ticks) return;
  boss.trick = (boss.trick + 1) % tricks;
  boss.since = 0;
  boss.a = roll(run) * 2 * Math.PI;
  boss.b = nearest(run, boss).y;
}

export function moveBoss(run: Run, boss: Boss): void {
  boss.t++;
  boss.hurt++;
  if (boss.kind === 'express') return express(run, boss);
  const home = boss.kind === 'glim' ? W - 74 : W - 84;
  if (boss.t <= ENTRANCE) {
    boss.x += (home - boss.x) * 0.045;
    return;
  }
  boss.since++;
  const wait = levelOf(run).wait * (hurried(boss) ? 0.72 : 1);
  const every = (n: number, from = 0) => boss.since >= from && (boss.since - from) % Math.max(2, Math.round(n * wait)) === 0;

  if (boss.kind === 'clock') {
    boss.y = H / 2 + Math.sin((boss.t - ENTRANCE) / 75) * 52;
    if (boss.trick === 0) {
      // Both hands go round, and whoever they point at gets it.
      boss.a += 0.021;
      if (every(9)) for (const [turn, long] of [[boss.a, 1.5], [boss.a * 0.4 + 2, 1.15]] as const) for (const back of [0, Math.PI]) ember(run, boss, turn + back, long);
      after(run, boss, 330, 3);
    } else if (boss.trick === 1) {
      if (every(58, 20)) {
        run.happened.push({ k: 'bell' });
        ring(run, boss, 14, 1.45, (boss.since / 58) * 0.22);
      }
      after(run, boss, 300, 3);
    } else {
      if (every(70, 10)) for (const y of [60, 210]) for (let i = 0; i < 3; i++) add(run, 'moth', W + 10 + i * 22, y);
      if (every(64, 40)) fan(run, boss, 3, 0.5, 2);
      after(run, boss, 290, 3);
    }
  } else if (boss.kind === 'moth') {
    if (boss.trick === 0) {
      boss.x += (home + Math.sin(boss.t / 60) * 26 - boss.x) * 0.06;
      boss.y += (H / 2 + Math.sin(boss.t / 43) * 72 - boss.y) * 0.06;
      if (every(7)) ember(run, { x: boss.x - 20, y: boss.y }, Math.PI + Math.sin(boss.since / 23) * 0.95, 1.55, 'dust');
      after(run, boss, 320, 3);
    } else if (boss.trick === 1) {
      // She looks at you first. Then she comes, and she comes back from the other side.
      const go = 58;
      if (boss.since < go) boss.y += (boss.b - boss.y) * 0.08;
      else if (boss.since < go + 78) boss.x -= 7.4;
      else if (boss.since === go + 78) [boss.x, boss.y] = [W + 90, H / 2];
      else boss.x += (home - boss.x) * 0.05;
      if (boss.since > go && boss.since < go + 60 && every(9)) for (const turn of [-1.1, 1.1]) ember(run, boss, turn, 0.9, 'dust');
      after(run, boss, 230, 3);
    } else {
      boss.y += (H / 2 - boss.y) * 0.04;
      if (every(75, 20)) add(run, 'burr', boss.x - 30, 40 + roll(run) * (H - 80), { hp: 4 });
      if (every(46, 30)) fan(run, boss, 5, 1.1, 1.7, 'dust');
      after(run, boss, 290, 3);
    }
  } else {
    const night = boss.trick !== 0;
    boss.dark = clamp(boss.dark + (night ? 0.016 : -0.025), 0, 1);
    if (boss.trick === 0) {
      boss.x += (home - boss.x) * 0.06;
      boss.y += (H / 2 - 10 + Math.sin(boss.t / 55) * 46 - boss.y) * 0.05;
      if (every(62, 16)) fan(run, { x: boss.x - 44, y: boss.y + 8 }, 7, 1.25, 1.75, 'bubble');
      after(run, boss, 300, 3);
    } else if (boss.trick === 1) {
      // Out of the dark, mouth first. His light goes where he will.
      const turn = boss.since % 150;
      if (turn < 76) {
        boss.b += (nearest(run, boss).y - boss.b) * 0.05;
        boss.y += (clamp(boss.b, 60, H - 60) - boss.y) * 0.09;
        boss.x += (home + 12 - boss.x) * 0.08;
      } else if (turn < 104) boss.x -= 7;
      else boss.x += (home - boss.x) * 0.07;
      if (turn === 104) ring(run, { x: boss.x - 40, y: boss.y }, 10, 1.3, boss.a, 'bubble');
      after(run, boss, 300, 3);
    } else {
      boss.x += (home - boss.x) * 0.06;
      boss.y += (H / 2 - boss.y) * 0.04;
      if (every(80, 20)) add(run, 'puffer', W - 30, 50 + roll(run) * 150, { hp: 4 });
      if (every(24, 30)) ember(run, { x: boss.x - 44, y: boss.y }, Math.PI + Math.sin(boss.since / 30) * 0.8, 1.6, 'bubble');
      after(run, boss, 280, 3);
    }
  }
}

/** The black train comes past from behind. You see all of it go by, and then you take it apart from the back. */
function express(run: Run, boss: Boss): void {
  const home = W - 92;
  if (boss.loose) {
    boss.loose.x -= 3.4;
    boss.loose.y += 0.5;
    if (boss.loose.x < -80) boss.loose = null;
  }
  if (boss.t <= ENTRANCE * 1.6) {
    // Its last car is the one you get to see for longest.
    boss.x += (home - boss.x) * clamp(boss.t / 1500, 0, 0.06);
    return;
  }
  boss.since++;
  boss.x += (home - boss.x) * 0.05;
  boss.y += (H / 2 + Math.sin(boss.t / 84) * 54 - boss.y) * 0.04;
  // The next one rolls back into reach once enough of it is gone.
  const left = Math.max(0, Math.ceil((boss.hp / boss.most) * (EXPRESS_CARS + 1.6) - 1.6));
  if (left < boss.cars) {
    run.happened.push({ k: 'boom', x: boss.x, y: boss.y, size: 46, what: 'car' });
    boss.loose = { x: boss.x, y: boss.y };
    boss.cars = left;
    boss.x += COACH;
    boss.since = 0;
    boss.trick = 0;
    run.embers.length = 0;
  }
  const wait = levelOf(run).wait;
  const every = (n: number, from = 30) => boss.since >= from && (boss.since - from) % Math.max(2, Math.round(n * wait)) === 0;
  const roof = { x: boss.x - 10, y: boss.y - 24 };
  switch (boss.cars) {
    case 4: // Mail: what comes out of the sacks isn't letters.
      if (every(90)) for (let i = 0; i < 4; i++) add(run, 'bat', W + 10 + i * 24, boss.since % 180 < 90 ? 60 : 200);
      if (every(70, 60)) fan(run, roof, 3, 0.45, 2);
      return;
    case 3: // Coal, by the shovel.
      if (every(13)) ember(run, roof, -Math.PI / 2 - 0.25 - roll(run) * 0.85, 2.5 + roll(run) * 1.2, 'coal', { g: 0.032, r: 4.2 });
      return;
    case 2: // The sleeper, with a light in every window.
      if (every(54)) for (const dx of [-28, 28]) ring(run, { x: boss.x + dx, y: boss.y }, 9, 1.35, boss.since);
      return;
    case 1: // The dining car.
      if (every(8)) ember(run, { x: boss.x - 40, y: boss.y }, Math.PI + Math.sin(boss.since / 17) * 0.8, 1.9);
      if (every(100, 70)) add(run, 'burr', boss.x - 40, 50 + roll(run) * 170, { hp: 3 });
      return;
    default: {
      // The engine itself, facing you now.
      const turn = boss.since % Math.round(230 * Math.max(0.8, wait));
      if (turn === 30 || (turn === 75 && run.level !== 'milk')) run.lamps.push({ y: turn === 30 ? nearest(run, boss).y : H - nearest(run, boss).y, t: 0 });
      if (turn > 110 && turn % Math.max(6, Math.round(11 * wait)) === 0) for (const s of [-1, 1]) ember(run, { x: boss.x - 34, y: boss.y }, aimed(run, boss) + s * (0.22 + 0.5 * Math.abs(Math.sin(turn / 19))), 2.1);
      if (turn === 105) ring(run, boss, 16, 1.5, boss.since);
    }
  }
}
