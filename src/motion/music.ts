/** What plays under a game while it is on. `Phones` does all of this for a game that has a `music`. */
import type { Command } from '../shared/commands.ts';
import { RATE, type Sound } from './band.ts';
import type { Score } from './score.ts';
import { musicOut } from './synth.ts';

/** `held` while the game stands still. */
export type Mood = 'off' | 'held' | 'on';

const LEVELS: Readonly<Record<Mood, number>> = { off: 0, held: 0.4, on: 1 };
/** How quickly it changes, in seconds. */
const GLIDE = 0.35;
/** After this many of those there is nothing left to hear. */
const GONE = 6;

let wanted = true;
/** The one of this page, for when somebody turns music off or on. */
let refresh: () => void = () => undefined;

/** Music at all, or only the sounds of the game. */
export function setMusic(on: boolean): void {
  wanted = on;
  refresh();
}

export const musicCommand: Command = {
  id: 'music',
  title: 'Music on or off',
  run: () => {
    setMusic(!wanted);
    return wanted ? 'Music on' : 'Music off';
  },
};

function perform(score: Score): Promise<Sound> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./band-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Sound>) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(`No music: ${e.message}`));
    };
    worker.postMessage(score);
  });
}

/** Call the result as often as you like with how it should be now. A tune starts at its beginning whenever it was off. */
export function music(score: Score): (mood: Mood) => void {
  let mood: Mood = 'off';
  let sound: Sound | null = null;
  let asked = false;
  let buffer: AudioBuffer | null = null;
  let playing: { source: AudioBufferSourceNode; level: GainNode; mood: Mood } | null = null;

  refresh = () => {
    if (wanted && !asked) {
      // Before the game starts, so that it is there when it does.
      asked = true;
      perform(score).then((made) => ((sound = made), refresh()), console.info);
    }
    const now = wanted && !document.hidden ? mood : 'off';
    if (now === (playing?.mood ?? 'off')) return;
    const out = musicOut();
    if (!out || !sound) return;
    const { context } = out;
    if (!playing) {
      if (!buffer) {
        buffer = new AudioBuffer({ length: sound.left.length, numberOfChannels: 2, sampleRate: RATE });
        buffer.copyToChannel(sound.left, 0);
        buffer.copyToChannel(sound.right, 1);
      }
      playing = { source: new AudioBufferSourceNode(context, { buffer, loop: true }), level: new GainNode(context, { gain: 0 }), mood: now };
      playing.source.connect(playing.level).connect(out);
      playing.source.start();
    }
    playing.mood = now;
    playing.level.gain.setTargetAtTime(LEVELS[now], context.currentTime, GLIDE);
    if (now !== 'off') return;
    const { source, level } = playing;
    playing = null;
    source.onended = () => level.disconnect();
    source.stop(context.currentTime + GLIDE * GONE);
  };
  document.addEventListener('visibilitychange', () => refresh());
  return (to) => {
    mood = to;
    refresh();
  };
}
