# Exit, Pursued

A fencing tug-of-war for two, across a paper theatre. One touch settles an exchange. It gives you the right of way: run for the exit on your side while the other one drops in again in front of you. Nobody gets hurt. Whoever is touched swoons, falls through a trapdoor onto a mattress, and comes back on a rope.

It is in the [Game Lobby](../lobby/README.md) too, for the next two in line.

## Play

1. Open the page on a laptop or TV and press <kbd>Enter</kbd>. Alone, you rehearse with the **understudy**: calm, keen or fierce.
2. As soon as somebody else joins, the two of you play. Join by scanning the code, or by pressing a button on a gamepad or a key on the other half of the keyboard.

**Only one phone?** Open the page on it. Both thumbs go on the play itself.

Player 1 leaves on the right, player 2 on the left. There are 3, 5 or 7 sets between the exits. The strip at the top says which one you are in and who may leave it.

| | Phone | Keyboard | Second player | Gamepad |
| --- | --- | --- | --- | --- |
| Walk, run | Left thumb: slide a little, or further | <kbd>A</kbd> <kbd>D</kbd> | <kbd>←</kbd> <kbd>→</kbd> | Left stick, part of the way or all of it |
| Blade up and down | Right thumb: where it is | <kbd>W</kbd> <kbd>S</kbd> | <kbd>↑</kbd> <kbd>↓</kbd> | Up and down |
| Lunge | Right thumb: tap | <kbd>F</kbd> or <kbd>J</kbd> | <kbd>,</kbd> | A or RT |
| Throw the sword | **Throw**, or flick sideways | <kbd>G</kbd> or <kbd>K</kbd> | <kbd>.</kbd> | B |
| Jump | Left thumb: swipe up | <kbd>Space</kbd> | <kbd>/</kbd> | X or Y |
| Duck and crawl, or roll while running | Left thumb: swipe down | <kbd>E</kbd> or <kbd>L</kbd> | <kbd>;</kbd> | LB, RB or LT |

- **Three heights.** A lunge gets through where their blade isn't. Where it is, that is a parry, and it leaves the lunger open.
- **Disarming.** Up close, move your blade into theirs from above or below and it flies out of their hand.
- **Walking** keeps the blade up and stops at the edge of a gap. Running does neither.
- **Getting past.** Roll under a high blade and jump over a low one. Crawling goes under anything but a low one, slowly, with the blade on the floor. Lunge in the air for a kick, which knocks them down.
- **Without a sword** you can shove. Go over one that lies there, on foot or crawling, to pick it up. An arrow points at them while somebody has none. After a few seconds, one comes down from the loft.
- **Gaps** are for jumping over. Falling into one costs you the right of way.
- **The bear** comes after the bow. There is nothing to be done about the bear.

## How it fits together

```
rules.ts, stage.ts   what everything agrees on; the boards, the gaps and the doors
play.ts              pure rules: (state, inputs) -> state at 60 Hz
understudy.ts        what the computer does, as buttons, from the same state
devices.ts           keys and gamepads as a pad; which device is which player
gestures.ts          what thumbs on glass mean: points and times -> pads
thumbs.ts            the two halves of the glass, drawn and wired up
wire.ts              what the phone and the screen say, checked on arrival
puppet.ts            a pose for every tick of everything
sets.ts              the seven painted sets, cut out of paper
view.ts              canvas drawing: theatre, puppets, trapdoors, the bear
track.ts             the strip that says how far it is
text.ts, sound.ts    words and noises
screen.ts, phone.ts  the two pages; main.ts picks one from the link
```

Pairing, seats and rollback come from [src/motion](../../src/motion/README.md), through `startPlayer`, the phone page for games without motion.

**Late presses.** A controller's state goes out whenever it changes, stamped with the screen's clock. The screen files it under the tick it was made in and replays from there. The understudy is part of the rules, with its dice taken from the tick, so it does the same again in a replay. Run `stats`, then `lag 100`, to see it.

**On a TV,** use **Check this TV's delay** once. Presses then count from what was on the screen, up to 120 ms back.

## Limits

- The numbers at the top of `play.ts` were set by calculation and by letting understudies play each other. They need people.
- Two at a time, and one screen for both.
- Some keyboards miss keys when many are down at once, which two people sharing one will notice.
