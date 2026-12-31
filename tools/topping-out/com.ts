/** A computer player in the fight: goes to the nearest, swings when something would land, and knows the way back to the slab. */
import { between, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import { cannotAct, type Fight, type Fighter } from './fight.ts';
import { bit, REST, samePad, type Button, type Pad, type Player } from './rules.ts';
import { heightOf, SLAB } from './site.ts';

/** How long it waits between one idea and the next (ms), how often it swings when it could, shields when it should, and hits hard. */
const HABITS: Record<Skill, { waits: readonly [number, number]; swings: number; shields: number; heavy: number }> = {
  easy: { waits: [420, 900], swings: 0.45, shields: 0.05, heavy: 0.15 },
  normal: { waits: [230, 520], swings: 0.65, shields: 0.25, heavy: 0.3 },
  hard: { waits: [110, 260], swings: 0.85, shields: 0.55, heavy: 0.4 },
};
/** A button is down for this long, and then comes up, so that the next press is a new one. */
const PRESS_MS = 90;

export interface Idea {
  pad: Pad;
  /** For how long, before the buttons are let go. The stick stays. */
  ms: number;
}
const push = (stick: Partial<Pad>, ...buttons: Button[]): Pad => ({ ...REST, ...stick, b: buttons.reduce((b, name) => b | bit(name), 0) });
const press = (stick: Partial<Pad>, ...buttons: Button[]): Idea => ({ pad: push(stick, ...buttons), ms: PRESS_MS });
const lean = (stick: Partial<Pad>, ms: number): Idea => ({ pad: push(stick), ms });

const inPlay = (f: Fighter) => f.act !== 'out' && f.act !== 'ride' && f.kind !== 'nobody';

/** The way back, or null when it isn't off the slab. */
function wayBack(s: Fight, me: Fighter): Idea | null {
  const { half } = s.site.floors[SLAB]!;
  if (me.floor !== null || (Math.abs(me.x) < half - 2 && me.y > -2)) return null;
  const home = me.x > 0 ? -1 : 1;
  if (me.act === 'hang') return press({ y: 1 });
  // The torch goes where it is pointed: at the edge, which it catches on the way past.
  if (me.act === 'move' && me.move === 'torch') {
    const [dx, dy] = [-home * (half + 3) - me.x, -9 - me.y];
    const far = Math.max(1, Math.hypot(dx, dy));
    return lean({ x: dx / far, y: dy / far }, 30);
  }
  if (me.act === 'helpless' || cannotAct(me)) return lean({ x: home }, 60);
  // As long as it is high enough, falling towards it does.
  if (me.y > 18) return lean({ x: home }, 60);
  if (me.vy > 0.3) return lean({ x: home }, 60);
  if (me.jumps > 0) return press({ x: home }, 'jump');
  // The winch takes the edge by itself when it is near enough.
  if (me.y < 4) return { pad: push({ x: home * 0.6, y: 0.8 }, 'special'), ms: 200 };
  return lean({ x: home }, 60);
}

export function ideaFor(s: Fight, player: Player, skill: Skill, roll: Roll): Idea {
  const me = s.fighters[player]!;
  const { swings, shields, heavy } = HABITS[skill];
  if (me.act === 'ride') return press({ y: -1 });
  const back = wayBack(s, me);
  if (back) return back;
  const foe = s.fighters.filter((f, p) => p !== player && inPlay(f)).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
  if (!foe) return lean({}, 200);
  const [dx, dy] = [foe.x - me.x, foe.y - me.y];
  const to = dx < 0 ? -1 : 1;
  const [far, high] = [Math.abs(dx), dy];
  const half = s.site.floors[SLAB]!.half;

  if (me.act === 'holding') return press(Math.abs(me.x) > half / 2 ? { x: Math.sign(me.x) } : { x: to });
  // Up after whoever the mirror has just knocked up.
  if (me.move === 'shine' && cannotAct(foe) && far < 14 && roll() < swings) return press({ x: to * 0.5 }, 'jump');
  if (me.act === 'down') return lean({ x: Math.abs(me.x) > half - 25 ? -Math.sign(me.x) : roll() < 0.5 ? 1 : -1 }, 100);
  // Out of reach until it can be hit again.
  if (foe.safe > 25 && far < 30) return lean({ x: Math.abs(me.x) > half - 15 ? 0 : -to * 0.8 }, 150);

  const grounded = me.floor !== null;
  if (grounded && foe.act === 'move' && foe.t < 12 && far < 24 && Math.abs(high) < 14 && foe.face === -to && roll() < shields) return { pad: push({}, 'shield'), ms: 260 };
  // Not over the side after somebody who is falling already.
  const gone = Math.abs(foe.x) > half + 6;
  if (gone) return lean({ x: Math.abs(me.x) > half - 22 ? -Math.sign(me.x) * 0.5 : to * 0.6 }, 140);

  if (roll() < swings) {
    if (grounded) {
      if (far < 19 && Math.abs(high) < 9) {
        const tired = foe.damage > 70;
        const kind = roll();
        if (foe.act === 'shield' && kind < 0.6) return press({}, 'grab');
        if (me.kind === 'glazier' && roll() < 0.3) return press({ y: -1 }, 'special');
        if (kind < heavy + (tired ? 0.3 : 0)) return { pad: push({ x: to }, 'heavy'), ms: tired ? 200 : PRESS_MS };
        if (kind > 0.9) return press({}, 'grab');
        return press(kind < 0.7 ? { x: to * 0.5 } : { y: roll() < 0.5 ? 0.5 : -0.5 }, 'hit');
      }
      if (far < 14 && high >= 9 && high < 26) return press({ y: 1 }, roll() < 0.5 ? 'heavy' : 'hit');
      if (far > 55 && Math.abs(high) < 8 && roll() < 0.25) return me.face === to ? press({}, 'special') : lean({ x: to * 0.4 }, 80);
    } else if (Math.hypot(dx, dy) < 21) {
      if (high > 9) return press({ y: 1 }, 'hit');
      if (high < -9 && far < 8 && Math.abs(me.x) < half) return press({ y: -1 }, 'hit');
      return press(far < 9 ? {} : { x: to }, 'hit');
    }
  }
  // Up to whoever stands higher, and down through a plank to whoever is below.
  if (grounded && high > 16 && far < 45) return { pad: push({ x: far > 10 ? to * 0.8 : 0 }, 'jump'), ms: 160 };
  if (!grounded && high > 14 && me.vy < 0 && me.jumps > 0) return press({ x: far > 10 ? to * 0.8 : 0 }, 'jump');
  if (grounded && me.floor !== SLAB && high < -10) return far < 40 ? lean({ y: -1 }, 180) : lean({ x: to }, 200);
  // Now and then over the top instead of along the floor.
  if (grounded && far > 18 && far < 60 && roll() < 0.18) return { pad: push({ x: to }, 'jump'), ms: 120 };
  // Running takes a smash like anybody else's, and that begins in the middle.
  if (grounded && far > 32 && me.act !== 'dash' && me.act !== 'run' && Math.abs(me.pad.x) > 0.3) return lean({}, 25);
  return lean({ x: far > 32 ? to : far > 13 ? to * 0.6 : -to * 0.6 }, 90);
}

/** Close enough to the edge to walk off it. */
const nearEdge = (s: Fight, me: Fighter, x: number) => me.floor === SLAB && heightOf(s.site, SLAB, s.tick) === me.y && Math.abs(me.x) > s.site.floors[SLAB]!.half - 14 && x * me.x > 0;

export const comRigger = (now: () => { fight: Fight; playerOf: (seat: number) => Player | null }, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  let pad = REST;
  let seq = 0;
  let letGo = 0;
  let next = 0;
  const hold = (to: Pad, t: number) => {
    if (samePad(to, pad)) return;
    pad = to;
    out.tell({ k: 'pad', seq: seq++, at: t, ...pad });
  };
  return (t) => {
    const { fight: s, playerOf } = now();
    const place = seat();
    const player = place === null ? null : playerOf(place);
    const me = player === null ? undefined : s.fighters[player];
    if (player === null || !me || s.phase !== 'play') return hold(REST, t);
    if (t >= letGo && pad.b) hold({ ...pad, b: 0 }, t);
    if (nearEdge(s, me, pad.x)) hold({ ...pad, x: 0 }, t);
    // Falling is no time to think.
    const falling = wayBack(s, me) !== null;
    if (t < letGo + (falling ? 30 : 0) || (!falling && t < next)) return;
    const idea = ideaFor(s, player, skill, roll);
    hold(idea.pad, t);
    letGo = t + idea.ms;
    next = letGo + (idea.pad.b ? between(roll, ...HABITS[skill].waits) : between(roll, ...HABITS[skill].waits) / 4);
  };
};
