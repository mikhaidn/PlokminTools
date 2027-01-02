/** The end of it: everything that was built, on paper, on the fridge. */
import { CREAM, drawEgg, drawFried, drawPipe, drawShine, FONT, INK, IRON, letter, SHELL } from './egg.ts';
import { LINE } from './jobs.ts';
import { dice, type Done } from './shift.ts';
import { JOB_TEXT } from './text.ts';
import { wallOf } from './view.ts';

export const FRIDGE = { w: 1000, h: 1290 } as const;
const MAGNETS = ['#d6402b', '#2f8f86', '#e88a1a', '#35507f', '#6a3f63', '#3a7a56'];

/** `colours` are by seat. */
export function paintFridge(done: readonly Done[], colours: readonly string[], text: string): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: FRIDGE.w, height: FRIDGE.h });
  const ctx = canvas.getContext('2d')!;
  const { w, h } = FRIDGE;
  ctx.fillStyle = '#9fc7b8';
  ctx.fillRect(0, 0, w, h);
  const shine = ctx.createLinearGradient(0, 0, w, 0);
  shine.addColorStop(0, 'rgb(0 0 0 / 0.16)');
  shine.addColorStop(0.08, 'rgb(255 255 255 / 0.2)');
  shine.addColorStop(0.5, 'rgb(255 255 255 / 0.04)');
  shine.addColorStop(1, 'rgb(0 0 0 / 0.14)');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, w, h);
  // The handle.
  ctx.fillStyle = '#e9eee6';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(w - 46, 420, 26, 330, 13);
  ctx.fill();
  ctx.stroke();

  // The title, in the letters that are on every fridge.
  const roll = dice(done.length * 97 + 5);
  const words = ['HOLD', 'EVERYTHING'];
  ctx.font = `76px ${FONT}`;
  const wide = (s: string) => [...s].reduce((sum, c) => sum + ctx.measureText(c).width + 3, 0);
  let x = (w - wide(words[0]!) - wide(words[1]!) - 34) / 2;
  let n = 0;
  for (const word of words) {
    for (const c of word) {
      const own = ctx.measureText(c).width;
      ctx.save();
      ctx.translate(x + own / 2, 104 + (roll() - 0.5) * 16);
      ctx.rotate((roll() - 0.5) * 0.24);
      letter(ctx, c, 0, 27, 76, { fill: MAGNETS[n++ % MAGNETS.length]!, heavy: 0.1 });
      ctx.restore();
      ctx.font = `76px ${FONT}`;
      x += own + 3;
    }
    x += 34;
  }

  const [pw, ph] = [410, 318];
  done.forEach((d, i) => {
    const px = 62 + (i % 2) * 440 + pw / 2;
    const py = 196 + Math.floor(i / 2) * 342 + ph / 2;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((roll() - 0.5) * 0.07);
    paper(ctx, d, colours, pw, ph, i);
    ctx.restore();
  });
  if (!done.length) letter(ctx, 'Nothing to hang up', w / 2, h / 2, 60);
  letter(ctx, text, w / 2, h - 34, 38, { most: w - 100, heavy: 0.22 });
  return canvas;
}

function paper(ctx: CanvasRenderingContext2D, { take, tries, seats }: Done, colours: readonly string[], w: number, h: number, no: number): void {
  const { setup } = take;
  ctx.fillStyle = 'rgb(0 0 0 / 0.25)';
  ctx.fillRect(-w / 2 + 8, -h / 2 + 10, w, h);
  ctx.fillStyle = CREAM;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  const [iw, ih] = [w - 28, h - 74];
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w / 2 + 14, -h / 2 + 14, iw, ih);
  ctx.clip();
  ctx.fillStyle = wallOf(setup.id);
  ctx.fillRect(-w / 2, -h / 2, w, h);
  // As close as the lines let it, with the egg in the picture.
  const xs = [...take.lines.flatMap((l) => l.filter((_, i) => i % 2 === 0)), ...setup.eggs.filter((e) => !e.at).map((e) => e.x)];
  const ys = [...take.lines.flatMap((l) => l.filter((_, i) => i % 2 === 1)), ...setup.eggs.filter((e) => !e.at).map((e) => e.y)];
  const [x0, x1, y0, y1] = xs.length ? [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1] : [-5, 5, -8, 1];
  const s = Math.min(iw / (x1 - x0), ih / (y1 - y0), 46);
  ctx.translate(0, -h / 2 + 14 + ih / 2);
  ctx.scale(s, s);
  ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  const hot = setup.rails.filter((r) => r.ground);
  if (hot.length) {
    ctx.beginPath();
    for (const r of hot) for (const p of [r.a, r.b]) ctx.lineTo(p.x, p.y);
    ctx.lineTo(hot.at(-1)!.b.x, 60);
    ctx.lineTo(hot[0]!.a.x, 60);
    ctx.fillStyle = IRON;
    ctx.fill();
  }
  ctx.lineCap = 'round';
  for (const [colour, more] of [[INK, 0.14], [SHELL, 0]] as const)
    for (const r of setup.rails) {
      if (r.ground || r.wet) continue;
      const m = r.mount?.look(0) ?? { x: 0, y: 0, a: 0 };
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.a);
      ctx.strokeStyle = colour;
      ctx.lineWidth = r.r * 2 + more;
      ctx.beginPath();
      ctx.moveTo(r.a.x, r.a.y);
      ctx.lineTo(r.b.x, r.b.y);
      ctx.stroke();
      ctx.restore();
    }
  take.lines.forEach((l, i) => drawPipe(ctx, l, colours[seats[i]!] ?? CREAM, LINE * 2));
  take.lines.forEach((l) => drawShine(ctx, l, LINE * 2));
  for (const e of setup.eggs) if (!e.at) drawEgg(ctx, e.x, e.y, e.a, { worry: take.ok ? 0 : 0.9, glad: take.ok, time: 900 });
  ctx.restore();
  ctx.fillStyle = INK;
  letter(ctx, JOB_TEXT[setup.id].name, -w / 2 + 18, h / 2 - 20, 32, { align: 'left', fill: INK, heavy: 0, most: w * 0.6 });
  letter(ctx, take.ok ? (tries === 1 ? 'first go' : tries === 2 ? 'second go' : 'third go') : 'gave up', w / 2 - 18, h / 2 - 21, 24, { align: 'right', fill: take.ok ? '#2c6143' : '#b3321d', heavy: 0 });
  // What holds it up.
  ctx.save();
  ctx.translate(0, -h / 2 + 4);
  if (take.ok) {
    ctx.fillStyle = MAGNETS[no % MAGNETS.length]!;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.scale(34, 34);
    drawFried(ctx, 0, 0.2, 0, 9, 0);
  }
  ctx.restore();
}
