/** The phone: a thumb that moves, four buttons to swipe, and how you're doing. */
import { ClockSync } from '../../src/motion/clock.ts';
import { rumble } from '../../src/motion/gamepad.ts';
import { startPlayer } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { padOfGamepad, SHAKES } from './devices.ts';
import { HANDS, STICK, type Hand } from './gestures.ts';
import { REST, samePad, STOCKS, type Pad } from './rules.ts';
import { buzz } from './sound.ts';
import { mountThumbs } from './thumbs.ts';
import { readToPhone, type FromPhone, type PhoneView } from './wire.ts';

/** Often at first, to find the screen's clock, and then to keep up with it. */
const PING_MS = [60, 60, 60, 60, 60, 60, 60, 60, 1000] as const;

export function startPad(secret: string): void {
  document.title = 'Controller · Topping Out';
  const page = $('#player');
  let clock = new ClockSync();
  let seq = 0;
  /** What each hand says. A gamepad only has the first. */
  const pads: Pad[] = HANDS.map(() => REST);
  let pings = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The number of the gamepad that was used last, and how it was held. */
  let gamepad: { index: number; pad: Pad } | null = null;
  const tell = (msg: Exclude<FromPhone, { k: 'pad' }> | (Pad & { k: 'pad'; seq: number; at: number | null; hand: Hand })) => player.tell(msg);
  const say = (hand: Hand, at: number | null) => tell({ k: 'pad', seq: seq++, at, hand, ...pads[hand]! });

  function ping(): void {
    clearTimeout(timer);
    if (!tell({ k: 'ping', at: performance.now() })) return;
    timer = setTimeout(ping, PING_MS[Math.min(pings++, PING_MS.length - 1)]);
  }

  function show(v: PhoneView): void {
    page.dataset.side = v.player === null ? '' : String(v.player + 1);
    page.toggleAttribute('data-playing', v.playing);
    $('#pad-title').textContent = v.title;
    $('#pad-detail').textContent = v.detail;
    $('#pad-start').hidden = v.playing || v.player === null;
    $('#pad-targets').hidden = v.playing || v.player !== 0;
    $('#pad-stage').hidden = v.playing || v.player !== 0;
    $('#pad-stage').textContent = `Stage: ${v.stage}`;
    $('#pad-reset').hidden = !v.playing || !v.practice || v.player !== 0;
    $('#pad-reset').textContent = v.damage === null ? 'Start over' : 'Reset Sandbag';
    $('#pad-damage').textContent = v.playing && v.damage !== null ? `${v.damage}%` : '';
    $('#pad-stocks').replaceChildren(...(v.playing && !v.practice ? Array.from({ length: STOCKS }, (_, i) => Object.assign(document.createElement('i'), { className: i < v.stocks ? 'is-left' : '' })) : []));
  }

  /** The time on the screen's clock, once that is known. */
  const there = (at: number) => (clock.ready ? Math.max(0, clock.toRemote(at)) : null);

  const player = startPlayer({
    secret,
    pad: (m) => {
      if (page.hasAttribute('data-taps')) {
        const at = there(m.t);
        if (m.pressed('a') && at !== null) tell({ k: 'tap', at });
        return true;
      }
      if (!page.hasAttribute('data-playing')) return false;
      const next = padOfGamepad(m.raw);
      const before = gamepad?.index === m.raw.index ? gamepad.pad : REST;
      if (samePad(next, before)) return true;
      gamepad = { index: m.raw.index, pad: next };
      pads[STICK] = next;
      say(STICK, there(m.t));
      return true;
    },
    commands: [
      { id: 'start', title: 'Start', run: () => void tell({ k: 'start' }) },
      { id: 'targets', title: 'Target test', run: () => void tell({ k: 'targets' }) },
      { id: 'stage', title: 'Next stage', run: () => void tell({ k: 'stage' }) },
      { id: 'reset', title: 'Put the Sandbag back, or start target test over', run: () => void tell({ k: 'reset' }) },
    ],
    linked: (seat) => {
      page.toggleAttribute('data-taps', false);
      if (seat === null) return;
      // The screen may have been reloaded, and its clock with it.
      clock = new ClockSync();
      pings = 0;
      ping();
      for (const hand of HANDS) say(hand, null);
    },
    message: (data) => {
      const msg = readToPhone(data);
      if (msg?.k === 'pong') clock.add(msg.at, msg.now, performance.now());
      else if (msg?.k === 'view') show(msg);
      else if (msg?.k === 'feel') {
        buzz(msg.what, msg.force);
        if (gamepad) rumble(player.pads, gamepad.index, SHAKES[msg.what] * (0.4 + 0.6 * msg.force));
      }
      else if (msg?.k === 'taps') page.toggleAttribute('data-taps', msg.on);
    },
  });

  mountThumbs($('#pad-thumbs'), (hand, next, at) => {
    pads[hand] = next;
    say(hand, there(at));
  });
  $('#pad-taps').addEventListener('pointerdown', (e) => {
    const at = there(e.timeStamp);
    if (at !== null) tell({ k: 'tap', at });
  });
}
