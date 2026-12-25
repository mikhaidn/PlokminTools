/**
 * The phone's half of any motion game: pairing, the shared clock, sensors and their permission,
 * and the three steps everyone goes through (pick it up, point it at the screen, play).
 * The page supplies the elements (#phone and friends) and the game says what a movement means.
 */
import { $, h } from '../shared/dom.ts';
import type { Command } from '../shared/commands.ts';
import { installPalette } from '../shared/palette.ts';
import { ClockSync } from './clock.ts';
import { helpLine, ownPads, padOut, rumble, watchPads, type PadGame } from './gamepad.ts';
import { join, type Link, type LinkHandlers } from './link.ts';
import { lobbyPhone, type Held } from './lobby.ts';
import type { MotionSample } from './peak.ts';
import { readToPhone, type CueKind, type ToScreen } from './protocol.ts';
import { centering, fromDeviceOrientation, IDENTITY, mul, type Quat, type V3 } from './quat.ts';
import { PushMeter } from './push.ts';
import type { SwipePoint } from './swing.ts';
import { unlockSound } from './synth.ts';
import { startTuning, type Tuning } from './tune.ts';
import { isTap, watchStrokes } from './touch.ts';

type Step = 'pickup' | 'aim' | 'play' | 'tune' | 'taps';
/** iOS asks before sharing motion; other browsers don't have these methods. */
type NeedsPermission = { requestPermission?: () => Promise<PermissionState> };

/** Per tab, so two tabs can be two players, and kept over a reload. */
const ID_KEY = 'plokmin:racket-id';
const PING_MS = 500;
const POSE_MS = 16;
/** A phone with sensors reports within a frame or two. */
const SENSOR_WAIT_MS = 1500;

export interface PhoneGame {
  secret: string;
  /** What the phone stands for: "racket". */
  prop: string;
  /** How to play without motion sensors, after "…, so ". */
  swipeHelp: string;
  /** Turns the label of the mode button into words, by what tapping it switches to. */
  modes: { motion: string; swipe: string };
  /** For a game that can learn how somebody moves. It gets a button for that. */
  tuning?: Tuning;
  /** Lets a gamepad paired with this phone play instead. */
  pad?: PadGame;
  /** Anything else its buttons do. */
  commands?: Command[];
  cue(kind: CueKind, force?: number): void;
  /** The game's own messages from the screen. Check them. */
  message?(data: unknown): void;
  /** Every reading, with north turned towards the screen. */
  motion(s: MotionSample): void;
  /** For a game that can centre in its own way: true when it has, so the phone needn't point at the screen. With it, a tap anywhere on the pad centres too (`tapped`). */
  centre?(tapped: boolean): boolean;
  /** Fingers on the pad count while moving the phone as well: one hand points, the other swipes. */
  touchToo?: boolean;
  /** A finger on the pad when swiping: first touch, each move, and lifting off (`done`). */
  swipe(stroke: readonly SwipePoint[], pad: DOMRect, done: boolean): void;
}

export interface Phone {
  /** 'fast' for what the next one replaces anyway, such as an aim. */
  send(msg: ToScreen, delivery?: 'fast' | 'sure'): void;
  /** This phone's time on the screen's clock, or null until the clocks are matched. */
  toScreenTime(t: number): number | null;
  readonly playing: boolean;
}

