/** Everything on one screen: people around it, the computer, and Spoilers for one. */
import { musicCommand, music } from '../../src/motion/music.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { comicText, drawCast, printComic } from './comic.ts';
import { Director } from './director.ts';
import { DIALS, feelText, readFeel, TICKS, ticksOf, USUAL, type Feel } from './feel.ts';
import type { Take } from './fight.ts';
import { keepComic } from './keep.ts';
import { Match } from './match.ts';
import { TUNE } from './music.ts';
import { reachOf } from './paper.ts';
import { Deck, reelOf, type Reel } from './reel.ts';
import { SKILLS, type Skill } from './rival.ts';
import { feelOf, keep, load, MOST_COMPUTERS, MOST_PEOPLE, PAGES, withFeel } from './settings.ts';
import { Sketch } from './sketch.ts';
import { pencil, say, sayCue } from './sound.ts';
import { invent, LESSONS, ME, spoil, type Spoiler } from './spoilers.ts';
import { Stage, type Desk } from './stage.ts';
import { CAST, listText, narrator, pageText, points } from './text.ts';

type View = 'cover' | 'fight' | 'spoilers';
/** Longer than this between two frames, and the page wasn't there. */
const LONGEST_FRAME = 60;
/** A finger that is put down while people watch makes it go by this much faster. */
const HURRIED = 3;
const LIVES = 3;
/** In Spoilers, in ms: before the playback, and after it. */
const LEAD = 260;
const AFTER = 900;

