# Hold Everything

One egg, over a hot stove. Everybody draws one line at the same time, with only so much ink. Lines that touch stick together. Then there is a countdown, and gravity has a look at it, and the lines hold the egg or they don't.

**What it is about.** Nobody can do it alone, and there is no time to agree. Everybody sees the others' lines grow, and has to decide in a few seconds whether to help that idea or to have a better one. What people remember is the moment after the clock: all hands off, and a bad bridge that holds for one second longer than it should.

**One rule.** An egg that touches something hot is fried. Hot is whatever is black with an orange edge, and the soup. If enough eggs are whole when the timer rings, the job is done.

**A session** is six of the fourteen jobs, with six eggs: three easy ones, two harder ones and a hard one. What these people haven't had yet comes first. It is meant to take about five minutes. A job that went wrong comes again exactly as it was, with the last lines still there as ghosts, up to three times. So people get better at it together, out loud.

| Job | | Ask |
|---|---|---|
| Mind the gap | easy | get it across |
| Bad weather | easy | keep the hail off |
| Wobbly table | easy | keep it on top |
| Incoming! | easy | catch two of three |
| Half a dozen | easy | catch five of six |
| Last orders | easy | be there where the belt ends |
| Soup's up | harder | hold it above the soup |
| Buttered stairs | harder | wrap it up well |
| Two at once | harder | hold two, far apart |
| Mind the melon | harder | send the melon over it |
| Hang in there | hard | hang it from a rail |
| A long way down | hard | slow it down |
| Who left that open? | hard | tie it down before the gust |
| Gravy boat | hard | build something that floats |

**The end** is a fridge door with a picture of everything that was built, and something for everybody. What the lines carried is added up, so the game knows who was load-bearing and who was mostly decorative.

## Ways to play

- **One phone or tablet, one to four people.** As many fingers at once as there are people, and the ink is shared out. Alone, one line and all of the ink.
- **Practice.** One job, as rough as you like, for as long as you like. **Show me one way** draws something to trace.
- **[Game Lobby](../lobby/README.md), one to eight.** The TV has the kitchen and everybody's lines, and the phones are for drawing. Whoever comes late draws the next time.

## Design language

A kitchen in 1974.

- **Every job is a room** with one colour and its stripes. Nothing in it is yellow until an egg breaks.
- **Hot is always black and orange**, and nothing else is. That is the only thing anybody has to learn.
- **The lines are the brightest things there.** They are thick, and have a shine, so that they look as if they could be picked up.
- **The egg looks where the trouble is.** It is the only one with a face.
- **The lettering** is Caprasimo, fat and soft, with a dark edge, as on a cookbook. What has to be done is on an order ticket.
- **The slow part** is the last moment before an egg is lost, and only then. For people who asked for less motion the picture doesn't shake.

## Tuning

**Tune the feel**, on the cover and while paused, has a slider for every number in `feel.ts`. They stay in this browser, and hold for the Game Lobby on the same device. **Copy as text** gives something like `ink=1.2 glue=0.8`, which the command `feel` takes back. To make it usual for everybody, change `USUAL`. The lobby also has gentle, usual and rough.

What the computer found out, drawing what `cook.ts` knows with more and more of a tremble:

- Exact, it does all jobs nearly always, except Hang in there, which it does two times in three. With a strong tremble it is still most of them, except Soup's up (one in three).
- The six newer jobs: all nearly always when it is exact. Two at once is the one that forgives least, and Half a dozen and Last orders forgive nearly everything.
- Doing nothing hardly ever works. Wobbly table forgave it one time in six, and leans more since then.
- Four simulated phones got through a session in two minutes, without talking or hesitating. People will need longer.

People have played the first eight jobs and liked them. How hard the newer ones are is still a guess.

## Files

```
feel.ts       every number that decides how it feels, and the sliders
world.ts      things that fall, touch and stick
jobs.ts       the fourteen jobs, from a level and a seed
line.ts       from a finger to a line, its ink, and what it sticks to
trial.ts      all of it at once, worked out before anybody sees it
shift.ts      the clock, the eggs and who carried what
cook.ts       one way to do each job, for practice and for the tests
text.ts       everything there is to read
look.ts       from a session to a picture; view.ts draws it, egg.ts the egg
fridge.ts     the picture at the end; keep.ts saves it
wire.ts       what the big screen and a phone say to each other
settings.ts   what a browser remembers
sound.ts      music.ts
solo.ts       one screen; screen.ts and phone.ts are the Game Lobby
```

The lettering is Caprasimo, under the SIL Open Font License, in `font/`.
