/** The town on the big screen: keeps the game, moves it along, and has the lobby put on the games between turns. */
import { lobbyScreen } from '../../src/motion/lobby.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { gameBy } from '../lobby/games.ts';
import { comWalker } from './com.ts';
import { townPad } from './gamepad.ts';
import { dieFace, player as colour } from './look.ts';
import { miniBy, minisFor } from './minis.ts';
import { TUNE } from './music.ts';
import { dueFor, dueKey } from './pace.ts';
import { figureOf, LAMP, MATCH, Scene, spots } from './scene.ts';
import { play, type Sound } from './sound.ts';
import { dawnText, gameText, headline, newsText, payText, roundText, signed } from './text.ts';
import { here, lampsOf, leaders, LENGTHS, lightOf, newTown, seatsIn, standings, step, type News, type Town, type TownEvent } from './town.ts';
import { choiceFor, readAsk, sightOf, viewFor, type Ask, type Choice } from './view.ts';

/** The posters go by this quickly before one of them is it. */
const SPIN_MS = 130;
const SPINS = 14;

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const scene = new Scene($('#town'));
  const name = (seat: Seat) => playerName(seat);
  let town = newTown();

  if (!lobbyScreen()) {
    // The other games are only there in the lobby. Here is what it looks like.
    const lamps = new Map([...town.lamps].map(([at], i) => [at, { owner: (i * 3) % 8, price: 5 }]));
    const walkers = [0, 1, 2, 3].map((seat) => ({ place: 2 + seat * 6, matches: 5, away: false }));
    scene.draw({ ...sightOf({ ...town, lamps, walkers, phase: 'plan', round: 2 }, name), up: null, ways: [] });
    installPalette([{ id: 'lobby', title: 'Open the Game Lobby, where this is played', run: () => location.assign('../lobby/') }]);
    return;
  }

  // ---------- Phones ----------

  let rounds: number = LENGTHS[1];
  /** Which of the things to pick somebody with a gamepad is at. */
  const marks = new Map<Seat, number>();

  /** Computer players don't play on without anybody. */
  const attended = () => phones.taken.some((seat) => !phones.isCom(seat));

  const phones = new Phones({
    storageKey: 'plokmin:lamplighters:room',
    hash: 'lamp',
    seats: 8,
    music: TUNE,
    qr: h('canvas'),
    pad: townPad,
    com: comWalker(() => ({ town, real: (seat) => !phones.isCom(seat) })),
    joined: (seat) => {
      dispatch({ k: 'join', seat });
      tell(seat);
      // Somebody who took over from a computer player has another name.
      draw();
    },
    left: (seat) => dispatch({ k: 'away', seat }),
    game: (seat, data) => {
      const ask = readAsk(data);
      if (ask && !phones.paused) answer(seat, ask);
    },
    brokers: () => undefined,
    play: (_players, options) => {
      rounds = LENGTHS.find((n) => String(n) === options.rounds) ?? rounds;
      dispatch({ k: 'start', players: phones.taken, rounds, luck: Math.floor(Math.random() * 2 ** 31) });
    },
    pause: schedule,
  });

  const sent = new Map<Seat, string>();
  function tell(seat: Seat): void {
    if (!town.walkers[seat]) return;
    const view = viewFor(town, seat, name);
    sent.set(seat, JSON.stringify(view));
    phones.tell(seat, view);
  }
  function tellAll(): void {
    for (const seat of phones.taken) if (town.walkers[seat] && sent.get(seat) !== JSON.stringify(viewFor(town, seat, name))) tell(seat);
  }

  const optionsOf = (choice: Choice): number => (!choice || choice.k === 'throw' ? 0 : choice.k === 'take' ? choice.ways.length : choice.whom.length);
  const markOf = (seat: Seat, choice: Choice) => (marks.get(seat) ?? 0) % Math.max(1, optionsOf(choice));

  function answer(seat: Seat, ask: Ask): void {
    const choice = choiceFor(town, seat, name);
    if (!choice) return;
    if (ask.k === 'turn') {
      const all = optionsOf(choice);
      if (!all) return;
      marks.set(seat, (markOf(seat, choice) + ask.by + all) % all);
      play('tick');
      return draw();
    }
    if (choice.k === 'throw') {
      if (ask.k === 'pick') return;
      play('throw');
      return dispatch({ k: 'throw', seat });
    }
    if (ask.k === 'throw') return;
    const i = ask.k === 'pick' ? ask.i : markOf(seat, choice);
    marks.delete(seat);
    if (choice.k === 'take') return dispatch({ k: 'take', seat, way: i });
    const whom = choice.whom[i];
    if (whom !== undefined) dispatch({ k: choice.k, seat, whom });
  }

  // ---------- The game ----------

  let due: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Sets the clock for whatever happens next by itself. */
  function schedule(): void {
    const after = phones.paused || !attended() ? null : dueFor(town);
    const key = after === null ? null : dueKey(town);
    if (due && due.key === key) return;
    clearTimeout(due?.timer);
    due = key === null ? null : { key, timer: setTimeout(() => dispatch({ k: 'next' }), after!) };
  }

  function dispatch(e: TownEvent): void {
    const before = town;
    town = step(before, e);
    if (town === before) return;
    const sound = soundOf(before, town);
    if (sound) play(sound);
    schedule();
    draw();
    tellAll();
    if (town.phase === 'aside' && before.phase !== 'aside') void putOn(town);
  }

  async function putOn({ game, players }: Town): Promise<void> {
    const mini = miniBy(game!)!;
    const result = await phones.aside({ game: mini.slug, seats: players, options: mini.options });
    dispatch({ k: 'result', result });
  }

  const NEWS: Record<News['k'], Sound> = { lamp: 'lamp', own: 'matches', short: 'short', matches: 'matches', gust: 'gust', duel: 'duel', door: 'door' };
  function soundOf(a: Town, b: Town): Sound | null {
    if (b.phase !== a.phase && b.phase === 'pay') return b.pays.length ? 'pay' : 'short';
    if (b.phase !== a.phase && b.phase === 'dawn') return 'dawn';
    if (b.phase !== a.phase && b.phase === 'plan') return 'round';
    if (b.phase !== a.phase && b.phase === 'bet') return 'duel';
    const news = b.walk?.news;
    if (news && news !== a.walk?.news) return NEWS[news.k];
    return b.walk && a.walk && b.walk.gone > a.walk.gone ? 'step' : null;
  }

  // ---------- Commands ----------

  const playing = () => town.phase !== 'over';
  const one = (a: string): Seat => {
    const seat = Number(a) - 1;
    if (!town.walkers[seat]) throw new Error(`Choose a player: ${seatsIn(town).map((s) => s + 1).join(', ') || 'nobody is here yet'}`);
    return seat;
  };
  installPalette([
    { id: 'throw', title: 'Throw the die for somebody', args: '<player>', enabled: () => town.phase === 'plan', run: (a) => answer(one(a), { k: 'throw' }) },
    { id: 'pick', title: 'Pick for somebody', args: '<player> <number>', enabled: playing, run: (a) => {
      const [who = '', which = ''] = a.trim().split(/\s+/);
      const seat = one(who);
      if (!(Number(which) >= 1 && Number(which) <= optionsOf(choiceFor(town, seat, name)))) throw new Error('There is nothing like that to pick');
      answer(seat, { k: 'pick', i: Number(which) - 1 });
    } },
    { id: 'go-on', title: 'Don’t wait any longer', enabled: () => playing() && town.phase !== 'aside', run: () => dispatch({ k: 'next' }) },
    { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
    musicCommand,
  ]);

  // ---------- Drawing ----------

  /** Replaces what is in an element only when it would come out different, so nothing starts moving again. */
  const drawn = new WeakMap<Element, string>();
  function fill(el: Element, key: unknown, make: () => Node[]): void {
    const text = JSON.stringify(key);
    if (drawn.get(el) === text) return;
    drawn.set(el, text);
    el.replaceChildren(...make());
  }
  /** Only for fixed drawings, never for anything a person typed. */
  function picture(svg: string, className = ''): HTMLElement {
    const el = h('i', { className });
    el.innerHTML = svg;
    return el;
  }
  const person = (seat: Seat) => {
    const el = picture(figureOf(), 'figure');
    el.style.color = colour(seat);
    return el;
  };

  function draw(): void {
    const t = town;
    stage.dataset.phase = t.phase;
    phones.report(playing(), t.phase === 'over' ? leaders(t) : [], t.walkers.map((w, seat) => (w ? lightOf(t, seat) : 0)));
    $('#board').hidden = !t.walkers.length;
    if (!t.walkers.length) return;

    const choices = new Map(seatsIn(t).map((seat) => [seat, choiceFor(t, seat, name)]));
    const up = t.walk?.seat ?? (t.phase === 'challenge' ? t.challenger : null);
    const picking = [...choices].flatMap(([seat, choice]) =>
      choice?.k === 'take' ? choice.ways.map(({ way }, i) => ({ seat, way, from: t.walkers[seat]!.place, marked: phones.isPad(seat) && i === markOf(seat, choice) })) : [],
    );
    const { walk } = t;
    const walking = walk && walk.gone < walk.way.length ? [{ seat: walk.seat, way: walk.way.slice(walk.gone), from: t.walkers[walk.seat]!.place, marked: true }] : [];
    const sight = sightOf(t, name);
    scene.draw({ ...sight, up, ways: [...picking, ...walking] });

    $('#round').textContent = roundText(t);
    const { title, detail } = headline(t, name);
    const head = $('#headline');
    head.hidden = !['plan', 'walk'].includes(t.phase);
    $('strong', head).textContent = title;
    $('span', head).textContent = detail;
    head.style.setProperty('--them', up === null ? '#fff0cf' : colour(up));

    drawChips(t, choices);
    drawBubble(t);
    drawSheet(t, choices);
  }

  function statusOf(t: Town, seat: Seat, choice: Choice): string {
    if (t.walkers[seat]!.away) return 'Away';
    const pad = phones.isPad(seat);
    if (t.phase === 'plan') {
      if (choice?.k === 'throw' && phones.isCom(seat)) return 'Thinking';
      if (choice?.k === 'throw') return pad ? phones.words(seat, 'A: throw') : 'Your throw';
      if (choice?.k === 'take') return pad ? `◂ ${choice.ways[markOf(seat, choice)]!.title} ▸` : 'Picks a way';
      return 'Ready';
    }
    if ((choice?.k === 'challenge' || choice?.k === 'bet') && pad) return `◂ ${name(choice.whom[markOf(seat, choice)]!)} ▸`;
    if (t.phase === 'bet') return t.duel!.bets.has(seat) ? `For ${name(t.duel!.bets.get(seat)!)}` : choice ? 'Who wins?' : '';
    return '';
  }

  function drawChips(t: Town, choices: ReadonlyMap<Seat, Choice>): void {
    const best = standings(t)[0]!;
    const rows = seatsIn(t).map((seat) => {
      const light = lightOf(t, seat);
      return { seat, name: name(seat), light, matches: t.walkers[seat]!.matches, first: light > 0 && light === best.light, up: t.walk?.seat === seat, com: phones.isCom(seat), status: statusOf(t, seat, choices.get(seat) ?? null), die: t.phase === 'plan' ? (t.plans[seat]?.die ?? null) : null };
    });
    fill($('#chips'), rows, () =>
      rows.map((r) =>
        h('li', { className: `chip${r.up ? ' is-up' : ''}${r.first ? ' is-first' : ''}`, style: `--them: ${colour(r.seat)}`, dataset: { player: String(r.seat + 1) } },
          h('b', {}, r.name, ...(r.com ? [h('small', {}, 'COM')] : [])),
          h('span', { className: 'holds' }, picture(LAMP, 'icon lamp-icon'), h('strong', { className: 'light' }, String(r.light)), picture(MATCH, 'icon'), h('span', { className: 'matches' }, String(r.matches))),
          ...(r.status ? [h('span', { className: 'status' }, r.status)] : []),
          ...(r.die ? [picture(dieFace(r.die), 'thrown')] : []),
        ),
      ),
    );
  }

  /** What has just happened, over whoever it happened to. */
  function drawBubble(t: Town): void {
    const bubble = $('#bubble');
    const news = t.walk?.news;
    bubble.hidden = !news;
    if (!news) return;
    const { title, detail } = newsText(news, name);
    const [x, y] = spots(sightOf(t, name).pawns, t.walk!.seat).get(t.walk!.seat)!;
    bubble.style.setProperty('--x', String(Math.min(1400, Math.max(200, x))));
    bubble.style.setProperty('--y', String(y));
    bubble.classList.toggle('is-below', y < 260);
    bubble.style.setProperty('--them', colour(t.walk!.seat));
    $('strong', bubble).textContent = title;
    $('span', bubble).textContent = detail;
    bubble.dataset.kind = news.k;
  }

  const poster = (slug: string) => {
    const game = gameBy(slug);
    return h('div', { className: 'poster', dataset: { game: slug } }, h('img', { src: game.art, alt: '', style: `object-position: 50% ${game.focus}` }), h('b', {}, game.name));
  };
  const words = (title: string, detail: string) => [h('h2', {}, title), ...(detail ? [h('p', {}, detail)] : [])];

  let spinning: ReturnType<typeof setInterval> | undefined;
  function spin(all: readonly HTMLElement[], chosen: number, then: () => void): void {
    clearInterval(spinning);
    let left = SPINS;
    const turn = () => {
      const at = (((chosen - left) % all.length) + all.length) % all.length;
      all.forEach((el, i) => el.classList.toggle('is-at', i === at));
      if (left-- > 0) return play('tick');
      clearInterval(spinning);
      all[chosen]!.classList.add('is-chosen');
      play('chosen');
      then();
    };
    turn();
    spinning = setInterval(turn, SPIN_MS);
  }

  function drawSheet(t: Town, choices: ReadonlyMap<Seat, Choice>): void {
    const sheet = $('#sheet');
    const shown = ['intro', 'challenge', 'bet', 'spin', 'pay', 'dawn', 'over'].includes(t.phase);
    sheet.hidden = !shown;
    if (!shown) return;
    sheet.dataset.kind = t.phase === 'over' ? 'dawn' : t.phase;
    switch (t.phase) {
      case 'intro':
        return fill(sheet, 'intro', () => [
          h('h2', {}, 'Lamplighters'),
          h('ul', { className: 'rules' },
            h('li', {}, picture(MATCH, 'icon'), h('span', {}, 'Win matches in the games between turns.')),
            h('li', {}, picture(LAMP, 'icon rule-lamp'), h('span', {}, 'Every lamp you come by is yours if you can pay for it, until somebody pays more.')),
            h('li', {}, h('b', { className: 'icon times' }, '×2'), h('span', {}, `The cat’s lamp counts for two. Most lamps after ${t.rounds} rounds wins.`)),
          ),
        ]);
      case 'challenge': {
        const seat = t.challenger!;
        const choice = choices.get(seat);
        const at = phones.isPad(seat) && choice?.k === 'challenge' ? markOf(seat, choice) : -1;
        const others = here(t).filter((s) => s !== seat);
        return fill(sheet, ['challenge', others, at], () => [
          ...words(`${name(seat)} wants a duel`, 'With whom?'),
          h('div', { className: 'line-up' }, ...others.map((s, i) => h('div', { className: `fighter${i === at ? ' is-at' : ''}` }, person(s), h('b', {}, name(s))))),
        ]);
      }
      case 'bet': {
        const { from, to, bets } = t.duel!;
        const { title, detail } = gameText(t, name);
        const side = (seat: Seat) => h('div', { className: 'fighter' }, person(seat), h('b', {}, name(seat)), h('div', { className: 'backers' }, ...[...bets].flatMap(([who, whom]) => (whom === seat ? [h('i', { style: `background: ${colour(who)}`, title: name(who) })] : []))));
        return fill(sheet, ['bet', from, to, [...bets]], () => [...words(title, detail), h('div', { className: 'duel' }, side(from), poster(t.game!), side(to))]);
      }
      case 'spin': {
        const all = minisFor(t.players.length);
        const { title, detail } = gameText(t, name);
        return fill(sheet, ['spin', t.round], () => {
          const posters = all.map((m) => poster(m.slug));
          const about = h('p', {}, '\u00a0');
          const head = h('h2', {}, 'What’s next?');
          spin(posters, all.findIndex((m) => m.slug === t.game), () => {
            head.textContent = title;
            about.textContent = detail;
          });
          return [head, about, h('div', { className: 'posters' }, ...posters)];
        });
      }
      case 'pay': {
        const { title, detail } = payText(t, name);
        return fill(sheet, ['pay', t.round], () => [
          ...words(title, detail),
          h('ol', { className: 'pays' }, ...t.pays.map((p) => h('li', { style: `--them: ${colour(p.seat)}` }, h('span', { className: 'nth' }, p.place === null ? 'Right guess' : `${p.place}.`), h('b', {}, name(p.seat)), h('strong', {}, signed(p.amount)), picture(MATCH, 'icon')))),
        ]);
      }
      default: {
        const { title, detail } = dawnText(t, name);
        return fill(sheet, 'dawn', () => [
          ...words(title, detail),
          h('ol', { className: 'pays lights' }, ...standings(t).map((s, i) => h('li', { style: `--them: ${colour(s.seat)}; --nth: ${i}` }, h('b', {}, name(s.seat)), h('span', { className: 'lamps' }, ...lampsOf(t, s.seat).map((at) => picture(LAMP, `icon lamp-icon${at === t.cat ? ' is-cat' : ''}`))), h('strong', {}, String(s.light)), h('span', { className: 'left' }, picture(MATCH, 'icon'), String(s.matches))))),
        ]);
      }
    }
  }

  draw();
}
