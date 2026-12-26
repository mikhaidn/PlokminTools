/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import { screenDelay } from '../../src/motion/delay.ts';
import { delayCheck } from '../../src/motion/delay-check.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind } from '../../src/motion/protocol.ts';
import { headDirection, type Quat } from '../../src/motion/quat.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { CUTS, GUARDS, readMove, type Cut, type Move } from './blade.ts';
import { comSword } from './com.ts';
import { matchOver } from './duel.ts';
import { FingerSword } from './finger.ts';
import { initialGame, stepGame, type GameState } from './game.ts';
import { swordPad } from './gamepad.ts';
import { TUNE } from './music.ts';
import { MS_PER_TICK, other, type Config, type GameEvent, type Input, type Player } from './rules.ts';
import { buzz, play } from './sound.ts';
import { hudFor, newBest, phoneStatus, readSettings, type Chip } from './text.ts';
import { DojoView } from './view.ts';

const SETTINGS_KEY = 'plokmin:kendo';
/** Three quarters of a second of history: a cut can be this late and still count. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** A phone that stopped saying where it points (it is swiping instead) has its sword acted out. */
const POSE_LIFE_MS = 600;

export function startScreen(): void {
  $('#screen').hidden = false;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY), handheld);
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  // ---------- Simulation and clock ----------

  const sim = new Rollback<GameState, Input>(initialGame(Date.now() | 0, settings.config), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });

  let simulatedLag = 0;
  let lastMove = '';
  let sliced: { cut: Cut; at: number } | null = null;
  /** `time` is when it happened on this page's clock; it may be well in the past. */
  function move(player: Player, source: string, seq: number, time: number, m: Move, power: number): void {
    const arrive = () => {
      const at = tickAt(time - screenDelay());
      const before = sim.replayed;
      const data: Input = m.k === 'cut' ? { k: 'cut', player, cut: m.cut, power, peak: at } : { k: 'guard', player, guard: m.guard };
      // A guard too old to rewind to still says how the sword is held now.
      const tick = m.k === 'guard' ? Math.max(sim.oldest, Math.floor(at)) : Math.floor(at);
      const added = sim.add({ tick, source, seq, data });
      void sim.state; // replay now, so the count is this move's
      if (m.k === 'cut' && added === 'ok') sliced = { cut: m.cut, at: tickAt(time) }; // drawn from when it was made
      const late = Math.round(performance.now() - time);
      lastMove = `${m.k} arrived ${late} ms after it was made${added === 'ok' ? `, replayed ${sim.replayed - before} ticks` : `: ${added}`}`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Phones ----------

  const poses: [{ q: Quat; at: number } | null, { q: Quat; at: number } | null] = [null, null];

  /** Which player a phone is. Playing alone, only the first phone counts. */
  function playerAt(seat: Seat): Player | null {
    if (settings.config.mode === 'versus') return seat as Player; // there are only two
    return seat === (phones.taken[0] ?? 0) ? 0 : null;
  }
  /** The keyboard plays for whoever has no phone. */
  const keyboardPlayer = (): Player => (settings.config.mode === 'versus' && phones.taken.length === 1 ? other(phones.taken[0] as Player) : 0);

  /** Played by swiping on this very screen. */
  const swiping = () => handheld && !phones.taken.length;

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    stage.toggleAttribute('data-touch', swiping());
    phoneState.textContent = phones.crew ?? [swiping() ? 'Swipe to play' : 'No phone yet', 'Phone connected', 'Two phones connected'][n]!;
    phoneState.classList.toggle('badge-accent', n > 0);
    const versus = settings.config.mode === 'versus';
    $('#pair-text').textContent = swiping() ? 'You can play right here. Another phone can scan this to become a sword.' : (versus ? ['Both scan this with your phones. They become the swords.', 'One sword ready. The other player scans the same code.', 'Both swords are ready.'] : ['Scan this with your phone. It becomes the sword.', 'Your sword is ready.', 'Your sword is ready.'])[n]!;
  }

  const stage = $('.stage');
  const phones = new Phones({
    storageKey: 'plokmin:kendo:room',
    hash: 'sword',
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    pad: swordPad,
    com: comSword(() => ({ state: sim.state, playerOf: playerAt })),
    joined: () => {
      showPhones();
      sendStatus();
    },
    left: (seat) => {
      const player = playerAt(seat);
      poses[seat] = null;
      if (player !== null) now({ k: 'guard', player, guard: null });
      showPhones();
      if (sim.state.phase !== 'idle') toast(phones.dropText(seat));
    },
    pose: (seat, q) => (poses[seat] = { q, at: performance.now() }),
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      const player = playerAt(seat);
      const m = msg.t === 'act' ? readMove(msg.name) : null;
      if (player !== null && m) move(player, source, msg.seq, msg.at, m, msg.power);
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    action: (id) => id === 'delay' && void palette.exec('check-delay'),
    play: async (players, { mode = 'practice', level = settings.config.level }) => {
      await palette.exec(`mode ${players > 1 ? 'versus' : mode}`);
      await palette.exec(`level ${level}`);
      await palette.exec('start');
    },
  });
  const delay = delayCheck(phones);

  // ---------- Commands ----------

  const idle = () => sim.state.phase === 'idle';
  function choice<K extends keyof Config>(id: K, title: string, options: readonly Config[K][]) {
    return {
      id,
      title,
      args: `<${options.join(' | ')}>`,
      enabled: idle,
      run: (a: string) => {
        const value = options.find((o) => o === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        settings.config = { ...settings.config, [id]: value };
        now({ k: 'config', config: settings.config });
        save();
        showSettings();
      },
    };
  }

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: idle, run: () => {
        if (!idle()) return;
        unlockSound();
        now({ k: 'start' });
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'cut', title: 'Cut, by the way the blade travels', args: `<${CUTS.join(' | ')}>`, run: (a) => {
        const cut = CUTS.find((c) => c === a.toLowerCase());
        if (!cut) throw new Error(`Cut ${CUTS.join(', ')}`);
        const player = keyboardPlayer();
        const time = performance.now();
        move(player, 'keys', inputs++, time, { k: 'guard', guard: null }, 0);
        move(player, 'keys', inputs++, time, { k: 'cut', cut }, 0.6);
      } },
      { id: 'guard', title: 'Guard your head or a side', args: `<${GUARDS.join(' | ')} | none>`, run: (a) => {
        const guard = GUARDS.find((g) => g === a.toLowerCase());
        if (!guard && a.toLowerCase() !== 'none') throw new Error(`Guard ${GUARDS.join(', ')} or none`);
        move(keyboardPlayer(), 'keys', inputs++, performance.now(), { k: 'guard', guard: guard ?? null }, 0);
      } },
      choice('mode', 'Choose the game: a duel for two, sparring, or quick cuts', ['versus', 'practice', 'slice']),
      choice('level', 'How hard sparring and quick cuts are', ['calm', 'keen', 'fierce']),
      ...delay.commands,
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 600) throw new Error('Give a number of milliseconds from 0 to 600');
        simulatedLag = n;
        return `Moves now arrive ${simulatedLag} ms later`;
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
        ...CUTS.map((c) => ({ key: c, run: `cut ${c}`, when: 'playing' })),
        { key: 'w', run: 'guard head', when: 'playing' },
        { key: 'a', run: 'guard left', when: 'playing' },
        { key: 'd', run: 'guard right', when: 'playing' },
        { key: 's', run: 'guard none', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  // ---------- Fingers on the dojo ----------

  const dojo = $<HTMLCanvasElement>('#dojo');
  const fingers = ([0, 1] as const).map(
    (player) =>
      new FingerSword({
        cut: ({ cut, t, power }) => move(player, 'touch', inputs++, t, { k: 'cut', cut }, power),
        guard: (guard, t) => move(player, 'touch', inputs++, t, { k: 'guard', guard }, 0),
      }),
  );
  playOn(dojo, {
    playing: () => !idle(),
    stroke: (points, done) => {
      const { left, top, width, height } = dojo.getBoundingClientRect();
      const halves = settings.config.mode === 'versus';
      const half: Player = halves && points[0]!.x > left + width / 2 ? 1 : 0;
      // Two can share the glass, each on their own half. With a phone in play, fingers are the other player.
      const player = halves && !phones.taken.length ? half : keyboardPlayer();
      fingers[player]!.stroke(points, halves ? { left: left + (half * width) / 2, top, width: width / 2, height } : { left, top, width, height }, done);
    },
  });

  // ---------- Words and numbers ----------

  function showSettings(): void {
    const { mode, level } = settings.config;
    stage.dataset.mode = mode;
    for (const b of document.querySelectorAll<HTMLElement>('[data-mode-choice]')) b.ariaPressed = String(b.dataset.modeChoice === mode);
    $<HTMLSelectElement>('#level').value = level;
    showPhones();
    sendStatus();
  }

  function sendStatus(): void {
    for (const seat of phones.taken) {
      const player = playerAt(seat);
      phones.send(seat, { t: 'status', ...(player === null ? { playing: !idle(), title: 'Watching', detail: 'This game is for one player' } : phoneStatus(sim.state, player)) });
    }
  }

  const chips = (list: readonly Chip[]) => list.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)));
  let shown = '';
  function showGame(s: GameState): void {
    const hud = hudFor(s, settings.best);
    const key = JSON.stringify([s.phase, hud, phoneStatus(s, 0), phoneStatus(s, 1)]);
    if (key === shown) return;
    shown = key;
    const playing = s.phase !== 'idle';
    phones.report(playing, s.game === 'duel' && matchOver(s) ? [s.score[0] > s.score[1] ? 0 : 1] : []);
    stage.dataset.phase = s.phase;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    hud.chips.forEach((list, i) => {
      const box = $(`#score-${i + 1}`);
      box.hidden = !playing || !list.length;
      box.replaceChildren(...chips(list));
    });
    const call = $('#call');
    call.hidden = !hud.call;
    if (hud.call) {
      $('#call-title').textContent = hud.call.title;
      $('#call-detail').textContent = hud.call.detail;
      call.dataset.tone = hud.call.tone;
    }
    if (!playing) {
      $('#panel-title').textContent = hud.panel.title;
      $('#panel-text').textContent = hud.panel.text;
      $('#start').firstChild!.textContent = s.number ? 'Play again ' : 'Start ';
      const best = newBest(s, settings.best);
      if (best !== null) {
        settings.best = { ...settings.best, [s.config.level]: best };
        save();
        toast('Your best average yet');
      }
    }
    sendStatus();
  }

  // ---------- Frame loop ----------

  const view = new DojoView(dojo);
  const heard = new Set<string>();
  let lastFrame = performance.now();

  /** Lets a phone feel what happened to it. */
  function cue(player: Player, kind: CueKind): void {
    for (const seat of phones.taken) if (playerAt(seat) === player) phones.send(seat, { t: 'cue', kind });
    if (swiping() && player === 0) buzz(kind); // two sharing a phone feel the same buzz
  }
  function hear({ kind, player }: GameEvent): void {
    play(kind);
    if (kind === 'clash') for (const p of [0, 1] as const) cue(p, 'clash');
    if (kind === 'block') for (const p of [0, 1] as const) cue(p, 'block');
    if (kind === 'hit') {
      cue(player, 'hit');
      cue(other(player), 'struck');
    }
    if (kind === 'slice') cue(0, 'hit');
    if (kind === 'fault') cue(0, 'miss');
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    if (phones.paused || delay.checking) return void requestAnimationFrame(frame);
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    const tip = (player: Player) => {
      const seat = phones.taken.find((t) => playerAt(t) === player);
      const pose = seat === undefined ? null : poses[seat];
      return pose && time - pose.at < POSE_LIFE_MS ? headDirection(pose.q) : null;
    };
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), tips: [tip(0), tip(1)], sliced, ms: elapsed });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    showGame(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', screenDelay() ? `${screenDelay()} ms screen delay` : '', lastMove].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showSettings();
  requestAnimationFrame(frame);
}
