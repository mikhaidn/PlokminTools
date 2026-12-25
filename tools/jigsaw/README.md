# Jigsaw

One puzzle for up to eight people. The big screen shows the whole table, and every phone shows the same table as close as its owner likes. Anyone can move any piece that isn't in somebody else's hand.

```
cut.ts         the table, the board, and how a picture is cut (pure)
table.ts       what hangs together, where it lies, who holds it, what fits (pure)
camera.ts      which part of the table a screen shows (pure)
wire.ts        what a phone and the big screen say to each other
mirror.ts      a phone's copy of the table, ahead of the big screen by its own moves
pictures.ts    the three pictures, drawn by code
view.ts        draws the table, the same on every screen
hands.ts       fingers and mice: moving pieces, moving the table, zooming
gamepad.ts     a gamepad's hand on the table
screen.ts      the big screen: its table is the one that counts
phone-page.ts  a phone
```

**Who is moving what.** A piece in somebody's hand is lifted, ringed in their colour, and has a pointing hand with their name at its lower edge. It leaves a trail while it moves. On a phone that is looking elsewhere, the name waits at the edge, on the side where the hand is. On the big screen their name at the top fills with their colour.

**Gamepads.** Each has a hand on the table, with its owner's name when it is on the big screen. The left stick moves it, the cross moves it slowly, and <kbd>A</kbd> picks up and puts down. Holding <kbd>A</kbd> drags. On a phone <kbd>Y</kbd> goes closer or back, <kbd>X</kbd> shows the finished picture, and the table slides along with the hand.

**Rules.** Pieces never turn. Let go of a piece close to where it fits, and it snaps to its neighbour, or onto the board for good. Everything that hangs together moves as one. So a group is one number pair, how far off it lies from where it belongs, and two neighbours fit when theirs are the same.

**Staying in step.** Every change sends the whole table, 1 to 3 kB, over the reliable channel. While pieces are in hands, their positions go around 30 times a second over the lossy one, tied to the version of the table they belong to. A phone shows its own moves at once. It numbers what it takes hold of, and the big screen says up to which number it is done, so the phone knows when to stop trusting itself. If two people reach for one piece, the first to arrive gets it, and the other's hand opens.

**Another picture.** Add a function to `pictures.ts` that draws 750 × 500, its name to `PICTURES` in `table.ts`, and its words to `text.ts` and `tools/lobby/games.ts`. Random numbers have to come from the `roll` it is given, or every device draws another picture.

**The corner.** No piece can lie at the bottom right (`CORNER` in `cut.ts`), because the lobby shows its code there, nor behind the words at the top (`WORDS`).
