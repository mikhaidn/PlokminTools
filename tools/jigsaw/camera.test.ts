import { expect, it } from 'vitest';
import { closeUp, keepIn, slide, whole, zoomAt } from './camera.ts';
import { gridOf, SIZES, TABLE } from './cut.ts';
import { nextPicture, readSettings, tookText } from './text.ts';

const phone = { w: 390, h: 640 };
const tv = { w: 1920, h: 1080 };

it('shows the whole table on a TV, and in the middle of a phone', () => {
  expect(whole(tv)).toEqual({ scale: 1.2, x: 0, y: 0 });
  const c = whole(phone);
  expect(c.x).toBeCloseTo(0);
  expect((c.y + phone.h / c.scale / 2)).toBeCloseTo(TABLE.h / 2);
});

it('keeps what is between the fingers where it is while zooming, and stops at the ends', () => {
  const from = closeUp(48, phone);
  const to = zoomAt(from, 200, 300, 1.5, phone);
  expect(to.x + 200 / to.scale).toBeCloseTo(from.x + 200 / from.scale);
  expect(to.y + 300 / to.scale).toBeCloseTo(from.y + 300 / from.scale);
  expect(zoomAt(from, 200, 300, 0.001, phone).scale).toBe(whole(phone).scale);
  expect(keepIn({ x: -500, y: 9000, scale: 1 }, phone)).toEqual({ x: 0, y: TABLE.h - phone.h, scale: 1 });
});

it('starts close enough for a finger, with everybody at another part of the table', () => {
  for (const size of SIZES) expect(gridOf(size).h * closeUp(size, phone).scale).toBeGreaterThan(60);
  const starts = [0, 1, 2, 3].map((seat) => closeUp(96, phone, seat, 4).x);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));
  expect(new Set(starts).size).toBe(4);
});

it('slides the table only near the edges', () => {
  expect(slide(200, 300, phone)).toEqual({ x: 0, y: 0 });
  expect(slide(2, 300, phone).x).toBeLessThan(-500);
  expect(slide(200, 700, phone).y).toBe(620);
});

it('remembers settings, survives damaged ones, and takes another picture each time', () => {
  expect(readSettings('{"pieces":96,"picture":"reef","guide":false}')).toEqual({ pieces: 96, picture: 'reef', guide: false });
  for (const broken of [null, 'null', '{', '{"pieces":1,"picture":2}']) expect(readSettings(broken)).toEqual({ pieces: 48, picture: 'any', guide: true });
  for (const roll of [0, 0.5, 0.999]) expect(nextPicture('any', 'reef', roll)).not.toBe('reef');
  expect(nextPicture('reef', 'reef', 0)).toBe('reef');
  expect([tookText(65_000), tookText(3_725_000)]).toEqual(['1:05', '1:02:05']);
});
