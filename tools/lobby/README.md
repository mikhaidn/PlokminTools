# Game Lobby

One room for every phone game. Open it on a TV or a computer. Everybody joins once, by scanning the code or by opening `/join` and typing four letters, and stays in for the evening.

**The host.** Whoever joins first. Their phone picks the game and starts it, or lets everyone vote: people hold what the game they want is played with, and their heads show on its poster. The host's own vote settles a tie. The host can hand over to somebody else, or take someone out. If they leave, whoever has been there longest takes over. If their phone is only quiet for eight seconds, that person stands in, and the role goes back as soon as the phone does. The big screen can do all of it too, with a mouse or from the command palette.

**Posters.** They hang in a grid of up to three rows, with four or five in each. The one in front is larger. Every game has a poster, except that all card games share one, and so do the two drawing games and everything that is played in front of a camera ([Bare Hands](../bare-hands/README.md)). People vote for a poster. Which game on it is played is up to the host, on their phone, also while the vote is open. Until they say, it is the first one that enough people are here for.

**The menu.** The host's phone has the same one in every game, so the big screen can do without a mouse. Opening it holds the game still for everybody. It has the game's settings, how loud the big screen is and whether with music, whatever only this game can do, starting over, picking another game, and the people. While a game is on between turns of Lamplighters, it can also skip that one.

**The mouse.** Whoever has one at the big screen can do what the host can, without being the host or anybody in the room. A click picks a poster, also before anybody has joined. Once the mouse has moved, the lower left corner has buttons to start, to hold a vote, and for the settings and the people. During a game, moving it brings up **Menu** in the lower right corner for three seconds, which holds the game still like the host's. When the host has a gamepad, the lower left corner is for whichever of the two was used last.

**Coming in late.** Whoever joins while phones are being picked up plays too, if there is room. Jigsaw, FreeCell, Shuriken, Fishing, Meltdown, Night Freight, Hold'em, Lamplighters, Smudge Match, Paperweight, Dead Letter and Hold Everything also take people in the middle of a game: they play at once, at the poker table from the next hand, in Smudge Match from the next page, in Dead Letter from the next word, in Hold Everything from the next drawing, and in Paperweight they vote. The others would be spoiled by it, so there people wait for the next game, or for the host to start over.

**Watching.** In most games, whoever isn't playing looks at the big screen. In [Chess](../chess/README.md) they have the board on their own phone as well, also when they come in late, and can turn it round. They are still in line for the next game.

**Music.** The lobby has a tune of its own, whenever no game is on, also before anybody has joined. Most browsers stay silent until the big screen has been clicked once or a key pressed, and until then **Click for sound** is beside the QR code. After that the same button stops the music and starts it again. It also stops while the page is in the background. It is softer while phones are being picked up, and gone once the game plays its own. During a game it isn't kept in memory either, so it may take a moment to come back. **Music** and **TV sound** in the host's settings go for both, and so does **Mute**, which is always at the top of the host's phone.

**Gamepads.** One paired with the big screen's device joins with any button, as Pad 1, Pad 2 and so on, with no phone. Everybody else sees them as one more person, and the first one in is the host like anybody else. What that host can do is in the lower left corner: the stick or the cross goes from poster to poster, <kbd>X</kbd> opens the settings of the game, <kbd>A</kbd> or <kbd>Start</kbd> starts, <kbd>Y</kbd> opens and ends a vote. In a game <kbd>Start</kbd> is the menu. The buttons of each game are on the screen until everybody has pressed <kbd>A</kbd>, and again in the menu. Texas Hold’em, Crossed Lines, Paperweight, Smudge Match, Dead Letter, Hold Everything, FreeCell and Windfall need a phone, so there whoever has a gamepad at the big screen watches. A gamepad paired with a phone works the lobby's pages there, and is the controller in that person's games. <kbd>Start</kbd> opens the host's menu.

**Who is player 1.** Players are in the order they came. **Recalibrate players**, for the host and for the mouse, starts over: everybody presses their button in the order they want to play, on a phone, a gamepad or the keyboard, and the first is player 1. That is their side of the screen and their turn in every game from then on, and where not everybody fits, the first ones go first. It ends once everybody has pressed. **Done** ends it earlier, and whoever hasn't pressed sits out, until they say otherwise on their phone or press <kbd>A</kbd> on their gamepad. Names, colours and wins stay with the person.

**The keyboard.** **Play with the keyboard**, among the mouse's buttons, takes a place in the room for whoever is at the big screen. They are WASD, and have the arrows as well while they are alone. A second person joins with a key on the right half, such as the comma, and is Arrows. To the games each of them is one more gamepad, so they can play whatever a gamepad can, and what the keys do is on the screen in the same places. <kbd>Esc</kbd> holds the game and opens the menu for the mouse, instead of ending it. **Settings and people** takes them out again. The mouse stays out of it: it runs the lobby, whoever plays.

**Camera games.** The big screen turns its camera on for the first one, and keeps it for the next, so people go through the check once an evening. It is off again as soon as a game without it starts, or after two minutes without any. The picture stays on the device.

**Computer players.** [Lamplighters](../lamplighters/README.md), [Smudge Match](../smudge-match/README.md) and [Dead Letter](../dead-letter/README.md) have them, for as many as the host wants. Left alone, they keep one person company and otherwise fill up to the fewest the game needs, so two people can play Dead Letter with one of them. They are only in the room while that game is on, and make way for whoever comes in. They never host.

**The line.** When more people are here than a game has room for, whoever has waited longest plays next. Winning against somebody counts as a win, whichever game it was.

