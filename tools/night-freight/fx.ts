/** Smoke, sparks, letters and light. None of it counts for anything. */
import { box, cut, faint, glow, shape, type Colours } from './look.ts';
import { H, W } from './rules.ts';
import type { Spot } from './state.ts';

interface Bit extends Spot {
  kind: 'spark' | 'smoke' | 'letter' | 'star' | 'ring' | 'plank';
  vx: number;
  vy: number;
  /** Milliseconds it has had, and gets. */
  t: number;
  life: number;
  size: number;
  colour: string;
  turn: number;
  spin: number;
}
interface Word extends Spot {
  text: string;
  t: number;
  colour: string;
}
const MOST = 420;
const any = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export class Fx {
  private bits: Bit[] = [];
  private words: Word[] = [];
  /** How much the picture shakes, in units. */
  shake = 0;
  /** How white it is, 0 to 1. */
  flash = 0;

  /** `calm` is for people who would rather not have flashes and shaking. */
  constructor(
    private readonly k: Colours,
    private readonly calm: boolean,
  ) {}

  private put(kind: Bit['kind'], { x, y }: Spot, colour: string, more: Partial<Bit>): void {
    if (this.bits.length >= MOST) this.bits.splice(0, 20);
    this.bits.push({ kind, x, y, colour, vx: 0, vy: 0, t: 0, life: 600, size: 3, turn: any(0, 6.28), spin: any(-0.006, 0.006), ...more });
  }
  jolt(by: number): void {
    if (!this.calm) this.shake = Math.max(this.shake, by);
  }
  light(by: number): void {
    if (!this.calm) this.flash = Math.max(this.flash, by);
  }
  say(text: string, { x, y }: Spot, colour: string): void {
    this.words.push({ text, x, y, t: 0, colour });
  }
  steam(at: Spot, colour: string, size = 3): void {
    this.put('smoke', at, colour, { vx: any(-0.07, -0.04), vy: any(-0.03, -0.01), life: any(420, 760), size: size * any(0.8, 1.3) });
  }
  ring(at: Spot, size: number, colour: string, life = 420): void {
    this.put('ring', at, colour, { size, life });
  }
  sparks(at: Spot, n: number, colour: string, speed = 0.16, kind: 'spark' | 'star' = 'spark'): void {
    for (let i = 0; i < n; i++) {
      const [a, v] = [any(0, 6.28), speed * any(0.3, 1.2)];
      this.put(kind, at, colour, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: any(260, 620), size: kind === 'star' ? any(3, 6) : any(1.4, 3) });
    }
  }
  letters(at: Spot, n: number, speed = 0.2): void {
    for (let i = 0; i < n; i++) {
      const [a, v] = [any(0, 6.28), speed * any(0.3, 1.1)];
      this.put('letter', at, this.k.paper, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.05, life: any(1400, 3000), size: any(4, 7) });
    }
  }
  /** From above, all over the picture. */
  rain(n: number): void {
    for (let i = 0; i < n; i++) this.put('letter', { x: any(0, W), y: any(-120, -6) }, this.k.paper, { vx: any(-0.03, 0.02), vy: any(0.03, 0.08), life: any(3000, 5200), size: any(4, 7) });
  }
  boom(at: Spot, size: number, colour: string): void {
    this.ring(at, size * 1.7, this.k.paper, 260 + size * 4);
    this.sparks(at, Math.min(26, 5 + size * 0.45), colour, 0.1 + size * 0.003);
    this.sparks(at, Math.min(18, 3 + size * 0.25), this.k.lamp, 0.13 + size * 0.003);
    for (let i = 0; i < Math.min(12, size / 5); i++) this.put('smoke', { x: at.x + any(-size, size) * 0.4, y: at.y + any(-size, size) * 0.4 }, this.k.iron, { vx: any(-0.05, 0.02), vy: any(-0.04, 0.02), life: any(400, 900), size: size * any(0.16, 0.34) });
  }
  planks(at: Spot, colour: string, n = 7): void {
    for (let i = 0; i < n; i++) this.put('plank', at, colour, { vx: any(-0.14, 0.08), vy: any(-0.16, 0.06), life: any(500, 900), size: any(5, 9), spin: any(-0.015, 0.015) });
  }

  step(ms: number): void {
    this.shake *= 0.9 ** (ms / 16);
    this.flash = Math.max(0, this.flash - ms / 260);
    for (const b of this.bits) {
      b.t += ms;
      b.x += b.vx * ms;
      b.y += b.vy * ms;
      b.turn += b.spin * ms;
      if (b.kind === 'spark' || b.kind === 'star') {
        b.vx *= 0.97;
        b.vy *= 0.97;
      } else if (b.kind === 'plank') b.vy += 0.0005 * ms;
      else if (b.kind === 'letter') {
        b.vx *= 0.985;
        b.vy += (0.045 - b.vy) * 0.02;
        b.x += Math.sin(b.t / 260 + b.life) * 0.25;
      }
    }
    this.bits = this.bits.filter((b) => b.t < b.life && b.y < H + 20);
    for (const w of this.words) w.t += ms;
    this.words = this.words.filter((w) => w.t < 1100);
  }

  /** `behind` is what goes under the engines. */
  draw(c: CanvasRenderingContext2D, behind: boolean): void {
    for (const b of this.bits) {
      if ((b.kind === 'smoke') !== behind) continue;
      const part = b.t / b.life;
      if (b.kind === 'smoke') {
        c.globalAlpha = 0.5 * (1 - part);
        c.fillStyle = b.colour;
        c.beginPath();
        c.arc(b.x, b.y, b.size * (0.7 + part * 1.5), 0, Math.PI * 2);
        c.fill();
      } else if (b.kind === 'ring') {
        c.globalAlpha = 1 - part;
        c.strokeStyle = b.colour;
        c.lineWidth = 0.5 + 4 * (1 - part);
        c.beginPath();
        c.arc(b.x, b.y, b.size * (1 - (1 - part) ** 3), 0, Math.PI * 2);
        c.stroke();
      } else if (b.kind === 'spark') {
        c.globalAlpha = 1 - part;
        c.strokeStyle = b.colour;
        c.lineWidth = b.size * (1 - part);
        shape(c, [[b.x, b.y], [b.x - b.vx * 46, b.y - b.vy * 46]], false);
        c.stroke();
      } else {
        c.save();
        c.globalAlpha = Math.min(1, (1 - part) * 3);
        c.translate(b.x, b.y);
        c.rotate(b.turn);
        if (b.kind === 'star') {
          glow(c, b.colour, 0, 0, b.size * 2.4, 0.8);
          shape(c, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [Math.cos((i * Math.PI) / 4) * b.size * (i % 2 ? 0.3 : 1), Math.sin((i * Math.PI) / 4) * b.size * (i % 2 ? 0.3 : 1)] as const));
          c.fillStyle = b.colour;
          c.fill();
        } else if (b.kind === 'plank') {
          c.fillStyle = b.colour;
          c.fillRect(-b.size / 2, -1.2, b.size, 2.4);
        } else {
          // It turns over as it falls.
          c.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(b.t / 240 + b.life)));
          box(c, -b.size, -b.size * 0.65, b.size * 2, b.size * 1.3, 0.6);
          cut(c, b.colour, this.k.ink, 0.8);
          shape(c, [[-b.size, -b.size * 0.65], [0, b.size * 0.15], [b.size, -b.size * 0.65]], false);
          c.stroke();
        }
        c.restore();
      }
    }
    c.globalAlpha = 1;
    if (behind) return;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    for (const w of this.words) {
      const up = 1 - (1 - Math.min(1, w.t / 320)) ** 3;
      c.globalAlpha = Math.min(1, (1100 - w.t) / 300);
      c.font = `800 ${8 + 4 * up}px system-ui, sans-serif`;
      c.strokeStyle = this.k.ink;
      c.lineWidth = 3;
      const x = Math.min(W - 50, Math.max(50, w.x));
      c.strokeText(w.text, x, w.y - 16 - up * 12);
      c.fillStyle = w.colour;
      c.fillText(w.text, x, w.y - 16 - up * 12);
    }
    c.globalAlpha = 1;
  }
  /** Over everything. */
  veil(c: CanvasRenderingContext2D): void {
    if (this.flash <= 0) return;
    c.fillStyle = faint(this.k.paper, Math.min(0.85, this.flash));
    c.fillRect(0, 0, W, H);
  }
}
