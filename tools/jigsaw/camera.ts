/** Which part of the table a screen shows. Pure. */
import { BOARD, gridOf, TABLE, type Size } from './cut.ts';

export interface Camera {
  /** The point of the table in the top left corner. */
  x: number;
  y: number;
  /** Pixels for one table unit. */
  scale: number;
}
export interface Box {
  w: number;
  h: number;
}

/** Pieces are never smaller than this under a finger, to begin with. */
const FINGER = 62;
const CLOSEST = 3;

const fitScale = (box: Box) => Math.min(box.w / TABLE.w, box.h / TABLE.h);

/** The whole table, in the middle. */
export function whole(box: Box): Camera {
  const scale = fitScale(box);
  return { scale, x: (TABLE.w - box.w / scale) / 2, y: (TABLE.h - box.h / scale) / 2 };
}

/** Keeps the table in sight. */
export function keepIn(c: Camera, box: Box): Camera {
  const scale = Math.min(CLOSEST, Math.max(fitScale(box), c.scale));
  const along = (at: number, size: number, table: number) => {
    const seen = size / scale;
    return seen >= table ? (table - seen) / 2 : Math.min(table - seen, Math.max(0, at));
  };
  return { scale, x: along(c.x, box.w, TABLE.w), y: along(c.y, box.h, TABLE.h) };
}

/** Closer or further by a factor, and whatever is at this point of the screen stays there. */
export function zoomAt(c: Camera, x: number, y: number, factor: number, box: Box): Camera {
  const scale = Math.min(CLOSEST, Math.max(fitScale(box), c.scale * factor));
  return keepIn({ scale, x: c.x + x / c.scale - x / scale, y: c.y + y / c.scale - y / scale }, box);
}

/** Close enough for fingers. Everybody starts at another part of the table. */
export function closeUp(size: Size, box: Box, seat = 0, people = 1): Camera {
  const { w, h } = gridOf(size);
  const scale = Math.max(FINGER / Math.min(w, h), fitScale(box));
  const middle = people > 1 ? (TABLE.w * (seat + 0.5)) / people : BOARD.x + BOARD.w / 2;
  return keepIn({ scale, x: middle - box.w / scale / 2, y: BOARD.y + BOARD.h * 0.7 - box.h / scale / 2 }, box);
}

/** How fast the table slides by under a piece that is held near the edge of the screen, in pixels a second. */
export function slide(x: number, y: number, box: Box): { x: number; y: number } {
  const zone = Math.min(64, box.w / 5, box.h / 5);
  const pull = (at: number, size: number) => {
    const into = at < zone ? at - zone : at > size - zone ? at - size + zone : 0;
    return Math.max(-1, Math.min(1, into / zone)) * 620;
  };
  return { x: pull(x, box.w), y: pull(y, box.h) };
}
