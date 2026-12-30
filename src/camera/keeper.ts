/**
 * One camera for every game that a page has in its frames, so nobody waits for it, allows it or
 * claps for it twice. A game only borrows it, and it stays on when the game is gone.
 */
import type { SharedCamera } from './around.ts';
import { answerCheck, checkCamera, openCamera, type CheckOptions } from './camera-check.ts';
import type { Verdict } from './check.ts';
import type { Eyes } from './eyes.ts';

export interface KeeperOptions {
  /** What the check covers. */
  into(): HTMLElement;
  /** When nobody needs to be asked to stand anywhere, this is how good it is. */
  already?(options: CheckOptions): Verdict | null;
  /** Somebody has closed the check that a game asked for. The game goes on without a camera. */
  refused?(): void;
  /** The camera has stopped by itself. */
  ended?(): void;
}

export class CameraKeeper implements SharedCamera {
  private eyes: Eyes | null = null;
  private lent: { eyes: Eyes; back(): void } | null = null;
  /** Somebody has seen a verdict since it was turned on. */
  private checked = false;

  constructor(private readonly on: KeeperOptions) {}

  /** The camera, if it is on. */
  get now(): Eyes | null {
    return this.eyes;
  }

  /** Null when somebody would rather not. Rejects with something to tell people. */
  async turnOn(people: number): Promise<Eyes | null> {
    if (this.eyes) return this.eyes;
    const eyes = await openCamera(people, this.on.into());
    return eyes && this.use(eyes);
  }

  /** Takes one that is on already, such as a phone's. */
  use(eyes: Eyes): Eyes {
    this.eyes = eyes;
    eyes.ended = () => {
      const { lent } = this;
      this.turnOff();
      lent?.eyes.ended();
      this.on.ended?.();
    };
    return eyes;
  }

  async open(people: number, now: number): Promise<Eyes | null> {
    const shift = now - performance.now();
    const eyes = await this.turnOn(people);
    this.unlend();
    return eyes && this.lend(eyes, shift);
  }

  async check(options: CheckOptions): Promise<Verdict | null> {
    if (!this.eyes) return null;
    const known = options.full ? null : this.on.already?.(options);
    if (known) return known;
    const verdict = await checkCamera(this.eyes, this.on.into(), { ...options, brief: options.brief || (this.checked && !options.full) });
    if (verdict) this.checked = true;
    else if (this.lent) this.on.refused?.();
    return verdict;
  }

  answer = answerCheck;

  private lend(eyes: Eyes, shift: number): Eyes {
    const watching = new Set<() => void>();
    const borrowed: Eyes = {
      get picture() {
        return eyes.picture;
      },
      get width() {
        return eyes.width;
      },
      get name() {
        return eyes.name;
      },
      ...(eyes.grips && { grips: () => eyes.grips!() }),
      get lost() {
        return eyes.lost ?? false;
      },
      get stats() {
        return eyes.stats;
      },
      watch: (see) => {
        const stop = eyes.watch((sight) => see({ ...sight, at: sight.at + shift }));
        watching.add(stop);
        return () => {
          watching.delete(stop);
          stop();
        };
      },
      expect: (people) => eyes.expect(people),
      ended: () => undefined,
      // A game that closes it has gone over to phones.
      close: () => this.turnOff(),
    };
    this.lent = { eyes: borrowed, back: () => watching.forEach((stop) => stop()) };
    return borrowed;
  }

  private unlend(): void {
    this.lent?.back();
    this.lent = null;
  }

  /** The game is gone, and so is whatever it was asking. The camera stays on. */
  takeBack(): void {
    answerCheck('stop');
    this.unlend();
  }

  turnOff(): void {
    this.takeBack();
    this.eyes?.close();
    this.eyes = null;
    this.checked = false;
  }
}
