/** The big screen in the Game Lobby: everybody draws on their phone, and the fight is here. */
import type { ComGame } from '../../src/motion/com.ts';
import type { GameOptions } from '../../src/motion/lobby.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { $ } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { comicText, printComic } from './comic.ts';
import { Director } from './director.ts';
import { Match, packDrawn, readDrawn } from './match.ts';
import { TUNE } from './music.ts';
import { HALF } from './paper.ts';
import { plan, thump } from './rival.ts';
import { feelOf, keep, load } from './settings.ts';
import { say, sayCue } from './sound.ts';
import { Stage } from './stage.ts';
import { awards, listText, narrator, pageText, points } from './text.ts';
import { pieces, viewOf, type PadPhase, type PadView } from './wire.ts';

/** How long the printed page hangs there before the lobby takes over. */
const PRINT_MS = 14_000;
const LONGEST_FRAME = 120;

export function startScreen(): void {
  $('#screen').hidden = false;
  $('#cover').hidden = $('#pause').hidden = true;
  const root = $('.stage');
  root.dataset.view = 'fight';
  const stage = new Stage($<HTMLCanvasElement>('#page'));
  const news = $('#news');
  let kept = load();
  let match: Match | null = null;
  let director: Director | null = null;
  let second = 0;
  /** When the lobby gets the screen back. */
  let over: number | null = null;
  const here = new Set<number>();
  const names = () => Array.from({ length: MOST_SEATS }, (_, seat) => (here.has(seat) || match?.players[seat] ? playerName(seat) : null));

  // ---------- What the phones see ----------

  function says(seat: number): { phase: PadPhase; title: string; text: string } {
    const m = match;
    const me = m?.players[seat];
    if (!m || !me) return { phase: 'wait', title: 'You’re in from the next page', text: 'Watch the big screen until then.' };
    const on = m.fighters[seat]!.on;
    const score = points(me.points);
    switch (m.phase) {
      case 'look':
        return on
          ? { phase: 'look', title: m.beat ? 'Get ready' : 'Find yourself', text: m.round === 1 && m.beat < 2 ? 'Drag to run. Tap elsewhere to leap. Hold still to brace.' : `You’re in this one. ${score}` }
          : { phase: 'look', title: 'You’re out, but not gone', text: 'When it says THUMP, tap once to slam the page.' };
      case 'draw':
        return { phase: 'draw', title: on ? 'Draw!' : 'Thump!', text: on ? '' : 'One tap. Make it count.' };
      case 'tally': {
        const got = m.gained[seat] ?? 0;
        return { phase: 'tally', title: m.last === seat ? 'The page is yours' : got ? `+${got} for you` : 'Nothing for you', text: score };
      }
      case 'over': {
        const award = awards(m.players, m.seats, m.winners).find((a) => a.seat === seat);
        return { phase: 'over', title: m.winners.includes(seat) ? 'You get the last word' : (award?.title ?? 'That’s it'), text: award && !m.winners.includes(seat) ? `You ${award.why.replace(/^was /, 'were ')}.` : score };
      }
      default:
        return { phase: 'watch', title: 'Eyes up', text: 'It’s all happening on the big screen.' };
    }
  }
  function tell(seat: number): void {
    const m = match;
    if (phones.isCom(seat)) return;
    const view: PadView = viewOf({ ...says(seat), paper: m?.paper ?? [], next: m ? m.next : [], reach: m?.reach ?? HALF, fighters: m?.fighters ?? [], feel: m?.settings.feel ?? feelOf(kept) });
    phones.tell(seat, view);
  }
  const tellAll = () => phones.taken.forEach(tell);

  // ---------- People ----------

  /** They see what is on the screen, and draw on a phone of their own, so to speak. */
  const com: ComGame = (out, seat, skill) => {
    let drawn = '';
    return () => {
      const m = match;
      const me = seat();
      if (!m || me === null || m.phase !== 'draw' || !m.missing.includes(me)) return;
      const turn = `${m.round}:${m.beat}`;
      // One at a time, so that no frame has to wait for all of them.
      if (drawn === turn || director!.at < 200 + me * 130) return;
      drawn = turn;
      const { feel } = m.settings;
      if (m.fighters[me]!.on) out.tell(packDrawn({ stroke: plan(me, m.fighters, m.paper, feel, skill, Math.random).stroke }));
      else {
        const at = thump(m.fighters, m.paper, feel, Math.random);
        if (at) out.tell(packDrawn({ thump: at }));
      }
    };
  };

  const phones = new Phones({
    storageKey: 'plokmin:smudge-match:room',
    hash: 'thumb',
    music: TUNE,
    seats: MOST_SEATS,
    qr: document.createElement('canvas'),
    com,
    joined: (seat) => {
      here.add(seat);
      if (match && match.phase !== 'over') {
        match.enter(seat);
        match.back(seat);
      }
      tell(seat);
    },
    left: (seat) => {
      here.delete(seat);
      match?.leave(seat);
    },
    game: (seat, data) => {
      const drawn = match && readDrawn(data, match.settings.feel);
      if (drawn) match!.put(seat, drawn);
    },
    brokers: () => undefined,
    play: (players, options) => begin(players, options),
    action: (id) => id === 'hurry' && director?.hurry(),
  });

  // ---------- The match ----------

  function begin(players: number, options: GameOptions): void {
    over = null;
    $('#print').hidden = true;
    const rounds = Number(options.pages);
    match = new Match({ rounds: [1, 3, 5, 7].includes(rounds) ? rounds : 3, feel: feelOf(kept) });
    for (let seat = 0; seat < players; seat++) match.enter(seat);
    for (const seat of here) match.enter(seat);
    director = new Director(match, {
      began: (phase) => {
        const m = match!;
        if (phase === 'look') {
          if (!m.beat) {
            stage.view.clean();
            news.textContent = `${pageText(m)}. ${narrator(m, m.round)}`;
          }
          say(m.beat ? 'tear' : 'paper');
        } else if (phase === 'draw') {
          say('draw');
          second = Math.ceil(m.settings.feel.seconds);
        } else if (phase === 'roll') say('down');
        else if (phase === 'tally') {
          stage.view.stain(m.take!);
          say('win');
          news.textContent = `${m.last === null ? 'Nobody' : playerName(m.last)} gets the page. ${m.seats.map((s) => `${playerName(s)}: ${points(m.players[s]!.points)}`).join(', ')}.`;
        } else if (phase === 'over') end();
        tellAll();
        report();
      },
      cue: (cue) => {
        sayCue(cue);
        const { what } = cue;
        // Whoever was hit feels it.
        const hurt = what.kind === 'hit' || what.kind === 'clash' ? [what.who] : what.kind === 'block' ? [what.by] : what.kind === 'slam' ? what.on : [];
        for (const seat of what.kind === 'clash' ? [what.by, what.who] : hurt) phones.tell(seat, { k: 'jolt', force: cue.big ? 1 : 0.4 });
      },
    });
    director.begin();
  }
  const report = () => phones.report(match !== null && (match.phase !== 'over' || over !== null), match?.winners ?? [], match?.players.map((p) => p?.points ?? 0));

  function end(): void {
    const m = match!;
    kept = { ...kept, issue: kept.issue + 1 };
    keep(kept);
    const page = printComic(m, names(), root, kept.issue);
    $('#comic').replaceChildren(page);
    $('#print-title').textContent = `The last word: ${listText(m.winners.map(playerName))}`;
    $('#print-text').textContent = comicText(m, names());
    $('#print').hidden = false;
    say('press');
    over = performance.now() + PRINT_MS;
    // Everybody gets a copy.
    const copy = Object.assign(document.createElement('canvas'), { width: page.width * 0.75, height: page.height * 0.75 });
    copy.getContext('2d')!.drawImage(page, 0, 0, copy.width, copy.height);
    const sheets = pieces(copy.toDataURL('image/jpeg', 0.72));
    for (const seat of phones.taken) if (!phones.isCom(seat)) setTimeout(() => sheets.forEach((piece) => phones.tell(seat, piece)), 200 + seat * 120);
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
    if (!director || match!.phase === 'over') return;
    const m = match!;
    const before = m.phase;
    director.step(ms);
    if (before === 'roll' && m.phase === 'look') stage.view.stain(m.take!);
    if (m.phase === 'draw') {
      const { seconds } = m.settings.feel;
      const left = Math.ceil(seconds - director.at / 1000);
      if (left < second && left > 0) say('tick');
      second = Math.min(second, left);
    }
    stage.draw(director, time, { names: names(), desks: [] });
  }

  installPalette([{ id: 'hurry', title: 'Don’t wait: go on', enabled: () => director !== null, run: () => director!.hurry() }]);
  void document.fonts.load('40px Knewave');
  requestAnimationFrame(frame);
}
