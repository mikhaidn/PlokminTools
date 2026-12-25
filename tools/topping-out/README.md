# Topping Out

A platform fighter for two, on a concrete slab hanging from a crane. Damage doesn't knock anybody out by itself: it makes every hit send them further, until one sends them past the edge of the picture. Three stocks each.

It is in the [Game Lobby](../lobby/README.md) too, for the next two in line.

## Play

1. Open the page on a laptop or TV and press <kbd>Enter</kbd>. Alone, you get a **Sandbag** that does nothing back.
2. As soon as somebody else joins, the two of you fight. Join by scanning the code, or by pressing a button on a gamepad or a key on the other half of the keyboard.

**Only one phone?** Open the page on it. The buttons are on the fight itself.

| | Phone | Keyboard | Second player | Gamepad |
| --- | --- | --- | --- | --- |
| Move | Left thumb | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> | Arrows | Left stick or cross |
| Hit | Hit | <kbd>F</kbd> or <kbd>J</kbd> | <kbd>,</kbd> | A |
| Special | Special | <kbd>G</kbd> or <kbd>K</kbd> | <kbd>.</kbd> | B |
| Heavy | Heavy | <kbd>H</kbd> or <kbd>L</kbd> | <kbd>/</kbd> | Right stick |
| Jump | Jump | <kbd>Space</kbd> | <kbd>;</kbd> | X or Y |
| Shield | Shield | <kbd>E</kbd> or <kbd>I</kbd> | <kbd>'</kbd> | LB or a trigger |
| Grab | Slide from Shield to Hit | Shield and Hit | Shield and Hit | RB |

- **Hit** and **Heavy** change with the stick, and again in the air. Hold Heavy on the ground to wind it up.
- **Special** fires a rivet. Sideways it is a charge, up is the winch, which flies the way the stick points, and down is a flash of the welder.
- **Getting back.** One more jump in the air, then the winch. The edges with stripes can be caught, once you are falling.
- **Shield** wears down, and breaks. With the stick it rolls or dodges. In the air it is a dodge in any direction.

A gamepad can be paired with the big screen's device or with a phone. In the [lobby](../lobby/README.md), both work too.

### For people who have done this before

- Tap jump for a hop, hold it for a jump. Down while falling falls faster. Down on a plank drops through it.
- An air dodge into the ground slides. Straight out of a jump, sideways is enough.
- Shield up to 8 ticks before landing halves the landing of a move. A white flash says it worked.
- Shield before hitting the ground out of a tumble lands you on your feet, or rolls with the stick.
- The welder's flash hits on its first tick and can be jumped out of.
- Pushing the stick across the way you're flying bends it by up to 18 degrees. Ducking takes a third off a hit.
- `boxes` in the command palette shows where hits land. Against the Sandbag, hits in a row it couldn't have got out of are counted. <kbd>R</kbd> puts it back.

## How it fits together

```
rules.ts, site.ts    what everything agrees on; the slab and its planks
moves.ts             every hit as data: when, where, how hard
fight.ts             pure rules: (state, inputs) -> state at 60 Hz
devices.ts           keys and gamepads as a pad; which device is which player
thumbs.ts            the stick and buttons on glass
wire.ts              what the phone and the screen say, checked on arrival
rig.ts               a pose for every tick of everything
view.ts              canvas drawing: site, people, camera, sparks
text.ts, sound.ts    words and noises
screen.ts, phone.ts  the two pages; main.ts picks one from the link
```

Pairing, seats and rollback come from [src/motion](../../src/motion/README.md), through `startPlayer`, the phone page for games without motion.

**Late presses.** A controller's state goes out whenever it changes, stamped with the screen's clock. The screen files it under the tick it was made in and replays from there. The simulation runs one tick ahead of what is drawn, so even a key on the same computer goes through rollback, and nothing waits for the next tick. When a late press moves somebody, they are drawn sliding there. Run `stats`, then `lag 100`, to see it.

**On a TV,** use **Check this TV's delay** once. Presses then count from what was on the screen, up to 120 ms back, so a move comes up already under way instead of late.

## Limits

- The numbers in `moves.ts` and at the top of `fight.ts` were set by calculation and scripted fights. They need people.
- One screen for both players. There is one fighter, in two colours, and one place to fight.
- Some keyboards miss keys when many are down at once, which two people sharing one will notice.
- There is no computer opponent.
