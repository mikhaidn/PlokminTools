import { expect, it } from 'vitest';
import { isCode, newCode, tidyCode } from './code.ts';

it('makes codes that are easy to read out and never a word', () => {
  for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[BCDFGHJ-NP-TVWXZ]{4}$/);
});

it('takes a code however it was typed', () => {
  expect(tidyCode(' kx-tr ')).toBe('KXTR');
  expect(tidyCode('kxtrs')).toBe('KXTR');
  expect(isCode('KXTR')).toBe(true);
  for (const bad of ['KXT', 'KXTA', '']) expect(isCode(bad)).toBe(false);
});
