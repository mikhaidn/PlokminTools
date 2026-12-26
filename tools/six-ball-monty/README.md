# 6 Ball Monty

A puzzle battle for up to eight in a pool hall. Balls come down three at a time and roll into place. Six of a colour that touch are gone, and six in a **shape** send eight-balls to somebody else's table. The last one under the line wins.

It is in the [Game Lobby](../lobby/README.md) too, with a table for everybody in the room.

## Play

1. Open the page on a laptop or TV and press <kbd>Enter</kbd>. Alone, you play **Monty**, the computer, who is calm, keen or fierce. Or choose **Practice**.
2. As soon as somebody else joins, you play each other. Join by scanning the code, or by pressing a button on a gamepad or a key on the other half of the keyboard.
3. Everybody gets the same balls in the same order.

**With a phone,** your own table is on it too, so you can look at your thumb or at the big screen. **Only one phone?** Open the page on it and press **Play Monty**. Once it has loaded, it works offline too.

| | Phone | Keyboard | Second player | Gamepad |
| --- | --- | --- | --- | --- |
| Move | Slide | <kbd>A</kbd> <kbd>D</kbd> | <kbd>←</kbd> <kbd>→</kbd> | Stick or cross |
| Turn | Tap. The left half turns back | <kbd>W</kbd>, back <kbd>Q</kbd> | <kbd>↑</kbd>, back <kbd>,</kbd> | A, back B |
| Hurry | Pull down | <kbd>S</kbd> | <kbd>↓</kbd> | Down |
| Drop | Flick down | <kbd>Space</kbd> | <kbd>/</kbd> or <kbd>Enter</kbd> | Up or Y |

## Shapes

| | | Sends |
| --- | --- | --- |
| **Triangle** | Three, two and one | 4 |
| **Line** | Six in a row, flat or slanted | 6 |
| **Hexagon** | Six around anything at all | 8, and the **switch**: their coloured balls all change places |

- Six that touch in any other way only make room. More than six is fine, as long as a shape is in there.
- A dashed ring on the table is a spot where one more ball finishes a shape.
- What falls after a pop can pop again. Every pop before it in the chain adds 2 to what a shape sends.
- **Defence.** A shape turns back what is on its way to you first, and sends only what is left. The balls that are coming wait at the top of your table, and don't come down right after you popped something.
- **Eight-balls** belong to nobody's six. They go when something beside them does.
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
layout.ts            where up to eight tables stand
balls.ts, hall.ts    pictures of the balls, the carpet and the tables
view.ts              canvas drawing: balls that glide, pops, attacks in flight
text.ts, sound.ts, music.ts
screen.ts, phone.ts  the two pages; main.ts picks one from the link
```

Pairing, seats and rollback come from [src/motion](../../src/motion/README.md), through `startPlayer`, the phone page for games without motion.

**The grid.** A place is `x` in half balls and a row, and exists where the two add up to an even number. That makes the six neighbours the same everywhere, without special cases for odd rows. A ball stays only where two others or a cushion hold it, so there are never holes in a pile.

**Two copies of a table.** The screen decides. The phone does what its own finger does at once, goes on by itself between messages, and does the moves that the screen has not seen yet again on top of every new one. What depends on anybody else, such as the next piece or eight-balls coming down, it waits for. Moves carry the time they were made at, and the screen replays from there. Run `stats`, then `lag 100`, to see it.

## Limits

- What shapes send, the speeds and Monty's levels were set by letting Monty play itself. They need people.
- It has only been played with simulated phones so far.
- Monty only plays somebody who is alone. It doesn't fill empty tables.
