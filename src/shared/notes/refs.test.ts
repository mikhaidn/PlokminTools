import { describe, expect, it } from 'vitest';
import { commandLines, commandOf, lineAt, lineKind, pageRefs, refAt, refCommands, setResult } from './refs.ts';

describe('lines', () => {
  it('knows commands, results and text', () => {
    expect(lineKind(':goto 3')).toBe('command');
    expect(lineKind('  : pop 1-2')).toBe('command');
    expect(lineKind('  → Opened')).toBe('result');
    expect(lineKind('Notes: on p.3')).toBe('text');
    expect(commandOf('  :  zoom fit ')).toBe('zoom fit');
  });

  it('finds the line around a caret', () => {
    expect(lineAt('ab\ncd\nef', 4)).toEqual({ start: 3, end: 5, line: 'cd' });
    expect(lineAt('ab', 0)).toEqual({ start: 0, end: 2, line: 'ab' });
  });

  it('lists command lines with their ends', () => {
    const text = 'intro\n:goto 3\n  → ok\n:zoom fit\n:';
    expect(commandLines(text)).toEqual([
      { line: 'goto 3', end: 13 },
      { line: 'zoom fit', end: 30 },
    ]);
  });
});

describe('setResult', () => {
  it('adds a result line, then replaces it on re-run', () => {
    let t = ':goto 3\nnext para';
    t = setResult(t, 7, 'Went to p. 3');
    expect(t).toBe(':goto 3\n  → Went to p. 3\nnext para');
    t = setResult(t, 7, "Page 99 isn't in this pane");
    expect(t).toBe(":goto 3\n  → Page 99 isn't in this pane\nnext para");
  });

  it('works on the last line', () => {
    expect(setResult(':views', 6, 'Views: A')).toBe(':views\n  → Views: A');
  });
});

describe('page references', () => {
  it('finds p. and pp. with optional file names', () => {
    expect(pageRefs('see p.12 and pp. 3-5, also report.pdf p. 7').map(({ page, to, file }) => ({ page, to, file }))).toEqual([
      { page: 12, to: undefined, file: undefined },
      { page: 3, to: 5, file: undefined },
      { page: 7, to: undefined, file: 'report.pdf' },
    ]);
  });

  it('ignores lookalikes', () => {
    expect(pageRefs('app.12 map.js p.x')).toEqual([]);
    expect(pageRefs('p. 3-5')).toEqual([]); // ranges need pp.
  });

  it('finds the reference under the caret and turns it into commands', () => {
    const text = 'look at pp. 3–5 now';
    expect(refAt(text, 10)).toMatchObject({ page: 3, to: 5 });
    expect(refAt(text, 1)).toBeUndefined();
    expect(refCommands({ start: 0, end: 0, page: 12 })).toEqual(['goto 12']);
    expect(refCommands({ start: 0, end: 0, page: 3, to: 5, file: 'a.pdf' })).toEqual(['doc a.pdf', 'pop 3-5']);
  });
});
