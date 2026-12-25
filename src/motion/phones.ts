/**
 * The screen's half of pairing: shows the code, keeps track of which phone is which player,
 * and passes on what they say. What a swing or a button does is up to the game.
 */
import { host, type Link, type LinkHandlers } from './link.ts';
import { lobbyScreen, type GameOptions } from './lobby.ts';
import { setName } from './names.ts';
import { readToScreen, type ToPhone, type ToScreen } from './protocol.ts';
import type { Quat, V3 } from './quat.ts';
import { drawQr } from './qr.ts';
import { isSecret, newSecret } from './room.ts';
import { Seats, type Seat } from './seats.ts';

type Move = Extract<ToScreen, { t: 'swing' | 'act' }>;

/** Long enough for a last message to get out before the connection closes. */
const PARTING_MS = 500;

/** The same phone has come back on a new connection, so the old one is told and closed. */
function part(link: Link): void {
  link.send({ t: 'moved' } satisfies ToPhone);
  setTimeout(() => link.close(), PARTING_MS);
}

function readSeats(stored: string | null): { ids: (string | null)[]; names: (string | null)[] } {
  try {
    const { ids, names } = JSON.parse(stored ?? '') as { ids: unknown[]; names: unknown[] };
    const words = (list: unknown[]) => list.map((v) => (typeof v === 'string' ? v : null));
    return { ids: words(ids), names: words(names) };
  } catch {
    return { ids: [], names: [] };
  }
}

export interface PhonesOptions {
  /** Where this tab keeps its code, so a reload keeps the phones paired. */
  storageKey: string;
  /** How many phones can play. Two unless the game says otherwise. */
  seats?: number;
  /** Nobody else gets a phone's seat until the game releases it, even if this page reloads. For games with something to hide. */
  keepSeats?: boolean;
  /** What the link calls a phone: "#racket=…". */
  hash: string;
  qr: HTMLCanvasElement;
  joined(seat: Seat): void;
  left(seat: Seat): void;
  /** `at` is when, on this page's clock, once the clocks are matched. */
  pose?(seat: Seat, q: Quat, at?: number, push?: V3): void;
  /** For phones that say where they point, -1 to 1, right and up. */
  aim?(seat: Seat, x: number, y: number): void;
  press?(button: 'start' | 'stop'): void;
  /** `source` and `msg.seq` together name this move and no other, even after the phone reloads. */
  move?(seat: Seat, source: string, msg: Move): void;
  /** The game's own messages. They come from another device, so check them. */
  game?(seat: Seat, data: unknown): void;
  brokers(joined: number): void;
  /** Starts a game for this many players at once. The lobby calls it when everybody has sat down. */
  play?(players: number, options: GameOptions): void;
  /** The host has opened the menu in the lobby, or closed it. Buttons and moves stop coming by themselves, and a frame loop can look at `paused`; this is for games with a clock of their own. */
  pause?(on: boolean): void;
  /** The host picked one of the game's own `actions` (tools/lobby/games.ts) from the menu, which has closed. */
  action?(id: string): void;
}

export class Phones {
  readonly url: string;
  private readonly seats: Seats<Link>;
  private readonly names: (string | null)[];
  private readonly linkNumbers = new Map<Link, number>();
  private readonly lobby = lobbyScreen();
  private playing = false;
  private held = false;
  private onTap: ((seat: Seat, at: number) => void) | null = null;

  /** Remembers whose seat is whose, where that matters. */
  private readonly remember: () => void;

