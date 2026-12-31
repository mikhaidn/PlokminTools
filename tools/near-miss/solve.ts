/**
 * Finds a way up each floor, to prove that there is one: `node tools/near-miss/solve.ts [floor …]` writes routes.ts.
 * A beam search over what a pair of hands can do, four ticks at a time. It isn't part of the page.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bit, type Pad } from '../topping-out/rules.ts';
import { care, hookAt, initialClimb, PLANS, riggerOf, stepClimb, type Climb } from './climb.ts';
import { FLOORS } from './floors.ts';
import { COLS, ROWS, TILE, type Plan } from './plan.ts';
import { KEYS, padOf, STEP } from './route.ts';

const WIDTH = Number(process.env.WIDTH ?? 900);
const LAYERS = 420;

/** Letters to go from every letter to one of them, around whatever is solid. */
function away(plan: Plan, to: { x: number; y: number }, open: boolean): Float32Array {
  const far = new Float32Array(COLS * ROWS).fill(1e4);
  const at = (col: number, row: number) => row * COLS + col;
  const first = [Math.floor(to.x / TILE), ROWS - 1 - Math.floor(to.y / TILE)] as const;
  const queue: (readonly [number, number])[] = [first];
  far[at(...first)] = 0;
  const hard = (col: number, row: number) => (open ? '#%?' : '#%?G').includes(plan.floor.map[row]![col]!);
  while (queue.length) {
    const [col, row] = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const [c, r] = [col + dx, row + dy];
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS || hard(c, r) || (dx && dy && (hard(c, row) || hard(col, r)))) continue;
      const d = far[at(col, row)]! + Math.hypot(dx, dy);
      if (d < far[at(c, r)]! - 0.01) {
        far[at(c, r)] = d;
        queue.push([c, r]);
      }
    }
  }
  return far;
}

interface Node {
  c: Climb;
  score: number;
  key: string;
  from: Node | null;
}

/** With as much room to spare as there is. */
export function solve(floor: number): { route: string; spare: number } | null {
  for (const spare of [1.8, 0.9, 0]) {
    care.more = spare;
    const route = search(floor);
    care.more = 0;
    if (route !== null) return { route, spare };
  }
  return null;
}

