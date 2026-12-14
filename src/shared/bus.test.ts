import { describe, expect, it } from 'vitest';
import { Bus, type ChannelLike, type ReadingContext } from './bus.ts';
import { CommandRegistry } from './commands.ts';

/** In-memory BroadcastChannel: delivers to every other member, asynchronously. */
function network() {
  const members: ChannelLike[] = [];
  return () => {
    const ch: ChannelLike = {
      onmessage: null,
      postMessage: (msg) => {
        const data = structuredClone(msg);
        for (const m of members) if (m !== ch) queueMicrotask(() => m.onmessage?.({ data }));
      },
      close: () => void members.splice(members.indexOf(ch), 1),
    };
    members.push(ch);
    return ch;
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const ctx: ReadingContext = { file: 'f'.repeat(64), name: 'book.pdf', page: 12, pages: 40, pane: 1 };

describe('Bus', () => {
  it('learns about windows that were open before it, and ones that leave', async () => {
    const join = network();
    let t = 100;
    const viewer = new Bus({ app: 'pdf-viewer', id: 'v1' }, join(), () => t);
    viewer.focus();
    const notes = new Bus({ app: 'notes', id: 'n1' }, join(), () => ++t);
    await tick();
    expect(notes.last('pdf-viewer')?.ref.id).toBe('v1');
    expect(viewer.windows('notes').map((p) => p.ref.id)).toEqual(['n1']);
    viewer.close();
    await tick();
    expect(notes.last('pdf-viewer')).toBeUndefined();
  });

  it('picks the viewer focused most recently', async () => {
    const join = network();
    let t = 0;
    const clock = () => ++t;
    const notes = new Bus({ app: 'notes', id: 'n' }, join(), clock);
    const a = new Bus({ app: 'pdf-viewer', id: 'a' }, join(), clock);
    const b = new Bus({ app: 'pdf-viewer', id: 'b' }, join(), clock);
    a.focus();
    b.focus();
    await tick();
    expect(notes.last('pdf-viewer')?.ref.id).toBe('b');
    a.focus();
    await tick();
    expect(notes.last('pdf-viewer')?.ref.id).toBe('a');
  });

  it('shares reading context and tells listeners', async () => {
    const join = network();
    const notes = new Bus({ app: 'notes', id: 'n' }, join());
    const viewer = new Bus({ app: 'pdf-viewer', id: 'v' }, join());
    let calls = 0;
    notes.onChange(() => calls++);
    viewer.setContext(ctx);
    await tick();
    expect(notes.peers.get('v')?.context).toEqual(ctx);
    expect(calls).toBeGreaterThan(0);
  });

  it('runs a command in the last viewer as a remote caller and returns the result', async () => {
    const join = network();
    const viewer = new Bus({ app: 'pdf-viewer', id: 'v' }, join());
    const seen: string[] = [];
    viewer.serve(
      new CommandRegistry().register(
        { id: 'goto', title: 'Go', args: '<n>', run: (a, c) => void seen.push(`${a}:${c.source}`) },
        { id: 'open', title: 'Open', gesture: true, run: () => void seen.push('open') },
        { id: 'count', title: 'Count', run: () => 'Three pages' },
      ),
    );
    const notes = new Bus({ app: 'notes', id: 'n' }, join());
    viewer.focus();
    await tick();
    expect(await notes.run('pdf-viewer', 'goto 3')).toEqual({ ok: true });
    expect(await notes.run('pdf-viewer', 'count')).toEqual({ ok: true, message: 'Three pages' });
    expect((await notes.run('pdf-viewer', 'open')).ok).toBe(false); // needs a gesture in its own window
    expect(seen).toEqual(['3:remote']);
  });

  it('explains when no viewer is open or it never answers', async () => {
    const join = network();
    const notes = new Bus({ app: 'notes', id: 'n' }, join());
    expect(await notes.run('pdf-viewer', 'goto 3')).toEqual({ ok: false, message: 'No PDF viewer open' });
    new Bus({ app: 'pdf-viewer', id: 'mute' }, join()); // never serves… but does answer, so silence it:
    await tick();
    const silent = { postMessage: () => {}, onmessage: null } satisfies ChannelLike;
    const lonely = new Bus({ app: 'notes', id: 'l' }, silent);
    lonely.peers.set('ghost', { ref: { app: 'pdf-viewer', id: 'ghost' }, focusedAt: 1, context: null });
    expect(await lonely.run('pdf-viewer', 'goto 1', 10)).toEqual({ ok: false, message: 'The other window didn’t answer' });
  });

  it('answers commands with an error when the window serves none', async () => {
    const join = network();
    new Bus({ app: 'pdf-viewer', id: 'v' }, join());
    const notes = new Bus({ app: 'notes', id: 'n' }, join());
    await tick();
    expect(await notes.run('v', 'goto 1')).toEqual({ ok: false, message: 'This window takes no commands' });
  });
});
