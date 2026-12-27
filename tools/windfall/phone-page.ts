/** The phone: out of the way while the camera is on, and a small copy of the player's sheet when it isn't. */
import { startPlayer } from '../../src/motion/player.ts';
import { watchStrokes } from '../../src/motion/touch.ts';
import { $ } from '../../src/shared/dom.ts';
import type { PhoneStatus } from './text.ts';

/** Fingers are told apart by number, and one that comes back is another one. */
let fingers = 0;

export function startPhonePage(secret: string): void {
  document.title = 'My blade · Windfall';
  const pad = $('#pad');
  const player = startPlayer({
    secret,
    linked: (seat) => pad.classList.toggle('is-on', seat !== null),
    message: (data) => {
      const { swipe, title, detail } = data as PhoneStatus;
      pad.toggleAttribute('data-swipe', swipe);
      $('#pad-title').textContent = title;
      $('#pad-detail').textContent = detail;
    },
  });

  const waiting = new Map<object, { finger: number; from: number }>();
  watchStrokes(pad, {
    wanted: () => pad.hasAttribute('data-swipe'),
    stroke: (points, done) => {
      // The list is the same one for as long as the finger stays down, but the last may be a copy.
      const key = points[0]!;
      const stroke = waiting.get(key) ?? { finger: ++fingers, from: 0 };
      waiting.set(key, stroke);
      const box = pad.getBoundingClientRect();
      const now = performance.now();
      const edge = (v: number) => Math.min(1, Math.max(-1, v));
      const list = points.slice(stroke.from).slice(-40).map((p) => [edge((2 * (p.x - box.left)) / box.width - 1), edge(1 - (2 * (p.y - box.top)) / box.height), Math.min(999, Math.max(0, now - p.t))]);
      if (list.length) player.tell({ finger: stroke.finger, points: list });
      stroke.from = points.length;
      if (done) waiting.delete(key);
    },
  });
}
