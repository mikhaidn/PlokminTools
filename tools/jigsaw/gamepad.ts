/** A gamepad's hand on the table: the stick moves it, and A picks up and puts down. Knows of no page. */
import { eased, type PadGame, type PadMoment } from '../../src/motion/gamepad.ts';
import { BOARD, gridOf, TABLE } from './cut.ts';
import { holderOf, keepOn, pieceAt, type Hand, type Table } from './table.ts';

export interface Spot {
  x: number;
  y: number;
}

export interface PadHandOptions {
  /** Null while nothing can be done with it. */
  table(): Table | null;
  /** False when the piece can't be had. */
  grab(piece: number): boolean;
  move(x: number, y: number): void;
  drop(): void;
  /** Where the hand is, or null when it has gone. */
  show(at: Spot | null): void;
  /** They reached for a piece in somebody else's hand. */
  taken(by: Hand): void;
}

/** In table units a second: the stick, all the way over, and the cross, which is for the last bit. */
const [FAST, SLOW] = [950, 150];
/** How near a piece it has to be, as a part of one. */
const REACH = 0.35;
/** Held for longer than this while moving, A drags: letting go of it puts the piece down. */
const DRAG_MS = 300;

export const HELP: PadGame['help'] = [['Left stick', 'move your hand'], ['Cross', 'move it slowly'], ['A', 'pick up, put down']];

export class PadPointer {
  private at: Spot | null = null;
  private holding: { from: Spot; start: Spot; piece: number; since: number; moved: boolean } | null = null;

  /** `start` is where the hand first appears. */
  constructor(
    private readonly on: PadHandOptions,
    private readonly start: () => Spot = () => ({ x: BOARD.x + BOARD.w / 2, y: BOARD.y + BOARD.h / 2 }),
  ) {}

  /** The piece has gone from the hand by itself. */
  letGo(): void {
    this.holding = null;
  }

  leave(): void {
    if (!this.at) return;
    this.at = this.holding = null;
    this.on.show(null);
  }

  moment(m: PadMoment): void {
    const t = this.on.table();
    if (!t) return this.leave();
    if (!this.at) this.on.show((this.at = this.start()));
    const { left, down } = m;
    const cross = m.way === left ? { x: 0, y: 0 } : m.way;
    const by = (stick: number, step: number) => ((eased(stick) * FAST + step * SLOW) * m.ms) / 1000;
    const [dx, dy] = [by(left.x, cross.x), -by(left.y, cross.y)];
    if (dx || dy) {
      this.at = { x: Math.min(TABLE.w, Math.max(0, this.at.x + dx)), y: Math.min(TABLE.h, Math.max(0, this.at.y + dy)) };
      this.on.show(this.at);
    }
    const mine = this.holding;
    if (mine) {
      if (dx || dy) {
        mine.moved = true;
        const to = keepOn(t, t.of[mine.piece]!, mine.from.x + this.at.x - mine.start.x, mine.from.y + this.at.y - mine.start.y);
        this.on.move(to.x, to.y);
      }
      if (m.pressed('a') || m.pressed('b') || (!down.has('a') && m.released('a') && mine.moved && m.t - mine.since > DRAG_MS)) {
        this.holding = null;
        this.on.drop();
      }
    } else if (m.pressed('a')) this.reach(t, m.t);
  }

  private reach(t: Table, now: number): void {
    const at = this.at!;
    const { w, h } = gridOf(t.size);
    const piece = pieceAt(t, at.x, at.y, Math.min(w, h) * REACH);
    if (piece === null) return;
    const other = holderOf(t, piece);
    if (other) return this.on.taken(other.hand);
    const { x, y } = t.groups.get(t.of[piece]!)!;
    if (this.on.grab(piece)) this.holding = { from: { x, y }, start: at, piece, since: now, moved: false };
  }
}
