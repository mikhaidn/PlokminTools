/** The painted sets: layers of cut paper, one picture each. Drawn in units, y upwards, with the boards at 0. */
import { HALF } from './stage.ts';

type G = CanvasRenderingContext2D;
type P = readonly [number, number];
export interface Scene {
  name: string;
  /** What a raised piece of the stage is made of here: its face, its edge and its lines. */
  block: readonly [string, string, string];
  paint(cut: Cutter): void;
  /** Whatever moves: hung on strings, or pushed along in a groove. */
  live?(cut: Cutter, time: number): void;
}

/** Scissors. Every piece throws a soft shadow on what is behind it. */
export class Cutter {
  readonly g: G;
  private readonly shadow: number;
  /** `shadow` is a unit in pixels, or 0 for none. */
  constructor(g: G, shadow: number) {
    this.g = g;
    this.shadow = shadow;
  }
  fill(color: string): void {
    const { g } = this;
    g.save();
    if (this.shadow) {
      g.shadowColor = 'rgb(24 12 40 / 0.42)';
      g.shadowBlur = this.shadow * 2.6;
      g.shadowOffsetY = this.shadow * 1.1;
    }
    g.fillStyle = color;
    g.fill();
    g.restore();
  }
  shape(color: string, points: readonly P[]): void {
    this.g.beginPath();
    points.forEach(([x, y], i) => (i ? this.g.lineTo(x, y) : this.g.moveTo(x, y)));
    this.g.closePath();
    this.fill(color);
  }
  box(color: string, x: number, y: number, w: number, h: number): void {
    this.shape(color, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  }
  disc(color: string, x: number, y: number, rx: number, ry = rx): void {
    this.g.beginPath();
    this.g.ellipse(x, y, rx, ry, 0, 0, 7);
    this.fill(color);
  }
  /** From one side to the other, with this for its upper edge. */
  hills(color: string, edge: (x: number) => number, from = -HALF, to = HALF, step = 3): void {
    const points: P[] = [[from, -4]];
    for (let x = from; x <= to; x += step) points.push([x, edge(x)]);
    this.shape(color, [...points, [to, edge(to)], [to, -4]]);
  }
  /** Straight onto the paper: no shadow. */
  ink(color: string, width: number, points: readonly P[]): void {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  dot(color: string, x: number, y: number, r: number): void {
    this.g.fillStyle = color;
    this.g.beginPath();
    this.g.arc(x, y, r, 0, 7);
    this.g.fill();
  }
}

/** The same scenery every time. */
const chance = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const SKY = 230;
const star = (x: number, y: number, r: number, points = 5, inner = 0.45): P[] => Array.from({ length: points * 2 }, (_, i) => [x + Math.sin((i * Math.PI) / points) * r * (i % 2 ? inner : 1), y + Math.cos((i * Math.PI) / points) * r * (i % 2 ? inner : 1)]);
const cloud = (c: Cutter, color: string, x: number, y: number, s: number) => {
  c.g.beginPath();
  for (const [dx, dy, r] of [[-14, 0, 7], [-5, 4, 9.5], [6, 3, 8], [14, -1, 6]] as const) {
    c.g.moveTo(x + dx * s + r * s, y + dy * s);
    c.g.arc(x + dx * s, y + dy * s, r * s, 0, 7);
  }
  c.g.rect(x - 14 * s, y - 7 * s, 28 * s, 8 * s);
  c.fill(color);
};
const hung = (c: Cutter, x: number, y: number) => c.ink('rgb(255 248 230 / 0.35)', 0.35, [[x, y], [x, SKY]]);

const rooftops: Scene = {
  name: 'Rooftops', block: ['#5b4b8f', '#8573bd', '#463a73'],
  paint(c) {
    const r = chance(11);
    c.box('#262a63', -HALF, -4, HALF * 2, SKY);
    for (let i = 0; i < 46; i++) c.dot('#f7e7a8', -HALF + r() * 300, 45 + r() * 150, 0.35 + r() * 0.6);
    c.disc('#39407f', 34, 78, 46);
    c.disc('#5a5fa4', 34, 78, 36);
    c.disc('#f9ecb4', 34, 78, 26);
    c.disc('#ecd98f', 42, 86, 5);
    c.disc('#ecd98f', 27, 70, 3.4);
    const houses = (color: string, roof: string, least: number, most: number, lit: string, seed: number) => {
      const q = chance(seed);
      for (let x = -HALF - 8; x < HALF; ) {
        const [w, h] = [22 + q() * 22, least + q() * (most - least)];
        if (q() < 0.6) c.box(roof, x + w * 0.62, h, 4.5, 11 + q() * 5);
        c.box(color, x, -4, w + 0.6, h + 4);
        c.shape(roof, q() < 0.5 ? [[x - 2, h], [x + w + 2, h], [x + w / 2, h + 13]] : [[x - 2, h], [x + w + 2, h], [x + w - 5, h + 8], [x + 5, h + 8]]);
        for (let wy = 10; wy < h - 7; wy += 13) for (let wx = x + 5; wx < x + w - 6; wx += 9) if (q() < 0.45) c.box(lit, wx, wy, 4, 6);
        x += w;
      }
    };
    houses('#3d3c7d', '#312f6a', 34, 62, '#8a84c4', 5);
    houses('#554a93', '#3b3375', 14, 38, '#ffd46b', 23);
    // Somebody is watching from a chimney.
    c.disc('#1b1a45', -73, 64, 3.6, 4.6);
    c.disc('#1b1a45', -73, 70.5, 2.6);
    c.shape('#1b1a45', [[-75.4, 71], [-75, 75], [-72.6, 72.6]]);
    c.shape('#1b1a45', [[-70.6, 71], [-71, 75], [-73.4, 72.6]]);
    c.box('#312f6a', -78, 44, 10, 17);
  },
  live(c, time) {
    for (const [i, [x, y, s]] of ([[-96, 104, 1.1], [104, 116, 0.9]] as const).entries()) {
      const at = x + Math.sin(time / 170 + i * 2) * 5;
      hung(c, at, y);
      cloud(c, '#6b6db3', at, y, s);
    }
  },
};

const harbour: Scene = {
  name: 'Harbour', block: ['#b5623b', '#dd9159', '#8a4526'],
  paint(c) {
    c.box('#f8dda0', -HALF, -4, HALF * 2, SKY);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI;
      c.shape('#f5c877', [[-60, 40], [-60 + Math.cos(a) * 260, 40 + Math.sin(a) * 260], [-60 + Math.cos(a + 0.085) * 260, 40 + Math.sin(a + 0.085) * 260]]);
    }
    c.disc('#f0843f', -60, 42, 27);
    c.hills('#8e6f9e', (x) => 40 + 9 * Math.sin(x / 30) + 5 * Math.sin(x / 11 + 2));
    // A lighthouse, painted in stripes.
    c.shape('#fff5df', [[108, 20], [128, 20], [123, 80], [113, 80]]);
    for (const y of [32, 52]) c.shape('#c8343f', [[109 + (y - 20) * 0.083, y], [127 - (y - 20) * 0.083, y], [126.2 - (y - 20) * 0.083, y + 10], [109.8 + (y - 20) * 0.083, y + 10]]);
    c.box('#2c2a55', 110, 80, 16, 3);
    c.box('#ffe28a', 113, 83, 10, 8);
    c.shape('#c8343f', [[110, 91], [126, 91], [118, 99]]);
  },
  live(c, time) {
    const rock = Math.sin(time / 55) * 0.05;
    const wave = (color: string, y: number, high: number, drift: number) => {
      const off = (time * drift) % 24;
      const g = c.g;
      g.beginPath();
      g.moveTo(-HALF - 24 + off, -4);
      for (let x = -HALF - 24 + off; x < HALF + 24; x += 24) {
        g.quadraticCurveTo(x, y + high, x + 12, y + high);
        g.quadraticCurveTo(x + 22, y + high * 0.9, x + 24, y);
      }
      g.lineTo(HALF + 48, -4);
      g.closePath();
      c.fill(color);
    };
    wave('#3c5c9c', 30, 6, 0.05);
    c.g.save();
    c.g.translate(18 + Math.sin(time / 240) * 12, 30 + Math.sin(time / 50) * 1.4);
    c.g.rotate(rock);
    c.box('#5a3323', -1, 8, 2, 56);
    c.shape('#fff5df', [[2, 18], [2, 60], [32, 20]]);
    c.shape('#f2cf8d', [[-2, 18], [-2, 52], [-22, 20]]);
    c.shape('#c8343f', [[0, 64], [0, 70], [-11, 67]]);
    c.shape('#7a432b', [[-32, 14], [36, 14], [25, -2], [-24, -2]]);
    c.g.restore();
    wave('#2f4886', 20, 6, -0.09);
    wave('#233566', 8, 7, 0.13);
  },
};

const forest: Scene = {
  name: 'Forest', block: ['#6e7f4c', '#a3b56c', '#4f5d35'],
  paint(c) {
    const r = chance(3);
    c.box('#cfe3a4', -HALF, -4, HALF * 2, SKY);
    c.disc('#f4f3c4', 10, 74, 44);
    const trunks = (color: string, count: number, wide: number, seed: number) => {
      const q = chance(seed);
      for (let i = 0; i < count; i++) {
        const x = -HALF + ((i + 0.2 + q() * 0.6) * 300) / count;
        const w = wide * (0.75 + q() * 0.5);
        c.shape(color, [[x - w * 1.5, -4], [x - w * 0.6, 14], [x - w * 0.45, SKY], [x + w * 0.45, SKY], [x + w * 0.6, 14], [x + w * 1.5, -4]]);
        const y = 62 + q() * 30;
        const way = q() < 0.5 ? 1 : -1;
        c.shape(color, [[x, y], [x + way * w * 3.4, y + 17], [x + way * w * 3.6, y + 14], [x, y - 8]]);
      }
    };
    trunks('#9dc081', 9, 8, 17);
    c.hills('#86ad6d', (x) => 17 + 5 * Math.sin(x / 19));
    trunks('#5b8a5c', 6, 12, 29);
    c.hills('#4c7a52', (x) => 9 + 4 * Math.sin(x / 13 + 1));
    // Eyes, in a hollow.
    c.disc('#274533', -88, 58, 6, 8);
    for (const x of [-90.4, -85.6]) {
      c.dot('#ffe28a', x, 60, 1.9);
      c.dot('#1d2a24', x + 0.4, 60, 0.9);
    }
    for (const [x, s] of [[-122, 1], [-108, 0.7], [70, 0.8], [118, 1.1]] as const) {
      c.box('#fff5df', x - 1.6 * s, -4, 3.2 * s, 14 * s);
      c.g.beginPath();
      c.g.ellipse(x, 9 * s, 8 * s, 7 * s, 0, 0, Math.PI);
      c.g.closePath();
      c.fill('#c8343f');
      for (const [dx, dy] of [[-3.5, 2.4], [1, 4.4], [4.4, 1.6]] as const) c.dot('#fff5df', x + dx * s, (9 + dy) * s, 1.1 * s);
    }
    // Leaves along the top.
    for (let i = 0; i < 40; i++) c.disc(['#2f5b42', '#3a6d4a', '#28503b'][i % 3]!, -HALF + i * 7.8, 122 + Math.sin(i * 1.7) * 6 + r() * 14, 13, 9);
    c.box('#28503b', -HALF, 134, 300, 100);
  },
};

const desert: Scene = {
  name: 'Desert', block: ['#c98f3f', '#f2c463', '#9d6a29'],
  paint(c) {
    c.box('#b8467a', -HALF, -4, HALF * 2, SKY);
    c.box('#cf5f80', -HALF, -4, 300, 104);
    c.box('#e5838a', -HALF, -4, 300, 78);
    c.disc('#ffd873', -46, 84, 21);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      c.shape('#ffd873', [[-46 + Math.cos(a - 0.1) * 24, 84 + Math.sin(a - 0.1) * 24], [-46 + Math.cos(a) * 33, 84 + Math.sin(a) * 33], [-46 + Math.cos(a + 0.1) * 24, 84 + Math.sin(a + 0.1) * 24]]);
    }
    const pyramid = (x: number, w: number, h: number) => {
      c.shape('#8f3d72', [[x - w, 20], [x, 20 + h], [x + w, 20]]);
      c.shape('#a54c7b', [[x - w, 20], [x, 20 + h], [x + w * 0.22, 20]]);
    };
    pyramid(76, 52, 62);
    pyramid(18, 32, 36);
    c.hills('#f0b765', (x) => 24 + 9 * Math.sin(x / 42 + 0.6));
    c.hills('#dd9a47', (x) => 13 + 7 * Math.sin(x / 30 + 3));
    for (const [x, s] of [[-116, 1.15], [106, 0.9]] as const) {
      const g = c.g;
      g.beginPath();
      g.roundRect(x - 4 * s, -6, 8 * s, 48 * s, 4 * s);
      g.roundRect(x - 15 * s, 18 * s, 13 * s, 6 * s, 3 * s);
      g.roundRect(x - 15 * s, 18 * s, 6 * s, 16 * s, 3 * s);
      g.roundRect(x + 2 * s, 12 * s, 13 * s, 6 * s, 3 * s);
      g.roundRect(x + 9 * s, 12 * s, 6 * s, 18 * s, 3 * s);
      c.fill('#2f7d6b');
      for (let y = 6; y < 38; y += 6) c.ink('#8fd0b4', 0.5, [[x - 0.8 * s, y * s], [x + 0.8 * s, (y + 1.5) * s]]);
    }
  },
};

