/** The big screen in the Game Lobby: one train for everybody who is here, all on the same line. */
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { TUNE } from './music.ts';
import { PAD } from './pad.ts';
import { clamp, isLevel, MOST_ENGINES, MOST_PARCELS, MS_PER_TICK, TICKS } from './rules.ts';
import { joinRun, leaveRun, newRun, rateOf, step, type Hand } from './run.ts';
import { play } from './sound.ts';
import { STAGES } from './stages.ts';
import type { Run } from './state.ts';
import { callFor, giftName, scoreText, spareText } from './text.ts';
import { NightView, type Who } from './view.ts';
import { readSteer, Steering, type News } from './wire.ts';

const LONGEST_MS = 100;
/** How long the end is on the screen before the lobby comes back. */
const LINGER = 420;

export function startCrew(): void {
  $('#screen').hidden = false;
  $('#panel').hidden = true;
  const stage = $('.stage');
  stage.dataset.phase = 'play';
  let run: Run | null = null;
  const steering = new Map<Seat, Steering>();
  const hits = new Map<Seat, number>();
  const told = new Map<Seat, string>();

  const phones = new Phones({
    storageKey: 'plokmin:night-freight:room',
    hash: 'engine',
    seats: MOST_ENGINES,
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      // Somebody who comes back has counted from nothing again.
      steering.set(seat, new Steering());
      told.delete(seat);
      if (run) joinRun(run, seat);
    },
    left: (seat) => {
      steering.delete(seat);
      if (run && run.engines.length > 1) leaveRun(run, seat);
    },
    game: (seat, data) => {
      const said = readSteer(data);
      if (said) steering.get(seat)?.hear(said);
    },
    pad: PAD,
    brokers: () => undefined,
    play: (_players, options) => {
      const from = clamp(Math.round(Number(options.from ?? '1')) || 1, 1, STAGES.length) - 1;
      run = newRun(isLevel(options.level) ? options.level : 'milk', phones.taken, Math.floor(Math.random() * 2 ** 31), from);
      told.clear();
      hits.clear();
      phones.report(true, []);
    },
    pause: () => tell(),
  });
  // The lobby has given everybody a colour by now.
  const view = new NightView($<HTMLCanvasElement>('#night'), stage);
  const who = (seat: Seat): Who => ({ colour: view.colours.players[seat]!, name: playerName(seat) });

  function tell(): void {
    if (!run) return;
    for (const e of run.engines) {
      const news: News = { k: 'news', phase: run.phase, held: phones.paused, parcels: e.parcels, cars: e.cars.length, spare: run.spare, down: e.down > 0 ? Math.ceil(e.down / TICKS) * TICKS : e.down, hits: hits.get(e.seat) ?? 0 };
      const key = JSON.stringify(news);
      if (told.get(e.seat) === key) continue;
      told.set(e.seat, key);
      phones.tell(e.seat, news);
    }
  }

  let shown = '';
  function write(): void {
    if (!run) return;
    const call = callFor(run);
    const racks = run.engines.map((e) => ({ seat: e.seat, name: playerName(e.seat), parcels: e.parcels, down: Math.ceil(e.down / TICKS) }));
    const key = JSON.stringify([run.score, run.spare, racks, call]);
    if (key === shown) return;
    shown = key;
    $('#hud').hidden = false;
    $('#score').textContent = scoreText(run.score);
    $('#spare').textContent = spareText(run.spare);
    $('#racks').hidden = false;
    $('#racks').replaceChildren(
      ...racks.map((r) =>
        h('li', { className: r.down ? 'is-out' : '', style: `--colour: ${view.colours.players[r.seat]}` },
          h('strong', {}, r.name),
          h('span', { className: 'pips' }, ...Array.from({ length: MOST_PARCELS }, (_, i) => h('i', { className: i < r.parcels ? 'is-on' : '' }))),
          h('span', {}, r.down > 0 ? `Back in ${r.down}` : r.down < 0 ? 'Out' : r.parcels ? giftName(r.parcels) : ''))),
    );
    $('#call').hidden = !call;
    $('#call-title').textContent = call?.title ?? '';
    $('#call-text').textContent = call?.text ?? '';
  }

  function tick(now: Run): void {
    step(now, new Map(now.engines.map((e): [Seat, Hand] => [e.seat, steering.get(e.seat)?.take() ?? { dx: 0, dy: 0, open: false }])));
    view.hear(now, who);
    play(now.happened);
    for (const e of now.happened) {
      if (e.k !== 'derail' && e.k !== 'uncouple') continue;
      hits.set(e.seat, (hits.get(e.seat) ?? 0) + 1);
      phones.send(e.seat, { t: 'cue', kind: e.k === 'derail' ? 'struck' : 'hit' });
    }
  }

  let last = performance.now();
  let behind = 0;
  requestAnimationFrame(function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    const elapsed = Math.min(LONGEST_MS, now - last);
    last = now;
    if (phones.paused || !run) return;
    behind += (elapsed * rateOf(run)) / MS_PER_TICK;
    for (; behind >= 1; behind--) tick(run);
    view.draw(run, who, elapsed, behind);
    tell();
    write();
    const over = run.phase === 'over' || run.phase === 'done';
    // Everybody gets there or nobody does.
    if (over && run.since > LINGER) phones.report(false, run.phase === 'done' ? run.engines.map((e) => e.seat) : []);
  });

  installPalette([{ id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') }, musicCommand]);
}
