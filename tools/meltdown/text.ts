/** The weather station has seen it all, and reports it. */
const FORECASTS = [
  'Snow, falling to lower levels.',
  'Warmer down here, isn’t it?',
  'Scattered snowman, clearing by evening.',
  'Gravity remains strong in all areas.',
  'The mountain hasn’t moved. That’s something.',
  'A sudden drop, followed by a long silence.',
  'You know the way now.',
  'Unsettled. Understandably.',
  'Outlook: up.',
];

/** Another one every time, and the same ones in the same order for everybody. */
export const forecast = (falls: number): string => FORECASTS[(Math.max(1, falls) - 1) % FORECASTS.length]!;
export const metres = (m: number): string => `${Math.round(m)} m`;
export const fallsText = (n: number): string => (n === 1 ? '1 fall' : `${n || 'no'} falls`);
export const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
/** What is left of a race: "4:05". It says 0:00 only once it is over. */
export const leftText = (ms: number): string => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** "Ana", "Ana and Ben", "Ana, Ben and Cleo". */
export const listText = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** How many beats are left of "3, 2, 1", or nothing while it is too early to say. */
export const beatText = (left: number): string => (left > 3000 ? '' : String(Math.max(1, Math.ceil(left / 1000))));
