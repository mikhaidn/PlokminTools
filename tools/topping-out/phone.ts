/** The phone: a stick and five buttons, and how you're doing. */
import { ClockSync } from '../../src/motion/clock.ts';
import { startPlayer } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { REST, STOCKS, type Pad } from './rules.ts';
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
  let pad: Pad = REST;
  let pings = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tell = (msg: FromPhone | (Omit<Pad, 'cx' | 'cy'> & { k: 'pad'; seq: number; at: number | null })) => player.tell(msg);
  const say = (next: Pad, at: number | null) => tell({ k: 'pad', seq: seq++, at, x: next.x, y: next.y, b: next.b });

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
    $('#pad-reset').hidden = !v.playing || !v.practice;
    $('#pad-damage').textContent = v.playing ? `${v.damage}%` : '';
    $('#pad-stocks').replaceChildren(...(v.playing && !v.practice ? Array.from({ length: STOCKS }, (_, i) => Object.assign(document.createElement('i'), { className: i < v.stocks ? 'is-left' : '' })) : []));
  }

  const player = startPlayer({
    secret,
    commands: [
      { id: 'start', title: 'Start', run: () => void tell({ k: 'start' }) },
      { id: 'reset', title: 'Put the Sandbag back in the middle', run: () => void tell({ k: 'reset' }) },
    ],
    linked: (seat) => {
      page.toggleAttribute('data-taps', false);
      if (seat === null) return;
      // The screen may have been reloaded, and its clock with it.
      clock = new ClockSync();
      pings = 0;
      ping();
      say(pad, null);
    },
    message: (data) => {
      const msg = readToPhone(data);
      if (msg?.k === 'pong') clock.add(msg.at, msg.now, performance.now());
      else if (msg?.k === 'view') show(msg);
      else if (msg?.k === 'feel') buzz(msg.what, msg.force);
      else if (msg?.k === 'taps') page.toggleAttribute('data-taps', msg.on);
    },
  });

  mountThumbs($('#pad-thumbs'), (next, at) => {
    pad = next;
    say(next, clock.ready ? Math.max(0, clock.toRemote(at)) : null);
  });
  $('#pad-taps').addEventListener('pointerdown', (e) => clock.ready && tell({ k: 'tap', at: Math.max(0, clock.toRemote(e.timeStamp)) }));
}
