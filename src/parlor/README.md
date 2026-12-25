# Parlor cards

The table, cards and lettering of [The Parlor](https://github.com/mikhaidn/TheParlor), for card games here. Copied from its `site/parlor/` and `site/fonts/` at commit `4cfe63d`; change the look there first.

- `parlor.css`: the colours of the felt, the cards and the one brass accent, scoped to `.parlor`, and the card itself. `--pl-w` sets a card's width.
- `card.ts`: `playingCard({ rank, suit })`, or `playingCard(null)` for its back.
- `phone.css`: the page around a hand of cards on a phone, for the elements `startPlayer` needs.
- `fonts/`: Fraunces for cards and titles, Instrument Sans for the rest, each with its Open Font License.
