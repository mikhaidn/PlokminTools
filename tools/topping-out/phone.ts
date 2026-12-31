/** The phone: a thumb that moves, four buttons to swipe, and the fight itself above them, unless there is a big screen to look at. */
import { ClockSync } from '../../src/motion/clock.ts';
import { rumble } from '../../src/motion/gamepad.ts';
import { Mirror } from '../../src/motion/mirror.ts';
import { startPlayer } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { padOfGamepad, SHAKES } from './devices.ts';
import { stepFight, type Fight } from './fight.ts';
import { HANDS, STICK, type Hand } from './gestures.ts';
import { mountHud, tagsFor } from './hud.ts';
import { readFight, readInput } from './pack.ts';
import { FIGHTER_NAMES, isFighter, MS_PER_TICK, otherFighter, REST, samePad, type Input, type Pad } from './rules.ts';
import { buzz, play } from './sound.ts';
import { phoneCall } from './text.ts';
import { LAYOUTS, nextLayout } from './layouts.ts';
import { chosenLayout, mountThumbs } from './thumbs.ts';
import { SiteView } from './view.ts';
import { readToPhone, type FromPhone, type PhoneView } from './wire.ts';

/** Often at first, to find the screen's clock, and then to keep up with it. */
const PING_MS = [60, 60, 60, 60, 60, 60, 60, 60, 1000] as const;
/** What this phone shows: the fight, or only the buttons. */
const LOOK = 'plokmin:topping-out:look';
/** Whom its owner plays. */
const FIGHTER = 'plokmin:topping-out:fighter';

