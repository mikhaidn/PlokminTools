import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groupOf, parseTokens } from './tokens-parse.ts';

describe('parseTokens', () => {
  it('reads the first :root block, skipping comments', () => {
    const css = `/* --nope: 1px; */\n:root {\n  --space-1: 4px;\n  /* c */ --accent: #fff;\n  --shadow-sm: 0 1px\n    2px red;\n}\n:root[x] {\n  --accent: #000;\n}`;
    expect(parseTokens(css)).toEqual([
      { name: 'space-1', value: '4px', group: 'space' },
      { name: 'accent', value: '#fff', group: 'color' },
      { name: 'shadow-sm', value: '0 1px 2px red', group: 'shadow' },
    ]);
  });

  it('finds every group in the real tokens.css', () => {
    const tokens = parseTokens(readFileSync(resolve(import.meta.dirname, 'tokens.css'), 'utf8'));
    const groups = new Set(tokens.map((t) => t.group));
    for (const g of ['color', 'space', 'text', 'radius', 'shadow', 'font', 'motion']) expect(groups, g).toContain(g);
    expect(tokens.find((t) => t.name === 'accent')?.group).toBe('color');
  });
});

describe('groupOf', () => {
  it('classifies non-color tokens', () => {
    expect(groupOf('focus-ring')).toBe('other');
    expect(groupOf('leading')).toBe('other');
    expect(groupOf('ease')).toBe('motion');
    expect(groupOf('text-sm', '0.8125rem')).toBe('text');
    expect(groupOf('text-muted', '#5f5f6b')).toBe('color');
    expect(groupOf('text', '#18181b')).toBe('color');
  });
});
