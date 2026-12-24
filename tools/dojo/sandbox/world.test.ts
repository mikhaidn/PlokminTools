import { describe, expect, it } from 'vitest';
import { Endless, Process, Stuck, World, same, show } from './world.ts';

const texts = (w: World) => w.lines.map((l) => `${l.at} ${l.who}: ${l.what}`);

/** Two people who each make three calls. */
async function chatter(seed: number): Promise<string[]> {
  const w = new World(seed);
  const say = async (name: string) => {
    const p = new Process(w, name);
    for (let i = 1; i <= 3; i++) await p.call<void>(`call ${i}`, (done) => done());
  };
  await w.play(Promise.all([say('ana'), say('bo')]));
  return texts(w);
}

describe('world', () => {
  it('jumps the clock instead of waiting', async () => {
    const w = new World();
    const { sleep, now } = new Process(w, 'x').env();
    const began = performance.now();
    await w.play(sleep(3_600_000));
    expect(now()).toBe(3_600_000);
    expect(performance.now() - began).toBeLessThan(500);
  });

  it('replays the same order for the same seed, and finds others for other seeds', async () => {
    expect(await chatter(3)).toEqual(await chatter(3));
    const orders = new Set((await Promise.all([1, 2, 3, 4, 5, 6].map(chatter))).map((o) => o.join()));
    expect(orders.size).toBeGreaterThan(3);
  });

  it('notices at once when nothing is left to happen', async () => {
    const w = new World();
    w.explain.push(() => 'Ana waits for Bo.');
    await expect(w.play(new Promise(() => {}))).rejects.toThrow(Stuck);
    await expect(w.play(new Promise(() => {}))).rejects.toThrow('Ana waits for Bo.');
  });

  it('gives up on something that never ends', async () => {
    const w = new World();
    const { sleep } = new Process(w, 'x').env();
    const forever = async () => {
      for (;;) await sleep(1);
    };
    await expect(w.play(forever())).rejects.toThrow(Endless);
  }, 20_000);

  it('idle() resolves when nothing more is planned', async () => {
    const w = new World();
    const { setTimeout } = new Process(w, 'x').env();
    let rang = 0;
    setTimeout(() => rang++, 40);
    setTimeout(() => rang++, 90);
    await w.play(w.idle());
    expect([rang, w.time]).toEqual([2, 90]);
  });

  it('runs and stops timers on its own clock', async () => {
    const w = new World();
    const env = new Process(w, 'x').env();
    let ticks = 0;
    const id = env.setInterval(() => {
      if (++ticks === 3) env.clearInterval(id);
    }, 10);
    const never = env.setTimeout(() => (ticks = 99), 25);
    env.clearTimeout(never);
    await w.play(w.idle());
    expect([ticks, w.time]).toEqual([3, 30]);
  });
});

describe('a process', () => {
  it('dies right after the call it was told to: it happened, and nobody heard', async () => {
    const w = new World();
    const p = new Process(w, 'server');
    p.dieAfter = 2;
    const did: string[] = [];
    let heard = 0;
    const work = async () => {
      for (const x of ['a', 'b', 'c']) {
        await p.call<void>(`do ${x}`, (done) => {
          did.push(x);
          done();
        });
        heard++;
      }
    };
    const died = new Promise<void>((r) => p.onDeath.push(r));
    void work();
    await w.play(died);
    await w.play(w.idle());
    expect(did).toEqual(['a', 'b']);
    expect(heard).toBe(1);
    expect(w.lines.at(-1)).toMatchObject({ who: 'server', kind: 'die' });
  });

  it('puts console.log in the trace', async () => {
    const w = new World();
    new Process(w, 'x').env().console.log('left', { seats: 2 });
    expect(w.lines).toEqual([{ at: 0, who: 'console', what: 'left { seats: 2 }', kind: 'log' }]);
  });
});

describe('small helpers', () => {
  it('compares contents', () => {
    expect(same([1, { a: [2] }], [1, { a: [2] }])).toBe(true);
    expect(same([1, 2], [1])).toBe(false);
    expect(same({}, [])).toBe(false);
    expect(same({ a: undefined }, { b: undefined })).toBe(false);
  });

  it('shows values as short text', () => {
    expect(show({ left: 2, who: 'ana', list: [1, null] })).toBe("{ left: 2, who: 'ana', list: [1, null] }");
    expect(show(new Error('no'))).toBe('Error: no');
    expect(show(Array.from({ length: 15 }, (_, i) => i))).toContain('3 more');
  });
});
