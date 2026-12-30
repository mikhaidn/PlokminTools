/**
 * The page of a phone that is the camera of a big screen: it stands under the TV, finds the people in
 * its own pictures, and sends where they are. The big screen's half is far-eyes.ts.
 */
import { ClockSync } from '../motion/clock.ts';
import { join, type Link, type Progress } from '../motion/link.ts';
import { h } from '../shared/dom.ts';
import { installPalette } from '../shared/palette.ts';
import { openEyes, type Eyes, type Facing } from './eyes.ts';
import { pack, readToEye, type ToBig, type ToEye } from './far.ts';
import { openGrips, type Grips } from './grips.ts';

const PING_MS = 1000;
/** The first few pings come quickly, because nothing can be sent before the clocks are matched. */
const FIRST_PINGS_MS = [0, 60, 140, 260, 420];
/** Long enough for a last message to get out before the connection closes. */
const PARTING_MS = 500;
const PEOPLE = 2;

const TROUBLE: Record<Progress, string> = {
  offline: 'This phone seems offline. Check its internet, and turn off any VPN. It keeps trying by itself.',
  silent: 'No answer from the big screen. Is Bare Hands still open there? If it shows another code now, scan that one.',
  blocked: 'The big screen can’t connect to this phone. Some networks keep devices apart: turn this phone’s Wi-Fi off, or on if it was off. It keeps trying by itself.',
};

/** `off` before and after, `opening` while the camera and the tracker start. */
type Step = 'off' | 'opening' | 'on';

