# Meltdown

Spring has come to the meadow, which is bad news for a snowman. It is still cold at the top, 28 m up. He has no legs, but he has an ice hammer. For one, in the spirit of *Getting Over It with Bennett Foddy*, with a climber and a mountain of its own.

- **The hammer follows your hand.** When its head is against something, he moves instead: hook an edge and pull, or push down to go up. Slowly, he climbs onto the hammer. Quickly, he flies.
- **Nobody catches you.** There are no checkpoints. Where he is gets kept every second and when you leave, in the middle of a fall too.
- The head grips turf, rock, wood and snow. It hardly grips ice.

| | How |
| --- | --- |
| Drag | A thumb anywhere on the screen. Only how far it goes counts, so it never has to be over him, and you can lift it and go on. |
| Tilt | The hammer rolls to where a marble on the screen would. 20° is as far as it goes. **Recenter** makes how you hold the phone now the middle. |
| Mouse | The hammer goes to the pointer. |

The slider between climbs says how far the hammer goes for how little. Commands: `climb`, `pause` (<kbd>Esc</kbd>), `recenter`, `controls <drag or tilt>`, `sensitivity <0.5-2>`, `start-over`, `mute`.

## How it fits together

```
swing.ts      the feel: body, hammer, arm and grip, at 120 Hz
ground.ts     shapes, and which of their edges are close
mountain.ts   the mountain, as shapes, and places on the way up
climb.ts      the clock, falls, and the top
tilt.ts       how the phone is held -> where the hammer goes
progress.ts   what is kept between visits
view.ts       draws it; text.ts and sound.ts say the rest
solve.ts      finds a way up, and writes it to route.ts
follow.ts     plays such a way, no faster than a thumb
main.ts       the page
```

Everything but `view.ts`, `sound.ts` and `main.ts` is pure, and the same input always gives the same climb.

**The arm is a motor, not a spring.** It wants the hammer where the hand is, but only so fast (`QUICKEST`) and only so hard (`STRENGTH`). Whatever pushes the head pushes him the other way. That is all there is to climbing.

**Tilt can't drift.** It only looks at which way is down, never at north.

## Change how it feels

All of it is at the top of `swing.ts`:

| | More of it |
| --- | --- |
| `QUICKEST` | He flies higher and further |
| `STRENGTH` | He starts quicker, and hangs on from further away |
| `EAGER` | The hammer sticks closer to the hand, and shakes more |
| `GRAVITY` | Everything is heavier and faster |
| `GRIP` | `[his base, the hammer]` for each kind of ground |

For the hand there is `DRAG` in `main.ts` and `FULL` in `tilt.ts`.

## Change the mountain

1. Move or add shapes in `PIECES`. What you see is what the hammer gets. Things that can't be touched are drawn in `behind()` in `view.ts`, without ink.
2. Add a place to stand to `WAY`. `DRY=1 node tools/meltdown/solve.ts 5 8` looks for a way between places 5 and 8.
3. `node tools/meltdown/solve.ts` looks for all of it and writes `route.ts`. The unit tests climb by it, so do this after every change to the mountain or the feel.

Standing on the ground, the hammer hooks an edge about 2.6 m up. A good push adds about 3 m.

## Limits

- The solver shows that it can be climbed. How hard and how fair that is, only people can say.
- Not in the Game Lobby, and no swinging a phone in front of a TV yet.
