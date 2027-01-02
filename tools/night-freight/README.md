# Night Freight

A side-scrolling shooter. You are a small steam engine with the last freight of the night, and the sky is full of things that want your parcels. Four stretches, with something large at the end of each. Alone, or up to four on one screen in the [Game Lobby](../lobby/README.md).

- **She shoots by herself.** All you do is steer, and decide about the parcels.
- **Parcels can be opened or delivered.** Opening uses up all that you hold, and what is in them depends on how many there are. Whatever you still hold at the next stop is delivered, for 1,000 points each.
- **Cars take a hit for you.** The last one comes off. Without cars, it costs the engine, and one of the spare ones takes over. Only the light in the middle of the engine can be hit.

| Parcels | Opens as | Does |
| --- | --- | --- |
| 1 | Coal | The engine shoots harder, up to three times |
| 2 | Lantern car | Shoots wide |
| 3 | Rocket car | Rockets that find somebody |
| 4 | Beam car | Goes through everything |
| 5 | The whistle | Clears the sky |

Four cars at most: another one takes the place of the oldest. Parcels come from whoever carries one, and from the last of a group when none of it got away.

| | Steer | Open |
| --- | --- | --- |
| Phone or tablet | Drag anywhere. She goes as far as your finger does, or as far as the slider says | The button, or a tap with a second finger |
| Mouse | She comes to it | Click |
| Keyboard | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrows, slower with <kbd>Shift</kbd> | <kbd>Space</kbd> |
| Gamepad | Left stick or the cross | A, X or RB |

Held upright, a phone has the picture at the top and the rest is for the thumb. In the lobby the whole phone is a trackpad.

**Timetables.** On the Milk run walls only bump you, and you start with a car. Night mail is as it was meant to be. On the Red-eye there is more of everything. Stops you have reached can be started from, for each timetable. Only a run from the first one counts as your best.

**No two nights are the same.** Groups come from above or below, somebody else passes in the distance, and once on every stretch something happens that you can't plan for. A boss goes out in another way each time, until you have seen them all.

**Together.** Spare engines are shared. When there are none left, whoever is off the rails comes back after ten seconds, as long as somebody is still flying. Whoever comes in late flies at once.

`unpack` opens your parcels, `stop <1-4>` starts from a stop, `timetable <milk | mail | redeye>` changes how hard it is, `reach <0.6-2.4>` how far a finger goes, and `unlock` opens every stop.

## How it fits together

```
rules.ts            sizes, what is in the parcels, the timetables
stages.ts           the ground, and who comes when
foes.ts, bosses.ts  how everybody moves, and what they fire
state.ts            what there is during a run
run.ts              one tick: the same seed and the same hands give the same run
pilot.ts            somebody who flies behind the panel, and in the tests
look.ts, sky.ts, cast.ts, fx.ts, view.ts   the picture, all of it drawn in code
hand.ts, solo.ts    playing alone
screen.ts, phone.ts, pad.ts, wire.ts       playing in the lobby
text.ts, sound.ts, music.ts, progress.ts   words, noises, the tune, and what is kept
```

A phone in the lobby sends how far its finger has gone in all, rather than each step, so a message that gets lost makes no difference.

## Change or add a stretch

`ground` in `stages.ts` says how far the floor and the ceiling reach into the picture, straight in between. `row` is a group that leaves a parcel, `one` is somebody alone. The tests check that there is always room, and that the pilot gets to the end on every timetable. It sees everything coming, so that says a stretch can be done, and not how hard it is.

## Limits

- How hard it is for people, only people can say.
- On a TV that shows its picture late, the engines are as late as the picture.
- Flashes and shaking are off for anybody whose device asks for less motion.