  constructor(on: PhonesOptions) {
    const seatsKey = `${on.storageKey}:seats`;
    // In the lobby every game starts with new people, so there is nothing to remember.
    const keep = on.keepSeats && !this.lobby;
    const { ids, names } = keep ? readSeats(sessionStorage.getItem(seatsKey)) : { ids: [], names: [] };
    this.seats = new Seats(on.seats, on.keepSeats, ids);
    this.names = names;
    names.forEach((name, seat) => setName(seat, name));
    this.remember = () => {
      if (keep) sessionStorage.setItem(seatsKey, JSON.stringify({ ids: this.seats.ids, names: this.names }));
    };
    const stored = sessionStorage.getItem(on.storageKey);
    const secret = stored && isSecret(stored) ? stored : newSecret();
    sessionStorage.setItem(on.storageKey, secret);
    this.url = `${location.origin}${location.pathname}#${on.hash}=${secret}`;
    drawQr(on.qr, this.url);

    const handlers: LinkHandlers = {
      open: () => undefined, // the phone introduces itself next
      close: (link) => {
        const seat = this.seats.leave(link);
        if (seat !== null) on.left(seat);
      },
      message: (data, link) => {
        const msg = readToScreen(data);
        if (!msg) return;
        if (msg.t === 'ping') link.send({ t: 'pong', at: msg.at, now: performance.now() } satisfies ToPhone, 'fast');
        if (msg.t === 'hello') {
          const { seat, replaced } = this.seats.sit(msg.id, link, this.lobby?.seatOf(link));
          if (seat === null) return link.send({ t: 'full' } satisfies ToPhone);
          if (replaced) part(replaced);
          this.names[seat] = msg.name ?? null;
          setName(seat, this.names[seat]);
          this.remember();
          this.send(seat, { t: 'seat', player: seat });
          on.joined(seat);
          if (this.onTap) this.send(seat, { t: 'taps', on: true });
        }
        const seat = this.seats.seatOf(link);
        if (seat === null) return;
        if (msg.t === 'pose') on.pose?.(seat, msg.q, msg.at, msg.push);
        else if (msg.t === 'aim') on.aim?.(seat, msg.x, msg.y);
        else if (msg.t === 'game') on.game?.(seat, msg.data);
        else if (this.held) return;
        else if (msg.t === 'tap') this.onTap?.(seat, msg.at);
        else if (msg.t === 'press') on.press?.(msg.button);
        else if (msg.t === 'swing' || msg.t === 'act') on.move?.(seat, `phone-${seat}-${this.linkNumber(link)}`, msg);
      },
    };
    if (this.lobby) {
      this.lobby.host(handlers);
      if (on.play) this.lobby.onPlay(on.play);
      if (on.action) this.lobby.onAction(on.action);
      this.lobby.onPause((held) => {
        this.held = held;
        on.pause?.(held);
      });
    } else void host(secret, { ...handlers, brokers: on.brokers });
  }

  /** Call this whenever the game is drawn, so the lobby knows when one ends and who won it. */
  report(playing: boolean, winners: readonly Seat[]): void {
    if (this.playing && !playing) this.lobby?.finished(winners);
    this.playing = playing;
  }

  /** The lobby is holding the game still: draw nothing new, and let no time pass. */
  get paused(): boolean {
    return this.held;
  }

  get taken(): Seat[] {
    return this.seats.taken;
  }

  send(seat: Seat, msg: ToPhone, delivery?: 'fast' | 'sure'): void {
    this.seats.at(seat)?.send(msg, delivery);
  }

  /** Says something only this seat's phone can read. 'fast' for what the next one replaces anyway. */
  tell(seat: Seat, data: unknown, delivery?: 'fast' | 'sure'): void {
    this.send(seat, { t: 'game', data }, delivery);
  }

  /** Turns every phone into something to tap, for as long as somebody listens. For delay-check.ts. */
  hearTaps(hear: ((seat: Seat, at: number) => void) | null): void {
    if (!hear && !this.onTap) return;
    this.onTap = hear;
    for (const seat of this.taken) this.send(seat, { t: 'taps', on: hear !== null });
  }

  /** What the player called themselves, if their phone asked. */
  nameOf(seat: Seat): string | null {
    return this.names[seat] ?? null;
  }

  /** Whether a seat is somebody's, connected or not. */
  isKept(seat: Seat): boolean {
    return this.seats.ids[seat] != null;
  }

  /** Lets someone else have a kept seat. */
  release(seat: Seat): void {
    this.names[seat] = null;
    setName(seat, null);
    this.seats.release(seat);
    this.remember();
  }

  /** Keeps a reloaded phone, counting from 0 again, from looking like a repeat. */
  private linkNumber(link: Link): number {
    if (!this.linkNumbers.has(link)) this.linkNumbers.set(link, this.linkNumbers.size);
    return this.linkNumbers.get(link)!;
  }
}
