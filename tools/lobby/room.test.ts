import { describe, expect, it } from 'vitest';
import { gameBy } from './games.ts';
import * as R from './room.ts';

const roomOf = (...people: string[]) => people.reduce((r, name, n) => R.enter(r, n, name), R.emptyRoom('kendo'));

describe('the host', () => {
  it('is whoever came first, and picks the game', () => {
    const r = roomOf('Ana', 'Ben');
    expect(r.host).toBe(0);
    expect(R.choose(r, 0, 'bowling').pick).toBe('bowling');
    expect(R.choose(r, 1, 'bowling').pick).toBe('kendo');
  });

  it('is passed on when they leave, or stay away, but not at the first dropped connection', () => {
    let r = roomOf('Ana', 'Ben', 'Cleo');
    expect(R.leave(r, 0).host).toBe(1);
    r = R.setHere(r, 0, false);
    expect(r.host).toBe(0);
    expect(R.setHere(r, 0, true).host).toBe(0);
    r = R.passHost(r);
    expect(r.host).toBe(1);
    // They have it back as soon as their phone is.
    expect(R.setHere(r, 0, true)).toMatchObject({ host: 0, owner: 0 });
    // Unless they gave it away.
    expect(R.setHere(R.setHere(R.makeHost(r, 2), 0, true), 2, true).host).toBe(2);
  });

  it('can be handed to someone who is here', () => {
    const r = roomOf('Ana', 'Ben');
    expect(R.makeHost(r, 1).host).toBe(1);
    expect(R.makeHost(R.setHere(r, 1, false), 1).host).toBe(0);
    expect(R.makeHost(r, 5).host).toBe(0);
  });
});

describe('a vote', () => {
  const open = R.setVoting(roomOf('Ana', 'Ben', 'Cleo', 'Dev'), true);

  it('goes to the game with the most people', () => {
    expect(R.ahead(open)).toBeNull();
    let r = R.choose(open, 1, 'bowling');
    r = R.choose(r, 2, 'bowling');
    r = R.choose(r, 0, 'kendo');
    expect(R.ahead(r)).toBe('bowling');
    expect(R.setVoting(r, false)).toMatchObject({ pick: 'bowling', voting: false });
    // Someone who has gone doesn't count.
    expect(R.leading(R.setHere(r, 2, false)).sort()).toEqual(['bowling', 'kendo']);
  });

  it('that is tied goes the way the host voted', () => {
    const r = R.choose(R.choose(open, 1, 'bowling'), 2, 'kendo');
    expect(R.ahead(r)).toBeNull();
    expect(R.start(r, 2)).toBe(r);
    expect(R.ahead(R.choose(R.choose(r, 3, 'tennis'), 0, 'tennis'))).toBe('tennis');
    expect(R.ahead(R.choose(R.choose(R.choose(r, 3, 'bowling'), 0, 'kendo'), 1, 'bowling'))).toBe('kendo');
  });
});

describe('a poster with several games', () => {
  it('starts with one that enough people are here for, and keeps what the host chose', () => {
    const alone = roomOf('Ana');
    expect(R.choose(alone, 0, 'cards').pick).toBe('freecell');
    let r = R.choose(roomOf('Ana', 'Ben'), 0, 'cards');
    expect(r.pick).toBe('holdem');
    r = R.setOption(r, 'cards', 'game', 'freecell');
    expect(r.pick).toBe('freecell');
    expect(R.choose(R.choose(r, 0, 'kendo'), 0, 'cards').pick).toBe('freecell');
    // Another poster stays picked, and so does a game that has started.
    expect(R.setOption(R.choose(r, 0, 'kendo'), 'cards', 'game', 'holdem').pick).toBe('kendo');
    expect(R.setOption(R.start(r, 8), 'cards', 'game', 'holdem').pick).toBe('freecell');
  });

  it('can be picked by the name of the game, but gets votes as one', () => {
    const r = roomOf('Ana', 'Ben', 'Cleo');
    expect(R.pick(r, 'freecell')).toMatchObject({ pick: 'freecell', options: { cards: { game: 'freecell' } } });
    const voted = R.choose(R.choose(R.choose(R.setVoting(r, true), 0, 'kendo'), 1, 'freecell'), 2, 'holdem');
    expect(R.leading(voted)).toEqual(['cards']);
  });
});

