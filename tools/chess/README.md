# Chess

Chess for two, and everybody else watches. The board is on the big screen and on every phone: each player sees it from their own side, and whoever watches can turn it round.

```
rules.ts       how the pieces move, as (position, move) -> position
match.ts       one game: turns, clocks, draws, and how it ends, as (match, event, now) -> match
view.ts        what the big screen tells a phone, and what a phone asks for; checked on arrival
text.ts        everything the screens say
board.ts       the board in any element: taps, drags, and a gamepad's steps
plate.ts       a player's name, clock and captures, beside the board
pieces.ts      the drawings
gamepad.ts     what a gamepad at the big screen does
screen.ts      the big screen: keeps the game and tells every phone
phone-page.ts  a player's phone, or a spectator's
```

**Moving.** Tap a piece and then where it goes, or drag it. Only squares the rules allow are marked. `move Nf3` in the command palette works too. A phone shows its own move at once, and the big screen checks it and tells everybody. A move says how many came before it, so one that arrives twice or too late does nothing.

**Ending.** Checkmate, resigning (two taps), or running out of time. These are draws by themselves, without anybody claiming them: stalemate, the same position for the third time, fifty moves each without a pawn or a capture, and too few pieces left to mate. Both can also agree on one. A player can offer a draw once per move of their own. Running out of time against a lone king is a draw too.

**The clock.** Off, or 3 to 20 minutes each. White's first move is free. It stops while the lobby's menu is open. It goes on while a player's phone is asleep.

**Watching.** Seats after the two players' get the same view, and nothing they send counts. The lobby opens the page on their phones because the game is `watchable` in `tools/lobby/games.ts`. Somebody with a gamepad has the big screen.

**Gamepads and the keyboard.** At the big screen, the stick goes from square to square, <kbd>A</kbd> picks up and puts down, <kbd>B</kbd> lets go. The mouse moves pieces there too, for players who have no phone.

**Without the lobby.** The first two phones play, and the rest watch. Whoever has waited longest is in the next game. With one phone, whoever is at the screen plays the other side, and without any, two people share the screen. The game survives a reload.

**In the lobby.** The last position stays for six seconds before the lobby says who won. A draw is nobody's win.
