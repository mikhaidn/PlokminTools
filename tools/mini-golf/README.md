# Mini Golf

Nine holes with phones as the putters, for up to eight, or with bare hands in front of a camera, for one or two. **Take turns:** one putt each, round and round until everybody is in, with a phone each or one to pass around. **All at once:** everybody plays the hole at the same time, each in their own view, and nobody waits. A round is 3, 6 or 9 holes, and the next one goes on where the last one stopped. Fewest putts wins.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code; the first phone is player 1.
2. Tap **Pick up the putter**, allow motion, point the top edge at the screen and tap to centre.
3. Wrap your whole hand around the phone. It never has to let go.
4. **Aim:** let the phone hang like a putter. The club on the screen goes where the phone goes, so turn around to turn the dotted line. Keep turning, and the view comes around the ball with you.
5. **Practise:** swing as often as you like. The club is only a shade and goes through the ball, and the dots show how far that would have rolled.
6. **Putt:** tap the phone to lock the line. The club turns solid, and the next swing counts. It only sets how hard, so there is no need to swing straight. Another tap unlocks the line, even halfway through a swing. Stand side-on or facing the screen, left- or right-handed.

- **How hard** is how fast the phone comes back through the place it last hung still. That is where the ball is, so it leaves at that moment.
- **Line off to one side** although you face the screen? Tap **Re-centre** with the phone hanging.
- **Lifting the phone** to look at it unlocks the line, so putting it down again can't putt.
- **Turn left** and **Turn right** walk you around the ball, for bank shots and corners. After each putt you face the cup, or the way there if it is around a corner.
- **Slopes:** the arrows on the green point downhill.
- **Water** costs one putt, and the ball goes back. After six putts you pick up and write down seven.
- **Feels off?** Tap **Tune my putt** on the phone and make three normal putts. They become medium ones, about four metres on the flat.
- No motion sensors, or only one phone? Pull back on the screen like a catapult and let go. No phone? <kbd>←</kbd> <kbd>→</kbd> aim, <kbd>Q</kbd> <kbd>E</kbd> turn, and <kbd>Space</kbd> starts the swing and strikes.
- **Gamepad?** The left stick or the cross aims, a little for a hair’s breadth, and <kbd>LB</kbd> and <kbd>RB</kbd> turn you around the ball. Hold <kbd>A</kbd> to swing back, let go to putt. <kbd>B</kbd> lets the putter hang again.
- Somebody slow, or gone? `skip` picks up for whoever is up, and the lobby's host has it in the menu.

## With bare hands

In [Bare Hands](../bare-hands/), or here with **Putt with** set to bare hands. In the Game Lobby it is the host's setting **Putters**, which is there for one or two people.

1. Stand about two metres back and face the screen, so that the camera sees your hands when they hang down.
2. Put your hands together, as if they held a putter, and let them hang still for a moment. The club turns solid.
3. **Aim:** lean or step a little to the side, and the line goes with you. Where you stood when the club turned solid is straight ahead. Lean far and stay there to walk around the ball, one step at a time.
4. **Putt:** swing your hands to one side, either one, and then through. How far back is how hard, and the dots show how far that rolls. Too far? Bring them closer again, or put them back slowly, and it doesn't count.

Two take turns or play all at once, each on their side.

## How it fits together

```
course.ts              the nine holes: a kerb, a height for every place, and what is in the way
ball.ts                a ball on a green: slopes, kerbs, posts, sand, water, the cup
game.ts                pure rules: (state, inputs) -> state at 120 Hz; whose turn, the card
putter.ts              the live club, locking the line, and swings -> { power, aim }; pulling back on glass
hands.ts               bare hands -> the same: leaning aims, how far back is how hard
follow.ts              draws a live club where the hand is by now
gamepad.ts             the same from a gamepad
layout.ts, text.ts     how views share the screen; every word on the screen and the phones
gl.ts, view.ts         a small WebGL painter, and the course drawn with it
screen.ts, golfer.ts   the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md), and the camera from [src/camera](../../src/camera/README.md).

**The ball.** It rolls the way a real one does: a steady drag from the felt, five sevenths of gravity down a slope, so twice the speed goes four times as far. The cup is a hole and not a zone: a ball falls while it crosses, and drops in if it has fallen far enough by the other side. Otherwise it has to climb out over the edge, which bends it or spins it round the rim. Ball and cup are nearly twice real size, to be seen from a sofa. There is no chance in it, which rollback needs.

**Balls don't touch each other.** Everybody tees off from the same spot, and nobody should lose a hole to somebody else's putt.

**The putt.** It starts from where the phone rested, which is what makes a gentle one readable. The push towards the hole that some people make before they swing back is ignored.

**A live club.** The phone works out where the club is and sends that sixty times a second on the fast channel, so what is drawn and what strikes can't disagree. The screen draws it up to 45 ms ahead of the last word, at the speed it had. The ball is where the phone hangs still, and goes along softly when that changes. Nothing about the club may jump.

**Turning or swinging?** Hands swing a leaning shaft in a leaning plane. Read naively, every swing then also turns the phone about "up", and the line wanders. So a turn is only what rolls the shaft (`turned` in `putter.ts`), and the rest is the swing.

**Which way is forward?** Some people stand side-on and swing towards the screen. Others face it and swing across. The club's plane follows the hand's, and what comes first from rest is the way back. A short push forward before that is ignored.

**Power** comes from the gyroscope, averaged over the last twentieth of a second. It grows a little slower than the swing (`FORGIVING`), because a ball rolls as far as the square of its speed and hands aren't that exact.

**Bare hands** set how hard by how far back they were, and not by how fast they came, because a camera sees places well and speeds badly. That can also be shown before it counts. A swing with a phone is the other way around.

**The tests** in `putter.test.ts` have a made-up player with trembling hands, rolling wrists and uneven sensors. If something feels wrong on a real phone, teach it to that player first.

**The windmill** is the only hole where timing matters. A blade fills the gate for about a third of the time. Putts allow for a slow TV (`screenDelay()`).

## Add a hole

Add it to `HOLES` in `course.ts`. The drawing, the physics and the kerbs come from the same shapes. `height` has to be smooth, and level at the tee and the cup. `way` is where to look when the cup can't be seen from everywhere. The tests want a putt that goes in from the tee, and make sure no ball ever leaves the green.

## Limits

- Until somebody tunes it, their putt is read by `STANDARD_PUTTER` in `putter.ts`, whose speed is an estimate.
- With bare hands, how far to lean and how far back is a full putt are guesses in `hands.ts`. They were only tried with drawn people so far.
- It needs WebGL 2, which every current browser has.
- One screen for everyone, as in the other games.
