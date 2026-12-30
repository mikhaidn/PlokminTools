import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerCode } from './code.ts';
import { host } from './link.ts';
import { newSecret, openRoom } from './room.ts';

/** A broker that lets everybody in at once. */
class Socket {
  static open = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: ArrayBuffer }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    Socket.open++;
    queueMicrotask(() => this.onopen?.());
  }
  send(data: Uint8Array): void {
    const type = data[0]! >> 4;
    const answer = type === 1 ? [0x20, 2, 0, 0] : type === 8 ? [0x90, 3, 0, 1, 0] : [0xd0, 0];
    queueMicrotask(() => this.onmessage?.({ data: new Uint8Array(answer).buffer }));
  }
  close(): void {
    Socket.open--;
  }
}

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const show = (state: 'visible' | 'hidden') => {
  page.visibilityState = state;
  page.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  Socket.open = 0;
  vi.useFakeTimers();
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('WebSocket', Socket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('leaves the brokers when nobody looks at the page for a while, and comes back at once', async () => {
  const told: number[] = [];
  const room = await openRoom(newSecret(), { message: () => undefined, brokers: (joined) => told.push(joined) });
  await vi.advanceTimersByTimeAsync(100);
  expect([Socket.open, told.at(-1)]).toEqual([3, 3]);

  // A short look at something else costs nothing.
  show('hidden');
  await vi.advanceTimersByTimeAsync(20_000);
  show('visible');
  await vi.advanceTimersByTimeAsync(20_000);
  expect([Socket.open, room.resting]).toEqual([3, false]);

  const before = told.length;
  show('hidden');
  await vi.advanceTimersByTimeAsync(31_000);
  expect([Socket.open, room.resting]).toEqual([0, true]);
  // It isn't offline, so it doesn't say so, and it doesn't try again either.
  await vi.advanceTimersByTimeAsync(300_000);
  expect([Socket.open, told.length]).toEqual([0, before]);

  show('visible');
  await vi.advanceTimersByTimeAsync(100);
  expect([Socket.open, room.resting, told.at(-1)]).toEqual([3, false, 3]);
  room.close();
  expect(Socket.open).toBe(0);
  await vi.advanceTimersByTimeAsync(300_000);
  expect(Socket.open).toBe(0);
});

it('keeps a big screen findable while it is out of view, until it has clearly been forgotten', async () => {
  const on = { open: () => undefined, message: () => undefined, close: () => undefined, brokers: () => undefined };
  const rooms = await Promise.all([host(newSecret(), on), answerCode('KXTR', newSecret())]);
  await vi.advanceTimersByTimeAsync(100);
  show('hidden');
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect([Socket.open, ...rooms.map((r) => r.resting)]).toEqual([6, false, false]);
  await vi.advanceTimersByTimeAsync(11 * 60_000);
  expect([Socket.open, ...rooms.map((r) => r.resting)]).toEqual([0, true, true]);
  show('visible');
  await vi.advanceTimersByTimeAsync(100);
  expect(Socket.open).toBe(6);
  rooms.forEach((r) => r.close());
});

it('leaves too when it was opened in the background', async () => {
  page.visibilityState = 'hidden';
  const room = await openRoom(newSecret(), { message: () => undefined, brokers: () => undefined });
  await vi.advanceTimersByTimeAsync(100);
  expect(Socket.open).toBe(3);
  await vi.advanceTimersByTimeAsync(31_000);
  expect([Socket.open, room.resting]).toEqual([0, true]);
  room.close();
  page.visibilityState = 'visible';
});
