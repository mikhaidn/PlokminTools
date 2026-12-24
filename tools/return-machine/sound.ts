/** Synthesised court sounds, so there is nothing to download. */
let ctx: AudioContext | null = null;
let muted = false;

/** Browsers only allow sound after a tap or key press, so call this from one. */
export function unlockSound(): void {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

export function toggleMute(): boolean {
  muted = !muted;
  return muted;
}

function tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'sine'): void {
  if (!ctx) return;
  const osc = new OscillatorNode(ctx, { type, frequency: from });
  const gain = new GainNode(ctx, { gain: volume });
  const t = ctx.currentTime;
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(t + seconds);
}

function noise(frequency: number, seconds: number, volume: number): void {
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const source = new AudioBufferSourceNode(ctx, { buffer });
  const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 0.8 });
  source.connect(filter).connect(new GainNode(ctx, { gain: volume })).connect(ctx.destination);
  source.start();
}

export type Sound = 'load' | 'launch' | 'bounce' | 'hit' | 'net' | 'target' | 'miss';

export function play(sound: Sound): void {
  if (muted || ctx?.state !== 'running') return;
  switch (sound) {
    case 'load':
      return tone(520, 500, 0.09, 0.05, 'square');
    case 'launch':
      noise(500, 0.16, 0.9);
      return tone(170, 60, 0.18, 0.5);
    case 'bounce':
      return tone(230, 90, 0.08, 0.3);
    case 'hit':
      noise(1900, 0.06, 1.1);
      return tone(420, 150, 0.12, 0.6);
    case 'net':
      return noise(300, 0.25, 0.8);
    case 'target':
      tone(660, 660, 0.12, 0.2, 'triangle');
      setTimeout(() => tone(990, 990, 0.25, 0.2, 'triangle'), 90);
      return;
    case 'miss':
      return tone(180, 110, 0.2, 0.15, 'triangle');
  }
}
