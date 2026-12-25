/** Words on the screen and on the phones, and the settings a browser remembers. Pure. */
import { SIZES, type Size } from './cut.ts';
import { PICTURES, SCREEN, solved, together, type Hand, type PictureName, type Table } from './table.ts';

export const PICTURE_TEXT: Record<PictureName, string> = { harbour: 'Harbour', reef: 'Reef', balloons: 'Sky' };

export interface Settings {
  pieces: Size;
  /** `any` takes another one each time. */
  picture: PictureName | 'any';
  guide: boolean;
}
export const CHOICES = ['any', ...PICTURES] as const;

export function readSettings(json: string | null): Settings {
  let raw: Record<string, unknown> = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  return { pieces: SIZES.find((s) => s === raw.pieces) ?? 48, picture: CHOICES.find((p) => p === raw.picture) ?? 'any', guide: raw.guide !== false };
}

export function nextPicture(wanted: Settings['picture'], last: PictureName | null, roll: number): PictureName {
  if (wanted !== 'any') return wanted;
  const others = PICTURES.filter((p) => p !== last);
  return others[Math.floor(roll * others.length)]!;
}

export const progressText = (t: Table): string => (solved(t) ? 'Solved' : `${together(t)} of ${t.size}`);

export function tookText(ms: number): string {
  const s = Math.round(ms / 1000);
  const [hours, minutes] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

export const handName = (hand: Hand, people: readonly { hand: Hand; name: string }[]): string => people.find((p) => p.hand === hand)?.name ?? (hand === SCREEN ? 'Big screen' : `Player ${hand + 1}`);
