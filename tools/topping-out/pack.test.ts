import { expect, it } from 'vitest';
import { Cast } from '../../src/motion/cast.ts';
import { dice, seated } from '../../src/motion/com-testing.ts';
import { Mirror } from '../../src/motion/mirror.ts';
import { MOST_GAME_DATA } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { comRigger } from './com.ts';
import { initialFight, stepFight, type Fight } from './fight.ts';
import { packFight, readFight, readInput } from './pack.ts';
import { MS_PER_TICK, REST, type Input } from './rules.ts';
import { STAGE_IDS, type StageId } from './site.ts';
import { readFromPhone } from './wire.ts';

const packed = (s: Fight) => JSON.parse(JSON.stringify(packFight(s))) as Record<string, unknown>;

/** A fight between computers, with everything they do handed to `add` before `step`. */
function play(n: number, stage: StageId, ticks: number, now: () => Fight, add: (input: Input) => void, step: () => void): void {
  add({ k: 'start', kinds: Array.from({ length: n }, (_, p) => (p % 2 ? 'glazier' : 'rigger')), stage });
  const hands = Array.from({ length: n }, (_, player) =>
    seated(comRigger(() => ({ fight: now(), playerOf: (seat) => seat }), dice(7 + player)), player, 'hard', {
      tell: (data) => {
        const msg = readFromPhone(data);
        if (msg?.k === 'pad') add({ k: 'pad', player, pad: msg.pad, hand: 0 });
      },
    }),
  );
  for (let tick = 0; tick < ticks; tick++) {
    for (const think of hands) think(tick * MS_PER_TICK);
    step();
  }
}

it('a fight arrives as it was, and goes on the same way', () => {
  let longest = 0;
  for (const stage of STAGE_IDS) {
    let s = initialFight();
    let inputs: Input[] = [];
    const acts = new Set<string>();
    play(8, stage, 2400, () => s, (input) => inputs.push(input), () => {
      const next = stepFight(s, inputs);
      if (s.tick % 5 === 0) {
        const text = packed(s);
        longest = Math.max(longest, JSON.stringify(text).length);
        const there = readFight(text);
        expect(there && packed(stepFight(there, inputs.map((i) => readInput(JSON.parse(JSON.stringify(i)))!)))).toEqual(packed(next));
        for (const f of s.fighters) acts.add(f.act);
      }
      inputs = [];
      s = next;
    });
    expect(acts.size).toBeGreaterThan(15);
  }
  expect(longest).toBeLessThan(MOST_GAME_DATA / 2);
});

it('target test too', () => {
  const s = stepFight(initialFight(), [{ k: 'start', kinds: ['rigger', 'nobody'] }]);
  expect(readFight(packed(s))).toEqual({ ...s, events: [] });
});

it('nonsense is nothing', () => {
  const good = packed(stepFight(initialFight(), [{ k: 'start', kinds: ['rigger', 'rigger'] }]));
  const [f, other] = good.fighters as object[];
  expect(readFight(good)).not.toBeNull();
  for (const more of [{ phase: 'x' }, { site: ['moon', 0] }, { site: ['slab', 3] }, { tick: -1 }, { winner: 2 }, { fighters: [f] }, { shots: [{ owner: 0 }] }, { shots: [{ kind: 'pea', owner: 0, x: 0, y: 0, vx: 1, life: 1 }] }, { run: {} }, { said: { a: 'b' } }]) expect(readFight({ ...good, ...more }), JSON.stringify(more)).toBeNull();
  for (const more of [{ act: 'fly' }, { act: 'move', move: null }, { move: 'toString' }, { x: null }, { floor: 40 }, { partner: 7 }, { pad: { x: 3 } }, { hands: [] }, { since: [1] }, { launch: {} }, { kind: 'dog' }, { fast: 1 }]) expect(readFight({ ...good, fighters: [{ ...f, ...more }, other] }), JSON.stringify(more)).toBeNull();
  for (const data of [null, 3, [], {}]) expect(readFight(data)).toBeNull();
  for (const input of [null, {}, { k: 'start', kinds: ['rigger'] }, { k: 'start', kinds: ['rigger', 'cat'] }, { k: 'stage', stage: 'moon' }, { k: 'fighter', player: 0, kind: 'sandbag' }, { k: 'fighter', player: 9, kind: 'glazier' }, { k: 'pad', player: 9, pad: REST }, { k: 'pad', player: 0, pad: { ...REST, x: 2 } }, { k: 'pad', player: 0, pad: REST, hand: 4 }]) expect(readInput(input)).toBeNull();
  for (const input of [{ k: 'stop' }, { k: 'reset' }, { k: 'stage', stage: 'span' }, { k: 'fighter', player: 1, kind: 'glazier' }, { k: 'start', kinds: ['rigger', 'sandbag'], stage: 'lifts', stocks: 1 }]) expect(readInput(input)).toEqual(input);
});

it('a phone whose sines come out a little different stays in the same fight', () => {
  const LATE = 8;
  const sim = new Rollback<Fight, Input>(initialFight(), stepFight, 30);
  const mail: { due: number; text: string }[] = [];
  let tick = 0;
  let seq = 0;
  const cast = new Cast(sim, packFight, (_, data) => mail.push({ due: tick + LATE, text: JSON.stringify(data) }));
  const wobble = (s: Fight, inputs: readonly Input[]): Fight => {
    const next = stepFight(s, inputs);
    return { ...next, fighters: next.fighters.map((f) => (f.floor === null ? { ...f, x: f.x + 1e-12 } : f)) };
  };
  const mirror = new Mirror<Fight, Input>(wobble, { state: readFight, input: readInput }, MS_PER_TICK);
  cast.greet(0);
  const step = () => {
    while (mail[0] && mail[0].due <= tick) expect(mirror.hear(JSON.parse(mail.shift()!.text), tick * MS_PER_TICK)).toBe(true);
    sim.advance();
    const time = (tick + 0.5) * MS_PER_TICK;
    cast.frame([0], { now: time, origin: 0 });
    mirror.goTo(time, time);
    tick++;
  };
  play(2, 'slab', 3000, () => sim.state, (data) => cast.add({ tick: sim.tick, source: 'screen', seq: seq++, data }), step);
  expect(Math.max(...sim.state.fighters.map((f) => f.damage + 100 * (3 - f.stocks)))).toBeGreaterThan(30);
  // Nobody does anything any more, so in a moment both have heard everything.
  for (let n = 0; n < 200; n++) step();
  sim.state.fighters.forEach((f, p) => {
    expect(mirror.state.fighters[p]).toMatchObject({ act: f.act, stocks: f.stocks, damage: f.damage });
    expect(Math.abs(mirror.state.fighters[p]!.x - f.x)).toBeLessThan(1e-6);
  });
});
