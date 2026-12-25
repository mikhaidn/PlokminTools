/** The big screen: keeps everybody's connection, shows the room, and puts the games on. */
import { answerCode, isCode, newCode } from '../../src/motion/code.ts';
import { host, type Link, type LinkHandlers } from '../../src/motion/link.ts';
import type { LobbyScreen } from '../../src/motion/lobby.ts';
import { drawQr } from '../../src/motion/qr.ts';
import { isSecret, newSecret } from '../../src/motion/room.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { COLOURS, inkOn } from './colours.ts';
import { CROWN, drawFigure } from './figure.ts';
import { openGame } from './frame.ts';
import { gameBy, GAMES } from './games.ts';
import { arrange, DOOR } from './layout.ts';
import { readRoom, readToLobby, type FromLobby, type ToLobby } from './protocol.ts';
import * as R from './room.ts';
import { cardFor, floorText, shortOf, waitingText, winsText, worldText } from './text.ts';

/** Kept in this tab, so a reload doesn't lose the room. */
const KEY = 'plokmin:lobby';
const BEAT_MS = 1000;
/** Long enough for a last message to get out before the connection closes. */
const PARTING_MS = 500;
/** How long the host's phone may be quiet before somebody else becomes host. */
const HOST_AWAY_MS = 8000;
/** Then their figure leaves too. Their place is still theirs if they come back while nobody else has it. */
const GONE_MS = 120_000;

interface Saved {
  secret: string;
  code: string;
  /** Which phone each person is, by their place. */
  ids: [number, string][];
  room: R.Room;
}

function load(): Saved | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null;
    const room = readRoom(s?.room);
    return s && room && isSecret(s.secret) && isCode(s.code) && Array.isArray(s.ids) ? { ...s, room } : null;
  } catch {
    return null;
  }
}

