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
export const CLOSED = 1.25;
export const OPEN = 1.5;

/** How far the fingers are stretched out, on average. */
function stretch(hand: readonly Joint[]): number {
  const from = (n: number) => Math.hypot(hand[n]!.x - hand[WRIST]!.x, hand[n]!.y - hand[WRIST]!.y, hand[n]!.z - hand[WRIST]!.z);
  return FINGERS.reduce((sum, [knuckle, tip]) => sum + from(tip) / from(knuckle), 0) / FINGERS.length;
}

/** Null for a hand that is neither. */
export const opened = (far: number): boolean | null => (far < CLOSED ? false : far > OPEN ? true : null);

/** Null for a hand that wasn't found. */
export const stretchOf = (hand: readonly Joint[]): number | null => (hand.length < 21 ? null : stretch(hand));
