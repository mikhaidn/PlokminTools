/** What is behind everything: the sky, three rows of silhouettes, and whoever happens to be passing. Then the ground, which isn't behind. */
import { H, W } from './rules.ts';
import { glow, hash, box, dot, faint, shape, type Air, type Colours } from './look.ts';
import { groundAt, tideAt, type Stage, type StageId } from './stages.ts';

type Pen = CanvasRenderingContext2D;
/** A row of silhouettes comes round again after this far. */
const TILE = 640;
const ROWS = [{ speed: 0.08, colour: 'far' }, { speed: 0.2, colour: 'mid' }, { speed: 0.45, colour: 'near' }] as const;

/** One thing in a row, standing at `y`, by what the stage is. `k` is from 0 for far to 2 for near. */
function thing(c: Pen, id: StageId, air: Air, x: number, y: number, k: number, n: number): void {
  const big = 1 + k * 0.35;
  const r = hash(n);
  const window = (wx: number, wy: number, s = 1.6) => {
    c.fillStyle = faint(air.light, 0.35 + k * 0.2);
    c.fillRect(wx, wy, s, s * 1.5);
  };
  if (id === 'yard') {
    // Sheds, signal boxes and cranes.
    const h = (26 + r * 56) * big;
    const w = (20 + hash(n + 1) * 22) * big;
    const fill = c.fillStyle;
    c.fillRect(x, y - h, w, h + 90);
    if (r > 0.55) {
      shape(c, [[x - 4, y - h], [x + w / 2, y - h - 14 * big], [x + w + 4, y - h]]);
      c.fill();
    } else if (r < 0.25) {
      c.fillRect(x + w * 0.3, y - h - 34 * big, 3 * big, 34 * big);
      c.fillRect(x - w * 0.5, y - h - 34 * big, w * 1.7, 2.4 * big);
      c.fillRect(x - w * 0.4, y - h - 34 * big, 1, 20 * big);
    }
    for (let i = 0; i < 9; i++) if (hash(n * 9 + i) > 0.62) window(x + 4 + (i % 3) * (w / 3.4), y - h + 7 + Math.floor(i / 3) * 11);
    c.fillStyle = fill;
  } else if (id === 'orchard') {
    // Islands with a tree or two.
    const w = (40 + r * 50) * big;
    const top = y - (30 + hash(n + 2) * 70) * big;
    c.beginPath();
    c.ellipse(x, top, w / 2, 5 * big, 0, 0, Math.PI * 2);
    c.fill();
    shape(c, [[x - w / 2, top], [x + w / 2, top], [x + w * 0.12, top + w * 0.42], [x - w * 0.08, top + w * 0.5]]);
    c.fill();
    for (let i = 0; i < 2; i++) {
      const tx = x + (i - 0.5) * w * 0.45;
      const th = (14 + hash(n + i * 3) * 12) * big;
      c.fillRect(tx - 1, top - th, 2 * big, th);
      dot(c, tx, top - th, (7 + hash(n + i) * 5) * big);
      c.fill();
    }
    if (r > 0.4) {
      const fill = c.fillStyle;
      window(x + 2, top - 20 * big, 2);
      c.fillStyle = fill;
    }
  } else if (id === 'tide') {
    // Stacks, arches and lighthouses.
    const h = (18 + r * 60) * big;
    const w = (18 + hash(n + 4) * 30) * big;
    shape(c, [[x - w * 0.6, y + 90], [x - w * 0.38, y - h * 0.6], [x - w * 0.2, y - h], [x + w * 0.25, y - h * 0.92], [x + w * 0.42, y - h * 0.4], [x + w * 0.66, y + 90]]);
    c.fill();
    if (r > 0.72) {
      const fill = c.fillStyle;
      shape(c, [[x - 5 * big, y - h], [x - 3 * big, y - h - 30 * big], [x + 3 * big, y - h - 30 * big], [x + 5 * big, y - h]]);
      c.fill();
      c.fillRect(x - 4 * big, y - h - 36 * big, 8 * big, 7 * big);
      c.fillStyle = faint(air.light, 0.9);
      c.fillRect(x - 2 * big, y - h - 35 * big, 4 * big, 4 * big);
      c.fillStyle = fill;
    }
  } else {
    // A viaduct, all the way, and chimneys beyond it.
    const h = (60 + k * 6) * big;
    const w = TILE / 10;
    c.fillRect(x - w / 2, y - h, w + 1, 9 * big);
    c.beginPath();
    c.moveTo(x - w / 2, y + 90);
    c.lineTo(x - w / 2, y - h + 5);
    c.lineTo(x + w / 2 + 1, y - h + 5);
    c.lineTo(x + w / 2 + 1, y + 90);
    c.lineTo(x + w * 0.36, y + 90);
    c.lineTo(x + w * 0.36, y - h * 0.5);
    c.arc(x, y - h * 0.5, w * 0.36, 0, Math.PI, true);
    c.lineTo(x - w * 0.36, y + 90);
    c.closePath();
    c.fill();
    if (r > 0.55) c.fillRect(x - 3, y - h - 40 * r * big, 7 * big, 40 * r * big);
  }
}

