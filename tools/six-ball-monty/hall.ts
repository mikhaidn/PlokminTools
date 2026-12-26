/** Whatever stands still: the carpet, the tables, and who they belong to. */
import type { Look } from './balls.ts';
import { FIELD, HEAD, RAIL, ROOM, TABLE_H, TABLE_W, type Place } from './layout.ts';
import { WIDE } from './rack.ts';

export interface Owner {
  name: string;
  colour: string;
}

/** The kind of carpet that hides everything. */
function carpet(g: CanvasRenderingContext2D, w: number, h: number, look: Look): void {
  g.fillStyle = look.carpet;
  g.fillRect(0, 0, w, h);
  const cell = Math.max(46, Math.min(w, h) / 9);
  let s = 11;
  const next = () => ((s = (Math.imul(s, 1_103_515_245) + 12_345) & 0x7fffffff) / 0x7fffffff);
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = cell * 0.075;
  for (let y = 0; y < h + cell; y += cell) {
    for (let x = 0; x < w + cell; x += cell) {
      const [colour, kind] = [look.confetti[Math.floor(next() * look.confetti.length)]!, Math.floor(next() * 4)];
      g.save();
      g.translate(x + (next() - 0.5) * cell * 0.7, y + (next() - 0.5) * cell * 0.7);
      g.rotate(next() * 7);
      g.strokeStyle = g.fillStyle = colour;
      const r = cell * 0.17;
      g.beginPath();
      if (kind === 0) {
        g.moveTo(-2 * r, 0);
        for (let k = -2; k < 2; k++) g.quadraticCurveTo((k + 0.5) * r, k % 2 ? r : -r, (k + 1) * r, 0);
        g.stroke();
      } else if (kind === 1) {
        g.moveTo(0, -r);
        g.lineTo(r * 0.87, r / 2);
        g.lineTo(-r * 0.87, r / 2);
        g.closePath();
        g.stroke();
      } else if (kind === 2) {
        g.arc(0, 0, r * 0.75, 0, Math.PI * 1.4);
        g.stroke();
      } else {
        g.arc(0, 0, r * 0.32, 0, 7);
        g.fill();
      }
      g.restore();
    }
  }
}

/** Whether ink can be read on it. */
export function isLight(colour: string): boolean {
  const [r = 0, g = 0, b = 0] = (/^#(..)(..)(..)$/.exec(colour) ?? []).slice(1).map((v) => parseInt(v, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 110;
}

function table(g: CanvasRenderingContext2D, look: Look, { name, colour }: Owner): void {
  const frame = () => {
    g.beginPath();
    g.roundRect(0, HEAD, TABLE_W, TABLE_H - HEAD, 0.95);
  };
  // Its shadow, away from the lamp over the middle.
  g.fillStyle = 'rgb(10 6 22 / 0.45)';
  g.beginPath();
  g.roundRect(0.22, HEAD + 0.34, TABLE_W, TABLE_H - HEAD, 0.95);
  g.fill();

  frame();
  g.fillStyle = look.wood;
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = look.woodLow;
  g.lineWidth = 0.07;
  for (const y of [0.24, 0.5]) for (const at of [HEAD + y, TABLE_H - y]) {
    g.beginPath();
    g.moveTo(1, at);
    g.lineTo(TABLE_W - 1, at + 0.03);
    g.stroke();
  }
  // Corners in the player's colour.
  g.lineWidth = 0.1;
  g.strokeStyle = look.ink;
  g.fillStyle = colour;
  for (const [x, y] of [[0, HEAD], [TABLE_W, HEAD], [0, TABLE_H], [TABLE_W, TABLE_H]] as const) {
    g.beginPath();
    g.arc(x, y, 1.75, 0, 7);
    g.fill();
    g.stroke();
  }
  g.restore();
  g.fillStyle = look.cream;
  const sight = (x: number, y: number) => {
    g.beginPath();
    g.moveTo(x, y - 0.17);
    g.lineTo(x + 0.12, y);
    g.lineTo(x, y + 0.17);
    g.lineTo(x - 0.12, y);
    g.fill();
  };
  for (let k = 1; k <= 5; k++) for (const x of [RAIL / 2, TABLE_W - RAIL / 2]) sight(x, HEAD + ((TABLE_H - HEAD) * k) / 6);
  for (let k = 1; k <= 3; k++) sight((TABLE_W * k) / 4, TABLE_H - RAIL / 2);
  frame();
  g.strokeStyle = look.ink;
  g.lineWidth = 0.13;
  g.stroke();

  const [fx, fy, fh] = [RAIL, HEAD + RAIL, ROOM + FIELD];
  const light = g.createRadialGradient(TABLE_W / 2, fy + fh * 0.42, 1, TABLE_W / 2, fy + fh * 0.42, fh * 0.75);
  light.addColorStop(0, look.felt);
  light.addColorStop(1, look.feltLow);
  g.fillStyle = light;
  g.fillRect(fx, fy, WIDE, fh);
  g.fillStyle = 'rgb(20 60 60 / 0.16)';
  g.fillRect(fx, fy, WIDE, 0.3);
  g.lineWidth = 0.11;
  g.strokeRect(fx, fy, WIDE, fh);
  g.strokeStyle = look.chalk;
  g.lineWidth = 0.1;
  g.setLineDash([0.32, 0.26]);
  g.beginPath();
  g.moveTo(fx + 0.1, fy + ROOM);
  g.lineTo(fx + WIDE - 0.1, fy + ROOM);
  g.stroke();
  g.setLineDash([]);

  // Whose it is, and where the next three wait.
  const plate = TABLE_W - 3;
  g.strokeStyle = look.ink;
  g.lineWidth = 0.13;
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(0.1, 0.1, plate, HEAD - 0.45, 0.5);
  g.fill();
  g.stroke();
  g.fillStyle = look.ink;
  g.beginPath();
  g.roundRect(plate + 0.4, 0.1, 2.5, HEAD - 0.45, 0.5);
  g.fill();
  g.fillStyle = isLight(colour) ? look.ink : look.cream;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  let size = 1.45;
  g.font = `${size}px ${look.loud}`;
  size *= Math.min(1, (plate - 0.9) / g.measureText(name).width);
  g.font = `${size}px ${look.loud}`;
  g.fillText(name, 0.55, 0.1 + (HEAD - 0.45) / 2 + size * 0.06);
}

/** The whole hall without a ball in it. */
export function paintHall(g: CanvasRenderingContext2D, w: number, h: number, look: Look, places: readonly Place[], owners: readonly Owner[]): void {
  carpet(g, w, h, look);
  places.forEach(({ left, top, u }) => {
    const lamp = g.createRadialGradient(left + (TABLE_W * u) / 2, top + (TABLE_H * u) / 2, 0, left + (TABLE_W * u) / 2, top + (TABLE_H * u) / 2, TABLE_H * u * 0.72);
    lamp.addColorStop(0, look.carpetHigh);
    lamp.addColorStop(1, 'transparent');
    g.globalAlpha = 0.7;
    g.fillStyle = lamp;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  });
  places.forEach(({ left, top, u }, i) => {
    g.save();
    g.translate(left, top);
    g.scale(u, u);
    table(g, look, owners[i] ?? { name: '', colour: look.brass });
    g.restore();
  });
}
