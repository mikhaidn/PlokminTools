/** A player's own phone: what they were shown, a board to pull on, and everybody else as a stamp. */
import { startPlayer } from '../../src/motion/player.ts';
import type { Seat } from '../../src/motion/seats.ts';
import type { Command } from '../../src/shared/commands.ts';
import { $, h } from '../../src/shared/dom.ts';
import { between, type Spot } from './board.ts';
import { REVEAL, type Frame } from './game.ts';
import { buzz } from './sound.ts';
import { say, stampParts, type StampParts } from './stamp.ts';
import { BoardPicture, frameAt, paintAnswer, paintPlanchette, paintThreads, RIM, turnFor, type Look, type Puller } from './table.ts';
import { boardHint, claimText, clock, list, orders, points, revealText } from './text.ts';
import { readFromScreen, type FromPhone, type Table, type View } from './wire.ts';

const NO_LINK = 'Not connected right now. Try again in a moment.';
/** A finger takes hold when it comes this close to the planchette. After that it can go anywhere. */
const HOLD = 0.36;
const TELL_MS = 40;
const HURRY_MS = 10_000;
/** How much of the way the picture goes in a frame towards what the screen said last. */
const FOLLOW = 0.35;

/** What only somebody playing alone gets to see on this page: for everybody else it is on the big screen. */
export interface Tape {
  frames: readonly Frame[];
  who: readonly Puller[];
  truth: string;
  got: string;
}
type Tell = (msg: FromPhone, delivery?: 'fast' | 'sure') => boolean;

