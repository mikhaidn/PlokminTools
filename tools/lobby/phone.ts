/** A phone in the room: joins once, and then holds whatever the game needs. */
import '../../src/design/index.css';
import './style.css';
import { CODE_LENGTH, findRoom, isCode, tidyCode } from '../../src/motion/code.ts';
import { ownPads, watchPads } from '../../src/motion/gamepad.ts';
import { join, type Facts, type Link, type LinkHandlers, type Progress } from '../../src/motion/link.ts';
import type { Held } from '../../src/motion/lobby.ts';
import { PadFocus } from '../../src/motion/pad-focus.ts';
import { LONGEST_NAME, tidyName } from '../../src/motion/protocol.ts';
import { isSecret } from '../../src/motion/room.ts';
import { unlockSound } from '../../src/motion/synth.ts';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { COLOURS, inkOn } from './colours.ts';
import { drawOptions, drawPeople } from './controls.ts';
import { drawFigure } from './figure.ts';
import { openGame } from './frame.ts';
import { ANY_GAME, gameBy, optionOf, posterBy, POSTERS, posterSlug, SOUND } from './games.ts';
import { readFromLobby, type ToLobby } from './protocol.ts';
import { canLineUp, person, running, type Person, type Room } from './room.ts';
import { alwaysNow, factsText, menuFor, notFoundText, optionsNow, phoneLineup, phoneScreen, pictureOf, SKIP, soundNow, troubleText, winsText, type Setting } from './text.ts';

/** Per tab, so two tabs can be two people, and in this browser, for when a new tab wants its old place. */
const ME_KEY = 'plokmin:lobby:me';
const BEAT_MS = 1000;
/** A screen that says nothing for this long after the phone wakes up has let go of it. */
const WAKE_MS = 1500;
/** Connecting takes a second or two. After this long, something is wrong and the page says what. */
const STUCK_MS = 10_000;

interface Me {
  secret: string;
  id: string;
  name: string;
}
type View = 'join' | 'wait' | 'room' | 'people' | 'lineup' | 'menu' | 'game' | 'out';

function readMe(store: Storage): Me | null {
  try {
    const me = JSON.parse(store.getItem(ME_KEY) ?? 'null') as Partial<Me> | null;
    return typeof me?.secret === 'string' && typeof me.id === 'string' && typeof me.name === 'string' ? (me as Me) : null;
  } catch {
    return null;
  }
}

const page = $('#phone');
const codeBox = $<HTMLInputElement>('#code');
const nameBox = $<HTMLInputElement>('#name');
const show = (view: View) => (page.dataset.view = view);

const invited = /^#room=(.+)$/.exec(location.hash)?.[1];
const secretInLink = invited && isSecret(invited) ? invited : null;
const last = readMe(localStorage);
const old = secretInLink && last?.secret === secretInLink ? last : null;

let me: Me | null = null;
let link: Link | null = null;
let leave: (() => void) | null = null;
let room: Room | null = null;
let place = 0;
let showPeople = false;
let heard = 0;
/** How loud the big screen was before it was muted. */
let loud = SOUND.usual;

const say = (msg: ToLobby, delivery?: 'fast' | 'sure') => link?.send(msg, delivery);

function linkText(text: string): void {
  $('#link').textContent = text;
  $('#link').hidden = !text;
}

// ---------- The game's page ----------

/** What the game in the frame wants to hear. */
let game: { round: number; on: LinkHandlers | null } | null = null;
let held: Held | null = null;
let watching = false;

/** Phones measure their heading from when somebody starts listening. The lobby never stops, so the next game's north is the same. */
function keepNorth(): void {
  if (watching) return;
  watching = true;
  window.addEventListener('deviceorientation', () => undefined);
}

function openRound(now: Room): void {
  if (game?.round === now.round) return;
  const mine: typeof game = { round: now.round, on: null };
  game = mine;
  window.plokminLobby = {
    phone: {
      me: { id: me!.id, name: me!.name },
      colours: now.chairs.map((n) => COLOURS[n]!),
      pads: () => (game === mine && link && inPlay() ? ownPads() : []),
      get held() {
        return held;
      },
      join(on) {
        // After the game's page has finished setting up.
        queueMicrotask(() => {
          if (game !== mine) return;
          mine.on = on;
          if (link) on.open(link);
        });
      },
      ready(how) {
        if (game !== mine) return;
        held = how ?? held;
        if (how?.motion) keepNorth();
        say({ r: 'ready' });
      },
    },
  };
  openGame($('#frame'), gameBy(now.pick), {
    secret: me!.secret,
    answered: () => game !== mine || mine.on !== null,
    failed: () => linkText(`${gameBy(now.pick).name} didn’t open on this phone. Reload the page to try again.`),
  });
}

