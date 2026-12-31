import '../../src/design/index.css';
import '../../src/motion/motion.css';
import '../topping-out/style.css';
import './style.css';
import { ownPads, rumble } from '../../src/motion/gamepad.ts';
import { music, musicCommand } from '../../src/motion/music.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { styled } from '../../src/shared/styled.ts';
import { deviceOfKey, GAMEPAD_START, KEY_DEVICES, padOfGamepad, padOfKeys } from '../topping-out/devices.ts';
import { TUNE } from '../topping-out/music.ts';
import { mountFighters } from '../topping-out/pickers.ts';
import { FIGHTERS, isFighter, MS_PER_TICK, REST, samePad, type FighterKind, type Pad } from '../topping-out/rules.ts';
import { play } from '../topping-out/sound.ts';
import { clockText } from '../topping-out/targets.ts';
import { mountThumbs } from '../topping-out/thumbs.ts';
import { initialClimb, planHere, PLANS, stepClimb, type Climb, type Input } from './climb.ts';
import { FLOORS } from './floors.ts';
import { climbed, read, toppedOut, type Progress } from './progress.ts';
import { sound } from './sound.ts';
import { accidents, CLIMBERS, lineFor } from './text.ts';
import { TowerView } from './view.ts';

/** Half a second of history: what a thumb is doing is only clear a moment after it began. */
const WINDOW = 30;
/** After a pause longer than this it goes on where it was instead of catching up. */
const MAX_CATCH_UP = 20;
const KEPT = 'plokmin:near-miss';
/** How long the foreman's advice for a floor stays, in ticks. */
const NOTE = 130;

