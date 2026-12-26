# Topping Out

A platform fighter for up to eight at once, on a concrete slab hanging from a crane. Damage doesn't knock anybody out by itself: it makes every hit send them further, until one sends them past the edge of the picture. Three stocks each, and with more than two it is everybody for themselves: the last one standing wins.

It is in the [Game Lobby](../lobby/README.md) too, with room for everybody in the room.

## Play

1. Open the page on a laptop or TV and press <kbd>Enter</kbd>. Alone, you get a **Sandbag** that does nothing back.
2. As soon as somebody else joins, the two of you fight. Join by scanning the code, or by pressing a button on a gamepad or a key on the other half of the keyboard.
3. Up to eight can join. Whoever comes in during a fight is in the next one. Every stage is wider for three or more, and wider again for five or more.

**Two phones and no TV?** Open the page on one of them and scan its code with the other, or send the link. Everybody has the fight and the buttons on their own phone. The first phone has to keep the page open, because it is the one that decides who hit whom.

**With a big screen,** a phone shows the fight too. **Buttons only** gives you larger buttons instead, for when you look at the TV, and the phone remembers it.

**Only one phone?** Open the page on it and press **Practise** or **Target test**. The buttons are on the fight itself, and nothing else is needed. Once it has loaded, it works offline too.

**Stages.** Choose one under **Start**, or on the phone of player 1. In the lobby, the host chooses, and can also make it a short fight with one stock each.

| | |
| --- | --- |
| **Slab** | Planks to jump to, and a beam that slides from side to side |
| **Span** | Wide, flat and bare |
| **Lifts** | Narrower, with platforms that go up and down |
| **Random** | Another one every time |

**Target test** (<kbd>T</kbd>) is always on the Slab. In the lobby, whoever is there alone finds it under **On your own**. It is for one: ten targets around the slab, always in the same places, against the clock. A fall costs only the time it takes. <kbd>R</kbd> starts over, and the best time stays on the device.

| | Phone | Keyboard | Second player | Gamepad |
| --- | --- | --- | --- | --- |
| Move | Left thumb: slide to walk, flick to dash | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> | Arrows | Left stick or cross |
| Hit | Hit, tapped or swiped | <kbd>F</kbd> or <kbd>J</kbd> | <kbd>,</kbd> | A |
| Special | Special, tapped or swiped | <kbd>G</kbd> or <kbd>K</kbd> | <kbd>.</kbd> | B |
| Heavy | Heavy, swiped or held | <kbd>H</kbd> or <kbd>L</kbd> | <kbd>/</kbd> | Right stick |
| Jump | Left thumb: swipe up, short for a hop | <kbd>Space</kbd> | <kbd>;</kbd> | X or Y |
| Shield | Shield, held. Swiped, it rolls or dodges | <kbd>E</kbd> or <kbd>I</kbd> | <kbd>'</kbd> | LB or a trigger |
| Grab | Tap Heavy, or swipe Shield up | Shield and Hit | Shield and Hit | RB |

- **Hit** and **Heavy** change with the stick, and again in the air. A direction and Hit at the same moment is a heavy hit too. Hold it on the ground to wind it up.
- **Holding somebody,** Hit, Heavy or Grab is a knee, and any direction throws them.
- **On a phone,** the direction is where you swipe the button. The left thumb is free to go somewhere else.
- **Special** fires a rivet. Sideways it is a charge, up is the winch, which flies the way the stick points, and down is a flash of the welder.
- **Getting back.** One more jump in the air, then the winch. The edges with stripes can be caught, once you are falling. The winch takes hold of one as far away as it flies, wherever it is aimed. Hold down if you would rather it did not.
- **Shield** wears down, and breaks. With the stick it rolls or dodges. In the air it is a dodge in any direction.

A gamepad can be paired with the big screen's device or with a phone. In the [lobby](../lobby/README.md), both work too.

### With more than two