function closeRound(): void {
  if (!game) return;
  game = null;
  delete window.plokminLobby;
  $('#frame').replaceChildren();
}

/** The game's own page is what this phone shows, with nothing over it. */
const inPlay = () => page.dataset.view === 'game' && $('#held').hidden;

// A gamepad paired with this phone works the lobby's pages, and the game's while there is one.
const focus = new PadFocus(() => $(`[data-for~="${page.dataset.view}"]`));
watchPads(ownPads, {
  moment: (_, m) => {
    // With a gamepad the menu is a button, not a corner of the screen to reach for.
    if (m.pressed('start') && !$('#menu-button').hidden) void palette.exec(`menu ${page.dataset.view === 'menu' ? 'close' : 'open'}`);
    else if (!inPlay()) return focus.moment(m);
    focus.leave();
  },
});

// ---------- The room ----------

const choices = new Map(
  POSTERS.map((g) => {
    const who = h('span', { className: 'dots' });
    const img = h('img', { src: g.art, alt: '' });
    const el = h(
      'button',
      { type: 'button', className: 'choice', dataset: { cmd: `choose ${g.slug}` }, style: `--focus: ${g.focus}` },
      img,
      h('span', { className: 'choice-text' }, h('strong', {}, g.name), h('span', {}, g.which ? g.about : g.games[0]!.seats > 2 ? `Up to ${g.games[0]!.seats} people` : `${g.games[0]!.seats} at a time`)),
      who,
    );
    $('#choices').append(el);
    return [g.slug, { poster: g, el, img, who }] as const;
  }),
);

function draw(): void {
  if (!room || !me) return;
  const now = room;
  const mine = person(now, place);
  const screen = phoneScreen(now, place);
  const host = now.host === place;
  page.style.setProperty('--me', COLOURS[place]!);
  page.style.setProperty('--on-me', inkOn(place));
  if (screen.view === 'game') openRound(now);
  else closeRound();
  const menu = menuFor(now, place);
  const lineup = phoneLineup(now, place);
  // Whoever comes back from it wants to see the lobby.
  if (lineup) showPeople = false;
  show(lineup ? 'lineup' : menu ? 'menu' : showPeople ? 'people' : screen.view === 'game' ? 'game' : 'room');
  page.dataset.screen = screen.view;
  // The game stays where it is under the menu, so it keeps its sensors.
  page.toggleAttribute('data-in-game', screen.view === 'game');
  $('[data-for=game]').inert = menu !== null || showPeople;
  $('#held').hidden = !screen.held;
  $('#held-text').textContent = screen.held;
  $('#frame').inert = !!screen.held;

  drawFigure($('#face'), null);
  $('#my-name').textContent = mine?.name ?? me.name;
  $('#my-wins').textContent = [host ? 'Host' : '', winsText(mine?.wins ?? 0)].filter(Boolean).join(', ');
  $('#people-button').textContent = `${now.people.length} here`;
  $('#people-button').setAttribute('aria-label', `See the ${now.people.length} people in the room`);
  const sound = soundNow(now).value;
  if (sound !== 'off') loud = sound;
  for (const id of ['#mute', '#bar-mute']) {
    $(id).hidden = !host;
    $(id).textContent = sound === 'off' ? 'Unmute' : 'Mute';
    $(id).setAttribute('aria-label', sound === 'off' ? 'Unmute the big screen' : 'Mute the big screen');
  }
  $('#room-title').textContent = screen.title;
  $('#room-detail').textContent = screen.detail;
  $('#room-detail').hidden = !screen.detail;

  $('#choices').hidden = screen.view !== 'choose';
  for (const [slug, { poster, el, img, who }] of choices) {
    const { art, focus } = pictureOf(now, poster);
    if (img.getAttribute('src') !== art) img.src = art;
    el.style.setProperty('--focus', focus);
    el.setAttribute('aria-pressed', String(now.voting ? mine?.vote === slug : posterSlug(now.pick) === slug));
    const voters = now.voting ? now.people.filter((p) => p.here && p.vote === slug) : [];
    who.replaceChildren(...voters.map((p) => h('span', { title: p.name, style: `background: ${COLOURS[p.n]}` })));
    who.setAttribute('aria-label', voters.map((p) => p.name).join(', '));
  }
  $('#figure').hidden = screen.view !== 'wait';
  drawFigure($('#figure'), now.phase === 'choose' ? null : gameBy(now.pick).prop);

  const vote = $('#vote');
  vote.hidden = !screen.vote;
  vote.textContent = screen.vote === 'close' ? 'End the vote, I’ll pick' : 'Hold a vote';
  vote.dataset.cmd = `vote ${screen.vote === 'close' ? 'off' : 'on'}`;
  for (const id of ['#start', '#bar-start']) {
    $(id).hidden = !screen.start;
    $(id).textContent = screen.start?.text ?? '';
    $<HTMLButtonElement>(id).disabled = !screen.start?.enabled;
  }
  $('#back').hidden = !screen.back;
  $('#come-in').hidden = !mine?.out;
  $('#recalibrate').hidden = !host || !canLineUp(now);
  $('#lineup-title').textContent = lineup?.title ?? '';
  $('#lineup-detail').textContent = lineup?.detail ?? '';
  $('#lineup-in').hidden = !lineup?.press;
  $('#lineup-host').hidden = !host;
  $<HTMLButtonElement>('#lineup-done').disabled = !lineup?.done;
  $('#menu-button').hidden = $('#bar-menu').hidden = !screen.menu;
  $('#bar-people').hidden = screen.menu;
  $('#menu-title').textContent = menu?.title ?? '';
  $('#menu-close').textContent = menu?.close ?? '';
  $('#menu-start').hidden = !menu?.start;
  $('#menu-start').textContent = menu?.start ?? '';
  $('.pair-of-buttons').classList.toggle('is-one', !menu?.again);
  $('#menu-again').hidden = !menu?.again;
  $('#menu-again').textContent = menu?.again?.text ?? '';
  $<HTMLButtonElement>('#menu-again').disabled = !menu?.again?.enabled;
  $('#menu-back').textContent = menu?.back ?? '';
  $('#menu-actions').replaceChildren(...(menu?.actions ?? []).map((a) => h('button', { type: 'button', className: 'line-button', dataset: { cmd: `do ${a.id}` } }, a.name)));
  $('#menu-note').hidden = !menu?.note;
  $('#menu-note').textContent = menu?.note ?? '';
  drawOptions($('#menu-sound'), menu && alwaysNow(now), optionLine);
  drawOptions($('#people-sound'), host ? alwaysNow(now) : null, optionLine);
  drawOptions($('#menu-options'), menu && optionsNow(now), optionLine);
  // During a game they are in the menu.
  drawOptions($('#room-options'), host && !running(now) ? optionsNow(now) : null, optionLine);
  $('#bar-name').textContent = mine?.name ?? me.name;

  drawPeople($('#people'), now, now.people, { me: place, may: host, cmd: personLine });
  drawPeople($('#menu-people'), now, now.people.filter((p) => p.n !== place), { me: place, may: host, cmd: personLine });
}

