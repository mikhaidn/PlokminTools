/** A player's own phone: a title to write, a fighter to draw and name, and a vote. */
import { change, isBlank, type Ink } from '../../src/drawing/ink.ts';
import { fit, paint } from '../../src/drawing/paint.ts';
import { mountSheet } from '../../src/drawing/sheet.ts';
import { startPlayer } from '../../src/motion/player.ts';
import type { Command } from '../../src/shared/commands.ts';
import { $, h } from '../../src/shared/dom.ts';
import { makeRoomForKeyboard } from '../../src/shared/keyboard.ts';
import { LONGEST_FIGHTER, LONGEST_TITLE, type Corner } from './game.ts';
import { buzz } from './sound.ts';
import { clock, list, lobbyText, ringText } from './text.ts';
import { readFromScreen, type Draw, type FromPhone, type Ring, type View, type Write } from './wire.ts';

/** How long after the last key the words are sent, in case the phone goes before they're finished. */
const TYPING_MS = 300;
const HURRY_MS = 10_000;
const NO_LINK = 'Not connected right now. Try again in a moment.';

/** Fills an element with the controls and says things through `tell`. It knows nothing about the connection. */
export function mountPhone(root: HTMLElement, tell: (msg: FromPhone) => boolean): { hear(data: unknown): void; again(): void; commands: Command[] } {
  let view: View = { k: 'late' };
  let ends: number | null = null;
  const work = (): Write | Draw | null => (view.k === 'write' || view.k === 'draw' ? view : null);
  const voting = (): Ring | null => (view.k === 'ring' && view.beat === 'vote' && view.corner === null ? view : null);
  const drawing = () => view.k === 'draw' && !view.done;
  const turnOf = () => ('turn' in view ? view.turn : null);

  // ---------- Elements ----------

  const step = h('span');
  const time = h('span', { className: 'page-time', role: 'timer' });
  const kicker = h('p', { className: 'kicker' });
  const title = h('h1', { className: 'loud' });
  const box = h('input', { className: 'input input-lg', type: 'text', enterKeyHint: 'done', autocomplete: 'off' });
  const offer = h('strong');
  const card = h('button', { className: 'offer', type: 'button', dataset: { cmd: 'take' } }, h('span', {}, 'Or take this one from the box'), offer);
  const sheet = mountSheet(drawing, (piece) => view.k === 'draw' && tell({ k: 'ink', turn: view.turn, ...piece }));
  const send = h('button', { className: 'btn btn-primary', type: 'button', dataset: { cmd: 'send' } });
  const foot = h('div', { className: 'foot' }, sheet.nibs, send);
  /** The two to choose between. */
  const inks: [Ink, Ink] = [[], []];
  const choices = ([0, 1] as const).map((corner) => {
    const picture = h('canvas', { className: 'paper' });
    const name = h('strong');
    const el = h('button', { className: 'choice', type: 'button', dataset: { cmd: `vote ${corner ? 'right' : 'left'}`, corner: String(corner) } }, picture, name, h('span', { className: 'choice-mark' }));
    fit(picture, () => paint(picture, inks[corner]));
    return { el, picture, name };
  });
  const ballot = h('div', { className: 'ballot', role: 'group', ariaLabel: 'Who deserves the title?' }, ...choices.map((c) => c.el));
  const text = h('p', { className: 'page-text', role: 'status' });
  const main = h('button', { className: 'btn btn-primary phone-main', type: 'button' });
  const page = h('div', { className: 'page' }, h('div', { className: 'page-head' }, step, time), kicker, title, box, card, sheet.room, sheet.pots, foot, ballot, text, main);
  root.append(page);
  makeRoomForKeyboard(root, box);

  // ---------- Writing ----------

  /** Nothing written here yet. */
  let untouched = true;
  /** The box's title is chosen, not the one in the text box. */
  let taken = false;
  let typing: ReturnType<typeof setTimeout> | undefined;
  const chosen = () => (view.k === 'write' && taken ? view.offer : box.value);
  function say(): void {
    clearTimeout(typing);
    const now = work();
    if (now) tell({ k: 'words', turn: now.turn, text: chosen() });
  }
  box.addEventListener('input', () => {
    untouched = false;
    if (taken) {
      taken = false;
      layout();
    }
    clearTimeout(typing);
    typing = setTimeout(say, TYPING_MS);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    // A name isn't the end of a drawing.
    if (view.k === 'write') send.click();
    else box.blur();
  });

  // ---------- What is on the page ----------

  function layout(): void {
    const now = work();
    const busy = now !== null && !now.done;
    const ballotOpen = voting() !== null;
    page.dataset.view = busy ? view.k : ballotOpen ? 'vote' : 'note';
    box.hidden = !busy;
    card.hidden = !busy || view.k !== 'write';
    sheet.room.hidden = sheet.pots.hidden = sheet.nibs.hidden = !drawing();
    foot.hidden = !busy;
    ballot.hidden = !ballotOpen;
    text.hidden = busy || ballotOpen;
    main.hidden = true;
    card.ariaPressed = String(taken);
    box.toggleAttribute('data-aside', taken);
    kicker.textContent = '';
    step.textContent = '';

    if (now?.done) {
      title.textContent = view.k === 'draw' ? 'In the dressing room' : 'Title’s in';
      text.textContent = now.waiting.length ? `Waiting for ${list(now.waiting)}` : '';
      note('Change it', 'change', false);
    } else if (view.k === 'write') {
      step.textContent = 'Make up a title';
      kicker.textContent = 'World champion of';
      title.textContent = '…';
      send.textContent = 'Hand it in';
    } else if (view.k === 'draw') {
      step.textContent = `Fighter ${view.round + 1} of ${view.rounds}`;
      kicker.textContent = 'Draw the world champion of';
      title.textContent = view.title;
      send.textContent = 'Ready to fight';
    } else if (view.k === 'ring') {
      if (ballotOpen) {
        step.textContent = 'Who deserves it?';
        kicker.textContent = 'World champion of';
        title.textContent = view.title;
        const { names, vote } = view;
        choices.forEach(({ el, name }, corner) => {
          name.textContent = names[corner] ?? '';
          el.ariaPressed = String(vote === corner);
          el.lastElementChild!.textContent = vote === corner ? 'Your vote' : 'Vote';
        });
      } else show(ringText(view));
    } else if (view.k === 'lobby') {
      show(lobbyText(view));
      if (view.ready) note(view.again ? 'Play again' : 'Everyone’s here, start', 'start', true);
    } else show({ title: 'They’re still drawing', text: 'You came in late, so no fighter this time. You do get a vote.' });
  }
  function show(says: { title: string; text: string }): void {
    title.textContent = says.title;
    text.textContent = says.text;
  }
  function note(label: string, cmd: string, loud: boolean): void {
    main.hidden = false;
    main.textContent = label;
    main.dataset.cmd = cmd;
    main.classList.toggle('btn-primary', loud);
  }

  function open(next: View): void {
    const before = turnOf();
    view = next;
    ends = 'left' in next && next.left !== null ? performance.now() + next.left : null;
    const now = work();
    if (turnOf() !== before) {
      clearTimeout(typing);
      time.textContent = '';
      untouched = true;
      if (now) {
        taken = view.k === 'write' && view.offer !== '' && now.mine === view.offer;
        box.value = taken ? '' : now.mine;
        box.maxLength = view.k === 'write' ? LONGEST_TITLE : LONGEST_FIGHTER;
        box.ariaLabel = view.k === 'write' ? 'Your title' : 'Your fighter’s name';
        box.placeholder = view.k === 'write' ? 'anything at all' : 'Give it a name';
        offer.textContent = view.k === 'write' ? view.offer : '';
        if (view.k === 'draw') sheet.fresh();
        buzz();
      }
      if (voting()) {
        inks[0] = inks[1] = [];
        for (const c of choices) paint(c.picture, []);
        buzz();
      }
    }
    layout();
  }

  setInterval(() => {
    // Only where there is something to do in time.
    const left = ends !== null && (voting() || (work() && !work()!.done)) ? ends - performance.now() : null;
    time.textContent = left === null ? '' : clock(left);
    time.classList.toggle('is-short', left !== null && left < HURRY_MS);
    // Hand in the line that is still under the finger.
    if (left !== null && left <= 0) sheet.lift();
  }, 200);

  return {
    hear(data) {
      const msg = readFromScreen(data);
      if (!msg) return;
      if (msg.k !== 'ink') return open(msg);
      if (msg.turn !== turnOf()) return;
      if (msg.which === 'mine') return sheet.restore(msg);
      inks[msg.which] = change(inks[msg.which], msg);
      paint(choices[msg.which]!.picture, inks[msg.which]);
    },
    again() {
      if (!work() || work()!.done) return;
      if (!untouched) say();
      if (view.k === 'draw') sheet.again();
    },
    commands: [
      { id: 'send', title: 'Hand in your page', enabled: () => work()?.done === false, run: () => {
        const now = work()!;
        sheet.lift();
        if (view.k === 'draw' && isBlank(sheet.ink)) throw new Error('Draw somebody first. Anybody.');
        if (view.k === 'write' && !chosen().trim()) throw new Error('Write something, or take the title from the box.');
        say();
        if (view.k === 'draw') sheet.sync();
        if (!tell({ k: 'done', turn: now.turn, done: true })) throw new Error(NO_LINK);
        box.blur();
      } },
      { id: 'change', title: 'Take your page back and change it', enabled: () => work()?.done === true, run: () => {
        if (!tell({ k: 'done', turn: work()!.turn, done: false })) throw new Error(NO_LINK);
      } },
      { id: 'take', title: 'Take the title from the box, or go back to your own', enabled: () => view.k === 'write' && !view.done, run: () => {
        taken = !taken;
        untouched = false;
        box.blur();
        layout();
        say();
      } },
      ...sheet.commands,
      { id: 'vote', title: 'Vote for the one who deserves the title', args: '<left | right>', enabled: () => voting() !== null, run: (a) => {
        const corner = ['left', 'right'].indexOf(a.toLowerCase());
        if (corner < 0) throw new Error('Choose left or right');
        if (!tell({ k: 'vote', turn: voting()!.turn, corner: corner as Corner })) throw new Error(NO_LINK);
      } },
      { id: 'start', title: 'Start the game', enabled: () => view.k === 'lobby' && view.ready, run: () => void tell({ k: 'start' }) },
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
