/** The pictures to puzzle, drawn here so that there is nothing to download. The same on every device. */
import { BOARD, dice } from './cut.ts';
import type { PictureName } from './table.ts';

const { w: W, h: H } = BOARD;
type Ctx = CanvasRenderingContext2D;
type Roll = () => number;

const between = (roll: Roll, lo: number, hi: number) => lo + roll() * (hi - lo);
const pick = <T>(roll: Roll, list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;

function wash(c: Ctx, y0: number, y1: number, ...colours: string[]): void {
  const g = c.createLinearGradient(0, y0, 0, y1);
  colours.forEach((colour, i) => g.addColorStop(i / (colours.length - 1), colour));
  c.fillStyle = g;
  c.fillRect(0, y0, W, y1 - y0);
}
function shape(c: Ctx, fill: string, ...points: (readonly [number, number])[]): void {
  c.fillStyle = fill;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fill();
}
function dot(c: Ctx, fill: string, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, 7);
  c.fill();
}
function line(c: Ctx, colour: string, width: number, path: string): void {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.stroke(new Path2D(path));
}
/** A ridge from one side to the other, filled down to the bottom. */
function ridge(c: Ctx, fill: string, y: number, swell: number, length: number, shift: number): void {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) c.lineTo(x, y + Math.sin(x / length + shift) * swell + Math.sin(x / length / 0.37 + shift * 2) * swell * 0.35);
  c.lineTo(W, H);
  c.fill();
}
function cloud(c: Ctx, colour: string, x: number, y: number, s: number): void {
  for (const [dx, dy, r] of [[-34, 4, 15], [-14, -7, 21], [12, -11, 25], [36, 1, 17]] as const) dot(c, colour, x + dx * s, y + dy * s, r * s);
  c.fillRect(x - 40 * s, y + 2 * s, 84 * s, 16 * s);
}

// ---------- A town by the water ----------

const WALLS = ['#e4572e', '#f3a712', '#f6e3bd', '#d98c9f', '#6fa8bf', '#f0efe6', '#c8443a', '#8fb58a', '#f2c879', '#e98a5b', '#7d8fc4', '#fbd3c0'];
const ROOFS = ['#a63d2f', '#8a3b32', '#c4573d', '#5b4a5e'];
const SHUTTERS = ['#2f6f73', '#274c77', '#7a2e3a', '#3f6b45', '#f7f3e8'];

function house(c: Ctx, roll: Roll, x: number, foot: number, w: number, h: number): void {
  const wall = pick(roll, WALLS);
  const roof = pick(roll, ROOFS);
  const top = foot - h;
  c.fillStyle = wall;
  c.fillRect(x, top, w, h + 40);
  c.fillStyle = 'rgb(60 25 45 / 0.16)';
  c.fillRect(x + w * 0.8, top, w * 0.2, h + 40);
  if (roll() < 0.7) {
    const rise = between(roll, 10, 20);
    shape(c, roof, [x - 3, top + 1], [x + w / 2, top - rise], [x + w + 3, top + 1]);
    if (roll() < 0.6) {
      c.fillStyle = '#7d4a43';
      c.fillRect(x + w * 0.68, top - rise * 0.95, 6, rise * 0.8);
    }
  } else {
    c.fillStyle = roof;
    c.fillRect(x - 2, top - 5, w + 4, 7);
  }
  const across = Math.max(2, Math.floor(w / 15));
  const step = w / across;
  const shutter = pick(roll, SHUTTERS);
  for (let row = 0; row * 21 + 24 < h; row++)
    for (let i = 0; i < across; i++) {
      const [wx, wy] = [x + step * (i + 0.5) - 3.5, top + 9 + row * 21];
      if (roll() < 0.1) continue;
      c.fillStyle = shutter;
      c.fillRect(wx - 2.6, wy, 12.2, 11);
      c.fillStyle = roll() < 0.3 ? '#ffe28a' : '#33415c';
      c.fillRect(wx, wy, 7, 11);
      if (roll() < 0.25) {
        c.fillStyle = '#4f8f52';
        c.fillRect(wx - 3, wy + 11, 13, 3);
        dot(c, pick(roll, ['#ff5d73', '#ffd23f', '#fff']), wx + between(roll, 0, 7), wy + 11, 2);
      }
    }
}
function cypress(c: Ctx, x: number, foot: number, h: number): void {
  dot(c, '#2f5d4a', x, foot - h / 2, h * 0.13, h / 2);
  dot(c, '#3f7a5c', x - h * 0.04, foot - h * 0.52, h * 0.06, h * 0.4);
}
function sailing(c: Ctx, x: number, y: number, s: number, sail: string, stripe: string, hull: string): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  shape(c, 'rgb(20 60 80 / 0.28)', [-34, 14], [36, 14], [20, 30], [-22, 30]);
  c.fillStyle = '#5a3b2e';
  c.fillRect(-1.5, -78, 3, 82);
  shape(c, sail, [3, -76], [36, -6], [3, -6]);
  shape(c, stripe, [3, -48], [16, -48], [25, -29], [3, -29]);
  shape(c, '#fffaf0', [-4, -66], [-26, -6], [-4, -6]);
  shape(c, hull, [-36, 0], [40, 0], [28, 15], [-26, 15]);
  shape(c, '#fffaf0', [-36, 0], [40, 0], [37, 4], [-33, 4]);
  c.restore();
}

