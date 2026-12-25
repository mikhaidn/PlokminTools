/** The big screen: The Parlor's table, and what everybody's phone does to it. */
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { unlockSound } from '../../src/motion/synth.ts';
import { $ } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { TUNE } from './music.ts';
import { openParlor, type Table } from './parlor.ts';
import { readAsk, sameGame, type Game, type Hold, type News } from './sync.ts';

const SEATS = 8;
/** The game itself, so a reload carries on with it. */
const GAME_KEY = 'plokmin:freecell:game';

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const inLobby = 'plokminLobby' in window.parent && window.parent !== window;
  let table: Table | null = null;
  /** What everybody has, and how often it has changed. */
  let game: Game | null = null;
  let version = 0;
  let solved = false;
  let started = false;
  const held = new Map<number, string[]>();
  /** What the lobby's host wants. By itself, The Parlor's own settings count. */
  let loudness: number | null = null;
  /** Up while nobody has joined, and whenever somebody asks for the code. */
  let inviting = !inLobby;

  const phones = new Phones({
    storageKey: 'plokmin:freecell:room',
    hash: 'cards',
    music: TUNE,
    seats: SEATS,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      if (phones.taken.length === 1) inviting = false;
      tell(seat);
      phones.tell(seat, { k: 'holds', holds: holds() } satisfies News);
      draw();
    },
    left: (seat) => {
      hold(seat, []);
      draw();
    },
    game: (seat, data) => {
      const ask = readAsk(data);
      if (!ask || !table || phones.paused) return tell(seat);
      if (ask.k === 'hold') return hold(seat, ask.cards);
      // Two people moved at once, or it isn't a game: this phone gets the one that counts.
      if (ask.on !== version || !table.follow(ask.game)) return tell(seat);
      hold(seat, []);
      changed(ask.game);
    },
    brokers: (joined) => ($('#phone-state').title = `Pairing services reachable: ${joined}`),
    loudness: (to) => {
      loudness = to;
      table?.loudness?.(to);
    },
    play: () => {
      started = true;
      draw();
    },
  });
  const colours = Array.from({ length: SEATS }, (_, seat) => getComputedStyle(stage).getPropertyValue(`--player-${seat + 1}`).trim());

  const tell = (seat: number) => {
    if (game) phones.tell(seat, { k: 'game', n: version, game } satisfies News);
  };

  function changed(now: Game): void {
    if (!sameGame(now, game)) solved = false;
    game = now;
    version++;
    if (!inLobby) sessionStorage.setItem(GAME_KEY, JSON.stringify(now));
    phones.taken.forEach(tell);
    draw();
  }

  const holds = (): Hold[] => [...held].map(([seat, cards]) => ({ seat, name: playerName(seat), colour: colours[seat]!, cards }));
  function hold(seat: number, cards: string[]): void {
    if (cards.length) held.set(seat, cards);
    else if (!held.delete(seat)) return;
    table?.point(holds());
    for (const s of phones.taken) phones.tell(s, { k: 'holds', holds: holds() } satisfies News);
  }

  function saved(): Game | null {
    try {
      return inLobby ? null : (JSON.parse(sessionStorage.getItem(GAME_KEY) ?? 'null') as Game | null);
    } catch {
      return null;
    }
  }

  openParlor(
    $('#parlor'),
    {
      big: true,
      start: saved(),
      ready: (t) => {
        table = t;
        if (loudness !== null) t.loudness?.(loudness);
        $('#wait').hidden = true;
        changed(t.now());
      },
      changed,
      held: () => undefined,
      won: () => {
        solved = true;
        draw();
        return inLobby;
      },
    },
    () => ($('#wait').textContent = 'The Parlor didn’t open, and FreeCell is played there. Try again in a few minutes.'),
  );

  installPalette([
    musicCommand,
    { id: 'invite', title: 'Show or hide the code to join', enabled: () => !inLobby, run: () => {
      inviting = !inviting;
      draw();
    } },
    { id: 'copy-link', title: 'Copy the link that makes a phone part of the table', run: async () => {
      await navigator.clipboard.writeText(phones.url);
      return 'Link copied. Open it on your phone.';
    } },
  ]);

  function draw(): void {
    const n = phones.taken.length;
    $('#phone-state').textContent = n === 0 ? 'No phones yet' : n === 1 ? '1 phone' : `${n} phones`;
    $('#phone-state').classList.toggle('badge-accent', n > 0);
    $('#panel').hidden = !inviting;
    $('#invite').textContent = inviting ? 'Hide the code' : 'Add a phone';
    // Everybody at the table wins together.
    phones.report((started || (!inLobby && game !== null)) && !solved, solved ? phones.taken : []);
  }
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, () => {
    unlockSound();
    draw();
  }, { once: true });
  draw();
}
