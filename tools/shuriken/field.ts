/**
 * The courtyard: how big it is, and where targets can be. Units are arbitrary, with 0, 0 in the
 * middle, x right and y up. Pure.
 */
export type Shape = 'wide' | 'tall';

/** A place for one target at a time, and what holds it up there. */
export interface Place {
  x: number;
  y: number;
  on: 'roof' | 'rope' | 'post';
}

export interface Field {
  /** Half the width and half the height. A mark at 1, 1 is in the top right corner. */
  w: number;
  h: number;
  places: readonly Place[];
  /** Heights at which something can run from one side to the other. */
  tracks: readonly number[];
  /** The building: top of the roof, its lower edge, and the floor in front of the wall. */
  ridge: number;
  eaves: number;
  floor: number;
}

const grid = (xs: readonly number[], rows: readonly (readonly [y: number, on: Place['on']])[]): Place[] => rows.flatMap(([y, on]) => xs.map((x) => ({ x, y, on })));

// Nothing stands in the lower right corner of the wide one: the lobby shows how to join there.
export const FIELDS: Record<Shape, Field> = {
  wide: { w: 8, h: 4.5, places: [...grid([-6.4, -3.2, 0, 3.2, 6.4], [[2.3, 'roof'], [-0.7, 'rope']]), ...grid([-4.8, -1.6, 1.6, 4.8], [[-3, 'post']])], tracks: [1.15, -1.45], ridge: 1.15, eaves: 0.4, floor: -2.2 },
  tall: { w: 4.5, h: 7.5, places: grid([-3, 0, 3], [[4.1, 'roof'], [1.2, 'rope'], [-1.3, 'rope'], [-4.4, 'post']]), tracks: [3, -2.75], ridge: 3, eaves: 2.3, floor: -3.5 },
};

/** Whichever fills more of the screen. */
export const shapeFor = (width: number, height: number): Shape => (width >= height ? 'wide' : 'tall');
