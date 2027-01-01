# Bowling

Ten-pin bowling with phones as the balls. **A lane each:** up to eight phones at once, and nobody waits. **One lane:** one to eight players, taking turns with a phone each or passing one around. Games are 3, 5 or 10 frames, and the last frame always has its extra balls.

## Play

1. Open the page on a laptop or TV. Everyone scans the same code; the first phone is player 1. Lanes are added as phones join.
2. Tap **Pick up the ball**, allow motion, point the top edge at the screen and tap to centre.
3. Wrap your whole hand around the phone. It never has to let go.
4. To bowl from further left or right, tap **Step left** or **Step right**. The whole line moves with you, and you stay there until you step again.
5. Point at the pins. A dotted line on the lane follows the phone. Hold still until it beeps.
6. Swing back past your leg, then forward. The ball leaves by itself where your arm is fastest.

**Only one phone?** Open the page on it and flick up the lane. Lean the flick to aim, bend it to hook, and tap ◀ ▶ to step aside. To play with others, choose more players and pass it around.

- **Nothing else throws.** Pointing, then behind you, then forward, in that order. Raising the phone to aim or letting your arm hang keeps the ball. After a swing that didn't count, point again.
- **Pace** is how fast your arm came forward.
- **Hook** is your wrist turning as your hand comes forward. The first half of the lane is oiled, so the ball bends late. Slower balls bend more.
- **Swinging across your body** pulls the ball that way. Up to 12 degrees is forgiven.
- **Feels off?** Tap **Tune my throw** on the phone and make three normal throws. They become medium and straight, however your arm goes. If it is still off, **Copy my last throws** gives a text to paste into a chat.
- Taking turns, if everybody has a phone, each bowls only its own player's balls. Otherwise any phone bowls for whoever is up.
- No motion sensors? Flick the ball up the phone's screen: lean the flick to aim, bend it to hook. No phone? <kbd>←</kbd> <kbd>→</kbd> aim, <kbd>Q</kbd> <kbd>E</kbd> step aside, <kbd>A</kbd> <kbd>D</kbd> hook, and <kbd>Space</kbd> starts and stops the power meter. The keyboard bowls for whoever has no phone.
- **Gamepad?** The left stick or the cross aims, <kbd>LB</kbd> and <kbd>RB</kbd> step aside. Hold <kbd>A</kbd> while the power meter climbs and falls, and let go to bowl. Lean the stick as you let go to hook, and <kbd>B</kbd> puts the ball back.
- Joined in the middle of a game? You get a lane when the next one starts.

## Anime mode

**Style: Anime** in the setup, or in the host's settings in the Game Lobby. The game is the same, only the picture and the sounds change. `style normal` in the command palette turns it off in the middle of a game.

- A game opens with the name of its episode, the last frame is announced, and it ends **To be continued**.
- Winding up gathers power around the ball, and the camera leans in. Every throw is a special attack with a name that fits its speed and hook.
- The hit is three impact frames, then slow motion, then the picture catches up with the game, which never waited. The sounds and the score are on time.
- Every ball gets a verdict in letters as wide as the lane: **NICE!** from eight pins, and up to **TURKEY!!!** and beyond. Strikes in a row feed the fire around the next ball.
- **No two throws alike.** How the ball leaves, whether and how the pins see it coming, what flies off the hit and what is acted out around the verdict each have several versions. `director.ts` shuffles them: never the same twice in a row, and likelier the longer it has been. To add one, name it there and draw it in `endings.ts` or `anime.ts`.
- Some things have to be earned or stumbled on: a pin that wobbles with few left gets a close-up, three strikes bring a guest, and now and then somebody crosses a lane that waits.
- **Flashes.** All lanes together get one set of impact frames in 1.5 seconds, which keeps it under three flashes a second. Other hits in that time do without. Where the system asks for less motion there are no impact frames, no slow motion, the camera stays put and nothing flickers.

It is a file of its own that only loads when it is turned on. It uses flat shapes, no filters and no shadows, paints each lettering once, and draws the katakana from strokes, because many TVs have no Japanese font.

## How it fits together

```
score.ts               ten-pin scoring for any number of frames
pins.ts                the ball, the pins and what happens when they meet
game.ts                pure rules: (state, inputs) -> state at 120 Hz; whose turn, on which lane
hand.ts                point, swing back, swing forward -> { power, aim, hook }
gamepad.ts             the same from a gamepad
layout.ts              how many rows and columns of lanes, and which frames fit
view.ts                canvas drawing, one view per lane
moments.ts             anime mode without the drawing: the words, how time stops, how often it may flash
kana.ts                the katakana, as strokes
director.ts            which version of each moment comes up
anime.ts               anime mode's drawing, camera and sounds, handed to view.ts as its `drama`
endings.ts             what is acted out around a verdict
faces.ts, ink.ts       the ball and pins as characters, and the shapes everything is made of
text.ts                every word on the screen and the phones
screen.ts, thrower.ts  the two pages; main.ts picks one from the link
```

Phones, clock and rollback come from [src/motion](../../src/motion/README.md).

**Pins.** They move on the floor plan and lean. A pin knocked past its tipping point falls, and while it falls it is as long as a real one, so it takes its neighbours with it. The rack is a real one: 12 inches between pins, each 15 inches tall. The ball is heavier than a real one for its pins (6.5 of them, not 4.5) and pins hardly hop, because that is what looks heavy. There is no chance in it: the same ball always knocks down the same pins, which rollback needs. The pocket, 6 to 10 cm beside the head pin, strikes well over half the time, more with a hook, and dead centre hardly ever. The tests hold it to that.

**Late balls.** A throw is stamped with the moment the arm was fastest and filed under it, so network delay doesn't move it. One too late to rewind to (0.75 s) still rolls, only later.

## Limits

- Until somebody tunes it, their arm is read by `STANDARD_HAND` in `hand.ts`, whose numbers are estimates. So is the aiming range.
- One screen for everyone, as in the other games.