const optionLine = ({ of, option }: Setting, value: string) => `option ${of} ${option.id} ${value}`;
const personLine = (does: 'host' | 'remove', p: Person) => `${does} ${p.n + 1}`;

// ---------- Coming and going ----------

/** Why there is no connection, as far as is known. */
let why: Progress = 'offline';
let facts: Facts | null = null;
/** Messages from the big screen on this connection. */
let messages = 0;
/** What went wrong on this page itself, if anything did. */
let problem = '';
let stuck: ReturnType<typeof setTimeout> | undefined;

const drawFacts = () => ($('#wait-facts').textContent = facts && !$('#other-room').hidden ? factsText(facts, messages, problem) : '');

function drawWait(isStuck: boolean): void {
  const text = isStuck ? troubleText(link ? 'unheard' : why) : { title: 'Finding the room…', detail: '' };
  $('#wait-title').textContent = text.title;
  $('#wait-detail').textContent = text.detail;
  $('#other-room').hidden = !isStuck;
  drawFacts();
  $('[data-for=game]').inert = true;
  show('wait');
}
/** Until the screen has told this phone about the room again. */
function expectRoom(): void {
  clearTimeout(stuck);
  stuck = setTimeout(() => {
    linkText('');
    drawWait(true);
  }, STUCK_MS);
}

function out(title: string, detail: string): void {
  clearTimeout(stuck);
  leave?.();
  leave = null;
  link = null;
  room = null;
  closeRound();
  linkText('');
  $('#out-title').textContent = title;
  $('#out-detail').textContent = detail;
  show('out');
}