describe('a game', () => {
  it('seats whoever has waited longest', () => {
    let r = R.start(roomOf('Ana', 'Ben', 'Cleo'), 2);
    expect(r).toMatchObject({ phase: 'ready', seats: [0, 1] });
    expect(R.nextUp(r, 2)).toEqual([2]);
    r = R.start(R.finish(R.play(r), [0]), 2);
    expect(r.seats).toEqual([0, 2]);
    r = R.start(R.finish(R.play(r), [0]), 2);
    expect(r.seats).toEqual([1, 2]);
  });

  it('begins when every phone that is still here is ready', () => {
    let r = R.start(roomOf('Ana', 'Ben'), 2);
    expect(R.allReady(r)).toBe(false);
    r = R.setReady(R.setReady(r, 0), 0);
    expect(R.allReady(r)).toBe(false);
    expect(R.allReady(R.setHere(r, 1, false))).toBe(true);
    expect(R.allReady(R.setReady(r, 1))).toBe(true);
  });

  it('counts wins by person, not by seat, and none for playing alone', () => {
    let r = R.start(roomOf('Ana', 'Ben', 'Cleo'), 2);
    r = R.finish(R.play(r), [1]);
    r = R.finish(R.play(R.start(r, 2)), [1]);
    expect(r.winners).toEqual([2]);
    expect(r.people.map((p) => p.wins)).toEqual([0, 1, 1]);
    expect(R.names(r, r.winners)).toBe('Cleo');
    const alone = R.finish(R.play(R.start(roomOf('Ana'), 2)), [0]);
    expect(alone).toMatchObject({ phase: 'over', winners: [] });
  });

  it('keeps its seats when somebody leaves', () => {
    const r = R.leave(R.play(R.start(roomOf('Ana', 'Ben', 'Cleo'), 2)), 0);
    expect(r).toMatchObject({ seats: [0, 1], host: 1 });
    expect(R.finish(r, [0]).people.map((p) => p.wins)).toEqual([0, 0]);
  });
});

describe('somebody who comes in during a game', () => {
  const late = (r: R.Room, n: number) => R.joinIn(R.enter(r, n, `P${n}`), n);
  const on = (pick: string, seats: number, ...names: string[]) => R.start({ ...roomOf(...names), pick }, seats);

  it('plays at once where the game takes them, in a colour that was theirs from the start', () => {
    const r = R.play(on('jigsaw', 8, 'Ana', 'Ben'));
    const now = late(r, 2);
    expect(now).toMatchObject({ phase: 'play', seats: [0, 1, 2], round: r.round, line: [0, 1, 2] });
    expect(now.chairs).toBe(r.chairs);
    expect(R.finish(now, [0, 1, 2]).winners).toEqual([0, 1, 2]);
    expect(R.joinIn(now, 2)).toBe(now);
  });

  it('keeps to their own chair when somebody else has left', () => {
    let r = R.enter(R.leave(roomOf('Ana', 'Ben', 'Cleo'), 1), 1, 'Dan');
    r = R.setHere(r, 1, false);
    r = R.play(R.start({ ...r, pick: 'shuriken' }, 8));
    expect(r).toMatchObject({ seats: [0, 2], chairs: [0, 2, 1, 3, 4, 5, 6, 7] });
    r = late(r, 3);
    r = R.joinIn(R.setHere(r, 1, true), 1);
    expect(r.seats).toEqual([0, 2, 3, 1]);
    // Seats 2 and 3 of the game.
    expect(R.finish(r, [2]).winners).toEqual([1]);
    expect(R.finish(r, [3, 5]).winners).toEqual([3]);
  });

  it('joins any other game only before it starts, and never where it is full', () => {
    const waiting = on('kendo', 2, 'Ana');
    expect(late(waiting, 1).seats).toEqual([0, 1]);
    expect(late(late(waiting, 1), 2).seats).toEqual([0, 1]);
    expect(late(R.play(waiting), 1).seats).toEqual([0]);
    // A game counts its players from the first seat, so nobody leaves a gap.
    expect(late(waiting, 4).seats).toEqual([0]);
  });

  it('is in when the game starts over', () => {
    const r = R.enter(R.play(on('bowling', 8, 'Ana')), 1, 'Ben');
    expect(R.again(r)).toMatchObject({ phase: 'ready', seats: [0, 1] });
    expect(R.again({ ...R.enter(r, 2, 'Cleo'), pick: 'kendo' }).seats).toEqual([0, 1]);
  });
});