function harbour(c: Ctx, roll: Roll): void {
  wash(c, 0, 260, '#4f9fc9', '#a9d8dc', '#ffe3b5');
  dot(c, 'rgb(255 244 200 / 0.55)', 596, 78, 50);
  dot(c, '#fff3c4', 596, 78, 32);
  cloud(c, '#fffaf0', 120, 62, 1.15);
  cloud(c, '#fdeedd', 330, 38, 0.85);
  cloud(c, '#fffaf0', 700, 120, 0.7);
  ridge(c, '#8fb7b3', 170, 22, 90, 1);
  ridge(c, '#6f9f86', 205, 14, 70, 3);
  for (let i = 0; i < 26; i++) cypress(c, between(roll, 0, W), between(roll, 190, 225), between(roll, 18, 34));
  // Rows of houses down the hill, the nearest ones last.
  for (let row = 0; row < 4; row++) {
    const foot = 238 + row * 36;
    for (let x = -14 - row * 7; x < W; ) {
      const w = between(roll, 32, 56);
      house(c, roll, x, foot + between(roll, -7, 7), w, between(roll, 44, 78));
      x += w + (roll() < 0.18 ? 12 : 1);
      if (roll() < 0.16) cypress(c, x - 3, foot + 6, between(roll, 30, 48));
    }
    if (row === 1) {
      // The church stands above the two rows in front.
      c.fillStyle = '#f7ecd3';
      c.fillRect(352, 118, 42, 170);
      c.fillStyle = '#e0cfab';
      c.fillRect(383, 118, 11, 170);
      dot(c, '#3f8f8a', 373, 118, 24, 26);
      c.fillStyle = '#f7ecd3';
      c.fillRect(346, 117, 54, 9);
      line(c, '#c9962f', 3, 'M373 95V72M366 80h14');
      dot(c, '#fff', 372, 147, 11);
      line(c, '#33415c', 2, 'M372 147v-8M372 147h6');
      dot(c, '#33415c', 372, 178, 7, 11);
    }
  }
  // The quay.
  c.fillStyle = '#d8c3a0';
  c.fillRect(0, 352, W, 16);
  c.fillStyle = '#a98f78';
  c.fillRect(0, 366, W, 26);
  for (let i = 0; i < 90; i++) {
    c.fillStyle = pick(roll, ['#b89d85', '#98806b', '#c4ab92']);
    c.fillRect(Math.floor(between(roll, 0, 50)) * 15 + (i % 2) * 7, 368 + (i % 3) * 8, 13, 6);
  }
  for (let i = 0; i < 6; i++) {
    const x = 26 + i * 128;
    const colour = pick(roll, ['#e4572e', '#2f6f73', '#f3a712', '#274c77']);
    for (let s = 0; s < 6; s++) shape(c, s % 2 ? '#fffaf0' : colour, [x + s * 9 + 3, 322], [x + s * 9 + 12, 322], [x + s * 9 + 10 + s * 0.8, 337], [x + s * 9 + s * 0.8, 337]);
    c.fillStyle = '#5a3b2e';
    c.fillRect(x + 4, 336, 2, 18);
    c.fillRect(x + 54, 336, 2, 18);
    dot(c, '#7a4a34', x + 20, 348, 8, 3);
    dot(c, '#7a4a34', x + 42, 348, 8, 3);
    line(c, '#33415c', 2.5, `M${x + 92} 354V312`);
    dot(c, '#ffe28a', x + 92, 309, 5);
  }
  wash(c, 390, H, '#3f9fa8', '#1f6f8c', '#174f73');
  for (let i = 0; i < 70; i++) {
    c.fillStyle = pick(roll, WALLS);
    c.globalAlpha = 0.34;
    c.fillRect(between(roll, -10, W), 392 + between(roll, 0, 34), between(roll, 12, 40), between(roll, 2, 5));
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 120; i++) {
    const y = between(roll, 398, H);
    const x = between(roll, 0, W);
    const long = 5 + (y - 390) * 0.16;
    line(c, i % 3 ? 'rgb(190 240 235 / 0.5)' : 'rgb(10 50 85 / 0.35)', 1.8, `M${x} ${y}q${long / 2} -${long / 5} ${long} 0`);
  }
  sailing(c, 118, 440, 0.95, '#ffd23f', '#e4572e', '#274c77');
  sailing(c, 430, 418, 0.62, '#fffaf0', '#2fa39a', '#c8443a');
  sailing(c, 640, 452, 1.1, '#f27059', '#fffaf0', '#2f6f73');
  // A rowing boat, and a buoy.
  shape(c, '#7a2e3a', [268, 458], [350, 458], [336, 476], [282, 476]);
  shape(c, '#f3a712', [268, 458], [350, 458], [347, 463], [271, 463]);
  line(c, '#e8d2a6', 3, 'M290 454 256 482M328 454 366 480');
  dot(c, '#e4572e', 536, 474, 9, 11);
  c.fillStyle = '#fffaf0';
  c.fillRect(528, 471, 16, 5);
  for (const [x, y] of [[214, 96], [244, 82], [470, 64], [498, 84], [530, 58]] as const) line(c, '#38506b', 2.2, `M${x - 9} ${y - 3}q5 -5 9 3q4 -8 10 -4`);
}

