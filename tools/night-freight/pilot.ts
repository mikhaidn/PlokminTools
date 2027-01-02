/** Somebody to fly when nobody is: behind the panel, and in the tests. It looks a little way ahead and goes where the least is coming. */
import { partsOf } from './bosses.ts';
import { FOES, jaws } from './foes.ts';
import { H, MOST_PARCELS, W } from './rules.ts';
import { flying, walls, type Engine, type Run } from './state.ts';
import { LAMP_HIGH, type Hand } from './run.ts';

const SPEED = 3.4;
const DIRECTIONS = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])] as [number, number][];
/** Ticks ahead at which it looks. */
const LOOKS = [2, 5, 9, 14, 20, 27];

/** How bad it would be to be there that many ticks from now. */
function danger(run: Run, x: number, y: number, ahead: number): number {
  let bad = 0;
  const close = (ex: number, ey: number, r: number, weight = 1) => {
    const d = Math.hypot(ex - x, ey - y) - r;
    if (d < 20) bad += weight * (d < 5 ? 40 : (20 - d) ** 2 / 16);
  };
  for (const e of run.embers) close(e.x + e.vx * ahead, e.y + e.vy * ahead + (e.g * ahead * ahead) / 2, e.r);
  for (const f of run.foes) {
    const { r, solid } = FOES[f.kind];
    if (solid) {
      const { top, bottom } = jaws(run, f);
      const fx = f.x - ahead * 1.5;
      if (Math.abs(fx - x) < r + 26) bad += Math.abs(y - (top + bottom) / 2) * 0.8 + (y < top + 9 || y > bottom - 9 ? 40 : 0);
    } else close(f.x + (f.kind === 'kite' ? -3 : f.kind === 'meteor' ? f.vx : -1.6) * ahead, f.y + f.vy * ahead, r, 1.4);
  }
  if (run.boss) {
    for (const p of partsOf(run.boss)) close(p.x, p.y, p.r + 8, 1.5);
    if (run.boss.kind === 'moth' && run.boss.trick === 1 && Math.abs(y - run.boss.y) < 50) bad += 50 - Math.abs(y - run.boss.y);
    if (run.boss.loose) close(run.boss.loose.x - 3.4 * ahead, run.boss.loose.y, 26, 2);
  }
  for (const l of run.lamps) if (Math.abs(l.y - y) < LAMP_HIGH + 14) bad += 30;
  const here = walls(run, x + ahead * 1.2);
  bad += Math.max(0, 16 - (y - here.top)) ** 2 / 3 + Math.max(0, 16 - (here.bottom - y)) ** 2 / 3;
  return bad;
}

/** Where it would like to be: in front of something to shoot at, or on a parcel. */
function wish(run: Run, me: Engine): { x: number; y: number } {
  const parcel = run.parcels.find((p) => p.x > 30 && p.x < W * 0.8);
  if (parcel) return parcel;
  const mark = run.boss ?? run.foes.filter((f) => f.x > me.x + 30 && !FOES[f.kind].solid).sort((a, b) => a.x - b.x)[0];
  return { x: W * 0.22, y: mark?.y ?? H / 2 };
}

/** `waits` for that many parcels before it opens them. */
export function pilot(run: Run, me: Engine, waits = 3): Hand {
  if (!flying(run).includes(me)) return { dx: 0, dy: 0, open: false };
  const to = wish(run, me);
  let best: [number, number] = [0, 0];
  let least = Infinity;
  for (const [dx, dy] of DIRECTIONS) {
    let bad = 0;
    for (const ahead of LOOKS) {
      const go = Math.min(ahead, 12) * SPEED;
      const [x, y] = [Math.min(W - 30, Math.max(16, me.x + dx * go)), Math.min(H - 12, Math.max(12, me.y + dy * go))];
      bad += danger(run, x, y, ahead) / (1 + ahead * 0.04);
      bad += (Math.abs(x - to.x) * 0.25 + Math.abs(y - to.y)) * 0.02;
    }
    if (bad < least) [least, best] = [bad, [dx, dy]];
  }
  return { dx: best[0] * SPEED, dy: best[1] * SPEED, open: me.parcels >= Math.min(waits, MOST_PARCELS) };
}
