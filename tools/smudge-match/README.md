# Smudge Match

Everybody draws their fighter's next three seconds, at the same time, with one finger. Nobody sees what the others draw. Then all of it happens at once, and the game tells it as a comic.

**What it is about.** It is a fighting game of hard reads, without the years of practice. All of the thinking is in "they think that I think", and all of the skill is in where a finger goes and when. Three seconds are short enough that everybody draws nonsense now and then, and the nonsense is worth watching too.

**One finger, three things.** The finger is the fighter, one to one. What people see under it is exactly what happens, until somebody gets in the way.

| | | beats |
|---|---|---|
| Drag | Run. It knocks people over, and the quicker the harder. | a leap, just after it lands |
| Tap somewhere else | Leap there, once each time. Nobody can touch them in the air, and they land on whoever is there. | a brace |
| Hold still | Brace. Whoever runs into them bounces off. | a run |

Running and bracing use ink, and there is only so much of it.

**The page.** It gets smaller every time, and it has gutters. Nobody ever runs off it by their own pen. But a plan goes on from wherever somebody has been knocked to, so the best way to go is to walk off the edge, sure of yourself, because of something that happened a second ago.

**Nobody sits out.** Whoever is off the page taps once, and their thumb slams down on it. They can still send people off, and get the points.

**Points.** One for everybody you send off, and two for being last. The last page counts double, and a tie gets another page.

## Ways to play

- **One phone or tablet, two to four people.** Everybody draws on a copy of the page of their own, the right way up for them, and then they all watch one. No pairing and no Wi-Fi.
- **Alone, against one to three computers.** The clock waits until the finger comes down.
- **Spoilers, alone.** Everybody else's plan is there in pencil. Ruin all of it with one stroke. The first three pages teach the three things. After that, pages are made up on the spot, and one is only shown when some of 240 tried strokes do it, and not too many.
- **[Game Lobby](../lobby/README.md), up to eight.** The TV has the fight, and the phones are paper. Computers can fill the empty places, and everybody gets the comic on their phone.

## Design language

It is a comic, on the day that it is made.

- **Planning is in pencil.** Non-photo blue, the colour that a printer's camera doesn't see. Your own fighter is the only one in ink.
- **What happens is in ink.** Brush lettering, flat colour, heavy lines. Ink that is spilt stays on the page until the round is over.
- **The end is in print.** The best moments of the match become a page with dots and captions, and a title for everybody. It can be kept.
- **The fighters are thumbprints**, what a finger leaves on glass, each with its own ridges and hat, so that nobody has to tell them apart by colour.
- **The editor** writes in red pencil beside the smaller things. The narrator is in yellow boxes. Neither is impressed.
- **The table** under the page is dark. That is where people fall, and it keeps a TV from lighting up the room.

**Every big moment is staged**, in one of six ways: negative, cut-in, burst, speed lines, pop art, or nothing but white paper and a small "pok.". They are dealt from a deck, as are the words, so that none comes twice in a row and whatever hasn't been seen for a while is more likely. At most three in one playback are big, or none would be.

There is at most one flash in 1.5 seconds, and none for people who asked for less motion. Nothing moves the camera for them either.

## Tuning

**Tune the feel**, on the cover and while paused, has a slider for every number in `feel.ts`. They go for the next drawing, stay in this browser, and hold for the Game Lobby on the same device. **Copy as text** gives something like `knock=20 ink=40`, which the command `feel` takes back. To make it usual for everybody, change `USUAL`.

What the computers found out about the numbers, playing each other:

- With more than one leap each time, leaping beats everything else.
- Without the brace, running does.
- Two people need a page without gutters, or they hide from each other. So the ones with gutters start at three people.
- With four, a page takes three to four goes, and somebody meets somebody in nearly all of them. With two it takes about two goes, and in one in four nobody meets.
- The hard computer beats the easy one about nine times in ten, and the normal one about two times in three.

They say nothing about whether it is fun. Nobody has tuned it with their hands yet.

## Files

```
feel.ts       every number that decides how it feels, and the sliders
paper.ts      the page, its panels, and what is left of it
pen.ts        from a finger to what a fighter means to do
fight.ts      everybody does that at once
rival.ts      computer players: a few ideas, tried against a few guesses
match.ts      pages, points, and what is worth remembering
director.ts   the clock: look, draw, watch
reel.ts       how a fight is shown: slow motion, stagings, words
spoilers.ts   the puzzle for one
sketch.ts     a finger on the glass, tick by tick
text.ts       everything there is to read
wire.ts       what the big screen and a phone say to each other
settings.ts   what a browser remembers
view.ts       draws the page; smudge.ts the fighters, ink.ts the tools for it
stage.ts      the picture on any shape of screen
comic.ts      the printed page
solo.ts       one screen; screen.ts and phone.ts are the Game Lobby
```

Everything down to `settings.ts` is pure, and tested in `rules.test.ts` and `match.test.ts`.

The lettering is [Knewave](https://fonts.google.com/specimen/Knewave) by Tyler Finck, under the [Open Font License](font/OFL.txt).