it('gives a newcomer a free place first, then that of someone who has gone', () => {
  let r = roomOf('A', 'B', 'C', 'D', 'E', 'F', 'G');
  expect(R.placeFor(r)).toBe(7);
  r = R.enter(r, 7, 'H');
  expect(R.placeFor(r)).toBeNull();
  r = R.setHere(r, 3, false);
  expect(R.placeFor(r)).toBe(3);
  expect(R.enter(r, 3, 'I').people.map((p) => p.name)).toEqual(['A', 'B', 'C', 'E', 'F', 'G', 'H', 'I']);
});

it('waits while the menu is open, and starts over with whoever is still there', () => {
  let r = ['Ana', 'Ben', 'Cleo'].reduce((room, name, n) => R.enter(room, n, name), R.emptyRoom('kendo'));
  expect(R.pause(r, true)).toBe(r);
  r = R.pause(R.setReady(R.setReady(R.start(r, 3), 0), 1), true);
  r = R.setReady(r, 2);
  expect(R.allReady(r)).toBe(false);
  expect(R.allReady(R.pause(r, false))).toBe(true);
  r = R.again(R.leave(R.pause(R.play(r), true), 1));
  expect(r).toMatchObject({ phase: 'ready', seats: [0, 2], ready: [], paused: false, round: 2 });
  expect(R.again(R.back(r))).toEqual(R.back(r));
  // Handing over closes the menu; vanishing leaves it open for the next host.
  expect(R.makeHost(R.pause(r, true), 2)).toMatchObject({ host: 2, paused: false });
  expect(R.leave(R.pause(r, true), 0)).toMatchObject({ host: 2, owner: 2, paused: true });
});

it('knows somebody by name when their phone doesn’t', () => {
  const r = R.enter(R.enter(R.emptyRoom('kendo'), 0, 'Ana'), 1, 'Ben');
  expect(R.comingBack(r, 'Ana')).toBeNull();
  expect(R.comingBack(R.setHere(r, 0, false), 'ana')).toBe(0);
  expect(R.comingBack(R.setHere(r, 0, false), 'Cleo')).toBeNull();
});

describe('a game that is a part of another', () => {
  const board = R.play(R.start(R.choose(roomOf('Ana', 'Ben', 'Cleo', 'Dev'), 0, 'lamplighters'), 8));
  const duel = R.aside(board, 'kendo', [3, 1]);

  it('seats only the ones it is for, and remembers the board', () => {
    expect(duel).toMatchObject({ phase: 'ready', pick: 'kendo', seats: [1, 3], outer: { pick: 'lamplighters', seats: [0, 1, 2, 3] }, round: board.round + 1 });
    expect(R.isPlaying(duel, 0)).toBe(true);
    expect(R.joinIn(duel, 0)).toBe(duel);
  });

  it('gives nobody a win for the evening, and then goes back to the board', () => {
    const done = R.finish(R.play(duel), [1]);
    expect(done).toMatchObject({ phase: 'over', winners: [3] });
    expect(done.people.map((p) => p.wins)).toEqual([0, 0, 0, 0]);
    const on = R.resume(done);
    expect(on).toMatchObject({ phase: 'play', pick: 'lamplighters', seats: [0, 1, 2, 3], winners: [], outer: null });
    expect(on.round).toBeGreaterThan(duel.round);
    expect(R.finish(on, [2]).people.map((p) => p.wins)).toEqual([0, 0, 1, 0]);
  });

  it('is not possible with too few, inside another one, or before the board is on', () => {
    expect(R.aside(board, 'kendo', [2])).toBe(board);
    expect(R.aside(R.setHere(board, 1, false), 'kendo', [3, 1])).toMatchObject({ phase: 'play', outer: null });
    expect(R.aside(duel, 'bowling', [3, 1])).toBe(duel);
    expect(R.aside(R.back(board), 'bowling', [0, 1]).phase).toBe('choose');
  });

  it('ends together with the board', () => {
    expect(R.back(duel)).toMatchObject({ phase: 'choose', pick: 'lamplighters', outer: null, seats: [] });
  });
});

