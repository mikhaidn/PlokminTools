/** A computer player with a foil: the understudy, who learns the part of whoever is missing. */
import type { ComGame, Skill } from '../../src/motion/com.ts';
import type { Play } from './play.ts';
import { other, REST, type Level, type Pad, type Player } from './rules.ts';
import { think, type Mind } from './understudy.ts';

const LEVEL: Record<Skill, Level> = { easy: 'calm', normal: 'keen', hard: 'fierce' };
/** After a longer break it doesn't think through everything it has missed. */
const MOST_TICKS = 6;

export const comFencer = (now: () => { play: Play; playerOf: (seat: number) => Player | null }): ComGame => (out, seat, skill) => {
  let mind: Mind | null = null;
  let seq = 0;
  let tick = 0;
  let said = '';
  const hold = (pad: Pad, t: number) => {
    const key = JSON.stringify(pad);
    if (key === said) return;
    said = key;
    out.tell({ k: 'pad', seq: seq++, at: t, ...pad });
  };
  return (t) => {
    const { play: s, playerOf } = now();
    const place = seat();
    const p = place === null ? null : playerOf(place);
    if (p === null || s.phase !== 'play') {
      mind = null;
      tick = s.tick;
      return hold(REST, t);
    }
    let pad = null as Pad | null;
    for (let left = Math.min(MOST_TICKS, s.tick - tick); left > 0; left--) {
      const next = think({ ...s.fencers[p], mind }, s.fencers[other(p)], { ...s, level: LEVEL[skill], tick: s.tick - left + 1 }, p);
      mind = next.mind;
      // A press on any of these ticks is a press.
      pad = { ...next.pad, b: next.pad.b | (pad?.b ?? 0) };
    }
    tick = s.tick;
    if (pad) hold(pad, t);
  };
};
