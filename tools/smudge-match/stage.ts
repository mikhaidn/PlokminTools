/** The picture of a match, on whatever shape of screen: the page in the middle, and who is who beside it or above. */
import type { Director } from './director.ts';
import { READY } from './director.ts';
import { clamp, letter } from './ink.ts';
import type { Sketch } from './sketch.ts';
import type { Face } from './smudge.ts';
import { pageText } from './text.ts';
import { PageView, type Board, type Port } from './view.ts';

/** Somebody's own part of a shared screen, while everybody draws. */
export interface Desk {
  seat: number;
  port: Port;
  sketch: Sketch | null;
  thump: { x: number; y: number } | null;
}

export interface Extra {
  names: readonly (string | null)[];
  /** Everybody who draws on this screen. */
  desks: readonly Desk[];
  /** Says this while the clock waits. */
  hint?: string;
  /** And this while there is something to watch. */
  aside?: string;
}

/** Everybody gets a copy of the whole page. Across the table, it is the right way up for them. */
export function shares(w: number, h: number, many: number): Port[] {
  if (many < 2) return [{ x: 0, y: 0, w, h }];
  if (many === 2) return h >= w ? [{ x: 0, y: h / 2, w, h: h / 2 }, { x: 0, y: 0, w, h: h / 2, turn: Math.PI }] : [{ x: 0, y: 0, w: w / 2, h }, { x: w / 2, y: 0, w: w / 2, h }];
  const [u, v] = [w / 2, h / 2];
  return [{ x: 0, y: v, w: u, h: v }, { x: u, y: v, w: u, h: v }, { x: u, y: 0, w: u, h: v, turn: Math.PI }, { x: 0, y: 0, w: u, h: v, turn: Math.PI }].slice(0, many);
}

export class Stage {
  readonly view: PageView;
  private whole: Port = { x: 0, y: 0, w: 1, h: 1 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.view = new PageView(canvas);
  }

  /** The part with the page in it, next to everybody's points. */
  get page(): Port {
    const { w, h } = this.whole;
    const top = this.rows(w, h);
    return { x: 0, y: top, w, h: h - top };
  }
  private rows(w: number, h: number): number {
    return w >= h * 1.25 ? 0 : Math.min(104, h * 0.15);
  }
  ports(many: number): Port[] {
    return many < 2 ? [this.page] : shares(this.whole.w, this.whole.h, many);
  }
  fit(): void {
    this.whole = this.view.fit();
  }
  /** From a pointer on the page to one on this canvas. */
  at(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  draw(director: Director, time: number, { names, desks, hint, aside }: Extra): void {
    const { match: m } = director;
    const { view } = this;
    this.fit();
    if (m.phase === 'off' || m.phase === 'over') return;
    const { page } = this;
    view.reach = m.reach;
    const board: Board = { paper: m.paper, next: m.next, fighters: m.fighters };
    const split = m.phase === 'draw' && desks.length > 0;
    if (split)
      for (const d of desks) {
        view.drawPad(d.port, board, d.seat, d.sketch?.pen ?? null, { time, left: director.holding ? 1 : director.left, going: !director.holding, thump: d.thump });
        view.shout(d.port, m.fighters[d.seat]!.on ? 'DRAW!' : 'THUMP!', director.holding ? -1 : director.at, 560);
        if (director.holding && hint) view.shout(d.port, hint, 300, 1e9, { y: 10.9, size: 1.05, turn: 0 });
      }
    else if (m.phase === 'roll') {
      view.drawRoll(page, m.paper, m.take!, director.reel!, Math.max(0, director.rolled), { time, names });
      view.shout(page, 'PENCILS DOWN!', director.at, 480, { size: 3 });
    } else {
      const look = m.phase === 'look';
      view.drawBoard(page, board, {
        time, torn: look && m.beat ? director.torn : null, part: clamp(director.at / 620), names,
        pop: look && !m.beat ? clamp((director.at - 500) / 900) : 1,
        ...(m.phase === 'draw' ? { left: director.left } : {}),
      });
      if (look && !m.beat) view.shout(page, pageText(m).split(' · ')[0]!.toUpperCase(), director.at - 100, 1500, { size: 3.8 });
      if (look) view.shout(page, 'READY…', director.at - director.lookFor + READY, READY, { size: 3.6 });
      if (m.phase === 'draw') view.shout(page, 'DRAW!', director.at, 560);
      if (m.phase === 'tally') {
        const won = m.last === null ? 'NOBODY' : (names[m.last] ?? 'SOMEBODY').toUpperCase();
        view.shout(page, `${won} GETS THE PAGE!`, director.at - 100, 1e9, { size: 3, y: -4.5, ...(m.last === null ? {} : { fill: view.colors[m.last]! }) });
      }
    }
    if (aside && !split && m.phase !== 'tally') view.shout(page, aside, 300, 1e9, { y: 10.9, size: 0.95, turn: 0 });
    if (!split || desks.length < 2) this.cast(director, time, names);
  }

  /** Everybody’s points: down the left side, or along the top. */
  private cast(director: Director, time: number, names: readonly (string | null)[]): void {
    const { match: m, reel } = director;
    const { view } = this;
    const { pencil: ctx, c } = view;
    const { w, h } = this.whole;
    const top = this.rows(w, h);
    const { seats } = m;
    const tally = m.phase === 'tally';
    // Big moments have the screen to themselves, where there is a side to leave.
    const big = !top && m.phase === 'roll' && reel!.cues.some((cue) => cue.big && director.rolled > cue.at - 380 && director.rolled < cue.at + cue.hold + 500);
    ctx.save();
    if (big) ctx.globalAlpha = 0.15;
    if (top) {
      ctx.fillStyle = c.desk;
      ctx.fillRect(0, 0, w, top);
    }
    const many = Math.max(seats.length, 1);
    const size = top ? Math.min(top * 0.21, (w / many) * 0.2) : Math.min(h / 24, h / (many + 1) / 3.1, (w - h) / 17);
    seats.forEach((seat, i) => {
      const f = m.fighters[seat]!;
      const gone = !f.on && m.phase !== 'off';
      const face: Face = tally && seat === m.last ? 'smug' : gone ? 'dizzy' : m.phase === 'draw' ? 'strain' : f.hurt > 1 ? 'panic' : 'calm';
      const gained = tally ? (m.gained[seat] ?? 0) : 0;
      const text = `${m.players[seat]!.points}${gained ? ` (+${gained})` : ''}`;
      const at = top ? { x: (w * (i + 0.5)) / many, y: top * 0.55 } : { x: size * 2.2, y: h / 2 + (i - (many - 1) / 2) * size * 3.1 + size * 0.7 };
      ctx.save();
      if (gone && !tally) ctx.globalAlpha *= 0.45;
      view.portrait(seat, at.x, at.y, size, face, time + seat * 400);
      if (top) {
        letter(ctx, names[seat] ?? '', at.x, top * 0.74, { size: size * 0.72, fill: view.colors[seat]!, most: (w / many) * 0.92 });
        letter(ctx, text, at.x, top * 0.91, { size: size * 0.95, fill: c.white, most: (w / many) * 0.92 });
      } else {
        letter(ctx, names[seat] ?? '', size * 4.1, at.y - size * 0.95, { size: size * 0.95, fill: view.colors[seat]!, line: c.ink, heavy: 0.3, align: 'left', most: size * 8 });
        letter(ctx, text, size * 4.1, at.y + size * 0.1, { size: size * 1.2, fill: gained ? c.gold : c.white, line: c.ink, heavy: 0.3, align: 'left', most: size * 8 });
      }
      ctx.restore();
    });
    ctx.restore();
  }

}
