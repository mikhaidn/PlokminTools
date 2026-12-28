/** Whether a hand is open or closed, from the 21 points of one. Pure. */

/** In metres, or anything else that is the same length in all three directions. */
export interface Joint {
  x: number;
  y: number;
  z: number;
}

const WRIST = 0;
/** Knuckle and tip of each finger. The thumb goes its own way in either case. */
const FINGERS = [[5, 8], [9, 12], [13, 16], [17, 20]] as const;
/** A stretched finger ends about 1.8 times as far from the wrist as its knuckle, and a curled one about 0.8. */
const CLOSED = 1.25;
const OPEN = 1.5;

/** How far the fingers are stretched out, on average. */
export function stretch(hand: readonly Joint[]): number {
  const from = (n: number) => Math.hypot(hand[n]!.x - hand[WRIST]!.x, hand[n]!.y - hand[WRIST]!.y, hand[n]!.z - hand[WRIST]!.z);
  return FINGERS.reduce((sum, [knuckle, tip]) => sum + from(tip) / from(knuckle), 0) / FINGERS.length;
}

/** Null for a hand that is neither, or that wasn't found. */
export function isOpen(hand: readonly Joint[]): boolean | null {
  if (hand.length < 21) return null;
  const far = stretch(hand);
  return far < CLOSED ? false : far > OPEN ? true : null;
}
