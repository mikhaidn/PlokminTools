import { describe, expect, it } from 'vitest';
import { challenges } from './challenges.ts';
import { closing, highlight, indent, newline, refill, type Edit } from './editor.ts';
import { inLanes } from './lanes.ts';

/** Applies an edit to text where | marks the cursor, and marks the new selection with | or [ ]. */
function type(marked: string, edit: (code: string, at: number, end: number) => Edit | undefined): string {
  const start = marked.indexOf('|');
  const end = marked.lastIndexOf('|') - (marked.lastIndexOf('|') > start ? 1 : 0);
  const code = marked.replaceAll('|', '');
  const e = edit(code, start, end);
  if (!e) return 'nothing';
  const next = code.slice(0, e.from) + e.text + code.slice(e.to);
  return next.slice(0, e.start) + (e.start === e.end ? '|' : `[${next.slice(e.start, e.end)}]`) + next.slice(e.end);
}

describe('editor', () => {
  it('Tab indents, and moves several lines at once', () => {
    expect(type('a|b', (c, s, e) => indent(c, s, e, false))).toBe('a  |b');
    expect(type('|a\n\nb|', (c, s, e) => indent(c, s, e, false))).toBe('  [a\n\n  b]');
    expect(type('  a|', (c, s, e) => indent(c, s, e, true))).toBe('a|');
    expect(type('|a|', (c, s, e) => indent(c, s, e, true))).toBe('[a]');
  });

  it('Enter keeps the indentation, and opens up brackets', () => {
    expect(type('  a|', newline)).toBe('  a\n  |');
    expect(type('if (x) {|', newline)).toBe('if (x) {\n  |');
    expect(type('  f({|})', newline)).toBe('  f({\n    |\n  })');
  });

  it('a closing bracket on an empty line goes one step back', () => {
    expect(type('{\n    |', (c, s, e) => closing(c, s, e, '}'))).toBe('{\n  }|');
    expect(type('{ a|', (c, s, e) => closing(c, s, e, '}'))).toBe('nothing');
  });

  it('colours code without changing it, and escapes it', () => {
    const code = "const a = 'x<y'; // no <b>\nreturn `n${1}` + of.new;";
    const html = highlight(code);
    expect(html).toContain('<span class="hl-word">const</span>');
    expect(html).toContain('<span class="hl-comment">// no &lt;b&gt;</span>');
    expect(html).not.toContain('<b>');
    expect(html).not.toMatch(/hl-word">new/);
    expect(html.replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')).toBe(`${code} `);
  });
});

describe('lanes', () => {
  const line = (who: string) => ({ at: 0, who, what: '', kind: 'do' as const });

  it('gives everyone a lane, in order of appearance', () => {
    const { lanes, rows } = inLanes(['ana', 'bo', 'ana'].map(line));
    expect(lanes).toEqual(['ana', 'bo']);
    expect(rows.map((r) => r.lane)).toEqual([0, 1, 0]);
  });

  it('lets numbered ones share a lane when there are too many', () => {
    const { lanes } = inLanes(['pool', ...Array.from({ length: 20 }, (_, i) => `job ${i}`)].map(line));
    expect(lanes).toEqual(['pool', 'job']);
  });
});

describe('refill', () => {
  it('fills comments to the width, and keeps paragraphs, tags and code apart', () => {
    const code = `// One two three four five six
// seven.
//
// Eight.
/**
 * @param {Db} db  The database, shared
 *   by all
 * @returns {void}
 */
function f(db) {
  // Nine ten eleven twelve.
  return 'a line of code that stays as long as it was';
}`;
    expect(refill(code, 20)).toBe(`// One two three
// four five six
// seven.
//
// Eight.
/**
 * @param {Db} db
 *   The database,
 *   shared by all
 * @returns {void}
 */
function f(db) {
  // Nine ten eleven
  // twelve.
  return 'a line of code that stays as long as it was';
}`);
  });

  it.each(challenges.map((c) => [c.id, c.start] as const))('%s: changes no word and no line of code', (_, start) => {
    const words = (code: string) => code.replace(/^\s*(\/\/|\*) /gm, '').split(/\s+/).join(' ');
    const rest = (code: string) => code.split('\n').filter((l) => !/^\s*(\/\/|\*) /.test(l));
    const narrow = refill(start, 36);
    expect(words(narrow)).toBe(words(start));
    expect(rest(narrow)).toEqual(rest(start));
  });
});
