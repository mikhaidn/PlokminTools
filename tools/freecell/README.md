# FreeCell together

One FreeCell for up to eight people. The big screen and every phone show the same table, and anyone can move a card. The table is [The Parlor's](https://github.com/mikhaidn/TheParlor) own page in a frame, so its cards, hints, settings and rules are the ones you know, and none of them are copied here.

```
sync.ts        who has which version of the game, and what the screens say to each other
parlor.ts      The Parlor's page in a frame, and what the two pages promise each other
screen.ts      the big screen: its game is the one that counts
phone-page.ts  the same table on a phone
```

**Two sites, one address.** The Parlor is at `/TheParlor/` next to this site, so the pages can call each other directly. This one sets `window.parlorTable` before the frame loads, and The Parlor's `site/js/shared.js` looks for it there and says what each part does. Without The Parlor beside it, such as in `npm run dev`, the page says that it didn't open.

**Staying in step.** A game is a deal number and a list of moves, about 3,000 characters for a whole solve. A phone shows its own move at once and sends the game with the version it was based on. If somebody else was faster, it gets the big screen's game back instead. The Parlor checks every move from another screen against the rules. News that comes while somebody is dragging a card waits until they let go.

**Your cards.** A card somebody has picked up is ringed in their colour, with their name, on every other screen.

**An older Parlor.** Whoever has The Parlor installed gets its pages from there. If the page in the frame doesn't answer, this one lets a waiting update of The Parlor take over and opens it again.

**In the lobby.** Everybody who played wins together. Another game of The Parlor could come in the same way: its page needs the few lines about `shared` from `site/js/freecell-page.js`, and this one a different address.
