/**
 * The screen's half of pairing: shows the code, keeps track of which phone is which player,
 * and passes on what they say. What a swing or a button does is up to the game.
 */
import { comSkill, isComId, type ComGame, type ComHand } from './com.ts';
import { helpLine, isPadId, ownPads, padId, padNumber, padOut, rumble, watchPads, type PadGame, type PadHand, type PadMoment, type PadSource } from './gamepad.ts';
import { halfOfId, keyWords } from './keyboard.ts';
import { host, type Link, type LinkHandlers } from './link.ts';
import { lobbyScreen, type Aside, type AsideResult, type GameOptions } from './lobby.ts';
import { music, setMusic, type Mood } from './music.ts';
import { setName } from './names.ts';
import { PadFocus } from './pad-focus.ts';
import { readToScreen, type CueKind, type ToPhone, type ToScreen } from './protocol.ts';
import type { Quat, V3 } from './quat.ts';
import { drawQr } from './qr.ts';
import { isSecret, newSecret } from './room.ts';
import type { Score } from './score.ts';
import { Seats, type Seat } from './seats.ts';
import { setLoudness, unlockSound } from './synth.ts';
import { h } from '../shared/dom.ts';

type Move = Extract<ToScreen, { t: 'swing' | 'act' }>;

/** Long enough for a last message to get out before the connection closes. */
const PARTING_MS = 500;

/** The same phone has come back on a new connection, so the old one is told and closed. */
function part(link: Link): void {
  link.send({ t: 'moved' } satisfies ToPhone);
  setTimeout(() => link.close(), PARTING_MS);
}

/** How hard each thing that happens shakes a gamepad. */
const SHAKES: Record<CueKind, number> = { hit: 0.5, net: 0.3, miss: 0.25, block: 0.6, clash: 0.8, struck: 1, strike: 0.9 };

/** A gamepad that is a player here. To the game it is one more phone. */
class PadPlayer {
  private readonly hand: PadHand;
  private tapping = false;

  constructor(
    game: PadGame,
    private readonly source: PadSource,
    private readonly index: number,
    private readonly say: (msg: ToScreen) => void,
    seat: () => Seat | null,
  ) {
    this.hand = game.hand(padOut(say, () => performance.now(), (force) => this.shake(force)), seat);
  }

  private shake(force: number): void {
    rumble(this.source, this.index, force);
  }

  moment(m: PadMoment): void {
    if (!this.tapping) this.hand.moment(m);
    else if (m.pressed('a')) this.say({ t: 'tap', at: m.t });
  }

  hear(msg: ToPhone): void {
    if (msg.t === 'cue') this.shake(SHAKES[msg.kind] * (msg.force === undefined ? 1 : 0.4 + 0.6 * msg.force));
    else if (msg.t === 'taps') this.tapping = msg.on;
    else if (msg.t === 'game') this.hand.message?.(msg.data);
  }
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
  /** Lets a gamepad paired with this screen play, in place of a phone. */
  pad?: PadGame;
  /** This page looks at gamepads by itself, so `pad` is only for the lobby. */
  ownPads?: true;
  /** How a computer player plays. The lobby has them for the games that can do with more people. */
  com?: ComGame;
  /** The game's own messages. They come from another device, so check them. */
  game?(seat: Seat, data: unknown): void;
  brokers(joined: number): void;
  /** Starts a game for this many players at once. The lobby calls it when everybody has sat down. */
  play?(players: number, options: GameOptions): void;
  /** The host has opened the menu in the lobby, or closed it. Buttons and moves stop coming by themselves, and a frame loop can look at `paused`; this is for games with a clock of their own. */
  pause?(on: boolean): void;
  /** How loud the host of the lobby wants it, 0 to 1. Only for a game with sounds that aren't from synth.ts, which does this by itself. */
  loudness?(to: number): void;
  /** Plays while the game is on, quieter while it is held. */
  music?: Score;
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
  private readonly pads = new Map<Link, PadPlayer>();
  private readonly coms = new Map<Link, ComHand>();
  private readonly tune: ((mood: Mood) => void) | null;
  private hushed = false;

