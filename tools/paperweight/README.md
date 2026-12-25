# Paperweight

Somebody has to be the world champion of parking badly. Draw who that would be, send them into the ring, and let the others judge. Every vote lands as a punch, and whoever loses is crumpled into a ball. Three to eight players, each with a phone, and one big screen.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code and types a name.
2. **Titles.** World champion of what? Everyone makes one up, or takes the one the box offers. **Titles: Dealt from the box** skips this.
3. **Fighters.** Everyone draws two, one after the other, each for a title somebody else wrote, and gives them a name. Somebody else is drawing for the same title.
4. **Bouts.** The two who were drawn for a title meet. Everybody who drew neither of them votes on their phone for the one who deserves it. Who drew them comes out afterwards.
5. **The final.** The two best fighters by different people meet once more, for a title nobody drew for. The winner's artist gets the belt.

- **Three players?** Then one person judges each bout, and it's the one who wrote its title.
- **A tie?** Both are still standing. In the final, the better record decides, and if that is level too they share the belt.
- **The two best:** by their share of the votes, then by votes, then by all the votes their artist got, then by lot.
- **Time's up?** Whatever is on the page goes into the ring. An empty page doesn't turn up, and the other one wins without a fight.
- **Dropped out?** Your phone gets its seat, your page and your unfinished drawing back. The others wait 15 seconds at most. The clock stops if everyone is gone or the screen was asleep.
- **Joined late?** No fighter this time, but you do get a vote.
- **Too slow?** <kbd>→</kbd> on the big screen goes on with whatever there is.
- **Gamepad?** It takes a finger to draw, so it only works the buttons of a phone it is paired with.

## How it fits together

```
game.ts            pure rules: (state, event, now) -> state. Titles, fighters, bouts, votes and the final
ideas.ts           the titles in the box
wire.ts            what each phone may see, and checks on everything that arrives
text.ts            the words on the screen and the phones
cutout.ts          cuts a drawing out of its sheet, with a white edge
crumple.ts         scrunches one into a ball
ring.ts            the picture on the big screen, from nothing but the beat and how long it has lasted
screen.ts, phone.ts the two pages; main.ts picks one from the link
```

Pairing, seats and names come from [src/motion](../../src/motion/README.md). The sheet, its pens and drawings as strokes are in `src/drawing`, shared with [Crossed Lines](../crossed-lines/README.md).

**Who draws what.** Player n writes title n and draws for titles n-1 and n-2. So every title gets exactly two fighters with any number of players, nobody draws for their own, and nobody meets the same person twice.

**A bout** is five beats: title, entrance, vote, fight and result. Each has a length, apart from the vote, which is over once everybody has voted. The picture follows from the time since the beat began, so the host's menu can hold it still in the middle of a punch.

**The scissors.** Whatever isn't the colour of paper is ink, so rubbing out counts. The outline goes a little way around the ink, and anything the outside can't reach is paper too.

**Secrets.** A phone is only sent its own title, and the two drawings go only to the phones that vote on them, without the artists' names. The big screen shows no title before its bout.

**In the [Game Lobby](../lobby/README.md)** it shares the Drawing poster with Crossed Lines. With two people that poster means Crossed Lines, and with three or more this, until the host says otherwise.

## Limits

- Reloading the shared screen ends the game. Phones stay paired.
- There is no way to play it with one phone that goes around.

The lettering is [League Gothic](https://github.com/theleagueof/league-gothic), under the [Open Font License](font/OFL.txt).