export function startLobby(): void {
  const saved = load();
  const secret = saved?.secret ?? newSecret();
  const code = saved?.code ?? newCode();
  const ids = new Map<number, string>(saved?.ids);
  const links = new Map<number, Link>();
  const quietSince = new Map<number, number>();
  // A game doesn't survive a reload, but the people do. Their phones come back by themselves.
  let room = R.emptyRoom(GAMES[0]!.slug);
  if (saved) {
    room = R.back(saved.room);
    for (const p of room.people) {
      room = R.setHere(room, p.n, false);
      quietSince.set(p.n, performance.now());
    }
  }

  const address = `${location.host}${import.meta.env.BASE_URL}join`;
  const joinUrl = `${location.origin}${import.meta.env.BASE_URL}join/#room=${secret}`;

  const send = (link: Link | undefined, msg: FromLobby, delivery?: 'fast' | 'sure') => link?.send(msg, delivery);
  function part(link: Link, msg: FromLobby): void {
    send(link, msg);
    setTimeout(() => link.close(), PARTING_MS);
  }
  const placeOf = (link: Link) => [...links].find(([, l]) => l === link)?.[0] ?? null;

  /** Every change goes through here: it is kept, drawn, and told to every phone. */
  function set(next: R.Room): void {
    if (next === room) return;
    room = next;
    sessionStorage.setItem(KEY, JSON.stringify({ secret, code, ids: [...ids], room } satisfies Saved));
    for (const [me, link] of links) send(link, { r: 'room', me, room });
    draw();
  }

  // ---------- People ----------

  function enter(link: Link, id: string, name: string): void {
    const known = [...ids].find(([n, x]) => x === id && R.person(room, n))?.[0];
    const n = known ?? R.placeFor(room);
    if (n === null) return send(link, { r: 'full' });
    const before = links.get(n);
    links.set(n, link);
    ids.set(n, id);
    quietSince.delete(n);
    if (before && before !== link) part(before, { r: 'out', why: 'moved' });
    const next = known === undefined ? R.enter(room, n, name) : R.setHere(room, n, true);
    // The same room again is news to a phone that has just come back.
    if (next === room) send(link, { r: 'room', me: n, room });
    else set(next);
  }

  function quiet(link: Link): void {
    const n = placeOf(link);
    if (n === null) return;
    links.delete(n);
    quietSince.set(n, performance.now());
    game?.lost(n);
    set(R.setHere(room, n, false));
    playIfReady();
  }

  function remove(n: number, tell: boolean): void {
    const link = links.get(n);
    links.delete(n);
    ids.delete(n);
    quietSince.delete(n);
    game?.lost(n);
    if (link && tell) part(link, { r: 'out', why: 'removed' });
    set(R.leave(room, n));
    playIfReady();
  }

  setInterval(() => {
    for (const link of links.values()) send(link, { r: 'beat' }, 'fast');
    const now = performance.now();
    for (const [n, since] of quietSince) {
      if (n === room.host && now - since > HOST_AWAY_MS) set(R.passHost(room));
      if (now - since > GONE_MS && !room.seats.includes(n)) remove(n, false);
    }
  }, BEAT_MS);

  // ---------- Games ----------

  interface Running {
    message(n: number, data: unknown): void;
    lost(n: number): void;
    play(players: number): void;
    readonly loaded: boolean;
    close(): void;
  }
  let game: Running | null = null;

  /** Puts a game on. Its page meets the people who are playing as if each of their phones had just connected to it. */
  function run(): Running {
    const seats = room.seats;
    let on: LinkHandlers | null = null;
    let start: ((players: number) => void) | null = null;
    let over = false;
    // One per person for the whole game, so the game sees the same phone again after a dropout.
    const lines = new Map<number, Link>(seats.map((n) => [n, { send: (msg, delivery) => links.get(n)?.send(msg, delivery), close: () => undefined }]));
    const colours = seats.map((n) => COLOURS[n]!);
    const screen: LobbyScreen = {
      colours,
      host(handlers) {
        // After the game's page has finished setting up.
        queueMicrotask(() => {
          if (over) return;
          on = handlers;
          for (const [n, line] of lines) {
            const hello = { t: 'hello', id: ids.get(n) ?? `gone-place-${n}`, name: R.person(room, n)?.name };
            handlers.open(line);
            handlers.message(JSON.stringify(hello), line);
            if (!links.has(n)) handlers.close(line);
          }
          playIfReady();
        });
      },
      onPlay(play) {
        start = play;
      },
      finished(winners) {
        if (!over) set(R.finish(room, winners));
      },
    };
    window.plokminLobby = { screen };
    openGame($('#frame'), gameBy(room.pick));
    return {
      message: (n, data) => {
        const line = lines.get(n);
        if (line) on?.message(data, line);
      },
      lost: (n) => {
        const line = lines.get(n);
        if (line) on?.close(line);
      },
      play: (players) => start?.(players),
      get loaded() {
        return on !== null && start !== null;
      },
      close: () => {
        over = true;
        on = null;
        delete window.plokminLobby;
        $('#frame').replaceChildren();
      },
    };
  }

  function begin(): void {
    const picked = gameBy(R.ahead(room) ?? room.pick);
    if (room.people.length && shortOf(room, picked)) throw new Error(`${picked.name}: ${shortOf(room, picked).toLowerCase()}`);
    const next = R.start(room, picked.seats);
    if (next === room) throw new Error(R.present(room).length ? (R.leading(room).length ? 'It’s a tie. The host’s vote decides.' : 'Nobody has voted yet') : 'Nobody has joined yet');
    game?.close();
    set(next);
    game = run();
  }

  function playNow(): void {
    if (room.phase !== 'ready' || !game?.loaded) return;
    set(R.play(room));
    game.play(room.seats.length);
  }
  const playIfReady = () => R.allReady(room) && playNow();

  function goBack(): void {
    game?.close();
    game = null;
    set(R.back(room));
  }

  // ---------- What phones say ----------

  function heard(n: number, msg: ToLobby): void {
    if (msg.r === 'choose' && GAMES.some((g) => g.slug === msg.game)) return set(R.choose(room, n, msg.game));
    if (msg.r === 'ready') {
      set(R.setReady(room, n));
      return void playIfReady();
    }
    if (msg.r === 'leave') return remove(n, false);
    if (n !== room.host) return;
    if (msg.r === 'voting') set(R.setVoting(room, msg.on));
    else if (msg.r === 'back') goBack();
    else if (msg.r === 'host') set(R.makeHost(room, msg.n));
    else if (msg.r === 'remove') remove(msg.n, true);
    else if (msg.r === 'start' && room.phase === 'ready') playNow();
    else if (msg.r === 'start' && room.phase !== 'play' && R.ahead(room) && !shortOf(room, gameBy(R.ahead(room)!))) begin();
  }

  const handlers: LinkHandlers = {
    open: () => undefined, // the phone says who it is next
    close: quiet,
    message: (data, link) => {
      const msg = readToLobby(data);
      if (msg?.r === 'enter') return enter(link, msg.id, msg.name);
      const n = placeOf(link);
      if (n === null) return;
      if (msg) heard(n, msg);
      else game?.message(n, data);
    },
  };
  void host(secret, { ...handlers, brokers: () => undefined });
  void answerCode(code, secret);

  // ---------- Drawing ----------

  drawQr($<HTMLCanvasElement>('#qr'), joinUrl);
  $('#address').textContent = address;
  $('#code').setAttribute('aria-label', `Room code ${[...code].join(' ')}`);
  $('#code').append(...[...code].map((letter) => h('span', {}, letter)));
  $('#join').textContent = `Join with ${code}`;

  const worlds = new Map(
    GAMES.map((g) => {
      const name = h('strong', {}, g.name);
      const about = h('span', {});
      const el = h('button', { className: 'world', type: 'button', dataset: { cmd: `pick ${g.slug}` }, style: `--focus: ${g.focus}` }, h('img', { src: g.art, alt: '' }), h('span', { className: 'world-tag' }, name, about));
      $('#worlds').append(el);
      return [g.slug, { el, about }] as const;
    }),
  );
  interface Figure {
    el: HTMLElement;
    body: HTMLElement;
    name: HTMLElement;
    wins: HTMLElement;
  }
  const folk = new Map<number, Figure>();

  function figure(n: number): Figure {
    const body = h('span', { className: 'body' });
    const name = h('span', { className: 'name' });
    const wins = h('span', { className: 'wins' });
    const el = h('div', { className: 'person', style: `color: ${COLOURS[n]}; --x: ${DOOR.middle}` }, body, name, wins);
    el.insertAdjacentHTML('afterbegin', CROWN);
    $('#folk').append(el);
    el.getBoundingClientRect(); // so that they walk in from the door
    return { el, body, name, wins };
  }

  function draw(): void {
    const lobby = $('#lobby');
    const choosing = room.phase === 'choose';
    lobby.hidden = !choosing;
    $('#game').hidden = choosing;
    $('#frame').inert = room.phase !== 'play';
    lobby.toggleAttribute('data-voting', room.voting);

    const places = arrange(room, GAMES);
    for (const [slug, { el, about }] of worlds) {
      const box = places.worlds.get(slug)!;
      el.style.setProperty('--x', String(box.x));
      el.style.setProperty('--w', String(box.width));
      el.classList.toggle('is-ahead', places.ahead === slug && room.people.length > 0);
      about.textContent = worldText(room, gameBy(slug));
    }
    for (const [n, f] of folk) {
      if (R.person(room, n)) continue;
      f.el.remove();
      folk.delete(n);
    }
    for (const p of room.people) {
      if (!folk.has(p.n)) folk.set(p.n, figure(p.n));
      const f = folk.get(p.n)!;
      const spot = places.folk.get(p.n)!;
      f.el.style.setProperty('--x', String(spot.x));
      f.el.style.setProperty('--room', String(spot.room));
      f.el.classList.toggle('is-low', spot.low);
      f.el.classList.toggle('is-host', p.n === room.host);
      f.el.classList.toggle('is-away', !p.here);
      f.name.textContent = p.name;
      f.name.classList.toggle('is-long', p.name.length > 8);
      f.wins.textContent = spot.low || spot.crowded ? '' : winsText(p.wins);
      drawFigure(f.body, spot.at ? gameBy(spot.at).prop : null);
    }
    $('#door-text').textContent = room.voting ? 'Not sure yet' : 'Come in';
    $('#floor').textContent = floorText(room);

    const card = cardFor(room);
    $('#card').hidden = !card;
    // A game without a winner has an ending of its own to look at, so this stays out of its way.
    $('#card').classList.toggle('is-strip', room.phase === 'over' && !room.winners.length);
    $('#card-title').textContent = card?.title ?? '';
    $('#card-detail').textContent = card?.detail ?? '';
    const shown = room.phase === 'ready' ? room.seats : [];
    $('#card-people').replaceChildren(
      ...shown.flatMap((n) => {
        const p = R.person(room, n);
        const ready = room.ready.includes(n);
        return p ? [h('li', { className: ready ? 'is-ready' : '', style: `background: ${COLOURS[n]}; color: ${inkOn(n)}` }, `${p.name}${ready ? ' ✓' : p.here ? '' : ' (away)'}`)] : [];
      }),
    );
    $('#join').hidden = R.placeFor(room) === null;
    const waiting = room.phase === 'play' ? waitingText(room) : '';
    $('#next').hidden = !waiting;
    $('#next').textContent = waiting;
  }

  // ---------- Commands ----------

  function someone(name: string): number {
    const found = room.people.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
    if (!found) throw new Error(room.people.length ? `Nobody here is called that. In the room: ${room.people.map((p) => p.name).join(', ')}` : 'Nobody has joined yet');
    return found.n;
  }

  installPalette(
    [
      { id: 'pick', title: 'Pick the next game', args: `<${GAMES.map((g) => g.slug).join(' | ')}>`, run: (a) => {
        const picked = GAMES.find((g) => g.slug === a.trim() || g.name.toLowerCase() === a.trim().toLowerCase());
        if (!picked) throw new Error(`Pick one of: ${GAMES.map((g) => g.name).join(', ')}`);
        if (room.phase !== 'choose') throw new Error('Go back to the lobby first');
        if (room.voting) throw new Error('Everyone is voting on their phones. End the vote to pick here.');
        set({ ...room, pick: picked.slug });
      } },
      { id: 'vote', title: 'Let everyone vote for the next game', args: '<on | off>', run: (a) => {
        if (a !== 'on' && a !== 'off') throw new Error('The vote is on or off');
        set(R.setVoting(room, a === 'on'));
      } },
      { id: 'start', title: 'Start the game', run: () => {
        if (room.phase === 'play') throw new Error('A game is on. Go back to the lobby first.');
        if (room.phase === 'ready') playNow();
        else begin();
      } },
      { id: 'back', title: 'Back to the lobby', enabled: () => room.phase !== 'choose', run: goBack },
      { id: 'host', title: 'Make someone the host', args: '<name>', run: (a) => set(R.makeHost(room, someone(a))) },
      { id: 'remove', title: 'Take someone out of the room', args: '<name>', run: (a) => remove(someone(a), true) },
      { id: 'copy-link', title: 'Copy the link for phones', run: async () => {
        await navigator.clipboard.writeText(joinUrl);
        return 'Link copied. Anyone who has it can join.';
      } },
      { id: 'sound', title: 'Allow the games to make sound', gesture: true, run: () => void ($('#sound').hidden = true) },
    ],
    { keymap: [{ key: 'Escape', run: 'back', when: 'playing' }], when: (cond) => cond === 'playing' && room.phase !== 'choose' },
  );

  // Browsers keep a page silent until somebody has touched it, and here everybody is holding a phone instead.
  $('#sound').hidden = navigator.userActivation?.hasBeenActive ?? true;
  document.addEventListener('pointerup', () => ($('#sound').hidden = true), { once: true });

  const stayAwake = () => void navigator.wakeLock?.request('screen').catch(() => undefined);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && stayAwake());
  stayAwake();
  draw();
}
