import { describe, expect, it } from 'vitest';
import type { Session } from './session.ts';
import { cleanName, describeSession, findView, pushHistory, putView, removeView, sanitizeHistory, sanitizeViews, type NamedSession } from './views.ts';

const H = (c: string) => c.repeat(64);
const session = (...panes: [string, number[], number?][]): Session => ({
  version: 1,
  panes: panes.map(([c, pages, page]) => ({ hash: H(c), pages, zoom: 1, pageCols: 1, page: page ?? pages[0]!, offset: 0 })),
  activePane: 0,
  gridCols: 0,
  savedAt: 0,
});
const view = (name: string, s = session(['a', [1]])): NamedSession => ({ ...s, name });

describe('cleanName', () => {
  it('trims and collapses spaces', () => {
    expect(cleanName('  Chapter   3 ')).toBe('Chapter 3');
  });
  it('rejects empty and overlong names', () => {
    expect(() => cleanName('  ')).toThrow(/name/);
    expect(() => cleanName('x'.repeat(61))).toThrow(/60/);
  });
});

describe('putView / removeView', () => {
  it('adds newest first and replaces a view with the same name in any case', () => {
    let views = putView([], session(['a', [1]]), 'Ch 1', 1);
    views = putView(views, session(['b', [2]]), 'Ch 2', 2);
    views = putView(views, session(['c', [3]]), 'ch 1', 3);
    expect(views.map((v) => [v.name, v.savedAt, v.panes[0]!.hash])).toEqual([
      ['ch 1', 3, H('c')],
      ['Ch 2', 2, H('b')],
    ]);
    expect(removeView(views, 'CH 2').map((v) => v.name)).toEqual(['ch 1']);
  });
});

describe('findView', () => {
  const views = [view('Chapter 3'), view('Chapter 1'), view('Homework 2')];

  it('prefers exact, then prefix, then substring matches', () => {
    expect(findView(views, 'chapter 1').name).toBe('Chapter 1');
    expect(findView(views, 'chap').name).toBe('Chapter 3');
    expect(findView(views, 'work').name).toBe('Homework 2');
  });

  it('explains what exists when nothing matches', () => {
    expect(() => findView(views, 'zzz')).toThrow('No view matches "zzz". Views: Chapter 3, Chapter 1, Homework 2');
    expect(() => findView([], 'x')).toThrow(/save-view/);
  });
});

describe('pushHistory', () => {
  it('keeps the latest sessions, newest first, up to the limit', () => {
    let h: Session[] = [];
    for (const c of 'abcdef') h = pushHistory(h, session([c, [1]]), 5);
    expect(h.map((s) => s.panes[0]!.hash[0])).toEqual(['f', 'e', 'd', 'c', 'b']);
  });

  it('skips empty sessions and collapses repeats of the same layout', () => {
    let h = pushHistory([], session(['a', [1, 2]], ['b', [3]]));
    h = pushHistory(h, session());
    h = pushHistory(h, session(['a', [1, 2], 2], ['b', [3]]));
    expect(h).toHaveLength(1);
    expect(h[0]!.panes[0]!.page).toBe(2);
  });

  it('drops the view name', () => {
    expect(pushHistory([], view('Ch 1'))[0]).not.toHaveProperty('name');
  });
});

describe('describeSession', () => {
  const names = new Map([
    [H('a'), { name: 'report.pdf', numPages: 12 }],
    [H('b'), { name: 'notes.pdf', numPages: 3 }],
    [H('c'), { name: 'extra.pdf', numPages: 3 }],
  ]);

  it('names the file, pages and position of a single pane', () => {
    expect(describeSession(session(['a', [...Array(12)].map((_, i) => i + 1), 5]), names)).toBe('report.pdf · p. 5');
    expect(describeSession(session(['a', [1, 2, 3], 2]), names)).toBe('report.pdf (Pages 1–3) · p. 2');
  });

  it('summarises several panes', () => {
    expect(describeSession(session(['a', [1]], ['b', [1]]), names)).toBe('report.pdf, notes.pdf · 2 panes');
    expect(describeSession(session(['a', [1]], ['b', [1]], ['c', [1]], ['a', [2]]), names)).toBe('report.pdf, notes.pdf +1 · 4 panes');
    expect(describeSession(session(['z', [1]]), names)).toBe('missing file · p. 1');
  });
});

describe('sanitizing stored lists', () => {
  it('drops entries without a valid session or name, and duplicate names', () => {
    const raw = [view('A'), { ...view('B'), version: 9 }, { ...session(['a', [1]]) }, view('a'), 'junk'];
    expect(sanitizeViews(raw).map((v) => v.name)).toEqual(['A']);
    expect(sanitizeViews(null)).toEqual([]);
  });

  it('drops empty history entries', () => {
    expect(sanitizeHistory([session(), session(['a', [1]])])).toHaveLength(1);
  });
});
