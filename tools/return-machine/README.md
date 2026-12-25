# Return Machine

A prototype of phone-as-controller sports: one big screen, a phone each as the racket, three games (**Return serves**, for one, **Wall rally**, for one or two, and **Wall practice**, for as long as you like), and rollback so a swing counts from the moment you made it, not the moment it arrived.

## Play

1. Open the page on a laptop or TV and scan the code with your phone.
2. Tap **Pick up the racket**, allow motion, point the top edge at the court and tap to centre.
3. Start from either device. Swing as the ball reaches you.

**Only one phone?** Open the page on it, press Start and swipe on the court as the ball reaches you. Upwards is topspin, downwards backspin, a bent swipe curves, and a tap is a flat swing. You walk to the ball by yourself.

- **Hold the racket on the side you want to hit from.** You line up with the ball on that side, so left or right of your body is your choice.
- **Timing steers.** Early pulls the ball across the court, late sends it down your side. Far off and you mishit or miss.
- **Speed of the swing** sets pace and depth. Flat out needs topspin to stay in.
- **Swinging up** the back of the ball gives topspin, down gives backspin, which floats, digs in where it lands and sits up.
- **Rolling your wrist** through the swing curves the ball that way.
- No motion sensors, or permission declined? The phone becomes a swipe pad; bend the swipe to curve the ball. No phone? Swipe or click on the court, or <kbd>Space</kbd> and the arrow keys.
- **Gamepad?** <kbd>A</kbd> swings, <kbd>B</kbd> swings hard, <kbd>Y</kbd> is topspin and <kbd>X</kbd> backspin, and the left stick curves the ball. Or flick the right stick: up for topspin, down for backspin, and faster is harder.
- **Feels off?** Tap **Tune my swing** on the phone and make four normal swings. They become medium, flat and straight, and taking the racket back stops counting. If it is still off, **Copy my last swings** gives a text to paste into a chat.
- **On a TV,** use **Check this TV’s delay** once: tap your phone each time a ball lands on a line. Swings then count from what you saw. In the lobby it is in the host’s menu. If you know the number, run `screen-delay 80`.

**Wall rally.** Hit the wall above the line, and the ball must land in the court; the other player then takes it before its second bounce. First to 7. The second phone to scan the code becomes player 2. Alone, you have three misses to build the longest rally you can.

**Wall practice.** No lines, no misses and no end: any ball that comes back is yours again. The view follows you, and the last hit’s speed and spin stay on show.

Here the phone is a **real racket**. It is there all the time, and whatever its face does to the ball happens:

- **Face the ball.** Where the strings point is where it goes. Edge-on, it hits the frame.
- **Hold still** and the ball comes back once, softly. **Punch or swing** to keep it going.
- **Volley:** hold the racket up in front of you, and you take the ball before it bounces.
- **Brush up or down the ball** for spin: the strings grip it.

For the old way, where swings are timed, set **Racket** to **Swings** or run `racket swung`. Without a phone’s motion it is always that way.

To see rollback work, open ⌘K and run `stats`, then `lag 200`: swings now arrive a fifth of a second late and still count exactly as you swung them.

## How it fits together

The phone pairing, clock, swing detection and rollback are shared with other games: see [src/motion](../../src/motion/README.md).

```
tennis/              pure rules: (state, inputs) -> state at 120 Hz
  physics.ts, sim.ts ball flight, contact, the serve-return game
  wall.ts            the wall game, and practice
  arm.ts             a real racket: where the phone's attitude puts it, and the arm that holds it
  strings.ts         a ball on a real racket: face, speed, friction, and the little help there is
  linger.ts          which moment to draw: waiting by the racket, then off the strings
  game.ts            whichever of the two is on
  view.ts            canvas drawing
screen.ts, racket.ts the two pages; main.ts picks one from the link
```

**A swing, end to end.** The phone spots the peak of a swing, converts its time to the screen's clock and sends it. The screen files it 20 ticks before that peak, always in the past, drops every state since and replays them with the racket moving. If the ball was there, it was hit. Any other change to the past slides the drawn ball to its new path over about 70 ms.

**A real racket, end to end.** The phone sends its attitude and how it is being pushed, stamped with the screen's clock. Each one is an input at its own time, less the TV's delay, so late ones are replayed like swings. Between them the racket coasts for at most 4 ticks. The rules guess ahead from the last one, and the picture keeps the ball on the strings until the real one is in. So the delay does not change the rally, and a slow TV only holds the ball a little longer.

**Weight.** Word of a swing comes when the ball is already past the player. So the picture slows down at the racket for a tenth of a second (more on a slow screen), puts the ball back on the strings, holds it there for an instant, and catches up while it flies. The rules don’t know. The same `Contact` in the state dents the ball, jolts the view and marks where it struck, and its `force` sets the sounds and how the phone buzzes.

## Limits

- Until somebody tunes it, their swing is read by `STANDARD_SWING` in `src/motion/swing.ts`, whose numbers are estimates.
- A phone knows how it is turned, not where it is. A real racket's hand is therefore placed from its attitude and helped to the ball, and the elbow is worked out from the hand. Short pushes are felt, slow ones are not.
- How hard a real racket hits and how much help it gets were tuned with made-up hands, not yet with people.
- Two players share one screen. The simulation runs there only, so two screens playing each other would need inputs exchanged both ways and maths that agrees across browsers.
