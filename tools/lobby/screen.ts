/** The big screen: keeps everybody's connection, shows the room, and puts the games on. */
import { checkCommands, checking } from '../../src/camera/camera-check.ts';
import { CameraKeeper } from '../../src/camera/keeper.ts';
import { answerCode, isCode, newCode } from '../../src/motion/code.ts';
import { comId, isComId, SKILLS } from '../../src/motion/com.ts';
import { helpLine, isPadId, ownPads, padId, Steps, watchPads, type PadGame, type PadMoment, type PadSource } from '../../src/motion/gamepad.ts';
import { HALF_NAMES, HALVES, halfId, halfNumber, halfOfId, Keyboard, keyHelp, keyWords, type Half } from '../../src/motion/keyboard.ts';
import { host, type Link, type LinkHandlers } from '../../src/motion/link.ts';
import type { Aside, AsideResult, GameOptions, LobbyScreen } from '../../src/motion/lobby.ts';
import { music, setMusic } from '../../src/motion/music.ts';
import { drawQr } from '../../src/motion/qr.ts';
import { isSecret, newSecret } from '../../src/motion/room.ts';
import { setLoudness, soundAllowed, tone, unlockSound, watchSound } from '../../src/motion/synth.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { COLOURS, inkOn } from './colours.ts';
import { drawOptions, drawPeople } from './controls.ts';
import { CROWN, drawFigure, drawHeads } from './figure.ts';
import { openGame } from './frame.ts';
import { ANY_GAME, gameBy, GAMES, handsFree, LOUDNESS, optionOf, posterBy, POSTERS, settingsFor, SKILL, SOUND } from './games.ts';
import { arrange } from './layout.ts';
import { TUNE } from './music.ts';
import { keyTexts, padMenu, stepIn, type PadMenu } from './pads.ts';
import { readRoom, readToLobby, type FromLobby, type ToLobby } from './protocol.ts';
import * as R from './room.ts';
import { alwaysNow, cardFor, floorText, lineupText, menuFor, mouseKeys, musicNow, optionsNow, pictureOf, shortOf, SKIP, soundNow, waitingText, winsText, worldText } from './text.ts';

/** What can be picked: a poster, or one of several games on it. */
const CHOICES = POSTERS.flatMap((p) => (p.which ? [p, ...p.games] : [p]));
/** Kept in this tab, so a reload doesn't lose the room. */
const KEY = 'plokmin:lobby';
const BEAT_MS = 1000;
/** Long enough for a last message to get out before the connection closes. */
const PARTING_MS = 500;
/** Pairing services are tried for this long before the screen says that phones can't get in. */
const OFFLINE_MS = 10_000;
/** With this many playing, a game needs the whole screen. */
const CROWD = 6;
/** How long the host's phone may be quiet before somebody stands in as host. */
const HOST_AWAY_MS = 8000;
/** Then their figure leaves too. Their place is still theirs if they come back while nobody else has it. */
const GONE_MS = 120_000;
/** Whoever owns the host's role is given longer, so a phone in a pocket doesn't cost them the role. */
const OWNER_GONE_MS = 30 * 60_000;
/** What a game's buttons do is said for this long once it has started. */
const HELP_MS = 9000;
/** A page that has only just got its sound needs a moment. */
const DING_MS = 80;
/** How a game within a game went is said for this long. */
const ASIDE_MS = 4000;
/** Longer than a click takes. */
const CLICK_MS = 400;
const NOTE_MS = 6000;
/** Buttons that were still being hammered when a game ended don't start the next one. */
const CALM_MS = 1500;
/** During a game, the button for the mouse is gone this long after it last moved. */
const MOUSE_MS = 3000;
/** The last one to press sees which player they are for this long. */
const LINED_UP_MS = 1400;
/** Between games the camera waits this long for another one that wants it. */
const CAMERA_MS = 2 * 60_000;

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

