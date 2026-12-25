import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { joinTopic } from './mqtt.ts';

class FakeSocket {
  static all: FakeSocket[] = [];
  static readonly OPEN = 1;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: ArrayBuffer }) => void) | null = null;
  onclose: (() => void) | null = null;
  binaryType = '';
  sent: number[] = [];
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: Uint8Array): void {
    this.sent.push(data[0]!);
  }
  close(): void {
    this.closed = true;
  }
  hear(...bytes: number[]): void {
    this.onmessage?.({ data: new Uint8Array(bytes).buffer });
  }
  /** Lets the client in, as a healthy broker does. */
  accept(): void {
    this.onopen?.();
    this.hear(0x20, 2, 0, 0);
    this.hear(0x90, 3, 0, 1, 0);
  }
}
const PING = 0xc0;
const PONG = [0xd0, 0];
const latest = () => FakeSocket.all.at(-1)!;

let states: boolean[] = [];
const open = () => joinTopic('wss://broker', 'topic', { message: () => undefined, status: (up) => states.push(up) });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  FakeSocket.all = [];
  states = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('gives up on a broker that never lets it in, and tries again', () => {
  open();
  vi.advanceTimersByTime(8000);
  expect(latest().closed).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(FakeSocket.all).toHaveLength(2);
  latest().accept();
  expect(states).toEqual([true]);
});

it('stays while pings are answered, and reconnects when they no longer are', () => {
  open();
  latest().accept();
  for (let i = 0; i < 10; i++) {
    vi.advanceTimersByTime(15_000);
    expect(latest().sent.at(-1)).toBe(PING);
    latest().hear(...PONG);
  }
  expect(FakeSocket.all).toHaveLength(1);
  vi.advanceTimersByTime(36_000);
  expect(states).toEqual([true, false]);
  expect(FakeSocket.all).toHaveLength(2);
});

it('finds out within seconds of waking up whether the connection survived', () => {
  const topic = open();
  latest().accept();
  topic.wake();
  latest().hear(...PONG);
  vi.advanceTimersByTime(5000);
  expect(FakeSocket.all).toHaveLength(1);
  topic.wake();
  vi.advanceTimersByTime(4000);
  expect(FakeSocket.all).toHaveLength(2);
});

it('skips the pause before the next try when the device wakes up', () => {
  const topic = open();
  for (let i = 0; i < 5; i++) {
    latest().onclose!();
    vi.advanceTimersByTime(1000 * 2 ** i);
  }
  latest().onclose!();
  const before = FakeSocket.all.length;
  topic.wake();
  expect(FakeSocket.all).toHaveLength(before + 1);
});

it('leaves for good', () => {
  const topic = open();
  latest().accept();
  topic.close();
  vi.advanceTimersByTime(120_000);
  expect(states).toEqual([true, false]);
  expect(FakeSocket.all).toHaveLength(1);
});
