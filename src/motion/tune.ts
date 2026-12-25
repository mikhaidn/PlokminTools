/**
 * The phone's fourth step: swing a few times the way you normally do, and the game fits itself to
 * that. From here somebody can also copy their last few swings, to show what felt off.
 */
import type { Command } from '../shared/commands.ts';
import { h } from '../shared/dom.ts';
import { readFeel, saveFeel } from './feel.ts';
import type { MotionSample } from './peak.ts';
import type { ToScreen } from './protocol.ts';
import { Recorder, writeRecording } from './record.ts';
import { tone } from './synth.ts';
import { TakeFinder, type Take } from './takes.ts';

export interface Tuning {
  /** What it is remembered as. Games with the same movement can share one. */
  kind: string;
  /** How somebody moves who hasn't been measured. Which numbers there are must not depend on the person. */
  standard: object;
  /** How many good ones it needs. */
  need: number;
  /** One of them, and several: "swing", "swings". */
  one: string;
  many: string;
  /** How to make one, in a sentence or two. */
  how: string;
  /** For movements that `TakeFinder` would be too coarse for: the speeds that begin and end one, in degrees per second. */
  gentle?: { moving: number; quiet: number };
  /** Learns from everything that moved so far. `good` is how many were the real thing, and `hint` what was wrong with the last. */
  fit(takes: readonly Take[]): { good: number; feel: object | null; hint?: string };
  /** Go by these numbers from now on, or by the standard ones. Called with what is remembered as well. */
  use(feel: object | null): void;
  /** What it learned, for the person: a sentence each. */
  learned(feel: object): string[];
  /** What the screen said, if it says how the last one went. It goes in the recording, so leave out names. */
  outcome(title: string, detail: string): string | null;
}

export interface Tuner {
  commands: Command[];
  /** Shows the button, when the phone is being moved and not swiped. */
  offer(on: boolean): void;
  feed(s: MotionSample): void;
  sent(msg: Extract<ToScreen, { t: 'swing' | 'act' }>): void;
  said(title: string, detail: string): void;
}

export function startTuning(tuning: Tuning, root: HTMLElement, open: () => void, close: () => void): Tuner {
  const { kind, need, one, many } = tuning;
  let feel = readFeel(kind, tuning.standard);
  if (feel) tuning.use(feel);

  const button = (cmd: string, text: string, main = false) => h('button', { type: 'button', className: main ? 'btn btn-primary phone-main' : 'btn', dataset: { cmd } }, text);
  const title = h('h1');
  const text = h('p', { role: 'status' });
  const facts = h('ul', { className: 'phone-learned' });
  const code = h('textarea', { className: 'input', readOnly: true, rows: 4, ariaLabel: `Your last ${many}, as text`, hidden: true });
  const begin = button('tune', `Start: ${need} normal ${many}`, true);
  const done = button('tune-done', 'Play', true);
  const cancel = button('tune-done', 'Not now');
  const copy = button('copy-swings', `Copy my last ${many}`);
  const copyNote = h('p', { className: 'text-sm' }, `Still odd? Copy your last ${many} and paste them into the chat about it. The text holds how the phone moved, how the game read that, and your browser and phone model. No names.`);
  const again = h('div', { className: 'phone-buttons' }, button('tune', 'Tune again'), button('untune', 'Forget it'));
  root.append(h('section', { className: 'phone-step phone-tune', dataset: { for: 'tune' } }, title, text, facts, begin, done, cancel, again, copyNote, copy, code));

  const offer = button('tuning', `Tune my ${one}`);
  offer.classList.add('phone-wide');
  offer.hidden = true;
  root.querySelector('.phone-buttons')!.append(offer);

  const finder = new TakeFinder(tuning.gentle?.moving, tuning.gentle?.quiet);
  const recorder = new Recorder();
  /** Everything that moved since it began, while it is measuring. */
  let takes: Take[] | null = null;

  function show(heading: string, words: string, learned: readonly string[] = []): void {
    title.textContent = heading;
    text.textContent = words;
    facts.replaceChildren(...learned.map((l) => h('li', {}, l)));
    facts.hidden = !learned.length;
    const measuring = takes !== null;
    begin.hidden = measuring || feel !== null;
    done.hidden = again.hidden = measuring || feel === null;
    cancel.hidden = !done.hidden;
    copy.hidden = copyNote.hidden = measuring || !recorder.all.length;
    code.hidden = true;
  }
  const showStart = () => (feel ? show(`Tuned to your ${one}`, 'Remembered on this phone.', tuning.learned(feel)) : show(`Make it fit your ${one}`, `Make ${need} ${many} the way you normally would. The game takes them as medium, and stops reading the twist they always have as something you meant.`));

  function measured(take: Take): void {
    takes!.push(take);
    const fit = tuning.fit(takes!);
    // The hand is busy being a racket, so say it in sound.
    const enough = fit.good >= need && fit.feel;
    if (enough) {
      takes = null;
      feel = fit.feel;
      saveFeel(kind, feel);
      tuning.use(feel);
      [660, 880, 1320].forEach((f, i) => setTimeout(() => tone(f, f, 0.2, 0.35, 'triangle'), i * 110));
      navigator.vibrate?.([40, 50, 90]);
      showStart();
      return;
    }
    if (fit.good > counted) {
      tone(880, 870, 0.14, 0.35, 'triangle');
      navigator.vibrate?.(40);
    }
    counted = fit.good;
    show(`${counted} of ${need}`, fit.hint ?? (counted ? 'Got it. Again, the same way.' : tuning.how));
  }
  let counted = 0;

  return {
    commands: [
      { id: 'tuning', title: `Tune the game to your ${one}, or copy your last ${many}`, enabled: () => root.dataset.step === 'play', run: () => {
        takes = null;
        showStart();
        open();
      } },
      { id: 'tune', title: `Make ${need} normal ${many} for the game to learn from`, enabled: () => root.dataset.step === 'tune', run: () => {
        takes = [];
        counted = 0;
        show(`0 of ${need}`, tuning.how);
      } },
      { id: 'tune-done', title: 'Stop tuning and play', enabled: () => root.dataset.step === 'tune', run: () => {
        takes = null;
        close();
      } },
      { id: 'untune', title: 'Forget how you move and use the standard', run: () => {
        feel = null;
        saveFeel(kind, null);
        tuning.use(null);
        showStart();
        return 'Back to the standard';
      } },
      { id: 'copy-swings', title: `Copy your last ${many} as text`, run: async () => {
        if (!recorder.all.length) throw new Error(`Make a few ${many} first`);
        const recording = writeRecording({ game: kind, feel, browser: navigator.userAgent, moves: recorder.all });
        try {
          await navigator.clipboard.writeText(recording);
        } catch {
          code.value = recording;
          code.hidden = false;
          code.select();
          return 'Couldn’t copy by itself. The text is selected for you to copy.';
        }
        return 'Copied. Now paste it into the chat.';
      } },
    ],
    offer: (on) => {
      offer.hidden = !on;
    },
    feed: (s) => {
      const take = finder.feed(s);
      if (!take) return;
      recorder.add(take);
      if (takes) measured(take);
    },
    sent: (msg) => recorder.note([msg.t === 'act' ? msg.name : msg.t, ...Object.entries(msg).flatMap(([k, v]) => (typeof v === 'number' && k !== 'seq' && k !== 'at' ? [`${k} ${v.toFixed(2)}`] : []))].join(' ')),
    said: (heading, words) => {
      const outcome = tuning.outcome(heading, words);
      if (outcome) recorder.result(outcome, performance.now());
    },
  };
}
