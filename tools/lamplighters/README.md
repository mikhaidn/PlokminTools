# Lamplighters

A board game for one to eight in the [Game Lobby](../lobby/README.md), with the other games as its minigames. The town is on the big screen. Everybody throws a die on their own phone, walks the streets, and lights lamps in their colour. Between turns the lobby puts a short round of another game over the town, and whoever does well there gets matches to light more lamps with. Whoever has the most lamps at dawn wins.

Six rounds take about a quarter of an hour. The host can choose four or eight.

## Computer players

Alone, you play against three of them. The host can choose another number before the start, up to **Fill** for every free place, and whether they play easy, normal or hard. They throw, pick their ways, duel, bet, and play every game in between, in which they aim, miss and take a moment to react like anybody else. **COM** is behind their names.

Whoever comes in during the game takes over from one of them, with the lamps and matches they have. They would rather duel with a person than with each other, and when the last phone goes, they wait for it.

## The rules

1. **Everybody throws at once**, and picks a way if the street parts. Then they walk one after another. Whoever hasn't picked after 25 seconds is sent the best way.
2. **A lamp you come by is yours** if you can pay for it: 5 matches for the first, and 5 more each time it changes hands, up to 20. Passing is enough.
3. **Where you stop** counts too:

| | |
| --- | --- |
| **Matches** | +3, and +3 on a lamp that is yours already |
| **Gust** | −3 |
| **Door** | A matchbox (+8), a treat from everybody (2 each), a draught that puts out somebody's lamp, a tram to the cat, or changing places with somebody |
| **Crossed poles** | A duel, for the first one to stop there, at most every other round |

4. **A game between turns.** Bowling (three frames, everybody at the same time on a lane of their own), Shuriken (30 seconds), Fishing (one minute) or Topping Out (one stock each). First gets 10 matches, second 6, third 4, everybody else 2. The last round pays double. With two players the duels are in the draw as well.
5. **A duel** takes the place of that game. Whoever stopped there picks an opponent, and the two play Kendo, Tennis against the wall, or Exit, Pursued. The winner gets 6 matches and the loser loses up to 6. Everybody else bets on one of them, and a right guess is worth 3.
6. **The cat** sits on another lamp every round. That lamp counts for two.

Most lamps wins, and matches settle a tie. Somebody who comes in late starts with more matches. Somebody who goes keeps their lamps, and everybody else goes on.

## How it works

```
map.ts         the streets, and which ways there are from a corner
minis.ts       which games are played between turns, and how short
town.ts        the rules, as step(town, event) -> town
pace.ts        when the town goes on by itself
view.ts        what a phone gets to see and may ask for
text.ts        everything the screen and the phones say
scene.ts       the town as a picture, the same on the screen and on phones
screen.ts      the big screen: keeps the town, and asks the lobby for the games between turns
phone-page.ts  the die, the ways, and who to pick
gamepad.ts     the same with a gamepad at the big screen
com.ts         the same for a computer player
```

**Games between turns.** `phones.aside(…)` asks the lobby for one and answers with who won and what everybody scored. See [A game inside a game](../lobby/README.md#a-game-inside-a-game). Skipping it from the host's menu pays nobody.

**Add one.** It needs to be in the lobby already, to have a `com.ts` for the computer players, to be over in a minute or two, and to give `phones.report` its scores. Add a line to `TOGETHER` or `DUELS` in `minis.ts`, with the options that make it short. A test checks that the lobby knows them.

**Without the lobby** there is nothing to play between turns, so the page alone only shows the town and the way to the lobby.

Everything here is drawn and composed for this game. The typeface is [Caprasimo](font/OFL.txt), under the SIL Open Font License.
