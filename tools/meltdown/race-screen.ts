/** The big screen of a race: everybody on one mountain. Phones say where their snowmen are, and what counts is decided here. */
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { toggleMute, tone } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { Climber } from './climber.ts';
import { Echo } from './echo.ts';
import { Stick } from './hand.ts';
import { mountainBy } from './mountains.ts';
import { TUNE } from './music.ts';
import { climbFrom, enter, hear, leave, MINUTES, newRace, noRace, pass, ranking, reportOf, scoresOf, type Race, type Report } from './race.ts';
import { fell, top } from './sound.ts';
import { within, type Aim } from './swing.ts';
import { beatText, forecast, leftText, listText, metres } from './text.ts';
import { MountainView, type Pose, type Snowman } from './view.ts';
import { packNews, packSpots, readSaid } from './wire.ts';

/** How often the phones hear where everybody is. */
const SPOTS_MS = 50;
const CALL_MS = 3000;
/** The clock turns yellow. */
const SHORT_MS = 30_000;

/** Somebody with a gamepad or keys at this screen. Nobody else has their snowman, so he climbs here. */
interface AtScreen {
  climber: Climber;
  stick: Stick;
  aim: Aim;
}

/** Somebody who hasn't been heard of yet. */
const still = ({ x, y, hx, hy }: Report): Pose => ({ x, y, hx, hy, vx: 0, vy: 0 });