// ---------- Under water ----------

const CORALS = ['#ff6b6b', '#ff9f5a', '#ffd166', '#e85d9e', '#b57bee', '#ff8fa3', '#7be0ad', '#f4845f'];

function branch(c: Ctx, roll: Roll, colour: string, x: number, y: number, long: number, turn: number, width: number): void {
  const [ex, ey] = [x + Math.sin(turn) * long, y - Math.cos(turn) * long];
  c.lineCap = 'round';
  line(c, colour, width, `M${x} ${y}L${ex} ${ey}`);
  if (long < 9) return dot(c, '#fff4e0', ex, ey, width * 0.42);
  for (const side of [-1, 1]) branch(c, roll, colour, ex, ey, long * between(roll, 0.62, 0.82), turn + side * between(roll, 0.25, 0.6), width * 0.74);
}
function fish(c: Ctx, x: number, y: number, s: number, body: string, band: string, left: boolean): void {
  c.save();
  c.translate(x, y);
  c.scale(left ? -s : s, s);
  shape(c, band, [-16, 0], [-32, -13], [-27, 0], [-32, 13]);
  shape(c, band, [-8, -10], [6, -20], [10, -8]);
  shape(c, band, [-4, 9], [4, 18], [8, 8]);
  dot(c, body, 0, 0, 21, 13);
  c.save();
  c.beginPath();
  c.ellipse(0, 0, 21, 13, 0, 0, 7);
  c.clip();
  c.fillStyle = band;
  c.fillRect(-12, -14, 6, 28);
  c.fillRect(2, -14, 5, 28);
  c.fillStyle = 'rgb(255 255 255 / 0.25)';
  c.fillRect(-22, -14, 44, 8);
  c.restore();
  dot(c, '#fff', 13, -3, 4);
  dot(c, '#10243f', 14, -3, 2.1);
  c.restore();
}

