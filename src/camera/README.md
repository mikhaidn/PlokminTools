# Playing with your body

`src/camera/` finds people in the big screen's own camera, and tells games where their hands and the rest of them are. It knows no game's rules. [Windfall](../../tools/windfall/), [Long Gone](../../tools/long-gone/) and [Mini Golf](../../tools/mini-golf/) are the examples, with [Fetch](../../tools/fetch/), which is retired for now, and [Bare Hands](../../tools/bare-hands/) is the room they are all played in.

Pictures never leave the device that takes them. They go to a worker on the same device (MediaPipe's pose landmarker, the light model), which answers with 33 points for each person. The library, the model and nothing else are downloaded, about 10 MB, the first time somebody turns a camera on. The service worker keeps them after that, so it works offline.

```
eyes.ts             the camera, and a worker that looks at its newest picture
tracker-worker.ts   finds people; tries the graphics card, and changes to the processor if that is faster
body.ts             33 points -> shoulders, hands and so on, mirrored
lookouts.ts         finds several people, however close they stand (pure)
places.ts           who is who: left to right (pure)
sides.ts            whether one of two people comes over to the other's side (pure)
side-guide.ts       shows them their sides, and sends them back
swipe.ts            hands -> smooth places and swipes, in body lengths (pure)
bat.ts              hands -> swings of a bat: when, how hard, upwards or down (pure)
throw.ts            one hand -> throws: how hard, over the top or sidearm (pure)
pendulum.ts         both hands around something that hangs, and swings back and through (pure)
grab.ts             one hand takes something and flings it (pure)
burst.ts            one quick movement, for all of those (pure)
grips.ts            a closer look at one hand, in a worker of its own
grip-worker.ts      finds the 21 points of that hand
fingers.ts          21 points -> how far the fingers are stretched, open or closed (pure)
clap.ts             claps on a beat -> how late they were (pure)
check.ts            where to stand, and the verdict (pure)
lag.ts              the measured lag, remembered for this camera
camera-check.ts     the check itself, on the stage
keeper.ts           one camera for all the games in a page's frames
around.ts           how a game in a frame finds that camera
far-eyes.ts         a phone as the camera of this screen
eye-phone.ts        the page of that phone
far.ts              what those two say to each other (pure)
```

## The check

Every camera game starts with the same one, about 15 seconds long: get into the picture, then clap along with ten beats. It looks at whether you are in the picture, the light, and how many pictures a second come back with somebody in them. The claps say how late everything is, all in one number: the TV's picture and sound, the camera, and the time it takes to find you.

| | Good to go | Playable, with bigger targets | Try this first |
| --- | --- | --- | --- |
| Light, 0 to 1 | 0.2 | 0.1 | less |
| Pictures a second | 22 | 12 | fewer |
| Lag | up to 260 ms | up to 420 ms | more |

These limits are guesses until more people have played in more rooms. Whatever it says, nobody is locked out.

**Where to stand.** Nearly anywhere, because rooms are small. Each player's outline comes to wherever they are, and is green as long as their head and most of their chest are in the picture. Hips and hands may be outside it. Only somebody whose upper body fills most of the picture, or who is more than about five metres away, is asked to move.

Later games only check that everybody is in the picture. `check-camera` does all of it again. Whoever isn't content with the verdict can still play: raise both hands, or press the button.

The tracker is slow for its first seconds. When there is nothing to clap because the lag is known, the check waits up to eight seconds for it before it calls a camera too slow.

## Sharing one camera

Turning a camera on takes a few seconds, and it has to be allowed. So [Bare Hands](../../tools/bare-hands/) and the [Game Lobby](../../tools/lobby/) do it once, and lend the same one to every game they show in a frame.

A game does nothing for that. `openCamera` and `checkCamera` look for `window.plokminCamera` on the page around them, and when it is there, they use it. The page around sets it to a `CameraKeeper`, which

- turns the camera on when the first game asks, and leaves it on when that game is gone,
- skips the check when people are standing well already (`already`), or keeps it to standing in the picture,
- shows the check on the page around, over the game,
- moves the time of every `Sight` to the clock of the game's frame, which started later than the page's.

Call `takeBack()` before the frame goes, and `turnOff()` when nobody needs the camera any more.

## A phone as the camera

A TV rarely has a camera, and is often too slow to look for people in pictures. So a phone can do both. It opens a page with `startEyePhone(secret)`, runs the same `openEyes` there, and sends each `Sight` to the big screen over the connection that [motion games](../motion/README.md) use. That is about 500 bytes a picture for each person, and no picture. `PhoneEye` turns it into `Eyes` again, which go to `CameraKeeper.use`, so neither games nor the check know the difference.

- The phone stamps every sight with the big screen's clock. The way through the network makes it known later, but not wrong.
- `Eyes.picture` is empty then. The check shows only the figures.
- `openGrips` has the phone look at the hands.
- When nothing comes for a second, the screen hears that nobody is there, and `lost` is set. The same phone finds back by itself. After a minute the camera has `ended`.
- Its lag is measured with claps and remembered like any other camera's, by name.

[Bare Hands](../../tools/bare-hands/) shows the code for it. The Game Lobby doesn't yet.

## Two people

MediaPipe can look for several people at once, but takes two who stand close together for the same one, and drops either. So there is a tracker for each player instead (`lookouts.ts`). Whoever has found somebody stays with them. Whoever is still looking gets a picture in which the others are painted over, and has to see the newcomer in four whole pictures as well before they count, because a bent leg next to a painted strip can look like a person.

This is how far apart two people had to be, between the middles of their chests. An upper body is about half a metre.

| | One tracker for two | One each |
| --- | --- | --- |
| Both found in every picture | from 2.2 upper bodies | from 1.3 |
| Now and then | at 2 | from 0.8 to 1 |

- It was measured with two photos of people, cut out and put next to each other in a drawn room at different sizes, on the processor. Real rooms may be a little worse.
- Two who walk past each other are lost for a moment, and found again.
- An arm held out in front of somebody keeps them from being found until it is gone. Afterwards it doesn't matter.
- For two people it takes as long as before, and for one it is about a fifth faster, because the second tracker only looks at every third picture.

**Whose hand is it?** When somebody reaches towards the other one, the tracker easily takes the wrong hand for theirs, although it still knows both bodies. So each tracker gets a picture in which the other one's chest is painted over, once they are 0.9 upper bodies apart. With the same photos, arms stretched out, wrong hands went from 128 to 42 of 320 at 1.4 to 2 upper bodies apart, and there were none from 2 on when that was tried first with a slightly wider strip. Closer than 1.4 nothing helps, except to stand further apart.

**Sides.** So while two are playing, `sideGuide(stage)` shows where each of them is on their side of the picture, and an arrow for whoever gets too close to the line between them. It is small until they are on it. The line is halfway between where they stood at the start, and in a small room they may come closer to it. Whoever is on it or over it is `over`: a game should leave their hands alone until they are back. Two who walk past each other change places, because the one on the left is always the first.

## Open and closed hands

The 33 points of a body say where a hand is, but not what its fingers do. `openGrips(eyes)` cuts the picture around one hand out and looks at that alone, on the processor, a few times a second. Open one for each player, or they wait for each other. It only looks when `Grab` wants to know: when a hand is near something to take, holds something, or has just thrown. The model for it is another 8 MB, which only games that ask for it download.

- A hand that holds still is told apart well, also when the upper body is only 55 pixels high in the picture.
- A hand in the middle of a throw isn't. It is a smear, and mostly not even found. So `Grab` goes by the arm alone for when something is let go.
- Few people make a fist around something that isn't there. Fingers that curl a good deal within a moment take it too, and so does staying at it for 0.7 seconds.

**Aiming with the body.** `lean` is how far the body is from where it stood before it reached for anything. Somebody who reaches to the side leans over there, and somebody who draws an arm back leans the other way. Both used to count, and sent everything to one side. So it only counts while the hand is in front of the body, and is `locked` from when it is drawn back.

**How hard is hard?** This was measured on 50 clips of people throwing discs, from a [public collection](https://github.com/cvdfoundation/kinetics-dataset), with this tracker. The middle half of their fastest throws had a peak of 11 to 21 upper bodies a second, on a field with a real disc. A living room is softer, so `usual` starts at 9, and a game can set it to somebody's own. Whether a hand rises or falls on its way was mostly noise (from 28° down to 36° up for eight in ten who threw outwards), so nothing goes by it.

Taking and letting go was tried with photos of hands, still and blurred, and with drawn people.

## Hands that hold something together

`Pendulum` is for a putter, or anything else that hangs from both hands. It says how far back it has swung while it does, and when it came through.

The tracker mixes up two hands that only hang there. It puts one where the other is, or somewhere in between, and every picture says something else. With drawn people that looked like hands held together about half the time. Hands that really hold something stay in the same place, in the middle, so it takes four such pictures in a row. After every `square()` they have to do that again.

## Use it in a game

```ts
const eyes = await openCamera(players, stage); // null when somebody closed it. Throws something to tell people.
const verdict = await checkCamera(eyes, stage, { names, colours, needs: 'arms' });
eyes.watch(({ at, people }) => {
  const [first] = places.sort(people, at, eyes.width);
  const { spots, swipes } = hands.see(first, at);
  // It happened at `at - cameraLag(eyes.name)`.
});
```

1. Make targets `verdict.reach` times as big.
2. File what a hand did at `at - cameraLag(eyes.name)`, in a `Rollback` with enough history. Then a hit counts by what the player saw, even when their picture on the TV trails behind.
3. Put `checkCommands` in the palette, and stand still while `checking()`.
4. Take `needs: 'all'` if you want to see their feet.
5. In the lobby, don't let a camera that fails stop the evening: give people something to do on their phones. `handsFree` in `tools/lobby/games.ts` starts the game without waiting for anybody to pick one up. It also puts the game on the wall in Bare Hands, with nothing else to do: see [Add a game](../../tools/bare-hands/README.md#add-a-game).

A game only gets `Sight`s from `Eyes`, whether they come from this device or from a phone under the TV.

## Testing

`e2e/mannequin.ts` draws people instead of a camera, who stand, clap, swing, bat, throw, take a disc and fling it with either hand, lean over to it, putt, hold a hand out to one side, and put their hands up, as late as you want. `stats` in the palette shows how fast it goes on a real one.

`pose_landmarker_lite.task` is Google's, from [MediaPipe's models](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker#models), under the Apache License 2.0, like the library. So is `hand_landmarker.task`, from [the same place](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker#models).
