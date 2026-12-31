import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { GAMES } from '../lobby/games.ts';
import { bend, BUILDS, HANG, initialFight, knockback, SHIELD, stepFight, type Fight } from './fight.ts';
import { MOVES } from './moves.ts';
import { bit, REST, STOCKS, type Input, type Kind, type Pad, type Player } from './rules.ts';
import { pad, Ring } from './fight-testing.ts';
import { heightOf, over, siteFor, SLAB, STAGE_IDS, topOf, type StageId } from './site.ts';
import { CHOICES, choiceName, stageFor } from './stages.ts';
import { lasted } from './text.ts';

const { floors: FLOORS, edge: EDGE } = siteFor(2);

const riggers = (count: number) => Array.from({ length: count }, (): Kind => 'rigger');
describe('a direction and a hit at once', () => {
  const swing = (...steps: [Pad, number][]) => steps.reduce((r, [p, ticks]) => r.hold(p, ticks), new Ring()).me.move;
  it('is a heavy hit, whichever comes first', () => {
    expect(swing([pad(1, 0, 'hit'), 2])).toBe('heavySide');
    expect(swing([pad(1), 3], [pad(1, 0, 'hit'), 2])).toBe('heavySide');
    expect(swing([pad(0, 0, 'hit'), 2], [pad(1, 0, 'hit'), 3])).toBe('heavySide');
    expect(swing([pad(0, 1, 'hit'), 2])).toBe('heavyUp');
    expect(swing([pad(0, -1, 'hit'), 2])).toBe('heavyDown');
  });
  it('is a lighter one when the stick was there already, or only leans', () => {
    expect(swing([pad(0, 1), 12], [pad(0, 1, 'hit'), 2])).toBe('up');
    expect(swing([pad(0.5), 12], [pad(0.5, 0, 'hit'), 2])).toBe('side');
    expect(swing([pad(1), 10], [pad(1, 0, 'hit'), 2])).toBe('dashing');
  });
  it('is a lighter one when the button itself was swiped', () => {
    const r = new Ring().step({ k: 'pad', player: 0, hand: 1, pad: { ...REST, cx: 1, b: bit('hit') } }).step().step();
    expect(r.me.move).toBe('side');
  });
  it('winds up for as long as Hit is held', () => {
    const r = new Ring().hold(pad(1, 0, 'hit'), 40);
    expect(r.me).toMatchObject({ move: 'heavySide', t: MOVES.heavySide.windUp! - 1, charge: 31 });
    expect(r.hold(REST, 3).me.t).toBeGreaterThan(MOVES.heavySide.windUp!);
  });
});

describe('the winch and the edge', () => {
  const half = FLOORS[SLAB]!.half;
  const fly = (x: number, y: number, p = pad(0, 1)) => {
    const r = new Ring().put(1, { x: 0 }).put(0, { x, y, floor: null, act: 'air', jumps: 0 }).hold(pad(0, 1, 'special'), 2).hold(p);
    for (let i = 0; i < 60 && r.me.act !== 'hang' && r.me.act !== 'helpless'; i++) r.step();
    return r.me.act;
  };
  it('takes hold of it from as far away as it flies, wherever it is aimed', () => {
    for (const side of [1, -1])
      for (const aim of [pad(0, 1), pad(1, 0.3), pad(-1, 0.3)])
        for (const [x, y] of [[half + 55, 6], [half + 30, -45], [half + 6, -55], [half - 30, -40]] as const) expect(fly(side * x, y, aim), `${side * x} ${y} ${aim.x}`).toBe('hang');
  });
  it('does not from further away, from above the slab, or with down held', () => {
    expect(fly(half + 100, 0, pad(1, 0.3))).not.toBe('hang');
    expect(fly(half - 10, 12)).not.toBe('hang');
    expect(fly(half + 28, 0, pad(0.4, -0.9))).not.toBe('hang');
  });
});

