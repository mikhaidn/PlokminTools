# Mini Golf

Nine holes with phones as the putters, for up to eight. **Take turns:** one putt each, round and round until everybody is in, with a phone each or one to pass around. **All at once:** everybody plays the hole at the same time, each in their own view, and nobody waits. A round is 3, 6 or 9 holes, and the next one goes on where the last one stopped. Fewest putts wins.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code; the first phone is player 1.
2. Tap **Pick up the putter**, allow motion, point the top edge at the screen and tap to centre.
3. Wrap your whole hand around the phone. It never has to let go.
4. **Aim:** let the phone hang like a putter and tap it anywhere. That is straight ahead. Turn around with it, and the dotted line turns too. Keep turning, and the view comes around the ball with you. Another tap centres it again.
5. **Putt:** after the beep, swing back and through. Stand facing the screen or side-on, left- or right-handed.

- **How hard** is how fast the phone comes back through the place it rested. That is where the ball is, so it leaves at that moment.
- **The line is never locked.** Turning as you swing still turns it, apart from the first five degrees, which every swing has by itself.
- **Or aim by pointing:** point the phone where the ball should go, hold still until it beeps, and lower it. From there it turns with you as well.
- A slow practice swing doesn't count.
- **Turn left** and **Turn right** walk you around the ball, for bank shots and corners. After each putt you face the cup, or the way there if it is around a corner.
- **Slopes:** the arrows on the green point downhill.
- **Water** costs one putt, and the ball goes back. After six putts you pick up and write down seven.
- **Feels off?** Tap **Tune my putt** on the phone and make three normal putts. They become medium ones, about four metres on the flat.
- No motion sensors, or only one phone? Pull back on the screen like a catapult and let go. No phone? <kbd>←</kbd> <kbd>→</kbd> aim, <kbd>Q</kbd> <kbd>E</kbd> turn, and <kbd>Space</kbd> starts the swing and strikes.
- **Gamepad?** The left stick or the cross aims, a little for a hair’s breadth, and <kbd>LB</kbd> and <kbd>RB</kbd> turn you around the ball. Hold <kbd>A</kbd> to swing back, let go to putt. <kbd>B</kbd> lets the putter hang again.
- Somebody slow, or gone? `skip` picks up for whoever is up, and the lobby's host has it in the menu.

## How it fits together

```
course.ts              the nine holes: a kerb, a height for every place, and what is in the way
ball.ts                a ball on a green: slopes, kerbs, posts, sand, water, the cup
game.ts                pure rules: (state, inputs) -> state at 120 Hz; whose turn, the card
putter.ts              hang, turn, swing back, swing through -> { power, aim }; pulling back on glass
gamepad.ts             the same from a gamepad
layout.ts, text.ts     how views share the screen; every word on the screen and the phones
gl.ts, view.ts         a small WebGL painter, and the course drawn with it
screen.ts, golfer.ts   the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**The ball.** It rolls the way a real one does: a steady drag from the felt, five sevenths of gravity down a slope, so twice the speed goes four times as far. The cup is a hole and not a zone: a ball falls while it crosses, and drops in if it has fallen far enough by the other side. Otherwise it has to climb out over the edge, which bends it or spins it round the rim. Ball and cup are nearly twice real size, to be seen from a sofa. There is no chance in it, which rollback needs.

**Balls don't touch each other.** Everybody tees off from the same spot, and nobody should lose a hole to somebody else's putt.

**The putt.** It has to start from rest, which is what makes a gentle one readable, and keeps lowering the arm from counting. The push towards the screen that some people make before they swing back is ignored.

**Turning and swinging** come from the same phone, so each movement is split in two: what it turns about "up" aims, and the rest swings. That is why turning back and forth over the ball never strikes it. Hanging the phone down isn't enough to begin, because people stand like that while they wait. It takes a tap, or pointing first.

**The windmill** is the only hole where timing matters. A blade fills the gate for about a third of the time. Putts allow for a slow TV (`screenDelay()`).

## Add a hole

Add it to `HOLES` in `course.ts`. The drawing, the physics and the kerbs come from the same shapes. `height` has to be smooth, and level at the tee and the cup. `way` is where to look when the cup can't be seen from everywhere. The tests want a putt that goes in from the tee, and make sure no ball ever leaves the green.

## Limits

- Until somebody tunes it, their putt is read by `STANDARD_PUTTER` in `putter.ts`, whose speed is an estimate.
- It needs WebGL 2, which every current browser has.
- One screen for everyone, as in the other games.
