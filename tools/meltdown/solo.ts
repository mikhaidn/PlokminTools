/** On your own: one snowman, a mountain of your choice, and all the time you want. */
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { clockText, heightOf, newClimb } from './climb.ts';
import { Climber } from './climber.ts';
import { canTilt, Hand } from './hand.ts';
import { isMountain, mountainBy, MOUNTAINS } from './mountains.ts';
import { arrived, climbOf, CONTROLS, isControls, KEPT_KEY, LEAST, MOST, read, withClimb, type Controls, type Kept } from './progress.ts';
import { fell, top } from './sound.ts';
import { fallsText, forecast, metres } from './text.ts';
import { MountainView } from './view.ts';

const SAVE_MS = 1000;
/** How long the weather report stays, in ms. */
const CALL_MS = 3600;
export function startSolo(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const canvas = $<HTMLCanvasElement>('#mountain');
  let kept: Kept = read(localStorage.getItem(KEPT_KEY));
  let mountain = mountainBy(kept.mountain);
  const view = new MountainView(canvas, mountain);
  let playing = false;
  const climber = new Climber(view, mountain, climbOf(kept), (climb) => {
    if (climb.fell) {
      fell();
      say(`${metres(climb.fell)} down`, forecast(climb.falls));
    }
    if (climb.top && !climber.before.top) {
      top();
      view.top(climb.s);
      kept = arrived(kept, climb);
      say('Cold at last', `${clockText(climb.ticks)}, with ${fallsText(climb.falls)}`, 12_000);
      save();
    }
  });
  const hand = new Hand(canvas, view, { live: () => playing, how: () => kept });
  hand.take(climber.climb.s);

  function save(): void {
    kept = withClimb(kept, climber.climb);
    localStorage.setItem(KEPT_KEY, JSON.stringify(kept));
  }

  // ---------- Commands ----------

  async function begin(): Promise<void> {
    if (playing) return;
    unlockSound();
    if (kept.controls === 'tilt' && !(await hand.sensors())) {
      choose('drag');
      toast('This phone isn’t sharing its motion, so drag instead', 4000);
    }
    if (climber.climb.top) startOver();
    void navigator.wakeLock?.request('screen').catch(() => undefined);
    hand.recenter();
    sure = false;
    playing = true;
    show();
  }
  function pause(): void {
    if (!playing) return;
    playing = false;
    hand.letGo();
    save();
    show();
  }
  function startOver(): void {
    climber.put(newClimb(mountain));
    hand.take(climber.climb.s);
    sure = false;
    call = null;
    view.cut();
    save();
    show();
  }
  /** Somebody stays wherever he is on the one that you leave. */
  function goTo(id: string): void {
    pause();
    save();
    kept = { ...kept, mountain: id };
    mountain = mountainBy(id);
    view.go(mountain);
    climber.put(climbOf(kept), mountain);
    hand.take(climber.climb.s);
    sure = false;
    call = null;
    save();
    show();
  }
  function choose(controls: Controls): void {
    kept = { ...kept, controls };
    save();
    show();
  }
  function setSensitivity(sensitivity: number): void {
    kept = { ...kept, sensitivity };
    save();
    show();
  }

  installPalette(
    [
      { id: 'climb', title: 'Climb', enabled: () => !playing, run: () => void begin() },
      { id: 'pause', title: 'Pause', enabled: () => playing, run: pause },
      { id: 'recenter', title: 'Hold the phone like this for the middle', enabled: () => playing && kept.controls === 'tilt', run: () => hand.recenter() },
      { id: 'mountain', title: 'Another mountain', args: `<${MOUNTAINS.map((m) => m.id).join(' | ')}>`, run: (a) => {
        if (!isMountain(a)) throw new Error(`Give ${MOUNTAINS.map((m) => m.id).join(', ')}`);
        goTo(a);
      } },
      { id: 'controls', title: 'Point, drag or tilt', args: `<${CONTROLS.join(' | ')}>`, run: (a) => {
        if (!isControls(a)) throw new Error(`Give ${CONTROLS.join(', ')}`);
        if (a === 'tilt' && !canTilt) throw new Error('Tilting needs a phone or a tablet');
        pause();
        choose(a);
      } },
      { id: 'sensitivity', title: 'How far the hammer goes for how little', args: `<${LEAST} to ${MOST}>`, run: (a) => {
        const n = Number(a);
        if (!a || !(n >= LEAST && n <= MOST)) throw new Error(`Give a number from ${LEAST} to ${MOST}`);
        setSensitivity(n);
      } },
      { id: 'start-over', title: 'Back to the meadow, from nothing', run: () => {
        const { climb } = climber;
        if (sure || climb.top || climb.best < 1) return startOver();
        pause();
        sure = true;
        show();
        return `Do that again to give up ${metres(climb.best)}`;
      } },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
    ],
    {
      when: (c) => (c === 'playing') === playing,
      keymap: [
        { key: 'escape', run: 'pause', when: 'playing' },
        { key: 'enter', run: 'climb', when: 'idle' },
      ],
    },
  );

  // ---------- Words and numbers ----------

  let call: { title: string; detail: string; until: number } | null = null;
  let sure = false;
  const again = $('#again');
  const peaks = $('#mountains');
  peaks.append(...MOUNTAINS.map((m) => h('label', {}, h('input', { type: 'radio', name: 'mountain', value: m.id }), h('strong', {}, m.name), h('span', {}))));
  peaks.addEventListener('change', (e) => goTo((e.target as HTMLInputElement).value));
  const [scheme, slider] = [$('#scheme'), $<HTMLInputElement>('#sensitivity input')];
  scheme.addEventListener('change', (e) => choose((e.target as HTMLInputElement).value as Controls));
  slider.addEventListener('input', () => setSensitivity(Number(slider.value)));

  /** Whatever changes rarely. */
  function show(): void {
    const { climb } = climber;
    const tilting = kept.controls === 'tilt';
    const begun = climb.best >= 1;
    stage.dataset.phase = playing ? 'play' : 'idle';
    stage.dataset.hand = handheld ? kept.controls : 'mouse';
    $('#panel').hidden = playing;
    $('#pause').hidden = $('#altitude').hidden = !playing;
    $('#level').hidden = !playing || !tilting;
    if (playing) return;
    const record = kept.records[kept.mountain];
    for (const [i, m] of MOUNTAINS.entries()) {
      const label = peaks.querySelectorAll('label')[i]!;
      const best = kept.records[m.id];
      label.querySelector('input')!.checked = m === mountain;
      label.querySelector('span')!.textContent = best ? `${metres(m.top.y)}. Your best is ${clockText(best.ticks)}.` : `${metres(m.top.y)}. ${m.about}`;
    }
    $('#panel-title').textContent = climb.top ? 'Cold at last' : begun ? (heightOf(climb.s) < 1 ? 'Back in the meadow' : `${metres(heightOf(climb.s))} up`) : 'Spring has come to the meadow';
    $('#panel-text').textContent = climb.top
      ? `All the way up in ${clockText(climb.ticks)}, with ${fallsText(climb.falls)}.${record && record.ticks < climb.ticks ? ` Your best is ${clockText(record.ticks)}.` : ''}`
      : begun
        ? `${clockText(climb.ticks)} so far, with ${fallsText(climb.falls)}. The top is at ${metres(mountain.top.y)}.`
        : `He is a snowman, so that is bad news. It is still cold at the top, ${metres(mountain.top.y)} up. He has no legs, but he has a hammer.`;
    $('#start').replaceChildren(climb.top ? 'Climb it again ' : begun ? 'Keep climbing ' : 'Climb ', h('kbd', {}, '↵'));
    again.hidden = climb.top || !begun;
    again.textContent = sure ? 'Yes, back to the meadow' : 'Start over';
    scheme.hidden = !handheld;
    $('#tilt').hidden = !canTilt;
    $('#sensitivity').hidden = !handheld;
    for (const input of scheme.querySelectorAll('input')) input.checked = input.value === kept.controls;
    slider.value = String(kept.sensitivity);
  }
  const say = (title: string, detail: string, ms = CALL_MS) => (call = { title, detail, until: performance.now() + ms });
  let shown = '';
  /** Whatever changes all the time. */
  function count(): void {
    const { climb } = climber;
    const now = [metres(heightOf(climb.s)), `${clockText(climb.ticks)} · best ${metres(climb.best)}`];
    if (call && performance.now() > call.until) call = null;
    const key = JSON.stringify([now, playing && call]);
    if (key === shown) return;
    shown = key;
    $('#height').textContent = now[0]!;
    $('#detail').textContent = now[1]!;
    $('#call').hidden = !call || !playing;
    $('#call-title').textContent = call?.title ?? '';
    $('#call-detail').textContent = call?.detail ?? '';
  }

  // ---------- Frame loop ----------

  let lastFrame = performance.now();
  let lastSave = 0;
  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    requestAnimationFrame(frame);
    if (playing) {
      hand.look(climber.climb.s, elapsed);
      climber.advance(elapsed, hand.aim);
      if (time - lastSave > SAVE_MS) {
        lastSave = time;
        save();
      }
    }
    climber.blow(playing);
    view.draw({ snowmen: [{ key: 0, ...climber.moving }], look: 'close', ms: Math.min(100, elapsed), hand: playing && handheld ? hand.aim : null });
    count();
  }

  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.hidden && pause());
  show();
  requestAnimationFrame(frame);
}