/** Fills an element with the controls and says things through `tell`. It knows nothing about the connection. */
export function mountPhone(root: HTMLElement, tell: Tell, tape: () => Tape | null = () => null): { hear(data: unknown): void; commands: Command[]; stop(): void } {
  let view: View = { k: 'late' };
  let ends: number | null = null;
  let began = 0;
  const table = (): Table | null => (view.k === 'table' ? view : null);

  // ---------- Elements ----------

  const step = h('span');
  const time = h('span', { className: 'note-time', role: 'timer' });
  const ask = h('p', { className: 'ask' });
  const secret = h('div', { className: 'tiles', role: 'img' });
  const title = h('h1');
  const text = h('p', { className: 'note-text' });
  const card = h('section', { className: 'notepaper' }, h('div', { className: 'note-head' }, step, time), ask, secret, title, text);
  const canvas = h('canvas', { className: 'board', role: 'img', ariaLabel: 'The spirit board' });
  const hint = h('p', { className: 'board-hint', role: 'status' });
  const room = h('div', { className: 'board-room' }, canvas, hint);
  const label = h('p', { className: 'stamps-label' });
  const stamps = h('div', { className: 'stamps', role: 'group' });
  const none = h('button', { className: 'btn none', type: 'button', dataset: { cmd: 'vote nobody' } }, 'Nobody. It was just the board.');
  const main = h('button', { className: 'btn btn-primary phone-main', type: 'button', dataset: { cmd: 'start' } });
  const page = h('div', { className: 'page' }, card, room, label, stamps, none, main);
  root.append(page);

  // ---------- Hands ----------

  const picture = new BoardPicture();
  let target: { at: Spot; rest: number; unrest: number } = { at: { x: 0, y: 0 }, rest: 0, unrest: 0 };
  let look: Look = { at: { x: 0, y: 0 }, turn: -Math.PI / 2, rest: 0, unrest: 0 };
  let touch: { id: number; at: Spot } | null = null;
  let held = false;
  let count = Date.now();
  let told = 0;
  const playing = () => ['touch', 'slide'].includes(table()?.phase ?? '');

  const spotOf = (e: PointerEvent): Spot => {
    const box = canvas.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width - 0.5) * 2 * RIM, y: ((e.clientY - box.top) / box.height - 0.5) * 2 * RIM };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (touch) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    touch = { id: e.pointerId, at: spotOf(e) };
    pull(true);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touch?.id === e.pointerId) touch.at = spotOf(e);
  });
  const up = (e: PointerEvent) => {
    if (touch?.id !== e.pointerId) return;
    touch = null;
    release();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  function release(): void {
    if (held) tell({ k: 'lift', n: ++count });
    held = false;
    hints();
  }
  /** Says where the finger is, again and again: the screen forgets one it doesn't hear of. */
  function pull(now = false): void {
    if (!touch || !playing()) return;
    if (!held && between(touch.at, target.at) <= HOLD) {
      held = true;
      buzz(12);
      hints();
    }
    if (!held || (!now && performance.now() - told < TELL_MS)) return;
    told = performance.now();
    tell({ k: 'finger', n: ++count, x: Math.max(-2, Math.min(2, touch.at.x)), y: Math.max(-2, Math.min(2, touch.at.y)) }, 'fast');
  }

  // ---------- The board ----------

  const fit = new ResizeObserver(() => {
    // As large as there is room for, above its line of text.
    const size = Math.floor(Math.min(room.clientWidth, room.clientHeight - hint.offsetHeight));
    if (size <= 0) return;
    canvas.style.width = canvas.style.height = `${size}px`;
    canvas.width = canvas.height = Math.round(size * Math.min(devicePixelRatio, 2.5));
  });
  fit.observe(room);
  void document.fonts.load('900 27px "Besley Variable"').then(() => picture.refresh());

  function paint(): void {
    const t = table();
    if (!t || !canvas.width || room.hidden) return;
    const size = canvas.width;
    const ctx = canvas.getContext('2d')!;
    const board = picture.get(t.letters, size);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(board, 0, 0);
    const scale = size / 2 / RIM;
    ctx.setTransform(scale, 0, 0, scale, size / 2, size / 2);
    const played = t.phase === 'reveal' ? tape() : null;
    if (played) {
      const frame = frameAt(played.frames, performance.now() - began - REVEAL.tape);
      if (!frame) return;
      paintAnswer(ctx, t.letters, played.truth, played.got);
      look = { ...look, at: frame.at, turn: turnFor(frame.at, look.turn), rest: 0, unrest: 0 };
      paintPlanchette(ctx, look, board);
      return paintThreads(ctx, frame, played.who, 0.115);
    }
    const at = { x: look.at.x + (target.at.x - look.at.x) * FOLLOW, y: look.at.y + (target.at.y - look.at.y) * FOLLOW };
    look = { at, turn: turnFor(at, look.turn), rest: target.rest, unrest: target.unrest };
    paintPlanchette(ctx, look, board);
    if (!touch || !playing()) return;
    // Where the finger is, tied to what it pulls on.
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(touch.at.x, touch.at.y);
    ctx.lineWidth = 0.02;
    ctx.setLineDash(held ? [] : [0.04, 0.04]);
    ctx.strokeStyle = held ? '#20304f' : 'rgb(32 48 79 / 0.4)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(touch.at.x, touch.at.y, 0.09, 0, Math.PI * 2);
    ctx.lineWidth = 0.03;
    ctx.stroke();
  }
  let running = true;
  function frame(): void {
    if (!running) return;
    pull();
    // Somebody alone is shown what happened a little after who it was.
    if (table()?.phase === 'reveal' && room.hidden === (tape() !== null)) layout();
    paint();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- Stamps ----------

  const people = new Map<Seat, StampParts>();
  function showStamps(t: Table): void {
    const key = t.others.map((o) => `${o.seat}${o.name}`).join();
    if (stamps.dataset.key !== key) {
      stamps.dataset.key = key;
      people.clear();
      for (const o of t.others) people.set(o.seat, stampParts(o.seat, 'button'));
      stamps.replaceChildren(...[...people.values()].map((p) => p.el));
    }
    const voting = t.phase === 'accuse';
    for (const { seat, name, claim } of t.others) {
      const { el, name: nameEl, mark, note } = people.get(seat)!;
      say(nameEl, name);
      el.dataset.cmd = `${voting ? 'vote' : 'let-go'} ${seat + 1}`;
      const off = t.off?.seat === seat;
      const fake = t.reveal?.fakes.includes(seat);
      say(mark, fake ? 'Fake' : voting && t.vote === seat ? 'Accused' : off ? 'Hands off' : '');
      say(note, voting && claim ? claimText(claim) : '');
      el.ariaPressed = String(voting && t.vote === seat);
      (el as HTMLButtonElement).disabled = !voting && (t.phase !== 'slide' || !t.calls || t.off !== null);
    }
  }

  // ---------- What is on the page ----------

  function hints(): void {
    const t = table();
    say(hint, t ? boardHint(t, held) : '');
    hint.classList.toggle('is-off', t?.off != null);
    if (t?.off) say(hint, t.others.some((o) => o.seat === t.off!.seat) ? `${nameOf(t.off.seat)} has to let go` : `${nameOf(t.off.by)} made you let go`);
  }
  const nameOf = (seat: Seat): string => table()?.others.find((o) => o.seat === seat)?.name ?? 'You';

  function tiles(word: readonly { c: string; was?: string | undefined }[]): void {
    const key = JSON.stringify(word);
    if (secret.dataset.key === key) return;
    secret.dataset.key = key;
    secret.ariaLabel = word.map(({ c }) => (c === '·' ? 'hidden' : c)).join(' ');
    secret.replaceChildren(...word.map(({ c, was }) => h('span', { className: `tile${c === '·' ? ' is-blank' : ''}${was ? ' is-changed' : ''}` }, ...(was ? [h('s', {}, was)] : []), c === '·' ? '' : c)));
  }

  function layout(): void {
    const t = table();
    page.dataset.view = t ? t.phase : view.k;
    page.classList.toggle('is-open', t?.phase === 'reveal');
    const spelling = t !== null && ['touch', 'slide', 'stamp'].includes(t.phase);
    const over = t?.phase === 'reveal';
    room.hidden = !(spelling || (over && tape() !== null));
    label.hidden = stamps.hidden = !t || over;
    none.hidden = t?.phase !== 'accuse';
    main.hidden = true;
    ask.hidden = secret.hidden = !t;
    step.textContent = '';
    if (t) {
      canvas.ariaLabel = `The spirit board. Clockwise from the top: ${[...t.letters].join(' ')}`;
      step.textContent = `Word ${t.round + 1} of ${t.rounds}`;
      ask.textContent = t.ask;
      const says = over ? revealText(t, nameOf) : orders(t);
      if (over) tiles([...t.got].map((c, i) => (c === t.reveal!.truth[i] ? { c } : { c: t.reveal!.truth[i]!, was: c })));
      // A fake sees what it should say, with the real letter struck out.
      else tiles([...(t.lie ?? t.secret)].map((c, i) => (t.lie !== null && c !== t.secret[i] ? { c, was: t.secret[i] } : { c })));
      title.textContent = t.phase === 'accuse' ? 'Who was pushing?' : says.title;
      text.textContent = over ? `${says.text} ${t.reveal!.gain ? `${points(t.reveal!.gain)} for you` : 'No points for you'}, ${t.reveal!.points} in all.` : t.phase === 'accuse' ? `It came out as ${t.got}. ${t.vote === undefined ? 'Tap whoever you think it was.' : t.waiting.length ? `Waiting for ${list(t.waiting)}. You can still change your mind.` : ''}` : says.text;
      label.textContent = t.phase === 'accuse' ? '' : t.phase === 'touch' ? 'Don’t say which letters you have.' : t.calls ? `Suspicious? Tap somebody to make them let go${t.calls > 1 ? `, ${t.calls} times` : ''}.` : 'You’ve used your “hands off” for this word.';
      none.ariaPressed = String(t.vote === null);
      showStamps(t);
    } else if (view.k === 'lobby') {
      title.textContent = view.winners ? (view.winners.length ? `${list(view.winners)} won` : 'Nobody won') : 'You’re at the table';
      text.textContent = view.winners ? `You got ${points(view.points)}.` : view.ready ? `${list(view.names)} are here.` : 'Waiting for more people. It takes three.';
      main.hidden = !view.ready;
      main.textContent = view.winners ? 'Play again' : 'Everyone’s here, start';
    } else {
      title.textContent = 'You came in on the middle of a word';
      text.textContent = 'You’re in from the next one.';
    }
    hints();
  }

  const ticking = setInterval(() => {
    const left = ends !== null && table()?.phase === 'accuse' ? ends - performance.now() : null;
    time.textContent = left === null ? '' : clock(left);
    time.classList.toggle('is-short', left !== null && left < HURRY_MS);
  }, 200);

  /** Says it, or throws for the toast. */
  const sure = (msg: FromPhone) => {
    if (!tell(msg)) throw new Error(NO_LINK);
  };
  const readSeat = (a: string): Seat => {
    const t = table();
    const found = t?.others.find((o) => String(o.seat + 1) === a || o.name.toLowerCase() === a.toLowerCase());
    if (!found) throw new Error(`Choose ${list(t?.others.map((o) => o.name) ?? [])}`);
    return found.seat;
  };

  layout();
  return {
    hear(data) {
      const msg = readFromScreen(data);
      if (!msg) return;
      if (msg.k === 'move') return void (target = { at: { x: msg.x, y: msg.y }, rest: msg.rest, unrest: msg.unrest });
      const before = table();
      view = msg;
      const now = table();
      if (now?.turn !== before?.turn) {
        began = performance.now();
        if (now?.phase === 'stamp') held = false;
        if (now?.phase === 'touch' || now?.phase === 'accuse') buzz();
        // The next letter is a new grip.
        if (now?.phase === 'touch') target = { at: { x: 0, y: 0 }, rest: 0, unrest: 0 };
      }
      if (now?.off && !before?.off && !now.others.some((o) => o.seat === now.off!.seat)) buzz([120, 40, 120]);
      ends = now && now.left !== null ? performance.now() + now.left : null;
      layout();
    },
    stop() {
      running = false;
      clearInterval(ticking);
      fit.disconnect();
      page.remove();
    },
    commands: [
      { id: 'let-go', title: 'Make somebody let go for three seconds', args: '<name>', enabled: () => table()?.phase === 'slide', run: (a) => {
        if (!table()!.calls) throw new Error('You’ve used yours for this word');
        sure({ k: 'call', on: readSeat(a) });
      } },
      { id: 'vote', title: 'Say who was pushing', args: '<name | nobody>', enabled: () => table()?.phase === 'accuse', run: (a) => sure({ k: 'vote', turn: table()!.turn, on: a.toLowerCase() === 'nobody' ? null : readSeat(a) }) },
      { id: 'start', title: 'Start the game', enabled: () => view.k === 'lobby' && view.ready, run: () => sure({ k: 'start' }) },
    ],
  };
}

export function startPhone(secret: string): void {
  // The controls need something to talk to before there is one.
  let tell: Tell = () => false;
  const phone = mountPhone($('#desk-phone'), (msg, delivery) => tell(msg, delivery));
  const player = startPlayer({ secret, commands: phone.commands, message: phone.hear });
  tell = player.tell;
}
