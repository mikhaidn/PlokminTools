import { describe, expect, it } from 'vitest';
import { challenges, functionsIn, levels, skills } from './challenges.ts';
import { suites } from './checks/index.ts';
import { runSuite, type Load } from './sandbox/kit.ts';
import { ENV_NAMES, type Env } from './sandbox/world.ts';

/** The starting code as a player would run it. */
function load(code: string): Load {
  const names = functionsIn(code);
  const make = new Function(...ENV_NAMES, `"use strict"; ${code}; return { ${names.join(', ')} };`);
  return (env: Env) => make(...ENV_NAMES.map((n) => env[n]));
}

describe('challenges', () => {
  it('every one has its checks, and every check has its challenge', () => {
    expect(challenges.map((c) => c.id).sort()).toEqual(Object.keys(suites).sort());
    expect(new Set(challenges.map((c) => c.id)).size).toBe(challenges.length);
  });

  it('every level has one of each skill', () => {
    for (const { level } of levels) expect(challenges.filter((c) => c.level === level).map((c) => c.skill)).toEqual(Object.keys(skills));
  });

  it.each(challenges.map((c) => [c.id, c] as const))('%s: the starting code explains itself', (_, c) => {
    expect(c.start).toMatch(/^\/\/ ["\w]/); // first, what it is and why anyone needs it
    // Then what goes into each function, by type, and what comes out.
    for (const [, doc, name, args] of c.start.matchAll(/\/\*\*((?:(?!\*\/)[^])*)\*\/\n(?:async )?function (\w+)\((.*)\)/g)) {
      const named = args!.startsWith('{') ? ['\\w+'] : args!.split(', ').filter(Boolean);
      for (const a of named) expect(doc, `${name}: ${a}`).toMatch(new RegExp(`@param \\{.+\\} ${a}\\b`));
    }
    // Comments stay short enough to read beside the story.
    for (const line of c.start.split('\n').filter((l) => /^\s*(\/\/|\/?\*)/.test(l) && !l.includes('@param'))) expect(line.length, line).toBeLessThanOrEqual(72);
  });

  it.each(challenges.map((c) => [c.id, c] as const))('%s: the starting code runs, and leaves something to do', async (id, c) => {
    expect(functionsIn(c.start)).toEqual(expect.arrayContaining(suites[id]!.needs));
    expect(c.hints.length).toBeGreaterThanOrEqual(3);
    const results = await runSuite(suites[id]!, load(c.start));
    expect(results.some((r) => !r.ok)).toBe(true);
    // The code itself starts, and every failure explains itself.
    expect(results.length).toBeGreaterThan(1);
    for (const r of results.filter((x) => !x.ok)) expect(r.why, r.name).toMatch(/\w{3}/);
    // A bug to trace shows itself in some of the checks, and never in all of them.
    if (c.skill === 'Trace') expect(results.some((r) => r.ok)).toBe(true);
  }, 30_000);
});
