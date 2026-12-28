# Long Gone

Baseball in a cornfield at dusk. A scarecrow pitches, crows field, and a ball that makes it into the corn comes back as popcorn.

One or two people, for 10, 15 or 20 pitches each. Two either get the same pitches at the same time, in a park each, or pitch to each other. Most runs win, and then the longest hit.

## Play

1. Open the page on a computer with a camera, or on a TV with one connected to it. Stand about two metres back, with a light in front of you.
2. Press **Start** and allow the camera. The pictures stay on the device. The first time, it checks the camera for 15 seconds and measures how far behind it is.
3. Put your hands together at your shoulder, as if you held a bat, and swing round as the ball gets to you. Please don't hold a real one.
4. For the next game, raise both hands.

| | |
| --- | --- |
| On time | Straight and far |
| Early, late | To your own side, or the other way, and not as far |
| Harder | Further |
| Upwards | A fly ball. Over the fence is a home run, and under it a crow may be waiting |
| Blue tail | Too wild to reach. Leave it alone and you walk |

Three strikes are an out, and so is a ball that a crow catches or throws to first. Three outs empty your bases, and you go on batting.

**Pitching to each other.** Set **With two** to that. One bats and the other throws, and the scarecrow moves its arms like whoever throws. After five pitches or three outs you change places. Whoever bats last needn't go on once they are ahead.

| Throw | Comes in |
| --- | --- |
| Over the top | Straight, and as fast as your arm |
| Sidearm | On a curve |
| Softly, or underhand with a phone | Slow, with a high bow |
| As hard as you can | Fast, but about half of those are wild, and the batter walks |

With keys, <kbd>F</kbd> is fast, <kbd>C</kbd> curves and <kbd>S</kbd> is slow, and the pitcher's own key throws any of them. On a touch screen, swipe on the upper half: down, sideways or up. If nobody throws for nine seconds, the scarecrow does.

**No camera?** Set **Bat** to a phone and scan the code: the phone is the bat, or swipe on it. <kbd>Space</kbd>, a click and a gamepad work too, and <kbd>↵</kbd> is a second player. In the Game Lobby, phones take over by themselves when the camera won't start.

**Everything is early, or late?** When most swings in a game were, the page offers to allow for it with one press. `camera-lag <ms>` and `screen-delay <ms>` set it by hand.

## How it fits together

```
park.ts         the field in metres, how a ball flies, and what the crows get to (pure)
game.ts         pure rules: (state, inputs) -> state at 120 Hz
text.ts         words and settings (pure)
lens.ts         where a spot in the park is on the screen (pure)
view.ts         draws it all on a canvas
screen.ts       hands, phones and keys -> swings; the page around it
phone-page.ts   the phone, as a bat
gamepad.ts      a gamepad, as a bat
```

A swing is filed at the time its owner saw, which is the lag of the camera (or of the TV, with phones) ago, and the game is replayed from there. That is why a strike is only called about half a second after the ball has gone by: a swing may still be on its way. What a ball does is worked out once, when it is hit, so two screens or a replay can't disagree about it.

A throw isn't filed in the past. The ball leaves when the throw is known, which is also when the scarecrow's arm comes round, so the batter sees all of its way.

`src/camera/bat.ts` finds swings in what the camera sees, and `throw.ts` throws. They are in [`src/camera/`](../../src/camera/README.md) with the rest that knows nothing about baseball.