export function startPhone(game: PhoneGame): Phone {
  const root = $('#phone');
  root.hidden = false;
  const lobby = lobbyPhone(root);
  const go = (to: Step) => (root.dataset.step = to);
  const tuner = game.tuning && startTuning(game.tuning, root, () => go('tune'), () => go('play'));

  // ---------- Tapping along, to measure the screen's delay ----------

  let before: Step = 'play';
  function tapAlong(on: boolean): void {
    const step = root.dataset.step as Step;
    if (on === (step === 'taps')) return;
    if (on) before = step;
    go(on ? 'taps' : before);
  }
  const tapPad = h('section', { className: 'phone-step phone-taps', dataset: { for: 'taps' } }, h('h1', {}, 'Tap when the ball lands'), h('p', {}, 'Look at the big screen, and tap anywhere here each time the ball touches the line.'), h('span', { className: 'tap-mark', ariaHidden: 'true' }));
  root.append(tapPad);
  tapPad.addEventListener('pointerdown', (e) => {
    const now = performance.now();
    const at = clock.ready ? clock.toRemote(Math.abs(now - e.timeStamp) < 500 ? e.timeStamp : now) : null;
    if (at !== null) send({ t: 'tap', at });
    tapPad.lastElementChild!.animate([{ transform: 'scale(0.8)', opacity: 1 }, { transform: 'scale(1)', opacity: 0.35 }], 250);
  });

  // ---------- Link and clock ----------

  let link: Link | null = null;
  let clock = new ClockSync();
  const send = (msg: ToScreen, delivery?: 'fast' | 'sure') => {
    if (useMotion && (msg.t === 'swing' || msg.t === 'act')) tuner?.sent(msg);
    link?.send(msg, delivery);
  };
  const ping = () => send({ t: 'ping', at: performance.now() }, 'fast');
  const linkText = $('#phone-link');
  const id = lobby?.me.id ?? sessionStorage.getItem(ID_KEY) ?? crypto.randomUUID();
  if (!lobby) sessionStorage.setItem(ID_KEY, id);
  let who = '';

  const handlers: LinkHandlers = {
    open: (l) => {
      link = l;
      clock = new ClockSync();
      send({ t: 'hello', id, name: lobby?.me.name });
      linkText.textContent = 'Connected to the screen';
      root.classList.add('is-linked');
      for (let i = 0; i < 8; i++) setTimeout(ping, i * 60); // settle the clock quickly
    },
    close: (l) => {
      if (link !== l) return;
      link = null;
      linkText.textContent = 'Lost the screen. Reconnecting…';
      root.classList.remove('is-linked');
      tapAlong(false);
    },
    message: (data) => {
      const received = performance.now();
      const msg = readToPhone(data);
      if (msg?.t === 'pong') {
        clock.add(msg.at, msg.now, received);
        linkText.textContent = `Connected${who}, ${Math.max(1, Math.round(clock.rtt))} ms round trip`;
      } else if (msg?.t === 'seat') {
        who = ` as player ${msg.player + 1}`;
        root.dataset.player = String(msg.player + 1);
      } else if (msg?.t === 'cue') {
        game.cue(msg.kind, msg.force);
        shake(msg.force ?? 0.6);
      } else if (msg?.t === 'taps') tapAlong(msg.on);
      else if (msg?.t === 'game') {
        game.message?.(msg.data);
        padHand?.message?.(msg.data);
      } else if (msg?.t === 'status') {
        started = msg.playing;
        $('#phone-title').textContent = msg.title;
        $('#phone-detail').textContent = msg.detail;
        $('#phone-start').hidden = msg.playing;
        tuner?.said(msg.title, msg.detail);
      }
    },
  };
  setInterval(ping, PING_MS);

  // ---------- Motion ----------

  let attitude: Quat | null = null;
  let turn: Quat = IDENTITY;
  let lastPose = 0;
  let motionWorks = false;
  let useMotion = true;
  /** The number of the gamepad that is played with, or null for the phone itself. */
  let usingPad: number | null = null;
  /** Whether a game is on. */
  let started = false;
  const pads = lobby?.pads ?? ownPads;
  const shake = (force: number) => usingPad !== null && rumble(pads, usingPad, force);

  const pushes = new PushMeter();
  const three = (a: DeviceMotionEventAcceleration | null): V3 | null => (a?.x == null || a.y == null || a.z == null ? null : [a.x, a.y, a.z]);
  const round = (v: number, digits: number) => Math.round(v * digits) / digits;

  function listen(): void {
    window.addEventListener('deviceorientation', (e) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      attitude = fromDeviceOrientation(e.alpha, e.beta, e.gamma);
    });
    window.addEventListener('devicemotion', (e) => {
      const r = e.rotationRate;
      if (!attitude || r?.alpha == null || r.beta == null || r.gamma == null) return;
      motionWorks = true;
      if (!useMotion) return;
      const now = performance.now();
      const q = mul(turn, attitude);
      // Event times should be on the same clock; trust them only when they are plausible.
      const t = Math.abs(now - e.timeStamp) < 500 ? e.timeStamp : now;
      const rate = Math.hypot(r.alpha, r.beta, r.gamma);
      const [own, all] = [three(e.acceleration), three(e.accelerationIncludingGravity)];
      const push = own && all ? pushes.feed({ t, rate, q, own, all }) : undefined;
      const sample = { t, rate, q, push };
      game.motion(sample);
      if (root.dataset.step === 'play' || root.dataset.step === 'tune') tuner?.feed(sample);
      if (now - lastPose < POSE_MS) return;
      lastPose = now;
      const at = clock.ready ? clock.toRemote(t) : undefined;
      send({ t: 'pose', q: q.map((v) => round(v, 1e4)) as unknown as Quat, at, push: push?.map((v) => round(v, 100)) as V3 | undefined }, 'fast');
    });
  }

  function setMode(motion: boolean, pad: number | null = null): void {
    useMotion = motion;
    usingPad = pad;
    root.dataset.input = pad !== null ? 'pad' : motion ? 'motion' : 'swipe';
    $('#phone-mode').textContent = pad !== null ? 'Use the phone instead' : motion ? game.modes.swipe : game.modes.motion;
    $('#phone-mode').hidden = !motionWorks && pad === null;
    $('#phone-centre').hidden = !motion;
    tuner?.offer(motion);
  }

  async function allowMotion(): Promise<boolean> {
    if (typeof DeviceMotionEvent === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return false;
    // Both must be asked for inside the tap itself.
    const asks = [DeviceMotionEvent, DeviceOrientationEvent].map((e) => (e as unknown as NeedsPermission).requestPermission?.());
    const answers = await Promise.all(asks).catch(() => ['denied']);
    return answers.every((a) => a === undefined || a === 'granted');
  }

  async function stayAwake(): Promise<void> {
    // Swinging a phone never touches the screen, so it would dim mid-game.
    await navigator.wakeLock?.request('screen').catch(() => undefined);
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void stayAwake());

  /** Must run inside a tap: sound and motion both need one. Except that a phone that has `held` something in the lobby has already allowed them. */
  async function pickUp(held?: Held): Promise<void> {
    const pickup = $<HTMLButtonElement>('#phone-pickup');
    unlockSound();
    const allowed = allowMotion();
    void stayAwake();
    pickup.disabled = true;
    const granted = await allowed;
    if (granted) {
      listen();
      const deadline = performance.now() + SENSOR_WAIT_MS;
      while (!motionWorks && performance.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    }
    pickup.disabled = false;
    if (held && !motionWorks) return; // asking again needs a tap after all
    if (held) {
      turn = held.turn;
      setMode(true);
      return play();
    }
    setMode(motionWorks);
    if (!motionWorks) $('#phone-detail').textContent = `${granted ? 'This phone has no motion sensors' : 'Motion access is off'}, so ${game.swipeHelp}`;
    if (motionWorks) go('aim');
    else play();
  }

  function play(): void {
    if (root.dataset.step === 'taps') before = 'play';
    else go('play');
    lobby?.ready({ motion: useMotion, turn });
  }

  // ---------- Swipes ----------

  const pad = $('#pad');
  watchStrokes(pad, {
    wanted: (e) => (!useMotion || !!game.touchToo || !!game.centre) && !(e.target as Element).closest('button'),
    stroke: (points, done) => {
      if (!useMotion || game.touchToo) game.swipe(points, pad.getBoundingClientRect(), done);
      else if (done && isTap(points)) centre(true);
    },
  });

  function centre(tapped = false): void {
    if (!attitude) throw new Error('This phone isn’t sharing its motion');
    if (root.dataset.step === 'play' && game.centre?.(tapped)) return;
    turn = centering(attitude);
    play();
  }

  // ---------- A gamepad paired with this phone ----------

  const padHand = game.pad?.hand(padOut((msg, delivery) => root.dataset.step === 'play' && send(msg, delivery), () => (clock.ready ? clock.toRemote(performance.now()) : null), shake), () => null);
  if (game.pad) {
    $('.phone-call').append(h('p', { className: 'phone-pad' }, helpLine(game.pad.help)));
    watchPads(pads, {
      moment: (index, m) => {
        if (root.dataset.step === 'taps') {
          if (m.pressed('a') && clock.ready) send({ t: 'tap', at: clock.toRemote(m.t) });
          return;
        }
        // Whatever else the phone was doing, somebody has picked up the gamepad.
        if (usingPad !== index) {
          if (!m.down.size) return;
          setMode(false, index);
          return play();
        }
        if (!lobby && !started && m.pressed('start')) send({ t: 'press', button: 'start' });
        else if (!lobby && started && m.pressed('back')) send({ t: 'press', button: 'stop' });
        else padHand!.moment(m);
      },
    });
  }

  // ---------- Buttons ----------

  installPalette([
    { id: 'pick-up', title: `Pick up the ${game.prop}: allow motion and sound`, gesture: true, enabled: () => root.dataset.step === 'pickup', run: () => pickUp() },
    { id: 'start', title: 'Start playing', run: () => {
      if (!link) throw new Error('Not connected to the screen yet');
      send({ t: 'press', button: 'start' });
    } },
    { id: 'stop', title: 'Stop playing', run: () => send({ t: 'press', button: 'stop' }) },
    { id: 'centre', title: 'Point the phone at the screen, then centre it', run: () => centre() },
    { id: 'input', title: 'Switch between moving the phone and swiping', run: () => {
      if (usingPad !== null && !motionWorks) {
        usingPad = null;
        return go('pickup');
      }
      if (!motionWorks) throw new Error('This phone isn’t sharing its motion');
      setMode(!useMotion);
      lobby?.ready({ motion: useMotion, turn });
    } },
    ...(tuner?.commands ?? []),
    ...(game.commands ?? []),
  ]);

  // ---------- Begin ----------

  if (lobby) {
    // Sound is allowed page by page, and this one may start without the tap that usually does it.
    document.addEventListener('pointerup', unlockSound);
    lobby.join(handlers);
  }
  else void join(game.secret, handlers);
  if (lobby?.held?.motion) void pickUp(lobby.held);
  else if (lobby?.held) {
    setMode(false);
    play();
  }

  return {
    send,
    toScreenTime: (t) => (clock.ready ? clock.toRemote(t) : null),
    get playing() {
      return root.dataset.step === 'play';
    },
  };
}
