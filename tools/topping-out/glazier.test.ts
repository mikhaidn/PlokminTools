import { describe, expect, it } from 'vitest';
import { HANG } from './fight.ts';
import { pad, Ring } from './fight-testing.ts';
import { MIRROR, moveOf, PANE, paneAt, SHOTS, TORCH } from './moves.ts';
import { REST, type FighterKind, type Kind, type Pad } from './rules.ts';
import { DEPTH, siteFor, SLAB } from './site.ts';

const { half } = siteFor(2).floors[SLAB]!;
const against = (foe: Kind = 'sandbag') => new Ring(['glazier', foe]);
const falling = { floor: null, act: 'air', jumps: 0 } as const;

describe('the shine', () => {
  it('hits at once, and knocks them up rather than away', () => {
    const r = against('rigger').put(0, { x: 0 }).put(1, { x: 8 }).hold(pad(0, -1, 'special'), 3);
    expect(r.foe.damage).toBe(6);
    r.hold(REST).until((q) => q.foe.freeze === 0 && q.foe.y > 0);
    expect(r.foe.ky).toBeGreaterThan(Math.abs(r.foe.kx) * 5);
  });

  it('goes out ahead, further than anybody reaches, and comes back', () => {
    const far = Array.from({ length: 30 }, (_, t) => paneAt(t));
    expect(Math.max(...far.map((x) => x ?? 0))).toBeCloseTo(PANE.far);
    expect([far[PANE.from], far[PANE.to]].map((x) => Math.round(x!))).toEqual([PANE.near, PANE.near]);
    const at = (x: number) => {
      const r = against('rigger').put(0, { x: 0 }).put(1, { x }).hold(pad(0, -1, 'special'), 2).hold(REST, 26);
      return r.foe.damage;
    };
    expect([at(32), at(48), at(-20)]).toEqual([6, 0, 0]);
  });

  it('hits each of them once, on the way out or back', () => {
    const r = new Ring(['glazier', 'sandbag', 'sandbag']).put(0, { x: 0 }).put(1, { x: 7 }).put(2, { x: 28 }).hold(pad(0, -1, 'special'), 2).hold(REST, 45);
    expect(r.s.fighters.map((f) => f.damage)).toEqual([0, 6, 6]);
  });

  it('can be jumped out of on the ground and in the air', () => {
    const r = against().put(0, { x: -50 }).hold(pad(0, -1, 'special'), 4).hold(pad(0, 0, 'jump'), 2);
    expect(r.me.act).toBe('squat');
    const up = against().put(0, { ...falling, x: -50, y: 40, jumps: 1 }).hold(pad(0, -1, 'special'), 4).hold(pad(0, 0, 'jump'), 2);
    expect(up.me).toMatchObject({ act: 'air', jumps: 0 });
    expect(up.me.vy).toBeGreaterThan(3);
  });

  it('sends a shot back at whoever fired it, near or at the end of its reach', () => {
    for (const x of [-34, -10]) {
      const r = new Ring(['glazier', 'rigger']).put(0, { x: -60 }).put(1, { x: 40, face: -1 }).hold(pad(0, 0, 'special'), 2, 1).hold(REST, 1, 1);
      r.until((q) => q.s.shots.length > 0);
      r.put(0, { x: x - 20 }).until((q) => q.s.shots[0]!.x < x + 12);
      r.hold(pad(0, -1, 'special'), 2).hold(REST);
      r.until((q) => q.s.shots[0]?.owner === 0, 20);
      expect(r.s.shots[0]!.vx).toBeCloseTo(SHOTS.rivet.speed * MIRROR.faster);
      r.until((q) => q.foe.damage > 0, 60);
      expect(r.me.damage).toBe(0);
    }
  });
});