function reef(c: Ctx, roll: Roll): void {
  wash(c, 0, H, '#6fe0e0', '#1f9fc4', '#14629c', '#123a72');
  for (let i = 0; i < 7; i++) {
    const x = -40 + i * 118 + between(roll, -20, 20);
    shape(c, `rgb(255 255 255 / ${between(roll, 0.05, 0.13)})`, [x, 0], [x + between(roll, 24, 60), 0], [x + 190, 420], [x + 80, 420]);
  }
  for (let i = 0; i < 40; i++) line(c, 'rgb(255 255 255 / 0.55)', 2, `M${between(roll, 0, W)} ${between(roll, 3, 26)}q9 -6 18 0q9 6 18 0`);
  ridge(c, '#1b5590', 330, 40, 80, 2);
  ridge(c, '#1a4680', 380, 30, 52, 5);
  // A shoal, all going the same way.
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const [x, y] = [250 + t * 270 + between(roll, -22, 22), 96 + Math.sin(t * 5) * 34 + between(roll, -24, 24)];
    dot(c, i % 4 ? '#ffe27a' : '#fff6cf', x, y, 8, 3.6, 0.15);
    shape(c, '#f2b83b', [x - 6, y - 1], [x - 13, y - 6], [x - 12, y + 4]);
  }
  // Sand, and everything that grows on it.
  ridge(c, '#e8cf9a', 448, 12, 95, 0.6);
  for (let i = 0; i < 150; i++) dot(c, pick(roll, ['#d1b17a', '#f7e6bf', '#c69e6a']), between(roll, 0, W), between(roll, 462, H), between(roll, 1, 3));
  for (let i = 0; i < 9; i++) {
    const [x, r] = [between(roll, 0, W), between(roll, 24, 46)];
    dot(c, pick(roll, ['#5a4a7f', '#6b5b95', '#3f5f8a', '#7a4f7a']), x, 462, r * 1.4, r);
  }
  for (let i = 0; i < 16; i++) {
    const x = 14 + i * 48 + between(roll, -12, 12);
    const colour = pick(roll, CORALS);
    const y = 468 + between(roll, -8, 8);
    const kind = i % 4;
    if (kind === 0) branch(c, roll, colour, x, y, between(roll, 24, 33), between(roll, -0.15, 0.15), 9);
    else if (kind === 1) {
      // Tubes.
      for (let k = 0; k < 5; k++) {
        const [tx, h] = [x - 22 + k * 11, between(roll, 34, 88)];
        c.fillStyle = colour;
        c.fillRect(tx - 6, y - h, 12, h);
        dot(c, colour, tx, y - h, 8, 5);
        dot(c, '#4a2350', tx, y - h, 5, 2.8);
      }
    } else if (kind === 2) {
      // A brain coral.
      const r = between(roll, 26, 38);
      dot(c, colour, x, y - r * 0.4, r * 1.2, r);
      for (let k = -3; k <= 3; k++) line(c, 'rgb(90 20 70 / 0.35)', 2.4, `M${x + k * r * 0.3} ${y - r * 1.2 + Math.abs(k) * 5}q-7 ${r * 0.3} 0 ${r * 0.6}t0 ${r * 0.6}`);
    } else {
      // Weed.
      for (let k = 0; k < 6; k++) {
        const h = between(roll, 70, 150);
        const sway = between(roll, -16, 16);
        line(c, pick(roll, ['#3fbf8a', '#2a9d74', '#7fd67a']), 6, `M${x + k * 7 - 18} ${y + 6}q${sway} ${-h / 4} 0 ${-h / 2}t0 ${-h / 2}`);
      }
    }
  }
  // A sea star and two shells.
  c.save();
  c.translate(404, 478);
  for (let i = 0; i < 5; i++) {
    c.rotate((2 * Math.PI) / 5);
    shape(c, '#ff7b3a', [-6, 0], [0, -21], [6, 0]);
  }
  dot(c, '#ffb38a', 0, 0, 5);
  c.restore();
  // The turtle.
  c.save();
  c.translate(560, 208);
  c.rotate(-0.22);
  for (const [x, y, turn, rx] of [[34, -36, -0.9, 34], [30, 36, 0.8, 32], [-42, -26, 0.7, 19], [-42, 26, -0.7, 19]] as const) dot(c, '#6fae6a', x, y, rx, 11, turn);
  dot(c, '#7fbd74', 70, 0, 19, 13);
  dot(c, '#10243f', 77, -5, 2.6);
  dot(c, '#4b7f4f', 0, 0, 56, 41);
  dot(c, '#8a6a3b', 0, 0, 50, 36);
  for (const [x, y] of [[0, 0], [-27, 0], [27, 0], [-14, -20], [14, -20], [-14, 20], [14, 20]] as const) shape(c, '#c99f52', ...[0, 1, 2, 3, 4, 5].map((k) => [x + Math.cos((k * Math.PI) / 3) * 11.5, y + Math.sin((k * Math.PI) / 3) * 9] as const));
  c.restore();
  // A jellyfish on either side.
  for (const [x, y, s, colour] of [[86, 150, 1.15, '#ffb3d9'], [694, 92, 0.85, '#d9c2ff'], [172, 232, 0.7, '#ffd9b3']] as const) {
    c.globalAlpha = 0.88;
    for (let k = -3; k <= 3; k++) line(c, colour, 3 * s, `M${x + k * 9 * s} ${y}q${9 * s} ${18 * s} 0 ${36 * s}t0 ${(34 - Math.abs(k) * 6) * s}`);
    c.fillStyle = colour;
    c.beginPath();
    c.ellipse(x, y + 3, 36 * s, 34 * s, 0, Math.PI, 0);
    c.fill();
    dot(c, 'rgb(255 255 255 / 0.5)', x - 12 * s, y - 14 * s, 9 * s, 5 * s, -0.6);
    c.globalAlpha = 1;
  }
  const colours = [['#ff7f3f', '#fff6e6'], ['#5ad1e6', '#17375e'], ['#ffd23f', '#e8478b'], ['#f04e6a', '#ffe9a8'], ['#9b7bf0', '#ffd23f']] as const;
  for (const [i, [x, y, s]] of ([[300, 262, 1.35], [410, 330, 1], [232, 340, 0.85], [88, 338, 1.2], [676, 320, 1.25], [560, 352, 0.9], [468, 258, 0.75], [350, 398, 0.7], [716, 216, 0.8], [30, 256, 0.75], [622, 398, 0.7]] as const).entries()) {
    const [body, band] = colours[i % colours.length]!;
    fish(c, x, y, s, body, band, i % 3 === 0);
  }
  for (let i = 0; i < 42; i++) {
    const [x, y, r] = [pick(roll, [60, 330, 520, 700]) + between(roll, -16, 16), between(roll, 20, 430), between(roll, 2, 7)];
    dot(c, 'rgb(255 255 255 / 0.28)', x, y, r);
    dot(c, 'rgb(255 255 255 / 0.8)', x - r * 0.3, y - r * 0.35, r * 0.28);
  }
}

