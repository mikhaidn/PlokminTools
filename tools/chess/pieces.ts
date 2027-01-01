/** The pieces, drawn for this board. Only fixed drawings, never anything a person typed. */
import { kindOf, sideOf, type Kind, type Piece } from './rules.ts';

const FOOT = '<path d="M10.5 40.5v-3.5q0-3 3-3h18q3 0 3 3v3.5z"/>';
const SHAPES: Record<Kind, string> = {
  p: `<path d="M18.5 20h8q0 9 5 14h-18q5-5 5-14z"/><circle cx="22.5" cy="14" r="6.2"/><path d="M16.5 20.5h12" class="line"/>${FOOT}`,
  r: `<path d="M15.5 18h14l1.5 16h-17z"/><path d="M11.5 7h5.5v4h3V7h5v4h3V7h5.5v8l-3.5 4h-15l-3.5-4z"/><path d="M15 28.5h15" class="line"/>${FOOT}`,
  n: `<path d="M14.5 34q0-6 5-9.5 3.5-2.5 3-6-3 4-7.5 4l-2 2.5-4-3q0-6 5-11 3-3 7-3.5l2-4 2.5 4q9 2 9.5 15 0 7-2.5 11.5z"/><path d="M27 12q4 4 3.5 13" class="line"/><circle cx="18.5" cy="14.5" r="1.5" class="dot"/>${FOOT}`,
  b: `<path d="M22.5 8.5q8.5 7 8 14-.5 4-4.5 6l1.5 5.5h-10l1.5-5.5q-4-2-4.5-6-.5-7 8-14z"/><circle cx="22.5" cy="6.5" r="2.8"/><path d="M22.5 14.5v8M18.5 18.5h8M17.5 28.5h10" class="line"/>${FOOT}`,
  q: `<path d="M14.5 34 8.5 15.5l7 6 2-11.5 5 10 5-10 2 11.5 7-6L30.5 34z"/><circle cx="8" cy="13.5" r="2.6"/><circle cx="17" cy="8" r="2.6"/><circle cx="28" cy="8" r="2.6"/><circle cx="37" cy="13.5" r="2.6"/><path d="M14 29h17" class="line"/>${FOOT}`,
  k: `<path d="M22.5 3v10M18 7h9" class="cross"/><path d="M14 34Q5.5 27 8 20q3-6.5 10-4 1-4 4.5-4t4.5 4q7-2.5 10 4 2.5 7-6 14z"/><path d="M22.5 17v12M14 29h17" class="line"/>${FOOT}`,
};

/** A piece as it stands on the board. The colours are in style.css. */
export const pieceSvg = (piece: Piece): string => `<svg class="piece is-${sideOf(piece)}" viewBox="0 0 45 45" aria-hidden="true">${SHAPES[kindOf(piece)]}</svg>`;
