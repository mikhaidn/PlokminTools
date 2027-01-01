/** Where the hammer should be: a finger it points at, a thumb anywhere on the picture, the phone itself, the mouse, or a stick. */
import type { PadMoment } from '../../src/motion/gamepad.ts';
import { handheld } from '../../src/motion/touch.ts';
import { follow } from './follow.ts';
import type { Controls } from './progress.ts';
import { REACH, within, type Aim, type Swing } from './swing.ts';
import { aimOf, heldAs, type Held } from './tilt.ts';
import type { MountainView } from './view.ts';

/** The hammer goes this much further than the finger. */
const DRAG = 1.35;
/** It points at the finger, but is this much closer to him. So the finger isn't in the way of it. */
const LEAD = 0.65;
/** A phone with sensors reports within a frame or two. */
const SENSOR_WAIT_MS = 1500;
/** iOS asks before it shares motion. Other browsers don't have this, or don't mind. */
type NeedsPermission = { requestPermission?: () => Promise<PermissionState> };

export const canTilt = handheld && typeof DeviceOrientationEvent !== 'undefined';

/** Where a stick wants the hammer, or null while nobody touches it. Either stick, or the cross. */
export function stickAim({ right, way }: Pick<PadMoment, 'right' | 'way'>): Aim | null {
  const stick = right.x || right.y ? right : way;
  return stick.x || stick.y ? within({ x: stick.x * REACH, y: stick.y * REACH }) : null;
}

/** A gamepad's stick, for as long as anybody uses it. In the middle it pulls the hammer in. */
export class Stick {
  private at: Aim | null = null;
  feel(m: PadMoment): void {
    const aim = stickAim(m);
    if (aim || this.at) this.at = aim ?? { x: 0, y: 0 };
  }
  letGo(): void {
    this.at = null;
  }
  /** Where the hammer should be, `ms` later. Null when this stick has no say. */
  pull(aim: Aim, ms: number): Aim | null {
    return this.at && follow(aim, [this.at.x, this.at.y, 0], ms / 1000);
  }
}

export interface HandOptions {
  /** Whether he is climbing at all. Otherwise the page can have its fingers back. */
  live(): boolean;
  how(): { controls: Controls; sensitivity: number };
}

export class Hand {
  aim: Aim = { x: 0, y: 0 };
  private held: Held | null = null;
  private level: Held | null = null;
  private listening = false;
  private readonly drags = new Map<number, { x: number; y: number }>();
  /** The one it points at. */
  private finger: { id: number; x: number; y: number } | null = null;
  private mouse: { x: number; y: number } | null = null;
  private readonly stick = new Stick();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly view: MountainView,
    private readonly on: HandOptions,
  ) {
    const place = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!on.live()) return;
      this.stick.letGo();
      if (e.pointerType === 'mouse') return void (this.mouse = place(e));
      if (on.how().controls === 'tilt') return;
      canvas.setPointerCapture(e.pointerId);
      if (on.how().controls === 'point') return void (this.finger = { id: e.pointerId, ...place(e) });
      this.drags.set(e.pointerId, place(e));
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') return void (this.mouse = place(e));
      if (this.finger?.id === e.pointerId) return void (this.finger = { id: e.pointerId, ...place(e) });
      const from = this.drags.get(e.pointerId);
      if (!from || !on.live()) return;
      const to = place(e);
      this.drags.set(e.pointerId, to);
      // Any thumb anywhere: only how far it goes counts. Beyond his reach nothing is saved up, so it turns at once.
      const k = (DRAG * on.how().sensitivity) / view.scale;
      this.aim = within({ x: this.aim.x + (to.x - from.x) * k, y: this.aim.y - (to.y - from.y) * k });
    });
    for (const type of ['pointerup', 'pointercancel'] as const) 
      canvas.addEventListener(type, (e) => {
        this.drags.delete(e.pointerId);
        if (this.finger?.id === e.pointerId) this.finger = null;
      });
    // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
    canvas.addEventListener('touchstart', (e) => on.live() && e.preventDefault(), { passive: false });
    canvas.addEventListener('contextmenu', (e) => on.live() && e.preventDefault());
  }

  /** Where the hammer is now is where the hand is. */
  take(s: Swing): void {
    this.aim = within({ x: s.hx - s.x, y: s.hy - s.y });
    this.letGo();
  }
  letGo(): void {
    this.drags.clear();
    this.finger = null;
    this.stick.letGo();
  }

  /** With every frame: from whatever says where it is, instead of how far it moved. */
  look(s: Swing, ms: number): void {
    const { controls, sensitivity } = this.on.how();
    const pulled = this.stick.pull(this.aim, ms);
    if (pulled) this.aim = pulled;
    else if (this.mouse) this.aim = within(this.view.aimAt(s, this.mouse.x, this.mouse.y));
    else if (this.finger) {
      const at = this.view.aimAt(s, this.finger.x, this.finger.y);
      const k = LEAD * sensitivity;
      this.aim = within({ x: at.x * k, y: at.y * k });
    } else if (controls === 'tilt' && this.held) {
      this.level ??= this.held;
      this.aim = aimOf(this.level, this.held, sensitivity);
    }
  }

  /** A gamepad's sticks, as they are now. */
  feel(m: PadMoment): void {
    this.stick.feel(m);
  }

  /** However the phone is held now is the middle. */
  recenter(): void {
    this.level = null;
  }

  /** Whether the phone shares how it is held. The first time it has to be asked from a tap. */
  async sensors(): Promise<boolean> {
    if (!canTilt) return false;
    const ask = (DeviceOrientationEvent as unknown as NeedsPermission).requestPermission;
    // Anything but a no is worth a try: whether readings come is what counts.
    if (ask && (await ask.call(DeviceOrientationEvent).catch(() => 'denied')) === 'denied') return false;
    this.listen();
    const deadline = performance.now() + SENSOR_WAIT_MS;
    while (!this.held && performance.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    return !!this.held;
  }

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('deviceorientation', (e) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      this.held = heldAs(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    });
    // Turned on its side, "level" means something else.
    window.addEventListener('orientationchange', () => this.recenter());
  }
}
