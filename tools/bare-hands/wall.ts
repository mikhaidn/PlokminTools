/** The shadows people throw on the wall, as large as the wall, with their real reach. Their hands are what they choose with. */
import { SEEN, type Body } from '../../src/camera/body.ts';
import { Swipes, type Spot } from '../../src/camera/swipe.ts';
import type { Dot } from './hover.ts';

/** A hand below this hangs down or is on somebody's hips. In upper bodies from between the shoulders. */
const RAISED = -0.72;
/** Hands and bodies glide between the pictures of the camera. */
const GLIDE_MS = 45;
/** Somebody new, or somebody who makes room, walks to their place. */
const WALK_MS = 260;
const LOST_MS = 500;

interface Figure {
  head: Spot;
  trunk: Spot[];
  limbs: Spot[][];
}
interface Shadow {
  swipes: Swipes;
  figure: Figure | null;
  /** Where each hand is, and where it is drawn. */
  hands: { to: Spot; now: Spot; at: number }[];
  at: number;
  /** Across the wall, 0 to 1, and where it is going. */
  x: number;
  goal: number;
  colour: string;
}
export interface Cursor extends Dot {
  colour: string;
}

function figureOf(b: Body, swipes: Swipes): Figure {
  const at = (p: Dot) => swipes.place(p);
  const limbs = ([0, 1] as const).flatMap((side) => [
    [b.shoulders[side], b.elbows[side], b.hands[side]],
    [b.hips[side], b.knees[side], b.ankles[side]],
  ]);
  return {
    head: at(b.head),
    trunk: [b.shoulders[0], b.shoulders[1], b.hips[1], b.hips[0]].map(at),
    limbs: limbs.map((limb) => limb.filter((p) => p.seen >= SEEN).map(at)).filter((l) => l.length > 1),
  };
}

export class Wall {
  private readonly shadows = new Map<number, Shadow>();
  private readonly soft = document.createElement('canvas');
  private last = performance.now();

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** `place` is somebody's for as long as they are here, and `nth` of `of` is where they stand, from left to right. */
  see(place: number, body: Body | null, at: number, nth: number, of: number, colour: string): void {
    const time = performance.now();
    const x = (nth + 0.5) / of;
    // Two stand closer together than that, so that each reaches most of the wall.
    const to = of > 1 ? 0.5 + (x - 0.5) * 0.76 : x;
    const s = this.shadows.get(place) ?? { swipes: new Swipes(), figure: null, hands: [], at: time, x: to, goal: to, colour };
    this.shadows.set(place, s);
    Object.assign(s, { goal: to, colour });
    const { spots } = s.swipes.see(body, at);
    if (!body) return;
    s.at = time;
    s.figure = figureOf(body, s.swipes);
    spots.forEach((spot, side) => {
      if (!spot) return;
      const before = s.hands[side];
      s.hands[side] = { to: spot, now: before && time - before.at < LOST_MS ? before.now : spot, at: time };
    });
  }

  clear(): void {
    this.shadows.clear();
  }

  private get scale(): { w: number; h: number; unit: number } {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return { w, h, unit: Math.min(h / 2, w / 3.1) };
  }
  private spot(s: Shadow, p: Spot): Dot {
    const { w, h, unit } = this.scale;
    return { x: s.x * w + p.x * unit, y: 0.54 * h - p.y * unit };
  }

  /** Moves everything on, and says where raised hands are, in pixels. */
  hands(): Cursor[] {
    const time = performance.now();
    const ms = Math.min(100, time - this.last);
    this.last = time;
    const cursors: Cursor[] = [];
    for (const [place, s] of this.shadows) {
      if (time - s.at > LOST_MS) {
        this.shadows.delete(place);
        continue;
      }
      s.x += (s.goal - s.x) * (1 - Math.exp(-ms / WALK_MS));
      for (const hand of s.hands) {
        if (!hand) continue;
        const part = 1 - Math.exp(-ms / GLIDE_MS);
        hand.now = { x: hand.now.x + (hand.to.x - hand.now.x) * part, y: hand.now.y + (hand.to.y - hand.now.y) * part };
        if (time - hand.at < LOST_MS / 2 && hand.now.y > RAISED) cursors.push({ ...this.spot(s, hand.now), colour: s.colour });
      }
    }
    return cursors;
  }

  /** `ink` is what the shadows are made of. */
  draw(cursors: readonly Cursor[], ink: string, strength: number): void {
    const { canvas, soft } = this;
    const { w, h, unit } = this.scale;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) Object.assign(canvas, { width: Math.round(w * ratio), height: Math.round(h * ratio) });
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Each in one piece, so an arm in front of a body isn't darker. At half the size, which also makes them soft.
    if (soft.width !== Math.ceil(w / 2) || soft.height !== Math.ceil(h / 2)) Object.assign(soft, { width: Math.ceil(w / 2), height: Math.ceil(h / 2) });
    const dim = soft.getContext('2d')!;
    for (const s of this.shadows.values()) {
      if (!s.figure) continue;
      dim.setTransform(0.5, 0, 0, 0.5, 0, 0);
      dim.clearRect(0, 0, w, h);
      dim.fillStyle = dim.strokeStyle = ink;
      dim.lineCap = dim.lineJoin = 'round';
      const line = (spots: readonly Spot[]) => {
        dim.beginPath();
        for (const p of spots) {
          const { x, y } = this.spot(s, p);
          dim.lineTo(x, y);
        }
      };
      const head = this.spot(s, s.figure.head);
      dim.beginPath();
      dim.ellipse(head.x, head.y, 0.18 * unit, 0.23 * unit, 0, 0, 7);
      dim.fill();
      line(s.figure.trunk);
      dim.closePath();
      dim.lineWidth = 0.2 * unit;
      dim.stroke();
      dim.fill();
      for (const limb of s.figure.limbs) {
        line(limb);
        dim.lineWidth = 0.19 * unit;
        dim.stroke();
      }
      ctx.globalAlpha = strength;
      ctx.drawImage(soft, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    for (const c of cursors) {
      const r = 0.062 * unit;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, 7);
      ctx.lineWidth = r * 0.95;
      ctx.strokeStyle = '#1b1f45';
      ctx.stroke();
      ctx.lineWidth = r * 0.55;
      ctx.strokeStyle = c.colour;
      ctx.stroke();
      ctx.fillStyle = '#fffdf6';
      ctx.fill();
    }
  }
}
