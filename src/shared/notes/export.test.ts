import { describe, expect, it } from 'vitest';
import type { Note } from './model.ts';
import { toMarkdown } from './export.ts';

const F = 'a'.repeat(64);
const note = (id: string, body: string, page?: number, createdAt = 1): Note => ({
  v: 1,
  id,
  body,
  createdAt,
  updatedAt: createdAt,
  buffer: { id: 'b1', order: 0 },
  ...(page ? { stamp: { file: F, name: 'report.pdf', page, at: createdAt }, anchor: { level: 'page', file: F, page } } : {}),
});

describe('toMarkdown', () => {
  it('groups by file, orders by page, keeps commands runnable', () => {
    const md = toMarkdown([note('2', 'Later page', 9), note('1', 'Intro\n:goto 3', 2), note('3', 'Loose thought')], {
      fileName: () => 'report.pdf',
      bufferName: () => 'Reading',
      date: '2026-12-14',
    });
    expect(md).toBe(
      [
        '# Notes',
        '',
        'Exported 2026-12-14',
        '',
        '## report.pdf (aaaaaaaa)',
        '',
        '**p. 2 · Reading**',
        '',
        'Intro',
        '    :goto 3',
        '',
        '**p. 9 · Reading**',
        '',
        'Later page',
        '',
        '## Not tied to a page',
        '',
        '**Reading**',
        '',
        'Loose thought',
        '',
      ].join('\n'),
    );
  });
});