const hall: Scene = {
  name: 'Castle', block: ['#8a8298', '#bab2c6', '#6a6379'],
  paint(c) {
    const r = chance(8);
    c.box('#4a2a4f', -HALF, -4, HALF * 2, SKY);
    for (let y = 0; y < 170; y += 11) for (let x = -HALF - (y % 22 ? 12 : 0); x < HALF; x += 24) if (r() < 0.55) c.box(r() < 0.5 ? '#54325a' : '#432548', x + 0.6, y + 0.6, 22.8, 9.8);
    for (const x of [-86, 0, 86]) {
      const arch = (color: string, w: number, low: number, high: number) => {
        c.g.beginPath();
        c.g.moveTo(x - w, low);
        c.g.lineTo(x - w, high);
        c.g.quadraticCurveTo(x - w, high + w * 1.3, x, high + w * 1.9);
        c.g.quadraticCurveTo(x + w, high + w * 1.3, x + w, high);
        c.g.lineTo(x + w, low);
        c.g.closePath();
        c.fill(color);
      };
      arch('#2f1935', 21, 32, 72);
      arch('#9fd0dd', 17, 36, 72);
      c.box('#2f1935', x - 1.1, 36, 2.2, 68);
      c.box('#2f1935', x - 17, 62, 34, 2.2);
      c.disc('#e8f4ee', x - 7, 80, 4);
    }
    for (const [x, color] of [[-43, '#c8343f'], [43, '#d99a2b']] as const) {
      c.shape(color, [[x - 11, 112], [x + 11, 112], [x + 11, 50], [x, 40], [x - 11, 50]]);
      c.shape('#fff5df', star(x, 82, 7, 4, 0.4));
      c.box('#e8c15a', x - 13, 111, 26, 2.4);
    }
    c.box('#6d3b2c', -HALF, -4, 300, 12);
    for (let x = -140; x < HALF; x += 26) c.box('#7f4a36', x, -4, 22, 9);
  },
  live(c, time) {
    for (const x of [-126, 126]) {
      const sway = Math.sin(time / 90 + x) * 1.6;
      hung(c, x + sway, 118);
      c.box('#e8c15a', x + sway - 13, 98, 26, 2.2);
      for (const dx of [-11, 0, 11]) {
        c.box('#fff5df', x + sway + dx - 1.4, 100, 2.8, 8);
        c.disc('#ffb43f', x + sway + dx, 111.5 + Math.sin(time / 5 + dx) * 0.4, 1.7, 3.2);
      }
    }
  },
};

