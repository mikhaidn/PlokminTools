# Dead Letter

A séance. Everybody has a finger on the same planchette, and it goes where all of you together push it. One of you is pushing it to the wrong letter. Three to eight players, each with a phone, and one big screen.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code and types a name.
2. The spirits are asked something: *What did grandmother sell?* The answer is HOUSE or HORSE, and only one of them is true.
3. **Your phone shows you a few of the letters.** Nobody honest knows the whole word. Talk.
4. **Hold your finger on the board, where you want the planchette to go.** It settles on a letter after resting there for a second. Then comes the next letter.
5. **A fake knows both words**, and wants the wrong one. The two are one letter apart, so there is one letter to push for, and the rest of the time they help.
6. **Suspicious?** Tap somebody's stamp, and they have to let go for three seconds. Everybody has one of these for each word. Watch what the planchette does without them.
7. **Who was pushing?** Argue, and vote. Then you see what every finger really did.

| | |
| --- | --- |
| The word is right | 1 for everybody who isn't a fake |
| You named a fake, or said nobody when it was nobody | 2 |
| You are a fake, the word is wrong, and the vote went to somebody else | 3 |
| You are a fake, the word is wrong, and you were caught | 1 |

- **Seven or eight players?** Two fakes. They don't know of each other, apart from a hint that there is one.
- **Sometimes nobody is a fake.** Never for the first word.
- **Just holding on?** A finger on the planchette itself only rides along. Letting go slows it down for everybody.
- **Nobody can agree?** After 15 seconds the nearest letter will have to do.
- **Joined late?** You are in from the next word.
- **Dropped out?** Your phone gets its seat back. The others go on meanwhile.
- **Too slow?** <kbd>→</kbd> on the big screen goes on with whatever there is.
- **Alone?** **Practise alone** puts you at the board with four computers, on any one device. They tell you which letter they say they were shown, and a fake lies.

## Tuning the feel

Under **Tune the feel** on the big screen are five sliders: how fast it slides, how heavy it is, how far to pull for full strength, how long it rests on a letter, and how strong a fake is. They work at once and stay in that browser, also in the Game Lobby. **Copy these numbers** writes them down. To make them the usual ones, change `FEEL` in `board.ts`.

## How it fits together

```
board.ts           the planchette: what every finger does to it, and which letter it is on (pure)
game.ts            pure rules: (state, event, now) -> state. Who is shown what, calls, votes and points
words.ts           the questions, each with two answers one letter apart
com.ts             computer players: how they pull, what they notice, whom they name
wire.ts            what each phone may see, and checks on everything that arrives
text.ts            the words on the screen and the phones
feel.ts            the sliders
table.ts           paints the board, the planchette, the hands, and what every finger did
scene.ts           the desk on the big screen; stamp.ts the portraits
screen.ts, phone.ts the two pages; main.ts picks one from the link. Practising alone is the phone's page inside the screen's
```

Pairing, seats and names come from [src/motion](../../src/motion/README.md).

**Why the two letters are neighbours.** Before there was a game, a simulation asked whether one finger in five can win at all. With the true and the false letter far apart, the planchette mostly ended up on neither, and everybody could see why. Side by side, it always lands on one of them, and pushing for the wrong one looks much like being careless. So `game.ts` puts them next to each other on the board, and everything else anywhere.

**How strong a fake is.** As strong as anybody else. What they have is that they know the letter, while among the others only one person for each fake was shown it, and the rest have to believe them. Fifty games of computers for each number of players: the word came out wrong in 49 to 57% of them, and the computers named the fake more often than guessing would (36% against 25% with five). At a `grip` of 1.15 fakes got two in three. People talk, so expect other numbers.

**Secrets.** A phone is only sent the letters it may see. The big screen doesn't show who pulls where until the reveal, only who has let go, and that they disagree: the lamp flickers, and the planchette trembles.

**The board on a phone is the board on the screen**, with the planchette in the same place. So a finger goes where it is meant to go, and there's nothing to learn. Cover your phone.

**Look.** The night desk of a dead letter office: bottle green leather, mourning stationery with its black edge, postage stamps, rubber stamps and a proofreader's pen.

## Limits

- Reloading the shared screen ends the game. Phones stay paired.
- Fakes and computers have only ever been tried on each other. The numbers above come from simulated rounds, not from a living room.
- The questions are in English.

The lettering is [Besley](https://github.com/indestructible-type/Besley), under the [Open Font License](font/OFL.txt).
