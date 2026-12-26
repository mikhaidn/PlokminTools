/** Draws balls, once for every size, and from then on only copies them. */
import { EIGHT } from './rack.ts';

export interface Look {
  /** By colour, the eight-ball last. */
  balls: readonly string[];
  ink: string;
  cream: string;
  chalk: string;
  felt: string;
  feltLow: string;
  wood: string;
  woodLow: string;
  carpet: string;
  carpetHigh: string;
  confetti: readonly string[];
  brass: string;
  danger: string;
  loud: string;
}

export function lookOf(el: Element): Look {
  const css = getComputedStyle(el);
  const get = (name: string) => css.getPropertyValue(`--sb-${name}`).trim();
  return {
    balls: [1, 2, 3, 4, 5, 6, 8].map((n) => get(`ball-${n}`)),
    ink: get('ink'), cream: get('cream'), chalk: get('chalk'), felt: get('felt'), feltLow: get('felt-low'), wood: get('wood'), woodLow: get('wood-low'),
    carpet: get('carpet'), carpetHigh: get('carpet-high'), confetti: [1, 2, 3].map((n) => get(`confetti-${n}`)), brass: get('brass'), danger: get('danger'), loud: get('loud'),
  };
}

export class Balls {
  private size = 0;
  private sprites: HTMLCanvasElement[] = [];

  constructor(private readonly look: Look) {}

  private paint(size: number): void {
    this.size = size;
    const { balls, ink, cream } = this.look;
    this.sprites = balls.map((colour, c) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const g = canvas.getContext('2d')!;
      g.scale(size / 2, size / 2);
      g.translate(1, 1);
      const disc = (x: number, y: number, r: number, fill: string) => {
        g.fillStyle = fill;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      };
      disc(0, 0, 0.98, ink);
      disc(0, 0, 0.86, colour);
      // The side away from the lamp.
      g.save();
      g.beginPath();
      g.arc(0, 0, 0.86, 0, 7);
      g.clip();
      g.beginPath();
      g.rect(-1, -1, 2, 2);
      g.moveTo(0.72, -0.16);
      g.arc(-0.14, -0.16, 0.86, 0, 2 * Math.PI);
      g.globalAlpha = 0.24;
      g.fillStyle = ink;
      g.fill('evenodd');
      g.restore();
      disc(0, 0.02, 0.47, cream);
      g.fillStyle = ink;
      g.font = '800 0.74px Rubik, ui-rounded, system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(c === EIGHT ? '8' : String(c + 1), 0, 0.29);
      g.globalAlpha = c === EIGHT ? 0.5 : 0.75;
      g.lineWidth = 0.13;
      g.lineCap = 'round';
      g.strokeStyle = cream;
      g.beginPath();
      g.arc(0, 0, 0.67, Math.PI * 1.08, Math.PI * 1.36);
      g.stroke();
      return canvas;
    });
  }

  /** `d` is how wide, in the units of `g`. */
  draw(g: CanvasRenderingContext2D, c: number, x: number, y: number, d: number, turned = 0): void {
    const sprite = this.sprites[c]!;
    if (!turned) return void g.drawImage(sprite, x - d / 2, y - d / 2, d, d);
    g.save();
    g.translate(x, y);
    g.rotate(turned);
    g.drawImage(sprite, -d / 2, -d / 2, d, d);
    g.restore();
  }

  /** Call this before drawing. `px` is how many pixels a ball is wide. */
  fit(px: number): void {
    const size = Math.max(8, Math.ceil(px));
    if (size !== this.size) this.paint(size);
  }
}
