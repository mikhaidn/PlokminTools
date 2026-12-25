# Mini Golf

Nine holes with phones as the putters, for up to eight. **Take turns:** one putt each, round and round until everybody is in, with a phone each or one to pass around. **All at once:** everybody plays the hole at the same time, each in their own view, and nobody waits. A round is 3, 6 or 9 holes, and the next one goes on where the last one stopped. Fewest putts wins.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code; the first phone is player 1.
2. Tap **Pick up the putter**, allow motion, point the top edge at the screen and tap to centre.
3. Wrap your whole hand around the phone. It never has to let go.
4. **Aim:** let the phone hang like a putter. The club on the screen goes where the phone goes, so turn around to turn the dotted line. Keep turning, and the view comes around the ball with you. A tap anywhere on the phone makes this straight ahead.
5. **Practise:** swing as often as you like. The club is only a shade and goes through the ball, and the dots show how far that would have rolled.
6. **Putt:** hold your thumb on the phone. It beeps and the club turns solid: the next swing counts. Lift the thumb and it is practice again, even halfway through a swing. Stand facing the screen or side-on, left- or right-handed.

- **How hard** is how fast the phone comes back through the place it last hung still. That is where the ball is, so it leaves at that moment.
- **The line is never locked.** Turning as you swing still turns it, apart from the first five degrees, which every swing has by itself.
- **Every putt wants its own press.** A thumb that was down before your turn, or since the last putt, doesn't count.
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
putter.ts              the live club, and what a swing with it does -> { power, aim }; pulling back on glass
gamepad.ts             the same from a gamepad
layout.ts, text.ts     how views share the screen; every word on the screen and the phones
gl.ts, view.ts         a small WebGL painter, and the course drawn with it
screen.ts, golfer.ts   the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**The ball.** It rolls the way a real one does: a steady drag from the felt, five sevenths of gravity down a slope, so twice the speed goes four times as far. The cup is a hole and not a zone: a ball falls while it crosses, and drops in if it has fallen far enough by the other side. Otherwise it has to climb out over the edge, which bends it or spins it round the rim. Ball and cup are nearly twice real size, to be seen from a sofa. There is no chance in it, which rollback needs.

**Balls don't touch each other.** Everybody tees off from the same spot, and nobody should lose a hole to somebody else's putt.

**The putt.** It starts from where the phone rested, which is what makes a gentle one readable. The push towards the hole that some people make before they swing back is ignored.

**A live club.** The phone works out where the club is and sends that sixty times a second on the fast channel, so what is drawn and what strikes can't disagree. The ball is where the phone last hung still, and it moves there again if the phone hangs still somewhere else. Each movement is split in two: what it turns about "up" aims, and the rest swings. That is why turning back and forth over the ball never strikes it. Which way is ahead in the room is learned from the swings, because a phone's idea of north drifts.

**The thumb** has to be down before the club comes forward. A hand that tightens its grip on the way through would otherwise turn practice into a putt. Fingers that reach around the edge of the glass don't count either.

**The windmill** is the only hole where timing matters. A blade fills the gate for about a third of the time. Putts allow for a slow TV (`screenDelay()`).

## Add a hole

Add it to `HOLES` in `course.ts`. The drawing, the physics and the kerbs come from the same shapes. `height` has to be smooth, and level at the tee and the cup. `way` is where to look when the cup can't be seen from everywhere. The tests want a putt that goes in from the tee, and make sure no ball ever leaves the green.

## Limits

- Until somebody tunes it, their putt is read by `STANDARD_PUTTER` in `putter.ts`, whose speed is an estimate.
- It needs WebGL 2, which every current browser has.
- One screen for everyone, as in the other games.
