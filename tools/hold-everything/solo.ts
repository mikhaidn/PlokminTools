/** Everything on one screen: somebody alone, people around a tablet, and practising one job. */
import { musicCommand, music } from '../../src/motion/music.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { ideaFor } from './cook.ts';
import { DIALS, feelText, readFeel, USUAL, type Feel } from './feel.ts';
import { paintFridge } from './fridge.ts';
import { JOBS, type JobId } from './jobs.ts';
import { keepPicture } from './keep.ts';
import { Pen, Walls } from './line.ts';
import { lookAt } from './look.ts';
import { TUNE } from './music.ts';
import { feelOf, keep, LEVELS, load, MOST_PEOPLE, withFeel, withSeen } from './settings.ts';
import { Shift } from './shift.ts';
import { say, sayCount, sayCue, squeak } from './sound.ts';
import { awards, eggsLeft, ending, JOB_TEXT, tallyText, verdict } from './text.ts';
import { View } from './view.ts';
import type { Spot } from './world.ts';

/** Longer than this between two frames, and the page wasn't there. */
const LONGEST_FRAME = 60;
const NAMES = ['Orange', 'Blue', 'Green', 'Pink'];

export function startSolo(): void {
  $('#screen').hidden = false;
  const root = $('.stage');
  const canvas = $<HTMLCanvasElement>('#kitchen');
  const view = new View(canvas);
  const news = $('#news');
  const tune = music(TUNE);
  const scratch = squeak();
  const css = getComputedStyle(root);
  const colours = Array.from({ length: 8 }, (_, i) => css.getPropertyValue(`--player-${i + 1}`).trim());
  const who = { name: (seat: number) => NAMES[seat] ?? '', colour: (seat: number) => colours[seat]! };
  let kept = load();
  let feel = feelOf(kept);
  const save = () => keep(kept);

  let shift: Shift | null = null;
  let paused = false;
  let tuning = false;
  let picture: HTMLCanvasElement | null = null;
  let walls: Walls | null = null;
  const pens = new Map<number, Pen>();
  /** Fingers that are down, and whose line each of them is drawing. */
  const fingers = new Map<number, { seat: number; to: Spot }>();
  let second = 0;
  /** When a pen last moved, because one that is only held makes no sound. */
  let moved = 0;

  function start(practice?: JobId): void {
    shift = new Shift({ feel, seen: kept.seen, ...(practice ? { practice, level: kept.level } : {}) }, {
      began: (phase) => {
        const s = shift!;
        fingers.clear();
        scratch(0);
        if (phase === 'look') {
          say('card');
          if (!s.practice) {
            kept = withSeen(kept, s.setup.id);
            save();
          }
          news.textContent = `${JOB_TEXT[s.setup.id].name}. ${JOB_TEXT[s.setup.id].brief}`;
        } else if (phase === 'draw') {
          say('draw');
          pens.clear();
          walls = new Walls(s.setup);
          second = Math.ceil(feel.seconds);
        } else if (phase === 'set') say('set');
        else if (phase === 'tally') news.textContent = `${verdict(s)}. ${tallyText(s)}`;
        else if (phase === 'over') end();
      },
      cue: sayCue,
      counted: sayCount,
    });
    for (let seat = 0; seat < (practice ? 1 : kept.people); seat++) shift.enter(seat);
    // Nobody at this screen has to be quick before they have seen it.
    shift.waits = () => true;
    paused = false;
    picture = null;
    shift.begin();
    show();
  }
  function end(): void {
    const s = shift!;
    const { title, text } = ending(s);
    const better = !kept.best || s.saved > kept.best.jobs || (s.saved === kept.best.jobs && s.eggs > kept.best.eggs);
    if (better) {
      kept = { ...kept, best: { jobs: s.saved, eggs: s.eggs } };
      save();
    }
    picture = paintFridge(s.done, colours, text);
    $('#fridge').replaceChildren(picture);
    $('#end-title').textContent = title;
    $('#end-text').textContent = `${text} ${better ? 'That is the best on this screen.' : ''}`;
    $('#awards').replaceChildren(...awards(s.records).map((a) => h('li', {}, h('strong', {}, a.title), ` ${who.name(a.seat)} ${a.why}.`)));
    say('end');
    show();
  }

  // ---------- Fingers ----------

  /** Whose finger this is: somebody's who hasn't drawn yet, or else whoever drew nearest to it starts over. */
  function seatAt(at: Spot): number | null {
    const s = shift!;
    const busy = new Set([...fingers.values()].map((f) => f.seat));
    const free = s.seats.find((seat) => !pens.has(seat) && !busy.has(seat));
    if (free !== undefined) return free;
    let [best, near] = [null as number | null, Infinity];
    for (const seat of s.seats) {
      if (busy.has(seat)) continue;
      const line = pens.get(seat)?.line ?? [];
      for (let i = 0; i < line.length; i += 2) {
        const d = Math.hypot(line[i]! - at.x, line[i + 1]! - at.y);
        if (d < near) [near, best] = [d, seat];
      }
      best ??= seat;
    }
    return best;
  }
  const spot = (e: PointerEvent): Spot => {
    const box = canvas.getBoundingClientRect();
    return view.toWorld(e.clientX - box.left, e.clientY - box.top);
  };
  canvas.addEventListener('pointerdown', (e) => {
    unlockSound();
    const s = shift;
    if (!s || paused || tuning) return;
    e.preventDefault();
    if (s.phase === 'look' || s.phase === 'tally') {
      // Enough looked.
      if (s.at > 350) s.hurry();
      return;
    }
    if (s.phase !== 'draw') return;
    const at = spot(e);
    const seat = seatAt(at);
    if (seat === null) return;
    const pen = new Pen(walls!, s.ink);
    pen.down(at);
    pens.set(seat, pen);
    fingers.set(e.pointerId, { seat, to: at });
    s.put(seat, pen.line, false);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // It was lifted already.
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger || paused) return;
    const pen = pens.get(finger.seat)!;
    const before = pen.used;
    for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) pen.move(spot(c));
    shift!.put(finger.seat, pen.line, false);
    if (pen.used === before) return;
    moved = performance.now();
    scratch(Math.min(20, (pen.used - before) * 40));
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    canvas.addEventListener(type, (e) => {
      const finger = fingers.get(e.pointerId);
      if (!finger) return;
      fingers.delete(e.pointerId);
      scratch(0);
      say('lift');
      shift?.put(finger.seat, pens.get(finger.seat)!.line, true);
    });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- The frame ----------

  let last = 0;
  function frame(time: number): void {
    requestAnimationFrame(frame);
    const ms = Math.min(LONGEST_FRAME, time - last);
    last = time;
    const s = shift;
    if (!s || s.phase === 'over') return;
    if (time - moved > 70) scratch(0);
    if (!paused && !tuning && !document.hidden) {
      s.step(ms);
      if (s.phase === 'draw') {
        const left = Math.ceil(feel.seconds - s.at / 1000);
        if (left < second && left > 0 && !s.holding) say(left <= 3 ? 'hurry' : 'tick');
        second = Math.min(second, left);
      }
    }
    // Ending the session may just have put the picture away.
    if ((shift as Shift | null) !== s || (s.phase as string) === 'over') return;
    view.fit();
    const look = lookAt(s, who, time);
    if (s.holding && look.hud) look.hud.brief = kept.people > 1 && !s.practice ? `${kept.people} fingers, one line each. The clock waits for the first.` : 'One line. The clock waits for your finger.';
    view.draw(look);
  }

  // ---------- What is on the screen ----------

  function show(): void {
    const over = shift?.phase === 'over';
    root.dataset.view = shift ? (over ? 'end' : 'play') : 'cover';
    $('#cover').hidden = shift !== null;
    $('#hold').hidden = !paused;
    $('#tune').hidden = !tuning;
    $('#show-me').hidden = !shift?.practice || (shift.phase !== 'look' && shift.phase !== 'draw');
    $('#end').hidden = !over;
    $('#pause').hidden = !shift || over || paused;
    tune(!shift ? 'off' : paused || tuning || over ? 'held' : 'on');
    for (const [id, value] of [['people', kept.people], ['job', kept.job], ['level', kept.level]] as const)
      for (const b of $(`#${id}`).querySelectorAll('button')) b.ariaPressed = String(b.value === String(value));
    $('#people-text').textContent =
      kept.people === 1 ? 'You get one line each time, and all of the ink.' : `Lay it flat between you. ${['', '', 'Two', 'Three', 'Four'][kept.people]} fingers at once, one line each, and the ink is shared out.`;
    $('#job-text').textContent = JOB_TEXT[kept.job].brief;
    $('#best').textContent = kept.best ? `The best on this screen: ${kept.best.jobs} of 6 jobs. ${eggsLeft(kept.best.eggs)}` : '';
  }
  const picks = (id: string, from: readonly (readonly [string, string])[]) => $(`#${id}`).replaceChildren(...from.map(([v, name]) => h('button', { type: 'button', value: v, dataset: { cmd: `${id} ${v}` } }, name)));
  picks('people', Array.from({ length: MOST_PEOPLE }, (_, i) => [String(i + 1), String(i + 1)] as const));
  picks('job', JOBS.map((j) => [j, JOB_TEXT[j].name] as const));
  picks('level', LEVELS.map((n) => [String(n), String(n)] as const));

  // ---------- The feel ----------

  const dials = DIALS.map((dial) => {
    const out = h('output', {});
    const range = h('input', { type: 'range', ariaLabel: dial.name, min: String(dial.from), max: String(dial.to), step: String(dial.step) });
    range.addEventListener('input', () => change({ ...feel, [dial.id]: Number(range.value) }));
    return { dial, out, range, row: h('div', { className: 'dial' }, h('span', {}, dial.name), out, range, h('small', { className: 'muted' }, dial.more)) };
  });
  $('#dials').replaceChildren(...dials.map((d) => d.row));
  function change(to: Feel): void {
    feel = to;
    if (shift) shift.settings.feel = feel;
    kept = withFeel(kept, feel);
    save();
    for (const { dial, out, range, row } of dials) {
      range.value = String(feel[dial.id]);
      out.textContent = String(feel[dial.id]);
      row.classList.toggle('is-changed', feel[dial.id] !== USUAL[dial.id]);
    }
    $<HTMLInputElement>('#feel-text').value = feelText(feel);
  }
  change(feel);

  // ---------- Commands ----------

  const choose = <T extends string | number>(id: 'people' | 'job' | 'level', title: string, from: readonly T[]) => ({
    id, title, args: `<${from.join(' | ')}>`, run: (a: string) => {
      const to = from.find((v) => String(v) === a.trim().toLowerCase());
      if (to === undefined) throw new Error(`Choose ${from.join(', ')}`);
      kept = { ...kept, [id]: to };
      save();
      show();
    },
  });
  const playing = () => shift !== null && shift.phase !== 'over';
  installPalette(
    [
      { id: 'start', title: 'Start: six jobs, six eggs', enabled: () => !playing() || paused, run: () => {
        unlockSound();
        start();
      } },
      { id: 'practise', title: 'Practise the job that is chosen, for as long as you like', enabled: () => !playing(), run: () => {
        unlockSound();
        start(kept.job);
      } },
      { id: 'again', title: 'Start over', enabled: () => shift !== null, run: () => start(shift!.settings.practice) },
      { id: 'pause', title: 'Hold on, or go on', enabled: () => playing() && !tuning, run: () => {
        paused = !paused;
        show();
      } },
      { id: 'quit', title: 'Back to the cover', enabled: () => shift !== null, run: () => {
        shift = null;
        paused = false;
        $('#fridge').replaceChildren();
        show();
      } },
      { id: 'show-me', title: 'Show me one way to do it, to trace', enabled: () => playing() && shift!.practice && (shift!.phase === 'look' || shift!.phase === 'draw'), run: () => {
        shift!.ghosts = ideaFor(shift!.setup, shift!.setup.ink);
        paused = false;
        show();
      } },
      { id: 'hurry', title: 'Don’t wait: go on', enabled: playing, run: () => shift!.hurry() },
      choose('people', 'How many people are at this screen', Array.from({ length: MOST_PEOPLE }, (_, i) => i + 1)),
      choose('job', 'Which job to practise', JOBS),
      choose('level', 'How rough it is when practising', LEVELS),
      { id: 'tune', title: 'Tune the feel', run: () => {
        tuning = !tuning;
        show();
      } },
      { id: 'feel', title: 'Set the feel from text', args: '<ink=1.2 glue=0.8>', run: (a) => {
        const to = readFeel(a, feel);
        if (feelText(to) === feelText(feel)) throw new Error(`Nothing changed. Try one of ${DIALS.map((d) => d.id).join(', ')}, such as ink=1.2`);
        change(to);
        return feelText(feel) || 'Back to usual';
      } },
      { id: 'usual', title: 'Put the feel back to usual', run: () => change(USUAL) },
      { id: 'copy-feel', title: 'Copy the feel as text', run: async () => {
        const text = feelText(feel);
        if (!text) return 'Nothing is different from usual';
        await navigator.clipboard.writeText(text);
        return `Copied: ${text}`;
      } },
      { id: 'keep', title: 'Keep the picture of the fridge', enabled: () => picture !== null && !playing(), gesture: true, run: () => keepPicture(picture!) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
    ],
    { keymap: [{ key: 'escape', run: 'pause' }] },
  );
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !playing() || paused) return;
    paused = true;
    show();
  });
  void document.fonts.load('40px Caprasimo');
  show();
  requestAnimationFrame(frame);
}