describe('a pillar', () => {
  /** Shine, jump, down air, land with a shield, and again. `late` ticks go by before every shine, and `wait` between the jump and the down air. */
  function pillar(foe: Kind, damage: number, late: number, { wait = 5, bend = REST }: { wait?: number; bend?: Pad } = {}): number {
    const r = against(foe).put(0, { x: 0 }).put(1, { x: 6, damage });
    r.hold(bend, 1, 1);
    let best = 0;
    let idle = 0;
    let up = 0;
    for (let t = 0; t < 300; t++) {
      const { me } = r;
      const to = Math.max(-1, Math.min(1, (r.foe.x - me.x) / 6));
      let p = REST;
      if (me.act === 'stand' || me.act === 'walk') {
        up = 0;
        p = idle++ < late && best ? REST : pad(0, -1, 'special');
      } else if (me.act === 'move' && me.move === 'shine' && !me.freeze) p = pad(to, 0, 'jump');
      else if (me.act === 'squat') p = pad(to);
      else if (me.act === 'air') p = ++up >= wait ? pad(to, -1, 'hit') : pad(to);
      else if (me.move === 'airDown') {
        idle = 0;
        p = pad(to * 0.6, me.vy < 0 && t % 2 ? -1 : 0, ...(me.y < 9 && me.vy < 0 && t % 2 ? (['shield'] as const) : []));
      }
      r.hold(p);
      if (r.foe.combo.hits < best) break;
      best = r.foe.combo.hits;
    }
    return best;
  }

  it('goes on for a while on somebody fresh, also by somebody human', () => {
    expect(pillar('rigger', 0, 0)).toBeGreaterThanOrEqual(6);
    expect(pillar('rigger', 0, 3)).toBeGreaterThanOrEqual(4);
    expect(pillar('glazier', 0, 3)).toBeGreaterThanOrEqual(4);
  });
  it('asks for more when they push the stick away: too early, and they are gone', () => {
    expect(pillar('rigger', 0, 0, { wait: 7, bend: pad(1) })).toBeGreaterThanOrEqual(4);
    expect(pillar('rigger', 0, 0, { wait: 1, bend: pad(1) })).toBeLessThan(3);
  });
  it('is over once they have taken enough to land out of it', () => {
    expect(pillar('rigger', 0, 0)).toBeLessThan(10);
    expect(pillar('rigger', 80, 0)).toBeLessThanOrEqual(3);
  });
});

describe('getting around', () => {
  it('jumps higher than the Rigger, and is back on the ground sooner', () => {
    const jump = (kind: FighterKind) => {
      const r = new Ring([kind, 'sandbag']).put(0, { x: -39 + 22 }).hold(pad(0, 0, 'jump'), 10).hold(REST);
      let [top, ticks] = [0, 0];
      while (r.me.floor === null && ticks++ < 200) top = Math.max(top, r.step().me.y);
      return { top, ticks };
    };
    const [rigger, glazier] = [jump('rigger'), jump('glazier')];
    expect(glazier.top).toBeGreaterThan(rigger.top + 4);
    expect(glazier.ticks).toBeLessThan(rigger.ticks);
  });

  it('slips past somebody, and has hit them', () => {
    const r = against('rigger').put(0, { x: -30 }).put(1, { x: 5 }).hold(pad(0.5, 0, 'special'), 2).hold(REST, 30);
    expect(r.foe.damage).toBe(7);
    expect(r.me.x).toBeGreaterThan(20);
  });

  const torch = (x: number, y: number, aim: Pad) => {
    const r = against().put(1, { x: 0 }).put(0, { ...falling, x, y }).hold(pad(0, 1, 'special'), 2).hold(aim);
    for (let i = 0; i < 90 && r.me.act !== 'hang' && r.me.act !== 'helpless' && r.me.floor === null; i++) r.step();
    return r;
  };
  it('burns for a moment, and then flies any way the stick points', () => {
    for (const [ax, ay] of [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [0.7, -0.7]] as const) {
      const r = torch(0, 80, pad(ax, ay));
      const far = (TORCH.until - TORCH.at) * TORCH.speed * 0.8;
      if (ax) expect(Math.sign(r.me.x)).toBe(Math.sign(ax));
      if (ax) expect(Math.abs(r.me.x)).toBeGreaterThan(Math.abs(ax) * far * (ay < 0 ? 0.6 : 1));
      if (ay > 0) expect(r.me.y).toBeGreaterThan(80 + ay * far * 0.8);
    }
  });
  it('gets back to the edge with the torch, if it is aimed there', () => {
    for (const side of [1, -1]) {
      expect(torch(side * (half + 45), -45, pad(-side * 0.75, 0.65)).me.act).toBe('hang');
      expect(torch(side * (half + 45), -45, pad(side * 0.75, 0.65)).me.act).not.toBe('hang');
    }
  });
});

