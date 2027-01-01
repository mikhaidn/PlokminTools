# Crossed Lines

Everyone writes something, or takes the words the box offers them. The next player draws it, the next one says what they see, the next draws that, and so on. Then the shared screen shows how every line went wrong. Two to eight players.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code and types a name.
2. Start from any phone, or press <kbd>Enter</kbd>. Each phone shows only its own page: write, draw or guess, then **Pass it on**.
3. In the reveal, whoever started a line turns its pages from their phone and reads them out. Everyone else stamps the pages they like. The page with the most stamps is shown at the end.
4. Two, three or four players go again, for three rounds in all. With five or more, a line has enough drawings on it for one round.

**Only one phone?** Open the page on it and choose **Pass one around**. There is one line for everybody, and each page stays hidden until the next player has the phone.

- **Your words or the box's?** Every line starts with a choice: write your own, or tap the card with words from the box. Choose nothing in time and you get the card. **First words: Dealt from the box** skips this, and everyone draws straight away.
- **Always ends on words**, so there is something to compare with the start. With chosen first words that takes an odd number of turns; with dealt ones, an even number.
- **Only two?** You draw the words you chose yourself, and the other one guesses. One phone going around an even number of people does the same, so that everybody gets a turn.
- **Time's up?** Whatever is on the page goes on. If it's empty, the next player gets the page before it and does the job that was left out.
- **Dropped out?** Your phone gets its seat, your page and your unfinished drawing back. The others wait 15 seconds at most. The clock stops if everyone is gone or the screen was asleep.
- **Each round** takes a new way around, and on one phone somebody else starts it. The end shows the lines of every round.
- **Joined late?** You're in the next round, or the next game if this was the last. Whoever has been gone for 25 seconds when a round starts sits it out.
- **Gamepad?** It takes a finger to draw, so it only works the buttons of a phone it is paired with.

## How it fits together

```
game.ts            pure rules: (state, event, now) -> state. Seats and pages, no phones and no canvas
ideas.ts           the words in the box
wire.ts            what each phone may see, and checks on everything that arrives
text.ts            the words on the screen and the phones
pad.ts             one player's page, for any element: used by a phone and by the one that goes around
screen.ts, phone.ts the two pages; main.ts picks one from the link
```

Pairing, seats and names come from [src/motion](../../src/motion/README.md). Drawings as strokes, putting them on a canvas, and the sheet with its pens are in `src/drawing`, shared with [Paperweight](../paperweight/README.md).

**Who gets what.** At step 0, 1, 2, 3, 4 a line is 0, 1, -1, 2, -2 places from where it began. Nobody sees a line twice, and you rarely follow the same person twice.

**Drawings are strokes**, not pictures: rounded to a 1024-step square, without the points a straight line would pass through anyway. The phone sends each stroke when the finger lifts, as "keep your first n, then add these", which also covers undo and clearing. So the screen always has the drawing so far, and can draw it again in the reveal.

**Secrets.** The screen has every page but shows none until the reveal, and each phone is sent only the page it has to answer.

**In the [Game Lobby](../lobby/README.md)** the host starts each game and there is no setup, so it uses the first words and the clock last chosen on this screen. Nobody wins. It counts as over once the last page of the last round has been turned, and somebody who comes in late waits for the next game.

## Limits

- Reloading the shared screen ends the game. Phones stay paired.
- The room for the iPhone's keyboard has not been tried on a real one.

The handwriting is [Kalam](https://github.com/itfoundry/kalam), under the [Open Font License](font/OFL.txt).
