# Fetch

> **Broken, and retired for now**, because throwing doesn't work well enough. The list of tools, the command palette, Bare Hands and the Game Lobby leave it out, and its page still opens for whoever has the address. To offer it again, take `retired` out of its entries in `src/tools.ts` and `tools/lobby/games.ts`, and the note out of its page. Its tests don't run either: `playwright.config.ts` and `vite.config.ts` leave them out.

Frisbee golf in a birch wood, with a dog that runs after every disc. You take a disc out of the air with your bare hand and throw it at the basket.

One or two people, for 3, 6 or 9 holes. Two play the same hole at the same time, each in a wood of their own, so nobody waits for a turn. The fewest throws win.

## Play

1. Open the page on a computer with a camera, or on a TV with one connected to it. Stand about two metres back, facing it, with a light in front of you and nothing in reach of your arms.
2. Press **Start** and allow the camera. The pictures stay on the device. The first time, it checks the camera for 15 seconds and measures how far behind it is.
3. Three discs hang in front of you. Reach for one and close your hand on it.
4. Hold it in front of you, and lean or step to a side to aim. The line on the grass goes with you, and shows how far a soft, a medium and a hard throw go.
5. Draw your arm back. The line turns yellow: the aim is locked.
6. Whip your arm across, outwards or inwards. The disc leaves when your hand is fastest.

| | |
| --- | --- |
| Faster | Further |
| Your fingers during the throw | Make no difference. Open them if that feels right |
| Hold your hand open for a second, without moving it | Puts the disc back |
| Hold your hand on a disc for a moment | Takes it as well, for when the camera can't make out your fingers |

**Practise first.** The button is beside **Check the camera**, and in Bare Hands and the Game Lobby it is under **Holes**. You throw from the same place again and again, and nobody counts. Beside the wood is your own picture, with what the game sees in it: where the discs hang, your hand, where you stood, and how far you lean. Below that are the three steps with what each one waits for. After three throws it knows how hard you usually throw, and measures strength by that from then on (`forget-throw` undoes it). It also says when your throws all go to one side, and why. Raise both hands when you have had enough.

**Something is off?** Practise, press **Copy the numbers** afterwards, and paste them to whoever looks into it. They are the last 20 seconds of where the camera found your shoulders, hips and hands. There is no picture in them.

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
coach.ts        what practice says about throws, and about what the camera sees (pure)
recorder.ts     the last 20 seconds as numbers (pure)
text.ts         words and settings (pure)
view.ts         draws it all on a canvas
practice.ts     the camera picture and the three steps, beside the wood
screen.ts       hands, phones and keys -> throws; the page around it
phone-page.ts   the phone, as a disc
gamepad.ts      a gamepad, as a disc
```

You say how hard and where to, and the game picks how high, so that the disc comes in at the chains if it can get there. Every disc falls off to a side in the end, so it leaves a little to the other one, and a level throw comes to where it was aimed. Where it goes is worked out once, when it is thrown.

**Letting go.** A camera can see that a hand which holds still is closed, but not when it opens in the middle of a throw: at that speed it is a smear. So the disc leaves when the arm is at its fastest, and nobody asks the fingers.

**Aiming.** What counts is where your body is, compared to where it was before you reached for a disc. Reaching takes the body along, and so does drawing the arm back, so neither of them aims. The eye is right behind you, or a straight throw wouldn't look straight.

`src/camera/grab.ts` has the rules, and [the notes there](../../src/camera/README.md) the rest.