function enter(as: Me): void {
  me = as;
  for (const store of [sessionStorage, localStorage]) store.setItem(ME_KEY, JSON.stringify(as));
  // So that a reload comes back here, and the address can be passed on.
  history.replaceState(null, '', `#room=${as.secret}`);
  drawWait(false);
  expectRoom();
  void stayAwake();
  const gone = join(as.secret, {
    progress: (now, soFar) => {
      why = now;
      facts = soFar;
      if (page.dataset.view === 'wait' && !$('#other-room').hidden) drawWait(true);
    },
    open: (l) => {
      link = l;
      heard = performance.now();
      messages = 0;
      if (facts) facts.opened++;
      hello();
    },
    close: (l) => {
      if (link !== l) return;
      link = null;
      page.classList.remove('is-linked');
      linkText('Lost the big screen. Reconnecting…');
      expectRoom();
      game?.on?.close(l);
    },
    message: (data, l) => {
      if (link !== l) return;
      heard = performance.now();
      messages++;
      const msg = readFromLobby(data);
      if (!msg) return game?.on?.message(data, l);
      if (msg.r === 'full') out('The room is full', 'Eight people are in. Join again when somebody leaves.');
      else if (msg.r === 'out' && msg.why === 'moved') out('You’re in on another page', 'This page has let go of your place.');
      else if (msg.r === 'out') {
        sessionStorage.removeItem(ME_KEY);
        out('You’re out of the room', 'The host took you out. You can join again.');
      } else if (msg.r === 'room') {
        const back = !page.classList.contains('is-linked');
        room = msg.room;
        place = msg.me;
        page.classList.add('is-linked');
        clearTimeout(stuck);
        linkText('');
        try {
          draw();
          problem = '';
        } catch (e) {
          problem = String(e);
          if (page.dataset.view === 'wait') drawWait(true);
          throw e;
        }
        // A game that was on when the connection dropped picks up where it was.
        if (back && game?.on) game.on.open(l);
      }
    },
  });
  leave = () => void gone.then((stop) => stop());
}

/** Who this is. The answer is the room. */
const hello = () => me && say({ r: 'enter', id: me.id, name: me.name });

setInterval(() => {
  say({ r: 'beat' }, 'fast');
  // Connected, and still not told about the room: the answer got lost, or the question did.
  if (link && !page.classList.contains('is-linked')) hello();
  if (page.dataset.view === 'wait') drawFacts();
}, BEAT_MS);

async function stayAwake(): Promise<void> {
  if (me) await navigator.wakeLock?.request('screen').catch(() => undefined);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  void stayAwake();
  // A phone that slept is usually on a dead connection. Find out now rather than after the usual wait.
  const woke = performance.now();
  const before = link;
  say({ r: 'beat' }, 'fast');
  setTimeout(() => before && link === before && heard < woke && before.close(), WAKE_MS);
});

const note = (text: string) => ($('#join-note').textContent = text);

async function joinRoom(): Promise<void> {
  const name = tidyName(nameBox.value);
  const code = tidyCode(codeBox.value);
  if (!secretInLink && !isCode(code)) {
    codeBox.focus();
    throw new Error('Type the four letters from the big screen');
  }
  if (!name) {
    nameBox.focus();
    throw new Error('Type your name first');
  }
  unlockSound();
  const button = $<HTMLButtonElement>('#join-button');
  button.disabled = true;
  if (!secretInLink) note(`Looking for ${code}…`);
  const found = secretInLink ? { secret: secretInLink } : await findRoom(code);
  button.disabled = false;
  if ('why' in found) throw new Error(notFoundText(found.why, code));
  const { secret } = found;
  // The same name in the same room is the same person, who closed the page and came back.
  enter({ secret, id: last?.secret === secret && last.name === name ? last.id : crypto.randomUUID(), name });
}

const number = (a: string) => {
  const n = Number(a) - 1;
  if (!room || !person(room, n)) throw new Error('Nobody has that number');
  return n;
};
const hosting = () => room !== null && room.host === place;
const inRoom = () => room !== null;

