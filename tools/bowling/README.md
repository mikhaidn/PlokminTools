# Bowling

Ten-pin bowling with phones as the balls. **Both at once:** two phones, a lane each, and nobody waits. **Take turns:** up to four on one lane, passing a phone around. Or **alone**. Games are 3, 5 or 10 frames, and the last frame always has its extra balls.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code; the first phone is player 1.
2. Tap **Pick up the ball**, allow motion, point the top edge at the screen and tap to centre.
3. Point at the pins. A dotted line on the lane follows the phone.
4. Hold your thumb on the ball. That fixes the line.
5. Swing underarm, and lift your thumb as your hand comes forward. **Keep hold of the phone.**

- **Pace** is how fast your arm came forward. A thumb up to 450 ms late still counts.
- **Hook** is your wrist turning as you let go. The first half of the lane is oiled, so the ball bends late. Slower balls bend more.
- **Swinging across your body** pulls the ball that way. Up to 12 degrees is forgiven.
- **Lifted your thumb without swinging?** The ball stays in your hand.
- With two players and two phones on one lane, each phone bowls only its own player's balls. Otherwise any phone bowls for whoever is up.
- No motion sensors? Flick the ball up the phone's screen: lean the flick to aim, bend it to hook. No phone? <kbd>←</kbd> <kbd>→</kbd> aim, <kbd>A</kbd> <kbd>D</kbd> hook, and <kbd>Space</kbd> starts and stops the power meter. The keyboard bowls for whoever has no phone.

## How it fits together

```
score.ts               ten-pin scoring for any number of frames
pins.ts                the ball, the pins and what happens when they meet
game.ts                pure rules: (state, inputs) -> state at 120 Hz; whose turn, on which lane
hand.ts                grip, swing and release -> { power, aim, hook }
view.ts                canvas drawing, one view per lane
text.ts                every word on the screen and the phones
screen.ts, thrower.ts  the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**Pins.** They move on the floor plan and lean. A pin knocked past its tipping point falls, and while it falls it is as long as a real one, so it takes its neighbours with it. There is no chance in it: the same ball always knocks down the same pins, which rollback needs. The pocket, 6 to 10 cm beside the head pin, strikes about half the time or better, more with a hook, and dead centre hardly ever. The tests hold it to that.

**Late balls.** A throw is stamped with the moment the thumb came up and filed under it, so network delay doesn't move it. One too late to rewind to (0.75 s) still rolls, only later.

## Limits

- The swing speeds, wrist angles and aiming range at the top of `hand.ts` are estimates, not yet tuned on real phones.
- One screen for both players, as in the other games.
