/** The table on the big screen: keeps the game, deals, and tells each phone only what is its own. */
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import { drawQr } from '../../src/motion/qr.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { playingCard } from '../../src/parlor/card.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { faceOf, shuffled, type Card } from './cards.ts';
import { seatPlaces } from './layout.ts';
import { TUNE } from './music.ts';
import { dueFor, dueKey } from './pace.ts';
import { play, soundOf } from './sound.ts';
import { canDeal, DEFAULTS, leaders, MOST_PLAYERS, newTable, playerAt, potsOf, potTotal, RISES, STACKS, step, TOURNAMENT, type Config, type Table, type TableEvent } from './table.ts';
import { afterText, chips, deedText, handText, panelText, resultText, winnersOf } from './text.ts';
import { faceUp, readAsk, seatView, winningCards } from './view.ts';

const SETTINGS_KEY = 'plokmin:holdem';
/** The game itself, so a reload carries on with the same hand. */
const TABLE_KEY = 'plokmin:holdem:table';
/** Ending a game takes two presses this close together. */
const SURE_MS = 4000;
/** A game in the lobby deals no new hand after this long. */
const TIME_UP_MS = 10 * 60_000;

const read = <T>(json: string | null): Partial<T> => {
  try {
    return (JSON.parse(json ?? 'null') as Partial<T> | null) ?? {};
  } catch {
    return {};
  }
};

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const saved = read<Config>(localStorage.getItem(SETTINGS_KEY));
  // ---------- Phones ----------

  const phones = new Phones({
    storageKey: 'plokmin:holdem:room',
    hash: 'hand',
    music: TUNE,
    seats: MOST_PLAYERS,
    keepSeats: true,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      dispatch({ k: 'sit', seat, name: phones.nameOf(seat) ?? `Player ${seat + 1}` });
      tell(seat);
    },
    left: (seat) => dispatch({ k: 'away', seat }),
    game: (seat, data) => {
      const ask = readAsk(data);
      if (!ask) return;
      if (ask.k !== 'deal') return dispatch({ ...ask, seat });
      void palette.exec(table.phase === 'lobby' ? 'start' : 'deal');
    },
    brokers: (joined) => ($('#phone-state').title = `Pairing services reachable: ${joined}`),
    play: (_players, { stack }) => {
      dispatch({ k: 'config', config: { ...table.config, stack: STACKS.find((s) => String(s) === stack) ?? table.config.stack } });
      paused = false;
      setTimeout(() => dispatch({ k: 'last' }), TIME_UP_MS);
      schedule();
      draw();
    },
    action: (id) => id === 'skip' && dispatch({ k: 'skip' }),
    pause: (on) => {
      paused = on;
      schedule();
      draw();
    },
  });
  /** Everyone sits down and gets up together there, for one tournament. */
  const inLobby = 'lobby' in document.documentElement.dataset;
  const config: Config = inLobby ? TOURNAMENT : { ...DEFAULTS, stack: STACKS.find((s) => s === saved.stack) ?? DEFAULTS.stack, rise: RISES.find((r) => r === saved.rise) ?? DEFAULTS.rise };
  drawQr($<HTMLCanvasElement>('#qr-small'), phones.url);

  const tell = (seat: number) => {
    const view = seatView(table, seat);
    if (view) phones.tell(seat, view);
  };

  // ---------- The game ----------

  let table = restore();
  let paused = inLobby;

  function restore(): Table {
    const old = inLobby ? {} : read<Table>(sessionStorage.getItem(TABLE_KEY));
    if (!old.players || !old.config) return newTable(config);
    // Every phone has to connect again, and a hand whose phone we'd no longer know is nobody's.
    return old.players.reduce<Table>((t, p, seat) => (p ? step(t, { k: phones.isKept(seat) ? 'away' : 'leave', seat }) : t), old as Table);
  }

  let due: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Sets the clock for whatever happens next by itself. */
  function schedule(): void {
    const next = paused ? null : dueFor(table);
    const key = next && dueKey(table);
    if (due && due.key === key) return;
    clearTimeout(due?.timer);
    due = next && { key: key!, timer: setTimeout(() => dispatch(next.k === 'deal' ? { k: 'deal', deck: shuffled() } : { k: next.k }), next.after) };
  }

  function dispatch(e: TableEvent): void {
    const before = table;
    table = step(before, e);
    if (table === before) return;
    // An empty chair can be somebody else's, but not before their cards are off the table.
    before.players.forEach((p, seat) => p && !table.players[seat] && phones.release(seat));
    if (!inLobby) sessionStorage.setItem(TABLE_KEY, JSON.stringify(table));
    const sound = soundOf(before, table);
    if (sound) play(sound);
    schedule();
    draw();
    for (const seat of phones.taken) tell(seat);
  }

  // ---------- Commands ----------

  /** Between games, with the panel up. */
  const setup = () => table.phase === 'lobby' && !inLobby;
  function configure(change: Partial<Config>): void {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...table.config, ...change }));
    dispatch({ k: 'config', config: { ...table.config, ...change } });
  }
  function choice<K extends keyof Config>(id: K, title: string, options: readonly Config[K][]) {
    return {
      id,
      title,
      args: `<${options.join(' | ')}>`,
      enabled: setup,
      run: (a: string) => {
        const value = options.find((o) => String(o) === a.replace(',', ''));
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        configure({ [id]: value });
      },
    };
  }
  let askedToStop = -Infinity;

  const palette = installPalette(
    [
      { id: 'start', title: 'Start a game with fresh chips', enabled: setup, run: () => {
        if (!canDeal(table)) throw new Error('Two players are needed. Scan the code to sit down.');
        unlockSound();
        paused = false;
        void navigator.wakeLock?.request('screen').catch(() => undefined);
        dispatch({ k: 'start' });
        dispatch({ k: 'deal', deck: shuffled() });
      } },
      { id: 'deal', title: 'Deal the next hand now', enabled: () => table.phase === 'over', run: () => {
        if (!canDeal(table)) throw new Error('Two players with chips are needed');
        dispatch({ k: 'deal', deck: shuffled() });
      } },
      { id: 'skip', title: 'Skip a slow player: they check, or fold if they can’t', enabled: () => table.phase === 'betting', run: () => dispatch({ k: 'skip' }) },
      { id: 'pause', title: 'Stop dealing for now, or carry on', enabled: () => !setup(), run: () => {
        paused = !paused;
        schedule();
        draw();
      } },
      { id: 'stop', title: 'End the game and see how everyone did', enabled: () => !setup() && !inLobby, run: () => {
        const now = performance.now();
        if (now - askedToStop > SURE_MS) {
          askedToStop = now;
          return 'Press End game again to finish';
        }
        askedToStop = -Infinity;
        dispatch({ k: 'end' });
      } },
      { id: 'remove', title: 'Free the seat of someone who has gone', args: '<name>', run: (a) => {
        const seat = table.players.findIndex((p) => p && !p.left && p.name.toLowerCase() === a.toLowerCase());
        if (seat < 0) throw new Error(`Nobody called ${a} is at the table`);
        dispatch({ k: 'leave', seat });
      } },
      choice('stack', 'How many chips everyone starts with', STACKS),
      choice('rise', 'How many hands before the blinds go up (0 is never)', RISES),
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that gives a phone a seat', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    { when: (c) => (c === 'setup') === setup(), keymap: [{ key: 'enter', run: 'start', when: 'setup' }] },
  );

  // ---------- Drawing ----------

  /** Replaces what is in an element only when it would come out different, so cards don't deal themselves twice. */
  const drawn = new WeakMap<Element, string>();
  function fill(el: Element, key: unknown, make: () => Node[]): boolean {
    const text = JSON.stringify(key);
    if (drawn.get(el) === text) return false;
    drawn.set(el, text);
    el.replaceChildren(...make());
    return true;
  }
  const cardOf = (c: Card | null, won: Set<Card>) => {
    const el = playingCard(c && faceOf(c));
    if (c) el.classList.toggle('is-won', won.has(c));
    return el;
  };

  const seats = Array.from({ length: MOST_PLAYERS }, (_, i) => {
    const cards = h('div', { className: 'seat-cards' });
    const name = h('b');
    const stack = h('span', { className: 'seat-stack' });
    const deed = h('span', { className: 'seat-deed' });
    const button = h('i', { className: 'dealer', title: 'Dealer' }, 'D');
    const root = h('section', { id: `seat-${i + 1}`, className: 'seat', dataset: { player: String(i + 1) } }, cards, h('div', { className: 'plate' }, name, stack, button), deed);
    const bet = h('span', { className: 'seat-bet' });
    return { root, bet, cards, name, stack, deed, button };
  });
  $('#seats').append(...seats.flatMap((s) => [s.root, s.bet]));

  function drawSeats(t: Table, won: Set<Card>): void {
    const here = t.players.flatMap((p, seat) => (p ? [seat] : []));
    const places = seatPlaces(here.length);
    const winners = t.phase === 'over' ? winnersOf(t) : [];
    seats.forEach((el, seat) => {
      const p = playerAt(t, seat);
      el.root.hidden = !p;
      el.bet.hidden = !p?.bet || t.phase === 'over';
      if (!p) return;
      const { x, y } = places[here.indexOf(seat)]!;
      for (const e of [el.root, el.bet]) {
        e.style.setProperty('--x', String(x));
        e.style.setProperty('--y', String(y));
      }
      const up = faceUp(t, seat);
      const cards = p.folded && !up ? [] : p.cards.map((c) => (up ? c : null));
      fill(el.cards, [t.hand, cards, up && [...won]], () => cards.map((c) => cardOf(c, won)));
      el.name.textContent = p.name;
      el.stack.textContent = p.stack === 0 && p.cards.length === 0 ? 'No chips' : chips(p.stack);
      el.deed.textContent = p.left ? 'Left' : p.away ? 'Phone asleep' : t.phase === 'over' ? '' : !p.cards.length && t.phase !== 'lobby' ? 'Next hand' : deedText(p);
      el.bet.textContent = chips(p.bet);
      el.button.hidden = t.phase === 'lobby' || t.button !== seat;
      el.root.classList.toggle('is-turn', t.turn === seat);
      el.root.classList.toggle('is-winner', winners.includes(seat));
      el.root.classList.toggle('is-out', p.left || (t.phase !== 'lobby' && (p.folded || !p.cards.length)));
    });
  }

  const people = $('#people');
  function drawPanel(t: Table): void {
    const { title, text, standings } = panelText(t);
    $('#panel-title').textContent = title;
    $('#panel-text').textContent = text;
    const rows = standings.length ? standings : t.players.flatMap((p, seat) => (p ? [{ seat, name: p.name, net: p.away ? 'Phone asleep' : 'Here' }] : []));
    fill(people, rows, () => rows.map(({ seat, name, net }) => h('li', { dataset: { player: String(seat + 1) } }, h('b', {}, name), h('span', {}, net))));
    $<HTMLSelectElement>('#stack').value = String(t.config.stack);
    $<HTMLSelectElement>('#rise').value = String(t.config.rise);
    $<HTMLButtonElement>('#start').disabled = !canDeal(t);
  }

  function draw(): void {
    const t = table;
    const n = phones.taken.length;
    $('#phone-state').textContent = n === 0 ? 'No players yet' : n === 1 ? '1 player' : `${n} players`;
    $('#phone-state').classList.toggle('badge-accent', n > 0);
    phones.report(t.phase !== 'lobby' && !t.done, t.done ? leaders(t) : []);
    stage.dataset.phase = t.phase;
    $('#panel').hidden = !setup();
    $('#table').hidden = setup();
    $('#stop').hidden = $('#pause').hidden = setup();
    $('#pause').textContent = paused ? 'Carry on' : 'Pause';
    $('#skip').hidden = t.phase !== 'betting';
    $('#invite').hidden = setup() || inLobby || t.players.every(Boolean);
    const line = $('#hand-text');
    line.hidden = t.phase === 'lobby';
    if (setup()) return drawPanel(t);

    line.textContent = paused ? `${handText(t)} · Paused` : handText(t);
    const won = winningCards(t);
    drawSeats(t, won);
    const board = $('#board');
    // Only the new cards are dealt; the ones already there stay put.
    if (drawn.get(board) !== String(t.hand)) board.replaceChildren(...Array.from({ length: 5 }, () => h('span', { className: 'pl-slot' })));
    drawn.set(board, String(t.hand));
    t.board.forEach((c, i) => {
      const at = board.children[i]!;
      if (at.classList.contains('pl-slot')) {
        const card = cardOf(c, won);
        card.style.setProperty('--nth', String(i < 3 ? i : 0));
        at.replaceWith(card);
      } else at.classList.toggle('is-won', won.has(c));
    });
    board.classList.toggle('has-winner', won.size > 0);

    const call = $('#call');
    call.hidden = t.phase !== 'over';
    // Bets still in front of people aren't in the middle yet, but everyone counts them.
    const pots = t.phase === 'over' ? [] : potsOf(t).filter((p) => p.seats.length > 1 || t.phase === 'moving');
    const split = t.players.some((p) => p?.cards.length && p.stack === 0) && pots.length > 1;
    fill($('#pots'), [t.phase, split, pots, potTotal(t)], () =>
      t.phase === 'over' || t.phase === 'lobby' ? [] : split ? pots.map((p, i) => h('span', {}, `${i ? 'Side pot' : 'Main pot'} `, h('b', {}, chips(p.amount)))) : [h('span', {}, 'Pot ', h('b', {}, chips(potTotal(t))))],
    );
    if (t.phase === 'over') {
      const { title, detail } = resultText(t);
      $('strong', call).textContent = title;
      $('span', call).textContent = [detail, afterText(t)].filter(Boolean).join('. ');
    }
  }

  // Sound needs a click or a key on this page first.
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, unlockSound, { once: true });
  if (table.phase === 'lobby') table = step(table, { k: 'config', config });
  schedule();
  draw();
  if (table.phase !== 'lobby') toast('Picking up where you left off');
}
