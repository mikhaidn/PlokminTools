# Bare Hands

One room for every game that is played in front of a camera. The camera goes on once, and stays on. After that nobody has to touch anything: your shadow is on the wall, and you choose by holding a hand over what you want.

## Play

1. Open the page on a computer with a camera, or on a TV with one connected to it, and press **Turn the camera on**. Stand where it sees your head and your chest, with a light in front of you. About two metres back is best, but less works too.
2. Clap along once. The next time you come, that camera is known already, and standing in the picture is enough.
3. Hold a hand over a poster until it is full, for about a second.
4. The game says what to do and counts down from six. Hold a hand over a setting to change it, and the countdown waits for you. Whoever stands there plays, one or two.
5. Afterwards there is **Again** on the left, the next game on the right, and **All games** below.

**Walk away** and the game waits. When you are back, hold a hand over **Keep playing**. After five minutes with nobody there the camera turns itself off.

**Best scores** are kept on this device for one person alone, separately for every setting. Two people see who has won how often since the page was opened.

**A TV without a camera?** Scan the code on the start page with a phone, press **Turn the camera on** there, and stand the phone up under the TV, on its side. The TV goes on by itself. The pictures stay on the phone, which only sends where your arms and legs are. If the phone falls asleep, the game waits until you wake it. On a computer whose own camera is on, **Use a phone as the camera** at the bottom gets you back to the code.

**No camera at all?** Below that are the games themselves, which also work with a finger or a phone.

A mouse and the command palette can do all of it too: `play <game>`, `start`, `again`, `pause`, `resume`, `games`, `change <players | setting>`, `check-camera`, `phone-camera`, `turn-off`.

In the [Game Lobby](../lobby/README.md) these games share one poster, and one camera as well.

## How it fits together

```
hover.ts    hands and places to hold them -> what somebody chose (pure)
crowd.ts    who is in front of the camera, and whether they stand well (pure)
text.ts     words, settings and best scores (pure)
wall.ts     draws the shadows and the hands
stage.ts    puts a game on, as the lobby does, for people without phones
screen.ts   what is on the wall, and when
```

A link with `#camera=` and a code opens the page of a phone that becomes the camera: see [A phone as the camera](../../src/camera/README.md#a-phone-as-the-camera).

A game runs in a frame, with its own page, unchanged. It believes it is in the lobby, with phones that never say anything. When it asks for a camera it gets the one that is on already: see [Sharing one camera](../../src/camera/README.md#sharing-one-camera).

**Choosing by accident.** A hand that was already over something when it appeared doesn't count until it has been away from it. Only among the games does it count after a second and a half all the same, because somebody who doesn't move there means it. How long to hold, and all the other times, are guesses until more people have tried it.

**Who plays where.** From left to right, and it stays that way when one steps behind the other.

## Add a game

Any game in `tools/lobby/games.ts` with `handsFree` is here by itself, on a poster of its own. Give it `moves`, a sentence on what to do, and `scoreText`, which says a score in words. In `src/tools.ts` say `within: 'bare-hands'`, so that the list of tools has it only when somebody searches for it. With `retired: true` in both places it is not offered anywhere.

A game that is usually played with phones, like Mini Golf, can be here as well. It keeps its own poster in the lobby, comes last here, and says in `aboutHands` what it is without a phone.

Up to four posters fit in a row on a wide screen. With more of them, look at the menu again: every one should be easy to hit with an arm that shakes.
