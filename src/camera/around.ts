/**
 * How a camera game finds out that the page around it has a camera already. The Game Lobby and Bare
 * Hands show games in frames, and keep one camera and one tracker for all of them. A game asks for
 * `openCamera` and `checkCamera` as always, and gets theirs.
 */
import type { CheckOptions } from './camera-check.ts';
import type { Verdict } from './check.ts';
import type { Eyes } from './eyes.ts';

export type Answer = 'go' | 'again' | 'stop';

export interface SharedCamera {
  /** `now` is this moment on the clock of the page that asks, which isn't the clock of the page around it. */
  open(people: number, now: number): Promise<Eyes | null>;
  check(options: CheckOptions): Promise<Verdict | null>;
  /** Presses a button of the check that is on. */
  answer(answer: Answer): void;
}

declare global {
  interface Window {
    /** Set by a page that keeps a camera for the games in its frames. */
    plokminCamera?: SharedCamera;
  }
}

export function cameraAround(): SharedCamera | undefined {
  try {
    return window.parent === window ? undefined : (window.parent as Window).plokminCamera;
  } catch {
    return undefined; // framed by another site
  }
}
