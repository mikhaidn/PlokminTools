/**
 * A phone as the camera of a big screen, seen from there. It gives the same `Eyes` as a camera of its own,
 * for a TV that has none. The phone's half is eye-phone.ts.
 */
import { host, type Link } from '../motion/link.ts';
import type { Sight } from './body.ts';
import type { Eyes } from './eyes.ts';
import { readToBig, type ToEye } from './far.ts';
import type { Grips } from './grips.ts';

/** Without news for this long, nobody is in the picture any more, so games wait. */
const QUIET_MS = 1000;
const LOOK_MS = 200;
/** A phone that has been gone for this long isn't coming back. */
const GONE_MS = 60_000;
/** Long enough for a last message to get out before the connection closes. */
const PARTING_MS = 500;
/** A closer look at a hand that takes longer is about a hand that has moved on. */
const FEEL_MS = 1000;

export interface PhoneEyeOptions {
  /** A phone has its camera on. False when there is no use for it. */
  arrived(eyes: Eyes): boolean;
  brokers(joined: number): void;
}

export class PhoneEye {
  /** Set while the code on the screen works. */
  private room: ReturnType<typeof host> | null = null;
  private current: FarEyes | null = null;

  constructor(private readonly secret: string, private readonly on: PhoneEyeOptions) {}

  listen(): void {
    this.room ??= host(this.secret, {
      brokers: this.on.brokers,
      open: () => undefined, // the phone says hello when its camera is on
      close: (link) => this.current?.lose(link),
      message: (data, link) => this.hear(data, link),
    });
  }

  /** No new phone can come. One that is the camera stays, and can come back when it was lost. */
  rest(): void {
    if (this.current) return;
    void this.room?.then((room) => room.close());
    this.room = null;
  }

  private hear(data: unknown, link: Link): void {
    const msg = readToBig(data);
    if (!msg) return;
    if (msg.t === 'ping') return link.send({ t: 'pong', at: msg.at, now: performance.now() } satisfies ToEye, 'fast');
    if (msg.t !== 'hello') return this.current?.hear(msg, link);
    if (this.current) return this.current.take(link, msg.id, msg.name);
    const eyes = new FarEyes(link, msg.id, msg.name, () => (this.current = null));
    this.current = eyes;
    if (!this.room || !this.on.arrived(eyes)) eyes.close();
  }
}

function part(link: Link, why: 'off' | 'moved'): void {
  link.send({ t: 'bye', why } satisfies ToEye);
  setTimeout(() => link.close(), PARTING_MS);
}

class FarEyes implements Eyes {
  /** The pictures stay on the phone, so this one is empty. */
  readonly picture = document.createElement('video');
  width = 16 / 9;
  ended: () => void = () => undefined;
  private link: Link | null;
  private people = 0;
  private closed = false;
  private readonly watchers = new Set<(sight: Sight) => void>();
  private last: Sight = { at: 0, people: [], light: 1 };
  private heard = performance.now();
  private old = 0;
  private readonly timer = setInterval(() => this.look(), LOOK_MS);
  private asked = 0;
  private readonly feeling = new Map<number, (stretch: number | null) => void>();

  constructor(link: Link, private id: string, private camera: string, private readonly gone: () => void) {
    this.link = link;
  }

  get name(): string {
    return `Phone: ${this.camera}`;
  }
  get lost(): boolean {
    return performance.now() - this.heard > QUIET_MS;
  }
  get stats(): string {
    return this.lost ? 'nothing from the phone' : `by phone, ${Math.round(this.old)} ms old when it is known`;
  }

  /** The same phone again, perhaps with its other camera, or another one instead. */
  take(link: Link, id: string, camera: string): void {
    const before = this.link;
    this.link = link;
    if (before && before !== link) {
      if (id === this.id) before.close();
      else part(before, 'moved');
    }
    this.id = id;
    this.camera = camera;
    if (this.people) this.say({ t: 'people', people: this.people });
  }

  /** It may come back. */
  lose(link: Link): void {
    if (this.link === link) this.link = null;
  }

  hear(msg: Exclude<ReturnType<typeof readToBig>, null>, link: Link): void {
    if (link !== this.link) return;
    if (msg.t === 'felt') this.felt(msg.n, msg.stretch);
    else if (msg.t === 'bye') this.end();
    else if (msg.t === 'sight') {
      const now = performance.now();
      // The clocks are only matched to within a few milliseconds, and nothing has been seen in the future.
      const at = Math.min(msg.sight.at, now);
      this.heard = now;
      this.old = now - at;
      if (at <= this.last.at) return; // overtaken on the way
      this.width = msg.width;
      this.show({ ...msg.sight, at });
    }
  }

  private show(sight: Sight): void {
    this.last = sight;
    for (const see of [...this.watchers]) see(sight);
  }

  private look(): void {
    const now = performance.now();
    if (now - this.heard > GONE_MS) this.end();
    else if (this.lost) this.show({ at: now, people: [], light: this.last.light });
  }

  /** The phone has stopped, not the page. */
  private end(): void {
    if (this.closed) return;
    const { ended } = this;
    this.close();
    ended();
  }

  private say(msg: ToEye): void {
    this.link?.send(msg);
  }

  watch(see: (sight: Sight) => void): () => void {
    this.watchers.add(see);
    return () => this.watchers.delete(see);
  }

  expect(people: number): void {
    if (people === this.people) return;
    this.people = people;
    this.say({ t: 'people', people });
  }

  private felt(n: number, stretch: number | null): void {
    const tell = this.feeling.get(n);
    this.feeling.delete(n);
    tell?.(stretch);
  }

  /** The phone looks at hands too, because only it has the pictures. */
  grips(): Grips {
    let busy = false;
    return {
      get busy() {
        return busy;
      },
      look: ({ x, y, seen }, size, felt) => {
        if (busy) return;
        busy = true;
        const n = this.asked++;
        this.feeling.set(n, (stretch) => {
          busy = false;
          felt(stretch);
        });
        setTimeout(() => this.felt(n, null), FEEL_MS);
        this.say({ t: 'feel', n, hand: { x, y, seen }, size });
      },
      close: () => undefined,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.watchers.clear();
    if (this.link) part(this.link, 'off');
    this.link = null;
    this.gone();
  }
}