// ---------- Balloons over the fields ----------

function balloon(c: Ctx, x: number, y: number, r: number, colours: readonly string[], zigzag: boolean): void {
  c.save();
  c.translate(x, y);
  c.scale(r / 50, r / 50);
  const skin = new Path2D('M0 -52C34 -52 52 -28 52 -2C52 26 24 44 13 66H-13C-24 44 -52 26 -52 -2C-52 -28 -34 -52 0 -52Z');
  c.save();
  c.clip(skin);
  // Stripes that bend around it.
  const n = 8;
  for (let i = 0; i < n; i++) {
    const [a, b] = [-54 * Math.cos((i / n) * Math.PI), -54 * Math.cos(((i + 1) / n) * Math.PI)];
    c.fillStyle = colours[i % colours.length]!;
    c.beginPath();
    c.moveTo(0, -54);
    c.bezierCurveTo(a * 1.35, -40, a * 1.2, 26, a * 0.22, 68);
    c.lineTo(b * 0.22, 68);
    c.bezierCurveTo(b * 1.2, 26, b * 1.35, -40, 0, -54);
    c.fill();
  }
  if (zigzag) {
    c.fillStyle = colours[2] ?? '#fff';
    c.beginPath();
    c.moveTo(-60, 4);
    for (let i = 0; i <= 10; i++) c.lineTo(-60 + i * 12, i % 2 ? -14 : 2);
    for (let i = 10; i >= 0; i--) c.lineTo(-60 + i * 12, i % 2 ? 0 : 16);
    c.fill();
  }
  dot(c, 'rgb(255 255 255 / 0.22)', -22, -20, 13, 24, 0.35);
  shape(c, 'rgb(50 20 70 / 0.16)', [22, -60], [60, -60], [60, 70], [6, 70], [34, 10]);
  c.restore();
  line(c, '#5b4636', 1.6, 'M-12 66 -9 82M12 66 9 82M-4 66 -3 82M4 66 3 82');
  c.fillStyle = '#a8703f';
  c.fillRect(-11, 81, 22, 15);
  c.fillStyle = '#7d4f2b';
  c.fillRect(-12, 80, 24, 4);
  c.fillRect(-11, 88, 22, 2);
  c.restore();
}

