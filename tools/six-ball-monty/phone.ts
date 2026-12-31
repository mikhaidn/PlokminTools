/** The phone: the whole match, with your own table right under your thumb. */
import { ClockSync } from '../../src/motion/clock.ts';
import { rumble } from '../../src/motion/gamepad.ts';
import { Mirror } from '../../src/motion/mirror.ts';
import { startPlayer } from '../../src/motion/player.ts';
import { $, h } from '../../src/shared/dom.ts';
import { PadThumbs } from './devices.ts';
import { watchFinger } from './gestures.ts';
import { MOST, speedAt, stepMatch, type Input, type Match, type MatchEvent } from './match.ts';
import { showResults } from './results-table.ts';
import { buzz, play } from './sound.ts';
import { MS_PER_TICK, type Act } from './table.ts';
import { callFor, nameOf, phoneCall, waiting } from './text.ts';
import { HallView, type Seen } from './view.ts';
import { feltBy, readInput, readMatch, readToPhone, type FromPhone, type PhoneView } from './wire.ts';

/** Often at first, to find the screen's clock, and then to keep up with it. */
const PING_MS = [60, 60, 60, 60, 60, 60, 60, 60, 1000] as const;

export function startPhone(secret: string): void {
  document.title = 'Your table · 6 Ball Monty';
  const page = $('#player');
  const mirror = new Mirror<Match, Input>(stepMatch, { state: readMatch, input: readInput }, MS_PER_TICK);
  let clock = new ClockSync();
  let pings = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gamepad: number | null = null;
  let view: PhoneView | null = null;
  let seat = 0;
  let seq = 0;
  const tell = (msg: FromPhone) => player.tell(msg);

  function ping(): void {
    clearTimeout(timer);
    if (!tell({ k: 'ping', at: performance.now() })) return;
    timer = setTimeout(ping, PING_MS[Math.min(pings++, PING_MS.length - 1)]);
  }

  /** Done here at once, so the piece never waits for the network. */
  function say(act: Act, at: number): void {
    const number = seq++;
    if (!tell({ k: 'act', seq: number, at: clock.ready ? Math.max(0, clock.toRemote(at)) : null, act })) return;
    if (clock.ready && view && view.player !== null) mirror.act(number, `phone-${seat}`, { k: 'act', player: view.player, act }, clock.toRemote(at));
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
    linked: (at) => {
      if (at === null) return;
      // The screen may have been reloaded, and its clock with it.
      seat = at;
      clock = new ClockSync();
      pings = 0;
      mirror.forget();
      ping();
    },
    message: (data) => {
      if (mirror.hear(data, performance.now())) return;
      const msg = readToPhone(data);
      if (msg?.k === 'pong') clock.add(msg.at, msg.now, performance.now());
      else if (msg?.k === 'view') view = msg;
    },
  });

  // ---------- What it says ----------

  let shown = '';
  function show(m: Match, { player, players, names, results }: PhoneView, lost: boolean): void {
    const side = player === null ? undefined : m.sides[player];
    const { title, detail } = lost ? { title: 'Hold on', detail: 'Waiting for the other device' } : m.phase === 'ready' && side ? callFor(m, names)! : phoneCall(m, player, players, names);
    const inLobby = m.phase === 'idle' && player !== null && !lost;
    const key = JSON.stringify([m.phase, player, side?.place, title, detail, inLobby && names, m.phase === 'idle' && results]);
    if (key === shown) return;
    shown = key;
    page.dataset.side = player === null ? '' : String(player + 1);
    page.toggleAttribute('data-playing', m.phase === 'play' && side?.place === null);
    page.toggleAttribute('data-table', m.phase !== 'idle' && m.sides.length > 0);
    $('#pad-title').textContent = title;
    $('#pad-detail').textContent = detail;
    $('#pad-start').hidden = m.phase !== 'idle' || player === null;
    const between = m.phase === 'idle' && !lost ? results : [];
    showResults($<HTMLTableElement>('#pad-results'), between, player);
    page.toggleAttribute('data-results', between.length > 0);
    $('#pad-who').hidden = !inLobby || names.length < 2 || between.length > 0;
    $('#pad-who').replaceChildren(...waiting(names).map((name, p) => h('li', { dataset: { side: String(p + 1) } }, h('strong', {}, name), ...(p === player ? [h('span', {}, 'you')] : []))));
  }

  const heard = new Set<string>();
  function hear(e: MatchEvent, { player, shared }: PhoneView): void {
    if (!shared) play(e);
    const force = e.player === player ? feltBy(e) : 0;
    if (!force) return;
    buzz(force);
    if (gamepad !== null) rumble(pads, gamepad, force);
  }

  // ---------- Drawing it ----------

  const { pads } = player;
  const hall = new HallView($<HTMLCanvasElement>('#own'));
  const mine = () => view?.player ?? 0;
  watchFinger(page, { playing, say, step: () => Math.max(13, hall.ballOn(mine()) / 2), middle: () => hall.middleOf(mine()) });
  const colours = Array.from({ length: MOST }, (_, p) => getComputedStyle(page).getPropertyValue(`--player-${p + 1}`).trim());

  let last = performance.now();
  function frame(): void {
    requestAnimationFrame(frame);
    const now = performance.now();
    const ms = Math.min(100, now - last);
    last = now;
    if (!view || !clock.ready || !mirror.goTo(clock.toRemote(now), now)) return;
    const { state: m, part } = mirror;
    show(m, view, mirror.isLost(now));
    for (const e of m.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e, view);
    }
    if (m.phase === 'idle' || !m.sides.length) return;
    const { player, names } = view;
    hall.draw({
      tables: m.sides.map((side, p): Seen => ({ table: side.table, name: nameOf(m, p, names), colour: side.kind === 'monty' ? hall.look.brass : colours[p]!, kind: side.kind, place: side.place })),
      seed: m.seed, speed: speedAt(m.pace, m.clock), tick: m.tick, part, ms, events: m.events, waiting: m.phase !== 'play', over: m.phase === 'over',
      mine: player !== null && m.sides[player] ? player : null,
    });
  }
  requestAnimationFrame(frame);
}
