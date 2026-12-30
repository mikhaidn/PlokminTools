/**
 * What a TV's browser may not have yet: many are years behind, and never updated. vite.config.ts puts this in front of
 * every page. Only functions the tools use, and only where they are missing. Goes back to Chrome 87.
 */
function fill(on: object, name: string, value: (...args: never[]) => unknown): void {
  if (!(name in on)) Object.defineProperty(on, name, { value, writable: true, configurable: true });
}

export const at = function <T>(this: ArrayLike<T>, index: number): T | undefined {
  const i = Math.trunc(index) || 0;
  return this[i < 0 ? this.length + i : i];
};
export const findLastIndex = function <T>(this: ArrayLike<T>, test: (item: T, index: number, all: ArrayLike<T>) => unknown): number {
  for (let i = this.length - 1; i >= 0; i--) if (test(this[i]!, i, this)) return i;
  return -1;
};
export const findLast = function <T>(this: ArrayLike<T>, test: (item: T, index: number, all: ArrayLike<T>) => unknown): T | undefined {
  return this[findLastIndex.call(this, test as never)];
};
export const toReversed = function <T>(this: readonly T[]): T[] {
  return [...this].reverse();
};
export const toSorted = function <T>(this: readonly T[], compare?: (a: T, b: T) => number): T[] {
  return [...this].sort(compare);
};
export const toSpliced = function <T>(this: readonly T[], ...how: [start: number, remove: number, ...add: T[]]): T[] {
  const copy = [...this];
  copy.splice(...how);
  return copy;
};
export const withItem = function <T>(this: readonly T[], index: number, value: T): T[] {
  const copy = [...this];
  copy[index < 0 ? copy.length + index : index] = value;
  return copy;
};
/** Without it a screen can't say hello to the pairing services, so no phone ever finds its room. */
export const randomUUID = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 15) | 64;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
};
/** One radius for all four corners, which is all the games ask for. */
const roundRect = function (this: CanvasPath, x: number, y: number, w: number, h: number, radius: number | number[] = 0): void {
  const r = Math.min(Array.isArray(radius) ? (radius[0] ?? 0) : radius, Math.abs(w) / 2, Math.abs(h) / 2);
  this.moveTo(x + r, y);
  this.arcTo(x + w, y, x + w, y + h, r);
  this.arcTo(x + w, y + h, x, y + h, r);
  this.arcTo(x, y + h, x, y, r);
  this.arcTo(x, y, x + w, y, r);
  this.closePath();
};

for (const kind of [Array, String, Object.getPrototypeOf(Int8Array) as typeof Int8Array]) fill(kind.prototype, 'at', at);
for (const kind of [Array, Object.getPrototypeOf(Int8Array) as typeof Int8Array]) {
  fill(kind.prototype, 'findLast', findLast);
  fill(kind.prototype, 'findLastIndex', findLastIndex);
}
fill(Array.prototype, 'toReversed', toReversed);
fill(Array.prototype, 'toSorted', toSorted);
fill(Array.prototype, 'toSpliced', toSpliced);
fill(Array.prototype, 'with', withItem);
fill(Object, 'hasOwn', (of: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(of, key));
if (typeof crypto !== 'undefined') fill(crypto, 'randomUUID', randomUUID);
if (typeof CanvasRenderingContext2D !== 'undefined') fill(CanvasRenderingContext2D.prototype, 'roundRect', roundRect);
if (typeof Path2D !== 'undefined') fill(Path2D.prototype, 'roundRect', roundRect);
