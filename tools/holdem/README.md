# Texas Hold'em

No-limit Hold'em with play chips for two to eight people. The big screen is the table; each player's cards are on their own phone.

```
cards.ts       the deck, a fair shuffle, and what a hand is worth
table.ts       the rules: blinds, betting, side pots, showdown, as (table, event) -> table
view.ts        who may see what; checks what phones send
text.ts        everything the screen and phones say
pace.ts        when the next card or the next hand comes by itself
layout.ts      where people sit
screen.ts      the big screen: keeps the table, deals, draws, talks to phones
hand.ts        one player's cards and buttons, in any element, speaking through a function
phone-page.ts  that hand on a phone that scanned the code
```

**Private cards.** The big screen holds the deck. A phone is only ever sent `seatView(table, seat)`: that player's own cards, the board, and what they can do. It is sent again in full after every change, so a phone that reloads or wakes up needs nothing else. A seat stays with its phone until its player leaves, even if the screen reloads. Whoever is at the big screen's computer could still look in the browser's developer tools, so play with people you trust.

**Gamepads.** One paired with a phone works that phone: the cross goes from button to button and up to the cards, and <kbd>A</kbd> presses. The first press only marks a button, so nobody bets by accident. At the big screen a gamepad can't play, because its owner would have nowhere to see their cards.

**House rules.** Everyone who reaches a showdown shows their cards. Anyone else can choose to, once the hand is over. The button passes to the next player with chips, so somebody can now and then miss or repeat a blind when people come and go. A phone that has gone quiet for 15 seconds on its turn checks, or folds if it can't, and isn't dealt in until it's back. Out of chips, you can take more; the final standings count them.

**In the lobby.** One game there is a knockout that lasts about ten minutes: 500 chips each, blinds up every 2 hands, and no buying back in. It ends when one player has all the chips. After ten minutes the hand being played is the last, and the most chips win. If everybody else has gone, whoever is still there wins after 15 seconds. The table isn't kept over a reload, because the lobby seats people again for each game.
