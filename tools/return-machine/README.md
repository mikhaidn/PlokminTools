# Return Machine

A prototype of phone-as-controller sports: one big screen, a phone each as the racket, two games (**Return serves**, for one, and **Wall rally**, for one or two), and rollback so a swing counts from the moment you made it, not the moment it arrived.

## Play

1. Open the page on a laptop or TV and scan the code with your phone.
2. Tap **Pick up the racket**, allow motion, point the top edge at the court and tap to centre.
3. Start from either device. Swing as the ball reaches you.

**Only one phone?** Open the page on it, press Start and swipe on the court as the ball reaches you. Upwards is topspin, downwards backspin, a bent swipe curves, and a tap is a flat swing. You walk to the ball by yourself.

- **Hold the racket on the side you want to hit from.** You line up with the ball on that side, so left or right of your body is your choice.
- **Timing steers.** Early pulls the ball across the court, late sends it down your side. Far off and you mishit or miss.
- **Speed of the swing** sets pace and depth. Flat out needs topspin to stay in.
- **Swinging up** the back of the ball gives topspin, down gives backspin, which floats and drops short.
- **Rolling your wrist** through the swing curves the ball that way.
- No motion sensors, or permission declined? The phone becomes a swipe pad; bend the swipe to curve the ball. No phone? Swipe or click on the court, or <kbd>Space</kbd> and the arrow keys.
- **Feels off?** Tap **Tune my swing** on the phone and make four normal swings. They become medium, flat and straight, and taking the racket back stops counting. If it is still off, **Copy my last swings** gives a text to paste into a chat.
- On a TV that lags, play a set and accept the offer to allow for it, or run `screen-lag 80`.

**Wall rally.** Hit the wall above the line, and the ball must land in the court; the other player then takes it before its second bounce. First to 7. The second phone to scan the code becomes player 2. Alone, you have three misses to build the longest rally you can.

To see rollback work, open ⌘K and run `stats`, then `lag 200`: swings now arrive a fifth of a second late and still count exactly as you swung them.

## How it fits together

The phone pairing, clock, swing detection and rollback are shared with other games: see [src/motion](../../src/motion/README.md).

```
tennis/              pure rules: (state, inputs) -> state at 120 Hz
  physics.ts, sim.ts ball flight, contact, the serve-return game
  wall.ts            the wall game
  game.ts            whichever of the two is on
  view.ts            canvas drawing
screen.ts, racket.ts the two pages; main.ts picks one from the link
```

**A swing, end to end.** The phone spots the peak of a swing, converts its time to the screen's clock and sends it. The screen files it 20 ticks before that peak, always in the past, drops every state since and replays them with the racket moving. If the ball was there, it was hit. The drawn ball slides from the old path to the new one over about 70 ms.

## Limits

- Until somebody tunes it, their swing is read by `STANDARD_SWING` in `src/motion/swing.ts`, whose numbers are estimates.
- Two players share one screen. The simulation runs there only, so two screens playing each other would need inputs exchanged both ways and maths that agrees across browsers.
