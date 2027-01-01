/** Sliders for how the planchette feels. They are kept in this browser, and change `FEEL` itself, so they hold in the lobby too. */
import { FEEL, type Feel } from './board.ts';

const KEY = 'plokmin:dead-letter:feel';
const USUAL: Readonly<Feel> = { ...FEEL };

export const SLIDERS: readonly { id: keyof Feel; name: string; min: number; max: number; step: number }[] = [
  { id: 'speed', name: 'How fast it slides', min: 0.5, max: 2.5, step: 0.05 },
  { id: 'weight', name: 'How heavy it is', min: 0.05, max: 1, step: 0.01 },
  { id: 'reach', name: 'How far to pull for full strength', min: 0.2, max: 1.2, step: 0.05 },
  { id: 'rest', name: 'Seconds on a letter to settle it', min: 0.4, max: 2, step: 0.1 },
  { id: 'grip', name: 'How strong a fake is', min: 0.7, max: 2, step: 0.05 },
];

export function readFeel(stored: string | null): Partial<Feel> {
  try {
    const all = JSON.parse(stored ?? '') as Record<string, unknown> | null;
    return Object.fromEntries(SLIDERS.flatMap(({ id, min, max }) => {
      const v = all?.[id];
      return typeof v === 'number' && v >= min && v <= max ? [[id, v]] : [];
    }));
  } catch {
    return {};
  }
}
const keep = () => localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(SLIDERS.map(({ id }) => [id, FEEL[id]]))));

export const loadFeel = (): void => void Object.assign(FEEL, readFeel(localStorage.getItem(KEY)));
export function setFeel(id: keyof Feel, to: number): void {
  FEEL[id] = to;
  keep();
}
export function resetFeel(): void {
  Object.assign(FEEL, USUAL);
  localStorage.removeItem(KEY);
}
export const feelText = (): string => `Dead Letter feel: ${SLIDERS.map(({ id }) => `${id} ${FEEL[id]}${FEEL[id] === USUAL[id] ? '' : ` (was ${USUAL[id]})`}`).join(', ')}`;
