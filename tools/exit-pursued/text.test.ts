import { expect, it } from 'vitest';
import { initialPlay, stepPlay } from './play.ts';
import { callFor, panelFor, readSettings, viewFor } from './text.ts';

const names = ['Ana', 'Ben'] as const;
const two = stepPlay(initialPlay(), [{ k: 'start', kinds: ['person', 'person'], length: 5, level: 'calm' }]);

it('says who is on, who may run, and what became of whoever won', () => {
  expect(callFor(two, names)!.title).toBe('Ana & Ben');
  expect(callFor(initialPlay(), names)).toBeNull();
  expect(callFor({ ...two, phase: 'over', clock: 10, winner: 1 }, names)!.title).toBe('Ben wins');
  expect(callFor({ ...two, phase: 'over', clock: 200, winner: 1 }, names)!.title).toBe('Exit, pursued');
  expect(panelFor({ ...two, phase: 'idle', winner: 0, touches: [4, 2] }, 2, names)).toMatchObject({ title: 'Ana got away', text: 'Ana made 4 touches, Ben 2. Same again?' });
});

it('tells each phone its own side of it', () => {
  const lead = { ...two, phase: 'play' as const, lead: 1 as const };
  expect(viewFor(lead, 0, 2, names).title).toBe('Stop them!');
  expect(viewFor(lead, 1, 2, names)).toMatchObject({ title: 'Run!', detail: 'Your exit is on the left' });
  expect(viewFor(lead, null, 2, names).title).toBe('Watching');
  expect(viewFor(initialPlay(), 0, 1, ['Ana', null]).detail).toContain('understudy');
});

it('settings that make no sense are as if there were none', () => {
  expect(readSettings('{"length":7,"level":"fierce"}')).toEqual({ length: 7, level: 'fierce' });
  expect(readSettings('{"length":4}')).toEqual({ length: 5, level: 'calm' });
  expect(readSettings('{')).toEqual({ length: 5, level: 'calm' });
});
