/** The phone: throws the die, picks a way through town, and otherwise says what is going on. */
import { startPlayer } from '../../src/motion/player.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { dieFace, player as colour } from './look.ts';
import { waysFrom } from './map.ts';
import { LAMP, MATCH, Scene, signOf } from './scene.ts';
import { play } from './sound.ts';
import { kindAt } from './town.ts';
import { readView, type Ask, type View } from './view.ts';

/** How hard a phone is shaken before that counts as a throw, in m/s² besides gravity, and for how many readings. */
const SHAKE = 14;
const SHAKES = 4;
const LETTERS = 'ABCDEFGH';

/** The screen answers sooner than this, if it does at all. */
const ANSWER_MS = 1500;

export function startPhonePage(secret: string): void {
  document.title = 'My die · Lamplighters';
  const scene = new Scene($('#map'));
  const acts = $('#acts');
  let view: View | null = null;

  const player = startPlayer({
    secret,
    commands: [
      { id: 'throw', title: 'Throw your die', enabled: () => view?.choice?.k === 'throw', run: () => ask({ k: 'throw' }) },
      { id: 'pick', title: 'Pick one of what there is to pick', args: '<number>', enabled: () => !!view?.choice && view.choice.k !== 'throw', run: (a) => ask({ k: 'pick', i: Number(a) - 1 }) },
    ],
    linked: (seat) => (acts.inert = seat === null),
    message: (data) => {
      const next = readView(data);
      if (!next) return;
      const before = view;
      view = next;
      if (next.choice && next.choice.k !== before?.choice?.k) navigator.vibrate?.([30, 50, 30]);
      draw(next);
    },
  });

  function ask(a: Ask): void {
    if (!player.tell(a)) return toast('Not connected. Try again in a moment.');
    if (a.k === 'throw') play('throw');
    navigator.vibrate?.(a.k === 'throw' ? [15, 40, 15, 60, 25] : 12);
    // Until the screen has answered, so that nobody presses twice. It may not: the game can be paused.
    enable(false);
    clearTimeout(again);
    again = setTimeout(() => enable(true), ANSWER_MS);
  }
  let again: ReturnType<typeof setTimeout> | undefined;
  function enable(on: boolean): void {
    for (const button of acts.querySelectorAll('button')) button.disabled = !on;
  }

  let drawn = '';
  function draw(v: View): void {
    const me = v.pawns.find((p) => p.seat === v.me);
    const { choice } = v;
    const ways = choice?.k === 'take' ? choice.ways : [];
    scene.draw({ ...v, up: v.me, ways: ways.map(({ way }, i) => ({ seat: v.me, way, from: me?.place ?? 0, marked: true, label: LETTERS[i]! })) });
    // Close by while there is something to do there, and otherwise all of it.
    const near = !me ? [] : ways.length ? [me.place, ...ways.flatMap((w) => w.way)] : choice?.k === 'throw' ? [me.place, ...waysFrom(me.place, 5).flat()] : [];
    $('#map').classList.toggle('is-all', !near.length);
    const box = $('#map').getBoundingClientRect();
    scene.look(near, near.length && box.height ? box.width / box.height : 16 / 9);
    tally($('#my-light'), LAMP, me?.light ?? 0, 'lamp', 'lamps');
    tally($('#my-matches'), MATCH, me?.matches ?? 0, 'match', 'matches');
    $('#title').textContent = v.title;
    $('#detail').textContent = v.detail;

    const key = JSON.stringify([v.round, v.phase, choice, v.die]);
    if (key === drawn) return;
    drawn = key;
    const rolled = v.die ? [h('div', { className: 'rolled', role: 'img', ariaLabel: `You threw ${v.die}` })] : [];
    for (const el of rolled) el.innerHTML = dieFace(v.die!);
    acts.replaceChildren(...rolled, ...buttons(v));
    acts.dataset.kind = choice?.k ?? 'none';
  }

  function tally(el: HTMLElement, icon: string, n: number, one: string, many: string): void {
    if (el.dataset.n === String(n)) return;
    el.dataset.n = String(n);
    el.innerHTML = icon;
    el.append(h('b', {}, String(n)), h('span', {}, n === 1 ? one : many));
  }

  function buttons({ choice, pawns }: View): HTMLElement[] {
    switch (choice?.k) {
      case 'throw': {
        const button = h('button', { type: 'button', className: 'die-button', dataset: { cmd: 'throw' } });
        button.innerHTML = dieFace(5);
        button.append(h('span', {}, 'Throw'), h('small', {}, 'or shake the phone'));
        return [button];
      }
      case 'take':
        return choice.ways.map(({ title, detail, way }, i) => {
          const sign = h('i', {});
          sign.innerHTML = signOf(kindAt(way.at(-1)!));
          return h('button', { type: 'button', className: 'act way', dataset: { cmd: `pick ${i + 1}` } }, sign, h('span', {}, h('strong', {}, `${LETTERS[i]}. ${title}`), ...(detail ? [h('span', {}, detail)] : [])));
        });
      case 'challenge':
      case 'bet':
        return choice.whom.map((seat, i) => h('button', { type: 'button', className: 'act person', style: `--them: ${colour(seat)}; --on-them: ${seat === 7 ? '#fff' : '#121826'}`, dataset: { cmd: `pick ${i + 1}` } }, pawns.find((p) => p.seat === seat)?.name ?? `Player ${seat + 1}`));
      default:
        return [];
    }
  }

  // Shaking it throws too, on phones that let this page feel it.
  let shaken = 0;
  window.addEventListener('devicemotion', ({ acceleration: a }) => {
    if (a?.x != null) acts.dataset.shake = '';
    shaken = Math.hypot(a?.x ?? 0, a?.y ?? 0, a?.z ?? 0) > SHAKE ? shaken + 1 : Math.max(0, shaken - 0.25);
    if (shaken < SHAKES) return;
    shaken = 0;
    if (view?.choice?.k === 'throw' && !acts.querySelector('button')?.disabled) ask({ k: 'throw' });
  });
}
