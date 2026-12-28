# Fetch

Frisbee golf in a birch wood, with a dog that runs after every disc. You take a disc out of the air with your bare hand and throw it at the basket.

One or two people, for 3, 6 or 9 holes. Two play the same hole at the same time, each in a wood of their own, so nobody waits for a turn. The fewest throws win.

## Play

1. Open the page on a computer with a camera, or on a TV with one connected to it. Stand about two metres back, facing it, with a light in front of you and nothing in reach of your arms.
2. Press **Start** and allow the camera. The pictures stay on the device. The first time, it checks the camera for 15 seconds and measures how far behind it is.
3. Three discs hang in front of you. Reach for one and close your hand on it.
4. Lean or step to a side to aim. The line on the grass goes with you, and shows how far a soft, a medium and a hard throw go.
5. Whip your arm across, outwards or inwards, and open your hand.

| | |
| --- | --- |
| Faster | Further |
| Hand rising or falling on the way | The disc is tilted, and turns to its low side |
| Hand still closed after a gentle swing | A practice swing. You still have the disc |
| Open your hand while it is still | Puts the disc back |
| Hold your hand on a disc for a second | Takes it as well, for when the camera can't make out your fingers |

**Two of you?** Stand a good step apart, each on your side. The small map at the bottom shows where you are. Whoever gets too close to the middle sees an arrow, and on the line itself their hands don't count, because the camera can't tell whose is whose there.

| Disc | |
| --- | --- |
| Driver | Goes far, and falls off to a side in the end |
| Midrange | In between |
| Putter | Goes straight, and not far |

The one that glows suits the distance. A disc that comes in too hard bounces off the chains. Water costs an extra throw. If the disc stops within three metres of the basket, the dog drops it in for one more throw. After four over par you go on to the next hole.

**No camera?** Set **Throw with** to a phone and scan the code: the phone is the disc, so hold on to it, or swipe on it. The mouse and a finger on the big screen work too. <kbd>←</kbd> and <kbd>→</kbd> aim, <kbd>1</kbd> to <kbd>3</kbd> take a disc, and <kbd>Space</kbd> winds up and lets go. So does a gamepad. In the Game Lobby, phones take over by themselves when the camera won't start.

## How it fits together

```
course.ts       nine holes, in metres (pure)
disc.ts         how a disc flies, and what it hits (pure)
game.ts         pure rules: (state, inputs) -> state at 120 Hz
flick.ts        a swipe -> a throw (pure)
text.ts         words and settings (pure)
view.ts         draws it all on a canvas
screen.ts       hands, phones and keys -> throws; the page around it
phone-page.ts   the phone, as a disc
gamepad.ts      a gamepad, as a disc
```

You say how hard and where to, and the game picks how high, so that the disc comes in at the chains if it can get there. Where it goes is worked out once, when it is thrown.

**Letting go.** A camera can see that a hand which holds still is closed, but not when it opens in the middle of a throw: at that speed it is a smear. So the disc leaves when the arm is at its fastest. After a gentle swing the fingers are looked at too, and if they are still closed, it never left. A hard one is always a throw. `src/camera/grab.ts` has the rules, and [the notes there](../../src/camera/README.md) the rest.
