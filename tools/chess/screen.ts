/** The big screen: keeps the game, shows it to the room, and tells every phone. */
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { mountBoard } from './board.ts';
import { PAD, readNudge } from './gamepad.ts';
import { begin, MINUTES, step, timeLeft, type Event, type Match, type Minutes } from './match.ts';
import { TUNE } from './music.ts';
import { mountPlate } from './plate.ts';
import { inCheck, other, START, type Side } from './rules.ts';
import { play } from './sound.ts';
import { nowText, pairs, SIDES } from './text.ts';
import { readAsk, viewOf, type Player } from './view.ts';

const SETTINGS_KEY = 'plokmin:chess';
/** The game itself, so a reload carries on with it. */
const MATCH_KEY = 'plokmin:chess:match';
/** The last position stays this long before the lobby takes over. */
const ENDING_MS = 6000;
const TICK_MS = 100;
/** Ending a game takes two presses this close together. */
const SURE_MS = 4000;
const WHITES = ['any', 'first', 'second'] as const;
type White = (typeof WHITES)[number];
interface Saved {
  match: Match;
  line: Seat[];
}

const read = <T>(json: string | null): Partial<T> => {
  try {
    return (JSON.parse(json ?? 'null') as Partial<T> | null) ?? {};
  } catch {
    return {};
  }
};

