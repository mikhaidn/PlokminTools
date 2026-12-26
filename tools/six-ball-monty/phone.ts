/** The phone: your own table, right under your thumb. */
import { ClockSync } from '../../src/motion/clock.ts';
import { rumble } from '../../src/motion/gamepad.ts';
import { startPlayer } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { PadThumbs } from './devices.ts';
import { watchFinger } from './gestures.ts';
import { buzz } from './sound.ts';
import { act as apply, guess, MS_PER_TICK, type Act, type Table } from './table.ts';
import { HallView } from './view.ts';
import { feltBy, readToPhone, type FromPhone, type PhoneView } from './wire.ts';

/** Often at first, to find the screen's clock, and then to keep up with it. */
const PING_MS = [60, 60, 60, 60, 60, 60, 60, 60, 1000] as const;
/** Without news for this long, it stops guessing. */
const LOST_MS = 1500;

export function startPhone(secret: string): void {
  document.title = 'Your table · 6 Ball Monty';
  const page = $('#player');
  let clock = new ClockSync();
  let pings = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gamepad: number | null = null;

  // ---------- What the screen said, and what has been done since ----------

  let view: PhoneView | null = null;
  let table: Table | null = null;
  let heard = 0;
  let ticks = 0;
  let seq = 0;
  /** Not in anything the screen has said yet. They are done here at once, so the piece never waits for the network. */
  let unseen: { seq: number; act: Act }[] = [];
  const tell = (msg: FromPhone) => player.tell(msg);

  function ping(): void {
    clearTimeout(timer);
    if (!tell({ k: 'ping', at: performance.now() })) return;
    timer = setTimeout(ping, PING_MS[Math.min(pings++, PING_MS.length - 1)]);
  }

  function say(act: Act, at: number): void {
    const msg = { k: 'act' as const, seq: seq++, at: clock.ready ? Math.max(0, clock.toRemote(at)) : null, act };
    if (!tell(msg) || view?.phase !== 'play') return;
    unseen.push(msg);
    if (table) table = apply(table, act);
  }

  function hear(v: PhoneView): void {
    const force = feltBy(view, v);
    if (force) {
      buzz(force);
      if (gamepad !== null) rumble(player.pads, gamepad, force);
    }
    view = v;
    heard = performance.now();
    ticks = 0;
    unseen = unseen.filter((u) => u.seq > v.seen);
    const nothing = { popped: 0, triangle: 0, line: 0, hexagon: 0, sent: 0, chain: 0 };
    table = v.table && { ...v.table, lock: 0, resets: 0, tally: nothing };
    if (table) for (const u of unseen) table = apply(table, u.act);
    page.dataset.side = v.player === null ? '' : String(v.player + 1);
    page.toggleAttribute('data-playing', v.phase === 'play' && v.place === null && v.table !== null);
    page.toggleAttribute('data-table', v.table !== null);
    $('#pad-title').textContent = v.title;
    $('#pad-detail').textContent = v.detail;
    $('#pad-start').hidden = v.phase !== 'idle' || v.player === null;
  }

  const playing = () => page.hasAttribute('data-playing');
  const thumbs = new PadThumbs(say);
  const player = startPlayer({
    secret,
    pad: (m) => {
      if (!playing()) return false;
      gamepad = m.raw.index;
      thumbs.moment(m);
      return true;
    },
    commands: [{ id: 'start', title: 'Start', run: () => void tell({ k: 'start' }) }],
    linked: (seat) => {
      if (seat === null) return;
      // The screen may have been reloaded, and its clock with it.
      clock = new ClockSync();
      pings = 0;
      unseen = [];
      ping();
    },
    message: (data) => {
      const msg = readToPhone(data);
      if (msg?.k === 'pong') clock.add(msg.at, msg.now, performance.now());
      else if (msg?.k === 'view') hear(msg);
    },
  });

  // ---------- Drawing it ----------

  const canvas = $<HTMLCanvasElement>('#own');
  const hall = new HallView(canvas);
  watchFinger(page, { playing, say, step: () => Math.max(13, hall.ballOn(0) / 2), middle: () => innerWidth / 2 });

  let last = performance.now();
  function frame(): void {
    requestAnimationFrame(frame);
    const now = performance.now();
    const ms = Math.min(100, now - last);
    last = now;
    if (!view || !table) return;
    const since = Math.min(LOST_MS, now - heard) / MS_PER_TICK;
    if (view.phase === 'play' || view.phase === 'over') for (; ticks < Math.floor(since); ticks++) table = guess(table, view.speed);
    const colour = getComputedStyle(page).getPropertyValue(`--player-${(view.player ?? 0) + 1}`).trim();
    hall.draw({
      tables: [{ table, name: view.name, colour, kind: 'person', place: view.place }],
      seed: view.seed, speed: view.speed, tick: view.tick + ticks, part: since - Math.floor(since), ms, events: [], waiting: view.phase !== 'play', over: view.phase === 'over',
    });
  }
  requestAnimationFrame(frame);
}
