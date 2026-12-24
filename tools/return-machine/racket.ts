/** The phone: turns motion (or swipes) into swings and sends them to the screen. */
import { $ } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { ClockSync } from './engine/clock.ts';
import { join, type Link } from './engine/link.ts';
import { readToPhone, type ToScreen } from './engine/protocol.ts';
import { centering, fromDeviceOrientation, IDENTITY, mul, type Quat } from './engine/quat.ts';
import { SwingDetector, swingFromSwipe, type Swing, type SwipePoint } from './engine/swing.ts';
import { play, unlockSound } from './sound.ts';

type Step = 'pickup' | 'aim' | 'play';
/** iOS asks before sharing motion; other browsers don't have these methods. */
type NeedsPermission = { requestPermission?: () => Promise<PermissionState> };

const ID_KEY = 'plokmin:racket-id';
const PING_MS = 500;
const POSE_MS = 16;
/** A phone with sensors reports within a frame or two. */
const SENSOR_WAIT_MS = 1500;

export function startRacket(secret: string): void {
  const root = $('#racket');
  root.hidden = false;
  document.title = 'Racket · Return Machine';
  const go = (to: Step) => (root.dataset.step = to);

  // ---------- Link and clock ----------

  let link: Link | null = null;
  let clock = new ClockSync();
  const send = (msg: ToScreen, delivery?: 'fast' | 'sure') => link?.send(msg, delivery);
  const ping = () => send({ t: 'ping', at: performance.now() }, 'fast');
  const linkText = $('#racket-link');
  // Per tab, so two tabs can be two players, and kept over a reload.
  const id = sessionStorage.getItem(ID_KEY) ?? crypto.randomUUID();
  sessionStorage.setItem(ID_KEY, id);
  let who = '';

  void join(secret, {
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
      } else if (msg?.t === 'cue') {
        play(msg.kind);
        navigator.vibrate?.(msg.kind === 'hit' ? 35 : 12);
      } else if (msg?.t === 'status') {
        $('#racket-title').textContent = msg.title;
        $('#racket-detail').textContent = msg.detail;
        $('#racket-start').hidden = msg.playing;
      }
    },
  });
  setInterval(ping, PING_MS);

  let swings = 0;
  function swung(s: Swing): void {
    if (!clock.ready) return;
    send({ t: 'swing', seq: swings++, at: clock.toRemote(s.t), power: s.power, lift: s.lift, curve: s.curve });
  }

  // ---------- Motion ----------

  const detector = new SwingDetector();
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
      // Event times should be on the same clock; trust them only when they are plausible.
      const t = Math.abs(now - e.timeStamp) < 500 ? e.timeStamp : now;
      const swing = detector.feed({ t, rate: Math.hypot(r.alpha, r.beta, r.gamma), q: attitude });
      if (swing && root.dataset.step === 'play') swung(swing);
      if (now - lastPose < POSE_MS) return;
      lastPose = now;
      send({ t: 'pose', q: mul(turn, attitude).map((v) => Math.round(v * 1e4) / 1e4) as unknown as Quat }, 'fast');
    });
  }

  function setMode(motion: boolean): void {
    useMotion = motion;
    root.dataset.input = motion ? 'motion' : 'swipe';
    $('#racket-mode').textContent = motion ? 'Swipe instead' : 'Swing instead';
    $('#racket-mode').hidden = !motionWorks;
    $('#racket-centre').hidden = !motion;
  }

  async function allowMotion(): Promise<boolean> {
    if (typeof DeviceMotionEvent === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return false;
    // Both must be asked for inside the tap itself.
    const asks = [DeviceMotionEvent, DeviceOrientationEvent].map((e) => (e as unknown as NeedsPermission).requestPermission?.());
    const answers = await Promise.all(asks).catch(() => ['denied']);
    return answers.every((a) => a === undefined || a === 'granted');
  }

  async function stayAwake(): Promise<void> {
    // Swinging a phone never touches the screen, so it would dim mid-rally.
    await navigator.wakeLock?.request('screen').catch(() => undefined);
  }
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void stayAwake());

  /** Must run inside a tap: sound and motion both need one. */
  async function pickUp(): Promise<void> {
    const pickup = $<HTMLButtonElement>('#pickup');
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
    if (!motionWorks) $('#racket-detail').textContent = `${granted ? 'This phone has no motion sensors' : 'Motion access is off'}, so swipe to swing. Swipe upwards for topspin, in an arc for curve.`;
    go(motionWorks ? 'aim' : 'play');
  }

  // ---------- Swipes ----------

  const pad = $('#pad');
  let stroke: SwipePoint[] = [];
  pad.addEventListener('pointerdown', (e) => {
    if (useMotion || (e.target as Element).closest('button')) return;
    pad.setPointerCapture(e.pointerId);
    stroke = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }];
  });
  pad.addEventListener('pointermove', (e) => {
    if (stroke.length) stroke.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
  });
  pad.addEventListener('pointerup', () => {
    const swing = swingFromSwipe(stroke, Math.min(pad.clientWidth, pad.clientHeight));
    stroke = [];
    if (swing) swung(swing);
  });
  pad.addEventListener('pointercancel', () => (stroke = []));

  // ---------- Buttons ----------

  installPalette([
    { id: 'pick-up', title: 'Pick up the racket: allow motion and sound', gesture: true, enabled: () => root.dataset.step === 'pickup', run: pickUp },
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
    { id: 'input', title: 'Switch between swinging and swiping', run: () => {
      if (!motionWorks) throw new Error('This phone isn’t sharing its motion');
      setMode(!useMotion);
    } },
  ]);
}