export class Sky {
  private readonly rows: HTMLCanvasElement[] = [];
  private made = '';

  constructor(private readonly colours: Colours) {}

  /** Painted once for every stage and size, because there is so much of it. */
  private paint(stage: Stage, scale: number): void {
    const key = `${stage.id} ${scale.toFixed(3)}`;
    if (key === this.made) return;
    this.made = key;
    const air = this.colours.air[stage.id];
    ROWS.forEach((row, k) => {
      const canvas = (this.rows[k] ??= document.createElement('canvas'));
      // What is far away is soft anyway.
      const sharp = Math.min(scale, 2 + k * 0.5);
      canvas.width = Math.round(TILE * sharp);
      canvas.height = Math.round(H * sharp);
      const c = canvas.getContext('2d')!;
      c.scale(canvas.width / TILE, sharp);
      const count = stage.id === 'line' ? 10 : [12, 9, 6][k]!;
      const y = H - 34 + k * 14;
      for (const round of [0, -TILE, TILE])
        for (let i = 0; i < count; i++) {
          c.fillStyle = air[row.colour];
          const jitter = stage.id === 'line' ? 0 : hash(i * 7 + k * 31) * 30;
          thing(c, stage.id, air, round + (i * TILE) / count + jitter, y, k, i * 13 + k * 101 + 1);
        }
    });
  }

  /** `dawn` is 0 until the last delivery, and then it gets light. */
  draw(c: Pen, stage: Stage, along: number, t: number, scale: number, passing: Passer | null, dawn: number): void {
    this.paint(stage, scale);
    const air = this.colours.air[stage.id];
    const wash = c.createLinearGradient(0, 0, 0, H);
    wash.addColorStop(0, air.high);
    wash.addColorStop(1, air.low);
    c.fillStyle = wash;
    c.fillRect(0, 0, W, H);
    if (dawn > 0) {
      const morning = c.createLinearGradient(0, 0, 0, H);
      morning.addColorStop(0, faint(this.colours.sea, dawn * 0.8));
      morning.addColorStop(1, faint(this.colours.lamp, dawn));
      c.fillStyle = morning;
      c.fillRect(0, 0, W, H);
      glow(c, this.colours.paper, W * 0.72, H * (1.1 - dawn * 0.45), 130, dawn);
    }
    c.fillStyle = this.colours.paper;
    for (let i = 0; i < 70; i++) {
      const x = ((hash(i) * W * 1.1 - along * (0.015 + hash(i + 200) * 0.03)) % (W * 1.1) + W * 1.1) % (W * 1.1);
      c.globalAlpha = (0.25 + 0.6 * hash(i + 90)) * (0.75 + 0.25 * Math.sin(t / 30 + i * 2)) * (1 - dawn * 0.8);
      const s = hash(i + 50) > 0.9 ? 1.9 : 1.1;
      c.fillRect(x, hash(i + 400) * H * 0.85, s, s);
    }
    c.globalAlpha = 1;
    this.moon(c, stage, along, passing?.kind === 'wink' ? passing.t : -1, dawn);
    ROWS.forEach((row, k) => {
      const canvas = this.rows[k]!;
      const x = -((along * row.speed) % TILE);
      for (let at = x; at < W; at += TILE) c.drawImage(canvas, at, 0, TILE + 0.5, H);
      if (k === 0 && passing) pass(c, this.colours, passing);
      if (k < 2) {
        // Night air in between.
        c.fillStyle = faint(air.low, 0.16);
        c.fillRect(0, 0, W, H);
      }
    });
  }