describe('getting around', () => {
  it('dashes on a flick, runs on, and stops by itself', () => {
    const r = new Ring().hold(pad(1), 5);
    expect(r.me.act).toBe('dash');
    r.hold(pad(1), 15);
    expect(r.me.act).toBe('run');
    r.hold(REST, 40);
    expect(r.me.act).toBe('stand');
    expect(r.me.vx).toBe(0);
  });

  it('walks when the stick goes over slowly', () => {
    const r = new Ring().hold(pad(0.4), 10);
    expect(r.me.act).toBe('walk');
    expect(r.me.vx).toBeLessThan(0.6);
  });

  /** The stick goes over to `to` in this many ticks, and stays. */
  const over = (r: Ring, to: number, ticks: number, stay = 40) => {
    for (let i = 1; i <= ticks; i++) r.hold(pad((to * i) / ticks));
    return r.hold(pad(to), stay);
  };
  it('never runs without a smash, however far the stick is and for however long', () => {
    for (const ticks of [6, 10, 30]) {
      const r = over(new Ring().put(0, { x: -60 }).put(1, { x: 66 }), 1, ticks);
      expect(r.me.act, `${ticks}`).toBe('walk');
      expect(r.me.vx).toBeCloseTo(BUILDS.rigger.walk);
    }
    expect(over(new Ring().put(0, { x: -60 }).put(1, { x: 66 }), 1, 2, 5).me.act).toBe('dash');
  });

  it('doesn’t run out of a walk until the stick has been back in the middle', () => {
    const r = new Ring().put(0, { x: -60 }).put(1, { x: 66 }).hold(pad(0.5), 12).hold(pad(1), 20);
    expect(r.me.act).toBe('walk');
    expect(r.hold(REST).hold(pad(1), 2).me.act).toBe('dash');
    // On glass, the middle and the smash come in the same tick.
    const thumb = new Ring().hold(pad(0.5), 12).step({ k: 'pad', player: 0, pad: REST }, { k: 'pad', player: 0, pad: pad(1) });
    expect(thumb.me.act).toBe('dash');
  });

  it('stops at the edge on a gentle walk, and goes over with the stick all the way', () => {
    const edge = FLOORS[SLAB]!.half;
    const near = () => new Ring().put(0, { x: edge - 12 }).put(1, { x: -40 });
    expect(near().hold(pad(0.5), 60).me).toMatchObject({ act: 'walk', x: edge });
    const over60 = over(near(), 1, 10, 30).me;
    expect(over60.floor).toBeNull();
    expect(over60.x).toBeGreaterThan(edge);
  });

  it('walks on after landing with the stick still over, and runs when it is smashed just before', () => {
    const inTheAir = () => new Ring().put(0, { x: -50, y: 12, floor: null, act: 'air' }).put(1, { x: 66 });
    const landed = (r: Ring) => r.until((q) => q.me.floor !== null).hold(pad(1), 6).me.act;
    expect(landed(inTheAir().hold(pad(1)))).toBe('walk');
    const late = inTheAir();
    while (late.me.y > 3) late.step();
    expect(landed(late.hold(pad(1)))).toBe('dash');
  });

  it('turns round out of a run when smashed back, and only walks back when not', () => {
    const running = () => new Ring().put(0, { x: -40 }).put(1, { x: 66 }).hold(pad(1), 22);
    expect(running().me.act).toBe('run');
    expect(running().hold(pad(-1), 14).me).toMatchObject({ act: 'dash', face: -1 });
    expect(over(running(), -1, 10, 20).me).toMatchObject({ act: 'walk', face: -1 });
  });

  it('turns a dash round without stopping first', () => {
    const r = new Ring().hold(pad(1), 5).hold(pad(-1), 2);
    expect(r.me).toMatchObject({ act: 'dash', face: -1 });
  });

  const highest = (hold: number) => {
    const r = new Ring().hold(pad(0, 0, 'jump'), hold).hold(REST);
    let top = 0;
    for (let i = 0; i < 80; i++) top = Math.max(top, r.step().me.y);
    return top;
  };
  it('hops on a tap and jumps on a hold, high enough for the planks', () => {
    expect(highest(2)).toBeLessThan(FLOORS[1]!.y - 5);
    expect(highest(10)).toBeGreaterThan(FLOORS[1]!.y + 2);
  });

  it('lands on a plank from below, and drops through it', () => {
    const r = new Ring().put(0, { x: -39 }).hold(pad(0, 0, 'jump'), 10).hold(REST, 60);
    expect(r.me.floor).toBe(1);
    r.hold(pad(0, -1), 12).hold(REST, 50);
    expect(r.me.floor).toBe(SLAB);
  });

  it('jumps once more in the air, and only once', () => {
    const r = new Ring().hold(pad(0, 0, 'jump'), 10).hold(REST, 10);
    r.tap('jump');
    expect(r.me.vy).toBeGreaterThan(2);
    r.hold(REST, 15).tap('jump');
    expect(r.me.vy).toBeLessThan(1);
    expect(r.me.jumps).toBe(0);
  });

  it('slides along the ground out of an air dodge straight after a jump', () => {
    const r = new Ring().put(0, { x: -50 }).hold(pad(1, -0.4, 'jump'), 3).hold(pad(1, -0.4, 'shield'), 6).hold(REST);
    expect(r.me).toMatchObject({ act: 'land', floor: SLAB });
    const from = r.me.x;
    r.hold(REST, 25);
    expect(r.me.x - from).toBeGreaterThan(8);
    expect(r.me.act).toBe('stand');
  });

  it('halves a landing with shield just before the ground', () => {
    const landing = (clean: boolean) => {
      const r = new Ring().put(1, { x: 60 }).hold(pad(0, 0, 'jump'), 2).hold(REST, 14).hold(pad(0, 1, 'hit'), 2).hold(REST);
      r.until((q) => q.me.y < 6 && q.me.vy < 0);
      if (clean) r.hold(pad(0, 0, 'shield')).hold(REST);
      return r.until((q) => q.me.act === 'land').me.wait;
    };
    expect(landing(false)).toBe(MOVES.airUp.lag);
    expect(landing(true)).toBe(MOVES.airUp.lag! / 2);
  });

  const landing = (r: Ring) => r.until((q) => q.me.floor !== null).me;
  it('lands without lag once a rivet is out, and keeps firing if it is not', () => {
    const shoot = (wait: number) => landing(new Ring().put(0, { x: -60 }).hold(pad(0, 0, 'jump'), 2).hold(REST, wait).tap('special'));
    expect(shoot(5)).toMatchObject({ act: 'land', wait: 3 });
    expect(shoot(26)).toMatchObject({ act: 'move', move: 'rivet' });
  });

  it('lands without lag before a swing gets going, and at its very end', () => {
    const swing = (t: number) => landing(new Ring().put(0, { x: -60, y: 1, vy: -1, floor: null, act: 'move', move: 'airForward', t })).wait;
    expect([swing(1), swing(8), swing(26)]).toEqual([3, MOVES.airForward.lag, 3]);
  });

  it('can still grab out of the crouch before a jump', () => {
    expect(new Ring().hold(pad(0, 0, 'jump'), 2).hold(pad(0, 0, 'jump', 'grab'), 2).me).toMatchObject({ act: 'move', move: 'grab', floor: SLAB });
  });

  it('slides out of a swipe diagonally down, further when it is flatter', () => {
    const slide = (degrees: number, side: number) => {
      const a = (degrees * Math.PI) / 180;
      const r = new Ring().put(0, { x: 0 }).put(1, { x: 60 }).step({ k: 'pad', player: 0, hand: 2, pad: { ...REST, cx: side * Math.cos(a), cy: -Math.sin(a), b: bit('slide') } });
      r.hold(REST, 40);
      expect(r.me.floor).toBe(SLAB);
      return r.me.x * side;
    };
    for (const side of [1, -1]) {
      expect(slide(30, side)).toBeGreaterThan(20);
      expect(slide(30, side)).toBeGreaterThan(slide(50, side) + 5);
      expect(slide(50, side)).toBeGreaterThan(slide(68, side) + 3);
    }
  });


  const thumb = (r: Ring, x: number, y: number) => r.step({ k: 'pad', player: 0, hand: 2, pad: { ...REST, cx: 0.7, cy: -0.7, b: bit('slide') } }, { k: 'pad', player: 0, pad: pad(x, y) });
  it('stays where a slide ended while the thumb does, and goes on when it moves', () => {
    const r = thumb(new Ring().put(0, { x: -40 }).put(1, { x: 60 }), 1, -0.4).hold(pad(1, -0.4), 50);
    const { x } = r.me;
    r.hold(pad(1, -0.4), 30);
    expect(r.me).toMatchObject({ act: 'stand', x });
    r.hold(pad(-1), 5);
    expect(r.me).toMatchObject({ act: 'dash', face: -1 });
  });

  it('the same swipe in the air only steers, also just before landing', () => {
    for (const y of [40, 5]) {
      const r = new Ring().put(1, { x: 60 }).put(0, { x: -20, y, vy: -1, floor: null, act: 'air' });
      thumb(r, 0.8, -0.4);
      const acts = new Set<string>();
      for (let i = 0; i < 60; i++) acts.add(r.step().me.act);
      expect(acts).not.toContain('airDodge');
      expect(r.me.x).toBeGreaterThan(-20);
    }
  });

  it('rides the beam as it slides', () => {
    const r = new Ring().put(0, { x: 0, y: 53, floor: null, act: 'air' }).step().step();
    r.until((q) => q.me.floor === 3).hold(REST, 120);
    expect(r.me.floor).toBe(3);
    expect(r.me.x).not.toBe(0);
  });
});

