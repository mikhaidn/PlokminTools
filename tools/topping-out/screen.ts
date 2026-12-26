/** The big screen: runs the fight, draws it, and listens to phones, keys, gamepads and thumbs. */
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
import { comRigger } from './com.ts';
import { deviceOfKey, GAMEPAD_START, KEY_DEVICES, padOfGamepad, padOfKeys, Players, riggerPad, seatOf, SHAKES, type Device } from './devices.ts';
import { initialFight, OVER, stepFight, type Fight } from './fight.ts';
import { HANDS, type Hand } from './gestures.ts';
import { bit, MOST, MS_PER_TICK, REST, samePad, STOCKS, type FightEvent, type Input, type Kind, type Pad, type Player } from './rules.ts';
import { TUNE } from './music.ts';
import { buzz, play } from './sound.ts';
import { callFor, deviceName, lasted, nameOf, panelFor, viewFor, type Names } from './text.ts';
import { clockText, howMany } from './targets.ts';
import { choiceName, CHOICES, isChoice, mountStages, nextChoice, stageFor, type Choice } from './stages.ts';
import { mountThumbs } from './thumbs.ts';
import type { StageId } from './site.ts';
import { SiteView } from './view.ts';
import { readFromPhone, type ToPhone } from './wire.ts';

/** Half a second of history: a press can be this late and still count from when it was made. */
const WINDOW = 30;
const BEST = 'plokmin:topping-out:targets';
const STAGE = 'plokmin:topping-out:stage';
/** After a pause longer than this the fight goes on where it was instead of catching up. */
const MAX_CATCH_UP = 20;
/** A keyboard nobody has touched for this long has been left, so a phone can have its place. */
const LEFT_MS = 20_000;
/** More than this would show moves that are already half over. */
const MOST_ALLOWED = 120;

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');

  // ---------- Simulation and clock ----------

  const sim = new Rollback<Fight, Input>(initialFight(), stepFight, WINDOW);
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

  const names = (): Names =>
    players.who.map((device) => {
      const seat = seatOf(device);
      return seat === null ? null : phones.nameOf(seat);
    });
  /** When each was last touched. */
  const touched = new Map<Device, number>();

  function join(device: Device): void {
    if (players.of(device) !== null) return;
    if (players.join(device, (d) => performance.now() - (touched.get(d) ?? 0) > LEFT_MS) === null) return;
    for (const hand of HANDS) last.delete(`${device}/${hand}`);
    touched.set(device, performance.now());
    // Somebody to fight at last: the Sandbag can go.
    if (!idle() && sim.state.practice && !sim.state.run && players.count > 1) start();
    showPlayers();
  }

  function leave(device: Device): void {
    players.leave(device);
    showPlayers();
  }

  const stored = localStorage.getItem(STAGE);
  let choice: Choice = isChoice(stored) ? stored : 'slab';
  function choose(c: Choice): void {
    choice = c;
    localStorage.setItem(STAGE, c);
    showChoice(c);
    if (c !== 'any') now({ k: 'stage', stage: c });
  }
  const showChoice = mountStages($('#stages'), choose);

  function begin(kinds: readonly Kind[], stage: StageId, stocks?: number): void {
    if (phones.inLobby) players.bySeat();
    if (!players.count) players.join(handheld ? 'touch' : 'keys');
    now({ k: 'start', kinds, stage, ...(stocks && { stocks }) });
    showPlayers();
  }
  const start = (count = players.count, on = choice, stocks?: number) => begin(count > 1 ? Array.from({ length: Math.min(count, MOST) }, (): Kind => 'rigger') : ['rigger', 'sandbag'], stageFor(on), stocks);

  // ---------- Target test ----------

  /** The targets hang around the smallest Slab. */
  const startTargets = () => begin(['rigger', 'nobody'], 'slab');
  /** The best time in ticks, or null before the first. */
  let best: number | null = Number(localStorage.getItem(BEST)) || null;
  function keepTime(s: Fight): void {
    // Once it is too long ago for a late press to change it.
    if (s.phase !== 'over' || !s.run || s.clock > OVER - WINDOW || (best !== null && s.run.ticks >= best)) return;
    best = s.run.ticks;
    localStorage.setItem(BEST, String(best));
  }

  // ---------- Phones ----------

  let hearTap: ((seat: Seat, at: number) => void) | null = null;
  const tell = (seat: Seat, msg: ToPhone) => phones.tell(seat, msg);
  const phoneState = $('#phone-state');
  const phones = new Phones({
    storageKey: 'plokmin:topping-out:room',
    seats: MOST,
    hash: 'pad',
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
      else if (msg?.k === 'stage') idle() && players.of(`phone-${seat}`) === 0 && choose(nextChoice(choice));
      else if ((msg?.k === 'start' || msg?.k === 'reset' || msg?.k === 'targets') && players.of(`phone-${seat}`) !== null) void palette.exec(msg.k);
    },
    pad: riggerPad,
    com: comRigger(() => ({ fight: sim.state, playerOf: (seat) => players.of(`phone-${seat}`) })),
    ownPads: true,
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: (count, { stage, mode, stocks }) => (count < 2 && mode === 'targets' ? startTargets() : start(count, isChoice(stage) ? stage : 'slab', stocks === '1' ? 1 : STOCKS)),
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
  function tellPhones(s: Fight): void {
    for (const seat of phones.taken) {
      const msg = viewFor(s, players.of(`phone-${seat}`), players.count, names(), choiceName(choice));
      const key = JSON.stringify(msg);
      if (sent.get(seat) === key) continue;
      sent.set(seat, key);
      tell(seat, msg);
    }
  }

  // ---------- Commands ----------

  const palette = installPalette(
    [
      { id: 'start', title: 'Start: a fight for everybody who is in, or practice with the Sandbag', enabled: idle, run: () => {
        unlockSound();
        start();
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'targets', title: 'Target test: break them all against the clock', enabled: idle, run: () => {
        unlockSound();
        startTargets();
      } },
      { id: 'stage', title: 'Choose the stage', args: `<${CHOICES.join(' | ')}>`, enabled: idle, run: (a) => {
        const c = a.trim().toLowerCase();
        if (!isChoice(c)) throw new Error(`Choose one of ${CHOICES.join(', ')}`);
        choose(c);
        return `Stage: ${choiceName(c)}`;
      } },
      { id: 'reset', title: 'Put the Sandbag back, or start target test over', enabled: () => !idle() && sim.state.practice, run: () => void now({ k: 'reset' }) },
      { id: 'leave', title: 'Take a player out', args: '<1 to 8>', enabled: idle, run: (a) => {
        const device = players.who[Number(a) - 1];
        if (!device) throw new Error('Nobody has that place');
        if (device.startsWith('phone')) throw new Error('Close the page on that phone instead');
        leave(device);
      } },
      ...delay.commands,
      { id: 'boxes', title: 'Show or hide where hits land', run: () => void (boxes = !boxes) },
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 400) throw new Error('Give a number of milliseconds from 0 to 400');
        simulatedLag = n;
        return `Presses now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a controller', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'r', run: 'reset', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
        { key: 't', run: 'targets', when: 'idle' },
      ],
    },
  );

  // ---------- Keys, gamepads and thumbs ----------

  const down = new Set<string>();
  const holdKeys = (time: number) => KEY_DEVICES.forEach((d) => hold(d, padOfKeys(d, down), time));
  window.addEventListener('keydown', (e) => {
    const device = deviceOfKey(e.code);
    const target = e.target as Element;
    // The lobby decides who plays.
    if (!device || phones.inLobby || e.metaKey || e.ctrlKey || e.altKey || delay.checking || target.closest('dialog, input, select, textarea')) return;
    // Between fights, Space and the arrows still work the page.
    if (idle() && target.closest('button, a')) return;
    e.preventDefault();
    if (e.repeat) return;
    unlockSound();
    // Among phones, a key somebody leant on is nobody. One that hits is.
    if (phones.taken.length < 2 || padOfKeys(device, new Set([e.code])).b & ~bit('jump')) join(device);
    touched.set(device, e.timeStamp);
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
      const begin = g.buttons[GAMEPAD_START]?.pressed ?? false;
      if (pad.b || begin) join(device);
      hold(device, pad, time);
      if (begin && !startHeld.has(g.index) && idle()) void palette.exec('start');
      if (begin) startHeld.add(g.index);
      else startHeld.delete(g.index);
    }
  }
  window.addEventListener('gamepaddisconnected', (e) => {
    const device: Device = `pad-${e.gamepad.index}`;
    hold(device, REST, performance.now());
    if (idle()) leave(device);
  });

  const thumbsBox = $('#thumbs');
  const thumbs = mountThumbs(thumbsBox, (hand, pad, at) => {
    touched.set('touch', at);
    hold('touch', pad, at, hand);
  });

  // ---------- Words and numbers ----------

  /** A phone or tablet by itself: the fight and the thumbs share its screen. */
  const here = () => handheld && !phones.taken.length;
  const tips = $('.tips');

  function showPlayers(): void {
    const n = phones.taken.length;
    stage.toggleAttribute('data-here', here());
    phoneState.hidden = here();
    // How the thumbs work comes before the code when they are what you play with.
    if (here()) $('.starts').after(tips);
    else $('.pair').append(tips);
    phoneState.textContent = ['No phone yet', 'Phone connected'][n] ?? `${n} phones connected`;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = here() ? 'To play against somebody, let another phone scan this.' : (['Scan this with your phone. It becomes the controller.', 'One phone is in. Everybody else scans the same code.'][n] ?? (n < MOST ? `${n} phones are in. There is room for ${MOST}.` : 'All eight phones are in.'));
    $('#who').replaceChildren(
      ...Array.from({ length: Math.max(2, players.count) }, (_, p) => {
        const device = players.who[p];
        const label = device ? (names()[p] ?? `Player ${p + 1}`) : p ? 'Sandbag' : 'You';
        const with_ = device ? deviceName(device) : p ? 'until somebody joins' : handheld ? 'press Practise' : 'press any key, or join with a phone';
        const kick = device && !device.startsWith('phone') ? [h('button', { type: 'button', className: 'btn btn-ghost btn-sm', dataset: { cmd: `leave ${p + 1}` }, ariaLabel: `Take out ${label}` }, '✕')] : [];
        return h('li', { dataset: { player: String(p + 1) } }, h('strong', {}, label), h('span', { className: 'muted text-sm' }, with_), ...kick);
      }),
    );
    shown = '';
  }

  const cardsBox = $('#cards');
  const cards = Array.from({ length: MOST }, (_, p) => {
    const damage = h('strong', { className: 'damage' });
    const name = h('span', { className: 'name' });
    const stocks = h('span', { className: 'stocks' });
    const card = h('div', { className: 'card', dataset: { player: String(p + 1) }, hidden: true }, h('div', { className: 'card-top' }, name, stocks), damage);
    cardsBox.append(card);
    return { card, damage, name, stocks };
  });

  let shown = '';
  function showFight(s: Fight): void {
    const who = names();
    // The lobby hides the panel, so the time of a run stays up until the next one.
    const done = phones.inLobby && s.phase === 'idle' && s.run?.left === 0;
    const call = callFor(done ? { ...s, phase: 'over' } : s, who, best);
    const key = JSON.stringify([s.phase, s.practice, s.winner, call, who, s.run?.left, best, s.fighters.map((f) => [f.kind, f.stocks, f.damage])]);
    if (key === shown) return;
    const phase = stage.dataset.phase;
    shown = key;
    const playing = s.phase !== 'idle';
    const winner = s.winner === null ? null : seatOf(players.who[s.winner]);
    const scores: number[] = [];
    s.fighters.forEach((f, p) => {
      const seat = seatOf(players.who[p]);
      if (seat !== null) scores[seat] = s.practice ? 0 : lasted(f);
    });
    phones.report(playing, winner === null ? [] : [winner], scores);
    stage.dataset.phase = s.phase;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    $('#reset').hidden = !playing || !s.practice;
    $('#reset').firstChild!.textContent = s.run ? 'Start over ' : 'Reset ';
    cardsBox.hidden = !playing;
    const touching = playing && players.of('touch') !== null;
    if (thumbsBox.hidden === touching) {
      thumbsBox.hidden = !touching;
      if (!touching) thumbs.release();
    }
    const box = $('#call');
    box.hidden = !call;
    if (call) {
      $('#call-title').textContent = call.title;
      $('#call-detail').textContent = call.detail;
    }
    cardsBox.toggleAttribute('data-crowd', s.fighters.length > 2);
    cards.forEach(({ card, damage, name, stocks }, p) => {
      const f = s.fighters[p];
      card.hidden = !f || f.kind === 'nobody';
      if (!f) return;
      card.classList.toggle('is-out', !s.practice && f.stocks <= 0);
      if (s.run) {
        // The card shows the clock instead: see showClock.
        name.textContent = nameOf(s, p, who);
        damage.style.setProperty('--hurt', '0');
        stocks.replaceChildren(`${howMany(s.run)} left`);
        return;
      }
      name.textContent = nameOf(s, p, who);
      const text = `${Math.round(f.damage)}%`;
      if (damage.textContent !== text) {
        damage.textContent = text;
        if (f.damage) damage.animate([{ transform: 'translateY(-6px) scale(1.14)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
      }
      damage.style.setProperty('--hurt', String(Math.min(1, f.damage / 130)));
      stocks.replaceChildren(...(s.practice ? [] : Array.from({ length: s.stocks }, (_, i) => h('i', { className: i < f.stocks ? 'is-left' : '' }))));
      stocks.ariaLabel = s.practice ? '' : `${f.stocks} left`;
    });
    if (!playing) {
      if (phase !== 'idle') tidyUp();
      const panel = panelFor(s, players.count, who, best, here());
      $('#panel-title').textContent = panel.title;
      $('#panel-text').textContent = panel.text;
      $('#best').hidden = best === null || s.run?.left === 0;
      if (best !== null) $('#best').textContent = `Best target test: ${clockText(best)}`;
      $('#start').firstChild!.textContent = `${panel.start} `;
    }
  }
  /** It changes every frame, unlike everything else. */
  function showClock({ run }: Fight): void {
    if (run && !cardsBox.hidden) cards[0]!.damage.textContent = clockText(run.ticks);
  }
  /** After a fight, places of phones that never came back are free again. */
  function tidyUp(): void {
    for (const device of [...players.who]) {
      const seat = seatOf(device);
      if (seat !== null && !phones.taken.includes(seat)) leave(device);
    }
  }

  // ---------- Frame loop ----------

  const view = new SiteView($<HTMLCanvasElement>('#site'));
  const heard = new Set<string>();
  let boxes = false;
  let lastFrame = performance.now();

  function hear(e: FightEvent): void {
    play(e);
    view.happened(e);
    const feel = (p: Player, what: 'hit' | 'struck' | 'out') => {
      const seat = seatOf(players.who[p]);
      if (seat !== null) tell(seat, { k: 'feel', what, force: Math.min(1, e.power) });
      else if (players.who[p] === 'touch') buzz(what, e.power);
      else if (players.who[p]?.startsWith('pad-')) rumble(ownPads, Number(players.who[p]!.slice(4)), SHAKES[what] * (0.4 + 0.6 * Math.min(1, e.power)));
    };
    if (e.kind === 'hit') {
      feel(e.player, 'hit');
      if (e.whom !== undefined) feel(e.whom, 'struck');
    }
    if (e.kind === 'out') feel(e.player, 'out');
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
    const upright = innerHeight > innerWidth;
    const crowd = s.phase !== 'idle' && s.fighters.length > 2;
    const called = names();
    // The cards of a crowd cover the whole bottom of the picture.
    const under = crowd && cardsBox.offsetTop > stage.clientHeight / 2 ? stage.clientHeight - cardsBox.offsetTop : 0;
    view.floor = !thumbsBox.hidden && upright ? thumbsBox.clientHeight : under;
    view.room = s.run ? 1.35 : !thumbsBox.hidden && !upright ? 1.3 : 1;
    view.draw({ from: sim.at(sim.tick - 1) ?? s, to: s, part: Math.min(1, Math.max(0, at - Math.floor(at))), ms: Math.min(100, elapsed), tags: crowd ? s.fighters.map((_, p) => called[p] ?? `P${p + 1}`) : [], boxes });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    keepTime(s);
    showFight(s);
    showClock(s);
    tellPhones(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', screenDelay() ? `${screenDelay()} ms screen delay` : '', lastPress].filter(Boolean).join('\n');
  }

  choose(choice);
  showPlayers();
  requestAnimationFrame(frame);
}
