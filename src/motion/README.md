# Motion games

What a game needs to use phones as controllers for one big screen. Nothing here knows which game it is.

```
rollback.ts        snapshots, late inputs, replay
mirror.ts          the same match on every phone, a step ahead of the network; cast.ts is the screen's half of it
clock.ts           the phone stamps moves on the screen's clock
quat.ts, peak.ts   attitude maths; bursts of rotation and when each was fastest
push.ts            how fast the phone is being pushed, felt over a fifth of a second
swing.ts           a burst or a swipe -> { when, power, lift, curve }
takes.ts, feel.ts  separate movements out of a stream; what is remembered about how somebody moves
tune.ts, record.ts a few normal swings to learn from; the last few as text to paste into a chat
delay.ts           how far behind this screen’s picture is; delay-check.ts measures it
stance.ts          which side of the body the phone is on
seats.ts           which phone is which player: two, or as many as eight if a game asks
protocol.ts        what a controller and a screen say; validated on arrival
link.ts            WebRTC: a lossy channel for attitude, a reliable one for moves
room.ts, mqtt.ts   pairing; qr.ts draws the code
phone.ts           the phone's page: pair, allow motion, point at the screen, play
player.ts          the phone's page for a game without motion: a name, a seat, and the game's own messages
touch.ts           fingers on the phone's pad, or on the game itself when there is only one device
phones.ts          the screen's side of that
keyboard.ts        a keyboard as one of those, or as two
gamepad.ts         an Xbox controller or its like, as a player; pad-focus.ts gets around a page with one, and
                   pad-hand.ts plays one in tests
com.ts             computer players: who they are, and what makes them human
code.ts            joining a room with four letters instead of the code
lobby.ts, names.ts being played inside the lobby: its phones, its colours, and what people are called
synth.ts           sound; motion.css styles both pages
score.ts           music as text; band.ts plays it on instruments of its own, in band-worker.ts
music.ts           what plays under a game while it is on
```

A game brings its rules as a pure `(state, inputs) -> state`, something that turns motion into its moves, and a page with the elements `phone.ts` looks for. Moves go as `act` messages with a name only the game understands, and a power, an aim and a curve if it wants them.

**Centring.** A game can centre in its own way with `centre`, such as for a phone that hangs down and points at nothing.

**Two hands.** With `touchToo`, fingers on the phone reach the game while it is being moved, so one hand can point and the other swipe. A game with a mark on the screen works out where the phone points on the phone itself, and sends it as an `aim` message on the fast channel: then the throw and the mark can't disagree.

A motion game can tell a phone more than words and cues: `Phones.tell(seat, data)` arrives in the optional `message` of `startPhone`. Fishing sends how tight the line is.

**Every attitude, in time.** `pose` messages also carry `at`, the screen's clock when the phone was held that way, and `push`, its speed in m/s to the east, north and up. Both are optional. A game that simulates what is held, rather than reading swings, files each one as an input at that time: wall practice in Return Machine does. They come over the lossy channel, so some are missing or out of order.

**Games without motion** use `player.ts` on the phone instead of `phone.ts`, and say what they like in `game` messages: `Phones.tell(seat, data)` to one phone, `Player.tell(data)` to the screen, at most 60,000 characters each. The receiving side checks them. With `keepSeats`, a seat stays with its phone until the game releases it, even if the screen reloads, so a newcomer never sees what was meant for somebody whose phone went to sleep.

**The match on every phone.** A game without motion can be played on the phone's own picture, with or without a big screen. The device that opened the page still decides what happened, but nobody waits for it. Its game puts every input through a `Cast` instead of straight into its `Rollback`, and calls `frame` with every frame. A phone feeds what arrives to a `Mirror`, and tells it what its own player does. The mirror runs the same rules, does the player's own moves at once, and slots in everybody else's when it hears of them. About once a second it gets the whole state of half a second ago, so a message that came late, or a browser that rounds a sine differently, never matters for long. The game brings something that makes its state small, and something that checks what arrives. After a second and a half of silence the phone stops guessing, and in the lobby it stands still with the menu open. 6 Ball Monty is the shortest example. A phone or tablet that opens such a game is a player itself, unless somebody takes it out.

**Gamepads.** One can be paired with the big screen's device or with a phone, and does the same on both. A game says what the buttons do in one `PadGame`: its `hand` gets a look at the gamepad with every frame and answers with ordinary moves, `aim` messages or game messages, and its `help` is what people read. Give it to `Phones` as `pad`, and to `startPhone` as `pad`. On the big screen it is then one more phone, with a seat, `cue`s it feels as shaking and everything `Phones.tell` says. `phones.isPad(seat)` is for hints that would tell somebody to pick up a phone. `startPlayer` takes a `pad` function instead, and where there is none, or it returns false, the cross goes from button to button and <kbd>A</kbd> presses. Browsers only mention a gamepad once one of its buttons has been pressed, and number the buttons by where they are, as on an Xbox controller. In the lobby, each half of the keyboard can be a gamepad too. A game that names buttons in a hint of its own passes it through `phones.words(seat, text)`, which turns them into keys, and one that aims with the stick says `gentle: true`, so that a tap on a key is a small step. Test a `PadGame` with `Script` in `pad-hand.ts`, and the pages with `e2e/pads.ts`.

