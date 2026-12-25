# Game Lobby

One room for every phone game. Open it on a TV or a computer. Everybody joins once, by scanning the code or by opening `/join` and typing four letters, and stays in for the evening.

**The host.** Whoever joins first. Their phone picks the game and starts it, or lets everyone vote: people stand at the game they want, and the host's own vote settles a tie. The host can hand over to somebody else, or take someone out. If they leave, or their phone is quiet for eight seconds, whoever has been there longest takes over. The big screen can do all of it too, with a click or from the command palette.

**The line.** When more people are here than a game has room for, whoever has waited longest plays next. Winning against somebody counts as a win, whichever game it was.

```
room.ts       who is here, the host, votes, the line, wins (pure)
text.ts       what the screen and the phones say about it (pure)
layout.ts     where everybody stands (pure)
protocol.ts   what a phone and the lobby say to each other
games.ts      the games on offer
screen.ts     the big screen: everybody's connection, and the game in a frame
phone.ts      the phone, served at /join
```

**How a game fits in.** The lobby keeps the connections. A game's own page runs in a frame on the big screen, and its phone page in a frame on each phone, unchanged. The lobby's messages have an `r`; everything else is passed on to the game as it came. So nobody joins twice, and a phone that has been pointed at the screen once stays pointed.

## Add a game

1. Give `Phones` a `play(players)` that starts a game for that many people at once. Seats are 0 to `players - 1`.
2. Call `phones.report(playing, winners)` whenever the game is drawn. When `playing` turns false the lobby takes over, and `winners` are the seats that won: several for a tie, none for a game without a winner. Without a winner the lobby shows only a strip at the bottom, so the game can have an ending of its own.
3. Say people's names with `playerName(seat)` from `src/motion/names.ts`, and take their colours from `--player-1` to `--player-8` on `.stage`, read after creating `Phones`.
4. Hide what the lobby does, such as "Play again", with `html[data-lobby]`. `.app-header`, `.panel`, `.pair` and the phone's Start button are hidden already.
5. Add an entry to `games.ts`, with an upright picture of the game (720 × 900) in `art/`. `fewest` is how many people it needs: the lobby doesn't start it with less.

A game that isn't about motion uses `startPlayer` on the phone. In the lobby it skips the name and is ready at once.
