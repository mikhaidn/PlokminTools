/** A phone: the board from your own side, or from either side for whoever watches. */
import { startPlayer } from '../../src/motion/player.ts';
import { $, toast } from '../../src/shared/dom.ts';
import { mountBoard } from './board.ts';
import { mountPlate } from './plate.ts';
import { other, play as after, type Side } from './rules.ts';
import { play } from './sound.ts';
import { nowText, watchingText } from './text.ts';
import { readView, sideIn, type Ask, type View } from './view.ts';

/** Giving up takes two taps this close together. */
const SURE_MS = 4000;
const TICK_MS = 100;

export function startPhoneBoard(secret: string): void {
  document.title = 'My board · Chess';
  let seat: number | null = null;
  let view: View | null = null;
  let heard = 0;
  /** For whoever watches: Black at the bottom. */
  let turned = false;
  let askedToResign = -Infinity;
  const plates = { them: mountPlate($('#them')), me: mountPlate($('#me')) };

  const me = (): Side | null => view && sideIn(view, seat);
  const bottom = (): Side => me() ?? (turned ? 'b' : 'w');
  const playing = () => me() !== null && !view!.end;

  function ask(a: Ask): void {
    if (!player.tell(a)) throw new Error('Not connected. Try again in a moment.');
  }

  const board = mountBoard($('#phone-board'), (move) => {
    const position = view && after(view.position, move);
    if (!view || !position) return;
    try {
      ask({ k: 'move', after: view.moves, move });
    } catch (e) {
      draw();
      return toast((e as Error).message);
    }
    navigator.vibrate?.(12);
    play('move');
    // Shown at once. The big screen answers with the same position, or with the one that counts.
    const now = performance.now();
    view = { ...view, left: timesNow(now), position, last: move, moves: view.moves + 1, ticking: view.left !== null };
    heard = now;
    draw();
  });

  const player = startPlayer({
    secret,
    commands: [
      ...board.commands,
      { id: 'resign', title: 'Give up this game', enabled: playing, run: () => {
        const now = performance.now();
        if (now - askedToResign > SURE_MS) {
          askedToResign = now;
          return 'Tap again to resign';
        }
        askedToResign = -Infinity;
        ask({ k: 'resign' });
      } },
      { id: 'offer-draw', title: 'Offer a draw', enabled: () => playing() && view!.may[me()!], run: () => ask({ k: 'offer' }) },
      { id: 'accept-draw', title: 'Accept the draw', enabled: () => playing() && view!.offer === other(me()!), run: () => ask({ k: 'accept' }) },
      { id: 'decline-draw', title: 'Play on without a draw', enabled: () => playing() && view!.offer === other(me()!), run: () => ask({ k: 'decline' }) },
      { id: 'turn', title: 'See the board from the other side', enabled: () => view !== null && me() === null, run: () => {
        turned = !turned;
        draw();
      } },
    ],
    linked: (to) => {
      seat = to ?? seat;
      $('#phone-table').inert = to === null;
      draw();
    },
    message: (data) => {
      const next = readView(data);
      if (!next) return;
      const mine = sideIn(next, seat);
      if (mine && !next.end && next.position.turn === mine && view?.position.turn !== mine) {
        navigator.vibrate?.([40, 60, 40]);
        play('turn');
      }
      view = next;
      heard = performance.now();
      draw();
    },
  });

  function timesNow(now: number): View['left'] {
    if (!view?.left) return null;
    const { left, ticking, position } = view;
    const of = (side: Side) => Math.max(0, left[side] - (ticking && position.turn === side ? now - heard : 0));
    return { w: of('w'), b: of('b') };
  }
  function drawClocks(): void {
    const left = timesNow(performance.now());
    plates.me.time(left && left[bottom()]);
    plates.them.time(left && left[other(bottom())]);
  }

  function draw(): void {
    $('#wait').hidden = view !== null;
    $('#phone-table').hidden = view === null;
    if (!view) return;
    const [mine, v] = [me(), view];
    const low = bottom();
    board.show({ position: v.position, last: v.last, bottom: low, can: playing() && v.position.turn === mine });
    plates.me.show(v, low);
    plates.them.show(v, other(low));
    drawClocks();
    const { title, detail } = nowText(v, mine);
    $('#phone-now strong').textContent = title;
    $('#phone-now span').textContent = detail || (mine ? '' : 'You’re watching') || watchingText(v.watching);
    const asked = playing() && v.offer === other(mine!);
    $('#accept').hidden = $('#decline').hidden = !asked;
    $('#offer').hidden = !playing() || asked;
    $<HTMLButtonElement>('#offer').disabled = !mine || !v.may[mine];
    $('#resign').hidden = !playing() || asked;
    $('#turn').hidden = mine !== null;
  }
  setInterval(() => view?.ticking && drawClocks(), TICK_MS);
  draw();
}
