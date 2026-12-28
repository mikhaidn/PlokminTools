# Windfall

A windy day in the orchard, and somebody has left the washing out. The wind throws fruit up in front of the sheets, your shadow is on yours, and your hands cut whatever they swipe through. The juice doesn't come out.

One or two people, for 30, 60 or 90 seconds. Two get the same fruit at the same time, on a sheet each.

## Play

1. Open the page on a computer with a camera, or on a TV with one connected to it. Stand about two metres back, with a light in front of you.
2. Press **Start** and allow the camera. The pictures stay on the device.
3. Get into the picture, wherever there is room, then clap on the beat. That takes 15 seconds, and says whether the camera is good enough and how far behind it is.
4. Swipe. For the next game, raise both hands.

| Cut | Points |
| --- | --- |
| Apple, pear | 1 |
| Plum | 2 |
| Golden apple | 5 |
| Pumpkin, five cuts | 1 each, and 5 for the last |
| Wasps' nest | −3, and you can't cut for a moment |

Three or more without a pause are worth the same again. In the last ten seconds it blows a gale.

**No camera?** Set **Blades** to fingers. Then swipe on the big screen, or scan the code and swipe on your phone. In the Game Lobby, phones take over by themselves when the camera won't start.

**Cuts come too late or too early?** Run **Check the camera** again, or set the lag yourself with `camera-lag <ms>`. `stats` shows what the camera is doing.

## How it fits together

```
field.ts        how big the orchard is, and whose sheet is where (pure)
game.ts         pure rules: (state, inputs) -> state at 120 Hz
text.ts         words and settings (pure)
view.ts         draws it all on a canvas
screen.ts       hands, fingers and phones -> blades; the page around it
phone-page.ts   the phone, for swiping
```

A blade is a line from where a hand was to where it is, filed at the time its owner saw, which is `cameraLag` ago. The game is replayed from there, so a cut that looked right counts even though the camera only shows it a fifth of a second later. Fruit that has been cut in the past falls apart from where it was cut.

The hands you see on the sheet aren't shifted: they are as late as the camera is.

Finding people in the picture is in [`src/camera/`](../../src/camera/README.md), for every camera game to come.
