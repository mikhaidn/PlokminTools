import { describe, expect, it } from 'vitest';
import { initialFight, stepFight } from './fight.ts';
import { callFor, panelFor, phoneCall, viewFor } from './text.ts';
import { readFromPhone, readToPhone } from './wire.ts';

describe('messages from another device', () => {
  it('a pad gets through as it was sent, with a second stick if it is a gamepad', () => {
    expect(readFromPhone({ k: 'pad', seq: 3, at: 12.5, x: -1, y: 0.4, b: 17, cx: 1, who: 2, hand: 1 })).toEqual({ k: 'pad', seq: 3, at: 12.5, hand: 1, near: false, pad: { x: -1, y: 0.4, cx: 1, cy: 0, b: 17 } });
    expect(readFromPhone({ k: 'pad', seq: 3, at: 1, x: 0, y: 0, cx: 0, cy: -2, b: 0 })).toBeNull();
    expect(readFromPhone({ k: 'pad', seq: 3, at: 1, x: 0, y: 0, b: 0, hand: 3 })).toBeNull();
    expect(readFromPhone({ k: 'pad', seq: 3, at: null, x: 0, y: 0, b: 0 })).toMatchObject({ at: null });
  });

  it('nonsense doesn’t', () => {
    for (const bad of [null, 7, 'pad', {}, { k: 'pad' }, { k: 'pad', seq: 0, at: 1, x: 2, y: 0, b: 0 }, { k: 'pad', seq: 0, at: 1, x: 0, y: 0, b: 1.5 }, { k: 'pad', seq: 0, at: 1, x: NaN, y: 0, b: 0 }, { k: 'pad', seq: 0, at: 1, x: 0, y: 0, b: 4096 }, { k: 'ping' }, { k: 'tap', at: 'x' }, { k: 'fighter', kind: 'nobody' }]) {
      expect(readFromPhone(bad), JSON.stringify(bad)).toBeNull();
    }
    for (const bad of [null, { k: 'view' }, { k: 'feel', what: 'tickle', force: 1 }, { k: 'pong', at: 1 }, { k: 'taps' }]) expect(readToPhone(bad), JSON.stringify(bad)).toBeNull();
  });

  it('a phone says whom it plays, and hears when that can change', () => {
    expect(readFromPhone({ k: 'fighter', kind: 'glazier', more: 1 })).toEqual({ k: 'fighter', kind: 'glazier' });
    const chosen = { best: null, shared: true, fighter: 'glazier' } as const;
    expect(viewFor(initialFight(), 0, 2, [], 'Slab', chosen)).toMatchObject({ fighter: 'glazier', swap: true });
    const s = stepFight(initialFight(), [{ k: 'start', kinds: ['rigger', 'glazier'] }]);
    expect(viewFor(s, 0, 2, [], 'Slab', chosen)).toMatchObject({ fighter: 'rigger', swap: true });
    expect(viewFor({ ...s, phase: 'play' }, 1, 2, [], 'Slab')).toMatchObject({ fighter: 'glazier', swap: false });
  });

  it('what a phone is shown survives the trip', () => {
    const view = viewFor(initialFight(), 0, 2, ['Ana', 'Ben'], 'Lifts');
    expect(view.detail).toBe('Against Ben');
    expect(readToPhone(JSON.parse(JSON.stringify(view)))).toEqual(view);
    for (const more of [{ names: [4] }, { best: 'fast' }, { shared: 0 }, { fighter: 'sandbag' }, { swap: 1 }]) expect(readToPhone({ ...view, ...more })).toBeNull();
    expect(readToPhone({ ...view, player: 7 })).toMatchObject({ player: 7 });
    for (const player of [8, -1, 0.5]) expect(readToPhone({ ...view, player })).toBeNull();
  });
});

it('a phone that shows the fight has a word for whoever isn’t in it', () => {
  const s = { ...stepFight(initialFight(), [{ k: 'start', kinds: ['rigger', 'rigger', 'rigger'] }]), phase: 'play' as const };
  const names = ['Ana', 'Ben', 'Cleo'];
  expect(phoneCall(s, viewFor(s, 0, 3, names, 'Slab'))).toBeNull();
  expect(phoneCall(s, viewFor(s, 3, 4, names, 'Slab'))).toEqual({ title: 'Watching', detail: 'You’re in the next one' });
  const out = { ...s, fighters: s.fighters.map((f, p) => ({ ...f, stocks: p ? 2 : 0 })) };
  expect(phoneCall(out, viewFor(out, 0, 3, names, 'Slab'))).toEqual({ title: 'Out!', detail: '2 still on the slab' });
});

describe('words', () => {
  const fight = stepFight(initialFight(), [{ k: 'start', kinds: ['rigger', 'rigger'] }]);
  it('say who is up, and who won', () => {
    expect(callFor(fight, ['Ana', null])).toEqual({ title: 'Ready', detail: 'Ana against Player 2' });
    expect(callFor({ ...fight, phase: 'over', winner: 1 }, ['Ana', 'Ben'])).toEqual({ title: 'Ben wins', detail: 'Without losing a stock' });
    expect(callFor({ ...fight, phase: 'over', winner: null }, ['Ana', 'Ben'])?.title).toBe('Both out!');
    const five = stepFight(initialFight(), [{ k: 'start', kinds: Array.from({ length: 5 }, () => 'rigger' as const) }]);
    expect(callFor(five, ['Ana'])?.detail).toBe('Five of you. The last one standing wins');
    expect(viewFor({ ...five, phase: 'play', fighters: five.fighters.map((f, p) => ({ ...f, stocks: p < 2 ? 0 : 3 })) }, 1, 5, [], 'Slab')).toMatchObject({ title: 'Out!', detail: '3 still on the slab' });
    expect(viewFor(five, 5, 6, [], 'Slab')).toMatchObject({ title: 'Watching', detail: 'You’re in the next one' });
    expect(panelFor({ ...fight, practice: true, winner: null }, 0, [null, null], null, true)).toMatchObject({ title: 'Play right here' });
    expect(panelFor({ ...fight, phase: 'idle', winner: 0 }, 2, ['Ana', 'Ben'])).toMatchObject({ title: 'Ana won', start: 'Rematch' });
  });
});
