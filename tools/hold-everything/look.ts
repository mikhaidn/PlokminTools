/** A session as the picture needs it. */
import { CARTON, JOBS_A_DAY, type Shift } from './shift.ts';
import { lengthOf } from './line.ts';
import { JOB_TEXT, tallyText, verdict } from './text.ts';
import type { Drawing, Look } from './view.ts';

export interface Who {
  name(seat: number): string;
  colour(seat: number): string;
}

export function lookAt(shift: Shift, who: Who, time: number): Look {
  const { phase, take, setup, frame } = shift;
  const text = JOB_TEXT[setup.id];
  /** What is left in somebody's pen, from 1 to 0. */
  const left = (seat: number) => Math.max(0, 1 - lengthOf(shift.drawn.get(seat)?.line ?? []) / shift.ink);
  const many = (phase === 'look' ? shift.here.size : shift.seats.length) > 1;
  const lines: Drawing[] =
    phase === 'look' ? []
    : phase === 'draw' ? shift.seats.flatMap((seat) => {
        const d = shift.drawn.get(seat);
        return d ? [{ line: d.line, colour: who.colour(seat), ink: d.up ? null : left(seat), ...(many ? { name: who.name(seat) } : {}) }] : [];
      })
    : shift.seats.map((seat, i) => ({ line: take?.lines[i] ?? shift.drawn.get(seat)?.line ?? [], colour: who.colour(seat) }));
  const decided = take !== null && (phase === 'tally' || (phase === 'roll' && frame >= take.decided));
  return {
    setup, phase, at: shift.at, take, frame, lines, time,
    left: phase === 'draw' ? shift.left : phase === 'roll' && take ? Math.max(0, 1 - frame / 60 / setup.seconds) : phase === 'tally' ? 0 : 1,
    ghosts: shift.ghosts, gravity: shift.settings.feel.gravity,
    hud: {
      title: text.name, brief: phase === 'look' && shift.go === 1 ? text.brief : text.short, short: text.short,
      eggs: shift.practice ? null : shift.eggs, of: CARTON, job: shift.no + 1, jobs: JOBS_A_DAY,
      people: many ? (phase === 'look' ? [...shift.here].sort((a, b) => a - b) : shift.seats).map((seat) => ({ name: who.name(seat), colour: who.colour(seat), here: shift.here.has(seat), ink: phase === 'look' ? 1 : left(seat) })) : [],
      ...(decided ? { verdict: { title: verdict(shift), text: tallyText(shift), ok: take.ok } } : {}),
    },
    ...(phase === 'draw' && !shift.waits() ? { shout: 'Draw!' } : {}),
    count: shift.count,
  };
}
