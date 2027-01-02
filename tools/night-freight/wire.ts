/** What a phone and the big screen say to each other. It comes from another device, so it is checked. Pure. */
import { MOST_PARCELS } from './rules.ts';
import type { Phase } from './state.ts';

/** To the big screen: how far the finger has gone in all, in units, and how often it has opened. So one that gets lost makes no difference. */
export interface Steer {
  k: 'steer';
  x: number;
  y: number;
  opens: number;
}
/** To a phone: how its engine is doing. */
export interface News {
  k: 'news';
  phase: Phase;
  held: boolean;
  parcels: number;
  cars: number;
  spare: number;
  /** Ticks until it is back. Negative when it isn't coming. */
  down: number;
  /** Goes up whenever it is hit, so the phone can shake. */
  hits: number;
}

const PHASES: readonly unknown[] = ['ready', 'fly', 'boss', 'fell', 'clear', 'over', 'done'] satisfies Phase[];
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const count = (v: unknown, hi: number): v is number => num(v, 0, hi) && Number.isInteger(v);

export function readSteer(data: unknown): Steer | null {
  const m = data as Partial<Steer> | null;
  if (typeof m !== 'object' || m === null || m.k !== 'steer') return null;
  const { x, y, opens } = m;
  return num(x, -1e7, 1e7) && num(y, -1e7, 1e7) && count(opens, 1e6) ? { k: 'steer', x, y, opens } : null;
}
export function readNews(data: unknown): News | null {
  const m = data as Partial<News> | null;
  if (typeof m !== 'object' || m === null || m.k !== 'news') return null;
  const { phase, held, parcels, cars, spare, down, hits } = m;
  if (!PHASES.includes(phase) || typeof held !== 'boolean' || !count(parcels, MOST_PARCELS) || !count(cars, 99) || !count(spare, 99) || !num(down, -1, 1e5) || !count(hits, 1e6)) return null;
  return { k: 'news', phase: phase!, held, parcels, cars, spare, down, hits };
}

/** Turns what a phone says it has done in all into what is new since last time. */
export class Steering {
  private last: Steer | null = null;
  private dx = 0;
  private dy = 0;
  private opens = 0;
  hear(now: Steer): void {
    const { last } = this;
    this.last = now;
    // The first says where the counting starts, and so does a page that was loaded again.
    if (!last || now.opens < last.opens) return;
    this.dx += now.x - last.x;
    this.dy += now.y - last.y;
    this.opens += now.opens - last.opens;
  }
  take(): { dx: number; dy: number; open: boolean } {
    const hand = { dx: this.dx, dy: this.dy, open: this.opens > 0 };
    this.dx = this.dy = this.opens = 0;
    return hand;
  }
}
