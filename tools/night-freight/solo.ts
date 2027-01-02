/** On your own: the whole line, or from any stop you have been to. */
import { ownPads, rumble, watchPads } from '../../src/motion/gamepad.ts';
import { music, musicCommand } from '../../src/motion/music.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { SoloHand } from './hand.ts';
import { TUNE } from './music.ts';
import { pilot } from './pilot.ts';
import { KEPT_KEY, LEAST, MOST, reached, read, scored, type Kept } from './progress.ts';
import { clamp, H, isLevel, LEVEL_IDS, LEVELS, MOST_PARCELS, MS_PER_TICK, W, type LevelId } from './rules.ts';
import { newRun, rateOf, step } from './run.ts';
import { play } from './sound.ts';
import { STAGES } from './stages.ts';
import type { Run } from './state.ts';
import { callFor, levelName, openText, parcelsText, rackText, scoreText, spareText } from './text.ts';
import { NightView, type Who } from './view.ts';

const LONGEST_MS = 100;
/** How long the end is left on the screen before the panel covers it. */
const LINGER = 260;

export function startSolo(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const canvas = $<HTMLCanvasElement>('#night');
  const view = new NightView(canvas, stage);
  const openButton = $<HTMLButtonElement>('#open');
  let kept: Kept = read(localStorage.getItem(KEPT_KEY));
  const keep = (next: Kept) => {
    kept = next;
    localStorage.setItem(KEPT_KEY, JSON.stringify(kept));
  };
  const seed = () => Math.floor(Math.random() * 2 ** 31);
  const demo = () => newRun('milk', [0], seed(), Math.floor(Math.random() * STAGES.length));

  /** Nobody plays: somebody else flies behind the panel. */
  let mode: 'demo' | 'play' | 'held' = 'demo';
  let run: Run = demo();
  let startedAt = 0;
  let ended: Run | null = null;
  const me: Who = { colour: view.colours.players[0]! };
  const tune = music(TUNE);
  const hand = new SoloHand(canvas, view, { live: () => mode === 'play', reach: () => kept.reach });

  // ---------- Commands ----------

  function start(at: number): void {
    unlockSound();
    void navigator.wakeLock?.request('screen').catch(() => undefined);
    run = newRun(kept.level, [0], seed(), at);
    startedAt = at;
    ended = null;
    go();
  }
  function go(): void {
    hand.letGo();
    mode = 'play';
    show();
  }
  function hold(): void {
    if (mode !== 'play') return;
    hand.letGo();
    mode = 'held';
    show();
  }
  function choose(level: LevelId): void {
    keep({ ...kept, level });
    if (mode === 'held') leave();
    else show();
  }
  function leave(): void {
    run = demo();
    mode = 'demo';
    show();
  }
  function setReach(reach: number): void {
    keep({ ...kept, reach });
    show();
  }

  const palette = installPalette(
    [
      { id: 'start', title: 'Set off', enabled: () => mode !== 'play', run: () => (mode === 'held' ? go() : start(0)) },
      { id: 'stop', title: 'Start from a stop', args: `<1 to ${STAGES.length}>`, run: (a) => {
        const n = Number(a);
        if (!Number.isInteger(n) || n < 1 || n > STAGES.length) throw new Error(`Give a stop from 1 to ${STAGES.length}`);
        if (n > kept.open[kept.level]) throw new Error(`You haven’t been to ${STAGES[n - 1]!.name} yet`);
        start(n - 1);
      } },
      { id: 'open', title: 'Open your parcels', enabled: () => mode === 'play', run: () => hand.open() },
      { id: 'pause', title: 'Pause', enabled: () => mode === 'play', run: hold },
      { id: 'leave', title: 'Give up this run', enabled: () => mode === 'held', run: leave },
      { id: 'timetable', title: 'How hard it is', args: `<${LEVEL_IDS.join(' | ')}>`, run: (a) => {
        if (!isLevel(a)) throw new Error(`Give ${LEVEL_IDS.join(', ')}`);
        if (mode === 'play') hold();
        choose(a);
      } },
      { id: 'reach', title: 'How far the engine goes for how far your finger goes', args: `<${LEAST} to ${MOST}>`, run: (a) => {
        const n = Number(a);
        if (!a || !(n >= LEAST && n <= MOST)) throw new Error(`Give a number from ${LEAST} to ${MOST}`);
        setReach(n);
      } },
      { id: 'unlock', title: 'Open every stop', run: () => {
        for (const id of LEVEL_IDS) keep(reached(kept, id, STAGES.length - 1));
        show();
        return 'Every stop is open';
      } },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
    ],
    {
      when: (c) => (c === 'playing') === (mode === 'play'),
      keymap: [
        { key: 'escape', run: 'pause', when: 'playing' },
        { key: 'space', run: 'open', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  let padInUse: number | null = null;
  watchPads(ownPads, {
    moment: (index, m) => {
      if (m.down.size) padInUse = index;
      if (m.pressed('start') || (mode !== 'play' && m.pressed('a'))) return void palette.exec(mode === 'play' ? 'pause' : 'start');
      if (mode === 'play') hand.feel(m);
    },
    gone: () => hold(),
  });
  // At once, and without a click that waits for the finger to lift.
  openButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    hand.open();
  });
  openButton.addEventListener('click', (e) => e.detail === 0 && hand.open());

  // ---------- Words and numbers ----------

  const levels = $('#levels');
  levels.append(...LEVEL_IDS.map((id) => h('label', {}, h('input', { type: 'radio', name: 'level', value: id }), h('strong', {}, LEVELS[id].name), h('span', {}))));
  levels.addEventListener('change', (e) => choose((e.target as HTMLInputElement).value as LevelId));
  const reach = $<HTMLInputElement>('#reach input');
  Object.assign(reach, { min: LEAST, max: MOST, step: 0.1 });
  reach.addEventListener('input', () => setReach(Number(reach.value)));
  $('#pips').append(...Array.from({ length: MOST_PARCELS }, () => h('i')));

  /** Whatever changes rarely. */
  function show(): void {
    const playing = mode === 'play';
    stage.dataset.phase = playing ? 'play' : 'idle';
    $('#panel').hidden = playing;
    for (const id of ['#pause', '#hold', '#hud', '#open']) $(id).hidden = !playing;
    if (playing) return;
    const held = mode === 'held';
    const won = ended?.phase === 'done';
    const best = kept.best[kept.level];
    $('#panel-title').textContent = held ? 'Standing at a signal' : ended ? (won ? 'All delivered' : 'End of the line') : 'The last freight of the night';
    $('#panel-text').textContent = held
      ? `${STAGES[run.stage]!.name}, ${scoreText(run.score)} points, on the ${levelName(run)}.`
      : ended
        ? `${scoreText(ended.score)} points${startedAt ? `, from ${STAGES[startedAt]!.name}` : ''}, with ${parcelsText(ended.delivered)} delivered unopened.${best > ended.score ? ` Your best is ${scoreText(best)}.` : ''}`
        : `Four stops, one small engine, and a sky full of things that want your parcels.${best ? ` Your best is ${scoreText(best)}.` : ''}`;
    $('#start').replaceChildren(held ? 'Keep going ' : ended ? 'Set off again ' : 'Set off ', h('kbd', {}, '↵'));
    $('#leave').hidden = !held;
    for (const label of levels.querySelectorAll('label')) {
      const input = label.querySelector('input')!;
      const id = input.value as LevelId;
      input.checked = id === kept.level;
      label.querySelector('span')!.textContent = LEVELS[id].about;
    }
    const open = kept.open[kept.level];
    $('#stops').hidden = open < 2 || held;
    $('#stop-list').replaceChildren(...STAGES.slice(0, open).map((s, i) => h('button', { className: 'btn btn-sm', type: 'button', dataset: { cmd: `stop ${i + 1}` } }, `${i + 1}. ${s.name}`)));
    $('#reach').hidden = !handheld;
    reach.value = String(kept.reach);
  }

  let shown = '';
  /** Whatever changes all the time. */
  function count(): void {
    const [engine] = run.engines;
    const parcels = engine?.parcels ?? 0;
    const call = mode === 'play' ? callFor(run) : null;
    const now = [scoreText(run.score), spareText(run.spare), parcels, call];
    const key = JSON.stringify(now);
    if (key === shown) return;
    shown = key;
    $('#score').textContent = scoreText(run.score);
    $('#spare').textContent = spareText(run.spare);
    $('#open-text').textContent = openText(parcels);
    openButton.setAttribute('aria-label', `${openText(parcels)}. ${rackText(parcels)}`);
    openButton.classList.toggle('is-empty', parcels === 0);
    [...$('#pips').children].forEach((pip, i) => pip.classList.toggle('is-on', i < parcels));
    $('#call').hidden = !call;
    $('#call-title').textContent = call?.title ?? '';
    $('#call-text').textContent = call?.text ?? '';
  }

  // ---------- Frame loop ----------

  function tick(): void {
    const engine = run.engines[0]!;
    step(run, new Map([[0, mode === 'play' ? hand.take(engine) : pilot(run, engine)]]));
    view.hear(run, () => me);
    if (mode !== 'play') {
      if (run.phase === 'done' || run.phase === 'over' || run.phase === 'clear') run = demo();
      return;
    }
    play(run.happened);
    for (const e of run.happened) {
      if (e.k === 'stage') keep(reached(kept, run.level, run.stage));
      const shake = e.k === 'derail' ? 1 : e.k === 'uncouple' ? 0.6 : 0;
      if (!shake) continue;
      navigator.vibrate?.(shake * 90);
      if (padInUse !== null) rumble(ownPads, padInUse, shake);
    }
    if ((run.phase !== 'over' && run.phase !== 'done') || run.since < (run.phase === 'done' ? LINGER * 2 : LINGER)) return;
    // Only the whole line counts as a best.
    if (startedAt === 0) keep(scored(kept, run.level, run.score));
    ended = run;
    leave();
  }

  let last = performance.now();
  let behind = 0;
  function frame(): void {
    requestAnimationFrame(frame);
    const now = performance.now();
    const elapsed = Math.min(LONGEST_MS, now - last);
    last = now;
    const tall = handheld && canvas.clientHeight > canvas.clientWidth;
    stage.toggleAttribute('data-tall', tall);
    view.under = tall ? Math.round(canvas.clientHeight - (canvas.clientWidth * H) / W) : 0;
    stage.style.setProperty('--picture', `${canvas.clientHeight - view.under}px`);
    if (mode !== 'held') {
      behind += (elapsed * rateOf(run)) / MS_PER_TICK;
      for (; behind >= 1; behind--) tick();
    }
    view.draw(run, () => me, mode === 'held' ? 0 : elapsed, clamp(behind, 0, 1));
    count();
    tune(mode === 'play' ? 'on' : mode === 'held' ? 'held' : 'off');
  }
  document.addEventListener('visibilitychange', () => document.hidden && hold());
  show();
  requestAnimationFrame(frame);
}
