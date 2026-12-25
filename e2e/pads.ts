import type { BrowserContext, Page } from '@playwright/test';
import { PAD_KEYS, type PadKey } from '../src/motion/gamepad.ts';

interface FakePad {
  index: number;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
  vibrationActuator: { playEffect(): Promise<string> };
}
interface Held {
  keys?: PadKey[];
  /** Right and up, -1 to 1. */
  left?: [number, number];
  right?: [number, number];
}

/** Pages opened after this have gamepads that a test can hold. Real ones can't be plugged into a test browser. */
export const fakePads = (context: BrowserContext) =>
  context.addInitScript(() => {
    const pads: unknown[] = [null, null, null, null];
    Object.assign(window, { fakePads: pads, shakes: 0 });
    navigator.getGamepads = () => pads as Gamepad[];
  });

/** Holds gamepad `index` like this from now on. */
export const hold = (page: Page, { keys = [], left = [0, 0], right = [0, 0] }: Held, index = 0) =>
  page.evaluate(
    ([down, axes, index]) => {
      const w = window as unknown as { fakePads: (FakePad | null)[]; shakes: number };
      w.fakePads[index] = { index, axes, buttons: down.map((pressed) => ({ pressed, value: Number(pressed) })), vibrationActuator: { playEffect: async () => `shake ${++w.shakes}` } };
      // Long enough for a frame to have seen it.
      return new Promise<void>((done) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => done())), 30));
    },
    [PAD_KEYS.map((key) => keys.includes(key)), [left[0], -left[1], right[0], -right[1]] as number[], index] as const,
  );
export const letGo = (page: Page, index = 0) => hold(page, {}, index);
export async function press(page: Page, key: PadKey, index = 0): Promise<void> {
  await hold(page, { keys: [key] }, index);
  await letGo(page, index);
}
export const unplug = (page: Page, index = 0) => page.evaluate((i) => void ((window as unknown as { fakePads: unknown[] }).fakePads[i] = null), index);
export const shakes = (page: Page) => page.evaluate(() => (window as unknown as { shakes: number }).shakes);
