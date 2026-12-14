import { describe, expect, it, vi } from 'vitest';
import { CommandRegistry, parseInvocation, withTarget } from './commands.ts';

describe('parseInvocation', () => {
  it('splits name and args, lowercases the name, tolerates prompts', () => {
    expect(parseInvocation('  Set-Col   3 ')).toEqual({ name: 'set-col', args: '3' });
    expect(parseInvocation('> pop 1-3, 7')).toEqual({ name: 'pop', args: '1-3, 7' });
    expect(parseInvocation(':zoom in')).toEqual({ name: 'zoom', args: 'in' });
    expect(parseInvocation('   ')).toEqual({ name: '', args: '' });
  });

  it('reads an @target prefix', () => {
    expect(parseInvocation('@2 zoom fit')).toEqual({ name: 'zoom', args: 'fit', target: '2' });
    expect(parseInvocation('> @Popout  goto 3')).toEqual({ name: 'goto', args: '3', target: 'popout' });
    expect(parseInvocation('@3')).toEqual({ name: '', args: '', target: '3' });
  });
});

describe('withTarget', () => {
  it('maps a number to a pane and refuses anything else', () => {
    expect(withTarget({ source: 'palette' }, undefined)).toEqual({ source: 'palette' });
    expect(withTarget({ source: 'palette' }, '2')).toEqual({ source: 'palette', pane: 2 });
    expect(() => withTarget({ source: 'palette' }, 'popout')).toThrow('Unknown target "@popout"');
    expect(() => withTarget({ source: 'palette' }, '0')).toThrow(/Unknown target/);
  });
});

function registry() {
  const ran: string[] = [];
  const r = new CommandRegistry().register(
    { id: 'set-col', title: 'Set pane columns', aliases: ['cols'], args: '<n>', run: (a) => void ran.push(`set-col:${a}`) },
    { id: 'pop', title: 'Open selection in new pane', args: '[range]', argsOptional: true, run: (a) => void ran.push(`pop:${a}`) },
    { id: 'zoom', title: 'Zoom active pane', args: '<in|out>', run: () => { throw new Error('Bad zoom'); } },
    { id: 'close', title: 'Close pane', enabled: () => false, run: () => void ran.push('close') },
    { id: 'columns-help', title: 'Explain columns', run: () => 'Columns are panes per row' },
  );
  return { r, ran };
}

describe('CommandRegistry', () => {
  it('runs by id or alias with args', async () => {
    const { r, ran } = registry();
    expect(await r.run('set-col 3')).toEqual({ ok: true });
    expect(await r.run('cols auto')).toEqual({ ok: true });
    expect(ran).toEqual(['set-col:3', 'set-col:auto']);
  });

  it('reports usage, unknown, disabled and thrown errors without throwing', async () => {
    const { r } = registry();
    expect(await r.run('set-col')).toEqual({ ok: false, message: 'Usage: set-col <n>' });
    expect(await r.run('nope')).toMatchObject({ ok: false, message: 'Unknown command "nope"' });
    expect(await r.run('close')).toMatchObject({ ok: false });
    expect(await r.run('zoom in')).toEqual({ ok: false, message: 'Bad zoom' });
  });

  it('allows optional args and passes through confirmation messages', async () => {
    const { r, ran } = registry();
    expect((await r.run('pop')).ok).toBe(true);
    expect(ran).toEqual(['pop:']);
    expect(await r.run('columns-help')).toEqual({ ok: true, message: 'Columns are panes per row' });
  });

  it('ranks exact > prefix > title word > substring, hides disabled', () => {
    const { r } = registry();
    expect(r.search('cols 4').map((c) => c.id)[0]).toBe('set-col');
    expect(r.search('col').map((c) => c.id)).toEqual(['set-col', 'columns-help']); // tie → registration order
    expect(r.search('pane').map((c) => c.id)).toEqual(['set-col', 'pop', 'zoom']);
    expect(r.search('').map((c) => c.id)).not.toContain('close');
  });

  it('passes the context to run and enabled', async () => {
    const seen: unknown[] = [];
    const r = new CommandRegistry().register({ id: 'zoom', title: 'Zoom', enabled: (ctx) => ctx.pane !== 9, run: (_a, ctx) => void seen.push(ctx) });
    await r.run('zoom', { source: 'notes', pane: 2 });
    expect(seen).toEqual([{ source: 'notes', pane: 2 }]);
    expect((await r.run('zoom', { source: 'palette', pane: 9 })).ok).toBe(false);
    expect(r.all({ source: 'palette', pane: 9 })).toEqual([]);
  });

  it('runs @N against pane N', async () => {
    const seen: unknown[] = [];
    const r = new CommandRegistry().register({ id: 'zoom', title: 'Zoom', args: '<z>', run: (a, ctx) => void seen.push([a, ctx.pane]) });
    expect(await r.run('@2 zoom fit')).toEqual({ ok: true });
    expect(seen).toEqual([['fit', 2]]);
    expect(await r.run('@x zoom fit')).toMatchObject({ ok: false, message: expect.stringMatching(/Unknown target/) });
  });

  it('refuses gesture-only commands from remote and link callers', async () => {
    const ran: string[] = [];
    const r = new CommandRegistry().register({ id: 'open', title: 'Open', gesture: true, run: (_a, ctx) => void ran.push(ctx.source) });
    expect(await r.run('open', { source: 'remote' })).toEqual({ ok: false, message: '"open" needs a click or key press in its own window' });
    expect((await r.run('open', { source: 'link' })).ok).toBe(false);
    expect((await r.run('open', { source: 'key' })).ok).toBe(true);
    expect(ran).toEqual(['key']);
  });

  it('rejects duplicate names', () => {
    const { r } = registry();
    expect(() => r.register({ id: 'cols', title: 'x', run: vi.fn() })).toThrow(/already registered/);
  });
});
