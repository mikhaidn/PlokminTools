/** The big screen: runs the fight, draws it, and listens to phones, keys, gamepads and thumbs. */
import { Cast } from '../../src/motion/cast.ts';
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
import { mountHud, tagsFor } from './hud.ts';
import { bit, FIGHTER_NAMES, FIGHTERS, isFighter, MOST, MS_PER_TICK, otherFighter, REST, samePad, STOCKS, type FightEvent, type FighterKind, type Input, type Kind, type Pad, type Player } from './rules.ts';
import { TUNE } from './music.ts';
import { packFight } from './pack.ts';
import { buzz, play } from './sound.ts';
import { callFor, deviceName, lasted, panelFor, viewFor, type Names } from './text.ts';
import { clockText } from './targets.ts';
import { choiceName, CHOICES, isChoice, mountStages, nextChoice, stageFor, type Choice } from './stages.ts';
import { isLayout, LAYOUT_IDS, LAYOUTS } from './layouts.ts';
import { mountFighters, mountLayouts } from './pickers.ts';
import { chosenLayout, mountThumbs } from './thumbs.ts';
import type { StageId } from './site.ts';
import { SiteView } from './view.ts';
import { readFromPhone, type Said } from './wire.ts';

/** Half a second of history: a press can be this late and still count from when it was made. */
const WINDOW = 30;
const BEST = 'plokmin:topping-out:targets';
const STAGE = 'plokmin:topping-out:stage';
const FIGHTER = 'plokmin:topping-out:fighter';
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
  /** The phones run the fight too, so they hear of everything that goes into it. */
  const cast = new Cast(sim, packFight, (seat, data, delivery) => tell(seat, data, delivery));
  const now = (data: Input) => cast.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });
  const idle = () => sim.state.phase === 'idle';

  const players = new Players();
  const last = new Map<string, { pad: Pad; tick: number; seq: number }>();
  let simulatedLag = 0;
  let lastPress = '';

  /**
   * `device`, or one `hand` on it, looks like this since `time`, on this page's clock. That may be
   * well in the past. A phone has a `number` of its own for it, and may be `near`: see wire.ts.
   */
  function hold(device: Device, pad: Pad, time: number, hand: Hand = 0, number = -1, near = false): void {
    const source = `${device}/${hand}`;
    const arrive = () => {
      const seat = seatOf(device);
      if (seat !== null) cast.heard(seat, number);
      const player = players.of(device);
      const before = last.get(source) ?? { pad: REST, tick: 0, seq: 0 };
      if (player === null || samePad(before.pad, pad)) return;
      const wanted = Math.floor(tickAt(time - (near ? 0 : Math.min(MOST_ALLOWED, screenDelay()))));
      // Letting go never comes before pressing, even if the two clocks are put right in between.
      const tick = Math.max(sim.oldest, before.tick, Math.min(sim.tick, wanted));
      last.set(source, { pad, tick, seq: before.seq + 1 });
      const [was, replayed] = [sim.state, sim.replayed];
      cast.add({ tick, source, seq: before.seq, data: { k: 'pad', player, pad, hand } });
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
    // Whoever takes a gamepad or a key before touching anything is the one this screen was waiting for.
    if (seatOf(device) === null && !touched.has('touch')) players.swap('touch', device);
    if (players.join(device, (d) => performance.now() - (touched.get(d) ?? 0) > LEFT_MS) === null) return;
    for (const hand of HANDS) last.delete(`${device}/${hand}`);
    touched.set(device, performance.now());
    const player = players.of(device)!;
    if (idle()) now({ k: 'fighter', player, kind: fighterOf(device) });
    // Somebody to fight at last: the Sandbag can go.
    if (!idle() && sim.state.practice && !sim.state.run && players.count > 1) start();
    showPlayers();
  }

  function leave(device: Device): void {
    players.leave(device);
    // Whoever has this seat next is somebody else.
    fighters.delete(device);
    showPlayers();
  }

  /** Whom each of them plays. A phone remembers that itself, and this screen remembers it for the rest. */
  const fighters = new Map<Device, FighterKind>();
  const memoryOf = (device: Device) => (device === 'touch' || device === 'keys' ? FIGHTER : `${FIGHTER}:${device}`);
  function fighterOf(device: Device): FighterKind {
    const known = fighters.get(device);
    if (known) return known;
    const stored = seatOf(device) === null ? localStorage.getItem(memoryOf(device)) : null;
    const kind = isFighter(stored) ? stored : 'rigger';
    // Looked up once: a phone's page in the same browser keeps its own under the same name.
    fighters.set(device, kind);
    return kind;
  }
  function remember(device: Device, kind: FighterKind): void {
    fighters.set(device, kind);
    if (seatOf(device) === null) localStorage.setItem(memoryOf(device), kind);
    showPlayers();
  }
  function playAs(device: Device, kind: FighterKind): void {
    remember(device, kind);
    const player = players.of(device);
    if (player !== null) now({ k: 'fighter', player, kind });
    else if (!players.count && idle()) now({ k: 'fighter', player: 0, kind });
  }
  /** Whoever plays here before anybody has touched anything. */
  const firstDevice = (): Device => players.who[0] ?? (handheld ? 'touch' : 'keys');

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
    if (!players.count) players.join(firstDevice());
    now({ k: 'start', kinds: kinds.map((kind, p) => (isFighter(kind) && players.who[p] ? fighterOf(players.who[p]) : kind)), stage, ...(stocks && { stocks }) });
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
  const tell = (seat: Seat, msg: Said, delivery?: 'fast' | 'sure') => phones.tell(seat, msg, delivery);
  const phoneState = $('#phone-state');
  const phones = new Phones({
    storageKey: 'plokmin:topping-out:room',
    seats: MOST,
    hash: 'pad',
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      // Computer players are one of each, in turns.
      if (phones.isCom(seat)) fighters.set(`phone-${seat}`, FIGHTERS[seat % FIGHTERS.length]!);
      join(`phone-${seat}`);
      cast.greet(seat);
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
      else if (msg?.k === 'pad') hold(`phone-${seat}`, msg.pad, Math.min(performance.now(), msg.at ?? Infinity), msg.hand, msg.seq, msg.near);
      else if (msg?.k === 'fighter') playAs(`phone-${seat}`, msg.kind);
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

  /** Those that show anything. A gamepad and a computer player know enough already. */
  const pages = () => phones.taken.filter((seat) => !phones.isPad(seat) && !phones.isCom(seat));
  const sent = new Map<Seat, string>();
  function tellPhones(s: Fight, time: number, held = false): void {
    for (const seat of pages()) {
      const msg = viewFor(s, players.of(`phone-${seat}`), players.count, names(), choiceName(choice), { best, shared: !handheld, fighter: fighterOf(`phone-${seat}`) });
      const key = JSON.stringify(msg);
      if (sent.get(seat) === key) continue;
      sent.set(seat, key);
      tell(seat, msg);
    }
    cast.frame(pages(), { now: time, origin, held });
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
      { id: 'fighter', title: 'Choose who a player is: before a fight, against the Sandbag, or for the next one', args: `<${FIGHTERS.join(' | ')}> [1 to 8]`, run: (a) => {
        const [kind, place = '1'] = a.trim().toLowerCase().split(/\s+/);
        if (!isFighter(kind)) throw new Error(`Choose one of ${FIGHTERS.join(', ')}`);
        const device = place === '1' ? firstDevice() : players.who[Number(place) - 1];
        if (!device) throw new Error('Nobody has that place');
        playAs(device, kind);
      } },
      { id: 'layout', title: 'Lay out the buttons on this screen', args: `<${LAYOUT_IDS.join(' | ')}>`, run: (a) => {
        const id = a.trim().toLowerCase();
        if (!isLayout(id)) throw new Error(`Choose one of ${LAYOUT_IDS.join(', ')}`);
        thumbs.use(id);
        showLayout(id);
        return `${LAYOUTS[id].name}: ${LAYOUTS[id].about}`;
      } },
      { id: 'reset', title: 'Put the Sandbag back, or start target test over', enabled: () => !idle() && sim.state.practice, run: () => void now({ k: 'reset' }) },
      { id: 'leave', title: 'Take a player out', args: '<1 to 8>', enabled: idle, run: (a) => {
        const device = players.who[Number(a) - 1];
        if (!device) throw new Error('Nobody has that place');
        if (device.startsWith('phone')) throw new Error('Close the page on that phone instead');
        leave(device);
      } },
      { id: 'play-here-too', title: 'Play on this screen too', enabled: () => idle() && canPlayHere(), run: () => join('touch') },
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
  const showLayout = mountLayouts($('#layouts'), (id) => thumbs.use(id));
  showLayout(chosenLayout());
  const showFighter = mountFighters($('#fighters'), (kind) => playAs('touch', kind));

  // ---------- Words and numbers ----------

  /** A phone or tablet by itself: the fight and the thumbs share its screen. */
  const here = () => handheld && !phones.taken.length;
  const tips = $('.tips');
  /** On a phone or tablet whose owner has been taken out, so that it is only a screen. */
  const canPlayHere = () => handheld && !phones.inLobby && players.of('touch') === null;

  function showPlayers(): void {
    const n = phones.taken.length;
    const own = players.of('touch') !== null;
    stage.toggleAttribute('data-here', here());
    stage.toggleAttribute('data-own', own);
    showFighter(fighterOf('touch'));
    phoneState.hidden = here();
    // How the thumbs work comes before the code when they are what you play with.
    if (own) $('.starts').after(tips);
    else $('.pair').append(tips);
    phoneState.textContent = ['No phone yet', 'Phone connected'][n] ?? `${n} phones connected`;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = here() ? 'To play against somebody, let another phone scan this. You each see the fight on your own screen.' : (['Scan this with your phone. It becomes the controller.', 'One phone is in. Everybody else scans the same code.'][n] ?? (n < MOST ? `${n} phones are in. There is room for ${MOST}.` : 'All eight phones are in.'));
    $('#who').replaceChildren(
      ...Array.from({ length: Math.max(2, players.count) }, (_, p) => {
        const device = players.who[p];
        const label = device ? (names()[p] ?? `Player ${p + 1}`) : p ? 'Sandbag' : 'You';
        const with_ = device ? deviceName(device) : p ? 'until somebody joins' : handheld ? 'press Practise' : 'press any key, or join with a phone';
        const kick = device && !device.startsWith('phone') ? [h('button', { type: 'button', className: 'btn btn-ghost btn-sm', dataset: { cmd: `leave ${p + 1}` }, ariaLabel: `Take out ${label}` }, '✕')] : [];
        const own = device ?? (p ? null : firstDevice());
        const other = own && otherFighter(fighterOf(own));
        const swap = own && other ? [h('button', { type: 'button', className: 'btn btn-sm swap', dataset: { cmd: `fighter ${other} ${p + 1}` }, title: `Play as the ${FIGHTER_NAMES[other].name} instead` }, FIGHTER_NAMES[fighterOf(own)].name)] : [];
        return h('li', { dataset: { player: String(p + 1) } }, h('strong', {}, label), h('span', { className: 'muted text-sm' }, with_), ...swap, ...kick);
      }),
      ...(players.count && players.count < MOST && canPlayHere() ? [h('li', {}, h('button', { type: 'button', className: 'btn btn-sm', dataset: { cmd: 'play-here-too' } }, 'Play on this screen too'))] : []),
    );
    shown = '';
  }

  const hud = mountHud($('#cards'), $('#call'), thumbsBox);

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
    const touching = playing && players.of('touch') !== null;
    if (thumbsBox.hidden === touching) {
      thumbsBox.hidden = !touching;
      if (!touching) thumbs.release();
    }
    hud.show(s, who, call);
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
    if (e.kind === 'swap') {
      const [device, kind] = [players.who[e.player], sim.state.fighters[e.player]?.kind];
      if (device && isFighter(kind)) remember(device, kind);
    }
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
    if (phones.paused || delay.checking) return tellPhones(sim.state, time, true);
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
    hud.frame(s, view);
    view.draw({ from: sim.at(sim.tick - 1) ?? s, to: s, part: Math.min(1, Math.max(0, at - Math.floor(at))), ms: Math.min(100, elapsed), tags: tagsFor(s, names()), boxes });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    keepTime(s);
    showFight(s);
    tellPhones(s, time);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', screenDelay() ? `${screenDelay()} ms screen delay` : '', lastPress].filter(Boolean).join('\n');
  }

  choose(choice);
  // Whoever opens this on a phone means to play on it, also once others have joined.
  if (handheld && !phones.inLobby) players.join('touch');
  showPlayers();
  requestAnimationFrame(frame);
}
