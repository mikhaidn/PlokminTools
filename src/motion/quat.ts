/** Just enough rotation maths for a phone in a hand. World frame: x east, y north, z up. */
export type Quat = readonly [w: number, x: number, y: number, z: number];
export type V3 = readonly [x: number, y: number, z: number];

export const IDENTITY: Quat = [1, 0, 0, 0];

export function mul(a: Quat, b: Quat): Quat {
  const [aw, ax, ay, az] = a;
  const [bw, bx, by, bz] = b;
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

export const conj = ([w, x, y, z]: Quat): Quat => [w, -x, -y, -z];

export function rotate(q: Quat, [x, y, z]: V3): V3 {
  const r = mul(mul(q, [0, x, y, z]), conj(q));
  return [r[1], r[2], r[3]];
}

export function axisAngle([x, y, z]: V3, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), x * s, y * s, z * s];
}

/** A `deviceorientation` reading (degrees, intrinsic Z-X'-Y'') as a device-to-world rotation. */
export function fromDeviceOrientation(alpha: number, beta: number, gamma: number): Quat {
  const r = Math.PI / 180;
  return mul(mul(axisAngle([0, 0, 1], alpha * r), axisAngle([1, 0, 0], beta * r)), axisAngle([0, 1, 0], gamma * r));
}

/** The top edge of the phone, which is the far end of whatever it stands for. */
export const headDirection = (q: Quat): V3 => rotate(q, [0, 1, 0]);

/** Turns the world about "up" so that `q`'s head points north. Apply as `mul(centering(q), later)`. */
export function centering(q: Quat): Quat {
  const [x, y] = headDirection(q);
  return axisAngle([0, 0, 1], Math.atan2(x, y));
}

/** Shortest-path blend, good enough for the small steps between two sensor readings. */
export function nlerp(a: Quat, b: Quat, t: number): Quat {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => v + (sign * b[i]! - v) * t) as unknown as Quat;
  const n = Math.hypot(...q) || 1;
  return q.map((v) => v / n) as unknown as Quat;
}

/** Degrees the phone turned about its own long axis; positive is clockwise seen from the bottom edge. */
export function rollBetween(a: Quat, b: Quat): number {
  const d = mul(conj(a), b);
  return 2 * Math.atan2(Math.sign(d[0] || 1) * d[2], Math.abs(d[0])) * (180 / Math.PI);
}

/** Degrees it turned about "up"; positive is to the left, seen by the one holding it. */
export function turnBetween(a: Quat, b: Quat): number {
  const d = mul(b, conj(a));
  return 2 * Math.atan2(Math.sign(d[0] || 1) * d[3], Math.abs(d[0])) * (180 / Math.PI);
}
