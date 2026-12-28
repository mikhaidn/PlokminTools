# Playing with your body

`src/camera/` finds people in the big screen's own camera, and tells games where their hands and the rest of them are. It knows no game's rules. [Windfall](../../tools/windfall/) and [Long Gone](../../tools/long-gone/) are the examples.

Pictures never leave the page. They go to a worker on the same device (MediaPipe's pose landmarker, the light model), which answers with 33 points for each person. The library, the model and nothing else are downloaded, about 10 MB, the first time somebody turns a camera on. The service worker keeps them after that, so it works offline.

```
eyes.ts             the camera, and a worker that looks at its newest picture
tracker-worker.ts   finds people; tries the graphics card, and changes to the processor if that is faster
body.ts             33 points -> shoulders, hands and so on, mirrored
places.ts           who is who: left to right, and it stays that way (pure)
swipe.ts            hands -> smooth places and swipes, in body lengths (pure)
bat.ts              hands -> swings of a bat: when, how hard, upwards or down (pure)
throw.ts            one hand -> throws: how hard, over the top or sidearm (pure)
burst.ts            one quick movement, for both of those (pure)
clap.ts             claps on a beat -> how late they were (pure)
check.ts            where to stand, and the verdict (pure)
lag.ts              the measured lag, remembered for this camera
camera-check.ts     the check itself, on the stage
```

## The check

Every camera game starts with the same one, about 15 seconds long: step into an outline, then clap along with ten beats. It looks at whether you are in the picture, the light, and how many pictures a second come back with somebody in them. The claps say how late everything is, all in one number: the TV's picture and sound, the camera, and the time it takes to find you.

| | Good to go | Playable, with bigger targets | Try this first |
| --- | --- | --- | --- |
| Light, 0 to 1 | 0.2 | 0.1 | less |
| Pictures a second | 22 | 12 | fewer |
| Lag | up to 260 ms | up to 420 ms | more |

These limits are guesses until more people have played in more rooms. Whatever it says, nobody is locked out.

Later games only check that everybody is in the picture. `check-camera` does all of it again.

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
5. In the lobby, don't let a camera that fails stop the evening: give people something to do on their phones. `handsFree` in `tools/lobby/games.ts` starts the game without waiting for anybody to pick one up.

A game only gets `Sight`s from `Eyes`. A phone that is propped up under the TV could send the same ones.

## Testing

`e2e/mannequin.ts` draws people instead of a camera, who stand, clap, swing, bat, throw and put their hands up, as late as you want. `stats` in the palette shows how fast it goes on a real one.

`pose_landmarker_lite.task` is Google's, from [MediaPipe's models](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker#models), under the Apache License 2.0, like the library.
