# Meltdown

Spring has come to the meadow, which is bad news for a snowman. It is still cold at the top. He has no legs, but he has an ice hammer. Alone or as a race, in the spirit of *Getting Over It with Bennett Foddy*, with a climber and mountains of its own.

- **The hammer follows your hand.** When its head is against something, he moves instead: hook an edge and pull, or push down to go up. Slowly, he climbs onto the hammer. Quickly, he flies.
- There are no checkpoints. Where he is on each mountain gets kept every second and when you leave, in the middle of a fall too.
- The head grips turf, rock, wood and snow. It hardly grips ice.

| | Top | |
| --- | --- | --- |
| Nursery Slope | 10 m | Easy. Wide steps, and a slip costs you one of them. |
| Timber Hill | 18 m | Medium. Logs, planks and a lookout, with a shelf under most of it. |
| The Peak | 28 m | Hard. Nothing catches you, and the last of it is ice. |

| | How |
| --- | --- |
| Point | The hammer points straight at your finger, and its head is a little closer to him, so you can see it. Touch somewhere else and it swings there. |
| Drag | A thumb anywhere on the screen. Only how far it goes counts, so it never has to be over him, and you can lift it and go on. |
| Tilt | The hammer rolls to where a marble on the screen would. 20° is as far as it goes. **Recenter** makes how you hold the phone now the middle. |
| Mouse | The hammer goes to the pointer. |

The slider between climbs says how far the hammer goes for how little. Commands: `climb`, `pause` (<kbd>Esc</kbd>), `mountain <nursery | timber | peak>`, `recenter`, `controls <point | drag | tilt>`, `sensitivity <0.5-2>`, `start-over`, `mute`.

## A race

In the [Game Lobby](../lobby/README.md), for up to eight. Everybody climbs the same mountain at once, as ghosts: nobody can push anybody. The first at the top wins. When time runs out first, it is whoever last stood still the highest, and nobody wins below a metre. The host chooses the mountain and the minutes.

The big screen shows all of them, as close as it can. Each phone shows its own snowman close up, with the others faintly around him, and has Point, Drag and Tilt. Whoever has a gamepad or keys at the big screen looks at that. People can come in late, and somebody who drops out goes on from where they were.

**Each phone climbs for itself.** It works out its own snowman and says 25 times a second where he is (`wire.ts`), so the hammer never lags behind the thumb. The big screen decides what counts: the clock, who is ahead, and who won (`race.ts`). It passes everybody's places on to all phones, and `echo.ts` turns those into smooth movement, about a tenth of a second late. So somebody who changes the page on their phone can cheat. It is for people in one room.

## How it fits together

```
swing.ts        the feel: body, hammer, arm and grip, at 120 Hz
ground.ts       shapes, and which of their edges are close
mountain.ts     what a mountain is made of; nursery.ts, timber.ts, peak.ts, and mountains.ts has them all
climb.ts        the clock, falls, and the top
tilt.ts         how the phone is held -> where the hammer goes
progress.ts     what is kept between visits
race.ts         the rules of a race
wire.ts         what phones and the big screen say in one
echo.ts         somebody else's snowman, between the times that he is heard of
solve.ts        finds a way up, and writes it to route-<mountain>.ts
follow.ts       plays such a way, no faster than a thumb

climber.ts      a climb as it happens, with its sounds
hand.ts         fingers, sensors, the mouse and sticks -> where the hammer goes
view.ts         draws it; text.ts, sound.ts and music.ts say the rest
solo.ts         the page for one; race-screen.ts and phone-page.ts are the two halves of a race; main.ts picks
```

Everything in the first half is pure, and the same input always gives the same climb.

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

For the hand there are `DRAG` and `LEAD` in `hand.ts`, and `FULL` in `tilt.ts`.

## Change a mountain, or add one

1. Move or add shapes in its `pieces`. What you see is what the hammer gets. Things that can't be touched go in `scenery`, and are drawn without ink. A new one needs a line in `mountains.ts`, and one in the lobby's `games.ts`.
2. Add a place to stand to its `way`. `DRY=1 node tools/meltdown/solve.ts timber 5 8` looks for a way between places 5 and 8.
3. `node tools/meltdown/solve.ts timber` looks for all of it and writes `route-timber.ts`. The unit tests climb by it, so do this after every change to the mountain, and for all of them after a change to the feel.

Standing on the ground, the hammer hooks an edge about 2.6 m up. A good push adds about 3 m.

## Limits

- The solver shows that it can be climbed. How hard and how fair that is, only people can say.
- No swinging a phone in front of a TV, and no race without the lobby.
