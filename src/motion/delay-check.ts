/**
 * Measures how far behind this screen's picture is: a ball bounces on a line without a sound, and
 * people tap their phones (or the space bar) each time they see it land. `checkDelay` is the check
 * itself. A game can offer it with `delayCheck`: spread `commands` into the palette, and stand still
 * while `checking`.
 */
import type { Command } from '../shared/commands.ts';
import { $, h } from '../shared/dom.ts';
import { BEAT_MS, MOST_DELAY, readTaps, saveScreenDelay, screenDelay, TAPS } from './delay.ts';
import type { Phones } from './phones.ts';

/** With nobody tapping for this long, the game goes on. */
const QUIET_MS = 20_000;
/** How long the answer stays up. */
const ANSWER_MS = 3500;

/** Closes the check that is on, if there is one. */
let stop: (() => void) | null = null;

/** Covers `into` until it is done. Saves the delay and gives it in milliseconds, or null if there was no answer. */
export function checkDelay(phones: Pick<Phones, 'taken' | 'hearTaps'>, into: HTMLElement): Promise<number | null> {
  stop?.();
  return new Promise((resolve) => {
    let answer: number | null = null;
    const title = h('h2');
    const text = h('p', { role: 'status' });
    const ball = h('span', { className: 'delay-ball' });
    const pips = Array.from({ length: TAPS }, () => h('i'));
    const page = h(
      'section',
      { className: 'delay-check', ariaLabel: 'Check the screen’s delay' },
      title,
      text,
      h('div', { className: 'delay-court' }, ball),
      h('div', { className: 'delay-pips', ariaHidden: 'true' }, ...pips),
      h('button', { type: 'button', className: 'btn', dataset: { cmd: 'check-done' } }, 'Close'),
    );
    const say = (heading: string, words: string) => {
      title.textContent = heading;
      text.textContent = words;
    };
    say('Tap when the ball lands', phones.taken.length ? 'Tap your phone each time it touches the line. Go by what you see.' : 'Press Space, or tap here, each time it touches the line. Go by what you see.');

    const start = performance.now() + BEAT_MS;
    const taps = new Map<string, number[]>();
    let last = start;

    function tapped(who: string, at: number): void {
      if (answer !== null) return;
      const own = [...(taps.get(who) ?? []), at];
      taps.set(who, own);
      last = performance.now();
      const { count, delay, uneven } = readTaps(own, start);
      pips.forEach((p, i) => p.classList.toggle('is-on', i < count));
      if (uneven) say('Not quite even yet', 'Keep going until you have the rhythm. It takes the last eight taps.');
      if (delay === null) return;
      answer = delay;
      saveScreenDelay(delay);
      phones.hearTaps(null);
      say(delay ? `This screen is ${delay} ms behind` : 'This screen keeps up', delay ? 'What you do now counts from what you saw.' : 'There is nothing to allow for.');
      setTimeout(() => page.isConnected && stop?.(), ANSWER_MS);
    }

    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation(); // Space is a swing in the game underneath
      if (e.key === 'Escape') stop?.();
      else if (!e.repeat) tapped('keys', e.timeStamp);
    };
    window.addEventListener('keydown', key, true);
    page.addEventListener('pointerdown', (e) => {
      if (!(e.target as Element).closest('button')) tapped('touch', e.timeStamp);
    });
    phones.hearTaps((seat, at) => tapped(`phone-${seat}`, at));

    stop = () => {
      stop = null;
      phones.hearTaps(null);
      window.removeEventListener('keydown', key, true);
      page.remove();
      resolve(answer);
    };
    into.append(page);

    const draw = () => {
      if (!page.isConnected) return;
      const now = performance.now();
      if (answer === null && now - last > QUIET_MS) return stop?.();
      const u = (((now - start) % BEAT_MS) + BEAT_MS) % BEAT_MS / BEAT_MS;
      const height = 4 * u * (1 - u);
      const flat = Math.max(0, 1 - height / 0.12) * 0.3;
      ball.style.transform = `translate(-50%, ${-height * 100}cqh) scale(${1 + flat}, ${1 - flat})`;
      requestAnimationFrame(draw);
    };
    draw();
  });
}

export interface DelayCheck {
  commands: Command[];
  readonly checking: boolean;
}

/** Keeps `#delay-text` saying what is allowed for. `changed` runs after a new delay has been saved. */
export function delayCheck(phones: Pick<Phones, 'taken' | 'hearTaps'>, changed?: () => void): DelayCheck {
  const show = () => {
    const ms = screenDelay();
    $('#delay-text').textContent = ms ? `Allowing for ${ms} ms.` : 'A TV can be a tenth of a second behind.';
  };
  const saved = () => {
    show();
    changed?.();
  };
  show();
  return {
    commands: [
      { id: 'check-delay', title: 'Check how far behind this screen is (TVs often are)', run: () => void checkDelay(phones, $('.stage')).then((ms) => ms !== null && saved()) },
      { id: 'check-done', title: 'Close the delay check', enabled: () => stop !== null, run: () => stop?.() },
      { id: 'screen-delay', title: 'Allow for a screen that is behind', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a.trim() === '' || !Number.isFinite(n) || n < 0 || n > MOST_DELAY) throw new Error(`Give a number of milliseconds from 0 to ${MOST_DELAY}`);
        saveScreenDelay(n);
        saved();
        return n ? `Allowing for ${screenDelay()} ms` : 'Allowing for no delay';
      } },
    ],
    get checking() {
      return stop !== null;
    },
  };
}
