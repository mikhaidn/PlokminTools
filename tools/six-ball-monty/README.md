# 6 Ball Monty

A puzzle battle for up to eight in a pool hall. Balls come down three at a time and roll into place. There are five colours. Once six of one touch, every ball of that colour leaves your table, and six in a **shape** also send eight-balls to somebody else's. The last one under the line wins.

It is in the [Game Lobby](../lobby/README.md) too, with a table for everybody in the room.

## Play

1. Open the page on a laptop or TV and press <kbd>Enter</kbd>. Alone, you play **Monty**, the computer, who is calm, keen or fierce. Or choose **Practice**.
2. As soon as somebody else joins, you play each other. Join by scanning the code, or by pressing a button on a gamepad or a key on the other half of the keyboard.
3. Everybody gets the same balls in the same order.

**With a phone,** all the tables are on it too, yours the largest, so you can look at your thumb or at the big screen.

**Two to eight phones and no TV?** Open the page on one of them, and let the others scan its code or open its link. Every phone shows who is in so far. Once everybody is there, anybody can press **Rack ’em**, and all the tables start together. Whoever comes later is in the next match. The first phone has to keep the page open, because it is the one that keeps score.

**Only one phone?** Open the page on it and press **Play Monty**. Once it has loaded, it works offline too.

| | Phone | Keyboard | Second player | Gamepad |
| --- | --- | --- | --- | --- |
| Move | Slide | <kbd>A</kbd> <kbd>D</kbd> | <kbd>←</kbd> <kbd>→</kbd> | Stick or cross |
| Turn | Tap. The left half turns back | <kbd>W</kbd>, back <kbd>Q</kbd> | <kbd>↑</kbd>, back <kbd>,</kbd> | A, back B |
| Hurry | Pull down | <kbd>S</kbd> | <kbd>↓</kbd> | Down |
| Drop | Flick down | <kbd>Space</kbd> | <kbd>/</kbd> or <kbd>Enter</kbd> | Up or Y |

## Between games

Once a game is over, everybody sees how it went, on the big screen and on every phone: balls popped, shapes made, eight-balls sent or turned back, and the longest chain. **Wins** counts the games each person has won, and Monty too, until the page on the big screen is closed or reloaded. A phone that drops out and comes back keeps its wins. In the Game Lobby, the lobby counts wins over all its games instead.

## Shapes

| | | Sends |
| --- | --- | --- |
| **Triangle** | Three, two and one | 4 |
| **Line** | Six in a row, flat or slanted | 6 |
| **Hexagon** | Six around anything at all | 8, and the **switch**: their coloured balls all change places |

- Six that touch in any other way only make room. Either way, the rest of that colour goes from your table too, and nobody else's. More than six is fine, as long as a shape is in there.
- The rings under a piece show where its three balls touch down, still together. They may roll apart from there.
- A dashed ring on the table is a spot where one more ball finishes a shape.
- What falls after a pop can pop again. Every pop before it in the chain adds 2 to what a shape sends.
- **Defence.** A shape turns back what is on its way to you first, and sends only what is left. That takes a pop while they are still in the air.
- **Eight-balls** belong to nobody's six. They go when a six beside them does. A ball that only goes along because of its colour leaves them where they are.
- **Locked in.** Eight-balls come down the moment they get to your table. If you have a piece in the air, it hangs there and can't be moved until they have settled. That happens once for a piece at most: what comes after that, or more than 12 at once, waits at the top of the table until the piece has landed.
- With more than two, attacks go around the room, so nobody is picked on.
- After two and a half minutes the house wants its tables back, and sends eight-balls to everybody, more and more of them.

## How it fits together

```
rack.ts              the hex table: places, rolling, sixes and shapes
table.ts             one player's table, a tick at a time: (table, act) -> table
match.ts             everybody's tables: attacks, places, speed, the house
monty.ts             the computer: looks at every place a piece can go
gestures.ts          what one finger means
devices.ts           keys and gamepads; which device is which player
wire.ts              what the phone and the screen say, checked on arrival
results.ts           how the last game went, and who has won how many
results-table.ts     the same as a table, for both pages
layout.ts            where up to eight tables stand
balls.ts, hall.ts    pictures of the balls, the carpet and the tables
view.ts              canvas drawing: balls that glide, pops, attacks in flight
text.ts, sound.ts, music.ts
screen.ts, phone.ts  the two pages; main.ts picks one from the link
```

Pairing, seats and rollback come from [src/motion](../../src/motion/README.md), through `startPlayer`, the phone page for games without motion.

**The grid.** A place is `x` in half balls and a row, and exists where the two add up to an even number. That makes the six neighbours the same everywhere, without special cases for odd rows. A ball stays only where two others or a cushion hold it, so there are never holes in a pile.

**The match on every phone.** The screen decides, but each phone runs the whole match too. It does what its own finger does at once, and slots in what the others did when it hears of it. About once a second the screen says how things really were half a second ago, and the phone goes on from there. Moves carry the time they were made at, and the screen replays from there. Run `stats`, then `lag 100`, to see it.

## Limits

- What shapes send, the speeds and Monty's levels were set by letting Monty play itself. They need people.
- It has only been played with simulated phones so far.
- Monty only plays somebody who is alone. It doesn't fill empty tables.
