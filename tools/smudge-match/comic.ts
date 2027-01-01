/** The last page: the best moments of the match, printed as a comic that somebody can keep. */
import { burst, chance, halftone, letter, mix, shape, widthOf } from './ink.ts';
import type { Match, Moment } from './match.ts';
import { Deck, reelOf, type Cue } from './reel.ts';
import { awards, caption, listText, points } from './text.ts';
import { PageView, type Port } from './view.ts';

export const COMIC = { w: 1080, h: 1440 };
/** Where the panels go, by how many there are: x, y, width and height out of 100. */
const GRIDS: readonly (readonly Port[])[] = [
  [],
  [{ x: 0, y: 0, w: 100, h: 100 }],
  [{ x: 0, y: 0, w: 100, h: 52 }, { x: 0, y: 54, w: 100, h: 46 }],
  [{ x: 0, y: 0, w: 100, h: 54 }, { x: 0, y: 56, w: 49, h: 44 }, { x: 51, y: 56, w: 49, h: 44 }],
  [{ x: 0, y: 0, w: 60, h: 52 }, { x: 62, y: 0, w: 38, h: 52 }, { x: 0, y: 54, w: 38, h: 46 }, { x: 40, y: 54, w: 60, h: 46 }],
  [{ x: 0, y: 0, w: 58, h: 46 }, { x: 60, y: 0, w: 40, h: 46 }, { x: 0, y: 48, w: 32, h: 52 }, { x: 34, y: 48, w: 32, h: 52 }, { x: 68, y: 48, w: 32, h: 52 }],
];

/** `names` are by seat. Gives a canvas of its own, which needs the colours of `themed`. */
export function printComic(match: Match, names: readonly (string | null)[], themed: Element, issue: number): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: COMIC.w, height: COMIC.h });
  const view = new PageView(canvas, themed);
  const { c, colors, pencil: ctx } = view;
  const name = (seat: number): string => names[seat] ?? `Player ${seat + 1}`;
  const seats = match.seats;

  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, COMIC.w, COMIC.h);
  halftone(ctx, 0, 0, COMIC.w, 210, 20, mix(c.gold, c.paper, 0.1), (_, v) => 1.1 - v * 1.1);

  // The title, and what a comic has beside it.
  letter(ctx, 'SMUDGE MATCH', 46, 92, { size: 124, fill: c.red, line: c.ink, heavy: 0.2, shade: c.ink, align: 'left', most: 790 });
  ctx.save();
  ctx.translate(946, 92);
  burst(ctx, 0, 0, 74, 104, 14, issue, c.gold, c.ink, 6);
  ctx.restore();
  letter(ctx, `No. ${issue}`, 946, 76, { size: 34, fill: c.ink, most: 120 });
  letter(ctx, '3 seconds', 946, 110, { size: 25, fill: c.ink, most: 120 });
  const winners = match.winners.map(name);
  letter(ctx, winners.length > 1 ? `${listText(winners)} share the last word` : `${winners[0] ?? 'Nobody'} gets the last word`, 50, 186, { size: 40, fill: c.ink, align: 'left', most: 830 });

  // The panels, in the order that they happened.
  const order = (m: Moment) => m.round * 1e5 + match.moments.indexOf(m);
  const moments = [...match.moments].sort((a, b) => order(a) - order(b));
  const area = { x: 44, y: 226, w: COMIC.w - 88, h: 830 };
  const deck = new Deck(() => chance(issue, moments.length + deckSeed++));
  let deckSeed = 0;
  (GRIDS[moments.length] ?? []).forEach((cell, i) => {
    const m = moments[i]!;
    const port = { x: area.x + (cell.x * area.w) / 100, y: area.y + (cell.y * area.h) / 100, w: (cell.w * area.w) / 100, h: (cell.h * area.h) / 100 };
    const found = reelOf(m.take, match.settings.feel, deck).cues.find((cue) => cue.what === m.what);
    const cue: Cue = { tick: m.what.tick, at: 0, hold: 0, what: m.what, big: 'burst', word: found?.word ?? 'SMEK!', note: '', fatal: true, seed: m.what.tick * 7 + i * 13 };
    const slant = ((i % 2) * 2 - 1) * 9;
    const frame = [{ x: port.x, y: port.y }, { x: port.x + port.w, y: port.y }, { x: port.x + port.w, y: port.y + port.h + slant }, { x: port.x, y: port.y + port.h - slant }];
    ctx.save();
    shape(ctx, frame);
    ctx.clip();
    view.panel({ ...port, h: port.h + 10 }, m.paper, m.take, cue, port.w > 400 ? 2.1 : 1.8);
    letter(ctx, cue.word, port.x + port.w / 2, port.y + 64, { size: Math.min(104, port.w * 0.2), fill: c.white, line: c.ink, heavy: 0.24, shade: c.red, turn: -0.05 + 0.1 * chance(i, issue), most: port.w * 0.88 });
    ctx.restore();
    shape(ctx, frame);
    ctx.lineWidth = 8;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    // What the narrator has to say about it.
    const words = caption(m.what, name);
    const size = 25;
    const wide = Math.min(port.w - 24, widthOf(ctx, words, size) + 28);
    const [x, y] = [port.x + (i % 2 ? port.w - wide - 12 : 12), port.y + port.h - 62];
    ctx.fillStyle = c.gold;
    ctx.fillRect(x, y, wide, 44);
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, wide, 44);
    letter(ctx, words, x + wide / 2, y + 23, { size, fill: c.ink, most: wide - 20 });
  });

  // Who was who.
  const top = 1086;
  ctx.fillStyle = c.ink;
  ctx.fillRect(0, top, COMIC.w, COMIC.h - top);
  const given = awards(match.players, seats, match.winners);
  const [cols, rows] = seats.length <= 4 ? [seats.length, 1] : [4, 2];
  const [w, h] = [(COMIC.w - 60) / cols, (COMIC.h - top - 40) / rows];
  [...seats].sort((a, b) => match.players[b]!.points - match.players[a]!.points).forEach((seat, i) => {
    const won = match.winners.includes(seat);
    const award = given.find((a) => a.seat === seat)!;
    const x = 30 + (i % cols) * w + w / 2;
    const y = top + 16 + Math.floor(i / cols) * h;
    const small = rows > 1;
    if (won) halftone(ctx, x - w / 2 + 8, y, w - 16, h - 6, 15, mix(c.gold, c.ink, 0.25), (_, v) => 1 - v);
    view.portrait(seat, x, y + h * (small ? 0.34 : 0.33), small ? 23 : 40, won ? 'smug' : (['flat', 'dizzy', 'panic', 'keen'] as const)[i % 4]!);
    letter(ctx, `${name(seat)} · ${match.players[seat]!.points}`, x, y + h * (small ? 0.64 : 0.62), { size: small ? 25 : 36, fill: colors[seat]!, most: w - 24 });
    letter(ctx, award.title, x, y + h * (small ? 0.79 : 0.76), { size: small ? 20 : 29, fill: c.white, most: w - 24 });
    letter(ctx, award.why, x, y + h * (small ? 0.92 : 0.88), { size: small ? 16 : 20, fill: c['paper-2'], most: w - 20 });
  });
  return canvas;
}