const peaks: Scene = {
  name: 'Mountains', block: ['#7f93b8', '#eef4fb', '#64779d'],
  paint(c) {
    c.box('#7f9fd0', -HALF, -4, HALF * 2, SKY);
    c.box('#a3bbe0', -HALF, -4, 300, 92);
    const peak = (x: number, w: number, h: number, color: string, shade: string) => {
      c.shape(color, [[x - w, -4], [x, h], [x + w, -4]]);
      c.shape(shade, [[x, h], [x + w, -4], [x + w * 0.2, -4], [x - w * 0.08, h * 0.5]]);
      c.shape('#fbfdff', [[x, h], [x - w * 0.3, h * 0.7], [x - w * 0.14, h * 0.75], [x - w * 0.02, h * 0.64], [x + w * 0.13, h * 0.76], [x + w * 0.3, h * 0.7]]);
    };
    peak(-92, 70, 96, '#6d84b5', '#5c72a3');
    peak(74, 88, 118, '#6d84b5', '#5c72a3');
    peak(-14, 70, 82, '#54699c', '#465a8b');
    c.hills('#dfe9f7', (x) => 15 + 6 * Math.sin(x / 33 + 1));
    for (const [x, s] of [[-128, 1.2], [-106, 0.85], [48, 0.8], [116, 1.1], [136, 0.8]] as const) {
      c.box('#5b3a33', x - 1.6, -4, 3.2, 10);
      for (const [y, w] of [[5, 13], [15, 10.5], [25, 7.5]] as const) c.shape('#2d5a63', [[x - w * s, y * s], [x + w * s, y * s], [x, (y + 17) * s]]);
      c.shape('#fbfdff', [[x - 3.2 * s, 36 * s], [x + 3.2 * s, 36 * s], [x, 42 * s]]);
    }
    c.hills('#fbfdff', (x) => 5 + 2.5 * Math.sin(x / 21));
  },
  live(c, time) {
    for (let i = 0; i < 13; i++) {
      const [x, y] = [-138 + i * 23 + Math.sin(time / 80 + i * 1.3) * 3, 78 + ((i * 37) % 44)];
      hung(c, x, y);
      c.shape('#fbfdff', star(x, y, 3.6, 6, 0.4));
    }
  },
};

