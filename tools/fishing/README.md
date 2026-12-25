# Fishing

One lake, one pier and up to eight rods, all at once. A game lasts 1, 2 or 3 minutes, and the most kilos wins.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code. Or pick Fishing in the [Game Lobby](../lobby/).
2. Tap **Pick up the rod**, allow motion, point the top edge at the screen and tap to centre.
3. **Cast.** Hold your thumb on the phone, tip it back, flick it forward and lift the thumb. Your hand never lets go. The line goes where the dotted line points, and a faster flick goes further.
4. **Wait.** Shadows are fish: the bigger the shadow, the heavier the fish, and the big ones keep far out. A fish that is close enough comes to look. Winding slowly tempts it sooner.
5. **Bite.** The phone turns yellow, and the float goes under. Pull the phone up, or start winding.
6. **Wind** the reel with a finger, round and round, either way, while the phone is green.
7. **When it turns red, the fish is pulling.** Stop winding or the line snaps. Lean the phone the way the arrow points and the fish gives up sooner.

Late in the game a sturgeon turns up, once. When the time is up, whoever has a fish on gets ten more seconds to land it.

- **Casts too short or too long?** Tap **Tune my cast** and flick three times the way you normally do.
- **Only one phone?** Open the page on it. Pull down and flick up to cast, and wind the reel on the screen.
- **No phone?** <kbd>←</kbd> <kbd>→</kbd> aim and lean, <kbd>Space</kbd> starts the cast and lets go, and <kbd>↓</kbd> winds.
- **Gamepad?** The left stick or the cross aims, and leans against a fish. Hold <kbd>A</kbd> while the power climbs and falls, and let go to cast. Press it when a fish bites. Wind with the right trigger, the further the faster, or by taking the right stick round and round.
- Anybody who joins in the middle gets a place on the pier at once.

## How it fits together

```
fish.ts               the kinds of fish: weight, size, where they live, how hard they fight
lake.ts               pure rules: (state, inputs) -> state at 60 Hz
rod.ts                motion and fingers -> casts, pulls, leaning and turns of the reel
gamepad.ts            the same from a gamepad
text.ts               every word on the screen and the phones
view.ts               canvas drawing
reel.ts               the dial, on a phone or on the lake itself
screen.ts, angler.ts  the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**Letting go.** The line leaves when the thumb does, but the flick decides how far it goes. Its fastest moment counts, whether the thumb lifts a little before it or up to 0.65 s after. Lifting the thumb without a flick keeps the line in.

**Luck.** All chance comes from one seed, the tick, and whose it is. So a cast that arrives late and rewinds the lake doesn't change what the others' fish did.

**Balance.** The tests play whole games with simulated people. In two minutes somebody careful lands about ten fish, somebody who also leans about thirteen, and somebody who never stops winding one or two.

## Limits

- The flick speeds and angles at the top of `rod.ts` are estimates, not yet tried on real phones. That is what tuning is for.
- iPhones can't buzz from a web page, so every cue is a sound and a colour as well.