- One swing hits everybody it reaches. A rivet stops at the first person in its way.
- An edge has room for one. Between two people, whoever hangs there keeps it. In a crowd, the next one to reach it takes it from them.
- Nobody else can hit somebody who is being held, but a hit on whoever holds them lets them go.
- Everybody has their name over their head. Whoever flies far past the slab is an arrow at the edge of the picture, so that the rest stays large enough to see.
- Once two phones are in, a keyboard joins with a hit, not with an arrow key or Space. A phone takes the place of a keyboard nobody has touched for 20 seconds.

### For people who have done this before

- Tap jump for a hop, hold it for a jump. Down while falling falls faster. Down on a plank drops through it.
- An air dodge into the ground slides. Straight out of a jump, sideways is enough. On a phone, swipe diagonally down: the flatter, the further it goes. In the air, the left thumb only steers and fast falls.
- A rivet that is out before you land costs no landing time. Nor does a move in the air that has not begun to hit, or is almost over.
- The crouch before a jump can become a grab, the winch or an upwards heavy hit.
- Shield up to 8 ticks before landing halves the landing of a move. A white flash says it worked.
- Shield before hitting the ground out of a tumble lands you on your feet, or rolls with the stick.
- The welder's flash hits on its first tick and can be jumped out of.
- Pushing the stick across the way you're flying bends it by up to 18 degrees. Ducking takes a third off a hit.
- `boxes` in the command palette shows where hits land. Against the Sandbag, hits in a row it couldn't have got out of are counted. <kbd>R</kbd> puts it back.

## How it fits together

```
rules.ts, site.ts    what everything agrees on; the stages, in three sizes each
stages.ts            the pictures to choose one from
moves.ts             every hit as data: when, where, how hard
fight.ts             pure rules: (state, inputs) -> state at 60 Hz
devices.ts           keys and gamepads as a pad; which device is which player
gestures.ts          what thumbs on glass mean: points and times -> pads
thumbs.ts            the left half and the four buttons, drawn and wired up
targets.ts           target test: where they are, and the time
wire.ts              what the phone and the screen say, checked on arrival
pack.ts              the whole fight as a message, for the phones that run it too
rig.ts               a pose for every tick of everything
view.ts              canvas drawing: site, people, camera, sparks
hud.ts               the cards and calls over it, on the big screen and on a phone
text.ts, sound.ts    words and noises
screen.ts, phone.ts  the two pages; main.ts picks one from the link
```

Pairing, seats and rollback come from [src/motion](../../src/motion/README.md), through `startPlayer`, the phone page for games without motion.

**Late presses.** A controller's state goes out whenever it changes, stamped with the screen's clock. The screen files it under the tick it was made in and replays from there. The simulation runs one tick ahead of what is drawn, so even a key on the same computer goes through rollback, and nothing waits for the next tick. When a late press moves somebody, they are drawn sliding there. Run `stats`, then `lag 100`, to see it.

**The fight on a phone** is a second copy, run by the phone. It does what your thumbs do at once and slots in the others' presses when they arrive, so your own fighter never waits for the network. The screen has the last word, and says about once a second how things were.

**Gestures** are only clear once they are under way, so they are dated back to when the thumb began, and rollback does the rest. The left thumb, the jumps it makes and the right thumb are three separate streams, so that one can be dated back past another.

**On a TV,** use **Check this TV's delay** once. Presses then count from what was on the screen, up to 120 ms back, so a move comes up already under way instead of late. Presses on a phone that shows the fight don't need that, and count from when they were made.

## Limits

- The numbers in `moves.ts` and at the top of `fight.ts` were set by calculation and scripted fights. They need people.
- There is one fighter, in eight colours, and three places to fight, in three sizes each. No teams.
- With more than two it has only been played by scripts, not by people.
- Some keyboards miss keys when many are down at once, which two people sharing one will notice.
- There is no computer opponent.
