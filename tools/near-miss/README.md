# Near Miss

A brutally hard climb up an unfinished tower, for one. It is [Topping Out](../topping-out/README.md)'s builder, with everything they can do, and nobody to fight: only a floor that wants them dead. Get to the hook and it takes you up to the next one.

- **Every trap is the same every time.** What got you once will be there again, at the same moment.
- **An accident costs half a second.** Any press makes it less. A direction you are still holding counts from the first tick.
- **While you flash, nothing can hurt you.** A dodge goes through saws, nails and live wires.
- What can be hit is smaller than what is drawn, for you and for everything sharp.

The sign counts floors since the last accident. Floors open one by one, and the best time on each stays on the device, as does the best climb of the whole tower from floor 1: fewest accidents first, then time.

| | Keyboard | Gamepad | Phone |
| --- | --- | --- | --- |
| Move | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrows | Left stick or cross | Left thumb |
| Jump, and once more in the air | <kbd>Space</kbd>, a tap for a hop | X or Y | As in Topping Out |
| Dodge | <kbd>E</kbd> or <kbd>I</kbd> and a direction | LB or a trigger | Shield, swiped |
| Winch, from floor 5 | Up and <kbd>G</kbd> or <kbd>K</kbd> | Up and B | Special, swiped up |
| Rivet, from floor 5 | <kbd>G</kbd> or <kbd>K</kbd> | B | Special, tapped |

On a phone the buttons are where you put them in Topping Out: the layout you chose there counts here too.

<kbd>R</kbd> starts the floor over, and <kbd>Esc</kbd> goes back to the list. `floor <1-12>` goes to one that is open, `unlock` opens all of them, and `boxes` shows the grid.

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
| 12 Topping out | Everything | The hook, which is right there |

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

**Moving is Topping Out's.** `climb.ts` hands `stepFight` a stage made of whatever is around the builder, one tick at a time, and does the rest afterwards: walls, ceilings, and what kills. So whatever changes in how they move over there, changes here. An edge with stripes is the edge of the slab, as far as the winch knows.

## Change or add a floor

1. Draw it in `floors.ts`, 30 letters by 17. `Floor` in `plan.ts` says what they mean.
2. `DRY=1 LOUD=1 node tools/near-miss/solve.ts 13` looks for a way up floor 13. It says how long that takes, and how often it still works when the hands are a tick or three off.
3. A way up in under two seconds is usually one you didn't mean.
4. Without `DRY=1` it writes `routes.ts`, and the unit tests climb every floor by it. After a change to how the builder moves, record them all again.

## Limits

- Every floor can be climbed, because the solver has done it, with about a fifth of the builder's width to spare. How hard that is for people, only people can say.
- One player. No ghosts, and it isn't in the Game Lobby.
