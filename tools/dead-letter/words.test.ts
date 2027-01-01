import { expect, it } from 'vitest';
import { LETTERS } from './game.ts';
import { apart, QUESTIONS } from './words.ts';

it.each(QUESTIONS)('$ask has two answers one letter apart', ({ ask, answers }) => {
  expect(apart(...answers)).toBe(1);
  for (const answer of answers) {
    expect(answer).toMatch(/^[A-Z]{4,6}$/);
    expect(new Set(answers.join('')).size).toBeLessThanOrEqual(LETTERS);
  }
  expect(ask).toMatch(/^[A-Z].*\?$/);
});
it('never asks the same thing twice', () => {
  expect(new Set(QUESTIONS.map((q) => q.ask)).size).toBe(QUESTIONS.length);
});
