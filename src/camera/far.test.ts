import { expect, it } from 'vitest';
import type { Body } from './body.ts';
import { pack, readToBig, readToEye, type ToBig } from './far.ts';
import { body } from './testing.ts';

const send = (msg: ToBig) => readToBig(JSON.stringify(pack(msg)));

it('a sight arrives as it was sent, and small enough for one packet', () => {
  const people = [body({ x: 0.4567 }), body({ x: 1.3, left: [-0.123, 0.4] })];
  const msg = { t: 'sight', width: 1.778, sight: { at: 12345.6, light: 0.42, people } } as const;
  const got = send(msg);
  if (got?.t !== 'sight') throw new Error('It was dropped');
  expect(got.sight).toMatchObject({ at: 12345.6, light: 0.42 });
  expect(got.width).toBe(1.778);
  for (const [i, sent] of people.entries()) {
    for (const part of Object.keys(sent) as (keyof Body)[]) {
      const [a, b] = [[sent[part]].flat(), [got.sight.people[i]![part]].flat()];
      a.forEach((p, n) => (['x', 'y', 'seen'] as const).forEach((k) => expect(b[n]![k]).toBeCloseTo(p[k], 2)));
    }
  }
  expect(JSON.stringify(pack(msg)).length).toBeLessThan(1200);
  expect(send({ ...msg, sight: { ...msg.sight, people: [] } })).toMatchObject({ t: 'sight', sight: { people: [] } });
});

it('whatever else arrives is dropped', () => {
  const good = pack({ t: 'sight', width: 1.8, sight: { at: 1, light: 1, people: [body()] } }) as { people: number[][] };
  expect(readToBig(JSON.stringify(good))).not.toBeNull();
  const bad: object[] = [{ people: [good.people[0]!.slice(1)] }, { people: [good.people[0]!.map(() => 'x')] }, { people: Array(5).fill(good.people[0]) }, { people: null }, { at: -1 }, { width: 0 }, { light: null }];
  for (const change of bad) expect(readToBig(JSON.stringify({ ...good, ...change }))).toBeNull();
  for (const odd of [null, 7, '{', '[]', '{"t":"nope"}', 'x'.repeat(9000), '{"t":"hello","id":"a","name":"b"}', '{"t":"felt","n":1}']) expect(readToBig(odd)).toBeNull();
  for (const odd of [null, '{"t":"people","people":1.5}', '{"t":"people","people":99}', '{"t":"feel","n":1,"size":1}', '{"t":"bye","why":"x"}']) expect(readToEye(odd)).toBeNull();
});

it('the big screen can say all it needs to', () => {
  for (const msg of [{ t: 'pong', at: 1, now: 2 }, { t: 'people', people: 2 }, { t: 'feel', n: 3, size: 0.3, hand: { x: 1, y: 0.5, seen: 1 } }, { t: 'bye', why: 'off' }]) expect(readToEye(JSON.stringify(msg))).toEqual(msg);
  expect(send({ t: 'felt', n: 3, stretch: null })).toEqual({ t: 'felt', n: 3, stretch: null });
  expect(send({ t: 'hello', id: 'abcdefgh', name: 'Front camera' })).toEqual({ t: 'hello', id: 'abcdefgh', name: 'Front camera' });
});
