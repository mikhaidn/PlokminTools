import { describe, expect, it } from 'vitest';
import { connectPacket, PacketReader, publishPacket, publishPayload, subscribePacket } from './mqtt.ts';
import { MOST_GAME_DATA, readToPhone, readToScreen, tidyName } from './protocol.ts';
import { qrMatrix } from './qr.ts';
import { deriveKeys, isSecret, newSecret, seal, unseal } from './room.ts';

describe('mqtt packets', () => {
  it('match the bytes in the MQTT 3.1.1 specification', () => {
    expect([...connectPacket('a')]).toEqual([0x10, 13, 0, 4, 77, 81, 84, 84, 4, 2, 0, 30, 0, 1, 97]);
    expect([...subscribePacket('x/y')]).toEqual([0x82, 8, 0, 1, 0, 3, 120, 47, 121, 0]);
  });

  it('survive being split and joined anywhere', () => {
    const payload = new Uint8Array(3000).map((_, i) => i % 251); // needs a two-byte length
    const one = publishPacket('t', payload);
    const stream = new Uint8Array([...one, ...one]);
    for (const cut of [1, 2, 3, 1500, one.length - 1, one.length, one.length + 2]) {
      const r = new PacketReader();
      const got = [...r.push(stream.slice(0, cut)), ...r.push(stream.slice(cut))];
      expect(got).toHaveLength(2);
      for (const p of got) expect(publishPayload(p)).toEqual(payload);
    }
  });
});

describe('room messages', () => {
  it('open only with the same secret', async () => {
    const secret = newSecret();
    expect(isSecret(secret)).toBe(true);
    const mine = await deriveKeys(secret);
    const theirs = await deriveKeys(newSecret());
    const msg = { t: 'offer', id: '1', sdp: 'v=0' } as const;
    const sealed = await seal(mine.key, msg);
    expect(await unseal(mine.key, sealed)).toEqual(msg);
    expect(await unseal(theirs.key, sealed)).toBeNull();
    expect(await unseal(mine.key, new Uint8Array(3))).toBeNull();
    expect(mine.topic).not.toBe(theirs.topic);
    expect(mine.topic).not.toContain(secret);
  });
});

describe('protocol', () => {
  it('passes good messages and drops malformed ones', () => {
    const swing = { t: 'swing', seq: 1, at: 1234.5, power: 0.5, lift: -0.2, curve: 1 };
    expect(readToScreen(JSON.stringify(swing))).toEqual(swing);
    for (const bad of [{ ...swing, power: 7 }, { ...swing, at: null }, { t: 'pose', q: [1, 0, 0] }, { t: 'press', button: 'format' }, { t: 'nope' }, null, 5]) {
      expect(readToScreen(JSON.stringify(bad))).toBeNull();
    }
    const act = { t: 'act', seq: 0, at: 10, name: 'cut-head', power: 1, aim: -0.5, curve: 0.25 };
    expect(readToScreen(JSON.stringify(act))).toEqual(act);
    expect(readToScreen(JSON.stringify({ ...act, name: '<b>' }))).toBeNull();
    expect(readToScreen(JSON.stringify({ ...act, aim: 2 }))).toBeNull();
    expect(readToScreen('{"t":"pose","q":[1,0,0,0],"at":5,"push":[0,2.5,0]}')).toEqual({ t: 'pose', q: [1, 0, 0, 0], at: 5, push: [0, 2.5, 0] });
    expect(readToScreen('{"t":"pose","q":[1,0,0,0],"push":[0,99,0]}')).toEqual({ t: 'pose', q: [1, 0, 0, 0] });
    expect(readToScreen('{"t":"tap","at":12.5}')).toEqual({ t: 'tap', at: 12.5 });
    expect(readToScreen('{"t":"tap"}')).toBeNull();
    expect(readToPhone('{"t":"taps","on":true}')).toEqual({ t: 'taps', on: true });
    expect(readToPhone('{"t":"cue","kind":"hit","force":0.4}')).toEqual({ t: 'cue', kind: 'hit', force: 0.4 });
    expect(readToPhone('{"t":"cue","kind":"hit","force":7}')).toEqual({ t: 'cue', kind: 'hit' });
    expect(readToScreen('{"t":"aim","x":-1,"y":0.5}')).toEqual({ t: 'aim', x: -1, y: 0.5 });
    for (const x of [1.5, null, '0']) expect(readToScreen(JSON.stringify({ t: 'aim', x, y: 0 }))).toBeNull();
    // A page still open from before aim and curve existed leaves them out.
    expect(readToScreen('{"t":"act","seq":0,"at":10,"name":"cut-left","power":0}')).toMatchObject({ aim: 0, curve: 0 });
    expect(readToScreen('{')).toBeNull();
    expect(readToScreen(new ArrayBuffer(2))).toBeNull();
    expect(readToPhone('{"t":"pong","at":1,"now":2}')).toEqual({ t: 'pong', at: 1, now: 2 });
    expect(readToPhone('{"t":"cue","kind":"explode"}')).toBeNull();
    expect(readToPhone('{"t":"seat","player":7}')).toEqual({ t: 'seat', player: 7 });
    for (const player of [8, -1, 0.5, '1']) expect(readToPhone(JSON.stringify({ t: 'seat', player }))).toBeNull();
  });
});

describe('game messages', () => {
  it('carry anything both ways, up to a size', () => {
    const msg = { t: 'game', data: { bet: 40, to: ['a', null] } };
    expect(readToScreen(JSON.stringify(msg))).toEqual(msg);
    expect(readToPhone(JSON.stringify(msg))).toEqual(msg);
    expect(readToScreen('{"t":"game"}')).toBeNull();
    const long = (n: number) => JSON.stringify({ t: 'game', data: 'x'.repeat(n) });
    expect(readToScreen(long(MOST_GAME_DATA - 100))).not.toBeNull();
    expect(readToScreen(long(MOST_GAME_DATA))).toBeNull();
    // Only a game's own messages may be that long.
    expect(readToScreen(JSON.stringify({ t: 'ping', at: 1, junk: 'x'.repeat(3000) }))).toBeNull();
  });

  it('come from phones that may give a name', () => {
    const hello = (name: unknown) => readToScreen(JSON.stringify({ t: 'hello', id: 'abcdefgh', name }));
    expect(hello('  Ana\n Maria ')).toEqual({ t: 'hello', id: 'abcdefgh', name: 'Ana Maria' });
    for (const none of [undefined, 7, '', ' \u200b ', 'x'.repeat(201)]) expect(hello(none)).toEqual({ t: 'hello', id: 'abcdefgh' });
    expect(tidyName('Bartholomew Smith')).toBe('Bartholomew');
    expect(tidyName('👩‍🚀👩‍🚀')).not.toContain('\u200d');
  });
});

describe('qrMatrix', () => {
  // Every length was checked against a real decoder (jsQR) when this was written; this pins the result.
  it('keeps producing the same scannable code', async () => {
    const m = qrMatrix(`https://mikhaidn.github.io/PlokminTools/tools/return-machine/#racket=${'A'.repeat(22)}`);
    expect(m).toHaveLength(37); // version 5
    const bits = m.map((row) => row.map(Number).join('')).join('\n');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bits)));
    expect(Buffer.from(hash).toString('hex').slice(0, 16)).toMatchInlineSnapshot(`"de6ca5d4c4a0b778"`);
  });

  it('says so when a link is too long', () => {
    expect(() => qrMatrix('x'.repeat(135))).toThrow(/too long/);
  });
});
