/** Looks at a world in metres from somewhere, for games that draw one on a flat canvas. Pure. */

/** To the right, up and ahead. */
export interface Place {
  x: number;
  y: number;
  z: number;
}

export interface Eye {
  x: number;
  y: number;
  z: number;
  /** Radians to the right of straight ahead, and up. */
  yaw: number;
  pitch: number;
  /** How far it zooms in: at this many metres away, half the picture is a metre high. */
  zoom: number;
}
/** The part of the page it is shown in, in pixels. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Seen {
  x: number;
  y: number;
  /** Pixels to a metre there. */
  scale: number;
  far: number;
}
type V3 = readonly [number, number, number];

/** Nothing closer than this is shown. */
const NEAR = 0.35;

export class Lens {
  private readonly eye: Eye;
  private readonly to: Frame;
  private readonly turn: { sy: number; cy: number; sp: number; cp: number };

  constructor(eye: Eye, to: Frame) {
    this.eye = eye;
    this.to = to;
    this.turn = { sy: Math.sin(eye.yaw), cy: Math.cos(eye.yaw), sp: Math.sin(eye.pitch), cp: Math.cos(eye.pitch) };
  }

  /** Right, up and away from the eye. */
  private from(p: Place): V3 {
    const { sy, cy, sp, cp } = this.turn;
    const [dx, dy, dz] = [p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z];
    const ahead = dx * sy + dz * cy;
    return [dx * cy - dz * sy, dy * cp - ahead * sp, dy * sp + ahead * cp];
  }
  private onto([x, y, z]: V3): Seen {
    const scale = (this.eye.zoom * this.to.h) / 2 / z;
    return { x: this.to.x + this.to.w / 2 + x * scale, y: this.to.y + this.to.h / 2 - y * scale, scale, far: z };
  }

  /** Null for what is behind the eye. */
  see(p: Place): Seen | null {
    const v = this.from(p);
    return v[2] < NEAR ? null : this.onto(v);
  }

  /** The outline of something flat, without the part behind the eye. */
  outline(shape: readonly Place[]): Seen[] {
    const points = shape.map((p) => this.from(p));
    const kept: V3[] = [];
    points.forEach((b, i) => {
      const a = points.at(i - 1)!;
      if (a[2] < NEAR !== b[2] < NEAR) {
        const part = (NEAR - a[2]) / (b[2] - a[2]);
        kept.push([a[0] + part * (b[0] - a[0]), a[1] + part * (b[1] - a[1]), NEAR]);
      }
      if (b[2] >= NEAR) kept.push(b);
    });
    return kept.map((v) => this.onto(v));
  }

  get yaw(): number {
    return this.eye.yaw;
  }

  /** How far down the picture the horizon is, in pixels. */
  get horizon(): number {
    return this.to.y + this.to.h / 2 + (Math.tan(this.eye.pitch) * this.eye.zoom * this.to.h) / 2;
  }
}
