/** The big screen in the Game Lobby: everybody draws on their phone, and it all comes together here. */
import type { GameOptions } from '../../src/motion/lobby.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { paintFridge } from './fridge.ts';
import { lookAt } from './look.ts';
import { TUNE } from './music.ts';
import { feelOf, keep, load, withSeen } from './settings.ts';
import { JOBS_A_DAY, Shift } from './shift.ts';
import { say, sayCount, sayCue } from './sound.ts';
import { awards, ending, JOB_TEXT, tallyText, verdict } from './text.ts';
import { View } from './view.ts';
import { pieces, readFromPad, type PadView } from './wire.ts';

/** How long the fridge is shown before the lobby takes over. */
const END_MS = 15_000;
const LONGEST_FRAME = 120;
/** How often everybody hears what the others have drawn, in ms. */
const SHARE_MS = 90;
/** What the host can ask for, as how much trouble there is. */
const ROUGH: Readonly<Record<string, number>> = { gentle: 0.75, usual: 1, rough: 1.25 };

export function startScreen(): void {
  $('#screen').hidden = false;
  $('#cover').hidden = $('#pause').hidden = true;
  const root = $('.stage');
  root.dataset.view = 'play';
  const view = new View($<HTMLCanvasElement>('#kitchen'));
  const news = $('#news');
  let shift: Shift | null = null;
  let second = 0;
  /** When the lobby gets the screen back. */
  let over: number | null = null;
  const here = new Set<number>();
  /** The newest thing each phone has said, and which lines the others haven't heard of. */
  const heard = new Map<number, number>();
  const fresh = new Set<number>();
  let shared = 0;
  const css = () => getComputedStyle(root);
  let colours: string[] = [];
  const who = { name: playerName, colour: (seat: number) => colours[seat]! };

  // ---------- What the phones see ----------

  function says(s: Shift, seat: number): { title: string; text: string } {
    const job = JOB_TEXT[s.setup.id];
    switch (s.phase) {
      case 'look':
        return { title: job.name, text: s.go > 1 ? 'Same again. Your last lines are still there.' : job.brief };
      case 'draw':
        return s.seats.includes(seat) ? { title: 'Draw!', text: `One line. ${job.short}` } : { title: 'You’re in from the next one', text: 'Until then, shout.' };
      case 'tally':
        return { title: verdict(s), text: tallyText(s) };
      case 'over': {
        const mine = awards(s.records).find((a) => a.seat === seat);
        return mine ? { title: mine.title, text: `${playerName(seat)} ${mine.why}.` } : ending(s);
      }
      default:
        return { title: 'Hands off!', text: 'Look at the big screen.' };
    }
  }
  function tell(seat: number): void {
    const s = shift;
    if (!s) return;
    const { setup } = s;
    const msg: PadView = {
      k: 'view', phase: s.phase, turn: s.turn, ...says(s, seat), job: setup.id, level: setup.level, seed: setup.seed, on: s.phase !== 'draw' || s.seats.includes(seat),
      ink: s.ink, at: Math.min(s.at, 1e6), ghosts: s.ghosts.map((g) => [...g]), feel: s.settings.feel,
    };
    phones.tell(seat, msg);
  }
  const tellAll = () => phones.taken.forEach(tell);
  function share(time: number): void {
    if (!shift || !fresh.size || time - shared < SHARE_MS) return;
    shared = time;
    for (const seat of phones.taken) {
      const lines = [...fresh].filter((s) => s !== seat).map((s): [number, number[]] => [s, shift!.drawn.get(s)?.line ?? []]);
      if (lines.length) phones.tell(seat, { k: 'lines', turn: shift.turn, lines }, 'fast');
    }
    fresh.clear();
  }

  // ---------- People ----------

  const phones = new Phones({
    storageKey: 'plokmin:hold-everything:room',
    hash: 'line',
    music: TUNE,
    seats: MOST_SEATS,
    qr: document.createElement('canvas'),
    joined: (seat) => {
      here.add(seat);
      heard.delete(seat);
      shift?.enter(seat);
      tell(seat);
      // Whoever comes back sees what there is.
      if (shift?.phase === 'draw') for (const s of shift.drawn.keys()) fresh.add(s);
    },
    left: (seat) => {
      here.delete(seat);
      shift?.leave(seat);
    },
    game: (seat, data) => {
      const msg = readFromPad(data);
      if (!msg || !shift || msg.turn !== shift.turn || msg.n <= (heard.get(seat) ?? -1)) return;
      if (!shift.put(seat, msg.line, msg.up)) return;
      heard.set(seat, msg.n);
      fresh.add(seat);
    },
    brokers: () => undefined,
    play: (_, options) => begin(options),
    action: (id) => id === 'hurry' && shift?.hurry(),
  });

  // ---------- The session ----------

  function begin(options: GameOptions): void {
    over = null;
    $('#end').hidden = true;
    root.dataset.view = 'play';
    colours = Array.from({ length: MOST_SEATS }, (_, i) => css().getPropertyValue(`--player-${i + 1}`).trim());
    const feel = feelOf(load());
    shift = new Shift({ seen: load().seen, feel: { ...feel, trouble: feel.trouble * (ROUGH[options.trouble ?? 'usual'] ?? 1) } }, {
      began: (phase) => {
        const s = shift!;
        if (phase === 'look') {
          say('card');
          keep(withSeen(load(), s.setup.id));
          news.textContent = `${JOB_TEXT[s.setup.id].name}. ${JOB_TEXT[s.setup.id].brief}`;
        } else if (phase === 'draw') {
          say('draw');
          heard.clear();
          fresh.clear();
          second = Math.ceil(s.settings.feel.seconds);
        } else if (phase === 'set') say('set');
        else if (phase === 'tally') news.textContent = `${verdict(s)}. ${tallyText(s)}`;
        else if (phase === 'over') end();
        tellAll();
        report();
      },
      counted: sayCount,
      cue: (what) => {
        sayCue(what);
        // All of them feel it. It was everybody's egg.
        if (what.kind === 'fried') for (const seat of phones.taken) phones.tell(seat, { k: 'jolt', force: what.last ? 1 : 0.5 });
      },
    });
    for (const seat of here) shift.enter(seat);
    shift.begin();
  }
  /** Everybody wins, or nobody does. */
  const winners = () => (shift && shift.saved === JOBS_A_DAY ? [...shift.here] : []);
  const report = () => phones.report(shift !== null && (shift.phase !== 'over' || over !== null), winners());

  function end(): void {
    const s = shift!;
    const { title, text } = ending(s);
    const picture = paintFridge(s.done, colours, text);
    $('#fridge').replaceChildren(picture);
    $('#end-title').textContent = title;
    $('#end-text').textContent = text;
    $('#awards').replaceChildren(
      ...awards(s.records).map((a) => {
        const name = h('b', {}, playerName(a.seat));
        name.style.color = who.colour(a.seat);
        return h('li', {}, h('strong', {}, a.title), ' ', name, ` ${a.why}.`);
      }),
    );
    $('#end').hidden = false;
    root.dataset.view = 'end';
    news.textContent = `${title}. ${text}`;
    say('end');
    over = performance.now() + END_MS;
    // Everybody gets a copy.
    const copy = Object.assign(document.createElement('canvas'), { width: picture.width * 0.8, height: picture.height * 0.8 });
    copy.getContext('2d')!.drawImage(picture, 0, 0, copy.width, copy.height);
    const sheets = pieces(copy.toDataURL('image/jpeg', 0.75));
    for (const seat of phones.taken) setTimeout(() => sheets.forEach((piece) => phones.tell(seat, piece)), 200 + seat * 120);
  }

  let last = 0;
  function frame(time: number): void {
    requestAnimationFrame(frame);
    const ms = Math.min(LONGEST_FRAME, time - last);
    last = time;
    if (phones.paused) {
      if (over !== null) over += ms;
      return;
    }
    if (over !== null && performance.now() > over) {
      over = null;
      report();
    }
    const s = shift;
    if (!s || s.phase === 'over') return;
    s.step(ms);
    share(time);
    if (s.phase === 'draw') {
      const left = Math.ceil(s.settings.feel.seconds - s.at / 1000);
      if (left < second && left > 0) say(left <= 3 ? 'hurry' : 'tick');
      second = Math.min(second, left);
    }
    if ((s.phase as string) === 'over') return;
    view.fit();
    view.draw(lookAt(s, who, time));
  }

  installPalette([{ id: 'hurry', title: 'Don’t wait: go on', enabled: () => shift !== null && shift.phase !== 'over', run: () => shift!.hurry() }]);
  void document.fonts.load('40px Caprasimo');
  requestAnimationFrame(frame);
}