export function startScreen(): void {
  $('#screen').hidden = false;
  const saved = read<{ minutes: Minutes; white: White }>(localStorage.getItem(SETTINGS_KEY));
  const settings = { minutes: MINUTES.find((m) => m === saved.minutes) ?? 0, white: WHITES.find((w) => w === saved.white) ?? 'any' };
  let match: Match | null = null;
  /** The last position has been looked at for long enough. */
  let over = false;
  /** Who plays next, where nobody else decides that: whoever has waited longest is first. */
  let line: Seat[] = [];

  const phones = new Phones({
    storageKey: 'plokmin:chess:room',
    hash: 'chess',
    music: TUNE,
    seats: MOST_SEATS,
    // Somebody who comes to watch never ends up with the pieces of a phone that went to sleep.
    keepSeats: true,
    pad: PAD,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      if (!line.includes(seat)) line.push(seat);
      changed();
    },
    left: changed,
    game: (seat, data) => {
      const side = sideOf(seat);
      if (!match || !side) return;
      if (phones.isPad(seat)) {
        const nudge = phones.paused || match.position.turn !== side ? null : readNudge(data);
        if (nudge?.k === 'step') board.step(nudge.way);
        else if (nudge?.k === 'press') board.press();
        else if (nudge?.k === 'back') board.back();
        return;
      }
      const ask = readAsk(data);
      if (!ask) return;
      // Too late, or not for now: this phone gets the position that counts.
      if (phones.paused || (ask.k === 'move' && ask.after !== match.moves.length)) return tell(seat);
      if (!dispatch(ask.k === 'move' ? { k: 'move', side, move: ask.move } : { k: ask.k, side })) tell(seat);
    },
    brokers: (joined) => ($('#phone-state').title = `Pairing services reachable: ${joined}`),
    play: (_players, { minutes, white }) => start([0, 1], MINUTES.find((m) => String(m) === minutes) ?? 0, WHITES.find((w) => w === white) ?? 'any'),
    pause: (on) => void dispatch({ k: on ? 'hold' : 'go' }),
  });
  const { inLobby } = phones;

  const sideOf = (seat: Seat): Side | null => (match?.seats.w === seat ? 'w' : match?.seats.b === seat ? 'b' : null);
  /** Whether that side is moved on this screen: with a gamepad, or by whoever sits at it. */
  const here = (side: Side) => {
    const seat = match!.seats[side];
    return seat === null || phones.isPad(seat);
  };
  const playerOf = (m: Match, side: Side): Player => {
    const seat = m.seats[side];
    return { seat, name: seat === null ? SIDES[side] : playerName(seat), here: seat === null || phones.taken.includes(seat) };
  };
  const watching = () => phones.taken.filter((seat) => sideOf(seat) === null);
  const view = (m: Match) => viewOf(m, { w: playerOf(m, 'w'), b: playerOf(m, 'b') }, watching().length, performance.now());
  function tell(seat: Seat): void {
    if (match) phones.tell(seat, view(match));
  }

  // ---------- The game ----------

  const board = mountBoard($('#board'), (move) => void (match && dispatch({ k: 'move', side: match.position.turn, move })));
  const plates = { above: mountPlate($('#above')), below: mountPlate($('#below')) };

  function start(pair: readonly (Seat | null)[], minutes: Minutes, white: White): void {
    const first = white === 'any' ? Math.random() < 0.5 : white === 'first';
    const [a = null, b = null] = pair;
    match = begin(first ? { w: a, b } : { w: b, b: a }, minutes);
    over = false;
    changed();
  }

  /** Whether anything came of it. */
  function dispatch(e: Event): boolean {
    const before = match;
    if (!before) return false;
    match = step(before, e, performance.now());
    if (match === before) {
      // A move on this screen that came too late, say.
      if (e.k === 'move') draw();
      return false;
    }
    if (match.end) {
      play('end');
      const ended = match;
      setTimeout(() => {
        if (match !== ended) return;
        over = true;
        draw();
      }, ENDING_MS);
    } else if (match.moves.length > before.moves.length) {
      const last = match.moves.at(-1)!;
      play(inCheck(match.position) ? 'check' : last.includes('x') ? 'take' : 'move');
    }
    changed();
    return true;
  }

  /** Kept, told to every phone, and drawn. */
  function changed(): void {
    if (!inLobby) {
      if (match) sessionStorage.setItem(MATCH_KEY, JSON.stringify({ line, match: step(match, { k: 'hold' }, performance.now()) } satisfies Saved));
      else sessionStorage.removeItem(MATCH_KEY);
    }
    phones.taken.forEach(tell);
    draw();
  }

  setInterval(() => {
    if (match?.since == null) return;
    dispatch({ k: 'tick' });
    drawClocks();
  }, TICK_MS);

  // ---------- Commands ----------

  const setup = () => !match && !inLobby;
  function configure(change: Partial<typeof settings>): void {
    Object.assign(settings, change);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    draw();
  }
  /** Whoever plays next. An empty place is for somebody at this screen. */
  const nextPair = () => line.filter((seat) => phones.taken.includes(seat)).slice(0, 2);
  let askedToStop = -Infinity;

  installPalette(
    [
      ...board.commands,
      { id: 'start', title: 'Start a game', enabled: setup, run: () => {
        unlockSound();
        void navigator.wakeLock?.request('screen').catch(() => undefined);
        // Whoever has gone for good makes room for somebody else.
        for (const seat of line.filter((s) => !phones.taken.includes(s))) phones.release(seat);
        const pair = nextPair();
        line = [...line.filter((seat) => phones.taken.includes(seat) && !pair.includes(seat)), ...pair];
        start(pair, settings.minutes, settings.white);
      } },
      { id: 'stop', title: 'End the game', enabled: () => match !== null && !inLobby, run: () => {
        const now = performance.now();
        if (!match!.end && now - askedToStop > SURE_MS) {
          askedToStop = now;
          return 'Press End game again to finish';
        }
        askedToStop = -Infinity;
        match = null;
        changed();
      } },
      { id: 'minutes', title: 'How long each player has, or 0 for no clock', args: `<${MINUTES.join(' | ')}>`, enabled: setup, run: (a) => {
        const minutes = MINUTES.find((m) => String(m) === a);
        if (minutes === undefined) throw new Error(`Choose ${MINUTES.join(', ')}`);
        configure({ minutes });
      } },
      { id: 'white', title: 'Who plays White', args: `<${WHITES.join(' | ')}>`, enabled: setup, run: (a) => {
        const white = WHITES.find((w) => w === a);
        if (!white) throw new Error(`Choose ${WHITES.join(', ')}`);
        configure({ white });
      } },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that brings a phone to the board', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    { when: (c) => (c === 'setup') === setup(), keymap: [{ key: 'enter', run: 'start', when: 'setup' }] },
  );

  // ---------- Drawing ----------

  /** From the side of whoever plays on this screen alone, and otherwise from White's. */
  const bottom = (): Side => (match?.seats.b === null && match.seats.w !== null ? 'b' : 'w');

  function drawClocks(): void {
    const now = performance.now();
    plates.below.time(match && timeLeft(match, bottom(), now));
    plates.above.time(match && timeLeft(match, other(bottom()), now));
  }

  function drawMoves(m: Match): void {
    const list = $('#moves');
    list.replaceChildren(...pairs(m.moves).map(({ n, w, b }) => h('li', {}, h('i', {}, `${n}.`), h('span', {}, w), h('span', {}, b))));
    list.lastElementChild?.lastElementChild?.previousElementSibling?.classList.toggle('is-last', m.moves.length % 2 === 1);
    list.lastElementChild?.lastElementChild?.classList.toggle('is-last', m.moves.length % 2 === 0);
    list.scrollTop = list.scrollHeight;
  }

  function draw(): void {
    const n = phones.taken.length;
    $('#phone-state').textContent = phones.crew ?? (n === 0 ? 'No phones yet' : n === 1 ? '1 phone' : `${n} phones`);
    $('#phone-state').classList.toggle('badge-accent', n > 0);
    const winner = match?.end?.winner && match.seats[match.end.winner];
    phones.report(match !== null && !over, typeof winner === 'number' ? [winner] : []);
    $('#panel').hidden = !setup();
    $('#stop').hidden = inLobby || !match;
    $('#stop').textContent = match?.end ? 'Another game' : 'End game';
    $('#board').inert = !match;
    $('.side').hidden = !match;
    $('.table').classList.toggle('is-waiting', !match);
    if (setup()) {
      const [a, b] = nextPair().map(playerName);
      const waits = n - 2;
      $('#panel-text').textContent = !a ? 'Scan the code to play on your phone. Or start now and share this screen.' : !b ? `${a} plays against whoever is at this screen.` : `${a} plays ${b}.${waits > 0 ? ` ${waits} more ${waits === 1 ? 'watches' : 'watch'}.` : ''}`;
      $<HTMLSelectElement>('#minutes').value = String(settings.minutes);
      $<HTMLSelectElement>('#white').value = settings.white;
    }
    if (!match) return board.show({ position: START, last: null, bottom: 'w', can: false });

    const { turn } = match.position;
    const v = view(match);
    board.show({ position: v.position, last: v.last, bottom: bottom(), can: !match.end && !phones.paused && here(turn), cursor: match.seats[turn] !== null });
    plates.below.show(v, bottom());
    plates.above.show(v, other(bottom()));
    drawClocks();
    drawMoves(match);
    const { title, detail } = nowText(v, null);
    $('#now strong').textContent = title;
    $('#now span').textContent = detail;
    const names = watching().map(playerName);
    $('#watching').textContent = names.length ? `Watching: ${names.join(', ')}` : '';
  }

  function restore(): void {
    const old = inLobby ? {} : read<Saved>(sessionStorage.getItem(MATCH_KEY));
    if (!old.match || !old.line) return;
    line = old.line;
    match = step(old.match, { k: 'go' }, performance.now());
    over = match.end !== null;
  }

  // Sound needs a click or a key on this page first.
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, unlockSound, { once: true });
  restore();
  draw();
}