const moon: Scene = {
  name: 'The Moon', block: ['#a99a6b', '#efe3b0', '#87794f'],
  paint(c) {
    const r = chance(41);
    c.box('#17132b', -HALF, -4, HALF * 2, SKY);
    for (let i = 0; i < 34; i++) c.shape(['#f7e7a8', '#fff8e6', '#8f86c9'][i % 3]!, star(-HALF + r() * 300, 40 + r() * 130, 0.9 + r() * 1.7, 4, 0.35));
    c.disc('#2c2550', -72, 88, 33);
    c.disc('#3f8fc0', -72, 88, 25);
    c.disc('#74c08b', -80, 95, 9, 6);
    c.disc('#74c08b', -63, 82, 8, 9);
    c.disc('#74c08b', -76, 73, 6, 3.4);
    c.hills('#8d8358', (x) => 27 + 7 * Math.sin(x / 36 + 2));
    c.hills('#c5b780', (x) => 15 + 5 * Math.sin(x / 26));
    for (const [x, y, w] of [[-112, 11, 14], [-30, 9, 9], [28, 12, 12], [122, 9, 13]] as const) {
      c.disc('#a99a6b', x, y, w, w * 0.3);
      c.disc('#8d8358', x + 1, y - 0.7, w * 0.76, w * 0.19);
    }
  },
  live(c, time) {
    const y = 84 + Math.sin(time / 70) * 5;
    hung(c, 76, y + 20);
    c.g.save();
    c.g.translate(76, y);
    c.g.rotate(-0.5);
    c.shape('#ffb43f', [[-4, -13], [4, -13], [0, -24 - Math.sin(time / 3) * 2]]);
    c.shape('#c8343f', [[-6, -4], [-13, -15], [-5, -13]]);
    c.shape('#c8343f', [[6, -4], [13, -15], [5, -13]]);
    c.disc('#fff5df', 0, 2, 8, 17);
    c.disc('#3f8fc0', 0, 6, 3.6);
    c.g.restore();
  },
};

/** From player 2's exit on the left to player 1's on the right. */
const SCENES: readonly Scene[] = [moon, hall, forest, rooftops, harbour, desert, peaks];
export const sceneOf = (set: number): Scene => SCENES[set + 3]!;
