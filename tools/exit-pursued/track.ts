/** The strip that says how the tug of war is going: every set in a row, an exit at each end, and who may run. */
import { h } from '../../src/shared/dom.ts';
import type { Player } from './rules.ts';

export interface Track {
  set: number;
  last: number;
  lead: Player | null;
}

/** `names` stand at the ends, each at their own exit. */
export function drawTrack(into: HTMLElement, track: Track | null, names: readonly [string, string]): void {
  const key = JSON.stringify([track && [track.set, track.last, track.lead], names]);
  if (into.dataset.shows === key) return;
  into.dataset.shows = key;
  into.hidden = !track;
  if (!track) return into.replaceChildren();
  const exit = (p: Player) => h('span', { className: `exit${track.lead === p ? ' is-open' : ''}`, dataset: { player: String(p + 1) } }, h('i'), names[p] ? h('b', {}, names[p]) : 'Exit');
  const sets = Array.from({ length: track.last * 2 + 1 }, (_, i) => h('i', { className: i - track.last === track.set ? 'set is-on' : 'set' }));
  into.dataset.lead = track.lead === null ? '' : String(track.lead + 1);
  into.replaceChildren(exit(1), h('span', { className: 'sets' }, ...sets), exit(0));
}
