/**
 * The phone's half of a game that isn't about motion: a name, a seat that is still yours after a
 * reload or another scan, and the game's own messages. The page supplies the elements (#player and
 * friends) and the game draws the rest. For motion, see phone.ts.
 */
import { $ } from '../shared/dom.ts';
import type { Command } from '../shared/commands.ts';
import { installPalette } from '../shared/palette.ts';
import { ownPads, watchPads, type PadMoment, type PadSource } from './gamepad.ts';
import { join, type Link, type LinkHandlers } from './link.ts';
import { lobbyPhone } from './lobby.ts';
import { PadFocus } from './pad-focus.ts';
import { LONGEST_NAME, readToPhone, tidyName, type ToScreen } from './protocol.ts';
import { unlockSound } from './synth.ts';

/** `join` asks for a name, `full` waits for a place, `moved` means another tab has taken over, and `left` is by choice. */
type Step = 'join' | 'play' | 'full' | 'moved' | 'left';
interface Me {
  secret: string;
  id: string;
  name: string;
}

/** Per tab, so two tabs can be two players, and in this browser, for when a new tab wants its old seat. */
const ME_KEY = 'plokmin:player';
const PING_MS = 1000;
/** A screen that says nothing for this long after the phone wakes up has let go of it. */
const WAKE_MS = 1200;
const PARTING_MS = 500;

export interface PlayerGame {
  secret: string;
  commands?: Command[];
  /** A message from the screen, for this phone alone. Check it. */
  message(data: unknown): void;
  /** A gamepad paired with this phone, while playing. False when the page's own buttons should have it. Without this they always do. */
  pad?(m: PadMoment): boolean;
  /** Connected with a seat, or not (any more). */
  linked?(seat: number | null): void;
}

export interface Player {
  /** False when there is no screen to tell. 'fast' for what the next one replaces anyway, such as where a finger is. */
  tell(data: unknown, delivery?: 'fast' | 'sure'): boolean;
  /** Gamepads paired with this phone. */
  readonly pads: PadSource;
  /** Gets up from the game, and stops reconnecting. Tell the screen first. */
  leave(): void;
}

function readMe(store: Storage): Me | null {
  try {
    const me = JSON.parse(store.getItem(ME_KEY) ?? 'null') as Partial<Me> | null;
    return typeof me?.secret === 'string' && typeof me.id === 'string' && typeof me.name === 'string' ? (me as Me) : null;
  } catch {
    return null;
  }
}

export function startPlayer(game: PlayerGame): Player {
  const root = $('#player');
  const linkText = $('#player-link');
  const nameBox = $<HTMLInputElement>('#player-name');
  const back = $('#player-back');
  root.hidden = false;
  nameBox.maxLength = LONGEST_NAME;
  const lobby = lobbyPhone(root);
  const go = (to: Step) => (root.dataset.step = to);

  let me: Me | null = null;
  let link: Link | null = null;
  let seated = false;
  let hangUp: (() => void) | null = null;
  let heard = 0;
  const send = (msg: ToScreen, delivery?: 'fast' | 'sure') => link?.send(msg, delivery);
  const hello = () => me && send({ t: 'hello', id: me.id, name: me.name });

  function connected(seat: number | null): void {
    seated = seat !== null;
    root.classList.toggle('is-linked', seated);
    if (seat !== null) root.dataset.player = String(seat + 1);
    game.linked?.(seat);
  }

  function enter(as: Me): void {
    me = as;
    if (!lobby) for (const store of [sessionStorage, localStorage]) store.setItem(ME_KEY, JSON.stringify(as));
    linkText.textContent = 'Looking for the screen…';
    go('play');
    const handlers: LinkHandlers = {
      open: (l) => {
        link = l;
        heard = performance.now();
        hello();
      },
      close: (l) => {
        if (link !== l) return;
        link = null;
        linkText.textContent = 'Lost the screen. Reconnecting…';
        connected(null);
      },
      message: (data, l) => {
        if (link !== l) return;
        heard = performance.now();
        const msg = readToPhone(data);
        if (msg?.t === 'seat') {
          linkText.textContent = `Connected as ${as.name}`;
          go('play');
          connected(msg.player);
          lobby?.ready(lobby.held);
        } else if (msg?.t === 'full') go('full');
        else if (msg?.t === 'moved') {
          part('moved');
        } else if (msg?.t === 'game') game.message(msg.data);
      },
    };
    if (lobby) lobby.join(handlers);
    else void join(as.secret, handlers).then((stop) => (hangUp = stop));
  }

  function part(to: Step): void {
    link = null;
    connected(null);
    go(to);
    // Whatever was said last still has to get out.
    setTimeout(() => hangUp?.(), PARTING_MS);
  }

  setInterval(() => {
    send({ t: 'ping', at: performance.now() }, 'fast');
    // Somebody may have left.
    if (root.dataset.step === 'full') hello();
  }, PING_MS);

  async function stayAwake(): Promise<void> {
    if (me) await navigator.wakeLock?.request('screen').catch(() => undefined);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void stayAwake();
    // A phone that slept is usually on a dead connection. Find out now rather than after the usual wait.
    const woke = performance.now();
    const before = link;
    send({ t: 'ping', at: woke }, 'fast');
    setTimeout(() => before && link === before && heard < woke && before.close(), WAKE_MS);
  });

  installPalette([
    { id: 'join', title: 'Join the game', args: '<your name>', enabled: () => root.dataset.step === 'join', run: (a) => {
      const name = tidyName(a);
      if (!name) throw new Error('Type a name first');
      unlockSound();
      enter({ secret: game.secret, id: crypto.randomUUID(), name });
      void stayAwake();
    } },
    { id: 'rejoin', title: 'Take your old seat back', enabled: () => root.dataset.step === 'join' && old !== null, run: () => {
      unlockSound();
      enter(old!);
      void stayAwake();
    } },
    { id: 'play-here', title: 'Play in this tab', run: () => location.reload() },
    ...(game.commands ?? []),
  ]);

  const focus = new PadFocus(() => root);
  const pads = lobby?.pads ?? ownPads;
  watchPads(pads, {
    moment: (_, m) => {
      if (root.dataset.step === 'play' && game.pad?.(m)) focus.leave();
      else focus.moment(m);
    },
  });

  const mine = readMe(sessionStorage);
  const last = readMe(localStorage);
  const old = last?.secret === game.secret ? last : null;
  if (lobby) {
    document.addEventListener('pointerup', unlockSound); // there was no tap on Join to do it
    enter({ secret: game.secret, ...lobby.me });
  } else if (mine?.secret === game.secret) enter(mine);
  else {
    nameBox.value = last?.name ?? '';
    back.hidden = !old;
    back.textContent = `Back to my seat as ${old?.name ?? ''}`;
    go('join');
  }

  return {
    pads,
    tell: (data, delivery) => {
      if (!link || !seated) return false;
      send({ t: 'game', data }, delivery);
      return true;
    },
    leave: () => {
      sessionStorage.removeItem(ME_KEY);
      part('left');
    },
  };
}
