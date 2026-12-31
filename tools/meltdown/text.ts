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