function balloons(c: Ctx, roll: Roll): void {
  wash(c, 0, 300, '#5b7fd1', '#9fb8ea', '#ffd0b8', '#ffe9b8');
  dot(c, 'rgb(255 240 190 / 0.6)', 176, 246, 58);
  dot(c, '#fff0b8', 176, 246, 38);
  for (const [x, y, s] of [[80, 56, 1], [300, 34, 0.75], [520, 70, 1.2], [690, 160, 0.95], [410, 170, 0.7], [26, 170, 0.8]] as const) cloud(c, y > 120 ? '#ffeadb' : '#f3f4ff', x, y, s);
  shape(c, '#8a86b8', [0, 290], [70, 222], [120, 262], [200, 200], [280, 270], [350, 228], [440, 290], [440, 330], [0, 330]);
  shape(c, '#7774a8', [330, 300], [440, 214], [500, 252], [590, 186], [680, 256], [750, 216], [750, 340], [330, 340]);
  shape(c, '#fff', [200, 200], [222, 219], [206, 224], [193, 217], [180, 216]);
  shape(c, '#fff', [590, 186], [617, 207], [598, 215], [584, 206], [566, 204]);
  ridge(c, '#7fae6b', 300, 9, 80, 1);
  // Fields between here and there, each a strip of its own colour with furrows towards the hills.
  const crops = ['#f2c94c', '#8fc15a', '#c98bd6', '#e8854a', '#5fa35a', '#e9dc8a', '#b5d56a', '#d9607a', '#6fbf9a', '#a3773f'];
  const eye = { x: 375, y: 262 };
  const rows = [308, 330, 362, 408, H + 4];
  for (let row = 0; row < 4; row++) {
    const [far, close] = [rows[row]!, rows[row + 1]!];
    let last = '';
    const spread = (at: number, y: number) => eye.x + (at * (y - eye.y)) / 100;
    for (let at = -960; at < 960; ) {
      const wide = between(roll, 62, 128) * (row === 3 ? 0.8 : 1);
      let colour = pick(roll, crops);
      while (colour === last) colour = pick(roll, crops);
      last = colour;
      const corners = [[spread(at, far), far], [spread(at + wide, far), far], [spread(at + wide, close), close], [spread(at, close), close]] as const;
      if (corners[1][0] > -40 || corners[2][0] > -40) {
        shape(c, colour, ...corners);
        const furrows = 6;
        for (let f = 1; f < furrows; f++) {
          const here = at + (wide * f) / furrows;
          line(c, f % 2 ? 'rgb(60 40 20 / 0.2)' : 'rgb(255 255 230 / 0.28)', 1 + row * 0.9, `M${spread(here, far)} ${far}L${spread(here, close)} ${close}`);
        }
        if (roll() < 0.4) for (let k = 0; k < 5; k++) dot(c, k % 2 ? '#3f7a45' : '#326639', spread(at, close) + k * (5 + row * 4), close - 2 - row * 2, 4 + row * 3, 5 + row * 3.4);
      }
      at += wide;
    }
  }
  // A lane, and the farm at the end of it.
  shape(c, '#f0dcb0', [452, 330], [462, 330], [520, 408], [668, H], [560, H], [486, 408]);
  for (const [x, y, s, wall] of [[430, 322, 1, '#c8443a'], [474, 326, 0.8, '#f7ecd3'], [122, 352, 1.3, '#f7ecd3'], [648, 346, 1.2, '#c8443a']] as const) {
    c.fillStyle = wall;
    c.fillRect(x - 14 * s, y - 14 * s, 28 * s, 16 * s);
    shape(c, '#6b4a4e', [x - 17 * s, y - 13 * s], [x - 9 * s, y - 25 * s], [x + 9 * s, y - 25 * s], [x + 17 * s, y - 13 * s]);
    c.fillStyle = '#33415c';
    c.fillRect(x - 9 * s, y - 9 * s, 5 * s, 5 * s);
    c.fillStyle = '#fff6df';
    c.fillRect(x + 1 * s, y - 9 * s, 8 * s, 11 * s);
  }
  // Sheep.
  for (let i = 0; i < 11; i++) {
    const [x, y] = [between(roll, 170, 330), between(roll, 425, 478)];
    dot(c, '#fffaf0', x, y, 8, 6);
    dot(c, '#33303a', x + 8, y - 2, 3.4, 3);
    line(c, '#33303a', 1.6, `M${x - 4} ${y + 4}v5M${x + 3} ${y + 4}v5`);
  }
  balloon(c, 640, 58, 25, ['#fffaf0', '#5fa8d3'], false);
  balloon(c, 236, 92, 27, ['#ffd23f', '#e8854a'], false);
  balloon(c, 44, 252, 22, ['#b57bee', '#fffaf0'], false);
  balloon(c, 706, 236, 32, ['#7be0ad', '#1f7a6d', '#fffaf0'], true);
  balloon(c, 118, 150, 58, ['#e4572e', '#fffaf0', '#274c77'], true);
  balloon(c, 550, 178, 66, ['#ffd23f', '#e8478b', '#5b3fa0', '#2fa3c4'], false);
  balloon(c, 352, 176, 88, ['#d8324a', '#ff8a3d', '#ffd23f', '#3fae6b', '#2f7fd0', '#7a4fc0'], false);
  for (const [x, y] of [[452, 60], [474, 72], [494, 56], [286, 290], [662, 128]] as const) line(c, '#40406b', 2, `M${x - 9} ${y - 3}q5 -5 9 3q4 -8 10 -4`);
}

const DRAW: Record<PictureName, (c: Ctx, roll: Roll) => void> = { harbour, reef, balloons };

/** The picture, as wide as the board times `scale`. */
export function drawPicture(name: PictureName, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  DRAW[name](c, dice(20));
  return canvas;
}
