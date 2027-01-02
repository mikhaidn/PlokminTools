/** Where the engine should go: a finger anywhere, the mouse, keys or a stick. */
import type { PadMoment } from '../../src/motion/gamepad.ts';
import { STICK_SPEED } from './rules.ts';
import { STILL, type Hand } from './run.ts';
import type { Engine } from './state.ts';
import type { NightView } from './view.ts';

/** Keys go this far in a tick, and half of it with Shift. */
const KEY_SPEED = 3.1;
const WAYS: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
/** The engine closes this much of the way to the mouse in a tick. */
const CHASE = 0.42;

/** A button that works as soon as it is touched. The click that follows is the same touch, so only one from the keyboard goes on to its command. */
export function atOnce(button: HTMLButtonElement, run: () => void): void {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    run();
  });
  button.addEventListener('click', (e) => e.detail > 0 && e.stopPropagation());
}

/** Counts how far fingers go, whichever they are and wherever they started. A second finger opens. */
export class Drags {
  x = 0;
  y = 0;
  private readonly fingers = new Map<number, { x: number; y: number }>();

  constructor(
    el: HTMLElement,
    on: { live(): boolean; scale(): number; open(): void; finger?(e: PointerEvent): boolean },
  ) {
    el.addEventListener('pointerdown', (e) => {
      if (!on.live() || (on.finger && !on.finger(e))) return;
      el.setPointerCapture(e.pointerId);
      if (this.fingers.size) on.open();
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    el.addEventListener('pointermove', (e) => {
      const from = this.fingers.get(e.pointerId);
      if (!from || !on.live()) return;
      // Only the first finger steers, so that the one that opens doesn't push.
      if (this.fingers.keys().next().value === e.pointerId) {
        this.x += (e.clientX - from.x) * on.scale();
        this.y += (e.clientY - from.y) * on.scale();
      }
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    for (const type of ['pointerup', 'pointercancel'] as const) el.addEventListener(type, (e) => this.fingers.delete(e.pointerId));
    // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
    el.addEventListener('touchstart', (e) => on.live() && e.preventDefault(), { passive: false });
    el.addEventListener('contextmenu', (e) => on.live() && e.preventDefault());
  }
  letGo(): void {
    this.fingers.clear();
    this.x = this.y = 0;
  }
}

export class SoloHand {
  private readonly drags: Drags;
  private readonly keys = new Set<string>();
  private slow = false;
  private mouse: { x: number; y: number } | null = null;
  private stick = { x: 0, y: 0 };
  private opens = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly view: NightView,
    private readonly on: { live(): boolean; reach(): number },
  ) {
    this.drags = new Drags(canvas, {
      live: on.live,
      scale: () => on.reach() / view.scale,
      open: () => this.open(),
      finger: (e) => {
        if (e.pointerType !== 'mouse') return true;
        if (e.button === 0) this.open();
        return false;
      },
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('keydown', (e) => {
      this.slow = e.shiftKey;
      if (!on.live() || !WAYS[e.code] || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest('dialog, input, select, textarea')) return;
      e.preventDefault();
      this.keys.add(e.code);
      this.mouse = null;
    });
    window.addEventListener('keyup', (e) => {
      this.slow = e.shiftKey;
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => this.letGo());
  }

  open(): void {
    this.opens = true;
  }
  feel(m: PadMoment): void {
    this.stick = m.way;
    if (m.way.x || m.way.y) this.mouse = null;
    if (m.pressed('a') || m.pressed('x') || m.pressed('rb')) this.open();
  }
  letGo(): void {
    this.keys.clear();
    this.drags.letGo();
    this.mouse = null;
    this.stick = { x: 0, y: 0 };
    this.opens = false;
  }

  /** What it wants for the next tick. Asking uses it up. */
  take(engine: Engine): Hand {
    if (!this.on.live()) return STILL;
    let { x: dx, y: dy } = this.drags;
    this.drags.x = this.drags.y = 0;
    const ways = [...this.keys].map((code) => WAYS[code]!);
    const [kx, ky] = [Math.sign(ways.reduce((sum, [x]) => sum + x, 0)), Math.sign(ways.reduce((sum, [, y]) => sum + y, 0))];
    if (kx || ky) {
      const speed = (KEY_SPEED * (this.slow ? 0.5 : 1)) / Math.hypot(kx, ky);
      dx += kx * speed;
      dy += ky * speed;
    }
    dx += this.stick.x * STICK_SPEED;
    dy -= this.stick.y * STICK_SPEED;
    if (this.mouse) {
      const to = this.view.placeAt(this.mouse.x, this.mouse.y);
      dx += (to.x - engine.x) * CHASE;
      dy += (to.y - engine.y) * CHASE;
    }
    const open = this.opens;
    this.opens = false;
    return { dx, dy, open };
  }
}