  /** Remembers whose seat is whose, where that matters. */
  private readonly remember: () => void;

  constructor(on: PhonesOptions) {
    this.tune = on.music ? music(on.music) : null;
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
        this.pads.delete(link);
        this.coms.delete(link);
        const seat = this.seats.leave(link);
        if (seat !== null) on.left(seat);
      },
      message: (data, link) => {
        const msg = readToScreen(data);
        if (!msg) return;
        if (msg.t === 'ping') link.send({ t: 'pong', at: msg.at, now: performance.now() } satisfies ToPhone, 'fast');
        if (msg.t === 'hello') {
          const pad = this.lobby && on.pad ? padNumber(msg.id) : null;
          if (pad !== null) this.addPad(on.pad!, this.lobby!.pads, pad, link, handlers);
          // Somebody real can take over from a computer.
          this.coms.delete(link);
          const skill = this.lobby && on.com ? comSkill(msg.id) : null;
          if (skill) this.coms.set(link, on.com!(padOut((said) => handlers.message(JSON.stringify(said), link), () => performance.now(), () => undefined), () => this.seats.seatOf(link), skill));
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
      this.lobby.onLoudness((loudness, withMusic) => {
        setLoudness(loudness);
        setMusic(withMusic);
        // Whoever tapped or pressed a key on the lobby's page allowed it for this one too.
        unlockSound();
        on.loudness?.(loudness);
      });
      this.lobby.onPause((held) => {
        this.held = held;
        this.retune();
        on.pause?.(held);
      });
      if (on.pad) {
        this.lobby.padHelp(on.pad.help, on.pad.gentle ?? false);
        watchPads(this.lobby.pads, { moment: (index, m) => this.padAt(index)?.moment(m) });
      }
      if (on.com) this.letComsPlay();
    } else {
      void host(secret, { ...handlers, brokers: on.brokers });
      if (on.pad && !on.ownPads) this.welcomePads(on.pad, handlers);
    }
  }

  private letComsPlay(): void {
    const look = (t: number) => {
      requestAnimationFrame(look);
      if (this.playing && !this.held) for (const think of [...this.coms.values()]) think(t);
    };
    requestAnimationFrame(look);
  }

  // ---------- Gamepads at this screen ----------

  private addPad(game: PadGame, source: PadSource, index: number, link: Link, handlers: LinkHandlers): void {
    this.pads.set(link, new PadPlayer(game, source, index, (msg) => handlers.message(JSON.stringify(msg), link), () => this.seats.seatOf(link)));
  }

  private padAt(index: number): PadPlayer | undefined {
    const seat = this.seats.ids.indexOf(padId(index));
    const link = seat < 0 ? null : this.seats.at(seat);
    return link ? this.pads.get(link) : undefined;
  }

  /** Without the lobby, any button joins. Between games the cross and A work the page, and Start starts. */
  private welcomePads(game: PadGame, handlers: LinkHandlers): void {
    document.querySelector('.tips')?.append(h('li', { className: 'tip-pad' }, h('strong', {}, 'Gamepad?'), ` Press any of its buttons to join. ${helpLine(game.help)}. Start and Back start and stop.`));
    const links = new Map<number, Link>();
    const focus = new PadFocus(() => document.querySelector('.panel'));
    const press = (id: string) => {
      const button = document.querySelector<HTMLButtonElement>(id);
      if (button && !button.disabled) button.click();
    };
    const join = (index: number) => {
      // A gamepad never takes somebody's place.
      if (this.seats.taken.length >= this.seats.ids.length) return;
      const link: Link = { send: () => undefined, close: () => links.delete(index) };
      links.set(index, link);
      this.addPad(game, ownPads, index, link, handlers);
      handlers.open(link);
      handlers.message(JSON.stringify({ t: 'hello', id: padId(index) } satisfies ToScreen), link);
    };
    watchPads(ownPads, {
      moment: (index, m) => {
        const link = links.get(index);
        if (!link) return void (m.down.size && join(index));
        if (this.playing || this.onTap) {
          focus.leave();
          this.pads.get(link)?.moment(m);
          if (this.playing && m.pressed('back')) press('#stop');
        } else {
          focus.moment(m);
          if (m.pressed('start')) press('#start');
        }
      },
      gone: (index) => {
        const link = links.get(index);
        links.delete(index);
        if (link) handlers.close(link);
      },
    });
  }