describe('computer players', () => {
  const town = (...people: string[]) => R.pick(roomOf(...people), 'lamplighters');
  const coms = (r: R.Room) => r.people.filter((p) => p.com).map((p) => p.n);
  const wanting = (r: R.Room, n: string) => R.setOption(r, 'lamplighters', 'coms', n);

  it('keep somebody company who is alone, unless the host says otherwise', () => {
    const r = R.start(town('Ana'), 8);
    expect(r).toMatchObject({ phase: 'ready', seats: [0, 1, 2, 3], ready: [1, 2, 3], host: 0 });
    expect(coms(r)).toEqual([1, 2, 3]);
    expect(R.start(town('Ana', 'Ben'), 8).seats).toEqual([0, 1]);
    expect(R.playersFor(wanting(town('Ana'), '0'), gameBy('lamplighters'))).toBe(1);
  });

  it('fill up to the fewest a game can be played with', () => {
    const seance = (...people: string[]) => R.playersFor(R.pick(roomOf(...people), 'dead-letter'), gameBy('dead-letter'));
    expect([seance('Ana'), seance('Ana', 'Ben'), seance('Ana', 'Ben', 'Cleo')]).toEqual([4, 3, 3]);
  });

  it('are as many as the host wants, as long as there is room', () => {
    expect(coms(R.start(wanting(town('Ana', 'Ben'), '2'), 8))).toEqual([2, 3]);
    const full = R.start(wanting(town('Ana', 'Ben', 'Cleo'), '7'), 8);
    expect(full.seats).toHaveLength(8);
    expect(new Set(full.people.map((p) => p.name)).size).toBe(8);
    // Nobody loses their place to one because their phone is asleep.
    const away = R.setHere(town('Ana', 'Ben'), 1, false);
    expect(coms(R.start(wanting(away, '7'), 8))).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it('are only in games that ask for them, and never play among themselves', () => {
    expect(R.playersFor(roomOf('Ana'), gameBy('kendo'))).toBe(1);
    expect(coms(R.start(roomOf('Ana'), 2))).toEqual([]);
    const nobody = R.setHere(wanting(town('Ana'), '7'), 0, false);
    expect(R.comsFor(nobody, gameBy('lamplighters'))).toBe(0);
    expect(R.start(nobody, 8)).toBe(nobody);
  });

  it('are gone when the host picks another game, and new ones come when it starts again', () => {
    const r = R.play(R.start(town('Ana'), 8));
    const over = R.finish(r, [2]);
    expect(R.names(over, over.winners)).toBe('Flint');
    expect(R.back(over).people.map((p) => p.name)).toEqual(['Ana']);
    expect(R.back(over).line).toEqual([0]);
    expect(R.start(wanting(over, '1'), 8).seats).toEqual([0, 1]);
    expect(R.again(wanting(r, '2'))).toMatchObject({ phase: 'ready', seats: [0, 1, 2], ready: [1, 2] });
  });

  it('never host', () => {
    let r = R.play(R.start(town('Ana'), 8));
    expect(R.makeHost(r, 1).host).toBe(0);
    r = R.passHost(R.setHere(r, 0, false));
    expect(r.host).toBe(0);
    r = R.leave(r, 0);
    expect(r.host).toBeNull();
    // Whoever comes in next has somebody's place, and the menu.
    const n = R.placeFor(r)!;
    expect(R.person(r, n)?.com).toBe(true);
    expect(R.enter(r, n, 'Ben').host).toBe(n);
  });

  it('make way for whoever comes in, and rather when they have nothing to do', () => {
    const r = R.play(R.start(town('Ana'), 8));
    const n = R.placeFor(r)!;
    expect(n).toBe(1);
    const taken = R.joinIn(R.enter(r, n, 'Ben'), n);
    expect(taken).toMatchObject({ seats: [0, 1, 2, 3], chairs: r.chairs });
    expect(coms(taken)).toEqual([2, 3]);
    expect(R.person(taken, 1)).toMatchObject({ name: 'Ben' });
    // Once the game has ended there is nothing to take over, but a room full of computers isn't full.
    expect(R.placeFor(R.finish(r, [0]))).toBe(4);
    expect(R.placeFor(R.finish(R.play(R.start(wanting(town('Ana'), '7'), 8)), [0]))).not.toBeNull();
    // Two of them are in a duel, so it is the third.
    expect(R.placeFor(R.aside(r, 'kendo', [1, 2]))).toBe(3);
    // While phones are being picked up, the game waits for theirs.
    const early = R.enter(R.start(town('Ana'), 8), 1, 'Ben');
    expect(early.ready).toEqual([2, 3]);
  });

  it('are in the games in between, and ready for them', () => {
    const r = R.play(R.start(town('Ana'), 8));
    expect(R.allReady(R.aside(r, 'kendo', [1, 2]))).toBe(true);
    const all = R.aside(r, 'bowling', [0, 1, 2, 3]);
    expect(R.allReady(all)).toBe(false);
    expect(R.allReady(R.setReady(all, 0))).toBe(true);
    expect(R.again(R.play(all)).people).toEqual(all.people);
  });
});

describe('lining up', () => {
  const people = ['Ana', 'Ben', 'Cleo', 'Dev'].reduce((r, name, n) => R.enter(r, n, name), R.emptyRoom('bowling'));
  const press = (r: R.Room, ...who: number[]) => who.reduce(R.lineUp, R.openLineup(r));

  it('plays in the order they pressed, and everything else stays theirs', () => {
    const won = R.back(R.finish(R.play(R.start(people, 8)), [2]));
    expect(R.allLinedUp(press(won, 3, 2, 0))).toBe(false);
    const all = press(won, 3, 2, 0, 2, 1);
    expect(all.lineup).toEqual([3, 2, 0, 1]);
    expect(R.allLinedUp(all)).toBe(true);
    const r = R.closeLineup(all);
    expect([0, 1, 2, 3].map((n) => R.playerNumber(r, n))).toEqual([3, 4, 2, 1]);
    expect(R.person(r, 2)).toEqual({ n: 2, name: 'Cleo', here: true, wins: 1, vote: null });
    expect(r).toMatchObject({ host: 0, owner: 0, lineup: null });
    const game = R.play(R.start(r, 8));
    expect(game.seats).toEqual([3, 2, 0, 1]);
    // Seat 0 is Dev now.
    expect(R.person(R.finish(game, [0]), 3)!.wins).toBe(1);
    // Nobody lines up during a game.
    expect(R.openLineup(game)).toBe(game);
  });

  it('lets the first ones go first where not everybody fits', () => {
    const r = R.start(R.pick(R.closeLineup(press(people, 2, 1, 3, 0)), 'kendo'), 2);
    expect(r.seats).toEqual([2, 1]);
    // Next time it is the others' turn, in their order.
    expect(R.start(R.finish(R.play(r), [0]), 2).seats).toEqual([3, 0]);
  });

  it('whoever doesn’t press sits out, until they say so', () => {
    const r = R.closeLineup(press(people, 3, 1));
    expect(r.people.map((p) => [p.name, !!p.out])).toEqual([['Dev', false], ['Ben', false], ['Ana', true], ['Cleo', true]]);
    expect(R.playerNumber(r, 0)).toBeNull();
    // The host can run it all without playing.
    expect(r.host).toBe(0);
    const game = R.start(r, 8);
    expect(game.seats).toEqual([3, 1]);
    // Not by themselves, as somebody would who has just walked in.
    expect(R.joinIn(game, 2)).toBe(game);
    expect(R.joinIn(R.comeIn(game, 2), 2).people.find((p) => p.n === 2)).not.toHaveProperty('out');
    expect(R.start(R.comeIn(r, 0), 8).seats).toEqual([3, 1, 0]);
    // Pressing the next time is enough as well.
    expect(R.closeLineup(press(r, 2, 3, 1, 0)).people.some((p) => p.out)).toBe(false);
  });

  it('changes nothing when nobody has pressed, when it is cancelled, or for whoever is away', () => {
    expect(R.closeLineup(R.openLineup(people))).toEqual(people);
    expect(R.cancelLineup(press(people, 2))).toEqual(people);
    const away = R.setHere(people, 1, false);
    const r = R.closeLineup(press(away, 2, 1, 0, 3));
    expect(r.people.map((p) => p.n)).toEqual([2, 0, 3, 1]);
    expect(R.person(r, 1)).not.toHaveProperty('out');
    // The last one who hadn't pressed has left.
    expect(R.allLinedUp(R.leave(press(people, 2, 1, 0), 3))).toBe(true);
    expect(R.canLineUp(R.enter(R.emptyRoom('kendo'), 0, 'Ana'))).toBe(false);
  });
});
