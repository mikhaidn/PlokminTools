import type { BrowserContext, FrameLocator, Page } from '@playwright/test';

interface Heard {
  /** What the page plays through. */
  out: GainNode | null;
  /** How often something sounded. */
  count: number;
  /** How many tunes are playing. */
  tunes: number;
  meter: AnalyserNode | null;
}
type Ears = Window & { heard?: Heard };
type Place = Page | FrameLocator;

/** Keeps what a page plays, so a test can see how loud that is, how often something sounded, and whether there is music. */
export const listen = (context: BrowserContext) =>
  context.addInitScript(() => {
    const heard: Heard = ((window as Ears).heard = { out: null, count: 0, tunes: 0, meter: null });
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        heard.out = this as GainNode;
        heard.meter = new AnalyserNode(this.context, { fftSize: 32768 });
        connect.call(this, heard.meter);
      } else if (to === heard.out) heard.count++;
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
    // Nothing but music goes round for this long.
    const isTune = (source: AudioScheduledSourceNode) => source instanceof AudioBufferSourceNode && (source.buffer?.duration ?? 0) > 30;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (isTune(this)) heard.tunes++;
      return start.apply(this, when);
    };
    const { stop } = AudioScheduledSourceNode.prototype;
    AudioScheduledSourceNode.prototype.stop = function (when) {
      if (isTune(this)) heard.tunes--;
      return stop.call(this, when);
    };
  });

export const heardBy = (screen: Place) => screen.locator('body').evaluate(() => {
  const heard = (window as Ears).heard;
  return { loudness: heard?.out?.gain.value ?? null, count: heard?.count ?? 0 };
});

export const tunesIn = (screen: Place) => screen.locator('body').evaluate(() => (window as Ears).heard?.tunes ?? 0);

/** What comes out of the speakers, over the last half second or so. */
export const levelOf = (screen: Place) => screen.locator('body').evaluate(() => {
  const meter = (window as Ears).heard?.meter;
  if (!meter) return 0;
  const wave = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(wave);
  return Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);
});
