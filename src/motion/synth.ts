/** Synthesised sounds, so there is nothing to download. Each game mixes its own from these. */
let ctx: AudioContext | null = null;
let muted = false;
/** From 0 to 1. */
let loudness = 1;
let out: GainNode | null = null;
/** Music goes through here on its way out. */
let bed: GainNode | null = null;
/** How far music steps back for any other sound, how fast, and how slowly it returns. */
const ASIDE = 0.4;
const ASIDE_S = 0.012;
const RETURN_S = 0.3;
let asideUntil = 0;

/** Browsers only allow sound after a tap or key press, so call this from one. */
export function unlockSound(): void {
  ctx ??= new AudioContext();
  // Safari also stops it for a phone call or another app, and has its own word for that.
  if (ctx.state !== 'running') ctx.resume().catch(() => undefined);
}

/** Calls back whenever the browser starts or stops letting this page make sound, and tries to have it start now. */
export function watchSound(changed: () => void): void {
  unlockSound();
  ctx!.addEventListener('statechange', changed);
}

export function toggleMute(): boolean {
  muted = !muted;
  if (out) out.gain.value = muted ? 0 : loudness;
  return muted;
}

/** Whether the browser lets this page make sound yet. */
export const soundAllowed = (): boolean => ctx?.state === 'running';

/** How loud everything is, 0 to 1. Whatever sounds now changes too, and choosing another loudness ends a mute. */
export function setLoudness(to: number): void {
  if (to !== loudness) muted = false;
  loudness = to;
  if (out) out.gain.value = muted ? 0 : to;
}

/** Everything goes through here. */
function speaker(): GainNode {
  if (!out) {
    out = new GainNode(ctx!, { gain: muted ? 0 : loudness });
    out.connect(ctx!.destination);
  }
  return out;
}

/** What music plays into: behind everything else. Null until sound has been unlocked. */
export function musicOut(): GainNode | null {
  if (!ctx) return null;
  if (!bed) {
    bed = new GainNode(ctx);
    bed.connect(speaker());
  }
  return bed;
}

/** Music makes room for a sound this long, so that whatever a player has to hear is heard. */
function aside(seconds: number): void {
  if (!bed) return;
  const now = ctx!.currentTime;
  asideUntil = Math.max(asideUntil, now + Math.min(seconds, 0.5));
  bed.gain.cancelScheduledValues(now);
  bed.gain.setTargetAtTime(ASIDE, now, ASIDE_S);
  bed.gain.setTargetAtTime(1, asideUntil, RETURN_S);
}

/** Unlocked and not muted. */
const audible = () => !muted && ctx?.state === 'running';

export function tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'sine'): void {
  if (!audible()) return;
  aside(seconds);
  const osc = new OscillatorNode(ctx!, { type, frequency: from });
  const gain = new GainNode(ctx!, { gain: volume });
  const t = ctx!.currentTime;
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(gain).connect(speaker());
  osc.start();
  osc.stop(t + seconds);
}

export function noise(frequency: number, seconds: number, volume: number): void {
  if (!audible()) return;
  aside(seconds);
  const buffer = ctx!.createBuffer(1, Math.ceil(ctx!.sampleRate * seconds), ctx!.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const source = new AudioBufferSourceNode(ctx!, { buffer });
  const filter = new BiquadFilterNode(ctx!, { type: 'bandpass', frequency, Q: 0.8 });
  source.connect(filter).connect(new GainNode(ctx!, { gain: volume })).connect(speaker());
  source.start();
}

/** Something heavy rolling closer: low noise that swells until it stops, `beats` times a second a little louder. */
export function rumble(frequency: number, seconds: number, volume: number, beats: number): void {
  if (!audible()) return;
  aside(seconds);
  const rate = ctx!.sampleRate;
  const buffer = ctx!.createBuffer(1, Math.ceil(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const edges = Math.min(1, t / 0.04, (seconds - t) / 0.04);
    data[i] = (Math.random() * 2 - 1) * edges * (0.4 + (0.6 * t) / seconds) * (1 + 0.4 * Math.sin(2 * Math.PI * beats * t));
  }
  const source = new AudioBufferSourceNode(ctx!, { buffer });
  const filter = new BiquadFilterNode(ctx!, { type: 'lowpass', frequency, Q: 0.7 });
  source.connect(filter).connect(new GainNode(ctx!, { gain: volume })).connect(speaker());
  source.start();
}

/**
 * Something that keeps rolling for as long as it likes: low noise that is there all along. Call the
 * result whenever its volume or pitch changes; it glides there.
 */
export function rolling(): (frequency: number, volume: number) => void {
  let voice: { filter: BiquadFilterNode; gain: GainNode } | null = null;
  return (frequency, volume) => {
    if (!audible() && !voice) return;
    if (!voice) {
      if (!volume) return;
      const rate = ctx!.sampleRate;
      const buffer = ctx!.createBuffer(1, rate * 2, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const source = new AudioBufferSourceNode(ctx!, { buffer, loop: true });
      voice = { filter: new BiquadFilterNode(ctx!, { type: 'lowpass', frequency, Q: 0.7 }), gain: new GainNode(ctx!, { gain: 0 }) };
      source.connect(voice.filter).connect(voice.gain).connect(speaker());
      source.start();
    }
    voice.filter.frequency.setTargetAtTime(frequency, ctx!.currentTime, 0.04);
    voice.gain.gain.setTargetAtTime(muted ? 0 : volume, ctx!.currentTime, 0.04);
  };
}
