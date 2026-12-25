/** Where people sit, as shares of the table from -1 to 1 either way: the first at the bottom, then clockwise. */
export function seatPlaces(count: number): { x: number; y: number }[] {
  // Between an ellipse and a rectangle, so that corners are used and names don't crowd the middle.
  const squarish = (v: number) => Math.sign(v) * Math.abs(v) ** 0.7;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    return { x: round(squarish(-Math.sin(angle))), y: round(squarish(Math.cos(angle))) };
  });
}
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
