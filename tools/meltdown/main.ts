import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { styled } from '../../src/shared/styled.ts';
import { clockText, heightOf, newClimb, stepClimb } from './climb.ts';
import { SUMMIT } from './mountain.ts';
import { arrived, LEAST, MOST, read, type Controls, type Kept } from './progress.ts';
import { clang, fell, thud, top, weather } from './sound.ts';
import { TICK, within, type Aim } from './swing.ts';
import { fallsText, forecast, metres } from './text.ts';
import { aimOf, heldAs, type Held } from './tilt.ts';
import { MountainView } from './view.ts';

const KEPT = 'plokmin:meltdown';
/** After a longer pause than this, in ticks, it goes on where it was instead of catching up. */
const MAX_CATCH_UP = 24;
const SAVE_MS = 1000;
/** The hammer goes this much further than the finger. */
const DRAG = 1.35;
/** A phone with sensors reports within a frame or two. */
const SENSOR_WAIT_MS = 1500;
/** How long the weather report stays, in ms. */
const CALL_MS = 3600;
/** iOS asks before it shares motion. Other browsers don't have this. */
type NeedsPermission = { requestPermission?: () => Promise<PermissionState> };

function start(): void {
  const stage = $('.stage');
  const canvas = $<HTMLCanvasElement>('#mountain');
  const view = new MountainView(canvas);
  let kept: Kept = read(localStorage.getItem(KEPT));
  let climb = kept.climb;
  let before = climb;
  let playing = false;
  /** Where the hammer should be, from the middle of the snowman. */
  let aim: Aim = within({ x: climb.s.hx - climb.s.x, y: climb.s.hy - climb.s.y });

  function save(): void {
    kept = { ...kept, climb };
    localStorage.setItem(KEPT, JSON.stringify(kept));
  }

  // ---------- Tilting ----------

  const canTilt = handheld && typeof DeviceOrientationEvent !== 'undefined';
  let held: Held | null = null;
  let level: Held | null = null;
  let listening = false;

  function listen(): void {
    if (listening) return;
    listening = true;
    window.addEventListener('deviceorientation', (e) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      held = heldAs(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    });
    // Turned on its side, "level" means something else.
    window.addEventListener('orientationchange', () => (level = null));
  }
  /** Has to be called from a tap. */
  async function sensors(): Promise<boolean> {
    if (!canTilt) return false;
    const ask = (DeviceOrientationEvent as unknown as NeedsPermission).requestPermission;
    // Anything but a no is worth a try: whether readings come is what counts.
    if (ask && (await ask.call(DeviceOrientationEvent).catch(() => 'denied')) === 'denied') return false;
    listen();
    const deadline = performance.now() + SENSOR_WAIT_MS;
    while (!held && performance.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    return !!held;
  }

  // ---------- Commands ----------

  async function begin(): Promise<void> {
    if (playing) return;
    unlockSound();
    if (kept.controls === 'tilt' && !(await sensors())) {
      choose('drag');
      toast('This phone isn’t sharing its motion, so drag instead', 4000);
    }
    if (climb.top) startOver();
    void navigator.wakeLock?.request('screen').catch(() => undefined);
    level = null;
    sure = false;
    playing = true;
    origin = performance.now() - done * TICK * 1000;
    show();
  }
  function pause(): void {
    if (!playing) return;
    playing = false;
    drags.clear();
    save();
    show();
  }
  function startOver(): void {
    climb = before = newClimb();
    aim = { x: climb.s.hx - climb.s.x, y: climb.s.hy - climb.s.y };
    sure = false;
    call = null;
    view.cut();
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
      { id: 'recenter', title: 'Hold the phone like this for the middle', enabled: () => playing && kept.controls === 'tilt', run: () => void (level = null) },
      { id: 'controls', title: 'Drag or tilt', args: '<drag or tilt>', run: (a) => {
        if (a !== 'drag' && a !== 'tilt') throw new Error('Give drag or tilt');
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

  // ---------- Fingers and the mouse ----------

  const drags = new Map<number, { x: number; y: number }>();
  let mouse: { x: number; y: number } | null = null;
  const place = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!playing) return;
    if (e.pointerType === 'mouse') return void (mouse = place(e));
    if (kept.controls !== 'drag') return;
    canvas.setPointerCapture(e.pointerId);
    drags.set(e.pointerId, place(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') return void (mouse = place(e));
    const from = drags.get(e.pointerId);
    if (!from || !playing) return;
    const to = place(e);
    drags.set(e.pointerId, to);
    // Any thumb anywhere: only how far it goes counts. Beyond his reach nothing is saved up, so it turns at once.
    const k = (DRAG * kept.sensitivity) / view.scale;
    aim = within({ x: aim.x + (to.x - from.x) * k, y: aim.y - (to.y - from.y) * k });
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, (e) => drags.delete(e.pointerId));
  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  canvas.addEventListener('touchstart', (e) => playing && e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => playing && e.preventDefault());

  function look(): void {
    if (kept.controls === 'tilt' && held && !mouse) {
      level ??= held;
      aim = aimOf(level, held, kept.sensitivity);
    } else if (mouse) aim = within(view.aimAt(climb.s, mouse.x, mouse.y));
  }

  // ---------- Words and numbers ----------

  let call: { title: string; detail: string; until: number } | null = null;
  let sure = false;
  const again = $('#again');
  const [scheme, slider] = [$('#scheme'), $<HTMLInputElement>('#sensitivity input')];
  scheme.addEventListener('change', (e) => choose((e.target as HTMLInputElement).value as Controls));
  slider.addEventListener('input', () => setSensitivity(Number(slider.value)));

  /** Whatever changes rarely. */
  function show(): void {
    const tilting = kept.controls === 'tilt';
    const begun = climb.best >= 1;
    stage.dataset.phase = playing ? 'play' : 'idle';
    stage.dataset.hand = handheld ? kept.controls : 'mouse';
    $('#panel').hidden = playing;
    $('#pause').hidden = $('#altitude').hidden = !playing;
    $('#level').hidden = !playing || !tilting;
    if (playing) return;
    const { record } = kept;
    $('#panel-title').textContent = climb.top ? 'Cold at last' : begun ? (heightOf(climb.s) < 1 ? 'Back in the meadow' : `${metres(heightOf(climb.s))} up`) : 'Spring has come to the meadow';
    $('#panel-text').textContent = climb.top
      ? `All the way up in ${clockText(climb.ticks)}, with ${fallsText(climb.falls)}.${record && record.ticks < climb.ticks ? ` Your best is ${clockText(record.ticks)}.` : ''}`
      : begun
        ? `${clockText(climb.ticks)} so far, with ${fallsText(climb.falls)}. The top is at ${SUMMIT.y} m.`
        : `He is a snowman, so that is bad news. It is still cold at the top, ${SUMMIT.y} m up. He has no legs, but he has a hammer.${record ? ` Your best is ${clockText(record.ticks)}.` : ''}`;
    $('#start').replaceChildren(climb.top ? 'Climb it again ' : begun ? 'Keep climbing ' : 'Climb ', h('kbd', {}, '↵'));
    again.hidden = climb.top || !begun;
    again.textContent = sure ? 'Yes, back to the meadow' : 'Start over';
    scheme.hidden = !canTilt;
    $('#sensitivity').hidden = !handheld;
    for (const input of scheme.querySelectorAll('input')) input.checked = input.value === kept.controls;
    slider.value = String(kept.sensitivity);
  }
  const say = (title: string, detail: string, ms = CALL_MS) => (call = { title, detail, until: performance.now() + ms });
  let shown = '';
  /** Whatever changes all the time. */
  function count(): void {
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

  /** Ticks so far, and the moment of the first. */
  let done = 0;
  let origin = performance.now();
  let lastFrame = performance.now();
  let lastSave = 0;
  let lastClang = 0;
  const wind = weather();

  function tick(): void {
    before = climb;
    climb = stepClimb(climb, aim);
    const { s } = climb;
    const now = performance.now();
    if (s.hold && s.clang > 1.2 && now - lastClang > 50) {
      lastClang = now;
      const hard = Math.min(1, s.clang / 12);
      clang(s.hold, hard);
      view.clang(s, s.hold, hard);
    }
    if (s.thud > 1.8) {
      const hard = Math.min(1, s.thud / 18);
      thud(hard);
      view.thud(s, hard);
      if (hard > 0.4) navigator.vibrate?.(40);
    }
    if (climb.fell) {
      fell();
      say(`${metres(climb.fell)} down`, forecast(climb.falls));
    }
    if (climb.top && !before.top) {
      top();
      view.top(s);
      kept = arrived(kept, climb);
      say('Cold at last', `${clockText(climb.ticks)}, with ${fallsText(climb.falls)}`, 12_000);
      save();
    }
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    requestAnimationFrame(frame);
    let part = 1;
    if (playing) {
      let due = (time - origin) / 1000 / TICK - done;
      if (due > MAX_CATCH_UP) {
        origin += (due - 1) * TICK * 1000;
        due = 1;
      }
      look();
      for (; due >= 1; due--, done++) tick();
      part = due;
      if (time - lastSave > SAVE_MS) {
        lastSave = time;
        save();
      }
    }
    const { s } = climb;
    wind(heightOf(s), Math.hypot(s.vx, s.vy), playing);
    view.draw({ from: before.s, to: s, part, ms: Math.min(100, elapsed), aim, hand: playing && handheld });
    count();
  }

  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.hidden && pause());
  show();
  requestAnimationFrame(frame);
}

void styled().then(start);
registerServiceWorker();
