/**
 * A phone's copy of the table. What this phone moves, it shows at once, and lets go of its own idea
 * as soon as the big screen has caught up with it. Pure, apart from what it asks.
 */
import { grab, isPlaced, keepOn, PLACED, type Hand, type Table } from './table.ts';
import type { Ask, News } from './wire.ts';

/** Something this phone took hold of, until the big screen says that it is done with. */
interface Mine {
  h: number;
  piece: number;
  x: number;
  y: number;
  /** Still under the finger. */
  held: boolean;
}

export class Mirror {
  private told: Table | null = null;
  private version = 0;
  private lastHands = 0;
  private mine: Mine[] = [];
  private grabs = 0;
  private moves = 0;
  me: Hand | null = null;

  constructor(private readonly ask: (ask: Ask) => void) {}

  /** False if it was about a table that has changed since. */
  heard(news: News): boolean {
    if (news.k === 'hands') {
      if (news.v !== this.version || news.n <= this.lastHands || !this.told) return false;
      this.lastHands = news.n;
      const groups = new Map(this.told.groups);
      for (const { hand, x, y } of news.at) {
        const held = this.told.held.find((h) => h.hand === hand);
        const id = held && this.told.of[held.piece]!;
        if (id !== undefined && id !== PLACED) groups.set(id, { ...groups.get(id)!, x, y });
      }
      this.told = { ...this.told, groups };
      return true;
    }
    this.version = news.v;
    this.lastHands = 0;
    this.told = news.table;
    this.mine = news.fresh || !news.table ? [] : this.mine.filter((m) => m.h > news.done);
    return true;
  }

  /** The table as this phone should show it. */
  get table(): Table | null {
    let t = this.told;
    if (!t || this.me === null) return t;
    const me = this.me;
    t = { ...t, held: t.held.filter((h) => h.hand !== me) };
    for (const m of this.mine) {
      if (isPlaced(t, m.piece)) continue;
      const next: Table | null = grab(t, { hand: me, piece: m.piece });
      if (!next) continue;
      const id = next.of[m.piece]!;
      const at = keepOn(next, id, m.x, m.y);
      t = { ...next, groups: new Map(next.groups).set(id, { ...next.groups.get(id)!, ...at }), held: m.held ? next.held : t.held };
    }
    return t;
  }

  private get inHand(): Mine | undefined {
    return this.mine.find((m) => m.held);
  }
  get holding(): boolean {
    return this.inHand !== undefined;
  }
  /** Where the piece in the hand is. */
  get at(): { x: number; y: number } | null {
    const m = this.inHand;
    return m ? { x: m.x, y: m.y } : null;
  }

  grab(piece: number): boolean {
    const t = this.table;
    if (!t || this.me === null || this.inHand || !grab(t, { hand: this.me, piece })) return false;
    const { x, y } = t.groups.get(t.of[piece]!)!;
    this.mine.push({ h: ++this.grabs, piece, x, y, held: true });
    this.ask({ k: 'grab', h: this.grabs, piece });
    return true;
  }

  move(x: number, y: number): void {
    const m = this.inHand;
    if (m) [m.x, m.y] = [x, y];
  }
  /** Tells the big screen where the piece is now. As often as it should be seen to move. */
  report(): void {
    const m = this.inHand;
    if (m) this.ask({ k: 'move', h: m.h, n: ++this.moves, x: m.x, y: m.y });
  }

  drop(): void {
    const m = this.inHand;
    if (!m) return;
    m.held = false;
    this.ask({ k: 'drop', h: m.h, x: m.x, y: m.y });
  }

  /** The connection is gone, and with it whatever was in the hand. */
  lost(): void {
    this.mine = [];
  }
}