describe('a jump off the side of the slab', () => {
  const beside = (kind: FighterKind, side: number) => new Ring([kind, 'sandbag']).put(0, { ...falling, x: side * (half + 2), y: -26, vy: -1 }).hold(pad(-side), 2);
  it('is a push away from it, once in the air', () => {
    for (const side of [1, -1]) {
      const r = beside('glazier', side).hold(pad(side), 1);
      expect(r.me).toMatchObject({ walled: true, face: side });
      expect(r.me.vy).toBeGreaterThan(3);
      r.put(0, { x: side * (half + 2), y: -26, vy: -1 }).hold(pad(-side), 2).hold(pad(side));
      expect(r.me.vy).toBeLessThan(0);
    }
  });
  it('is also a jump, when there is none left in the air', () => {
    expect(beside('glazier', 1).hold(pad(0, 0, 'jump')).me.vy).toBeGreaterThan(3);
  });
  it('is not for the Rigger, or for somebody out of reach of it', () => {
    expect(beside('rigger', 1).hold(pad(1)).me.vy).toBeLessThan(0);
    expect(against().put(0, { ...falling, x: half + 9, y: -26, vy: -1 }).hold(pad(-0.3), 2).hold(pad(1)).me.vy).toBeLessThan(0);
    expect(against().put(0, { ...falling, x: half + 2, y: -DEPTH - 30, vy: -1 }).hold(pad(-1), 2).hold(pad(1)).me.vy).toBeLessThan(0);
  });
  it('comes back with the edge', () => {
    const r = beside('glazier', 1).hold(pad(1)).put(0, { x: half + 4, y: -4, vy: -1, cool: 0 }).hold(REST).until((q) => q.me.act === 'hang');
    expect(r.me).toMatchObject({ walled: false, y: -HANG.y });
  });
});

describe('choosing', () => {
  const kinds = (r: Ring) => r.s.fighters.map((f) => f.kind);
  it('Grab changes who you are until the fight begins, and is a grab after that', () => {
    const r = new Ring(['rigger', 'rigger']).step({ k: 'stop' }).step({ k: 'start', kinds: ['rigger', 'glazier'] });
    r.hold(pad(0, 0, 'grab'), 2).hold(pad(0, 0, 'grab'), 2, 1);
    expect(kinds(r)).toEqual(['glazier', 'rigger']);
    r.hold(REST).until((q) => q.s.phase === 'play');
    r.hold(pad(0, 0, 'grab'), 2);
    expect(kinds(r)).toEqual(['glazier', 'rigger']);
    expect(r.me.move).toBe('grab');
  });
  it('and again on the way back in, without letting go of the hook', () => {
    const r = new Ring(['rigger', 'rigger']).put(0, { x: 400 }).until((q) => q.me.act === 'ride' && q.me.t > 50);
    r.hold(pad(0, 0, 'grab'), 3).hold(REST, 3);
    expect(r.me).toMatchObject({ kind: 'glazier', act: 'ride' });
  });
  it('from a menu it works before the fight and against the Sandbag, not in the middle of one', () => {
    const change = { k: 'fighter', player: 0, kind: 'glazier' } as const;
    expect(kinds(new Ring(['rigger', 'rigger']).step(change))).toEqual(['rigger', 'rigger']);
    expect(kinds(new Ring().hold(pad(0, -1, 'special'), 3).step(change))).toEqual(['glazier', 'sandbag']);
    expect(kinds(new Ring().step({ ...change, player: 1 }))).toEqual(['rigger', 'sandbag']);
  });
  it('starting target test over keeps who you are', () => {
    expect(kinds(new Ring(['glazier', 'nobody']).step({ k: 'reset' }))).toEqual(['glazier', 'nobody']);
  });
});

it('everything the Glazier does hits where it is aimed', () => {
  for (const name of ['up', 'down', 'heavySide', 'airBack', 'airDown'] as const) {
    const [hit] = moveOf('glazier', name).hits;
    const air = name.startsWith('air');
    const r = against().put(0, { x: 0, y: air ? 30 : 0, floor: air ? null : SLAB, act: 'move', move: name, t: 0 }).put(1, { x: hit!.x, y: air ? 30 + hit!.y - 8 : 0, floor: air ? null : SLAB, act: air ? 'air' : 'stand' });
    for (let i = 0; i < 20; i++) r.step();
    expect(r.foe.damage, name).toBeGreaterThan(0);
  }
});
