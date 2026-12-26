/** The big screen: runs the play, draws it, and listens to phones, keys, gamepads and thumbs. */
import { delayCheck } from '../../src/motion/delay-check.ts';
import { screenDelay } from '../../src/motion/delay.ts';
import { ownPads, rumble } from '../../src/motion/gamepad.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { comFencer } from './com.ts';
import { deviceOfKey, foilPad, GAMEPAD_START, KEY_DEVICES, padOfGamepad, padOfKeys, Players, SHAKES, type Device } from './devices.ts';
import { TUNE } from './music.ts';
import { initialPlay, lastSet, stepPlay, type Play } from './play.ts';
import { HANDS, LENGTHS, LEVELS, MS_PER_TICK, other, PLAYERS, REST, samePad, type Hand, type Input, type Pad, type Player, type PlayEvent } from './rules.ts';
import { buzz, play } from './sound.ts';
import { callFor, deviceName, nameOf, panelFor, readSettings, viewFor, type Names } from './text.ts';
import { mountThumbs } from './thumbs.ts';
import { drawTrack } from './track.ts';
import { StageView } from './view.ts';
import { readFromPhone, type Feeling, type ToPhone } from './wire.ts';

const SETTINGS_KEY = 'plokmin:exit-pursued';
/** Half a second of history: a press can be this late and still count from when it was made. */
const WINDOW = 30;
/** After a pause longer than this the play goes on where it was instead of catching up. */
const MAX_CATCH_UP = 20;
/** More than this would show moves that are already half over. */
const MOST_ALLOWED = 120;

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));

  // ---------- Simulation and clock ----------

  const sim = new Rollback<Play, Input>({ ...initialPlay(), tick: Date.now() % 1e6 }, stepPlay, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });
  const idle = () => sim.state.phase === 'idle';

  const players = new Players();
  const last = new Map<string, { pad: Pad; tick: number; seq: number }>();
  let simulatedLag = 0;
  let lastPress = '';

  /** `device`, or one `hand` on it, looks like this since `time`, on this page's clock. That may be well in the past. */
  function hold(device: Device, pad: Pad, time: number, hand: Hand = 0): void {
    const source = `${device}/${hand}`;
    const arrive = () => {
      const player = players.of(device);
      const before = last.get(source) ?? { pad: REST, tick: 0, seq: 0 };
      if (player === null || samePad(before.pad, pad)) return;
      const wanted = Math.floor(tickAt(time - Math.min(MOST_ALLOWED, screenDelay())));
      // Letting go never comes before pressing, even if the two clocks are put right in between.
      const tick = Math.max(sim.oldest, before.tick, Math.min(sim.tick, wanted));
      last.set(source, { pad, tick, seq: before.seq + 1 });
      const [was, replayed] = [sim.state, sim.replayed];
      sim.add({ tick, source, seq: before.seq, data: { k: 'pad', player, pad, hand } });
      view.corrected(was, sim.state);
      if (device.startsWith('phone')) lastPress = `a press arrived ${Math.round(performance.now() - time)} ms after it was made, replayed ${sim.replayed - replayed} ticks`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Who plays ----------

  const seatOf = (device: Device | null): Seat | null => (device?.startsWith('phone-') ? Number(device.slice(6)) : null);
  const names = (): Names => {
    const name = (p: Player) => {
      const seat = seatOf(players.who[p]);
      return seat === null ? null : phones.nameOf(seat);
    };
    return [name(0), name(1)];
  };

  function join(device: Device): void {
    if (players.of(device) !== null) return;
    const player = players.join(device);
    if (player === null) return;
    for (const hand of HANDS) last.delete(`${device}/${hand}`);
    // Somebody real at last: the understudy can go.
    if (!idle() && players.count > 1 && sim.state.fencers.some((f) => f.kind === 'understudy')) begin();
    showPlayers();
  }

  function leave(device: Device): void {
    players.leave(device);
    // Whoever is left is player 1.
    if (!players.who[0]) players.who.reverse();
    showPlayers();
  }

  function begin(count = players.count): void {
    if (!players.count) players.join(handheld ? 'touch' : 'keys');
    now({ k: 'start', kinds: ['person', count > 1 ? 'person' : 'understudy'], length: settings.length, level: settings.level });
    showPlayers();
  }

  // ---------- Phones ----------

  let hearTap: ((seat: Seat, at: number) => void) | null = null;
  const tell = (seat: Seat, msg: ToPhone) => phones.tell(seat, msg);
  const phoneState = $('#phone-state');
  const phones = new Phones({
    storageKey: 'plokmin:exit-pursued:room',
    hash: 'foil',
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      join(`phone-${seat}`);
      if (hearTap) tell(seat, { k: 'taps', on: true });
      sent.delete(seat);
      showPlayers();
    },
    left: (seat) => {
      const device: Device = `phone-${seat}`;
      for (const hand of HANDS) hold(device, REST, performance.now(), hand);
      if (idle()) leave(device);
      else if (players.of(device) !== null) toast(phones.dropText(seat));
      showPlayers();
    },
    game: (seat, data) => {
      const msg = readFromPhone(data);
      if (msg?.k === 'ping') tell(seat, { k: 'pong', at: msg.at, now: performance.now() });
      else if (msg?.k === 'pad') hold(`phone-${seat}`, msg.pad, Math.min(performance.now(), msg.at ?? Infinity), msg.hand);
      else if (msg?.k === 'tap') hearTap?.(seat, msg.at);
      else if (msg?.k === 'start' && players.of(`phone-${seat}`) !== null) void palette.exec('start');
    },
    pad: foilPad,
    com: comFencer(() => ({ play: sim.state, playerOf: (seat) => players.of(`phone-${seat}`) })),
    ownPads: true,
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: async (count, { length = String(settings.length), level = settings.level }) => {
      await palette.exec(`length ${length}`);
      await palette.exec(`level ${level}`);
      begin(count);
    },
    action: (id) => id === 'delay' && void palette.exec('check-delay'),
  });
  const delay = delayCheck({
    get taken() {
      return phones.taken;
    },
    hearTaps: (hear) => {
      hearTap = hear;
      phones.hush(hear !== null);
      for (const seat of phones.taken) tell(seat, { k: 'taps', on: hear !== null });
    },
  });

  const sent = new Map<Seat, string>();
  function tellPhones(s: Play): void {
    for (const seat of phones.taken) {
      const msg = viewFor(s, players.of(`phone-${seat}`), players.count, names());
      const key = JSON.stringify(msg);
      if (sent.get(seat) === key) continue;
      sent.set(seat, key);
      tell(seat, msg);
    }
  }

  // ---------- Commands ----------

  function choice<K extends keyof typeof settings>(id: K, title: string, values: readonly (typeof settings)[K][]) {
    return {
      id,
      title,
      args: `<${values.join(' | ')}>`,
      enabled: idle,
      run: (a: string) => {
        const value = values.find((v) => String(v) === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${values.join(', ')}`);
        settings[id] = value;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        showSettings();
      },
    };
  }
  const palette = installPalette(
    [
      { id: 'start', title: 'Curtain up: against each other, or the understudy', enabled: idle, run: () => {
        unlockSound();
        begin();
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      choice('length', 'How many sets there are between the exits', LENGTHS),
      choice('level', 'How good the understudy is', LEVELS),
      { id: 'leave', title: 'Take a player out', args: '<1 | 2>', enabled: idle, run: (a) => {
        const device = players.who[Number(a) - 1];
        if (!device) throw new Error('Nobody has that place');
        if (device.startsWith('phone')) throw new Error('Close the page on that phone instead');
        leave(device);
      } },
      ...delay.commands,
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 400) throw new Error('Give a number of milliseconds from 0 to 400');
        simulatedLag = n;
        return `Presses now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a sword', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  function showSettings(): void {
    $<HTMLSelectElement>('#length').value = String(settings.length);
    $<HTMLSelectElement>('#level').value = settings.level;
  }

  // ---------- Keys, gamepads and thumbs ----------

  const down = new Set<string>();
  const holdKeys = (time: number) => KEY_DEVICES.forEach((d) => hold(d, padOfKeys(d, down), time));
  window.addEventListener('keydown', (e) => {
    const device = deviceOfKey(e.code);
    const target = e.target as Element;
    if (!device || e.metaKey || e.ctrlKey || e.altKey || delay.checking || target.closest('dialog, input, select, textarea')) return;
    // Between plays, Space and the arrows still work the page.
    if (idle() && target.closest('button, a')) return;
    e.preventDefault();
    if (e.repeat) return;
    unlockSound();
    join(device);
    down.add(e.code);
    holdKeys(e.timeStamp);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code) && holdKeys(e.timeStamp));
  window.addEventListener('blur', () => {
    down.clear();
    holdKeys(performance.now());
  });

  const startHeld = new Set<number>();
  /** Browsers don't say when a gamepad changes, so it is looked at every frame. */
  function lookAtGamepads(time: number): void {
    // In the lobby they come in as if they were phones.
    for (const g of phones.inLobby ? [] : ownPads()) {
      if (!g) continue;
      const device: Device = `pad-${g.index}`;
      const pad = padOfGamepad(g);
      const starts = g.buttons[GAMEPAD_START]?.pressed ?? false;
      if (pad.b || starts) join(device);
      hold(device, pad, time);
      if (starts && !startHeld.has(g.index) && idle()) void palette.exec('start');
      if (starts) startHeld.add(g.index);
      else startHeld.delete(g.index);
    }
  }
  window.addEventListener('gamepaddisconnected', (e) => {
    const device: Device = `pad-${e.gamepad.index}`;
    hold(device, REST, performance.now());
    if (idle()) leave(device);
  });

  const thumbsBox = $('#thumbs');
  const thumbs = mountThumbs(thumbsBox, (hand, pad, at) => hold('touch', pad, at, hand));

  // ---------- Words ----------

  function showPlayers(): void {
    const n = phones.taken.length;
    phoneState.textContent = ['No phone yet', 'Phone connected', 'Two phones connected'][n]!;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = handheld && !n ? 'You can play right here. Another phone can scan this to join.' : (['Scan this with your phone. It becomes your sword.', 'One phone is in. A second player scans the same code.', 'Both phones are in.'][n] ?? '');
    $('#who').replaceChildren(
      ...PLAYERS.map((p) => {
        const device = players.who[p];
        const label = device ? (names()[p] ?? `Player ${p + 1}`) : p ? 'Understudy' : 'You';
        const with_ = device ? deviceName(device) : p ? 'until somebody joins' : handheld ? 'press Rehearse' : 'press any key, or join with a phone';
        const kick = device && !device.startsWith('phone') ? [h('button', { type: 'button', className: 'btn btn-ghost btn-sm', dataset: { cmd: `leave ${p + 1}` }, ariaLabel: `Take out ${label}` }, '✕')] : [];
        return h('li', { dataset: { player: String(p + 1) } }, h('strong', {}, label), h('span', { className: 'muted text-sm' }, with_), ...kick);
      }),
    );
    $('#level-field').hidden = players.count > 1;
    shown = '';
  }

  let shown = '';
  function showPlay(s: Play): void {
    const who = names();
    const call = callFor(s, who);
    const mine = players.of('touch');
    const holds = mine === null ? null : s.fencers[mine];
    const key = JSON.stringify([s.phase, s.set, s.lead, s.length, s.winner, call, who, holds && [holds.guard, holds.armed]]);
    if (key === shown) return;
    const phase = stage.dataset.phase;
    shown = key;
    const playing = s.phase !== 'idle';
    const winner = s.winner === null ? null : seatOf(players.who[s.winner]);
    phones.report(playing, winner === null ? [] : [winner]);
    stage.dataset.phase = s.phase;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    drawTrack($('#track'), playing ? { set: s.set, last: lastSet(s), lead: s.lead } : null, [nameOf(s, 0, who), nameOf(s, 1, who)]);
    const touching = playing && holds !== null;
    if (thumbsBox.hidden === touching) {
      thumbsBox.hidden = !touching;
      if (!touching) thumbs.release();
    }
    if (holds) thumbs.show(holds.guard, holds.armed || holds.act === 'touched' || holds.act === 'away');
    const box = $('#call');
    box.hidden = !call;
    if (call) {
      $('#call-title').textContent = call.title;
      $('#call-detail').textContent = call.detail;
    }
    if (!playing) {
      if (phase !== 'idle') tidyUp();
      const panel = panelFor(s, players.count, who);
      $('#panel-title').textContent = panel.title;
      $('#panel-text').textContent = panel.text;
      $('#start').firstChild!.textContent = `${panel.start} `;
    }
  }
  /** After a play, places of phones that never came back are free again. */
  function tidyUp(): void {
    for (const device of [...players.who]) {
      const seat = seatOf(device);
      if (seat !== null && !phones.taken.includes(seat)) leave(device!);
    }
  }

  // ---------- Frame loop ----------

  const view = new StageView($<HTMLCanvasElement>('#scene'));
  const heard = new Set<string>();
  let lastFrame = performance.now();

  function feel(p: Player, what: Feeling): void {
    const device = players.who[p];
    const seat = seatOf(device);
    if (seat !== null) tell(seat, { k: 'feel', what });
    else if (device === 'touch') buzz(what);
    else if (device?.startsWith('pad-')) rumble(ownPads, Number(device.slice(4)), SHAKES[what]);
  }
  function hear(e: PlayEvent): void {
    play(e);
    view.happened(e);
    if (e.kind === 'touch') {
      feel(e.player, 'touched');
      feel(other(e.player), 'hit');
    } else if (e.kind === 'beat' || e.kind === 'knock') {
      feel(e.player, 'hit');
      feel(other(e.player), 'touched');
    } else if (e.kind === 'clash' && e.power > 0.4) for (const p of PLAYERS) feel(p, 'clash');
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    requestAnimationFrame(frame);
    if (phones.paused || delay.checking) return;
    // The simulation is a tick ahead and drawn on its way there, so a press shows on the next frame.
    let behind = Math.floor(tickAt(time)) + 1 - sim.tick;
    if (behind > MAX_CATCH_UP) {
      origin += (behind - 1) * MS_PER_TICK;
      behind = 1;
    }
    sim.advance(Math.max(0, behind));
    lookAtGamepads(time);

    const s = sim.state;
    const at = tickAt(time);
    view.floor = !thumbsBox.hidden && innerHeight > innerWidth ? thumbsBox.clientHeight : 0;
    view.draw({ from: sim.at(sim.tick - 1) ?? s, to: s, part: Math.min(1, Math.max(0, at - Math.floor(at))), ms: Math.min(100, elapsed) });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    showPlay(s);
    tellPhones(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${sim.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', screenDelay() ? `${screenDelay()} ms screen delay` : '', lastPress].filter(Boolean).join('\n');
  }

  showSettings();
  showPlayers();
  requestAnimationFrame(frame);
}
