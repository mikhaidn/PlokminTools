import { describe, expect, it } from 'vitest';
import { filesToKeep, formatBytes, sanitizeSession, timeAgo, type RecentFile } from './session.ts';

const H = (c: string) => c.repeat(64);

describe('sanitizeSession', () => {
  it('accepts a valid session', () => {
    const s = { version: 1, panes: [{ hash: H('a'), pages: [1, 2], zoom: 1.5, pageCols: 12, page: 2, offset: 0.25 }], activePane: 0, gridCols: 15, savedAt: 5 };
    expect(sanitizeSession(s)).toEqual(s);
  });

  it('rejects garbage and wrong versions', () => {
    expect(sanitizeSession(null)).toBeNull();
    expect(sanitizeSession('x')).toBeNull();
    expect(sanitizeSession({ version: 2, panes: [] })).toBeNull();
  });

  it('keeps a view name', () => {
    expect(sanitizeSession({ version: 1, panes: [], name: '  Chapter 3 ' })?.name).toBe('Chapter 3');
    expect(sanitizeSession({ version: 1, panes: [], name: 4 })).not.toHaveProperty('name');
  });

  it('reads sessions saved before anchors had an offset', () => {
    const s = sanitizeSession({ version: 1, panes: [{ hash: H('a'), pages: [4, 5], zoom: 1, pageCols: 1, page: 5 }] });
    expect(s?.panes[0]).toMatchObject({ page: 5, offset: 0 });
  });

  it('drops bad panes and clamps bad fields instead of failing', () => {
    const s = sanitizeSession({
      version: 1,
      panes: [
        { hash: 'nothex', pages: [1] },
        { hash: H('b'), pages: [] },
        { hash: H('c'), pages: [3, 4], zoom: 99, pageCols: 16, page: 9, offset: 2 },
      ],
      activePane: 7,
      gridCols: -1,
    });
    expect(s).toEqual({ version: 1, panes: [{ hash: H('c'), pages: [3, 4], zoom: 1, pageCols: 1, page: 3, offset: 0 }], activePane: 0, gridCols: 0, savedAt: 0 });
  });
});

describe('filesToKeep', () => {
  const f = (c: string, lastOpened: number): RecentFile => ({ hash: H(c), name: c, numPages: 1, size: 1, lastOpened });

  it('keeps session files plus the most recent, up to the limit', () => {
    const recent = [f('a', 1), f('b', 5), f('c', 3), f('d', 4)];
    const session = sanitizeSession({ version: 1, panes: [{ hash: H('a'), pages: [1] }] });
    expect(filesToKeep(recent, [session], 3)).toEqual(new Set([H('a'), H('b'), H('d')]));
  });

  it('keeps files that saved views need', () => {
    const current = sanitizeSession({ version: 1, panes: [{ hash: H('a'), pages: [1] }] });
    const view = sanitizeSession({ version: 1, panes: [{ hash: H('b'), pages: [1] }], name: 'ch 3' });
    expect(filesToKeep([f('c', 9)], [current, view], 0)).toEqual(new Set([H('a'), H('b')]));
  });

  it('never drops a file the session needs, even over the limit', () => {
    const session = sanitizeSession({ version: 1, panes: [{ hash: H('a'), pages: [1] }, { hash: H('b'), pages: [1] }] });
    expect(filesToKeep([f('c', 9)], [session], 1)).toEqual(new Set([H('a'), H('b')]));
  });
});

describe('formatting', () => {
  it('formats sizes and ages', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3.5 * 1024 ** 2)).toBe('3.5 MB');
    expect(timeAgo(0, 30_000)).toBe('just now');
    expect(timeAgo(0, 5 * 60_000)).toBe('5 min ago');
    expect(timeAgo(0, 3 * 3600_000)).toBe('3 h ago');
    expect(timeAgo(0, 2 * 86400_000)).toBe('2 d ago');
  });
});
