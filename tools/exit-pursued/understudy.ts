/**
 * Somebody to play against alone. Pure, like the rest: it looks at the play and answers with a
 * controller, and what it remembers between ticks is part of the state, so rollback works on it too.
 */
import type { Fencer, Play } from './play.ts';
import { bit, HIGH, LOW, MID, REST, wayOf, type Guard, type Level, type Pad, type Player } from './rules.ts';
import { floorAt, HALF, WIDE } from './stage.ts';

export interface Mind {
  /** What it is doing, and for how many more ticks. */
  plan: 'watch' | 'press' | 'lunge' | 'back' | 'over' | 'under' | 'toss';
  left: number;
  guard: Guard;
  /** The other's blade, as it was a moment ago. */
  seen: Guard;
  look: number;
}

/** How long it takes to see a blade move, how long it thinks between plans, and how often it dares. */
const SKILL: Record<Level, { sees: number; waits: number; dares: number; parries: number }> = {
  calm: { sees: 34, waits: 34, dares: 0.32, parries: 0.35 },
  keen: { sees: 20, waits: 20, dares: 0.5, parries: 0.65 },
  fierce: { sees: 11, waits: 11, dares: 0.68, parries: 0.9 },
};

/** The same tick always throws the same dice, however often it is replayed. */
function dice(tick: number, which: number): number {
  let n = Math.imul(tick + 1, 374761393) ^ Math.imul(which + 7, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

const press = (pad: Pad, ...names: Parameters<typeof bit>[0][]): Pad => ({ ...pad, b: names.reduce((b, n) => b | bit(n), pad.b) });

export function think(me: Fencer, foe: Fencer, s: Play, p: Player): { pad: Pad; mind: Mind } {
  const skill = SKILL[s.level];
  const mind: Mind = me.mind ? { ...me.mind } : { plan: 'watch', left: 20, guard: MID, seen: foe.guard, look: 0 };
  const roll = (which: number) => dice(s.tick, which + p * 10);
  if (--mind.look <= 0) {
    mind.look = skill.sees;
    mind.seen = foe.act === 'duck' ? LOW : foe.guard;
    if (roll(1) < skill.parries) mind.guard = mind.seen;
  }
  mind.left--;
  const answer = (wanted: Pad) => {
    const pad = mindTheGap(me, wanted);
    // Only a new press counts, so nothing is held down.
    return { pad: { ...pad, g: mind.guard, b: pad.b & ~me.pad.b }, mind };
  };
  const there = foe.act !== 'touched' && foe.act !== 'away' && foe.act !== 'enter';
  const lead = s.lead === p;
  const gap = Math.abs(foe.x - me.x);
  const to = foe.x > me.x ? 1 : -1;

  // Nobody in the way, or already past them: go. Somebody getting away: after them.
  const past = lead && (foe.x - me.x) * wayOf(p) < 0;
  const fleeing = there && s.lead !== null && !lead && foe.face === to && (foe.x - me.x) * -wayOf(p) > 0;
  if (!there || past || fleeing || gap > 100) {
    const sword = me.armed ? undefined : s.loose.find((l) => l.how === 'lie' && Math.abs(l.x - me.x) < 70);
    let way = !there ? (lead ? wayOf(p) : 0) : past ? wayOf(p) : to;
    if (sword && !past) way = Math.abs(sword.x - me.x) < 4 ? 0 : sword.x > me.x ? 1 : -1;
    // Waits in the middle of the set for whoever comes down next.
    if (!there && !lead && way === 0 && Math.abs(me.x - s.set * WIDE) > HALF - 30) way = me.x > s.set * WIDE ? -1 : 1;
    if (fleeing && me.armed && gap > 40 && gap < 130 && Math.abs(me.y - foe.y) < 8 && me.on && roll(2) < skill.dares * 0.03) return answer(press({ ...REST, x: way }, 'throw'));
    return answer(hop(me, way));
  }

  if (mind.left <= 0) {
    mind.left = Math.round(skill.waits * (0.6 + roll(3) * 0.9));
    // Over somebody on the floor, only a low one isn't too high.
    const open = foe.act === 'duck' ? [LOW] : ([LOW, MID, HIGH] as const).filter((g) => g !== mind.seen);
    const dare = roll(4);
    if (!me.armed) mind.plan = dare < 0.35 ? 'over' : dare < 0.6 ? 'under' : 'back';
    else if (gap < 64 && dare < skill.dares) {
      mind.plan = 'lunge';
      mind.guard = open[Math.floor(roll(5) * open.length)]!;
      mind.left = 14;
    } else if (gap < 50 && dare < skill.dares + 0.1) {
      mind.plan = mind.seen === LOW ? 'over' : 'under';
      mind.left = 16;
    } else if (gap > 70 && dare > 0.965) mind.plan = 'toss';
    else mind.plan = gap > 62 ? 'press' : dare > 0.8 ? 'back' : 'watch';
  }
  // Once: the press is let go again on the next tick.
  const fresh = (at: number) => mind.left === at;
  switch (mind.plan) {
    case 'lunge':
      return answer(fresh(7) ? press({ ...REST, x: to }, 'lunge') : { ...REST, x: gap > 48 ? to : 0 });
    case 'toss':
      mind.plan = 'watch';
      return answer(press(REST, 'throw'));
    case 'over':
      // Without a sword, with both boots.
      if (me.act === 'air' && !me.armed && gap < 34 && me.y > 12) return answer(press({ ...REST, x: to }, 'lunge'));
      return answer(fresh(8) ? press({ ...REST, x: to }, 'jump') : { ...REST, x: to });
    case 'under':
      return answer(fresh(8) ? press({ ...REST, x: to }, 'duck') : { ...REST, x: to });
    case 'press':
      return answer(hop(me, to));
    case 'back':
      return answer({ ...REST, x: floorAt(me.x - to * 14) === null ? 0 : -to });
    case 'watch':
      return answer({ ...REST, x: gap < 46 ? -to : gap > 66 ? to : 0 });
  }
}

/** Whatever it had in mind, it would rather not fall. */
function mindTheGap(me: Fencer, pad: Pad): Pad {
  if (!me.on) return floorAt(me.x) === null && Math.abs(me.vx) > 0.3 ? { ...pad, x: Math.sign(me.vx) } : pad;
  const way = Math.abs(me.vx) > 1.6 ? Math.sign(me.vx) : 0;
  return way && floorAt(me.x + way * 7) === null ? press({ ...pad, x: way }, 'jump') : pad;
}

/** That way, and over whatever is in it. */
function hop(me: Fencer, way: number): Pad {
  const pad: Pad = { ...REST, x: way };
  if (!way || !me.on) return pad;
  const near = floorAt(me.x + way * 7);
  const step = floorAt(me.x + way * 16);
  return near === null || (step !== null && step > me.y + 5) ? press(pad, 'jump') : pad;
}
