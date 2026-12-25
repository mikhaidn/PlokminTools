/**
 * The phone's half of any motion game: pairing, the shared clock, sensors and their permission,
 * and the three steps everyone goes through (pick it up, point it at the screen, play).
 * The page supplies the elements (#phone and friends) and the game says what a movement means.
 */
import { $ } from '../shared/dom.ts';
import { installPalette } from '../shared/palette.ts';
import { ClockSync } from './clock.ts';
import { join, type Link } from './link.ts';
import type { MotionSample } from './peak.ts';
import { readToPhone, type CueKind, type ToScreen } from './protocol.ts';
import { centering, fromDeviceOrientation, IDENTITY, mul, type Quat } from './quat.ts';
import type { SwipePoint } from './swing.ts';
import { unlockSound } from './synth.ts';

type Step = 'pickup' | 'aim' | 'play';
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
  cue(kind: CueKind): void;
  /** Every reading, with north turned towards the screen. */
  motion(s: MotionSample): void;
  /** A finger on the pad when swiping: first touch, each move, and lifting off (`done`). */
  swipe(stroke: readonly SwipePoint[], pad: DOMRect, done: boolean): void;
  /** A thumb on the pad while moving the phone: held down, lifted, or taken away by the system. */
  grip?(what: 'hold' | 'release' | 'cancel', t: number): void;
}

export interface Phone {
  send(msg: ToScreen): void;
  /** This phone's time on the screen's clock, or null until the clocks are matched. */
  toScreenTime(t: number): number | null;
  readonly playing: boolean;
}

export function startPhone(game: PhoneGame): Phone {
  const root = $('#phone');
  root.hidden = false;
  const go = (to: Step) => (root.dataset.step = to);

  // ---------- Link and clock ----------

  let link: Link | null = null;
  let clock = new ClockSync();
  const send = (msg: ToScreen, delivery?: 'fast' | 'sure') => link?.send(msg, delivery);
  const ping = () => send({ t: 'ping', at: performance.now() }, 'fast');
  const linkText = $('#phone-link');
  const id = sessionStorage.getItem(ID_KEY) ?? crypto.randomUUID();
  sessionStorage.setItem(ID_KEY, id);
  let who = '';

  void join(game.secret, {
    open: (l) => {
      link = l;
      clock = new ClockSync();
      send({ t: 'hello', id });
      linkText.textContent = 'Connected to the screen';
      root.classList.add('is-linked');
      for (let i = 0; i < 8; i++) setTimeout(ping, i * 60); // settle the clock quickly
    },
    close: (l) => {
      if (link !== l) return;
      link = null;
      linkText.textContent = 'Lost the screen. Reconnecting…';
      root.classList.remove('is-linked');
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
      } else if (msg?.t === 'cue') game.cue(msg.kind);
      else if (msg?.t === 'status') {
        $('#phone-title').textContent = msg.title;
        $('#phone-detail').textContent = msg.detail;
        $('#phone-start').hidden = msg.playing;
      }
    },
  });
  setInterval(ping, PING_MS);

  // ---------- Motion ----------

  let attitude: Quat | null = null;
  let turn: Quat = IDENTITY;
  let lastPose = 0;
  let motionWorks = false;
  let useMotion = true;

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
      game.motion({ t, rate: Math.hypot(r.alpha, r.beta, r.gamma), q });
      if (now - lastPose < POSE_MS) return;
      lastPose = now;
      send({ t: 'pose', q: q.map((v) => Math.round(v * 1e4) / 1e4) as unknown as Quat }, 'fast');
    });
  }

  function setMode(motion: boolean): void {
    useMotion = motion;
    root.dataset.input = motion ? 'motion' : 'swipe';
    $('#phone-mode').textContent = motion ? game.modes.swipe : game.modes.motion;
    $('#phone-mode').hidden = !motionWorks;
    $('#phone-centre').hidden = !motion;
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

  /** Must run inside a tap: sound and motion both need one. */
  async function pickUp(): Promise<void> {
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
    setMode(motionWorks);
    if (!motionWorks) $('#phone-detail').textContent = `${granted ? 'This phone has no motion sensors' : 'Motion access is off'}, so ${game.swipeHelp}`;
    go(motionWorks ? 'aim' : 'play');
  }

  // ---------- Fingers ----------

  const pad = $('#pad');
  /** The finger holding on. A palm that touches as well is ignored. */
  let thumb: number | null = null;
  const letGo = (what: 'release' | 'cancel') => (e: PointerEvent) => {
    if (e.pointerId !== thumb) return;
    thumb = null;
    game.grip?.(what, e.timeStamp);
  };
  let stroke: SwipePoint[] = [];
  const point = (e: PointerEvent): SwipePoint => ({ t: e.timeStamp, x: e.clientX, y: e.clientY });
  const finish = () => {
    if (stroke.length) game.swipe(stroke, pad.getBoundingClientRect(), true);
    stroke = [];
  };
  pad.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button')) return;
    if (useMotion) {
      if (!game.grip || thumb !== null) return;
      thumb = e.pointerId;
      pad.setPointerCapture(thumb);
      game.grip('hold', e.timeStamp);
      return;
    }
    pad.setPointerCapture(e.pointerId);
    stroke = [point(e)];
    game.swipe(stroke, pad.getBoundingClientRect(), false);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!stroke.length) return;
    stroke.push(point(e));
    game.swipe(stroke, pad.getBoundingClientRect(), false);
  });
  pad.addEventListener('pointerup', letGo('release'));
  pad.addEventListener('pointercancel', letGo('cancel'));
  pad.addEventListener('pointerup', finish);
  pad.addEventListener('pointercancel', () => {
    // Not a swing, but whatever the finger was holding must be let go.
    stroke = stroke.slice(0, 1);
    finish();
  });

  // ---------- Buttons ----------

  installPalette([
    { id: 'pick-up', title: `Pick up the ${game.prop}: allow motion and sound`, gesture: true, enabled: () => root.dataset.step === 'pickup', run: pickUp },
    { id: 'start', title: 'Start playing', run: () => {
      if (!link) throw new Error('Not connected to the screen yet');
      send({ t: 'press', button: 'start' });
    } },
    { id: 'stop', title: 'Stop playing', run: () => send({ t: 'press', button: 'stop' }) },
    { id: 'centre', title: 'Point the phone at the screen, then centre it', run: () => {
      if (!attitude) throw new Error('This phone isn’t sharing its motion');
      turn = centering(attitude);
      go('play');
    } },
    { id: 'input', title: 'Switch between moving the phone and swiping', run: () => {
      if (!motionWorks) throw new Error('This phone isn’t sharing its motion');
      setMode(!useMotion);
    } },
  ]);

  return {
    send: (msg) => send(msg),
    toScreenTime: (t) => (clock.ready ? clock.toRemote(t) : null),
    get playing() {
      return root.dataset.step === 'play';
    },
  };
}