describe('two in one spot', () => {
  it('shuffle apart, but not off the edge', () => {
    const r = new Ring().put(0, { x: 67.5 }).put(1, { x: 67 }).hold(REST, 60);
    expect(Math.abs(r.me.x - r.foe.x)).toBeGreaterThan(6);
    expect([r.me.floor, r.foe.floor]).toEqual([SLAB, SLAB]);
  });
});

describe('the edge', () => {
  const hanging = () => new Ring().put(0, { x: 74, y: 8, floor: null, act: 'air', face: -1, jumps: 0 }).until((r) => r.me.act === 'hang', 60);

  it('can be caught on the way down, and climbed', () => {
    const r = hanging();
    expect(r.me.y).toBe(-HANG.y);
    expect(r.me.safe).toBeGreaterThan(0);
    r.hold(REST, 10).hold(pad(0, 1), 40);
    expect(r.me).toMatchObject({ act: 'stand', floor: SLAB });
    expect(Math.abs(r.me.x)).toBeLessThan(FLOORS[SLAB]!.half);
  });

  it('gives the jump in the air back', () => {
    expect(hanging().me.jumps).toBe(1);
  });

  it('is in reach of the winch from far below', () => {
    const r = new Ring().put(0, { x: 95, y: -45, floor: null, act: 'air', jumps: 0 });
    r.hold(pad(-0.6, 0.8, 'special'), 4).hold(pad(-0.6, 0.8));
    r.until((q) => q.me.act === 'hang' || q.me.floor === SLAB, 90);
  });

  it('can’t be passed through from below', () => {
    const r = new Ring().put(0, { x: 20, y: -45, floor: null, act: 'air' }).hold(pad(0, 1, 'special'), 4).hold(pad(0, 1), 36);
    expect(r.me.y).toBeLessThan(-13);
  });
});