export function startPad(secret: string): void {
  document.title = 'Controller · Topping Out';
  const page = $('#player');
  const site = new SiteView($<HTMLCanvasElement>('#own-site'));
  const mirror = new Mirror<Fight, Input>(stepFight, { state: readFight, input: readInput }, MS_PER_TICK, (was, now) => site.corrected(was, now));
  let clock = new ClockSync();
  let seq = 0;
  /** What each hand says. A gamepad only has the first. */
  const pads: Pad[] = HANDS.map(() => REST);
  let pings = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The number of the gamepad that was used last, and how it was held. */
  let gamepad: { index: number; pad: Pad } | null = null;
  let view: PhoneView | null = null;
  let seat = 0;
  let wanted = localStorage.getItem(LOOK) !== 'buttons';
  const tell = (msg: Exclude<FromPhone, { k: 'pad' }> | (Pad & { k: 'pad'; seq: number; at: number | null; hand: Hand; near: boolean })) => player.tell(msg);
  /** Goes for the fight on this phone at once. The screen hears of it as fast as it can. */
  function say(hand: Hand, at: number | null): void {
    const [number, pad] = [seq++, pads[hand]!];
    if (!tell({ k: 'pad', seq: number, at, hand, near: page.classList.contains('has-fight'), ...pad })) return;
    if (at !== null && view && view.player !== null) mirror.act(number, `phone-${seat}/${hand}`, { k: 'pad', player: view.player, pad, hand }, at);
  }

  function ping(): void {
    clearTimeout(timer);
    if (!tell({ k: 'ping', at: performance.now() })) return;
    timer = setTimeout(ping, PING_MS[Math.min(pings++, PING_MS.length - 1)]);
  }

  function show(v: PhoneView): void {
    // Changed here or with Grab, it is remembered here.
    if (view && view.player === v.player && view.fighter !== v.fighter) localStorage.setItem(FIGHTER, v.fighter);
    view = v;
    page.toggleAttribute('data-swap', v.swap && v.player !== null);
    $('#pad-fighter').textContent = `Fighter: ${FIGHTER_NAMES[v.fighter].name}`;
    page.dataset.side = v.player === null ? '' : String(v.player + 1);
    page.toggleAttribute('data-playing', v.playing);
    $('#pad-title').textContent = v.title;
    $('#pad-detail').textContent = v.detail;
    $('#pad-start').hidden = v.playing || v.player === null;
    $('#pad-targets').hidden = v.playing || v.player !== 0;
    $('#pad-stage').hidden = v.playing || v.player !== 0;
    $('#pad-stage').textContent = `Stage: ${v.stage}`;
    // Without a big screen there is nothing else to look at.
    $('#pad-look').hidden = !v.shared;
    $('#pad-reset').hidden = !v.playing || !v.practice || v.player !== 0;
    $('#pad-reset').textContent = v.damage === null ? 'Start over' : 'Reset Sandbag';
    $('#pad-damage').textContent = v.playing && v.damage !== null ? `${v.damage}%` : '';
    $('#pad-stocks').replaceChildren(...(v.playing && !v.practice ? Array.from({ length: v.most }, (_, i) => Object.assign(document.createElement('i'), { className: i < v.stocks ? 'is-left' : '' })) : []));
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
      { id: 'look', title: 'Show the fight on this phone, or only the buttons', run: () => {
        wanted = !wanted;
        localStorage.setItem(LOOK, wanted ? 'fight' : 'buttons');
        showLook();
      } },
      { id: 'fighter', title: 'Play somebody else', enabled: () => view?.swap ?? false, run: () => {
        if (view) tell({ k: 'fighter', kind: otherFighter(view.fighter) });
      } },
      { id: 'layout', title: 'Lay the buttons out another way', run: () => {
        thumbs.use(nextLayout(chosenLayout()));
        showLayout();
      } },
      { id: 'reset', title: 'Put the Sandbag back, or start target test over', run: () => void tell({ k: 'reset' }) },
    ],
    linked: (at) => {
      page.toggleAttribute('data-taps', false);
      if (at === null) return;
      seat = at;
      mirror.forget();
      // The screen may have been reloaded, and its clock with it.
      clock = new ClockSync();
      pings = 0;
      ping();
      const fighter = localStorage.getItem(FIGHTER);
      if (isFighter(fighter)) tell({ k: 'fighter', kind: fighter });
      for (const hand of HANDS) say(hand, null);
    },
    message: (data) => {
      if (mirror.hear(data, performance.now())) return;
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

  const thumbs = mountThumbs($('#pad-thumbs'), (hand, next, at) => {
    pads[hand] = next;
    say(hand, there(at));
  });

  // ---------- The fight itself ----------

  const hud = mountHud($('#own-cards'), $('#own-call'), $('#pad-thumbs'));
  const heard = new Set<string>();
  const showLook = () => ($('#pad-look').textContent = wanted ? 'Buttons only' : 'Show the fight');
  let shown = '';
  let last = performance.now();
  function frame(): void {
    requestAnimationFrame(frame);
    const now = performance.now();
    const ms = Math.min(100, now - last);
    last = now;
    const on = view !== null && (wanted || !view.shared) && view.playing && clock.ready && mirror.goTo(clock.toRemote(now), now) && mirror.state.phase !== 'idle';
    page.classList.toggle('has-fight', on);
    if (!on || !view) return;
    const { state: s, before, part } = mirror;
    const call = mirror.isLost(now) ? { title: 'Hold on', detail: 'Waiting for the other device' } : phoneCall(s, view);
    const key = JSON.stringify([s.phase, call, view.names, s.run?.left, s.fighters.map((f) => [f.kind, f.stocks, f.damage])]);
    if (key !== shown) hud.show(s, view.names, call);
    shown = key;
    hud.frame(s, site);
    site.draw({ from: before, to: s, part, ms, tags: tagsFor(s, view.names), boxes: false });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      site.happened(e);
      if (!view.shared) play(e);
    }
  }
  const showLayout = () => ($('#pad-layout').textContent = `Layout: ${LAYOUTS[chosenLayout()].name}`);
  showLook();
  showLayout();
  requestAnimationFrame(frame);

  $('#pad-taps').addEventListener('pointerdown', (e) => {
    const at = there(e.timeStamp);
    if (at !== null) tell({ k: 'tap', at });
  });
}