```
room.ts       who is here, the host, votes, the line, wins (pure)
text.ts       what the screen and the phones say about it (pure)
pads.ts       what somebody with a gamepad at the big screen can do (pure)
layout.ts     where the posters hang and everybody stands (pure)
protocol.ts   what a phone and the lobby say to each other
controls.ts   buttons that the host's phone and the big screen both have
games.ts      the games on offer
screen.ts     the big screen: everybody's connection, and the game in a frame
phone.ts      the phone, served at /join
```

**How a game fits in.** The lobby keeps the connections. A game's own page runs in a frame on the big screen, and its phone page in a frame on each phone, unchanged. The lobby's messages have an `r`; everything else is passed on to the game as it came. So nobody joins twice, and a phone that has been pointed at the screen once stays pointed.

**Old pages.** After a deploy, a browser can still have a game's page from before it. The lobby asks for each page by the deploy it belongs to, and opens a page again that doesn't find the lobby around it. The lobby, the join page and the list of tools reload themselves after a deploy, as soon as no game is on and nobody is typing. The room and its code stay the same.

**What is loaded.** The page loads itself and the pictures of the games. A game's page is only loaded when it is put on, and goes when it is over. The service worker saves for offline only what this screen has opened, where other pages save the whole site.

**No connection.** After ten seconds a phone says what is wrong: it is offline, the screen doesn't answer, or the screen answers but the networks keep them apart. The big screen says so when it can't reach the pairing services itself.

## A game inside a game

A game can have the lobby put another one on over it, as [Lamplighters](../lamplighters/README.md) does between turns:

```ts
const result = await phones.aside({ game: 'bowling', seats: [0, 2], options: { frames: '3' } });
```

The lobby seats those players, starts the other game with these options, and shows who won. Then it goes back, and `result` has the `winners` and `scores` by the seats of the game that asked. It is null when the host skipped the game or fewer than two could play it. Meanwhile the first game stays loaded behind it. Phones open its page again afterwards, so it has to send them everything in `joined`. Whoever isn't in the other game watches, somebody new comes in when it is over, and only the outer game counts as a win.

## Add a game

1. Give `Phones` a `play(players)` that starts a game for that many people at once. Seats are 0 to `players - 1`. If people can come in later as well, take them in `joined` and say `latecomers: true` in `games.ts`. They usually get the next seat, but a seat may stay empty.
2. Call `phones.report(playing, winners)` whenever the game is drawn. When `playing` turns false the lobby takes over, and `winners` are the seats that won: several for a tie, none for a game without a winner. A third argument has everybody's scores by seat, the higher the better, for a game that is played inside another. Without a winner the lobby shows only a strip at the bottom, so the game can have an ending of its own.
3. Say people's names with `playerName(seat)` from `src/motion/names.ts`, and take their colours from `--player-1` to `--player-8` on `.stage`, read after creating `Phones`. Start the page with `styled()`, as the others do in `main.ts`: Safari can run it before its CSS is there, and then every colour is empty.
4. Hide what the lobby does, such as "Play again", with `html[data-lobby]`. `.app-header`, `.panel`, `.pair` and the phone's Start button are hidden already.
5. Never show a setup, a QR code or a start button of the game's own there. List what the host can choose under `options` in `games.ts`, and take it as the second argument of `play`: `{ frames: '5' }`. Something the host can do in the middle of the game, such as skipping somebody, goes under `actions` and arrives in the `action` option of `Phones`.
6. Stand still while `phones.paused`. In a frame loop that is one line after the time has been read: `if (phones.paused) return void requestAnimationFrame(frame);`. `Phones` passes no swings or buttons on meanwhile, and the lobby covers the other phones. A game with a clock of its own uses the `pause` option too. Starting over loads the page again, so there is nothing to reset.
7. Make every sound with `src/motion/synth.ts`. Then the host's **TV sound** (off, quiet, medium, loud) works by itself. Give `Phones` a tune as `music`, in a `music.ts` of the game's own: it plays while the game is on, and the host can turn **Music** off. [How to write one](../../src/motion/README.md). A game with sounds from somewhere else takes the `loudness` option of `Phones`, 0 to 1, as FreeCell does.
8. Leave the lower right corner of the big screen free, 160 × 235 of 1600 × 900: the lobby shows the QR code, the address and the letters there. With six or more playing it shows only the letters.
9. Add an entry to `games.ts`, with an upright picture of the game (720 × 900) in `art/`. `fewest` is how many people it needs: the lobby doesn't start it with less. If everybody wins or nobody does, say what they did in `together`: `'solved it'`. A card game gets `kind: 'cards'` and goes on the Cards poster by itself, and one about drawing `kind: 'drawing'`. One with `handsFree` that is usually played like that goes on the Bare Hands poster, and into [Bare Hands](../bare-hands/README.md#add-a-game) itself: give it `moves` and `scoreText` as well. An option that only means something with two or more people gets `company: true`, and one that only works with so many gets `most`. Another kind of game that should share a poster needs a line in `KINDS` first. A game with `watchable: true` is opened on the phones of everybody else too: they are `joined` in the seats after the players', so give `Phones` 8 `seats`, and take moves only from the seats that `play` was for.

Give `Phones` a `pad` as well, or mark the game `phoneOnly` in `games.ts` if it has something to hide or to draw. See Gamepads in [the notes](../../src/motion/README.md).

A game with `COMS` and `SKILL` among its options in `games.ts` gets computer players. In the room each of them is a person with `com`, always there and always ready, whose connection leads nowhere. Every game they can end up in needs a `com` for its `Phones`: see Computer players in the notes.

A game that isn't about motion uses `startPlayer` on the phone. In the lobby it skips the name and is ready at once.
