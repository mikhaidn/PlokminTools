import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAMES } from '../tools/lobby/games.ts';
import { tools } from './tools.ts';

describe('tool registry', () => {
  it('has unique kebab-case slugs', () => {
    const slugs = tools.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('only puts tools within ones that exist', () => {
    for (const t of tools) if (t.within) expect(tools.some((o) => o.slug === t.within && !o.within), t.slug).toBe(true);
  });

  it('has nothing retired in the lobby', () => {
    const retired = tools.filter((t) => t.retired).map((t) => t.slug);
    expect(GAMES.filter((g) => retired.includes(g.slug))).toEqual([]);
  });

  it('has a page for every tool that is not planned', () => {
    for (const t of tools.filter((t) => t.status !== 'planned')) {
      expect(existsSync(resolve(import.meta.dirname, '..', 'tools', t.slug, 'index.html')), t.slug).toBe(true);
    }
  });
});
