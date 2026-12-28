/** The big screen: its table is the one that counts. */
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { closeUp, whole } from './camera.ts';
import { BOARD, SIZES } from './cut.ts';
import { HELP, PadPointer } from './gamepad.ts';
import { watchHands } from './hands.ts';
import { TUNE } from './music.ts';
import { play } from './sound.ts';
import { deal, drop, grab, move, SCREEN, solved, tidy, type Fit, type Hand, type Table } from './table.ts';
import { CHOICES, handName, nextPicture, PICTURE_TEXT, progressText, readSettings, tookText, type Settings } from './text.ts';
import { handColours, inkOn, View } from './view.ts';
import { packNews, packTable, readAsk, readTable, type Ask } from './wire.ts';

const SETTINGS_KEY = 'plokmin:jigsaw';
/** The puzzle itself, so a reload carries on with it. */
const TABLE_KEY = 'plokmin:jigsaw:table';
/** How often the phones hear where everybody's hands are, and how often if nothing seems to move. */
const HANDS_MS = 33;
const REPEAT_MS = 250;

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const inLobby = 'plokminLobby' in window.parent && window.parent !== window;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  let table: Table | null = null;
  let version = 0;
  /** Time spent on this puzzle, without breaks. */
  let took = 0;
  /** The code is up while nothing has started, and whenever somebody asks for it. */
  let inviting = false;
  /** What each phone took hold of last: which one it is now, which ones are over, and its latest move. */
  const lines = Array.from({ length: MOST_SEATS }, () => ({ now: 0, done: 0, n: 0 }));

  const pointers = new Map<number, PadPointer>();
  const phones = new Phones({
    storageKey: 'plokmin:jigsaw:room',
    hash: 'piece',
    music: TUNE,
    seats: MOST_SEATS,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      lines[seat] = { now: 0, done: 0, n: 0 };
      changed();
    },
    left: (seat) => {
      pointers.get(seat)?.leave();
      pointers.delete(seat);
      letGo(seat);
      changed();
    },
    game: (seat, data) => {
      const ask = readAsk(data);
      if (ask) heard(seat, ask);
    },
    pad: {
      help: HELP,
      gentle: true,
      hand: (_, seat) => ({
        moment: (m) => {
          const hand = seat();
          if (hand === null) return;
          if (!pointers.has(hand)) pointers.set(hand, pointerFor(hand));
          pointers.get(hand)!.moment(m);
        },
      }),
    },
    brokers: (joined) => ($('#phone-state').title = `Pairing services reachable: ${joined}`),
    play: (_players, options) => {
      settings.pieces = SIZES.find((s) => String(s) === options.pieces) ?? settings.pieces;
      settings.picture = CHOICES.find((p) => p === options.picture) ?? settings.picture;
      if (options.guide) settings.guide = options.guide !== 'off';
      begin();
    },
    pause: (on) => {
      if (!on || !table) return;
      // Nobody keeps a piece in their hand while the menu is open.
      hands.letGo();
      for (const { hand } of table.held) letGo(hand);
      for (const pointer of pointers.values()) pointer.letGo();
      changed();
    },
    action: (id) => id === 'tidy' && tidyUp(),
  });

  const colours = handColours(stage);
  /** On a button, Enter presses that button. */
  const onButton = () => !!document.activeElement?.closest('button, a, select');
  const people = () => [...phones.taken.map((hand) => ({ hand, name: playerName(hand) })), { hand: SCREEN, name: 'Big screen' }];
  const nameOf = (hand: Hand) => handName(hand, people());

  /** The table while pieces can be moved. */
  const ready = () => (phones.paused || (table && solved(table)) ? null : table);

  const view = new View($<HTMLCanvasElement>('#table'), { colours, name: nameOf });
  view.me = SCREEN;
  const hands = watchHands($('#table'), {
    view,
    // A phone on its own is its own big screen.
    roams: handheld,
    table: ready,
    grab: (piece) => take(SCREEN, piece),
    move: (x, y) => shift(SCREEN, x, y),
    drop: () => finish(SCREEN),
    taken: (by) => toast(`${nameOf(by)} has that one`),
  });

  /** A hand for a gamepad. They begin side by side. */
  function pointerFor(hand: Hand): PadPointer {
    return new PadPointer(
      {
        table: () => (view.spreading ? null : ready()),
        grab: (piece) => take(hand, piece),
        move: (x, y) => shift(hand, x, y),
        drop: () => finish(hand),
        show: (at) => {
          view.point(hand, at);
          if (at && handheld) view.follow(at);
        },
        taken: (by) => toast(`${nameOf(by)} has that one`),
      },
      () => ({ x: BOARD.x + (BOARD.w * (hand + 0.5)) / MOST_SEATS, y: BOARD.y + BOARD.h * 0.6 }),
    );
  }

  // ---------- The table ----------

  function tell(seat: number, fresh: boolean, fit: Fit | null): void {
    phones.tell(seat, packNews({ k: 'table', v: version, done: lines[seat]!.done, fresh, table, fit, people: people(), took: table && solved(table) ? Math.round(took) : null }));
  }
  /** Everybody hears of every change, with the whole table: it is small, and nothing can go missing. */
  function changed(fit: Fit | null = null, fresh = false): void {
    version++;
    view.show(table, fresh);
    if (fit) {
      view.celebrate(fit);
      play(fit.how);
    }
    for (const seat of phones.taken) tell(seat, fresh, fit);
    save();
    draw();
  }

  let moved = false;
  let sent = { n: 0, at: 0 };
  function tellHands(now: number): void {
    if (!table?.held.length || (now - sent.at < REPEAT_MS && !moved)) return;
    sent = { n: sent.n + 1, at: now };
    moved = false;
    const at = table.held.map(({ hand, piece }) => ({ hand, ...table!.groups.get(table!.of[piece]!)! }));
    const news = packNews({ k: 'hands', v: version, n: sent.n, at });
    for (const seat of phones.taken) phones.tell(seat, news, 'fast');
  }

  function take(hand: Hand, piece: number): boolean {
    const next = table && !phones.paused && grab(table, { hand, piece });
    if (!next) return false;
    table = next;
    play('pick');
    changed();
    return true;
  }
  function shift(hand: Hand, x: number, y: number): void {
    if (!table) return;
    const before = table;
    table = move(table, hand, x, y);
    if (table === before) return;
    moved = true;
    view.show(table);
  }
  function finish(hand: Hand): void {
    if (!table) return;
    const result = drop(table, hand);
    table = result.table;
    changed(result.fit);
  }
  /** Out of the hand, wherever it was. */
  function letGo(hand: Hand): void {
    const line = lines[hand];
    if (line) line.done = line.now;
    if (table) table = { ...table, held: table.held.filter((held) => held.hand !== hand) };
  }

  function heard(seat: number, ask: Ask): void {
    if (ask.k === 'start') return void ((!table || solved(table)) && !inLobby && begin());
    const line = lines[seat]!;
    if (ask.k === 'grab') {
      if (ask.h <= line.now) return;
      line.now = ask.h;
      line.n = 0;
      if (take(seat, ask.piece)) return;
      // Somebody else was faster.
      line.done = ask.h;
      return tell(seat, false, null);
    }
    if (ask.h !== line.now || line.done >= ask.h) return;
    if (ask.k === 'move') {
      if (ask.n <= line.n) return;
      line.n = ask.n;
      return shift(seat, ask.x, ask.y);
    }
    shift(seat, ask.x, ask.y);
    line.done = ask.h;
    finish(seat);
  }

  function begin(): void {
    const roll = Math.random();
    table = deal({ picture: nextPicture(settings.picture, table?.picture ?? null, roll), size: settings.pieces, seed: Math.floor(roll * 2 ** 31), guide: settings.guide });
    for (const line of lines) line.done = line.now;
    took = 0;
    inviting = false;
    hands.letGo();
    for (const pointer of pointers.values()) pointer.letGo();
    view.look(whole(view.box));
    changed(null, true);
    play('deal');
    if (handheld) setTimeout(() => view.look(closeUp(settings.pieces, view.box), true), 2600);
  }
  function tidyUp(): void {
    if (!table) return;
    table = tidy(table);
    changed();
    view.glide();
  }

  function save(): void {
    if (!inLobby) sessionStorage.setItem(TABLE_KEY, JSON.stringify(table && { table: packTable({ ...table, held: [] }), took }));
  }
  function saved(): void {
    if (inLobby) return;
    try {
      const old = JSON.parse(sessionStorage.getItem(TABLE_KEY) ?? 'null') as { table?: unknown; took?: unknown } | null;
      table = readTable(old?.table);
      took = typeof old?.took === 'number' ? old.took : 0;
    } catch {
      // A damaged puzzle is no puzzle.
    }
  }

  // ---------- Around it ----------

  function draw(): void {
    const n = phones.taken.length;
    $('#phone-state').textContent = phones.crew ?? (n === 0 ? 'No phones yet' : n === 1 ? '1 phone' : `${n} phones`);
    $('#phone-state').classList.toggle('badge-accent', n > 0);
    const done = table !== null && solved(table);
    $('#panel').hidden = table !== null && !inviting;
    $('#again').hidden = !done;
    $('#invite').hidden = $('#tidy').hidden = table === null || done;
    $('#invite').textContent = inviting ? 'Hide the code' : 'Add a phone';
    $('#start').firstChild!.textContent = table && !done ? 'Start another ' : 'Start ';
    $('#panel-text').textContent = n ? `${people().slice(0, -1).map((p) => p.name).join(', ')} ${n === 1 ? 'is' : 'are'} at the table.` : handheld ? 'Drag pieces with a finger, pinch to come closer, or let others join with their phones.' : 'Up to eight phones, all at the same table. A mouse or a gamepad works too.';
    $<HTMLSelectElement>('#pieces').value = String(settings.pieces);
    $<HTMLSelectElement>('#picture').value = settings.picture;
    $<HTMLSelectElement>('#guide').value = settings.guide ? 'on' : 'off';

    const hud = $('#hud');
    hud.hidden = !table;
    if (table) {
      $('#progress').textContent = done ? `Solved in ${tookText(took)}` : progressText(table);
      const crew = people().filter(({ hand }) => hand !== SCREEN || table!.fits[SCREEN]);
      $('#crew').replaceChildren(
        ...crew.map(({ hand, name }) => {
          const fits = table!.fits[hand] ?? 0;
          const busy = table!.held.some((held) => held.hand === hand);
          return h('li', { className: busy ? 'is-busy' : '', style: `--colour: ${colours[hand]}; --ink: ${inkOn(colours[hand]!)}` }, h('strong', {}, name), ...(fits ? [h('span', { title: 'How often they made something fit' }, String(fits))] : []));
        }),
      );
    }
    // Everybody at the table wins together.
    phones.report(table !== null && !done, done ? phones.taken : []);
  }

  // ---------- Commands ----------

  function choice<K extends keyof Settings>(id: string, key: K, title: string, values: Readonly<Record<string, Settings[K]>>) {
    return {
      id,
      title,
      args: `<${Object.keys(values).join(' | ')}>`,
      enabled: () => !inLobby,
      run: (a: string) => {
        const value = values[a.toLowerCase()];
        if (value === undefined) throw new Error(`Choose ${Object.keys(values).join(', ')}`);
        settings[key] = value;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        draw();
      },
    };
  }
  installPalette(
    [
      { id: 'start', title: 'Start a new puzzle', enabled: () => !inLobby, run: () => {
        unlockSound();
        begin();
      } },
      { id: 'tidy', title: 'Lay the loose pieces side by side', enabled: () => table !== null && !solved(table), run: tidyUp },
      choice('pieces', 'pieces', 'How many pieces', Object.fromEntries(SIZES.map((s) => [s, s]))),
      choice('picture', 'picture', 'Which picture', Object.fromEntries(CHOICES.map((p) => [p, p]))),
      choice('guide', 'guide', 'Show the picture faintly on the board', { on: true, off: false }),
      { id: 'invite', title: 'Show or hide the code to join', enabled: () => !inLobby && table !== null, run: () => {
        inviting = !inviting;
        draw();
      } },
      { id: 'zoom', title: 'All of the table, or closer', enabled: () => handheld && table !== null, run: () => view.look(view.isWhole ? closeUp(table!.size, view.box) : whole(view.box), true) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that lets a phone join', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on a phone.';
      } },
    ],
    {
      when: (c) => (c === 'inviting' ? inviting : (!table || solved(table)) && !onButton()),
      keymap: [
        { key: 'escape', run: 'invite', when: 'inviting' },
        { key: 'enter', run: 'start', when: 'resting' },
      ],
    },
  );
  $('#pieces').replaceChildren(...SIZES.map((s) => h('option', { value: String(s) }, `${s} pieces`)));
  $('#picture').replaceChildren(...CHOICES.map((p) => h('option', { value: p }, p === 'any' ? 'Surprise us' : PICTURE_TEXT[p])));
  $('#zoom').hidden = !handheld;
  document.addEventListener('pointerdown', unlockSound);

  saved();
  changed();
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    if (table && !solved(table) && !phones.paused) took += Math.min(1000, now - last);
    last = now;
    hands.tick(now);
    view.frame(now);
    requestAnimationFrame(frame);
  });
  setInterval(() => tellHands(performance.now()), HANDS_MS);
  setInterval(save, 5000);
}