export function startEyePhone(secret: string): void {
  const id = crypto.randomUUID();
  const title = h('h1', {}, 'Use this phone as the camera');
  const text = h('p', { role: 'status' }, 'Stand it up under the TV, sideways, with its screen towards you. The picture stays on this phone: the big screen only gets where your arms and legs are.');
  const start = h('button', { type: 'button', className: 'btn btn-primary', dataset: { cmd: 'turn-on' } }, 'Turn the camera on');
  const other = h('button', { type: 'button', className: 'btn', dataset: { cmd: 'other-camera' } });
  const stop = h('button', { type: 'button', className: 'btn', dataset: { cmd: 'turn-off' } }, 'Stop');
  const view = h('div', { className: 'eye-view' });
  const page = h('main', { className: 'eye-phone' }, view, h('section', { className: 'eye-words' }, title, text, h('div', { className: 'eye-buttons' }, start, other, stop)));
  document.body.className = 'eye-body';
  document.body.replaceChildren(page);

  let step: Step = 'off';
  let facing: Facing = 'user';
  let eyes: Eyes | null = null;
  let link: Link | null = null;
  let clock = new ClockSync();
  let people = PEOPLE;
  /** Why there is no connection yet. */
  let trouble: Progress | null = null;
  let hangUp: Promise<() => void> | null = null;
  /** Hands are looked at by whichever of these has time. */
  let grips: { made: Grips | null }[] = [];

  const send = (msg: ToBig, delivery?: 'fast' | 'sure') => link?.send(pack(msg), delivery);
  const say = (heading: string, words: string) => {
    if (title.textContent !== heading) title.textContent = heading;
    if (text.textContent !== words) text.textContent = words;
  };

  function show(): void {
    page.dataset.step = step;
    page.dataset.facing = facing;
    page.classList.toggle('is-linked', link !== null && step === 'on');
    start.hidden = step !== 'off';
    other.hidden = step !== 'on';
    other.textContent = facing === 'user' ? 'Use the back camera' : 'Use the front camera';
    stop.hidden = step === 'off';
    if (step === 'opening') say('Turning the camera on', 'Allow it if the phone asks. Body tracking loads once, about 10 MB.');
    else if (step === 'on') {
      if (link) say('This phone is the camera', 'Leave this page open and look at the big screen. Two of you fit better when the phone is on its side.');
      else say('Looking for the big screen', trouble ? TROUBLE[trouble] : 'One moment');
    }
  }

  const hello = () => link && eyes && send({ t: 'hello', id, name: eyes.name });

  function feel(eyes: Eyes, { n, hand, size }: Extract<ToEye, { t: 'feel' }>): void {
    const free = grips.find(({ made }) => made && !made.busy)?.made;
    if (free) return free.look(hand, size, (stretch) => send({ t: 'felt', n, stretch }));
    send({ t: 'felt', n, stretch: null });
    if (grips.length >= PEOPLE) return;
    const grip = { made: null as Grips | null };
    const pool = grips;
    pool.push(grip);
    openGrips(eyes).then(
      (made) => (pool === grips ? (grip.made = made) : made.close()),
      (e: unknown) => console.info('No fingers:', e),
    );
  }

  function dropGrips(): void {
    grips.forEach(({ made }) => made?.close());
    grips = [];
  }

  function connect(): void {
    hangUp ??= join(secret, {
      progress: (why) => {
        trouble = why;
        show();
      },
      open: (l) => {
        link = l;
        trouble = null;
        clock = new ClockSync();
        for (const ms of FIRST_PINGS_MS) setTimeout(ping, ms);
        hello();
        show();
      },
      close: (l) => {
        if (link !== l) return;
        link = null;
        show();
      },
      message: (data, l) => {
        if (link !== l) return;
        const msg = readToEye(data);
        if (msg?.t === 'pong') clock.add(msg.at, msg.now, performance.now());
        else if (msg?.t === 'people') eyes?.expect((people = msg.people));
        else if (msg?.t === 'feel' && eyes) feel(eyes, msg);
        else if (msg?.t === 'bye') {
          if (msg.why === 'moved') off('Another phone is the camera now', 'Take over again whenever you like.');
          else off('The big screen has turned the camera off', 'Turn it on again here when you want to go on.');
        }
      },
    });
  }

  const ping = () => send({ t: 'ping', at: performance.now() }, 'fast');
  setInterval(ping, PING_MS);

  function closeEyes(): void {
    dropGrips();
    eyes?.close();
    eyes = null;
    view.replaceChildren();
  }

  /** Goes up whenever a camera that is still opening isn't wanted any more. */
  let turn = 0;
  async function turnOn(): Promise<void> {
    const mine = ++turn;
    closeEyes();
    step = 'opening';
    show();
    connect();
    void stayAwake();
    try {
      const opened = await openEyes(people, facing);
      if (mine !== turn) return opened.close();
      eyes = opened;
      opened.expect(people);
      opened.ended = () => off('The camera stopped', 'Turn it on again, or close whatever else is using it.');
      opened.watch((sight) => {
        if (clock.ready) send({ t: 'sight', sight: { ...sight, at: clock.toRemote(sight.at) }, width: opened.width }, 'fast');
      });
      view.append(opened.picture);
      step = 'on';
      hello();
      show();
    } catch (e) {
      if (mine === turn) off('The camera didn’t start', e instanceof Error ? e.message : String(e));
    }
  }

  function off(heading: string, words: string): void {
    turn++;
    closeEyes();
    step = 'off';
    send({ t: 'bye' });
    link = null;
    trouble = null;
    // Whatever was said last still has to get out.
    const leave = hangUp;
    hangUp = null;
    setTimeout(() => void leave?.then((go) => go()), PARTING_MS);
    say(heading, words);
    show();
  }

  async function stayAwake(): Promise<void> {
    if (step !== 'off') await navigator.wakeLock?.request('screen').catch(() => undefined);
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void stayAwake());

  installPalette([
    { id: 'turn-on', title: 'Turn the camera on', enabled: () => step === 'off', run: () => void turnOn() },
    { id: 'other-camera', title: 'Change between the front and the back camera', enabled: () => step === 'on', run: () => {
      facing = facing === 'user' ? 'environment' : 'user';
      void turnOn();
    } },
    { id: 'turn-off', title: 'Stop being the camera', enabled: () => step !== 'off', run: () => off('The camera is off', 'Turn it on again whenever you like.') },
  ]);

  show();
  // Whoever has allowed the camera for good doesn't have to tap anything.
  void navigator.permissions?.query({ name: 'camera' as PermissionName }).then(
    ({ state }) => {
      if (state === 'granted' && step === 'off') void turnOn();
    },
    () => undefined, // this browser won't say
  );
}
