/**
 * Finds a way up a mountain with the same hammer that you have, and writes it to route-<mountain>.ts, where the
 * unit tests climb by it. `node tools/meltdown/solve.ts <mountain> [from leg] [to leg]`, with DRY=1 to only look.
 */
import { writeFileSync } from 'node:fs';
import { groundFor, type Mountain } from './mountain.ts';
import { MOUNTAINS, mountainBy } from './mountains.ts';
import { follow, HAND, type Move } from './follow.ts';
import { REACH, standing, step, type Swing } from './swing.ts';

const dry = !!process.env.DRY;
const SECONDS = Number(process.env.SECONDS ?? 60);
let seed = Number(process.env.SEED ?? 7);
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const round = (v: number) => Math.round(v * 100) / 100;

interface Node {
  s: Swing;
  hand: { x: number; y: number };
  ticks: number;
  from: Node | null;
  move: Move | null;
  tried: number;
}

const [id, ...legs] = process.argv.slice(2);
if (!MOUNTAINS.some((m) => m.id === id)) throw new Error(`Give ${MOUNTAINS.map((m) => m.id).join(', ')}`);
const mountain: Mountain = mountainBy(id);
const ground = groundFor(mountain);
const WAY = mountain.way;

function leg(start: Swing, hand: { x: number; y: number }, [gx, gy]: readonly [number, number]): Node | null {
  const cells = new Map<string, Node>();
  const list: Node[] = [];
  const add = (n: Node) => {
    const key = [Math.round(n.s.x / 0.3), Math.round(n.s.y / 0.3), Math.round((Math.atan2(n.s.hy - n.s.y, n.s.hx - n.s.x) / Math.PI) * 4), Math.sign(Math.round(n.s.vy / 3))].join();
    const old = cells.get(key);
    if (old && old.ticks <= n.ticks) return;
    cells.set(key, n);
    list.push(n);
  };
  const off = (s: Swing) => Math.hypot(s.x - gx, s.y - gy);
  add({ s: start, hand, ticks: 0, from: null, move: null, tried: 0 });
  const until = Date.now() + SECONDS * 1000;
  let best: Node | null = null;
  let tries = 0;
  while (Date.now() < until && !(best && tries > 4000)) {
    tries++;
    // A few at random, and the one that is closest and least tried.
    let n = list[Math.floor(random() * list.length)]!;
    for (let i = 0; i < 6; i++) {
      const other = list[Math.floor(random() * list.length)]!;
      if (off(other.s) + other.tried * 0.15 < off(n.s) + n.tried * 0.15) n = other;
    }
    n.tried++;
    const angle = random() * Math.PI * 2;
    const far = REACH * (0.35 + 0.65 * Math.sqrt(random()));
    const move: Move = [round(Math.cos(angle) * far), round(Math.sin(angle) * far), 12 + Math.floor(random() * 48)];
    let { s, hand } = n;
    for (let i = 0; i < move[2]; i++) {
      hand = follow(hand, move);
      s = step(s, hand, ground);
    }
    const next: Node = { s, hand, ticks: n.ticks + move[2], from: n, move, tried: 0 };
    if (best && next.ticks >= best.ticks) continue;
    add(next);
    if (off(s) < 0.75 && s.stand && Math.hypot(s.vx, s.vy) < 0.6) best = next;
  }
  if (!best) {
    const close = [...cells.values()].sort((a, b) => off(a.s) - off(b.s))[0]!;
    console.log(`  no way in ${tries} tries; closest ${close.s.x.toFixed(1)}, ${close.s.y.toFixed(1)}`);
  }
  return best;
}

const [first = 1, last = WAY.length - 1] = legs.map(Number);
const route: Move[] = [];
let s = standing(...WAY[first - 1]!.at);
let hand = { x: s.hx - s.x, y: s.hy - s.y };
let ok = true;
for (let i = first; i <= last; i++) {
  const { at, name } = WAY[i]!;
  const t0 = Date.now();
  const end = leg(s, hand, at);
  if (!end) {
    console.log(`${i} ${name}: NO`);
    ok = false;
    if (!dry) break;
    s = standing(...at);
    hand = { x: s.hx - s.x, y: s.hy - s.y };
    continue;
  }
  const moves: Move[] = [];
  for (let n: Node | null = end; n?.move; n = n.from) moves.unshift(n.move);
  route.push(...moves);
  console.log(`${i} ${name}: ${moves.length} moves, ${(end.ticks / 120).toFixed(1)} s (found in ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  ({ s, hand } = end);
}
if (ok && !dry && first === 1 && last === WAY.length - 1) {
  writeFileSync(new URL(`./route-${id}.ts`, import.meta.url), `/** A way up, found by solve.ts: where the hand goes, and for how many ticks. */\nimport type { Move } from './follow.ts';\n\n// prettier-ignore\nexport const ROUTE: readonly Move[] = ${JSON.stringify(route)};\n`);
  console.log(`route-${id}.ts: ${route.length} moves; hand no faster than ${HAND} m/s`);
}