function start(): void {
  const stage = $('.stage');
  let kept: Progress = read(localStorage.getItem(KEPT), FLOORS.length);
  const keep = (p: Progress) => {
    kept = p;
    localStorage.setItem(KEPT, JSON.stringify(p));
  };
  /** The floor that Enter starts on. */
  let chosen = kept.open - 1;
  /** Only a climb from the first floor counts for the whole tower. */
  let fromBelow = false;

  // ---------- Simulation and clock ----------

  const sim = new Rollback<Climb, Input>(initialClimb(chosen, kept.who), stepClimb, WINDOW);
  let origin = performance.now();
  let inputs = 0;
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'page', seq: inputs++, data });
  const idle = () => sim.state.phase === 'idle';

  const last = new Map<0 | 1 | 2, { pad: Pad; tick: number }>();
  function hold(pad: Pad, time: number, hand: 0 | 1 | 2 = 0): void {
    const before = last.get(hand) ?? { pad: REST, tick: 0 };
    if (samePad(before.pad, pad)) return;
    // Letting go never comes before pressing.
    const tick = Math.max(sim.oldest, before.tick, Math.min(sim.tick, Math.floor(tickAt(time))));
    last.set(hand, { pad, tick });
    sim.add({ tick, source: `hand-${hand}`, seq: inputs++, data: { k: 'pad', pad, hand } });
  }

  // ---------- Commands ----------

  function climb(floor: number): void {
    unlockSound();
    chosen = floor;
    fromBelow = floor === 0;
    now({ k: 'floor', floor });
  }
  function playAs(who: FighterKind): void {
    keep({ ...kept, who });
    now({ k: 'who', who });
    shown = '';
  }
  const palette = installPalette(
    [
      { id: 'start', title: 'Climb', enabled: idle, run: () => climb(chosen) },
      { id: 'floor', title: 'Go to a floor', args: `<1 to ${FLOORS.length}>`, run: (a) => {
        const n = Number(a);
        if (!Number.isInteger(n) || n < 1 || n > FLOORS.length) throw new Error(`Give a floor from 1 to ${FLOORS.length}`);
        if (n > kept.open) throw new Error(`Floor ${n} isn’t open yet. You are up to ${kept.open}`);
        climb(n - 1);
      } },
      { id: 'fighter', title: 'Climb as somebody else', args: `<${FIGHTERS.join(' or ')}>`, enabled: idle, run: (a) => {
        if (!isFighter(a)) throw new Error(`Give ${FIGHTERS.join(' or ')}`);
        playAs(a);
      } },
      { id: 'retry', title: 'Start this floor over (that is an accident too)', enabled: () => sim.state.phase === 'play', run: () => void now({ k: 'retry' }) },
      { id: 'stop', title: 'Back to the floors', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'unlock', title: 'Open every floor', run: () => {
        keep({ ...kept, open: FLOORS.length });
        shown = '';
        return 'Every floor is open';
      } },
      { id: 'boxes', title: 'Show or hide the grid that floors are built on', run: () => void (boxes = !boxes) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'r', run: 'retry', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  // ---------- Keys, gamepads and thumbs ----------

  // One person has the whole keyboard, so both halves of it are theirs.
  const down = new Set<string>();
  const holdKeys = (time: number) => KEY_DEVICES.forEach((d, i) => hold(padOfKeys(d, new Set([...down].filter((code) => deviceOfKey(code) === d))), time, i as 0 | 1));
  window.addEventListener('keydown', (e) => {
    if (!deviceOfKey(e.code) || idle() || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest('dialog, input, select, textarea')) return;
    e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    holdKeys(e.timeStamp);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code) && holdKeys(e.timeStamp));
  window.addEventListener('blur', () => {
    down.clear();
    holdKeys(performance.now());
  });

  let startHeld = false;
  let padInUse: number | null = null;
  function lookAtGamepads(time: number): void {
    let begin = false;
    for (const g of ownPads()) {
      if (!g) continue;
      const pad = padOfGamepad(g);
      if (pad.b || pad.x || pad.y) padInUse = g.index;
      if (g.index === padInUse) hold(pad, time, 2);
      begin ||= g.buttons[GAMEPAD_START]?.pressed ?? false;
    }
    if (begin && !startHeld) void palette.exec(idle() ? 'start' : 'stop');
    startHeld = begin;
  }
  window.addEventListener('gamepaddisconnected', () => hold(REST, performance.now(), 2));

  const thumbsBox = $('#thumbs');
  const thumbs = mountThumbs(thumbsBox, (hand, pad, at) => hold(pad, at, hand));

  // ---------- Words and numbers ----------

  const showFighter = mountFighters($('#fighters'), playAs, (who) => CLIMBERS[who]);
  function showFloors(): void {
    const { best: quickest, tower } = kept.runs[kept.who];
    showFighter(kept.who);
    stage.dataset.who = kept.who;
    const next = quickest[chosen] === null && !tower ? (chosen ? 'Keep climbing' : 'Start climbing') : 'Climb again';
    $('#panel-title').textContent = tower ? 'Topped out' : 'Thirteen floors to the top';
    $('#panel-text').textContent = tower ? `Your best climb of the whole tower: ${accidents(tower.falls)}, ${clockText(tower.ticks)}.` : 'Get to the hook. Everything else on the site wants you to stay down here.';
    $('#start').replaceChildren(`${next}: floor ${chosen + 1} `, h('kbd', {}, '↵'));
    $('#floors').replaceChildren(
      ...PLANS[kept.who].map(({ floor: { name } }, i) => {
        const open = i < kept.open;
        const best = quickest[i];
        const button = h('button', { type: 'button', disabled: !open, dataset: { cmd: `floor ${i + 1}` } }, h('strong', {}, open ? `${i + 1}. ${name}` : `${i + 1}. Locked`), h('span', {}, best != null ? `Best ${clockText(best)}` : open ? 'Not climbed yet' : `Climb floor ${i} first`));
        if (i === chosen) button.setAttribute('aria-current', 'true');
        return button;
      }),
    );
  }

  let shown = '';
  function show(c: Climb): void {
    const note = c.phase === 'play' && c.tries === 0 && c.t < NOTE;
    const line = c.phase === 'dead' || (c.phase === 'play' && c.tries > 0 && c.t < 70);
    const call =
      c.phase === 'top' ? ['Topped out', fromBelow ? `${FLOORS.length} floors, ${accidents(c.falls)}, ${clockText(c.total)}` : `${accidents(c.falls)} on the way`]
      : note ? [planHere(c).floor.name, planHere(c).floor.note]
      : line ? ['', lineFor(lastHow, c.falls - 1)]
      : null;
    if (c.phase !== 'idle') $('#where-time').textContent = clockText(c.t);
    const key = JSON.stringify([c.phase, c.floor, c.falls, c.streak, call, kept.open]);
    if (key === shown) return;
    shown = key;
    const playing = c.phase !== 'idle';
    stage.dataset.phase = c.phase;
    for (const id of ['#sign', '#where', '#stop']) $(id).hidden = !playing;
    $('#retry').hidden = !playing || c.phase === 'top';
    $('#panel').hidden = playing;
    $('#streak').textContent = String(c.streak);
    $('#falls').textContent = accidents(c.falls);
    $('#where-name').textContent = `Floor ${c.floor + 1}`;
    $('#call').hidden = !call;
    $('#call-title').textContent = call?.[0] ?? '';
    $('#call-title').hidden = !call?.[0];
    $('#call-detail').textContent = call?.[1] ?? '';
    const touching = playing && handheld && c.phase !== 'top';
    if (thumbsBox.hidden === touching) {
      thumbsBox.hidden = !touching;
      if (!touching) thumbs.release();
    }
    if (!playing) showFloors();
    tune(playing ? 'on' : 'off');
  }

  // ---------- Frame loop ----------

  const tune = music({ ...TUNE, bpm: 132 });
  const view = new TowerView($<HTMLCanvasElement>('#tower'));
  const heard = new Set<string>();
  let boxes = false;
  let lastFrame = performance.now();
  let lastHow: Climb['how'] = null;

  function hear(c: Climb): void {
    for (const n of c.noises) {
      if (heard.has(n.id)) continue;
      heard.add(n.id);
      sound(n.kind);
      view.heard(n);
      if (n.kind === 'dead') {
        lastHow = c.how;
        navigator.vibrate?.(70);
        if (padInUse !== null) rumble(ownPads, padInUse, 0.8);
      }
      if (n.kind === 'hook') keep(climbed(kept, c.who, c.floor, c.t));
      if (n.kind === 'hook' && c.floor + 1 < FLOORS.length) chosen = c.floor + 1;
      if (n.kind === 'top' && fromBelow) keep(toppedOut(kept, c.who, c.falls, c.total));
    }
    if (c.phase !== 'play' || c.t < 4) return;
    for (const e of c.fight.events) {
      // Every try counts its own from the start.
      const id = `${c.floor}/${c.falls}/${e.id}`;
      if (heard.has(id)) continue;
      heard.add(id);
      play(e);
      view.happened(e);
    }
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    requestAnimationFrame(frame);
    // The simulation is a tick ahead and drawn on its way there, so a press shows on the next frame.
    let behind = Math.floor(tickAt(time)) + 1 - sim.tick;
    if (behind > MAX_CATCH_UP) {
      origin += (behind - 1) * MS_PER_TICK;
      behind = 1;
    }
    sim.advance(Math.max(0, behind));
    lookAtGamepads(time);
    const c = sim.state;
    const upright = innerHeight > innerWidth;
    view.floor = !thumbsBox.hidden && upright ? thumbsBox.clientHeight : 0;
    const beside = !thumbsBox.hidden && !upright;
    view.under = beside ? 26 : 0;
    view.aside = beside ? innerWidth - Math.min(...[...thumbsBox.querySelectorAll('.keys .key')].map((el) => el.getBoundingClientRect().left)) : 0;
    const at = tickAt(time);
    view.drawClimb({ from: sim.at(sim.tick - 1) ?? c, to: c, part: Math.min(1, Math.max(0, at - Math.floor(at))), ms: Math.min(100, elapsed), boxes });
    hear(c);
    show(c);
  }
  requestAnimationFrame(frame);
}

void styled().then(start);
registerServiceWorker();