function search(floor: number): string | null {
  const plan = PLANS[floor]!;
  const maps = new Map<string, Float32Array>();
  const map = (to: { x: number; y: number }, open: boolean) => {
    const id = `${to.x},${to.y},${open}`;
    if (!maps.has(id)) maps.set(id, away(plan, to, open));
    return maps.get(id)!;
  };
  const wanted = plan.things.filter((t) => t.k === 'target');
  const score = (c: Climb): number => {
    const { x, y } = riggerOf(c);
    const cell = Math.min(ROWS - 1, Math.max(0, ROWS - 1 - Math.floor((y + 8) / TILE))) * COLS + Math.min(COLS - 1, Math.max(0, Math.floor(x / TILE)));
    const left = wanted.filter((t) => !c.broken.includes(t.id));
    if (left.length) return left.length * 60 + Math.min(...left.map((t) => map(t, false)[cell]!));
    return (plan.spots.length - 1 - c.spot) * 60 + map(plan.spots[c.spot]!, true)[cell]! + Math.hypot(hookAt(c, c.t).x - x, hookAt(c, c.t).y - y) / 80;
  };
  let layer: Node[] = [{ c: stepClimb(initialClimb(), [{ k: 'floor', floor }]), score: 0, key: '', from: null }];
  const keys = Object.keys(KEYS).filter((k) => !plan.floor.legs || !(padOf(k).b & bit('special'))).filter((k) => wanted.length || !'xz'.includes(k));
  for (let n = 0; n < LAYERS; n++) {
    const next = new Map<string, Node>();
    for (const node of layer)
      for (const key of keys) {
        const f = riggerOf(node.c);
        const pad: Pad = padOf(key);
        // In the middle of something, only the stick does anything.
        if (pad.b & ~bit('jump') && (f.act === 'move' || f.act === 'helpless' || f.act === 'airDodge' || f.act === 'land')) continue;
        let c = stepClimb(node.c, [{ k: 'pad', pad }]);
        for (let i = 1; i < STEP && c.phase === 'play'; i++) c = stepClimb(c, []);
        const here: Node = { c, score: 0, key, from: node };
        if (c.phase === 'up') {
          let route = '';
          for (let at: Node = here; at.from; at = at.from) route = at.key + route;
          return route;
        }
        if (c.phase !== 'play') continue;
        const g = riggerOf(c);
        const id = [Math.round(g.x / 2.5), Math.round(g.y / 2.5), Math.round(g.vx * 2), Math.round(g.vy * 1.5), g.act, g.move, g.jumps, g.floor === null, g.pad.b, c.spot, c.broken.length, c.gone.filter((v) => v >= 0).length].join();
        here.score = score(c);
        const other = next.get(id);
        if (!other || other.score > here.score) next.set(id, here);
      }
    // The closest ones, and a few from everywhere else, for floors where the way there first goes the other way.
    const all = [...next.values()].sort((a, b) => a.score - b.score);
    const spread = new Map<string, number>();
    const others = all.slice(WIDTH).filter((o) => {
      const { x, y } = riggerOf(o.c);
      const cell = `${Math.round(x / 12)},${Math.round(y / 12)}`;
      spread.set(cell, (spread.get(cell) ?? 0) + 1);
      return spread.get(cell)! <= 3;
    });
    layer = [...all.slice(0, WIDTH), ...others];
    if (!layer.length) return null;
    if (process.env.LOUD && n % 10 === 0) console.log(n, all.length, layer[0]!.score.toFixed(1), Math.round(riggerOf(layer[0]!.c).x), Math.round(riggerOf(layer[0]!.c).y));
  }
  return null;
}

/** How many of a hundred go well when every change of the hands comes up to `off` ticks early or late. */
export function shaky(floor: number, route: string, off: number): number {
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let well = 0;
  for (let n = 0; n < 100; n++) {
    let c = stepClimb(initialClimb(), [{ k: 'floor', floor }]);
    const at = new Map<number, Pad>();
    let before = '';
    [...route].forEach((key, i) => {
      if (key !== before) at.set(Math.max(0, i * STEP + Math.round((random() * 2 - 1) * off)), padOf(key));
      before = key;
    });
    for (let t = 0; t < route.length * STEP + 60 && c.phase === 'play'; t++) c = stepClimb(c, at.has(t) ? [{ k: 'pad', pad: at.get(t)! }] : []);
    if (c.phase === 'up') well++;
  }
  return well;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const file = resolve(import.meta.dirname, 'routes.ts');
  const routes: string[] = existsSync(file) ? [...readFileSync(file, 'utf8').matchAll(/^ {2}'(.*)',$/gm)].map((m) => m[1]!) : [];
  const which = process.argv.slice(2).map((n) => Number(n) - 1);
  for (const floor of which.length ? which : FLOORS.keys()) {
    const from = performance.now();
    const found = solve(floor);
    const route = found?.route ?? null;
    console.log(`${floor + 1} ${FLOORS[floor]!.name}: ${route === null ? 'NO WAY UP' : `${((route.length * STEP) / 60).toFixed(1)} s, ${found!.spare} to spare; a tick off ${shaky(floor, route, 1)}%, three off ${shaky(floor, route, 3)}%`} (${((performance.now() - from) / 1000).toFixed(0)} s) ${process.env.LOUD ? route : ''}`);
    routes[floor] = route ?? '';
  }
  if (!process.env.DRY) writeFileSync(file, `/** A way up each floor, found by solve.ts and tried by climb.test.ts. See route.ts for the letters. */\nexport const ROUTES: readonly string[] = [\n${Array.from(FLOORS, (_, i) => `  '${routes[i] ?? ''}',\n`).join('')}];\n`);
}
