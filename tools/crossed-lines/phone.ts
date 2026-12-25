/** A player's own phone: their page while everyone works, and the page-turner and stamps in the reveal. */
import { startPlayer } from '../../src/motion/player.ts';
import type { Command } from '../../src/shared/commands.ts';
import { $, h } from '../../src/shared/dom.ts';
import { STAMPS } from './game.ts';
import { mountPad } from './pad.ts';
import { buzz } from './sound.ts';
import { list, STAMP_TEXT } from './text.ts';
import { readFromScreen, type FromPhone, type View } from './wire.ts';

/** Fills an element with the controls and says things through `tell`. It knows nothing about the connection. */
export function mountPhone(root: HTMLElement, tell: (msg: FromPhone) => boolean): { hear(data: unknown): void; again(): void; commands: Command[] } {
  let view: View = { k: 'late' };
  const pad = mountPad(root, tell);
  const title = h('h1');
  const text = h('p', { role: 'status' });
  const main = h('button', { className: 'btn btn-primary phone-main', type: 'button' });
  const stamps = STAMPS.map((s) => h('button', { className: 'btn stamp', type: 'button', dataset: { cmd: `stamp ${s}`, stamp: s } }, STAMP_TEXT[s]));
  const stampRow = h('div', { className: 'stamps', role: 'group', ariaLabel: 'Stamp this page' }, ...stamps);
  const note = h('section', { className: 'note' }, title, text, stampRow, main);
  root.append(note);

  function say(heading: string, detail: string, button?: { label: string; cmd: string }): void {
    title.textContent = heading;
    text.textContent = detail;
    main.hidden = !button;
    main.textContent = button?.label ?? '';
    main.dataset.cmd = button?.cmd ?? '';
  }

  function show(next: View): void {
    const wasTurn = view.k === 'task' ? view.turn : null;
    view = next;
    note.hidden = view.k === 'task';
    stampRow.hidden = view.k !== 'reveal' || view.stamp === null;
    if (view.k !== 'task') pad.hide();
    switch (view.k) {
      case 'task':
        if (view.turn !== wasTurn) buzz();
        return pad.show(view);
      case 'late':
        return say('Hold the line', 'There’s a game going on without you. You’re in the next one.');
      case 'lobby': {
        const others = `${list(view.names)} ${view.names.length === 1 ? 'is' : 'are'} in.`;
        if (!view.ready) return say('You’re in', `${others} One more player and you can start.`);
        return say(view.again ? 'That was all of them' : 'You’re in', view.again ? 'Another round goes a different way around.' : `${others} Start when everyone is.`, { label: view.again ? 'Play again' : 'Everyone’s here, start', cmd: 'start' });
      }
      case 'reveal': {
        const { stamp, turns, yours, whose, lineOver, gameOver } = view;
        for (const b of stamps) b.ariaPressed = String(b.dataset.stamp === stamp);
        const next = lineOver ? (gameOver ? 'Finish' : 'Next line') : 'Next page';
        const detail = stamp === null ? 'This page is yours. See what they make of it.' : yours ? 'Read it out, then turn the page.' : 'Watch the screen, and stamp the pages you like.';
        return say(yours ? 'Your line' : `${whose}’s line`, detail, turns ? { label: next, cmd: 'next' } : undefined);
      }
    }
  }

  return {
    hear(data) {
      const msg = readFromScreen(data);
      if (msg?.k === 'ink') pad.ink(msg);
      else if (msg) show(msg);
    },
    again: pad.again,
    commands: [
      ...pad.commands,
      { id: 'start', title: 'Start the game', enabled: () => view.k === 'lobby' && view.ready, run: () => void tell({ k: 'start' }) },
      { id: 'next', title: 'Turn the page', enabled: () => view.k === 'reveal' && view.turns, run: () => {
        if (view.k === 'reveal') tell({ k: 'next', seen: view.seen });
      } },
      { id: 'stamp', title: 'Stamp the page on the screen', args: `<${STAMPS.join(' | ')}>`, enabled: () => view.k === 'reveal' && view.stamp !== null, run: (a) => {
        const stamp = STAMPS.find((s) => s === a.toLowerCase());
        if (!stamp) throw new Error(`Choose ${STAMPS.join(', ')}`);
        if (view.k === 'reveal') tell({ k: 'stamp', seen: view.seen, stamp });
      } },
    ],
  };
}

export function startPhone(secret: string): void {
  // The controls need something to talk to before there is one.
  let tell: (msg: FromPhone) => boolean = () => false;
  const phone = mountPhone($('#desk-phone'), (msg) => tell(msg));
  const player = startPlayer({
    secret,
    commands: phone.commands,
    message: phone.hear,
    linked: (seat) => seat !== null && phone.again(),
  });
  tell = player.tell;
}
