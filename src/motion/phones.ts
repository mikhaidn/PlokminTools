/**
 * The screen's half of pairing: shows the code, keeps track of which phone is which player,
 * and passes on what they say. What a swing or a button does is up to the game.
 */
import { host, type Link } from './link.ts';
import { readToScreen, type ToPhone, type ToScreen } from './protocol.ts';
import type { Quat } from './quat.ts';
import { drawQr } from './qr.ts';
import { isSecret, newSecret } from './room.ts';
import { Seats, type Seat } from './seats.ts';

type Move = Extract<ToScreen, { t: 'swing' | 'act' }>;

export interface PhonesOptions {
  /** Where this tab keeps its code, so a reload keeps the phones paired. */
  storageKey: string;
  /** How many phones can play. Two unless the game says otherwise. */
  seats?: number;
  /** What the link calls a phone: "#racket=…". */
  hash: string;
  qr: HTMLCanvasElement;
  joined(seat: Seat): void;
  left(seat: Seat): void;
  pose(seat: Seat, q: Quat): void;
  press(button: 'start' | 'stop'): void;
  /** `source` and `msg.seq` together name this move and no other, even after the phone reloads. */
  move(seat: Seat, source: string, msg: Move): void;
  brokers(joined: number): void;
}

export class Phones {
  readonly url: string;
  private readonly seats: Seats<Link>;
  private readonly linkNumbers = new Map<Link, number>();

  constructor(on: PhonesOptions) {
    this.seats = new Seats(on.seats);
    const stored = sessionStorage.getItem(on.storageKey);
    const secret = stored && isSecret(stored) ? stored : newSecret();
    sessionStorage.setItem(on.storageKey, secret);
    this.url = `${location.origin}${location.pathname}#${on.hash}=${secret}`;
    drawQr(on.qr, this.url);

    void host(secret, {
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
          const { seat, replaced } = this.seats.sit(msg.id, link);
          replaced?.close();
          this.send(seat, { t: 'seat', player: seat });
          on.joined(seat);
        }
        const seat = this.seats.seatOf(link);
        if (seat === null) return;
        if (msg.t === 'pose') on.pose(seat, msg.q);
        else if (msg.t === 'press') on.press(msg.button);
        else if (msg.t === 'swing' || msg.t === 'act') on.move(seat, `phone-${seat}-${this.linkNumber(link)}`, msg);
      },
      brokers: on.brokers,
    });
  }

  get taken(): Seat[] {
    return this.seats.taken;
  }

  send(seat: Seat, msg: ToPhone): void {
    this.seats.at(seat)?.send(msg);
  }

  /** Keeps a reloaded phone, counting from 0 again, from looking like a repeat. */
  private linkNumber(link: Link): number {
    if (!this.linkNumbers.has(link)) this.linkNumbers.set(link, this.linkNumbers.size);
    return this.linkNumbers.get(link)!;
  }
}