/** Returns whether the page could reload now without anybody noticing: the people are kept, a game isn't. */
export function startLobby(): () => boolean {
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
    // It may be from before a deploy that took this game away.
    if (!posterBy(room.pick)) room = R.pick(room, GAMES[0]!.slug);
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
  const loudness = () => LOUDNESS[soundNow(room).value]!;
  const withMusic = () => musicNow(room).value === 'on';
  const tune = music(TUNE);
  const placeOf = (link: Link) => [...links].find(([, l]) => l === link)?.[0] ?? null;

  const keep = () => sessionStorage.setItem(KEY, JSON.stringify({ secret, code, ids: [...ids], room } satisfies Saved));
  // Before anybody is in, too: this page may reload itself just after somebody has scanned the code.
  keep();

  /** Everybody the game should know: the players, and whoever watches it on their phone. */
  const onPhones = () => [...room.seats, ...R.watchers(room).map((p) => p.n)];

  /** Every change goes through here: it is kept, drawn, and told to every phone. */
  function set(next: R.Room): void {
    if (next === room) return;
    room = next;
    settleLineup();
    seatComs();
    keep();
    for (const [me, link] of links) send(link, { r: 'room', me, room });
    game?.pause(room.paused);
    game?.setLoudness(loudness(), withMusic());
    for (const n of onPhones()) game?.seat(n);
    draw();
  }

  let settling: ReturnType<typeof setTimeout> | undefined;
  /** Once everybody has pressed, nobody has to say that it is done. */
  function settleLineup(): void {
    clearTimeout(settling);
    if (R.allLinedUp(room)) settling = setTimeout(() => set(R.closeLineup(room)), LINED_UP_MS);
  }

  // ---------- People ----------

  /** Computer players have no phone, but to a game they are one more connection. */
  const SILENT: Link = { send: () => undefined, close: () => undefined };
  function seatComs(): void {
    const chosen = room.options[(room.outer ?? room).pick]?.[SKILL.id];
    const skill = SKILLS.find((s) => s === chosen) ?? 'normal';
    for (const { n, com } of room.people) {
      if (!com) continue;
      ids.set(n, comId(n, skill));
      links.set(n, SILENT);
    }
    for (const [n, id] of ids) {
      if (!isComId(id) || R.person(room, n)?.com) continue;
      ids.delete(n);
      links.delete(n);
    }
  }

  function enter(link: Link, id: string, name: string): void {
    const pad = isPadId(id);
    const known = [...ids].find(([n, x]) => x === id && R.person(room, n))?.[0] ?? (pad ? null : R.comingBack(room, name)) ?? undefined;
    const n = known ?? R.placeFor(room);
    if (n === null) return send(link, { r: 'full' });
    const playing = room.seats.includes(n);
    const before = links.get(n);
    links.set(n, link);
    ids.set(n, id);
    quietSince.delete(n);
    if (before && before !== link) part(before, { r: 'out', why: 'moved' });
    const next = known === undefined ? R.enter(room, n, name, pad, halfOfId(id)) : R.setHere(room, n, true);
    // The same room again is news to a phone that has just come back.
    if (next === room) send(link, { r: 'room', me: n, room });
    else set(R.joinIn(next, n));
    if (!pad) return;
    // A phone says hello to the game by itself.
    if (playing) game?.meet(n);
    else if (room.phase === 'play' && room.seats.includes(n)) sayButtons();
  }

  function quiet(link: Link): void {
    const n = placeOf(link);
    if (n === null) return;
    links.delete(n);
    quietSince.set(n, performance.now());
    behind?.game.lost(n);
    game?.lost(n);
    set(R.setHere(room, n, false));
    playIfReady();
  }

  function remove(n: number, tell: boolean): void {
    const link = links.get(n);
    const half = halfOfId(ids.get(n) ?? '');
    if (half) keyboard.leave(half);
    links.delete(n);
    ids.delete(n);
    quietSince.delete(n);
    behind?.game.lost(n);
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
      if (now - since > (n === room.owner ? OWNER_GONE_MS : GONE_MS) && !R.isPlaying(room, n)) remove(n, false);
    }
  }, BEAT_MS);

  // ---------- Games ----------

  interface Running {
    /** Somebody plays too, from now on, or watches on their phone. */
    seat(n: number): void;
    message(n: number, data: unknown): void;
    lost(n: number): void;
    /** Somebody without a page of their own is back. */
    meet(n: number): void;
    play(players: number, options: GameOptions): void;
    pause(on: boolean): void;
    setLoudness(to: number, music: boolean): void;
    act(id: string): void;
    readonly loaded: boolean;
    close(): void;
  }
  let game: Running | null = null;
  /** The game that has put another one on, and waits for it. */
  let behind: { game: Running; options: GameOptions; pad: typeof padGame; done(result: AsideResult | null): void } | null = null;

  /** What each gamepad's connection would be, if it needed one, by its number. */
  const padLinks = new Map<number, Link>();
  const steps = new Map<number, Steps>();
  /** The row of the host's menu that is marked. */
  let row = 0;
  /** Which host has the settings open in the lobby, with a gamepad. */
  let settingsOf: number | null = null;
  let padGame: Pick<PadGame, 'help' | 'gentle'> = { help: [] };
  const keyboard = new Keyboard();
  /** The keyboard counts as one or two of them. */
  const allPads: PadSource = () => [...ownPads(), ...keyboard.pads(performance.now())];
  let helpUntil = 0;
  let calmAt = 0;
  /** Who has played what with a gamepad. */
  const knows = new Set<string>();
  const padsPlaying = () => room.seats.flatMap((n) => (R.person(room, n)?.pad ? [R.person(room, n)!] : []));
  /** On from the first camera game to the last, so that people go through the check once. */
  const camera = new CameraKeeper({ into: () => $(behind ? '#aside' : '#frame') });
  window.plokminCamera = camera;
  let cameraRest: ReturnType<typeof setTimeout> | undefined;
  /** Somebody uses the mouse at this screen, or touches it. They may be nobody in the room. */
  let mouse = false;
  let mouseRest: ReturnType<typeof setTimeout> | undefined;
  /** Where they have opened the menu. It closes by itself once it is for something else. */
  let menuIn: 'lobby' | 'game' | null = null;
  const menuOpen = () => (menuIn === 'lobby' ? room.phase === 'choose' : menuIn === 'game' && R.running(room) && room.paused);
  /** Said on the big screen when a game's page doesn't open. */
  let trouble = '';

  /** Puts a game on. Its page meets the people who are playing as if each of their phones had just connected to it. */
  function run(): Running {
    const place = $(behind ? '#aside' : '#frame');
    const chairs = room.chairs;
    let on: LinkHandlers | null = null;
    let start: ((players: number, options: GameOptions) => void) | null = null;
    let hold: ((on: boolean) => void) | null = null;
    let held = false;
    let act: ((id: string) => void) | null = null;
    let loud: ((to: number, music: boolean) => void) | null = null;
    let over = false;
    // One per person for the whole game, so the game sees the same phone again after a dropout.
    const lines = new Map<number, Link>();
    function seat(n: number): void {
      if (lines.has(n)) return;
      // While another game is on over this one, the phones are in that one.
      lines.set(n, { send: (msg, delivery) => (game === running ? links.get(n)?.send(msg, delivery) : undefined), close: () => undefined });
      meet(n);
    }
    onPhones().forEach(seat);
    const colours = chairs.map((n) => COLOURS[n]!);
    function meet(n: number): void {
      const line = lines.get(n);
      if (!on || !line) return;
      const hello = { t: 'hello', id: ids.get(n) ?? `gone-place-${n}`, name: R.person(room, n)?.name };
      on.open(line);
      on.message(JSON.stringify(hello), line);
      if (!links.has(n)) on.close(line);
    }
    const screen: LobbyScreen = {
      colours,
      host(handlers) {
        // The mouse over a game is the game's, so its page has to say that it moves. So are the keys.
        const page = place.querySelector('iframe')?.contentWindow;
        if (page) watchMouse(page);
        if (page) watchKeys(page);
        // After the game's page has finished setting up.
        queueMicrotask(() => {
          if (over) return;
          on = handlers;
          for (const n of lines.keys()) meet(n);
          playIfReady();
        });
      },
      seatOf: (link) => chairs.indexOf([...lines].find(([, line]) => line === link)![0]),
      onPlay(play) {
        start = play;
      },
      onAction(run) {
        act = run;
      },
      onLoudness(set) {
        loud = set;
        set(loudness(), withMusic());
      },
      onPause(pause) {
        hold = pause;
      },
      finished(winners, scores = []) {
        if (over) return;
        calmAt = performance.now() + CALM_MS;
        set(R.finish(room, winners));
        const { outer } = room;
        if (!outer) return;
        const seatIn = (n: number) => outer.chairs.indexOf(n);
        const result: AsideResult = {
          winners: room.winners.map(seatIn),
          scores: new Map(room.seats.flatMap((n) => (scores[chairs.indexOf(n)] === undefined ? [] : [[seatIn(n), scores[chairs.indexOf(n)]!]]))),
        };
        setTimeout(() => game === running && endAside(result), ASIDE_MS);
      },
      aside: (ask) => (game === running ? putAside(ask, chairs) : Promise.resolve(null)),
      pads: () => (!over && room.phase === 'play' && !room.paused ? allPads() : []),
      padHelp(help, gentle) {
        if (over) return;
        padGame = { help, ...(gentle && { gentle }) };
        draw();
      },
    };
    window.plokminLobby = { screen };
    padGame = { help: [] };
    trouble = '';
    openGame(place, gameBy(room.pick), {
      answered: () => on !== null,
      failed: () => {
        if (behind) return endAside(null);
        trouble = `${gameBy(room.pick).name} didn’t open. Pick another game, or try again in a minute.`;
        draw();
      },
    });
    const running: Running = {
      seat,
      message: (n, data) => {
        const line = lines.get(n);
        if (line) on?.message(data, line);
      },
      lost: (n) => {
        const line = lines.get(n);
        if (line) on?.close(line);
      },
      meet,
      play: (players, options) => start?.(players, options),
      pause: (on) => {
        // Until it starts there is nothing to hold still, but the start waits.
        const now = on && room.phase === 'play';
        if (now !== held) hold?.((held = now));
      },
      setLoudness: (to, music) => loud?.(to, music),
      act: (id) => act?.(id),
      get loaded() {
        return on !== null && start !== null;
      },
      close: () => {
        over = true;
        on = null;
        delete window.plokminLobby;
        camera.takeBack();
        place.replaceChildren();
      },
    };
    return running;
  }

  /** Puts another game on over the one that asks. */
  function putAside(ask: Aside, chairs: readonly number[]): Promise<AsideResult | null> {
    const next = GAMES.some((g) => g.slug === ask.game) ? R.aside(room, ask.game, ask.seats.flatMap((seat) => chairs[seat] ?? [])) : room;
    if (next === room || !game) return Promise.resolve(null);
    const from = game;
    return new Promise((done) => {
      behind = { game: from, options: ask.options, pad: padGame, done };
      game = null;
      set(next);
      putOn();
    });
  }

  function endAside(result: AsideResult | null): void {
    if (!behind) return;
    const { game: outer, pad, done } = behind;
    behind = null;
    game?.close();
    game = outer;
    padGame = pad;
    trouble = '';
    set(R.resume(room));
    // Phones open the game's page again and introduce themselves. Gamepads have no page.
    for (const { n } of padsPlaying()) game.meet(n);
    letIn();
    done(result);
  }

  function begin(): void {
    const picked = gameBy(R.ahead(room) ?? room.pick);
    if (room.people.length && shortOf(room, picked)) throw new Error(`${picked.name}: ${shortOf(room, picked).toLowerCase()}`);
    const next = R.start(room, picked.seats);
    if (next === room) throw new Error(R.present(room).length ? (R.leading(room).length ? 'It’s a tie. The host’s vote decides.' : 'Nobody has voted yet') : 'Nobody has joined yet');
    game?.close();
    set(next);
    putOn();
  }

  function putOn(): void {
    const bare = handsFree(gameBy(room.pick), room.seats.length, room.options[room.pick]);
    // Nobody wants to be watched while they play cards.
    if (!bare) camera.turnOff();
    game = run();
    // Whoever has played it knows the buttons already.
    const known = padsPlaying().filter(({ n }) => knows.has(`${n} ${room.pick}`)).map(({ n }) => n);
    set((bare ? room.seats : known).reduce(R.setReady, room));
  }

  /** What the buttons of gamepads do in this game, for a while. */
  function sayButtons(): void {
    helpUntil = performance.now() + HELP_MS;
    setTimeout(draw, HELP_MS + 50);
    draw();
  }

  /** Whoever had to wait. */
  const letIn = () => set(R.present(room).reduce((r, p) => R.joinIn(r, p.n), room));

  function playNow(): void {
    if (room.phase !== 'ready' || !game?.loaded) return;
    set(R.play(room));
    sayButtons();
    for (const p of padsPlaying()) knows.add(`${p.n} ${room.pick}`);
    const settings = settingsFor(gameBy(room.pick), room.seats.length, room.options[room.pick]);
    game.play(room.seats.length, behind?.options ?? Object.fromEntries(settings.map(({ option, value }) => [option.id, value])));
    letIn();
  }
  const playIfReady = () => R.allReady(room) && playNow();

  function startOver(): void {
    const next = R.again(room);
    if (next === room) throw new Error('Nobody is playing');
    const short = shortOf(next, gameBy(next.pick), next.seats.length);
    if (short) throw new Error(`${gameBy(next.pick).name}: ${short.toLowerCase()}`);
    game?.close();
    game = null;
    set(next);
    putOn();
  }

  function setPaused(on: boolean): void {
    set(R.pause(room, on));
    playIfReady();
  }

  function doAction(id: string): void {
    if (id === SKIP && behind) return endAside(null);
    const actions = room.phase === 'play' ? (gameBy(room.pick).actions ?? []) : [];
    if (!actions.some((a) => a.id === id)) throw new Error(actions.length ? `Choose one of: ${actions.map((a) => a.id).join(', ')}` : 'There is nothing like that to do now');
    setPaused(false);
    game?.act(id);
  }

  function setLineup(to: 'open' | 'done' | 'cancel'): void {
    if (to === 'open') menuIn = null;
    set(to === 'open' ? R.openLineup(room) : to === 'done' ? R.closeLineup(room) : R.cancelLineup(room));
  }

  function setMenu(open: boolean): void {
    const running = R.running(room);
    if (open && room.phase === 'over') throw new Error('The game is over. Start another one, or go back to the lobby.');
    menuIn = open ? (running ? 'game' : 'lobby') : null;
    if (running) setPaused(open);
    draw();
    if (open) $('#menu-close').focus();
  }

  function setOption(slug: string, id: string, value: string): void {
    const option = optionOf(slug, id);
    if (!option) throw new Error(`${posterBy(slug)?.name ?? slug} has no option called ${id}`);
    if (!option.values.some((v) => v.value === value)) throw new Error(`Choose ${option.values.map((v) => v.value).join(', ')}`);
    set(R.setOption(room, slug, id, value));
    if (slug === ANY_GAME && id === SOUND.id) ding();
  }

  /** So that the host hears how loud that is, also while the game is held. */
  function ding(): void {
    setLoudness(loudness());
    unlockSound();
    setTimeout(() => {
      if (soundAllowed()) tone(660, 640, 0.35, 0.3, 'triangle');
      else if (loudness()) toast('Click here or press a key once, so that this screen may make sound', NOTE_MS);
    }, DING_MS);
  }

  function goBack(): void {
    behind?.game.close();
    behind = null;
    game?.close();
    game = null;
    set(R.back(room));
  }

  // ---------- What phones say ----------

  /** A phone only offers what can be done, but by the time it asks, somebody may have left. */
  function attempt(run: () => void): void {
    try {
      run();
    } catch (e) {
      console.info(e);
    }
  }

  function heard(n: number, msg: ToLobby): void {
    if (msg.r === 'choose' && posterBy(msg.game)) return set(R.choose(room, n, msg.game));
    if (msg.r === 'ready') {
      set(R.setReady(room, n));
      return void playIfReady();
    }
    if (msg.r === 'leave') return remove(n, false);
    if (msg.r === 'here') return set(room.lineup ? R.lineUp(room, n) : R.person(room, n)?.out ? R.joinIn(R.comeIn(room, n), n) : room);
    if (n !== room.host) return;
    if (msg.r === 'voting') set(R.setVoting(room, msg.on));
    else if (msg.r === 'back') goBack();
    else if (msg.r === 'pause') setPaused(msg.on);
    else if (msg.r === 'lineup') setLineup(msg.to);
    else if (msg.r === 'again') attempt(startOver);
    else if (msg.r === 'act') attempt(() => doAction(msg.id));
    else if (msg.r === 'option') attempt(() => setOption(msg.game, msg.id, msg.value));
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
      if (msg?.r === 'enter') return isPadId(msg.id) || isComId(msg.id) ? undefined : enter(link, msg.id, msg.name);
      const n = placeOf(link);
      if (n === null) return;
      if (msg) heard(n, msg);
      else game?.message(n, data);
    },
  };
  // ---------- The mouse at this screen ----------

  function watchMouse(at: Window): void {
    let last = '';
    const seen = (e: PointerEvent) => {
      const spot = `${e.screenX} ${e.screenY}`;
      // Browsers also say that it moves when the page moves under it.
      const moved = e.type === 'pointerdown' || (last !== '' && last !== spot);
      last = spot;
      if (moved) mouseMoved();
    };
    for (const type of ['pointermove', 'pointerdown'] as const) at.addEventListener(type, seen, { capture: true, passive: true });
  }
  watchMouse(window);

  function mouseMoved(): void {
    $('#mouse-menu').classList.add('is-awake');
    clearTimeout(mouseRest);
    mouseRest = setTimeout(() => $('#mouse-menu').classList.remove('is-awake'), MOUSE_MS);
    if (mouse) return;
    mouse = true;
    draw();
  }

  // ---------- Gamepads at this screen ----------

  watchPads(allPads, {
    moment(index, m) {
      const link = padLinks.get(index);
      const n = link && placeOf(link);
      if (n === undefined || n === null) {
        if (m.down.size) padIn(index);
      } else padMoment(n, m);
    },
    gone(index) {
      const link = padLinks.get(index);
      padLinks.delete(index);
      if (link) quiet(link);
    },
  });

  /** Nobody asks for its name: there is nothing to type it with. */
  function padIn(index: number): void {
    const link: Link = { ...SILENT };
    padLinks.set(index, link);
    enter(link, padId(index), `Pad ${index + 1}`);
  }

  function padMoment(n: number, m: PadMoment): void {
    if (!steps.has(n)) steps.set(n, new Steps());
    const way = steps.get(n)!.feed(m);
    // What a host's gamepad can do and the buttons for the mouse are in the same place, for whichever was used last.
    if (mouse && n === room.host && (m.down.size || way)) {
      mouse = false;
      draw();
    }
    const menu = padMenu(room, n, settingsOf === n);
    if (room.phase === 'over' && m.t < calmAt) return;
    const key = menu.keys.find((k) => m.pressed(k.key));
    if (key) {
      settingsOf = key.say || settingsOf === n ? null : n;
      row = 0;
      return key.say ? heard(n, key.say) : draw();
    }
    if (!way) return;
    const { at, say } = stepIn(menu, n === room.host ? row : 0, way);
    if (n === room.host) row = at;
    if (say) heard(n, say);
    draw();
  }

  // ---------- The keyboard at this screen, which is one gamepad or two ----------

  function keysIn(half: Half): void {
    const link: Link = { ...SILENT };
    keyboard.join(half);
    padLinks.set(halfNumber(half), link);
    enter(link, halfId(half), HALF_NAMES[half]);
    if (placeOf(link) !== null) return;
    padLinks.delete(halfNumber(half));
    keyboard.leave(half);
    throw new Error('The room is full');
  }

  /** Whether keys are for something else now: a menu, a box to type in, a question. */
  const keysElsewhere = (e: KeyboardEvent, at: Window) => {
    const target = e.target as Element | null;
    return e.ctrlKey || e.metaKey || e.altKey || menuOpen() || checking() || !!target?.closest?.('input, select, textarea, [contenteditable]') || !!document.querySelector('dialog[open]') || !!at.document.querySelector('dialog[open]');
  };

  /** Before anything on the page hears of them, so that Space doesn't press a button as well. */
  function watchKeys(at: Window): void {
    const mine = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    at.addEventListener('keydown', (e) => {
      if (!keyboard.halves.size || keysElsewhere(e, at)) return;
      if (e.code === 'Escape' && R.running(room)) {
        mine(e);
        return setMenu(true);
      }
      const joins = keyboard.invites(e.code) && room.phase === 'choose' && R.placeFor(room) !== null;
      if (!joins && !keyboard.has(e.code)) return;
      mine(e);
      allowSound();
      if (joins) keysIn('right');
      else if (!e.repeat) keyboard.press(e.code, performance.now());
    }, true);
    at.addEventListener('keyup', (e) => {
      if (keyboard.has(e.code) && !keysElsewhere(e, at)) mine(e);
      keyboard.release(e.code, performance.now());
    }, true);
    at.addEventListener('blur', () => keyboard.clear());
  }
  watchKeys(window);

  const wayIn = $('#way-in').textContent;
  let offline: ReturnType<typeof setTimeout> | undefined;
  function reachable(brokers: number): void {
    clearTimeout(offline);
    if (brokers) $('#way-in').textContent = wayIn;
    else offline = setTimeout(() => ($('#way-in').textContent = 'Phones can’t join: this screen seems offline'), OFFLINE_MS);
  }
  reachable(0);
  void host(secret, { ...handlers, brokers: reachable });
  void answerCode(code, secret);

  // ---------- Drawing ----------

  for (const id of ['#qr', '#join-qr']) drawQr($<HTMLCanvasElement>(id), joinUrl);
  for (const id of ['#address', '#join-address']) $(id).append(location.host, h('wbr'), address.slice(location.host.length));
  $('#join-code').textContent = code;
  $('#code').setAttribute('aria-label', `Room code ${[...code].join(' ')}`);
  $('#code').append(...[...code].map((letter) => h('span', {}, letter)));

  const worlds = new Map(
    POSTERS.map((g) => {
      const name = h('strong', {}, g.name);
      const about = h('span', {});
      const voters = h('span', { className: 'voters' });
      const img = h('img', { src: g.art, alt: '' });
      const el = h('button', { className: 'world', type: 'button', dataset: { cmd: `pick ${g.slug}` }, style: `--focus: ${g.focus}` }, img, h('span', { className: 'world-tag' }, name, about), voters);
      $('#worlds').append(el);
      return [g.slug, { poster: g, el, img, about, voters }] as const;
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
    const el = h('div', { className: 'person', style: `color: ${COLOURS[n]}; --x: 1700` }, body, name, wins);
    el.insertAdjacentHTML('afterbegin', CROWN);
    $('#folk').append(el);
    el.getBoundingClientRect(); // so that they walk in
    return { el, body, name, wins };
  }

  /** The menu of whoever holds a gamepad, on the big screen because they have no other. */
  function drawPadMenu(into: HTMLElement, menu: PadMenu | null, half?: Half, note = ''): void {
    into.hidden = !menu?.keys.length && !menu?.rows.length;
    if (!menu || into.hidden) return into.replaceChildren();
    const at = menu.poster === undefined ? Math.min(row, menu.rows.length - 1) : -1;
    into.replaceChildren(
      ...(menu.rows.length ? [h('ul', {}, ...menu.rows.map((r, i) => h('li', { className: i === at ? 'is-marked' : '' }, h('span', {}, r.name), h('strong', {}, r.value))))] : []),
      ...(note ? [h('p', {}, note)] : []),
      h('p', { className: 'pad-keys' }, ...keyTexts(menu, half).map((text) => h('span', {}, text))),
    );
  }

  /** The menu for the mouse: what the host's phone has, and in the lobby what can be chosen before a game. */
  function drawMenu(): void {
    const open = menuOpen();
    if (!open) menuIn = null;
    $('#menu').hidden = !open;
    $('#lobby').inert = $('#game').inert = open || !!room.lineup;
    if (!open) return;
    const menu = menuFor(room, room.host);
    $('#menu-title').textContent = menu?.title ?? 'Settings';
    $('#menu-close').textContent = menu?.close ?? 'Done';
    $('#menu-start').hidden = !menu?.start;
    $('#menu-start').textContent = menu?.start ?? '';
    $('#menu-actions').hidden = !menu?.actions.length;
    $('#menu-actions').replaceChildren(...(menu?.actions ?? []).map((a) => h('button', { type: 'button', className: 'line-button', dataset: { cmd: `do ${a.id}` } }, a.name)));
    drawOptions($('#menu-options'), optionsNow(room), ({ option }, value) => `option ${option.id} ${value}`);
    drawOptions($('#menu-sound'), alwaysNow(room), ({ option }, value) => `option ${option.id} ${value}`);
    $('#menu-note').hidden = !menu?.note;
    $('#menu-note').textContent = menu?.note ?? '';
    $('#menu-ends').hidden = !menu;
    $('#menu-ends').classList.toggle('is-one', !menu?.again);
    $('#menu-again').hidden = !menu?.again;
    $('#menu-again').textContent = menu?.again?.text ?? '';
    $<HTMLButtonElement>('#menu-again').disabled = !menu?.again?.enabled;
    $('#menu-back').textContent = menu?.back ?? '';
    $('#menu-lineup').hidden = !R.canLineUp(room);
    $('#menu-nobody').hidden = room.people.length > 0;
    drawPeople($('#menu-people'), room, room.people, { may: true, cmd: (does, p) => `${does} #${p.n + 1}` });
  }

  /** Everybody in the order they have pressed, and then whoever hasn't. */
  function drawLineup(): void {
    const { lineup } = room;
    $('#lineup').hidden = !lineup;
    if (!lineup) return;
    const pads = R.people(room).filter((p) => p.pad);
    const keys = pads.flatMap((p) => (p.keys ? [keyWords(p.keys, 'A')] : []));
    const kinds = [...(pads.some((p) => !p.keys) ? ['A on a gamepad'] : []), ...(keys.length ? [`${keys.join(' or ')} on the keyboard`] : [])];
    const { title, detail } = lineupText(room, kinds);
    $('#lineup-title').textContent = title;
    $('#lineup-detail').textContent = detail;
    const rest = R.people(room).filter((p) => !lineup.includes(p.n));
    $('#lineup-people').replaceChildren(
      ...[...lineup.flatMap((n) => R.person(room, n) ?? []), ...rest].map((p) => {
        const at = lineup.indexOf(p.n);
        return h('li', { className: at < 0 ? '' : 'is-in', style: `--them: ${COLOURS[p.n]}; --on-them: ${inkOn(p.n)}` }, h('strong', {}, at < 0 ? '–' : String(at + 1)), h('span', {}, p.name));
      }),
    );
    $<HTMLButtonElement>('#lineup-done').disabled = !lineup.length;
  }

  function drawMouse(): void {
    const { start, vote, back } = mouseKeys(room);
    $('#lobby').classList.toggle('has-mouse', mouse);
    $('#mouse-keys').hidden = !mouse;
    $('#card-mouse').hidden = !mouse || !back;
    for (const id of ['#mouse-start', '#card-start']) {
      $(id).hidden = !start;
      $(id).textContent = start?.text ?? '';
      $<HTMLButtonElement>(id).disabled = !start?.enabled;
    }
    $('#mouse-vote').hidden = !vote;
    $('#mouse-vote').textContent = vote === 'close' ? 'End the vote' : 'Hold a vote';
    $('#mouse-vote').dataset.cmd = `vote ${vote === 'close' ? 'off' : 'on'}`;
    $('#mouse-keyboard').hidden = keyboard.halves.has('left') || R.placeFor(room) === null;
    $('#mouse-second').hidden = !keyboard.halves.has('left') || keyboard.halves.has('right') || R.placeFor(room) === null;
    $('#mouse-menu').hidden = !R.running(room);
  }

  /** One line for everybody who has a gamepad, and one for each half of the keyboard. */
  function drawPadHelp(hosted: boolean): void {
    const playing = padsPlaying();
    const kinds = [...(playing.some((p) => !p.keys) ? [null] : []), ...playing.flatMap((p) => p.keys ?? [])];
    const menu = hosted && room.phase === 'play';
    $('#pad-help').replaceChildren(
      ...kinds.map((half) => {
        const line = [helpLine(half ? keyHelp(half, padGame.help) : padGame.help), ...(half || menu ? [`${half ? 'Esc' : 'Start'}: menu`] : [])].join(' · ');
        const who = half ? HALF_NAMES[half] : 'Gamepad';
        // "WASD: aim" says whose line it is already.
        return h('span', {}, ...(kinds.length < 2 ? [line] : [h('strong', {}, who), line.startsWith(who) ? line.slice(who.length) : ` ${line}`]));
      }),
    );
  }

  /** Most browsers keep a page silent until somebody has touched it, and here everybody is holding a phone instead. After that the same button is for the music. */
  function drawSound(): void {
    const button = $('#sound');
    button.hidden = !loudness();
    button.textContent = !soundAllowed() ? 'Click for sound' : withMusic() ? 'Stop music' : 'Play music';
    button.dataset.cmd = !soundAllowed() ? 'sound' : `option music ${withMusic() ? 'off' : 'on'}`;
  }

  /** Somebody has clicked, or pressed a key. */
  function allowSound(by = 'keydown'): void {
    // Not every key counts: Escape doesn't.
    if (by === 'keydown' && navigator.userActivation?.hasBeenActive === false) return;
    unlockSound();
    playMusic();
  }

  /** Music from the start, softer while phones are being picked up. Then the game has its own. */
  function playMusic(): void {
    // Also when it was a click on a game's page that allowed it.
    if (navigator.userActivation?.hasBeenActive) unlockSound();
    setLoudness(loudness());
    setMusic(withMusic());
    tune(room.phase === 'play' ? 'off' : room.phase === 'ready' ? 'held' : 'on');
  }

  function restCamera(): void {
    const idle = camera.now !== null && !R.running(room);
    if (!idle) clearTimeout(cameraRest);
    if (!idle) cameraRest = undefined;
    else cameraRest ??= setTimeout(() => {
      cameraRest = undefined;
      camera.turnOff();
    }, CAMERA_MS);
  }

  function draw(): void {
    keyboard.gentle = room.phase === 'play' && !!padGame.gentle;
    restCamera();
    playMusic();
    drawSound();
    const lobby = $('#lobby');
    const choosing = room.phase === 'choose';
    lobby.hidden = !choosing;
    $('#game').hidden = choosing;
    $('#aside').hidden = !room.outer;
    $('#frame').classList.toggle('is-behind', !!room.outer);
    $('#frame').inert = room.phase !== 'play' || !!room.outer;
    $('#aside').inert = room.phase !== 'play';
    lobby.toggleAttribute('data-voting', room.voting);

    const places = arrange(room, POSTERS, mouse);
    for (const [slug, { poster, el, img, about, voters }] of worlds) {
      const box = places.worlds.get(slug)!;
      el.style.setProperty('--x', String(box.x));
      el.style.setProperty('--y', String(box.y));
      el.style.setProperty('--w', String(box.width));
      el.style.setProperty('--h', String(box.height));
      drawHeads(voters, room.voting ? R.present(room).filter((p) => p.vote === slug).map((p) => COLOURS[p.n]!) : []);
      el.classList.toggle('is-ahead', places.ahead === slug);
      about.textContent = worldText(room, poster);
      const { art, focus } = pictureOf(room, poster);
      if (img.getAttribute('src') !== art) img.src = art;
      el.style.setProperty('--focus', focus);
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
      f.el.classList.toggle('is-host', p.n === room.host);
      f.el.classList.toggle('is-away', !p.here || !!p.out);
      f.name.textContent = p.name;
      f.name.classList.toggle('is-long', p.name.length > 8);
      f.wins.textContent = !p.out ? winsText(p.wins) : p.pad && p.n !== room.host ? `${p.keys ? keyWords(p.keys, 'A') : 'A'} to play` : 'Sitting out';
      drawFigure(f.body, (spot.at && posterBy(spot.at)?.prop) || null);
    }
    $('#floor').textContent = floorText(room);

    drawMouse();
    drawMenu();
    drawLineup();
    const card = menuOpen() ? null : cardFor(room);
    $('#card').hidden = !card;
    // A game without a winner has an ending of its own to look at, so this stays out of its way.
    $('#card').classList.toggle('is-strip', room.phase === 'over' && !room.winners.length);
    $('#card').classList.toggle('is-paused', room.phase === 'play');
    $('#card-title').textContent = card?.title ?? '';
    $('#card-detail').textContent = (room.phase === 'ready' && trouble) || card?.detail || '';
    const hostKeys = R.person(room, room.host)?.keys;
    const hostPad = R.person(room, room.host)?.pad ? room.host : null;
    const menu = hostPad === null ? null : padMenu(room, hostPad, settingsOf === hostPad);
    drawPadMenu($('#pad-menu'), choosing && !mouse ? menu : null, hostKeys);
    // Anybody with a gamepad says when they are ready, with the same button as the host.
    const unready = room.phase === 'ready' && !room.paused ? padsPlaying().find((p) => !room.ready.includes(p.n)) : undefined;
    drawPadMenu($('#card-pads'), unready ? padMenu(room, unready.n) : card && !(mouse && room.phase === 'over') ? menu : null, unready ? unready.keys : hostKeys, hostPad === null ? '' : menuFor(room, hostPad)?.note);
    const help = padsPlaying().length > 0 && (room.phase === 'ready' || (room.phase === 'play' && (room.paused || performance.now() < helpUntil)));
    $('#pad-help').hidden = !help || !padGame.help.length;
    if (help) drawPadHelp(hostPad !== null);
    const shown = room.phase === 'ready' ? room.seats : [];
    $('#card-people').replaceChildren(
      ...shown.flatMap((n) => {
        const p = R.person(room, n);
        const ready = room.ready.includes(n);
        return p ? [h('li', { className: ready ? 'is-ready' : '', style: `background: ${COLOURS[n]}; color: ${inkOn(n)}` }, `${p.name}${ready ? ' ✓' : p.here ? '' : ' (away)'}`)] : [];
      }),
    );
    $('#join').hidden = R.placeFor(room) === null;
    const small = room.phase === 'play' && !room.paused;
    $('#join').classList.toggle('is-small', small);
    // Somebody is playing in that corner then, and hardly anybody is left to come in.
    $('#join').classList.toggle('is-tiny', small && room.seats.length >= CROWD);
    const waiting = room.phase === 'play' ? waitingText(room) : '';
    $('#next').hidden = !waiting;
    $('#next').textContent = waiting;
  }

  // ---------- Commands ----------

  /** By name, or as "#2" by place, since two people can have the same name. */
  function someone(name: string): number {
    const who = name.trim().toLowerCase();
    const found = room.people.find((p) => who === `#${p.n + 1}`) ?? room.people.find((p) => p.name.toLowerCase() === who);
    if (!found) throw new Error(room.people.length ? `Nobody here is called that. In the room: ${room.people.map((p) => p.name).join(', ')}` : 'Nobody has joined yet');
    return found.n;
  }

  installPalette(
    [
      { id: 'pick', title: 'Pick the next game', args: `<${CHOICES.map((g) => g.slug).join(' | ')}>`, run: (a) => {
        const picked = CHOICES.find((g) => g.slug === a.trim() || g.name.toLowerCase() === a.trim().toLowerCase());
        if (!picked) throw new Error(`Pick one of: ${CHOICES.map((g) => g.name).join(', ')}`);
        if (room.phase !== 'choose') throw new Error('Go back to the lobby first');
        if (room.voting) throw new Error('Everyone is voting on their phones. End the vote to pick here.');
        set(R.pick(room, picked.slug));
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
      { id: 'menu', title: 'Open the menu for the mouse, which holds a game still', args: '<open | close>', run: (a) => {
        if (a !== 'open' && a !== 'close') throw new Error('Open or close the menu');
        setMenu(a === 'open');
      } },
      { id: 'pause', title: 'Hold the game still, or let it go on', enabled: () => R.running(room), run: () => setPaused(!room.paused) },
      { id: 'start-over', title: 'Start the game over', enabled: () => R.running(room), run: startOver },
      { id: 'do', title: 'Do something only this game has', args: '<action>', enabled: () => !!behind || (room.phase === 'play' && !!gameBy(room.pick).actions), run: (a) => doAction(a.trim()) },
      { id: 'option', title: 'Change a setting of the game', args: '<option> <value>', run: (a) => {
        const now = [...(optionsNow(room) ?? []), ...alwaysNow(room)];
        const [id = '', value = ''] = a.trim().toLowerCase().split(/\s+/);
        const found = now.find(({ option }) => option.id === id);
        if (!found) throw new Error(`Choose one of: ${now.map(({ option }) => `${option.id} <${option.values.map((v) => v.value).join(' | ')}>`).join(', ')}`);
        setOption(found.of, id, value);
      } },
      { id: 'back', title: 'Back to the lobby', enabled: () => room.phase !== 'choose', run: goBack },
      { id: 'host', title: 'Make someone the host', args: '<name>', run: (a) => set(R.makeHost(room, someone(a))) },
      { id: 'remove', title: 'Take someone out of the room', args: '<name>', run: (a) => remove(someone(a), true) },
      { id: 'recalibrate', title: 'Everybody presses in the order they want to play', args: '[done | cancel]', argsOptional: true, run: (a) => {
        if (a && a !== 'done' && a !== 'cancel') throw new Error('Say nothing to begin, and then done or cancel');
        if (a && !room.lineup) throw new Error('Nobody is lining up');
        if (!a && room.phase !== 'choose') throw new Error('Go back to the lobby first');
        if (!a && !R.canLineUp(room)) throw new Error('That takes two people');
        if (a === 'done' && !room.lineup!.length) throw new Error('Nobody has pressed yet');
        setLineup(a === 'done' || a === 'cancel' ? a : 'open');
      } },
      { id: 'keyboard', title: 'Play with the keyboard, or half of it', args: '<join | second | leave>', run: (a) => {
        if (a !== 'join' && a !== 'second' && a !== 'leave') throw new Error('Join, let a second person join, or leave');
        if (a === 'leave') {
          const mine = [...ids].filter(([, id]) => halfOfId(id));
          if (!mine.length) throw new Error('Nobody plays with the keyboard');
          for (const [n] of mine) remove(n, false);
          return;
        }
        const half = a === 'join' ? 'left' : 'right';
        if (keyboard.halves.has(half)) throw new Error(`${HALF_NAMES[half]} is in already`);
        keysIn(half);
        if (half === 'left' && !keyboard.halves.has('right')) return 'You’re WASD. A second person can join by pressing , (comma).';
      } },
      { id: 'copy-link', title: 'Copy the link for phones', run: async () => {
        await navigator.clipboard.writeText(joinUrl);
        return 'Link copied. Anyone who has it can join.';
      } },
      { id: 'sound', title: 'Allow the games to make sound', gesture: true, run: unlockSound },
      ...checkCommands,
    ],
    {
      keymap: [{ key: 'escape', run: 'check-stop', when: 'checking' }, { key: 'enter', run: 'check-go', when: 'checking' }, { key: 'escape', run: 'menu close', when: 'menu' }, { key: 'escape', run: 'recalibrate cancel', when: 'lineup' }, { key: 'escape', run: 'back', when: 'playing' }],
      when: (cond) => (cond === 'checking' ? checking() : cond === 'menu' ? !checking() && menuOpen() : cond === 'lineup' ? !!room.lineup : cond === 'playing' && !checking() && room.phase !== 'choose'),
    },
  );

  for (const event of ['pointerup', 'keydown']) document.addEventListener(event, (e) => allowSound(e.type));
  // An installed app, or a site that is played on a lot, may start by itself.
  // The click that allows it is still going on then, and isn't meant for the music.
  watchSound(() => setTimeout(drawSound, CLICK_MS));

  const stayAwake = () => void navigator.wakeLock?.request('screen').catch(() => undefined);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && stayAwake());
  stayAwake();
  draw();
  // Whoever played with the keyboard before a reload still does.
  for (const half of HALVES) if ([...ids].some(([n, id]) => id === halfId(half) && R.person(room, n))) keysIn(half);
  return () => room.phase === 'choose';
}
