/** The phone: a seat at the table, held by whoever scanned the code. */
import { startPlayer } from '../../src/motion/player.ts';
import { $, toast } from '../../src/shared/dom.ts';
import { mountHand } from './hand.ts';
import { play } from './sound.ts';
import { readSeatView } from './view.ts';

/** Leaving gives up your chips, so it takes two taps this close together. */
const SURE_MS = 4000;

export function startPhoneHand(secret: string): void {
  document.title = 'My hand · Texas Hold’em';
  const table = $('#hand');
  let turnNo = -1;
  let askedToLeave = -Infinity;

  const player = startPlayer({
    secret,
    commands: [
      { id: 'leave', title: 'Leave the table', enabled: () => $('#player').dataset.step === 'play', run: () => {
        const now = performance.now();
        if (now - askedToLeave > SURE_MS) {
          askedToLeave = now;
          return 'Tap again to leave. You give up your chips.';
        }
        if (!player.tell({ k: 'leave' })) throw new Error('Not connected to the table yet');
        player.leave();
      } },
    ],
    linked: (seat) => (table.inert = seat === null),
    message: (data) => {
      const view = readSeatView(data);
      if (!view) return;
      table.hidden = false;
      if (view.options && view.turnNo !== turnNo) {
        play('turn');
        navigator.vibrate?.([40, 60, 40]);
        turnNo = view.turnNo;
      }
      hand.show(view);
    },
  });
  const hand = mountHand(table, (ask) => {
    navigator.vibrate?.(12);
    const sent = player.tell(ask);
    if (!sent) toast('Not connected. Try again in a moment.');
    return sent;
  });
}
