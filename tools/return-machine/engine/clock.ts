/**
 * Estimates another device's clock from ping round trips, so a phone can stamp a swing with
 * the time it happened on the screen's clock. The quickest recent round trip wins: it had the
 * least queueing, so its midpoint is the best guess.
 */
export class ClockSync {
  private samples: { offset: number; rtt: number }[] = [];
  private readonly keep: number;

  constructor(keep = 16) {
    this.keep = keep;
  }

  /** `sent` and `received` are local times; `remote` is the other clock's reading in between. */
  add(sent: number, remote: number, received: number): void {
    const rtt = received - sent;
    if (!(rtt >= 0)) return;
    this.samples.push({ offset: remote - (sent + received) / 2, rtt });
    if (this.samples.length > this.keep) this.samples.shift();
  }

  get ready(): boolean {
    return this.samples.length > 0;
  }

  private get best(): { offset: number; rtt: number } {
    return this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a), this.samples[0] ?? { offset: 0, rtt: 0 });
  }

  /** Quickest recent round trip in ms. */
  get rtt(): number {
    return this.best.rtt;
  }

  toRemote(local: number): number {
    return local + this.best.offset;
  }
}
