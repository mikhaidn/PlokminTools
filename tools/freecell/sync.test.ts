import { describe, expect, it } from 'vitest';
import { Mirror, readAsk, readNews, type Ask, type Game } from './sync.ts';

const game = (...moves: string[]): Game => ({ deal: 617, moves, time: 1000 });

describe('a phone', () => {
  function phone() {
    const said: Ask[] = [];
    return { said, mirror: new Mirror((ask) => said.push(ask) > 0) };
  }

  it('keeps its own move when the big screen agrees', () => {
    const { said, mirror } = phone();
    expect(mirror.heard(4, game())).toEqual(game());
    mirror.changed(game('a'));
    expect(said).toEqual([{ k: 'game', on: 4, game: game('a') }]);
    expect(mirror.heard(5, game('a'))).toBeNull();
  });

  it('sends a second quick move only once the first has arrived', () => {
    const { said, mirror } = phone();
    mirror.heard(4, game());
    mirror.changed(game('a'));
    mirror.changed(game('a', 'b'));
    mirror.changed(game('a', 'b', 'c'));
    expect(said).toHaveLength(1);
    expect(mirror.heard(5, game('a'))).toBeNull();
    expect(said[1]).toEqual({ k: 'game', on: 5, game: game('a', 'b', 'c') });
    expect(mirror.heard(6, game('a', 'b', 'c'))).toBeNull();
  });

  it('shows somebody else’s move when that was first, and forgets its own', () => {
    const { said, mirror } = phone();
    mirror.heard(4, game());
    mirror.changed(game('a'));
    mirror.changed(game('a', 'b'));
    expect(mirror.heard(5, game('z'))).toEqual(game('z'));
    expect(said).toHaveLength(1);
    mirror.changed(game('z', 'a'));
    expect(said[1]).toMatchObject({ on: 5 });
  });

  it('shows what the big screen has after a lost connection', () => {
    const { mirror } = phone();
    mirror.heard(4, game());
    mirror.changed(game('a'));
    mirror.lost();
    expect(mirror.heard(4, game())).toEqual(game());
  });
});

describe('messages from another device', () => {
  it('are taken only when they make sense', () => {
    expect(readAsk({ k: 'game', on: 1, game: game('tableau.0 6 cell.0') })).toMatchObject({ on: 1 });
    expect(readAsk({ k: 'hold', cards: ['QS', '10H'] })).toEqual({ k: 'hold', cards: ['QS', '10H'] });
    for (const bad of [null, 'x', { k: 'game' }, { k: 'game', on: -1, game: game() }, { k: 'game', on: 1, game: { ...game(), moves: [5] } }, { k: 'game', on: 1, game: { ...game(), deal: '1' } }, { k: 'hold', cards: 'QS' }, { k: 'hold', cards: Array(14).fill('QS') }, { k: 'hold', cards: ['<b>hello</b>'] }]) expect(readAsk(bad)).toBeNull();
    expect(readNews({ k: 'game', n: 2, game: game() })).toEqual({ k: 'game', n: 2, game: game() });
    expect(readNews({ k: 'holds', holds: [{ seat: 0, name: 'Ana', colour: '#fff', cards: ['QS'] }, { seat: 1 }] })).toEqual({ k: 'holds', holds: [{ seat: 0, name: 'Ana', colour: '#fff', cards: ['QS'] }] });
    expect(readNews({ k: 'game', n: 2 })).toBeNull();
  });
});
