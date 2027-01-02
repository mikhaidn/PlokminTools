/** A phone in the Game Lobby: the job, everybody's lines as they are drawn, and one finger's worth of ink. */
import { startPlayer, type Player } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { setUp, type Setup } from './jobs.ts';
import { keepPicture } from './keep.ts';
import { Pen, tidy, Walls, type Line } from './line.ts';
import { countAt } from './shift.ts';
import { say, squeak } from './sound.ts';
import { View, type Drawing } from './view.ts';
import { isPicture, readToPad, type PadView } from './wire.ts';
import type { Spot } from './world.ts';

/** How often the big screen hears about a line that is being drawn, in ms. */
const TELL_MS = 80;

export function startPhone(secret: string): void {
  const canvas = $<HTMLCanvasElement>('#pad');
  const phone = $('#player');
  const view = new View(canvas);
  const scratch = squeak();
  const css = getComputedStyle(phone);
  const colour = (seat: number) => css.getPropertyValue(`--player-${seat + 1}`).trim();
  let seat: number | null = null;
  let now: PadView | null = null;
  let setup: Setup | null = null;
  let walls: Walls | null = null;
  /** When the clock started, by this phone. Nobody loses time to a slow connection. */
  let began = 0;
  let counted = 0;
  let pen: Pen | null = null;
  let finger: number | null = null;
  let n = 0;
  let told = 0;
  /** When the pen last moved, because one that is only held makes no sound. */
  let moved = 0;
  const others = new Map<number, Line>();
  let print: string[] = [];
  let player: Player | null = null;
  const picture = $('#pad-picture');

  function open(next: PadView): void {
    const fresh = next.phase !== now?.phase || next.turn !== now.turn;
    if (next.job !== now?.job || next.seed !== now.seed || next.level !== now.level || next.feel.trouble !== now.feel.trouble) {
      setup = setUp(next.job, next.level, next.seed, next.feel.trouble);
      walls = new Walls(setup);
    }
    now = next;
    phone.dataset.phase = next.phase;
    $('#pad-title').textContent = next.title;
    $('#pad-text').textContent = next.text;
    if (next.phase !== 'over') {
      picture.hidden = $('#pad-keep').hidden = true;
      print = [];
    }
    if (!fresh) return;
    finger = null;
    scratch(0);
    if (next.phase === 'look' || next.phase === 'draw') {
      pen = null;
      others.clear();
    }
    began = performance.now() - next.at;
    counted = 0;
    if (next.phase === 'draw') {
      n = 0;
      if (next.on) {
        say('draw');
        navigator.vibrate?.(30);
      }
    }
  }
  const left = () => (now?.phase === 'draw' ? Math.max(0, 1 - (performance.now() - began) / (now.feel.seconds * 1000)) : 1);

  function tell(up: boolean): void {
    if (!now || !pen) return;
    told = performance.now();
    // By the clock, so that a phone that was reloaded isn't taken for an old message.
    n = Math.max(n + 1, Math.round(told - began));
    player?.tell({ k: 'line', turn: now.turn, n, line: tidy(pen.line), up }, up ? 'sure' : 'fast');
  }
  const spot = (e: PointerEvent): Spot => {
    const box = canvas.getBoundingClientRect();
    return view.toWorld(e.clientX - box.left, e.clientY - box.top);
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (now?.phase !== 'draw' || !now.on || finger !== null || !walls || !left()) return;
    finger = e.pointerId;
    pen = new Pen(walls, now.ink);
    pen.down(spot(e));
    tell(false);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // It was lifted already.
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger || !pen) return;
    const before = pen.used;
    for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) pen.move(spot(c));
    if (pen.used === before) return;
    moved = performance.now();
    scratch(Math.min(20, (pen.used - before) * 40));
    if (performance.now() - told > TELL_MS) tell(false);
  });
  function lift(): void {
    finger = null;
    scratch(0);
    say('lift');
    tell(true);
  }
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, (e) => e.pointerId === finger && lift());
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function frame(time: number): void {
    requestAnimationFrame(frame);
    if (!now || !setup || seat === null || !canvas.clientWidth) return;
    if (finger !== null && !left()) lift();
    if (time - moved > 70) scratch(0);
    view.fit();
    const lines: Drawing[] = [...others].filter(([s]) => s !== seat).map(([s, line]) => ({ line, colour: colour(s) }));
    if (pen) lines.push({ line: pen.line, colour: colour(seat), ink: finger === null ? null : pen.left });
    // What it comes to is on the big screen, so here it stays as it was drawn.
    const since = performance.now() - began;
    const count = now.phase === 'set' ? countAt(since, now.feel.count) : 0;
    if (count && count !== counted) navigator.vibrate?.(25);
    counted = count;
    const phase = now.phase === 'roll' || now.phase === 'tally' ? 'set' : now.phase;
    view.draw({ setup, phase, at: phase === 'draw' || count ? since : 0, count, left: left(), take: null, frame: 0, lines, ghosts: now.ghosts, gravity: now.feel.gravity, hud: null, time, ...(phase === 'draw' && now.on ? { shout: 'Draw!' } : {}) });
    const bar = $('#pad-time');
    bar.style.transform = `scaleX(${left()})`;
    bar.classList.toggle('is-late', left() < 0.25);
  }

  player = startPlayer({
    secret,
    linked: (to) => (seat = to),
    message: (data) => {
      const msg = readToPad(data);
      if (!msg) return;
      if (msg.k === 'view') return open(msg);
      if (msg.k === 'jolt') return void navigator.vibrate?.(Math.round(30 + msg.force * 150));
      if (msg.k === 'lines') {
        if (msg.turn === now?.turn) for (const [s, line] of msg.lines) others.set(s, line);
        return;
      }
      if (print.length !== msg.of) print = new Array<string>(msg.of).fill('');
      print[msg.at] = msg.data;
      const url = print.join('');
      if (print.includes('') || !isPicture(url)) return;
      picture.replaceChildren(Object.assign(new Image(), { src: url, alt: 'The fridge, with everything you built on it' }));
      picture.hidden = $('#pad-keep').hidden = false;
    },
    commands: [
      { id: 'keep', title: 'Keep the picture of the fridge', enabled: () => !picture.hidden, gesture: true, run: () => keepPicture($<HTMLImageElement>('#pad-picture img')) },
    ],
  });
  void document.fonts.load('40px Caprasimo');
  requestAnimationFrame(frame);
}