  get inLobby(): boolean {
    return this.lobby !== null;
  }

  /** Whether this player holds a gamepad at this screen, or plays with half its keyboard, rather than with a phone. */
  isPad(seat: Seat): boolean {
    return isPadId(this.seats.ids[seat] ?? '');
  }

  /** Something about a gamepad's buttons, in the words of whoever has this seat: keys, if they play with half a keyboard. */
  words(seat: Seat, text: string): string {
    const half = halfOfId(this.seats.ids[seat] ?? '');
    return half ? keyWords(half, text) : text;
  }

  /** Whether the computer plays for this seat. */
  isCom(seat: Seat): boolean {
    return isComId(this.seats.ids[seat] ?? '');
  }

  /** How many are connected, once not all of them are phones. */
  get crew(): string | null {
    const [all, pads] = [this.taken.length, this.taken.filter((seat) => this.isPad(seat)).length];
    if (!pads) return null;
    const thing = pads === all ? 'gamepad' : 'controller';
    return `${all} ${thing}${all === 1 ? '' : 's'} connected`;
  }

  /** For when somebody has dropped out of a game. */
  dropText(seat: Seat): string {
    return this.isPad(seat) ? 'A gamepad dropped out. Press a button on it to come back.' : 'A phone dropped out. It will reconnect by itself.';
  }

  /** Call this whenever the game is drawn, so the lobby knows when one ends and who won it. `scores` are by seat, the higher the better. */
  report(playing: boolean, winners: readonly Seat[], scores?: readonly number[]): void {
    if (this.playing && !playing) this.lobby?.finished(winners, scores);
    this.playing = playing;
    this.retune();
  }

  private retune(): void {
    this.tune?.(!this.playing || this.hushed ? 'off' : this.held ? 'held' : 'on');
  }

  /** Has the lobby put another game on over this one, for some of its players. Null when it was called off, or there is no lobby. */
  async aside(ask: Aside): Promise<AsideResult | null> {
    this.hush(true);
    const result = (await this.lobby?.aside(ask)) ?? null;
    this.hush(false);
    return result;
  }

  /** No music for now, although the game is on. */
  hush(on: boolean): void {
    this.hushed = on;
    this.retune();
  }

  /** The lobby is holding the game still: draw nothing new, and let no time pass. */
  get paused(): boolean {
    return this.held;
  }

  get taken(): Seat[] {
    return this.seats.taken;
  }

  send(seat: Seat, msg: ToPhone, delivery?: 'fast' | 'sure'): void {
    const link = this.seats.at(seat);
    const pad = link && this.pads.get(link);
    if (pad) pad.hear(msg);
    else link?.send(msg, delivery);
  }

  /** Says something only this seat's phone can read. 'fast' for what the next one replaces anyway. */
  tell(seat: Seat, data: unknown, delivery?: 'fast' | 'sure'): void {
    this.send(seat, { t: 'game', data }, delivery);
  }

  /** Turns every phone into something to tap, for as long as somebody listens. For delay-check.ts. */
  hearTaps(hear: ((seat: Seat, at: number) => void) | null): void {
    if (!hear && !this.onTap) return;
    this.onTap = hear;
    this.hush(hear !== null);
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