const palette = installPalette([
  { id: 'join', title: 'Join the room', args: '[your name]', argsOptional: true, enabled: () => page.dataset.view === 'join', run: async (a) => {
    if (a) nameBox.value = a;
    await joinRoom();
  } },
  { id: 'rejoin', title: 'Take your old place back', enabled: () => page.dataset.view === 'join' && old !== null, run: () => {
    unlockSound();
    enter(old!);
  } },
  { id: 'other-room', title: 'Join with the four letters instead', enabled: () => page.dataset.view === 'wait', run: () => {
    sessionStorage.removeItem(ME_KEY);
    history.replaceState(null, '', location.pathname);
    location.reload();
  } },
  { id: 'choose', title: 'Choose a game', args: `<${POSTERS.map((g) => g.slug).join(' | ')}>`, enabled: inRoom, run: (a) => {
    if (!posterBy(a)) throw new Error(`Choose one of: ${POSTERS.map((g) => g.slug).join(', ')}`);
    if (!room!.voting && !hosting()) throw new Error('The host picks the game');
    say({ r: 'choose', game: a });
  } },
  { id: 'vote', title: 'Let everyone vote', args: '<on | off>', enabled: hosting, run: (a) => {
    if (a !== 'on' && a !== 'off') throw new Error('The vote is on or off');
    say({ r: 'voting', on: a === 'on' });
  } },
  { id: 'start', title: 'Start the game', enabled: hosting, run: () => {
    say({ r: 'start' });
  } },
  { id: 'back', title: 'Back to the lobby', enabled: hosting, run: () => {
    say({ r: 'back' });
  } },
  { id: 'menu', title: 'Open the menu, which holds the game still', args: '<open | close>', enabled: () => hosting() && running(room!), run: (a) => {
    if (a !== 'open' && a !== 'close') throw new Error('Open or close the menu');
    say({ r: 'pause', on: a === 'open' });
  } },
  { id: 'start-over', title: 'Start the game over', enabled: () => hosting() && running(room!), run: () => say({ r: 'again' }) },
  { id: 'do', title: 'Do something only this game has', args: '<action>', enabled: () => hosting() && running(room!), run: (a) => {
    if (!(a === SKIP && room!.outer) && !gameBy(room!.pick).actions?.some((x) => x.id === a)) throw new Error('This game has nothing like that');
    say({ r: 'act', id: a });
  } },
  { id: 'option', title: 'Change a setting of a game', args: '<game> <option> <value>', enabled: hosting, run: (a) => {
    const [slug = '', id = '', value = ''] = a.split(' ');
    const option = optionOf(slug, id);
    if (!option?.values.some((v) => v.value === value)) throw new Error('That is not something to choose');
    say({ r: 'option', game: slug, id, value });
  } },
  { id: 'mute', title: 'Mute the big screen, or make it as loud as it was', enabled: hosting, run: () => {
    say({ r: 'option', game: ANY_GAME, id: SOUND.id, value: soundNow(room!).value === 'off' ? loud : 'off' });
  } },
  { id: 'people', title: 'See who is in the room', enabled: inRoom, run: () => {
    showPeople = !showPeople;
    draw();
  } },
  { id: 'host', title: 'Make someone else the host', args: '<number>', enabled: hosting, run: (a) => {
    say({ r: 'host', n: number(a) });
    showPeople = false;
    draw();
  } },
  { id: 'remove', title: 'Take someone out of the room', args: '<number>', enabled: hosting, run: (a) => say({ r: 'remove', n: number(a) }) },
  { id: 'here', title: 'Be the next player, or stop sitting out', enabled: inRoom, run: () => say({ r: 'here' }) },
  { id: 'recalibrate', title: 'Everybody presses in the order they want to play', args: '<open | done | cancel>', enabled: hosting, run: (a) => {
    if (a !== 'open' && a !== 'done' && a !== 'cancel') throw new Error('Open it, or say that it is done, or cancel it');
    say({ r: 'lineup', to: a });
  } },
  { id: 'leave', title: 'Leave the room', enabled: inRoom, run: () => {
    say({ r: 'leave' });
    sessionStorage.removeItem(ME_KEY);
    page.classList.remove('is-linked');
    // Time for the goodbye to arrive.
    const stop = leave;
    leave = null;
    setTimeout(() => stop?.(), 500);
    out('You’ve left the room', 'Your place is free for somebody else.');
  } },
  { id: 'again', title: 'Join again', enabled: () => page.dataset.view === 'out', run: () => location.reload() },
]);

$('#join-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { ok, message } = await palette.exec('join', { source: 'button' });
  if (!ok) note(message ?? '');
});
codeBox.addEventListener('input', () => {
  codeBox.value = tidyCode(codeBox.value);
  if (codeBox.value.length === CODE_LENGTH && !nameBox.value) nameBox.focus();
});

nameBox.maxLength = LONGEST_NAME;
nameBox.value = last?.name ?? '';
$('#code-field').hidden = secretInLink !== null;
$('#rejoin').hidden = !old;
$('#rejoin').textContent = `Back in as ${old?.name ?? ''}`;
const mine = readMe(sessionStorage);
if (secretInLink && mine?.secret === secretInLink) enter(mine);
// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
// Reloading keeps your place, but not what you were typing, and not the hold a game had on the phone's sensors.
registerServiceWorker(() => page.dataset.view === 'out' || (page.dataset.view === 'wait' && !room) || (page.dataset.view === 'join' ? !codeBox.value : page.dataset.view === 'room' && room?.phase === 'choose'));