describe('hitting', () => {
  it('sends people further the more they have taken', () => {
    const at = (damage: number) => knockback(MOVES.heavySide.hits[0]!, damage, 100);
    expect(at(100)).toBeGreaterThan(at(0) * 2);
    expect(at(0)).toBeGreaterThan(at(0) - 1);
  });

  it('bends the flight by 18 degrees at most, and only across it', () => {
    expect(bend(0, { x: 1, y: 0 })).toBe(0);
    expect(bend(0, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 10);
    expect(bend(Math.PI, { x: 0, y: 1 })).toBeCloseTo(Math.PI - Math.PI / 10);
  });

  it('lands once for each swing, and stops both for a moment', () => {
    const r = new Ring().put(0, { x: 0 }).put(1, { x: 14 }).hold(pad(0.5, 0, 'hit'), 2).hold(REST);
    r.until((q) => q.foe.damage > 0, 20);
    expect(r.foe.damage).toBe(10);
    expect(r.me.freeze).toBeGreaterThan(3);
    expect(r.foe.freeze).toBeGreaterThan(3);
    r.hold(REST, 60);
    expect(r.foe.damage).toBe(10);
  });

  it('every move reaches a Sandbag that stands where it is aimed', () => {
    for (const [name, m] of Object.entries(MOVES)) {
      const hit = m.hits[0];
      if (!hit) continue;
      const air = name.startsWith('air');
      const r = new Ring().put(0, { x: 0, y: air ? 30 : 0, floor: air ? null : SLAB, act: 'move', move: name as keyof typeof MOVES, t: 0 });
      r.put(1, { x: hit.x + (name === 'dashing' ? 10 : name === 'heavySide' ? 3 : name === 'slip' ? 24 : 0), y: Math.max(0, (air ? 30 : 0) + hit.y - 8), floor: hit.y > 14 || air ? null : SLAB, act: 'air' });
      if (r.foe.floor === SLAB) r.put(1, { act: 'stand' });
      for (let i = 0; i < 24; i++) {
        if (r.foe.floor === null && !r.foe.damage) r.put(1, { vy: 0 });
        r.step();
      }
      expect(r.foe.damage, name).toBeGreaterThan(0);
    }
  });

  it('is stronger the longer a heavy hit is held', () => {
    const hurt = (ticks: number) => {
      const r = new Ring().put(0, { x: 0 }).put(1, { x: 16 }).hold(pad(0, 0, 'heavy'), ticks).hold(REST);
      return r.until((q) => q.foe.damage > 0, 60).foe.damage;
    };
    expect(hurt(2)).toBe(18);
    expect(hurt(120)).toBeCloseTo(18 * 1.4);
  });

  it('both get hurt when they hit at once', () => {
    const r = new Ring(['rigger', 'rigger']).put(0, { x: -6 }).put(1, { x: 6 });
    r.step({ k: 'pad', player: 0, pad: pad(0, 0, 'hit') }, { k: 'pad', player: 1, pad: pad(0, 0, 'hit') });
    for (let i = 0; i < 8; i++) r.step();
    expect([r.me.damage, r.foe.damage]).toEqual([3, 3]);
  });

  it('counts hits in a row that couldn’t be got out of', () => {
    const r = new Ring().put(0, { x: 0 }).put(1, { x: 9 }).hold(pad(0, 0, 'hit'), 2).hold(REST, 9).hold(pad(0, 0, 'hit'), 2).hold(REST, 6);
    expect(r.foe.combo).toEqual({ hits: 2, damage: 8 });
  });

  it('fires a rivet that stings from afar', () => {
    const r = new Ring().put(0, { x: -40 }).put(1, { x: 40 }).tap('special');
    r.until((q) => q.foe.damage > 0, 60);
    expect(r.foe.damage).toBe(4);
    expect(r.s.shots).toHaveLength(0);
  });
});

describe('not getting hit', () => {
  const versus = () => new Ring(['rigger', 'rigger']).put(0, { x: 0 }).put(1, { x: 14 });

  it('a shield takes it instead, until it breaks', () => {
    const r = versus().hold(pad(0, 0, 'shield'), 3, 1);
    r.hold(pad(0.5, 0, 'hit'), 2).hold(REST, 14);
    expect(r.foe.damage).toBe(0);
    expect(r.foe.shield).toBeLessThan(SHIELD - 8);
    r.put(1, { shield: 3 }).until((q) => q.foe.act === 'dazed', 30);
  });

  it('a grab gets past a shield, and throws', () => {
    const r = versus().put(1, { x: 9 }).hold(pad(0, 0, 'shield'), 3, 1).hold(pad(0, 0, 'grab'), 2).hold(REST, 8);
    expect([r.me.act, r.foe.act]).toEqual(['holding', 'held']);
    r.hold(REST, 6).hold(pad(-1), 30);
    expect(r.foe.damage).toBe(9);
    expect(r.foe.x).toBeLessThan(r.me.x);
  });

  it('any tap is a knee while holding somebody, as often as there is time for', () => {
    const r = versus().put(1, { x: 9 }).hold(pad(0, 0, 'grab'), 2).hold(REST, 14);
    for (const button of ['hit', 'grab', 'heavy'] as const) r.tap(button).hold(REST, 14);
    expect([r.me.act, r.foe.act, r.foe.damage]).toEqual(['holding', 'held', 6]);
  });

  it('a button swiped any way throws them that way', () => {
    const r = versus().put(1, { x: 9 }).hold(pad(0, 0, 'grab'), 2).hold(REST, 14);
    r.hold({ ...pad(0, 0, 'heavy'), cx: 1 }, 3).hold(REST, 20);
    expect(r.foe.damage).toBe(8);
    expect(r.foe.x).toBeGreaterThan(r.me.x + 9);
  });

  it('the direction you came in with throws nobody, a new one does', () => {
    const r = versus().put(1, { x: 9 }).hold(pad(1, 0, 'grab'), 2).hold(pad(1), 30);
    expect(r.me.act).toBe('holding');
    r.hold(REST, 3).hold(pad(0, 1), 3);
    expect(r.me.move).toBe('throwUp');
  });

  it('a roll gets out of the way', () => {
    const r = versus().hold(pad(0, 0, 'shield'), 3, 1).hold(pad(1, 0, 'shield'), 2, 1).hold(REST, 6, 1);
    expect(r.foe).toMatchObject({ act: 'roll' });
    expect(r.foe.safe).toBeGreaterThan(0);
    expect(r.foe.x).toBeGreaterThan(16);
  });

  it('shield just before the ground lands on your feet', () => {
    const fall = (press: boolean) => {
      const r = versus().put(0, { x: 0, y: 30, floor: null, act: 'tumble', wait: 12, t: 0 });
      r.until((q) => q.me.y < 12);
      if (press) r.hold(pad(0, 0, 'shield')).hold(REST);
      return r.until((q) => q.me.floor !== null, 30).me.act;
    };
    expect(fall(false)).toBe('down');
    expect(fall(true)).toBe('getUp');
  });
});

describe('a match', () => {
  const offTheSide = (r: Ring, p: Player) => r.put(p, { x: EDGE.side + 5, y: 0, floor: null, act: 'air' }).step();

  it('takes a stock for going past the edge, and brings them back unhurt', () => {
    const r = new Ring(['rigger', 'rigger']).put(1, { damage: 90 });
    offTheSide(r, 1);
    expect(r.foe).toMatchObject({ act: 'out', stocks: STOCKS - 1 });
    r.until((q) => q.foe.act === 'ride').until((q) => q.foe.floor !== null, 600);
    expect(r.foe.damage).toBe(0);
    expect(r.s.phase).toBe('play');
  });

  it('is over with the last one, and stops by itself', () => {
    const r = new Ring(['rigger', 'rigger']).put(0, { stocks: 1 });
    offTheSide(r, 0);
    expect(r.s).toMatchObject({ phase: 'over', winner: 1 });
    r.until((q) => q.s.phase === 'idle');
    expect(r.s.winner).toBe(1);
  });

  it('never ends against the Sandbag, which does nothing whatever its pad says', () => {
    const r = new Ring();
    for (let i = 0; i < 5; i++) {
      offTheSide(r, 1).until((q) => q.foe.floor !== null, 600);
      expect(r.foe.floor).toBe(SLAB);
      offTheSide(r, 0).until((q) => q.me.floor !== null, 900);
    }
    expect(r.s.phase).toBe('play');
    r.hold(pad(1, 0, 'hit', 'jump'), 60, 1);
    expect(r.foe).toMatchObject({ act: 'stand', x: r.foe.x });
  });

  it('knocks a hurt Sandbag out with one heavy hit, and a fresh one not', () => {
    const outAt = (damage: number) => {
      const r = new Ring().put(0, { x: 0 }).put(1, { x: 16, damage }).tap('heavy');
      let out = false;
      for (let i = 0; i < 200; i++) out ||= r.step().foe.act === 'out';
      return out;
    };
    expect(outAt(0)).toBe(false);
    expect(outAt(120)).toBe(true);
  });

  it('puts the Sandbag back on demand', () => {
    const r = new Ring().put(1, { x: 60, damage: 80 }).step({ k: 'reset' });
    expect(r.foe).toMatchObject({ x: 0, damage: 0 });
  });
});

describe('a crowd', () => {
  const crowd = (count: number) => new Ring(riggers(count));
  const { floors, edge } = siteFor(8);

  it('starts side by side on a slab with room for it, facing the middle', () => {
    for (const count of [3, 4, 5, 8]) {
      const { site, fighters } = crowd(count).s;
      expect(site).toBe(siteFor(count));
      expect(fighters).toHaveLength(count);
      fighters.forEach((f, p) => {
        expect(Math.abs(f.x)).toBeLessThan(site.floors[SLAB]!.half);
        if (p) expect(f.x - fighters[p - 1]!.x).toBeGreaterThan(20);
        expect(f.x * f.face).toBeLessThanOrEqual(0);
      });
    }
    expect(floors[SLAB]!.half).toBeGreaterThan(siteFor(4).floors[SLAB]!.half);
  });

  it('one swing hits everybody in reach, once each, and says who', () => {
    const r = crowd(4).put(3, { x: 60 }).put(0, { x: 0, face: 1 }).put(1, { x: 11 }).put(2, { x: 15 }).hold(pad(0, 0, 'heavy'), 2).hold(REST);
    const whom = new Set<number | undefined>();
    for (let i = 0; i < 30; i++) for (const e of r.step().s.events) if (e.kind === 'hit') whom.add(e.whom);
    expect([...whom].sort()).toEqual([1, 2]);
    expect(r.s.fighters.map((f) => f.damage)).toEqual([0, 18, 18, 0]);
  });

  it('a rivet stops at the first one in its way', () => {
    const r = crowd(3).put(0, { x: -40, face: 1 }).put(1, { x: 0 }).put(2, { x: 30 }).hold(pad(0, 0, 'special'), 2).hold(REST, 60);
    expect(r.s.fighters.map((f) => f.damage)).toEqual([0, 4, 0]);
  });

  it('of two who grab the same one, one gets them, and throws them', () => {
    const r = crowd(8).put(0, { x: -10, face: 1 }).put(1, { x: 0 }).put(2, { x: 10, face: -1 });
    r.step({ k: 'pad', player: 0, pad: pad(0, 0, 'grab') }, { k: 'pad', player: 2, pad: pad(0, 0, 'grab') });
    for (let i = 0; i < 12; i++) r.step();
    expect(r.s.fighters.map((f) => f.act).slice(0, 3)).toEqual(['holding', 'held', 'move']);
    r.hold(REST).hold(pad(1), 25);
    expect(r.s.fighters[1]!.damage).toBe(8);
    expect(r.s.fighters[2]!.damage).toBe(0);
  });

  it('a hit on whoever is holding somebody lets them go', () => {
    const r = crowd(3).put(0, { x: 0, face: 1 }).put(1, { x: 9 }).put(2, { x: -12, face: 1 }).hold(pad(0, 0, 'grab'), 12);
    expect(r.s.fighters[1]!.act).toBe('held');
    r.hold(pad(0, 0, 'hit'), 14, 2);
    expect(r.me.damage).toBeGreaterThan(0);
    expect(r.s.fighters[1]!.act).not.toBe('held');
    expect(r.me.act).not.toBe('holding');
  });

  it('the next one to reach an edge takes it from whoever hangs there', () => {
    const { half } = floors[SLAB]!;
    const falling = { x: half + 4, y: -4, vy: -1, floor: null, act: 'air' } as const;
    const r = crowd(8).put(0, falling).until((q) => q.me.act === 'hang');
    r.put(1, falling).until((q) => q.s.fighters[1]!.act === 'hang');
    expect(r.me).toMatchObject({ act: 'air', jumps: 1 });
    r.put(2, { ...falling, x: -half - 4 }).until((q) => q.s.fighters[2]!.act === 'hang');
    expect(r.s.fighters[1]!.act).toBe('hang');
  });

  it('goes on until one is left', () => {
    const r = crowd(4);
    const gone = (p: Player) => r.put(p, { stocks: 1, x: edge.side + 5, y: 0, floor: null, act: 'air' });
    gone(0).step();
    expect(r.s).toMatchObject({ phase: 'play', winner: null });
    gone(3).step();
    expect(r.s.phase).toBe('play');
    for (let i = 0; i < 100; i++) r.step();
    expect(r.me.act).toBe('out');
    gone(1).step();
    expect(r.s).toMatchObject({ phase: 'over', winner: 2 });
  });

  it('can be with one stock each, and whoever lasts longer comes higher', () => {
    const r = new Ring();
    r.s = stepFight(initialFight(), [{ k: 'start', kinds: riggers(3), stocks: 1 }]);
    r.until((q) => q.s.phase === 'play');
    expect(r.s.fighters.map((f) => f.stocks)).toEqual([1, 1, 1]);
    for (const p of [2, 0] as const) {
      r.put(p, { x: edge.side + 5, y: 0, floor: null, act: 'air' });
      for (let i = 0; i < 90; i++) r.step();
    }
    expect(r.s).toMatchObject({ winner: 1, stocks: 1 });
    r.until((q) => q.s.phase === 'idle');
    const [a, b, c] = r.s.fighters.map(lasted) as [number, number, number];
    expect(b).toBeGreaterThan(a);
    expect(a).toBeGreaterThan(c);
    // The next one has the usual three again.
    expect(r.step({ k: 'start', kinds: riggers(3) }).s.fighters.map((f) => f.stocks)).toEqual([3, 3, 3]);
  });

  it('nobody wins when the last ones go together', () => {
    const r = crowd(3).put(0, { stocks: 0, act: 'out', floor: null });
    for (const p of [1, 2]) r.put(p, { stocks: 1, x: edge.side + 5, floor: null, act: 'air' });
    expect(r.step().s).toMatchObject({ phase: 'over', winner: null });
  });

  it('whoever joins in the middle waits for the next one', () => {
    const r = crowd(3).hold(pad(1, 0, 'hit'), 3, 3);
    expect(r.s.fighters).toHaveLength(3);
  });
});

describe('stages', () => {
  const on = (stage: StageId, count = 2) => {
    const r = new Ring();
    r.step({ k: 'stop' }).step({ k: 'start', kinds: riggers(count), stage });
    return r.until((q) => q.s.phase === 'play');
  };

  it('start everybody on solid ground, and let them down above it all', () => {
    for (const stage of STAGE_IDS)
      for (const count of [2, 3, 4, 5, 8]) {
        const r = on(stage, count);
        expect(r.s.site).toBe(siteFor(count, stage));
        for (const f of r.s.fighters) expect(over(r.s.site, SLAB, f.x, r.s.tick)).toBe(true);
        r.put(0, { x: r.s.site.edge.side + 1, floor: null, act: 'air' }).until((q) => q.me.act === 'ride' && q.me.t > 45);
        expect(r.me.y).toBeGreaterThan(topOf(r.s.site) + 16);
      }
  });

  it('a lift carries whoever stands on it, all the way up and down', () => {
    const r = on('lifts');
    const at = () => heightOf(r.s.site, 1, r.s.tick);
    r.put(0, { x: r.s.site.floors[1]!.x, y: at() + 6, floor: null, act: 'air' }).until((q) => q.me.floor === 1);
    let [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < 700; i++) {
      r.step();
      expect(r.me.floor).toBe(1);
      expect(r.me.y).toBeCloseTo(at());
      [low, high] = [Math.min(low, r.me.y), Math.max(high, r.me.y)];
    }
    expect([Math.round(low), Math.round(high)]).toEqual([13, 63]);
    // Down drops through it, whichever way it is going.
    expect(r.hold(pad(0, -1), 12).me.floor).toBeNull();
  });

  it('nobody falls through a lift that comes up to meet them', () => {
    const r = on('lifts');
    for (let i = 0; i < 640; i += 16) {
      const lift = heightOf(r.s.site, 1, r.s.tick);
      r.put(0, { x: r.s.site.floors[1]!.x, y: lift + 0.05, vy: 0.15, floor: null, act: 'air' });
      for (let t = 0; t < 16; t++) r.step();
      expect(r.me.floor, `${i}`).toBe(1);
    }
  });

  it('can be looked at between fights, and not during one', () => {
    const r = on('span', 3).step({ k: 'stage', stage: 'lifts' });
    expect(r.s.site.stage).toBe('span');
    r.step({ k: 'stop' }).step({ k: 'stage', stage: 'lifts' });
    expect(r.s).toMatchObject({ phase: 'idle', site: siteFor(3, 'lifts') });
  });

  it('are found in the lobby by the same names', () => {
    const { values } = GAMES.find((g) => g.slug === 'topping-out')!.options.find((o) => o.id === 'stage')!;
    expect(values).toEqual(CHOICES.map((value) => ({ value, name: choiceName(value) })));
    expect([0, 0.5, 0.99].map((n) => stageFor('any', () => n))).toEqual(STAGE_IDS);
    expect(stageFor('span')).toBe('span');
  });
});

describe('late inputs', () => {
  /** Nobody in particular, pressing whatever. */
  function masher(seed: number, count = 2): { tick: number; player: Player; pad: Pad }[] {
    let n = seed;
    const random = () => (n = (n * 48271) % 2147483647) / 2147483647;
    return Array.from({ length: 900 }, (_, i) => ({
      tick: 5 + i * 2,
      player: Math.min(count - 1, Math.floor(random() * count)),
      pad: { x: Math.round(random() * 2 - 1), y: Math.round(random() * 2 - 1), cx: 0, cy: 0, b: Math.floor(random() * 64) },
    }));
  }
  const run = (late: number, seed: number, count = 2, stage: StageId = 'slab') => {
    const sim = new Rollback<Fight, Input>(initialFight(), stepFight, 30);
    sim.add({ tick: 0, source: 'screen', seq: 0, data: { k: 'start', kinds: riggers(count).map((kind, p) => (p % 2 ? 'glazier' : kind)), stage } });
    const presses = masher(seed, count);
    for (let t = 0; t < 2000; t++) {
      presses.forEach((p, seq) => p.tick + (late ? (seq * 7) % late : 0) === t && sim.add({ tick: p.tick, source: `p${p.player}`, seq, data: { k: 'pad', player: p.player, pad: p.pad } }));
      sim.advance();
    }
    return sim.state;
  };

  it('end in the same fight as ones on time, and nothing goes missing or mad', () => {
    for (const [seed, count, stage] of [[11, 2, 'slab'], [202, 2, 'span'], [3003, 2, 'lifts'], [44, 8, 'lifts'], [55, 5, 'slab']] as const) {
      const onTime = run(0, seed, count, stage);
      expect(run(20, seed, count, stage)).toEqual(onTime);
      expect(onTime.fighters.reduce((sum, f) => sum + f.damage + (STOCKS - f.stocks), 0)).toBeGreaterThan(0);
      for (const f of onTime.fighters) for (const v of [f.x, f.y, f.vx, f.vy, f.kx, f.ky, f.damage]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('leaves the state it was given alone', () => {
    const freeze = <T,>(v: T): T => {
      if (v && typeof v === 'object' && !Object.isFrozen(v)) {
        Object.freeze(v);
        Object.values(v).forEach(freeze);
      }
      return v;
    };
    let s = freeze(stepFight(initialFight(), [{ k: 'start', kinds: riggers(8) }]));
    for (const p of masher(77, 8)) s = freeze(stepFight(s, [{ k: 'pad', player: p.player, pad: p.pad }]));
  });
});
