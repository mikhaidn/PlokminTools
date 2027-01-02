/** What the night sounds like. */
import { noise, rumble, tone } from '../../src/motion/synth.ts';
import type { Happening } from './state.ts';

const chord = (notes: readonly number[], seconds: number, volume: number, type: OscillatorType = 'triangle', slide = 1) => notes.forEach((f) => tone(f, f * slide, seconds, volume, type));
/** One after another. */
const tune = (notes: readonly number[], gap: number, seconds: number, volume: number) => notes.forEach((f, i) => setTimeout(() => tone(f, f, seconds, volume, 'triangle'), i * gap));

/** Two notes, and steam. */
export function whistle(long = 1): void {
  chord([587, 740, 880], 0.5 * long, 0.12, 'triangle', 1.015);
  noise(2600, 0.45 * long, 0.5);
}

/** Of everything that happens in a tick, each kind once, or a crowd would be deafening. */
export function play(happened: readonly Happening[]): void {
  const heard = new Set<string>();
  for (const e of happened) {
    const key = e.k === 'boom' ? `boom ${e.what}` : e.k === 'fire' ? `fire ${e.what}` : e.k;
    if (heard.has(key)) continue;
    heard.add(key);
    sound(e);
  }
}

let lastHit = 0;
let lastBolt = 0;
function sound(e: Happening): void {
  const now = performance.now();
  switch (e.k) {
    case 'fire':
      if (e.what === 'rocket') return noise(1400, 0.16, 0.16);
      if (e.what === 'beam') return tone(1900, 500, 0.14, 0.035, 'sawtooth');
      // All night long, so barely.
      if (now - lastBolt < 140) return;
      lastBolt = now;
      return tone(880, 420, 0.05, 0.018, 'triangle');
    case 'hit':
      if (now - lastHit < 60) return;
      lastHit = now;
      return tone(1500, 1100, 0.03, 0.04, 'square');
    case 'boom':
      if (e.what === 'moth' || e.what === 'bat') {
        noise(1800, 0.09, 0.45);
        return tone(620, 180, 0.09, 0.09, 'triangle');
      }
      if (e.what === 'crate') return noise(700, 0.14, 0.8);
      if (e.what === 'boss' && e.size > 100) {
        rumble(260, 1.7, 1.1, 9);
        noise(300, 0.9, 2);
        return tone(150, 30, 1.3, 0.5, 'triangle');
      }
      if (e.what === 'engine') {
        noise(420, 0.55, 1.6);
        return tone(300, 45, 0.6, 0.35, 'sawtooth');
      }
      noise(600, 0.2, 0.8);
      return tone(260, 70, 0.18, 0.2, 'triangle');
    case 'parcel':
      // A step higher for each one that is held.
      return tune([523, 587, 659, 784, 1047].slice(Math.max(0, e.held - 1), e.held + 1), 60, 0.16, 0.13);
    case 'open':
      if (e.gift === 'whistle') {
        whistle(2);
        return rumble(300, 1.1, 0.7, 8);
      }
      noise(3000, 0.12, 0.35);
      return tune([392, 523, 659, 784], 55, 0.2, 0.13);
    case 'empty':
      return tone(220, 180, 0.1, 0.1, 'triangle');
    case 'uncouple':
      noise(900, 0.25, 1.2);
      return tone(440, 110, 0.25, 0.25, 'square');
    case 'bump':
      return noise(1900, 0.05, 0.4);
    case 'back':
      return whistle(0.6);
    case 'stage':
      return whistle();
    case 'warn':
      return [0, 420, 840].forEach((ms) => setTimeout(() => chord([196, 208], 0.34, 0.15, 'sawtooth', 0.97), ms));
    case 'bell':
      chord([523, 1310, 1960], 0.9, 0.08);
      return;
    case 'odd':
      return tune([659, 831, 988, 1319], 110, 0.5, 0.08);
    case 'clear':
      return tune([392, 494, 587, 784, 988], 110, 0.5, 0.14);
    case 'over':
      return tune([392, 370, 349, 262], 240, 0.6, 0.14);
    case 'done':
      tune([392, 494, 587, 784, 988, 1175, 1568], 130, 0.9, 0.14);
      return void setTimeout(() => whistle(2.4), 1100);
  }
}