export function startRaceScreen(): void {
  $('#screen').hidden = false;
  $('#panel').hidden = true;
  $('#race').hidden = false;
  const stage = $('.stage');
  let race: Race = noRace;
  let call: { title: string; detail: string; until: number } | null = null;
  const echoes = new Map<Seat, Echo>();
  const here = new Map<Seat, AtScreen>();

  const phones = new Phones({
    storageKey: 'plokmin:meltdown:room',
    hash: 'hammer',
    seats: MOST_SEATS,
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      race = enter(race, seat);
      echoes.delete(seat);
      comeIn(seat);
      tell();
    },
    left: (seat) => {
      race = leave(race, seat);
      here.delete(seat);
      tell();
    },
    game: (seat, data) => {
      const said = readSaid(data);
      if (said && !phones.isPad(seat)) heard(seat, said);
    },
    pad: {
      help: [['Stick', 'swings the hammer'], ['Let go', 'pulls it in']],
      gentle: true,
      hand: (_, seat) => ({
        moment: (m) => {
          const at = seat();
          if (at !== null) here.get(at)?.stick.feel(m);
        },
      }),
    },
    brokers: () => undefined,
    play: (_players, options) => {
      const mountain = mountainBy(options.mountain);
      race = newRace(phones.taken, Number(MINUTES.find((m) => m === options.minutes) ?? '5'), mountain.id);
      view.go(mountain);
      echoes.clear();
      here.clear();
      for (const seat of phones.taken) comeIn(seat);
      tell();
      phones.report(true, []);
    },
    pause: () => tell(),
  });
  const css = getComputedStyle(stage);
  const colours = Array.from({ length: MOST_SEATS }, (_, seat) => css.getPropertyValue(`--player-${seat + 1}`).trim());
  const view = new MountainView($<HTMLCanvasElement>('#mountain'), mountainBy(undefined));

  function comeIn(seat: Seat): void {
    const runner = race.runners[seat];
    if (!runner || !phones.isPad(seat)) return;
    const climb = climbFrom(race.mountain, seat, runner);
    const aim = within({ x: climb.s.hx - climb.s.x, y: climb.s.hy - climb.s.y });
    here.set(seat, { climber: new Climber(view, mountainBy(race.mountain), climb), stick: new Stick(), aim });
  }

  function heard(seat: Seat, said: Report): void {
    const before = race;
    const { race: next, fell: down } = hear(race, seat, said);
    race = next;
    if (race === before) return;
    if (!echoes.has(seat)) echoes.set(seat, new Echo());
    echoes.get(seat)!.hear(said, performance.now());
    if (down) {
      fell();
      say(`${playerName(seat)}: ${metres(down)} down`, forecast(said.falls));
    }
    if (race.phase !== before.phase) turned();
  }

  /** Everybody hears how the race is going whenever that changes. */
  function tell(): void {
    const people = phones.taken.map((seat) => ({ seat, name: playerName(seat) }));
    for (const seat of phones.taken) if (!phones.isPad(seat)) phones.tell(seat, packNews(race, phones.paused, people, seat));
  }
  function turned(): void {
    if (race.phase === 'go') tone(880, 880, 0.35, 0.3, 'triangle');
    if (race.phase === 'over') {
      const names = race.winners.map(playerName);
      const first = race.runners[race.winners[0] ?? -1];
      if (first?.top) {
        top();
        view.top(first);
        say(`${names[0]} is cold at last`, `All the way up, with ${leftText(race.whole - race.spent)} left`, 1e9);
      } else if (first) say(names.length > 1 ? `${listText(names)} are level` : `${names[0]} got highest`, `Time’s up, at ${metres(first.rest)}`, 1e9);
      else say('Time’s up', 'Nobody left the meadow.', 1e9);
    }
    tell();
    phones.report(race.phase !== 'off', race.winners, scoresOf(race));
  }

  // ---------- What there is to read ----------

  const say = (title: string, detail: string, ms = CALL_MS) => (call = { title, detail, until: performance.now() + ms });
  let shown = '';
  let beat = '';
  function write(): void {
    if (call && performance.now() > call.until) call = null;
    const rows = ranking(race).map(({ seat, place, height, here }) => ({ seat, place, here, name: playerName(seat), height: metres(height) }));
    const counting = race.phase === 'ready' ? beatText(race.left) : '';
    if (counting && counting !== beat) tone(440, 440, 0.18, 0.25, 'triangle');
    beat = counting;
    const clock = leftText(race.phase === 'go' ? race.left : race.phase === 'over' ? race.whole - race.spent : race.whole);
    const key = JSON.stringify([rows, clock, counting, call]);
    if (key === shown) return;
    shown = key;
    stage.dataset.race = race.phase;
    $('#race-clock').textContent = clock;
    $('#race-clock').classList.toggle('is-short', race.phase === 'go' && race.left < SHORT_MS);
    $('#count').textContent = counting;
    $('#ladder').hidden = rows.length === 0;
    $('#ladder').replaceChildren(...rows.map((r) => h('li', { className: r.here ? '' : 'is-gone', style: `--colour: ${colours[r.seat]}` }, h('span', {}, String(r.place)), h('strong', {}, r.name), h('b', {}, r.height))));
    $('#call').hidden = !call;
    $('#call-title').textContent = call?.title ?? '';
    $('#call-detail').textContent = call?.detail ?? '';
  }

  // ---------- Frame loop ----------

  function men(now: number): Snowman[] {
    return race.runners.flatMap((runner, seat): Snowman[] => {
      if (!runner) return [];
      const who = { key: seat, colour: colours[seat]!, name: playerName(seat) };
      const mine = here.get(seat);
      if (mine) return [{ ...who, ...mine.climber.moving }];
      const pose = echoes.get(seat)?.at(now) ?? still(runner);
      return [{ ...who, from: pose, to: pose, part: 1 }];
    });
  }

  let last = performance.now();
  let told = 0;
  requestAnimationFrame(function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    const elapsed = Math.min(1000, now - last);
    last = now;
    if (phones.paused) return;
    if (race.phase === 'go')
      for (const [seat, me] of here) {
        me.aim = me.stick.pull(me.aim, elapsed) ?? me.aim;
        me.climber.advance(elapsed, me.aim);
        heard(seat, reportOf(me.climber.climb, now));
      }
    const { phase } = race;
    race = pass(race, elapsed);
    if (race.phase !== phase) turned();
    if (race.phase === 'go' && now - told > SPOTS_MS) {
      told = now;
      const spots = packSpots(race);
      for (const seat of phones.taken) if (!phones.isPad(seat)) phones.tell(seat, spots, 'fast');
    }
    view.draw({ snowmen: men(now), look: 'all', ms: Math.min(100, elapsed) });
    write();
  });

  installPalette([{ id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') }, musicCommand]);
}
