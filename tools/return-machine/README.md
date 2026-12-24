# Return Machine

A prototype of phone-as-controller sports: a serve machine on the big screen, your phone as the racket, and rollback so a swing counts from the moment you made it, not the moment it arrived.

## Play

1. Open the page on a laptop or TV and scan the code with your phone.
2. Tap **Pick up the racket**, allow motion, point the top edge at the court and tap to centre.
3. Start from either device. Swing as the ball reaches you.

- **Timing steers.** Early pulls the ball across the court, late sends it down your side. Far off and you mishit or miss.
- **Speed of the swing** sets pace and depth. Flat out needs topspin to stay in.
- **Swinging up** the back of the ball gives topspin, down gives slice.
- No motion sensors, or permission declined? The phone becomes a swipe pad. No phone? Click, or <kbd>Space</kbd>, <kbd>↑</kbd> and <kbd>↓</kbd>.
- On a TV that lags, play a set and accept the offer to allow for it, or run `screen-lag 80`.

To see rollback work, open ⌘K and run `stats`, then `lag 200`: swings now arrive a fifth of a second late and still count exactly as you swung them.

## How it fits together

```
engine/              knows nothing about tennis
  rollback.ts        snapshots, late inputs, replay
  clock.ts           the phone stamps swings on the screen's clock
  swing.ts, quat.ts  motion or a swipe -> { when, power, lift }
  protocol.ts        what a controller and a screen say; validated on arrival
  link.ts            WebRTC: a lossy channel for attitude, a reliable one for swings
  room.ts, mqtt.ts   pairing; qr.ts draws the code
tennis/              pure rules: (state, inputs) -> state at 120 Hz
  physics.ts, sim.ts ball flight, serves, contact, scoring
  view.ts            canvas drawing
screen.ts, racket.ts the two pages; main.ts picks one from the link
```

**A swing, end to end.** The phone spots the peak of a swing, converts its time to the screen's clock and sends it. The screen files it 20 ticks before that peak, always in the past, drops every state since and replays them with the racket moving. If the ball was there, it was hit. The drawn ball slides from the old path to the new one over about 70 ms.

**Pairing.** The code holds a random secret. Both devices derive a topic and an AES key from it and swap WebRTC offers through three public MQTT brokers at once. The brokers see a random topic, ciphertext and your IP address, as any website does. Google's public STUN server helps the devices find each other. After that everything runs directly between them. Pages in the same browser pair without the internet.

## Limits

- No TURN relay: a phone on mobile data and a screen on a strict network may not connect. The same Wi-Fi is the intended setup.
- Swing thresholds (`START`, `PEAK`, `FULL` in `engine/swing.ts`) are estimates, not yet tuned on real phones.
- One racket at a time. The simulation runs on the screen only, so two screens playing each other would need inputs exchanged both ways and maths that agrees across browsers.
- Motion sensors need HTTPS, so a phone can't use a plain `npm run dev` address on your network.
