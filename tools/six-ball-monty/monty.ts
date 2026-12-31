/** The computer player. It looks at every place a piece can go, and moves there no faster than a person. Pure. */
import { clear, EIGHT, FIRST_X, FORMS, groupsOf, HIGH, LAST_X, release, restAt, rollOut, rowOf, SPOTS, TOUCHING, type Board, type Piece, type Side } from './rack.ts';
import { CHAIN_BONUS, POWER, TICKS, type Act, type Table } from './table.ts';

export const LEVELS = ['calm', 'keen', 'fierce'] as const;
export type Level = (typeof LEVELS)[number];

interface Skill {
  /** Ticks from seeing a piece to the first move, and between moves. */
  think: number;
  step: number;
  /** How much its idea of a place is off, by chance. */
  blur: number;
  /** How much it cares about shapes that aren't finished. */
  plans: number;
  /** Before it lets go of a piece that is where it should be. */
  hold: number;
}
const SKILLS: Readonly<Record<Level, Skill>> = {
  calm: { think: 1.1 * TICKS, step: 14, blur: 16, plans: 0.35, hold: 55 },
  keen: { think: 0.6 * TICKS, step: 9, blur: 7, plans: 0.8, hold: 14 },
  fierce: { think: 0.3 * TICKS, step: 5, blur: 1.5, plans: 1, hold: 5 },
};

/** What five, four and three of a shape are worth to somebody who plans. */
const PART = [0, 0, 0, 1.2, 5, 14, 0] as const;

/** How good a table looks. */
function worth(board: Board, plans: number): number {
  let good = 0;
  const seen = new Set<number>();
  for (const start of SPOTS) {
    const ball = board[start];
    if (!ball) continue;
    const r = rowOf(start);
    good -= 0.05 * r * r + (r >= HIGH - 3 ? 12 : 0) + (r >= HIGH ? 400 : 0) + (ball.c === EIGHT ? 1 : 0);
    if (ball.c === EIGHT || seen.has(start)) continue;
    const group = [start];
    seen.add(start);
    for (const i of group) for (const n of TOUCHING[i]!) if (board[n]?.c === ball.c && !seen.has(n)) {
      seen.add(n);
      group.push(n);
    }
    good += group.length * group.length * 0.55;
  }
  if (!plans) return good;
  for (const { shape, spots } of FORMS) {
    let c = -1;
    let have = 0;
    for (const i of spots) {
      const ball = board[i];
      if (!ball) continue;
      if (ball.c === EIGHT || (c >= 0 && ball.c !== c)) {
        have = 0;
        break;
      }
      c = ball.c;
      have++;
    }
    good += plans * PART[have]! * (POWER[shape] / 8);
  }
  return good;
}

export interface Plan {
  x: number;
  turn: number;
}

export function choose(board: Board, piece: Piece, lean: Side, { blur, plans }: Pick<Skill, 'blur' | 'plans'>, chance: () => number): Plan {
  let best: Plan = { x: piece.x, turn: piece.turn };
  let most = -Infinity;
  for (let x = FIRST_X; x <= LAST_X; x++) {
    for (let turn = 0; turn < 6; turn++) {
      let after = rollOut(release(board, { ...piece, x, turn, y: restAt(board, x, turn) }), x < piece.x ? -1 : x > piece.x ? 1 : lean);
      let good = (chance() - 0.5) * 2 * blur;
      for (let chain = 1; ; chain++) {
        const groups = groupsOf(after);
        if (!groups.length) break;
        // Without a shape it only makes room.
        for (const g of groups) good += g.shape ? 14 * plans * POWER[g.shape] + CHAIN_BONUS * (chain - 1) : 6 + 1.5 * (after.filter(Boolean).length / 10) ** 2;
        after = rollOut(clear(after, groups), lean);
      }
      good += worth(after, plans);
      if (good > most) [most, best] = [good, { x, turn }];
    }
  }
  return best;
}

/** One of them at a table. Ask it with every tick. */
export class Monty {
  private seen = '';
  private plan: Plan | null = null;
  private wait = 0;
  private there = false;
  private readonly skill: Skill;

  constructor(level: Level, private readonly chance: () => number = Math.random) {
    this.skill = SKILLS[level];
  }

  tick(t: Table): Act | null {
    const { piece } = t;
    if (t.phase !== 'falling' || !piece) return null;
    // Eight-balls that came down around a piece call for another plan.
    const seen = `${t.dealt}/${t.served}`;
    if (this.seen !== seen) {
      this.seen = seen;
      this.there = false;
      this.plan = choose(t.board, piece, t.lean, this.skill, this.chance);
      this.wait = this.skill.think * (0.7 + 0.6 * this.chance());
    }
    if (!this.plan || --this.wait > 0) return null;
    this.wait = this.skill.step;
    const round = (this.plan.turn - piece.turn + 6) % 6;
    if (round) return { do: 'turn', by: round <= 3 ? 1 : -1 };
    if (piece.x !== this.plan.x) return { do: 'shift', by: Math.sign(this.plan.x - piece.x) };
    if (!this.there) {
      this.there = true;
      this.wait = this.skill.hold;
      return null;
    }
    this.plan = null;
    return { do: 'drop' };
  }
}