export function startSolo(): void {
  $('#screen').hidden = false;
  const root = $('.stage');
  const canvas = $<HTMLCanvasElement>('#page');
  const stage = new Stage(canvas);
  const { view } = stage;
  const news = $('#news');
  const tune = music(TUNE);
  const scratch = pencil();
  let kept = load();
  let feel = feelOf(kept);
  const save = () => keep(kept);

  let now: View = 'cover';
  let paused = false;
  let tuning = false;
  /** Fingers that are down, and whose desk they are on. */
  const fingers = new Map<number, Desk | 'hurry'>();

  // ---------- A fight ----------

  let match: Match | null = null;
  let director: Director | null = null;
  let desks: Desk[] = [];
  let names: (string | null)[] = [];
  let printed: HTMLCanvasElement | null = null;
  let second = 0;

  function fight(): void {
    const { people, computers, skill, pages } = kept.choices;
    match = new Match({ rounds: pages, feel });
    for (let seat = 0; seat < people + computers; seat++) match.enter(seat, seat < people ? undefined : skill);
    names = match.players.map((_, seat) => (people === 1 && !seat ? 'You' : CAST[seat]!));
    director = new Director(match, {
      began: (phase) => {
        const m = match!;
        fingers.clear();
        desks = [];
        scratch(0);
        if (phase === 'look') {
          if (!m.beat) view.clean();
          say(m.beat ? 'tear' : 'paper');
          if (!m.beat) news.textContent = `${pageText(m)}. ${narrator(m, m.round)}`;
        } else if (phase === 'draw') {
          say('draw');
          second = Math.ceil(feel.seconds);
          const ports = stage.ports(people);
          desks = m.fighters.slice(0, people).map((f, seat) => ({ seat, port: ports[seat]!, sketch: f.on ? new Sketch(f, m.paper, m.settings.feel) : null, thump: null }));
        } else if (phase === 'roll') say('down');
        else if (phase === 'tally') {
          view.stain(m.take!);
          say('win');
          news.textContent = `${m.last === null ? 'Nobody' : names[m.last]} gets the page. ${m.seats.map((s) => `${names[s]}: ${points(m.players[s]!.points)}`).join(', ')}.`;
        } else if (phase === 'over') end();
      },
      cue: sayCue,
    });
    // Nobody is waiting for somebody who plays alone.
    director.waits = () => people === 1 && match!.fighters[0]!.on;
    go('fight');
    director.begin();
  }

  function stepFight(ms: number): void {
    const d = director!;
    const m = match!;
    const before = m.phase;
    d.step([...fingers.values()].includes('hurry') ? ms * HURRIED : ms);
    if (before === 'roll' && m.phase === 'look') view.stain(m.take!);
    if (m.phase !== 'draw') return;
    let pace = 0;
    for (const desk of desks) {
      const { sketch, seat } = desk;
      if (!sketch || d.holding) continue;
      const leaping = sketch.pen.leap !== null;
      sketch.until(d.at);
      if (sketch.pen.leap && !leaping) say('leap');
      pace = Math.max(pace, sketch.pace);
      if (sketch.done) m.put(seat, { stroke: sketch.stroke });
    }
    scratch(pace);
    const left = Math.ceil((1 - d.at / (feel.seconds * 1000)) * feel.seconds);
    if (left < second && left > 0) say('tick');
    second = Math.min(second, left);
  }

  function end(): void {
    const m = match!;
    kept = { ...kept, issue: kept.issue + 1 };
    save();
    tune('held');
    printed = printComic(m, names, root, kept.issue);
    $('#comic').replaceChildren(printed);
    $('#print-title').textContent = `${listText(m.winners.map((s) => names[s]!))} ${m.winners.length > 1 || names[m.winners[0]!] === 'You' ? 'get' : 'gets'} the last word`;
    $('#print-text').textContent = comicText(m, names);
    $('#print').hidden = false;
    say('press');
  }

  // ---------- Spoilers ----------

  interface Reading {
    level: number;
    lives: number;
    page: Spoiler | null;
    making: Generator<void, Spoiler> | null;
    phase: 'look' | 'draw' | 'roll' | 'after';
    at: number;
    sketch: Sketch | null;
    take: Take | null;
    reel: Reel | null;
    cleared: boolean;
    told: number;
  }
  let reading: Reading | null = null;
  const deck = new Deck();
  /** The ones that teach don't count. */
  const lessonsLeft = (r: Reading) => r.level <= 0;

  function spoilers(): void {
    // Levels up to 0 are the lessons.
    reading = { level: kept.taught ? 1 : 1 - LESSONS.length, lives: LIVES, page: null, making: null, phase: 'look', at: 0, sketch: null, take: null, reel: null, cleared: false, told: 0 };
    go('spoilers');
    open();
  }
  function open(): void {
    const r = reading!;
    view.clean();
    say('paper');
    Object.assign(r, { page: null, making: null, phase: 'look', at: 0, sketch: null, take: null });
    if (lessonsLeft(r)) r.page = LESSONS[r.level + LESSONS.length - 1]!(feel);
    else r.making = invent(r.level, feel, Math.random);
    hud();
  }
  function hud(): void {
    const r = reading!;
    $('#hud-title').textContent = r.page?.title ?? 'Pencilling…';
    $('#hud-text').textContent = r.page?.hint ?? '';
    $('#hud-count').textContent = lessonsLeft(r) ? `Lesson ${r.level + LESSONS.length} of ${LESSONS.length}` : `Page ${r.level} · ${'●'.repeat(r.lives)}${'○'.repeat(LIVES - r.lives)}`;
    $('#hud-count').ariaLabel = lessonsLeft(r) ? '' : `Page ${r.level}, ${r.lives} of ${LIVES} tries left`;
  }

  function stepSpoilers(ms: number): void {
    const r = reading!;
    if (r.making) {
      const until = performance.now() + 9;
      while (r.making && performance.now() < until) {
        const made = r.making.next();
        if (made.done) [r.page, r.making] = [made.value, null];
      }
      if (r.page) hud();
      return;
    }
    r.at += r.phase === 'roll' && fingers.size ? ms * HURRIED : ms;
    if (r.phase === 'draw') {
      const sketch = r.sketch!;
      const leaping = sketch.pen.leap !== null;
      sketch.until(r.at);
      if (sketch.pen.leap && !leaping) say('leap');
      scratch(sketch.pace);
      if (!sketch.done) return;
      scratch(0);
      say('down');
      fingers.clear();
      const { take, cleared } = spoil(r.page!, sketch.stroke, feel);
      Object.assign(r, { phase: 'roll', at: -LEAD, take, cleared, reel: reelOf(take, feel, deck), told: 0 });
    } else if (r.phase === 'roll') {
      const { cues, length } = r.reel!;
      while (r.told < cues.length && cues[r.told]!.at <= r.at) sayCue(cues[r.told++]!);
      if (r.at < length) return;
      Object.assign(r, { phase: 'after', at: 0 });
      say(r.cleared ? 'win' : 'lose');
      if (!r.cleared && !lessonsLeft(r)) r.lives--;
      news.textContent = r.cleared ? 'Cleared.' : 'Not quite.';
      hud();
    } else if (r.phase === 'after' && r.at > AFTER) next(r);
  }
  function next(r: Reading): void {
    if (r.cleared) {
      if (r.level === 0) {
        kept = { ...kept, taught: true };
        save();
      }
      if (r.level > 0 && r.level > kept.best) {
        kept = { ...kept, best: r.level };
        save();
      }
      r.level++;
      return open();
    }
    if (r.lives > 0) {
      // The same page again: now they know how it goes.
      Object.assign(r, { phase: 'look', at: 0, sketch: null, take: null });
      return;
    }
    const cleared = r.level - 1;
    $('#result-title').textContent = cleared ? `${cleared} ${cleared === 1 ? 'page' : 'pages'} spoiled` : 'They got away with it';
    $('#result-text').textContent = cleared && cleared >= kept.best ? 'Nobody got further on this screen.' : `The most on this screen is ${kept.best}.`;
    $('#result').hidden = false;
    reading = null;
    $('#hud').hidden = true;
    show();
  }
  function drawSpoilers(time: number): void {
    const r = reading;
    stage.fit();
    if (!r) return view.drawBoard(stage.page, { paper: [], next: [], fighters: [] }, { time });
    const port = stage.page;
    if (!r.page) return view.drawBoard(port, { paper: [], next: [], fighters: [] }, { time });
    const { paper, fighters, tracks } = r.page;
    view.reach = reachOf(paper);
    if (r.phase === 'roll' || r.phase === 'after') {
      view.drawRoll(port, paper, r.take!, r.reel!, r.phase === 'roll' ? Math.max(0, r.at) : r.reel!.length, { time });
      if (r.phase === 'after') view.shout(port, r.cleared ? 'SPOILED!' : 'NOT QUITE', r.at, 1e9, { ...(r.cleared ? { fill: view.c.gold } : {}) });
      return;
    }
    const ticks = ticksOf(feel);
    // Until somebody touches it, what is coming plays over and over.
    const tick = r.phase === 'draw' ? r.sketch!.tick : Math.min(ticks - 1, Math.floor(((r.at % (feel.seconds * 1000 + 700)) * TICKS) / 1000));
    view.drawPad(port, { paper, next: paper, fighters }, ME, r.sketch?.pen ?? null, { time, left: r.phase === 'draw' ? 1 - r.at / (feel.seconds * 1000) : 1, going: r.phase === 'draw', ghosts: tracks, tick });
  }

  // ---------- Fingers ----------

  canvas.addEventListener('pointerdown', (e) => {
    unlockSound();
    if (paused || tuning || now === 'cover') return;
    const at = stage.at(e);
    const r = reading;
    if (now === 'spoilers') {
      if (!r?.page || r.phase === 'after') return;
      if (r.phase === 'roll') return void fingers.set(e.pointerId, 'hurry');
      const spot = view.toPage(stage.page, at.x, at.y);
      if (r.phase === 'look') Object.assign(r, { phase: 'draw', at: 0, sketch: new Sketch(r.page.fighters[ME]!, r.page.paper, feel) });
      else if (fingers.size) return;
      fingers.set(e.pointerId, { seat: ME, port: stage.page, sketch: r.sketch, thump: null });
      r.sketch!.finger.down(spot);
    } else {
      const m = match!;
      if (m.phase !== 'draw') return void fingers.set(e.pointerId, 'hurry');
      const desk = desks.find(({ port }) => at.x >= port.x && at.x < port.x + port.w && at.y >= port.y && at.y < port.y + port.h);
      if (!desk || [...fingers.values()].includes(desk)) return;
      const spot = view.toPage(desk.port, at.x, at.y);
      if (desk.sketch) {
        director!.touch();
        desk.sketch.finger.down(spot);
        fingers.set(e.pointerId, desk);
      } else if (!desk.thump && m.put(desk.seat, { thump: { ...spot, tick: Math.min(ticksOf(feel), Math.floor((director!.at * TICKS) / 1000)) } })) {
        desk.thump = spot;
        say('tick');
      }
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // It was lifted already.
    }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    const desk = fingers.get(e.pointerId);
    if (!desk || desk === 'hurry') return;
    const at = stage.at(e);
    desk.sketch?.finger.move(view.toPage(desk.port, at.x, at.y));
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    canvas.addEventListener(type, (e) => {
      const desk = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      if (desk && desk !== 'hurry') desk.sketch?.finger.up();
    });
  // A long press is somebody bracing, and not a wish for a menu.
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- The frame ----------

  let last = 0;
  function frame(time: number): void {
    requestAnimationFrame(frame);
    const ms = Math.min(LONGEST_FRAME, time - last);
    last = time;
    const going = !paused && !tuning && !document.hidden;
    if (now === 'cover') return;
    if (now === 'fight') {
      if (match!.phase === 'over') return;
      if (going) stepFight(ms);
      stage.draw(director!, time, {
        names, desks,
        ...(match!.round === 1 && match!.beat < 2 ? { hint: 'TOUCH THE PAGE, AND THE CLOCK STARTS' } : {}),
        ...(kept.choices.people === 1 && !match!.fighters[0]!.on ? { aside: 'YOU’RE OUT. HOLD A FINGER DOWN TO HURRY THEM' } : {}),
      });
    } else {
      if (going && reading) stepSpoilers(ms);
      drawSpoilers(time);
    }
  }

  // ---------- What is on the screen ----------

  function go(to: View): void {
    now = to;
    paused = false;
    fingers.clear();
    if (to === 'cover') match = director = reading = null;
    $('#print').hidden = $('#result').hidden = true;
    $('#comic').replaceChildren();
    printed = null;
    show();
    if (to !== 'cover') root.scrollTop = 0;
  }
  function show(): void {
    root.dataset.view = now;
    $('#cover').hidden = now !== 'cover';
    $('#hold').hidden = !paused;
    $('#tune').hidden = !tuning;
    $('#pause').hidden = now === 'cover' || paused || (now === 'spoilers' && !reading);
    $('#pause').classList.toggle('is-shared', now === 'fight' && kept.choices.people > 1);
    $('#hud').hidden = now !== 'spoilers' || !reading;
    tune(now === 'cover' ? 'off' : paused || tuning ? 'held' : 'on');
    for (const [id, value] of Object.entries(kept.choices))
      for (const b of $(`#${id}`).querySelectorAll('button')) b.ariaPressed = String(b.value === String(value));
    const { people, computers } = kept.choices;
    for (const b of $('#computers').querySelectorAll('button')) b.disabled = people === 1 && b.value === '0';
    $('#fight-text').textContent =
      people > 2 ? 'Lay it flat in the middle. Everybody gets a copy of the page to draw on, and then you all watch one.'
      : people === 2 ? 'Sit across from each other. Each of you draws on your own half, and then you both watch one page.'
      : `You against ${computers === 1 ? 'one of them' : `${computers} of them`}. The clock waits until you touch the page.`;
    $('#best').textContent = kept.best ? `The most on this screen: ${kept.best} ${kept.best === 1 ? 'page' : 'pages'} in a row.` : '';
  }
  const picks = (id: string, from: readonly (string | number)[]) => $(`#${id}`).replaceChildren(...from.map((v) => h('button', { type: 'button', value: String(v), dataset: { cmd: `${id} ${v}` } }, String(v))));
  picks('people', Array.from({ length: MOST_PEOPLE }, (_, i) => i + 1));
  picks('computers', Array.from({ length: MOST_COMPUTERS + 1 }, (_, i) => i));
  picks('skill', SKILLS);
  picks('pages', PAGES);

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
    if (match) match.settings.feel = feel;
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

  const pick = (id: 'people' | 'computers' | 'pages', title: string, from: readonly number[]) => ({
    id, title, args: `<${from.join(' | ')}>`, run: (a: string) => {
      const n = from.find((v) => String(v) === a.trim());
      if (n === undefined) throw new Error(`Choose ${from.join(', ')}`);
      const choices = { ...kept.choices, [id]: n };
      // Somebody has to be there to fight.
      if (choices.people === 1 && !choices.computers) choices.computers = 1;
      kept = { ...kept, choices };
      save();
      show();
    },
  });
  const playing = () => now !== 'cover' && !tuning;
  installPalette(
    [
      { id: 'fight', title: 'Start a fight on this screen', enabled: () => now === 'cover', run: () => {
        unlockSound();
        fight();
      } },
      { id: 'spoilers', title: 'Spoilers: read ahead, and ruin it, for one', enabled: () => now === 'cover', run: () => {
        unlockSound();
        spoilers();
      } },
      { id: 'again', title: 'Start over', enabled: playing, run: () => (now === 'fight' ? fight() : spoilers()) },
      { id: 'lessons', title: 'Show me again what a finger can do', run: () => {
        kept = { ...kept, taught: false };
        save();
        spoilers();
      } },
      { id: 'pause', title: 'Hold that thought, or go on', enabled: () => playing() && printed === null && (now !== 'spoilers' || reading !== null), run: () => {
        paused = !paused;
        show();
      } },
      { id: 'quit', title: 'Back to the cover', enabled: () => now !== 'cover', run: () => go('cover') },
      pick('people', 'How many people on this screen', Array.from({ length: MOST_PEOPLE }, (_, i) => i + 1)),
      pick('computers', 'How many the computer plays for', Array.from({ length: MOST_COMPUTERS + 1 }, (_, i) => i)),
      pick('pages', 'How many pages a fight has', PAGES),
      { id: 'skill', title: 'How well the computer plays', args: `<${SKILLS.join(' | ')}>`, run: (a) => {
        const skill = SKILLS.find((s: Skill) => s === a.trim().toLowerCase());
        if (!skill) throw new Error(`Choose ${SKILLS.join(', ')}`);
        kept = { ...kept, choices: { ...kept.choices, skill } };
        save();
        show();
      } },
      { id: 'tune', title: 'Tune the feel', run: () => {
        tuning = !tuning;
        show();
      } },
      { id: 'feel', title: 'Set the feel from text', args: '<knock=20 ink=40>', run: (a) => {
        const to = readFeel(a, feel);
        if (feelText(to) === feelText(feel)) throw new Error(`Nothing changed. Try one of ${DIALS.map((d) => d.id).join(', ')}, such as knock=20`);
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
      { id: 'keep', title: 'Keep the page that was printed', enabled: () => printed !== null, gesture: true, run: () => keepComic(printed!) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
    ],
    { keymap: [{ key: 'escape', run: 'pause' }] },
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && now === 'fight' && match?.phase !== 'over' && !paused) {
      paused = true;
      show();
    }
  });
  void document.fonts.load('40px Knewave');
  drawCast($<HTMLCanvasElement>('#cast'), root);
  show();
  requestAnimationFrame(frame);
}