/** All eight of them, not getting along. For covers. */
export function drawCast(canvas: HTMLCanvasElement, themed: Element): void {
  const view = new PageView(canvas, themed);
  const { pencil: ctx, c } = view;
  const [w, h] = [canvas.width, canvas.height];
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(2, 1);
  burst(ctx, 0, 0, h * 0.3, h * 0.47, 21, 5, c.red, c.ink, 7);
  burst(ctx, 0, 0, h * 0.2, h * 0.36, 17, 9, c.white, c.ink, 5);
  ctx.restore();
  const back: [number, number, number][] = [[4, 0.3, 0.44], [6, 0.5, 0.36], [7, 0.7, 0.44]];
  const front: [number, number, number][] = [[3, 0.14, 0.74], [1, 0.37, 0.84], [0, 0.6, 0.86], [2, 0.84, 0.74]];
  const faces = ['smug', 'keen', 'strain', 'panic', 'strain', 'dizzy', 'shock', 'keen'] as const;
  for (const [seat, x, y] of back) view.portrait(seat, w * x, h * y, h * 0.105, faces[seat]!, 300 * seat);
  for (const [seat, x, y] of front) view.portrait(seat, w * x, h * y, h * 0.145, faces[seat]!, 300 * seat);
}

/** What a screen reader gets instead of the picture. */
export function comicText(match: Match, names: readonly (string | null)[]): string {
  const name = (seat: number): string => names[seat] ?? `Player ${seat + 1}`;
  const given = awards(match.players, match.seats, match.winners);
  return [...match.seats].sort((a, b) => match.players[b]!.points - match.players[a]!.points).map((s) => `${name(s)}: ${points(match.players[s]!.points)}, ${given.find((a) => a.seat === s)!.title}.`).join(' ');
}
