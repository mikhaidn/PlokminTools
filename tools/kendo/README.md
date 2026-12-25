# Kendo

Two phones as swords in front of one screen, both moving at once. Three games: a **duel for two**, **sparring** with a practice opponent, and **quick cuts** against the clock.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code; the first phone is player 1.
2. Tap **Pick up the sword**, allow motion, point the top edge at the screen and tap to centre.
3. Start from any device. Wait for "Begin!".

**Only one phone?** Open the page on it and swipe on the dojo to cut. Rest a finger at the top, left or right to guard there. It starts with sparring; a duel for two gives each of you half of the glass.

- **Cut.** Raise the sword and swing it down, or wind up to one side and swing across.
- **Guard.** Level above you covers the head. Upright and leaning left or right covers that side. Pointing ahead covers nothing.
- **Blocked?** You stand open for 0.8 s, and can neither cut nor guard. Strike back if it was you who blocked.
- **Clash.** Cuts made within 83 ms of each other meet, and nobody scores. First to two.
- **Quick cuts.** A bamboo pole springs up with an arrow. Cut the way it points. Your time runs from the pole appearing to the fastest moment of your cut, less the TV's delay if that has been checked.
- No motion sensors? Swipe to cut and rest a finger at the top, left or right to guard. No phone? The arrow keys cut, <kbd>W</kbd> <kbd>A</kbd> <kbd>D</kbd> guard and <kbd>S</kbd> lowers. In a duel the keyboard plays whoever has no phone.
- **Gamepad?** <kbd>A</kbd> cuts down, <kbd>X</kbd> left and <kbd>B</kbd> right, or flick the right stick the way to cut. The left stick or the cross guards: up for the head, left, right.

## How it fits together

```
blade.ts           where the tip points -> cuts and guards
finger.ts          the same from a finger, on a phone's pad or on the dojo
gamepad.ts         the same from a gamepad, on the screen or on a phone
rules.ts, game.ts  what the games share; whichever is on
duel.ts, slice.ts  pure rules: (state, inputs) -> state at 120 Hz
view.ts            canvas drawing, from each player's own eyes
text.ts            every word on the screen and the phones
screen.ts, sword.ts the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**Who was first.** Each phone stamps its cut with the moment the blade was fastest, on the screen's clock. The screen files it under that moment, however late it arrives, and replays from there. A cut lands 217 ms after that moment. In that gap the other player can still get a guard up, and a late message can still turn up before anyone sees the result. Later than that, a point already shown can turn into a clash. Run `stats`, then `lag 300`, to see it happen.

**On a TV,** use **Check this TV’s delay** once, or the host's menu in the lobby. Cuts and guards then count from what people saw. It is shared with the other games, and it uses up part of the 217 ms.

**Left and right.** A cut is named for the way the blade travels as the one cutting sees it, a guard for the side it covers as the one holding it sees it. People face each other, so a cut to my left is stopped by your left.

## Limits

- Cut thresholds (`START`, `PEAK`, `FULL`) and guard angles (`LEAN`, `LEVEL`) in `blade.ts` are estimates, not yet tuned on real phones.
- A phone knows which way it points, not where it is. The picture guesses the hands from the angle.
- One screen for both players, as in Return Machine.