**Computer players.** The lobby can seat some, and to a game each is one more phone: its moves come in through the same `move`, `aim` and `game`. A game says how it plays in one `ComGame`, the `com` of its `Phones`. That looks at the game's state with every frame and does what somebody would, a little late and a little off, by how well this one is supposed to play. `com.ts` has what they share, and `com-testing.ts` plays them against each other in tests. They cheat at nothing: whatever they do, a phone could have done.

**Tuning.** People swing at very different speeds, and every swing rolls the wrist and climbs a little. A game that sets `tuning` in `startPhone` gets a "Tune my swing" button: a few normal swings go to its `fit`, and the numbers that come back replace the standard ones (`SwingFeel`, `HandFeel`). A game with gentle movements, such as a putt, sets `gentle` as well, or they go unnoticed. The numbers stay in this browser, by kind of movement, so they hold in the lobby and on the game's own page. The same step copies the last few movements as text, whether or not the game saw anything in them. `node scripts/read-swings.ts <code>` prints one and plays it through today's detectors.

**A slow screen.** A TV can show the picture a tenth of a second late, so people move that much late too. `screenDelay()` in `delay.ts` gives the milliseconds, measured once per browser and shared by every game. Take it off the time of a move that answers the picture (`msg.at - screenDelay()`), before looking up its tick. To offer the check, spread the `commands` of `delayCheck(phones)` into the palette, hold the frame loop while it is `checking`, and give the page a `check-delay` button and a `#delay-text`. For the lobby, add `DELAY` to the game's `actions` in `tools/lobby/games.ts` and run `check-delay` when the action `delay` arrives. Leave it out where the phone itself says when to act, as in Fishing: somebody who felt the bite didn't wait for the picture. `checkDelay(phones, into)` is the check alone: it covers an element, and gives the milliseconds, or null if nobody answered. It works with phones that run `startPhone`. Kendo is the shortest example.

**A weak screen.** Some TVs can't fill all their pixels 60 times a second. `Sharpness` in `src/shared/sharpness.ts` takes fewer, a step at a time, until the frames come in time, and gives them back where that doesn't help. A view sizes its canvas by `sharp.ratio()`, asks `sharp.keepUp()` with every frame it draws, and sizes the canvas again when that is true. Keep it apart from what else a new size does, if that moves the camera. Bowling is the shortest example.

**Pairing.** The code holds a random secret. Both devices derive a topic and an AES key from it and swap WebRTC offers through three public MQTT brokers at once. The brokers see a random topic, ciphertext and your IP address, as any website does. Public STUN servers of Google and Cloudflare help the devices find each other. After that everything runs directly between them. Pages in the same browser pair without the internet.

**In the background.** A phone's page that nobody has looked at for half a minute leaves the brokers and stops offering, and comes back as soon as it is looked at. A big screen does that only after half an hour, because it can be out of view while people join. Whoever is connected already stays connected.

**Older browsers.** Many TVs have a browser from years ago. `src/shared/older-browsers.ts` fills in the functions they lack, on every page, back to Chrome 87.

**Four letters.** They are too few to be a secret, so they only name a place to ask. The phone sends a public key there, and the screen answers with the room's real secret, sealed for that phone alone. Anyone who guesses the letters can join, as anyone who sees the screen can, and the host can take them out.

**Music.** Every game has a tune in its own `music.ts`, a `Score` that goes to `Phones` as `music`. It starts when `report` says the game is on, gets quieter while the host has the menu open, stops for the delay check, and steps back for a moment whenever `synth.ts` makes a sound, so whatever a player has to hear is on top. Scores are text: a part is a voice from `VOICES` in `band.ts` and a row of steps, such as `C4 - . E4+G4 | x . x? x!`. Bars and lengths are checked by `tools/lobby/tunes.test.ts`. All of it is written for these games and worked out in the browser, so there are no recordings, no downloads and no licences. A tune that is ready to play takes about 15 MB of memory a minute, so `music.ts` lets go of one that has been off for ten seconds, and works it out again when it is wanted.

**In the lobby.** The [lobby](../../tools/lobby/) shows a game's own page in a frame, on the big screen and on each phone, and `Phones`, `startPhone` and `startPlayer` find it there by themselves. They take their connections from it instead of pairing, and set `<html data-lobby>`, which hides the setup panel and everything else the lobby does. [How to add a game](../../tools/lobby/README.md#add-a-game). A game can also have the lobby put another one on over it with `phones.aside`: [a game inside a game](../../tools/lobby/README.md#a-game-inside-a-game).

**When it doesn't connect.** A broker that hangs or goes quiet is dropped and tried again, at once when the device wakes up. `join` keeps trying and tells `progress` why there is no link yet: `offline` (no broker), `silent` (no answer, so probably an old code) or `blocked` (the screen answered, but the direct connection fails). With it come the `Facts`: how many brokers each side reaches, which addresses they offered, how often they connected. The lobby's phone page shows them in small print when it is stuck, so that a screenshot is enough to go by. An ad blocker for the whole house, such as Pi-hole, has to let through `broker.emqx.io`, `broker.hivemq.com`, `test.mosquitto.org`, `stun.l.google.com` and `stun.cloudflare.com`.

**Limits.** There is no TURN relay: a phone on mobile data and a screen on a strict network may not connect. Sharing a Wi-Fi usually works best, but not always: browsers hide a device's local address behind an mDNS name, and where the other device or the router doesn't pass those on, mobile data can work when the Wi-Fi doesn't. Motion sensors need HTTPS, so a phone can't use a plain `npm run dev` address on your network.