  private moon(c: Pen, stage: Stage, along: number, wink: number, dawn: number): void {
    const { air, paper } = this.colours;
    const [x, y, r] = ({ yard: [360, 62, 22], orchard: [120, 70, 32], tide: [330, 78, 44], line: [400, 52, 14] } as const)[stage.id];
    const mx = x - along * 0.008;
    c.globalAlpha = 1 - dawn * 0.7;
    glow(c, air[stage.id].light, mx, y, r * 2.6, 0.4);
    dot(c, mx, y, r);
    c.fillStyle = paper;
    c.fill();
    c.fillStyle = faint(air[stage.id].high, 0.13);
    for (const [dx, dy, s] of [[-0.4, 0.1, 0.24], [0.35, -0.35, 0.16], [0.25, 0.45, 0.2]] as const) {
      dot(c, mx + dx * r, y + dy * r, s * r);
      c.fill();
    }
    if (wink >= 0) {
      const shut = wink > 90 && wink < 130;
      const a = Math.min(1, wink / 40, (240 - wink) / 40);
      c.globalAlpha = Math.max(0, a);
      c.strokeStyle = c.fillStyle = air[stage.id].high;
      c.lineWidth = r * 0.09;
      c.lineCap = 'round';
      dot(c, mx - r * 0.34, y - r * 0.12, r * 0.09);
      c.fill();
      if (shut) {
        shape(c, [[mx + r * 0.2, y - r * 0.12], [mx + r * 0.48, y - r * 0.12]], false);
        c.stroke();
      } else {
        dot(c, mx + r * 0.34, y - r * 0.12, r * 0.09);
        c.fill();
      }
      c.beginPath();
      c.arc(mx, y + r * 0.14, r * 0.34, 0.2, Math.PI - 0.2);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  ground(c: Pen, stage: Stage, along: number, tick: number): void {
    const air = this.colours.air[stage.id];
    const step = 10;
    const first = Math.floor(along / step) * step;
    const rough = (at: number, seed: number) => (stage.id === 'line' ? 0 : (hash(at / step + seed) - 0.3) * (stage.id === 'yard' ? 2 : 5));
    const tide = tideAt(stage, tick);
    const line = (up: boolean) => {
      const points: [number, number][] = [];
      for (let at = first; at <= along + W + step; at += step) {
        const { floor, ceiling } = groundAt(stage, at, tick);
        points.push([at - along, up ? (ceiling > 0.5 ? ceiling + rough(at, 50) : -4) : H - (floor - tide) + rough(at, 0)]);
      }
      return points;
    };
    for (const up of [true, false]) {
      const points = line(up);
      const edge = up ? -6 : H + 6;
      shape(c, [[points[0]![0], edge], ...points, [points.at(-1)![0], edge]]);
      c.fillStyle = this.colours.ink;
      c.fill();
      shape(c, points, false);
      c.strokeStyle = air.rim;
      c.lineWidth = 2;
      c.stroke();
      this.furnish(c, stage, along, tick, up);
    }
    if (!stage.tide) return;
    // Water: what is under it is still there.
    const level = (x: number) => H - groundAt(stage, along + x, tick).floor + Math.sin((along + x) / 17 + tick / 24) * 1.6;
    const points: [number, number][] = [];
    for (let x = 0; x <= W; x += 12) points.push([x, level(x)]);
    shape(c, [[0, H + 6], ...points, [W, H + 6]]);
    const deep = c.createLinearGradient(0, H - 90, 0, H);
    deep.addColorStop(0, faint(this.colours.sea, 0.62));
    deep.addColorStop(1, faint(air.high, 0.85));
    c.fillStyle = deep;
    c.fill();
    shape(c, points, false);
    c.strokeStyle = this.colours.paper;
    c.lineWidth = 1.5;
    c.stroke();
    // How far it will come, as a line that it has left on everything.
    c.globalAlpha = 0.3;
    c.setLineDash([3, 7]);
    shape(c, points.map(([x]) => [x, H - groundAt(stage, along + x, 0).floor - stage.tide!.height] as const), false);
    c.lineWidth = 1;
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
  }

  /** What grows or stands on it, every so often. */
  private furnish(c: Pen, stage: Stage, along: number, tick: number, up: boolean): void {
    const { ink } = this.colours;
    const air = this.colours.air[stage.id];
    const gap = stage.id === 'line' ? 40 : 54;
    const s = up ? 1 : -1;
    for (let i = Math.floor((along - 30) / gap); i * gap < along + W + 30; i++) {
      const r = hash(i + (up ? 500 : 0));
      const at = i * gap + (stage.id === 'line' ? 0 : r * 26);
      const { floor, ceiling } = groundAt(stage, at, tick);
      if (up && ceiling < 6) continue;
      const x = at - along;
      const y = up ? ceiling : H - (floor - tideAt(stage, tick));
      c.fillStyle = ink;
      if (stage.id === 'yard') {
        if (r > 0.6) {
          // A lamp, with what it lights.
          c.fillRect(x - 0.8, up ? y : y - 15, 1.6, 15);
          glow(c, air.light, x, y + s * 16, 12, 0.7);
          dot(c, x, y + s * 16, 2);
          c.fillStyle = air.light;
          c.fill();
        } else if (r < 0.3) c.fillRect(x - 8, up ? y - 1 : y - 6, 16, 7);
      } else if (stage.id === 'orchard') {
        const h = 9 + r * 10;
        c.fillRect(x - 1, up ? y - 2 : y - h, 2, h + 2);
        dot(c, x, y + s * h, 5 + r * 4);
        c.fill();
        if (r > 0.35) {
          const [fx, fy] = [x + 4 * r, y + s * (h + 2)];
          glow(c, this.colours.red, fx, fy, 7, 0.8);
          dot(c, fx, fy, 1.7);
          c.fillStyle = this.colours.lamp;
          c.fill();
        }
      } else if (stage.id === 'tide') {
        const sway = Math.sin(tick / 40 + i) * 4;
        c.strokeStyle = ink;
        c.lineWidth = 2.2;
        for (const d of [-4, 0, 4]) {
          c.beginPath();
          c.moveTo(x + d, y);
          c.quadraticCurveTo(x + d, y + s * 8, x + d + sway, y + s * (11 + r * 7));
          c.stroke();
        }
        if (r > 0.6) glow(c, this.colours.bubble, x + sway, y + s * 15, 8, 0.6);
      } else {
        // A tunnel's ribs, and a lamp on every other one.
        c.fillRect(x - 3, up ? y - 2 : y - 5, 6, 7);
        if (i % 2 === 0) {
          glow(c, i % 4 ? this.colours.red : air.light, x, y + s * 7, 9, 0.9);
          c.fillStyle = i % 4 ? this.colours.red : air.light;
          c.fillRect(x - 1.5, y + s * 6 - 1, 3, 2);
        }
      }
    }
  }
}

// ---------- Passing by ----------

export const PASSERS = ['whale', 'house', 'comets', 'wink', 'cow'] as const;
/** Far off, and it means nothing at all. `t` counts ticks since it came into sight. */
export interface Passer {
  kind: (typeof PASSERS)[number];
  t: number;
}
export const PASS_TICKS = 900;

function pass(c: Pen, colours: Colours, { kind, t }: Passer): void {
  const x = W + 80 - (t / PASS_TICKS) * (W + 180);
  const y = 84 + Math.sin(t / 70) * 12;
  c.save();
  c.translate(x, y);
  c.fillStyle = colours.ghost;
  c.globalAlpha = 0.5;
  if (kind === 'whale') {
    c.beginPath();
    c.moveTo(-58, 2);
    c.bezierCurveTo(-54, -26, 6, -30, 46, -4);
    c.quadraticCurveTo(58, -8 + Math.sin(t / 22) * 9, 70, -18 + Math.sin(t / 22) * 9);
    c.quadraticCurveTo(64, 0, 72, 12 + Math.sin(t / 22) * 9);
    c.quadraticCurveTo(54, 4, 44, 6);
    c.bezierCurveTo(6, 24, -50, 22, -58, 2);
    c.fill();
    c.globalAlpha = 0.9;
    c.fillStyle = colours.lamp;
    for (let i = 0; i < 6; i++) c.fillRect(-38 + i * 12, -4 + Math.sin(i) * 2, 3, 4);
  } else if (kind === 'house') {
    for (const [dx, dy] of [[-10, -44], [4, -52], [14, -42], [-1, -38]] as const) {
      dot(c, dx, dy, 9);
      c.fill();
    }
    c.fillRect(-13, -12, 26, 20);
    shape(c, [[-17, -12], [0, -26], [17, -12]]);
    c.fill();
    c.globalAlpha = 0.9;
    c.fillStyle = colours.lamp;
    c.fillRect(-7, -6, 5, 6);
    c.fillRect(3, -6, 5, 6);
  } else if (kind === 'cow') {
    c.rotate(t / 90);
    box(c, -12, -7, 24, 13, 5);
    c.fill();
    box(c, -21, -10, 11, 9, 3);
    c.fill();
    for (const dx of [-9, -5, 5, 9]) c.fillRect(dx, 4, 2, 9);
  } else if (kind === 'comets') {
    c.restore();
    c.save();
    for (let i = 0; i < 9; i++) {
      const at = (t - i * 62) / 60;
      if (at < 0 || at > 1) continue;
      const [cx, cy] = [W * (0.35 + hash(i) * 0.7) - at * 190, hash(i + 9) * 60 + at * 80];
      const tail = c.createLinearGradient(cx, cy, cx + 46, cy - 19);
      tail.addColorStop(0, faint(colours.paper, 0.9 * (1 - at)));
      tail.addColorStop(1, faint(colours.paper, 0));
      c.strokeStyle = tail;
      c.lineWidth = 1.6;
      shape(c, [[cx, cy], [cx + 46, cy - 19]], false);
      c.globalAlpha = 1;
      c.stroke();
    }
  }
  c.restore();
}
