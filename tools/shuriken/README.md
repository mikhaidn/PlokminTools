# Shuriken

A courtyard at night, full of targets. Up to eight people throw at the same ones at the same time, for 30, 60 or 90 seconds. The first star in a target gets the points, and the most points win.

## Play

1. Open the page on a laptop or TV, and scan the code with every phone. Somebody who joins in the middle of a game is in it at once.
2. Tap **Pick up the star**, allow motion, point the top edge at the screen and tap to centre.
3. Hold the phone in one hand and point it: your mark on the screen follows.
4. Swipe up on it with the other hand to throw. The star goes where the mark was as your finger landed, so the push of the swipe doesn't spoil the aim. A faster swipe is a faster star.

| Hit | Points |
| --- | --- |
| Straw round | 1, 2 or 3, by the ring |
| Ninja, running past | 3 |
| Daruma, small and soon gone | 5 |
| The cat | −3, but never below 0 |

Three hits in a row make each hit worth 1 more, and six 2 more, until a miss or the cat. Being beaten to a target is no miss. The last ten seconds count double, and a star thrown before time is up still counts when it lands.

**Only one phone?** Open the page on it and tap the targets. **No motion sensors?** The phone's screen stands for the big one: slide to aim, lift to throw. **No phone?** Click, or use the arrow keys and <kbd>Space</kbd>. **Gamepad?** The left stick moves your mark, and <kbd>A</kbd> or the right trigger throws.

**Lost your mark?** Point past the edge of the screen for half a second and the screen comes along, or tap **Re-centre**. A phone that was put down takes the height it points at when it is picked up again as the middle.

## How it fits together

```
field.ts               where targets can be, on a wide screen and a tall one
game.ts                pure rules: (state, inputs) -> state at 120 Hz
pointer.ts             pointing -> the mark; a swipe up -> a throw
gamepad.ts             the same from a gamepad
view.ts                canvas drawing
text.ts                every word on the screen and the phones
screen.ts, thrower.ts  the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**Who was first.** A throw is stamped with the moment it was made and filed under it, so a phone on slow Wi-Fi doesn't lose a target to a quicker connection. If its star should have been there first, the points move. A hit target keeps its place for 0.9 s, longer than any throw can be late (0.75 s), so new targets never change their minds.

**On a TV,** use **Check this TV’s delay** once, or the host's menu in the lobby. Throws then count from what people saw. It is shared with the other games.

## Limits

- How far to turn the phone to reach the edge (18 degrees across, 11 up) and the swipe speeds at the bottom of `pointer.ts` are estimates, not yet tuned on real phones.
