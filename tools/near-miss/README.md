# Near Miss

A brutally hard climb up an unfinished tower, for one. You are the Rigger or the Glazier from [Topping Out](../topping-out/README.md), with everything they can do, and nobody to fight: only a floor that wants them dead. Get to the hook and it takes you up to the next one.

- **Every trap is the same every time.** What got you once will be there again, at the same moment.
- **An accident costs half a second.** Any press makes it less. A direction you are still holding counts from the first tick, as a walk. Let go and push again while you wait, and it is a run.
- **While you flash, nothing can hurt you.** A dodge goes through saws, nails and live wires.
- What can be hit is smaller than what is drawn, for you and for everything sharp.

The sign counts floors since the last accident. Floors open one by one, for both fighters. The best time on each stays on the device, apart for each of them, as does the best climb of the whole tower from floor 1: fewest accidents first, then time.

| | Keyboard | Gamepad | Phone |
| --- | --- | --- | --- |
| Walk | A direction with <kbd>Shift</kbd> | Left stick, tilted | Left thumb, slid |
| Run | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrows | Left stick, smashed, or the cross | Left thumb, flicked |
| Jump, and once more in the air | <kbd>Space</kbd>, a tap for a hop | X or Y | As in Topping Out |
| Dodge | <kbd>E</kbd> or <kbd>I</kbd> and a direction | LB or a trigger | Shield, swiped |
| Kick off a wall, Glazier only | Away from it and <kbd>Space</kbd> | Away and X or Y | Away and Jump |
| Winch or torch, from floor 5 | Up and <kbd>G</kbd> or <kbd>K</kbd> | Up and B | Special, swiped up |
| Slip, Glazier only, from floor 5 | Sideways and <kbd>G</kbd> or <kbd>K</kbd> | Sideways and B | Special, swiped sideways |
| Rivet or laser, from floor 5 | <kbd>G</kbd> or <kbd>K</kbd> | B | Special, tapped |

Running takes a smash, as in Topping Out: after landing with the direction still held you walk, until you let go and press it again.

On a phone the buttons are where you put them in Topping Out: the layout you chose there counts here too.

<kbd>R</kbd> starts the floor over, and <kbd>Esc</kbd> goes back to the list. `fighter <rigger or glazier>` changes who climbs, between climbs. `floor <1-13>` goes to one that is open, `unlock` opens all of them, and `boxes` shows the grid.

## Floors

| | Asks for | Watch out |
| --- | --- | --- |
| 1 Site induction | Jumping | Running straight off |
| 2 Loose ends | Hopping, not jumping | Concrete with a crack in it |
| 3 Mind your head | Waiting for the right moment | Planks that don't wait |
| 4 Comfort break | Going back the way you came | The toilets |
| 5 The winch is here | The winch, and edges with stripes | The ceiling |
| 6 Live wires | Dodging through | Coming out of a dodge too soon |
| 7 Target practice | Rivets | Nails |
| 8 Fresh glazing | Remembering where the glass is | Glass where you don't want it |
| 9 Night hoist | Lifts | The last two steps |
| 10 Overtime | All of it, and a hook that runs away | What hangs over the plank |
| 11 Wet concrete | Hurrying | Hurrying |
| 12 The long way up | Three screens of everything, with one start | Nails, on the last lift |
| 13 Topping out | Everything | The hook, which is right there |

The Glazier jumps higher, so two floors are built another way for them:

| | Asks for | Watch out |
| --- | --- | --- |
| 3 Off the wall | Jumping off a wall | The small saw between the walls |
| 5 The torch is here | The torch, straight up | Rebar on every wall |

Every wall can be kicked off, once until you land, and so can the steel at either side of the picture. The slip is quick, but saws, wires and walls are looked at all the way along it, so it goes through none of them.

## How it fits together

```
floors.ts            the tower: a map in letters for each floor, and what moves in it
plan.ts              what the letters mean, and where everything is at any tick
climb.ts             pure rules: (state, inputs) -> state at 60 Hz
view.ts              draws a floor, on top of Topping Out's own view
progress.ts          what is kept between visits
text.ts, sound.ts    the foreman, and noises
route.ts, routes.ts  a way up every floor, as text
solve.ts             finds those ways
main.ts              the page
```

**Moving is Topping Out's.** `climb.ts` hands `stepFight` a stage made of whatever is around the builder, one tick at a time, and does the rest afterwards: walls, ceilings, and what kills. So whatever changes in how they move over there, changes here. An edge with stripes is the edge of the slab, as far as the winch knows, and `wall` in the stage says when there is something to kick off.

## Change or add a floor

1. Draw it in `floors.ts`, 30 letters wide and at least 17 high. With more rows, the picture follows them up. `Floor` in `plan.ts` says what they mean.
2. `DRY=1 LOUD=1 node tools/near-miss/solve.ts 14` looks for a way up floor 14, for both. Put `rigger` or `glazier` in front of the number for one of them. It says how long that takes, and how often it still works when the hands are a tick or three off.
3. A way up in under two seconds is usually one you didn't mean. If that is so for only one of them, `instead` in `floors.ts` says what is different for that one. `LEGS=1` looks for a way without Special, to see whether a floor asks for it.
4. Without `DRY=1` it writes `routes.ts`, and the unit tests climb every floor by it. After a change to how the builder moves, record them all again.

## Limits

- Every floor can be climbed, because the solver has done it, with about a fifth of the builder's width to spare. How hard that is for people, only people can say.
- One player. No ghosts, and it isn't in the Game Lobby.
