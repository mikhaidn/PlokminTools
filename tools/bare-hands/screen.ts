/** One room for every camera game: the camera goes on once, and hands choose, start and leave the games. */
import type { Sight } from '../../src/camera/body.ts';
import { checkCommands, checking } from '../../src/camera/camera-check.ts';
import { judge } from '../../src/camera/check.ts';
import { hasCamera, type Eyes } from '../../src/camera/eyes.ts';
import { PhoneEye } from '../../src/camera/far-eyes.ts';
import { CameraKeeper } from '../../src/camera/keeper.ts';
import { cameraLag, measuredLag } from '../../src/camera/lag.ts';
import { music, setMusic } from '../../src/motion/music.ts';
import { drawQr } from '../../src/motion/qr.ts';
import { isSecret, newSecret } from '../../src/motion/room.ts';
import { setLoudness, soundAllowed, tone, unlockSound, watchSound } from '../../src/motion/synth.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { toolHref } from '../../src/tools.ts';
import { COLOURS } from '../lobby/colours.ts';
import type { Game } from '../lobby/games.ts';
import { TUNE } from '../lobby/music.ts';
import { Crowd, MOST } from './crowd.ts';
import { Hover, type Target } from './hover.ts';
import { putOn, type Staged } from './stage.ts';
import { aboutHere, BARE, bestKey, endingOf, menuLine, nameFor, nameOf, nextAfter, nextValue, optionsFor, readKept, settingsHere } from './text.ts';
import { Wall } from './wall.ts';

const KEY = 'plokmin:bare-hands';
/** The code for phones lasts as long as this tab, so one that is the camera finds back after a reload. */
const CODE_KEY = 'plokmin:bare-hands:camera';
/** From choosing a game until it starts, and when it is played again. It waits while somebody is changing something. */
const READY_MS = 6000;
const AGAIN_MS = 4000;
/** Nobody in the picture for this long holds the game. */
const AWAY_MS = 2500;
/** Nobody there for this long turns the camera off. */
const EMPTY_MS = 5 * 60_000;
/** A page that has only just got its sound needs a moment. */
const CLICK_MS = 400;
const NOTE_MS = 6000;
const MOUSE_MS = 3000;

/** `off` without a camera, `away` while everybody has left a game that is on. */
type View = 'off' | 'menu' | 'ready' | 'play' | 'away' | 'over';

/** Returns whether the page could reload now without anybody noticing. */
export function startRoom(): () => boolean {
  const room = $('#room');
  const kept = readKept(localStorage.getItem(KEY));
  const save = () => localStorage.setItem(KEY, JSON.stringify(kept));
  const colours = COLOURS.slice(0, MOST);

  let view: View = 'off';
  let game: Game = BARE[0]!;
  let staged: Staged | null = null;
  /** Set while the camera is being turned on. */
  let turning = false;
  let trouble = '';
  /** How many play, when somebody has said so. Otherwise whoever is there. */
  let asked: number | null = null;
  let playing = 1;
  let left = 0;
  let ending = { title: '', detail: '' };
  const wins = [0, 0];

  // ---------- The camera ----------

  let crowd = new Crowd();
  let onSince = 0;
  const wall = new Wall($<HTMLCanvasElement>('#shadows'));
  const hover = new Hover();

  const camera = new CameraKeeper({
    into: () => $('#check'),
    already: ({ names, needs }) => {
      const { here } = crowd;
      const well = here.filter((p) => crowd.fit(p, needs) === 'ok').length;
      return well < names.length ? null : judge({ rate: crowd.rate, light: crowd.light, lag: measuredLag(camera.now!.name) });
    },
    refused: () => view === 'play' && toMenu(),
    ended: () => {
      off(byPhone ? 'The phone stopped being the camera. Turn it on again there, or scan the code.' : 'The camera stopped. Plug it in again, or close whatever else is using it.');
    },
  });
  window.plokminCamera = camera;

  function see(sight: Sight): void {
    const eyes = camera.now;
    if (!eyes) return;
    crowd.see(sight, eyes.width);
    const { here } = crowd;
    if (view !== 'play') here.forEach((p, nth) => wall.see(p.place, p.body, sight.at, nth, here.length, colours[nth]!));
  }

  /** A phone that has scanned the code can be the camera, for a TV that has none. */
  let byPhone = false;
  const stored = sessionStorage.getItem(CODE_KEY);
  const code = stored && isSecret(stored) ? stored : newSecret();
  sessionStorage.setItem(CODE_KEY, code);
  const qr = h('canvas', { role: 'img', ariaLabel: 'Code to scan with a phone' });
  drawQr(qr, `${location.origin}${location.pathname}#camera=${code}`);
  const phone = new PhoneEye(code, {
    arrived: (eyes) => {
      if (turning || camera.now) return false;
      void turnOn(eyes);
      return true;
    },
    brokers: (joined) => (qr.title = `Pairing services reachable: ${joined}`),
  });

  /** This device's camera, or a phone's that is on already. */
  async function turnOn(far?: Eyes): Promise<void> {
    if (turning || camera.now) return;
    turning = true;
    trouble = '';
    byPhone = far !== undefined;
    if (!far) phone.rest();
    show();
    try {
      const eyes = far ? camera.use(far) : await camera.turnOn(MOST);
      if (!eyes) return;
      crowd = new Crowd();
      onSince = performance.now();
      eyes.expect(MOST);
      eyes.watch(see);
      // Claps once, unless this camera's lag is known. Then it only has to see them.
      await camera.check({ names: ['You'], colours, needs: 'arms', full: false, brief: true });
      if (camera.now) toMenu();
    } catch (e) {
      trouble = e instanceof Error ? e.message : String(e);
    } finally {
      turning = false;
      if (!camera.now) phone.listen();
      show();
    }
  }

  function off(why = ''): void {
    trouble = why;
    putAway();
    camera.turnOff();
    wall.clear();
    view = 'off';
    phone.listen();
    show();
  }

  // ---------- Games ----------

  const names = () => Array.from({ length: playersNow() }, (_, seat) => nameFor(seat, playersNow()));
  const playersNow = () => asked ?? Math.max(1, crowd.here.length);

  function putAway(): void {
    camera.takeBack();
    staged?.close();
    staged = null;
  }

  function go(to: View): void {
    view = to;
    hover.renew(to === 'menu');
    // While a game is on it says itself how many it looks for.
    if (to !== 'play' && to !== 'away') camera.now?.expect(MOST);
    show();
  }

  function toMenu(): void {
    putAway();
    asked = null;
    go('menu');
  }

  function choose(next: Game, wait = READY_MS): void {
    // The page of a game that has ended can start another one.
    if (staged?.game !== next || view === 'away') {
      putAway();
      staged = putOn($('#frame'), next, { colours, loudness: muted ? 0 : 1, music: withMusic, finished, failed: () => {
        toMenu();
        toast(`${next.name} didn’t open. Try again in a minute.`, NOTE_MS);
      } });
    }
    game = next;
    left = wait;
    go('ready');
  }

  function play(): void {
    if (!staged?.loaded) return;
    playing = playersNow();
    const options = optionsFor(game, playing, kept);
    go('play');
    staged.play(names(), options);
  }

  function finished(winners: readonly number[], scores: readonly number[]): void {
    if (view !== 'play') return;
    if (playing > 1 && winners.length === 1) wins[winners[0]!]!++;
    const key = bestKey(game, kept);
    const best = kept.best[key];
    ending = endingOf(game, playing, winners, scores, best, wins);
    const [score] = scores;
    if (playing === 1 && winners.length && score !== undefined && score > (best ?? -Infinity)) {
      kept.best[key] = score;
      save();
    }
    go('over');
  }

  function hold(still: boolean): void {
    staged?.pause(still);
    go(still ? 'away' : 'play');
  }

  function change(id: string): void {
    if (id === 'players') asked = playersNow() > 1 ? 1 : MOST;
    else {
      const found = settingsHere(game, playersNow(), kept).find(({ option }) => option.id === id);
      if (!found) throw new Error(`${game.name} has no setting called ${id}`);
      set(id, nextValue(found));
    }
    show();
  }
  function set(id: string, value: string): void {
    kept.options[game.slug] = { ...kept.options[game.slug], [id]: value };
    save();
  }

  // ---------- Sound ----------

  let withMusic = true;
  let muted = false;
  const tune = music(TUNE);
  function sound(): void {
    setLoudness(muted ? 0 : 1);
    setMusic(withMusic);
    staged?.setSound(muted ? 0 : 1, withMusic);
    tune(view === 'off' || view === 'play' || view === 'away' || checking() ? 'off' : view === 'ready' ? 'held' : 'on');
    const button = $('#sound');
    button.textContent = !soundAllowed() ? 'Click for sound' : withMusic ? 'Stop music' : 'Play music';
    button.dataset.cmd = soundAllowed() ? 'music' : 'sound';
  }
  const chime = () => [660, 990].forEach((f, i) => setTimeout(() => tone(f, f, 0.18, 0.2, 'triangle'), i * 90));

  // ---------- What is on the wall ----------

  /** Something to hold a hand over, or to click. */
  const choice = (cmd: string, className: string, ...inside: (Node | string)[]) => h('button', { type: 'button', className: `choice ${className}`, dataset: { cmd } }, ...inside);
  const poster = (g: Game, cmd: string, note = aboutHere(g)) => choice(cmd, 'poster', h('img', { src: g.art, alt: '', style: `object-position: 50% ${g.focus}` }), h('span', { className: 'tag' }, h('strong', {}, g.name), h('span', {}, note)));
  const sign = (cmd: string, title: string, note = '') => choice(cmd, 'sign', h('strong', {}, title), ...(note ? [h('span', {}, note)] : []));

  function wallOf(): (Node | string)[] {
    if (view === 'off') {
      const why = trouble || (hasCamera() ? '' : 'This browser can’t use a camera here.');
      return [
        h('div', { className: 'door' },
          h('h1', {}, 'Bare Hands'),
          h('p', {}, why || 'Games for your whole body, one or two of you. Turn the camera on, stand two metres back, and you won’t need to touch anything again.'),
          h('div', { className: 'ways' },
            h('button', { type: 'button', className: 'big', dataset: { cmd: 'turn-on' }, disabled: turning }, why ? 'Try again' : 'Turn the camera on'),
            h('div', { className: 'by-phone' }, qr, h('p', {}, h('strong', {}, 'No camera on this screen?'), ' Scan this, and stand your phone up under the TV. It becomes the camera.'))),
          h('p', { className: 'small' }, 'The picture never leaves the device with the camera. The first time, about 10 MB are loaded to find people in it.')),
        h('div', { className: 'without' }, h('p', {}, 'No camera? These work with a finger or a phone too:'), h('ul', {}, ...BARE.map((g) => h('li', {}, h('a', { href: toolHref(g.slug) }, h('img', { src: g.art, alt: '', style: `object-position: 50% ${g.focus}` }), g.name))))),
      ];
    }
    if (view === 'menu') return [h('h1', { className: 'title' }, 'Bare Hands'), h('div', { className: 'posters', style: `--n: ${BARE.length}` }, ...BARE.map((g) => poster(g, `play ${g.slug}`))), h('p', { className: 'line', id: 'line', role: 'status' })];
    if (view === 'ready') {
      const players = playersNow();
      const settings = settingsHere(game, players, kept);
      return [
        h('div', { className: 'column' },
          choice('change players', 'setting', h('span', {}, 'Players'), h('strong', {}, players > 1 ? '2, side by side' : '1')),
          ...settings.map((s) => choice(`change ${s.option.id}`, 'setting', h('span', {}, s.option.name), h('strong', {}, nameOf(s))))),
        h('div', { className: 'middle' }, h('h2', {}, game.name), h('p', {}, game.moves ?? aboutHere(game)), h('div', { className: 'count', id: 'count', role: 'timer' }), h('p', { className: 'line', id: 'line', role: 'status' })),
        h('div', { className: 'column' }, sign('games', 'All games')),
      ];
    }
    if (view === 'over') {
      const next = nextAfter(game);
      return [
        h('div', { className: 'column' }, sign('again', 'Again', game.name)),
        h('div', { className: 'middle' }, h('h2', {}, ending.title), h('p', {}, ending.detail), sign('games', 'All games')),
        h('div', { className: 'column' }, ...(next === game ? [] : [poster(next, `play ${next.slug}`, 'Play this next')])),
      ];
    }
    if (view === 'away') {
      return [
        h('div', { className: 'column' }, sign('resume', 'Keep playing')),
        h('div', { className: 'middle' }, h('h2', {}, 'Paused'), h('p', {}, camera.now?.lost ? 'Nothing comes from the phone. Wake it up, with its page open.' : 'Everybody left. Hold a hand over what you want.')),
        h('div', { className: 'column' }, sign('again', 'Start over'), sign('games', 'All games')),
      ];
    }
    return [];
  }

  let shown = '';
  function show(): void {
    sound();
    const settings = view === 'ready' ? [playersNow(), ...settingsHere(game, playersNow(), kept).map(({ value }) => value)] : [];
    const key = JSON.stringify([view, game.slug, trouble, turning, ending, settings, view === 'away' && camera.now?.lost]);
    if (key === shown) return;
    shown = key;
    room.dataset.view = view;
    room.dataset.camera = byPhone ? 'phone' : 'own';
    $('#frame').inert = view !== 'play';
    $('#view').replaceChildren(...wallOf());
    said();
  }

  /** What changes all the time. */
  function said(): void {
    const line = document.querySelector('#line');
    const { here } = crowd;
    const fits = here.map((p) => crowd.fit(p));
    const fit = fits.find((f) => f !== 'ok') ?? (here.length ? 'ok' : 'missing');
    const words = view === 'menu' ? menuLine(here.length, fit, crowd.light) : !here.length ? 'Stand where the camera sees you' : !staged?.loaded ? 'One moment' : 'Hold a hand over something to change it';
    if (line && line.textContent !== words) line.textContent = words;
    const count = document.querySelector('#count');
    const number = String(Math.max(1, Math.ceil(left / 1000)));
    if (!count || count.textContent === number) return;
    if (count.textContent && left < 3000) tone(520, 520, 0.09, 0.15, 'triangle');
    count.textContent = number;
  }

  // ---------- Commands ----------

  const gameNamed = (a: string) => {
    const found = BARE.find((g) => g.slug === a.trim() || g.name.toLowerCase() === a.trim().toLowerCase());
    if (!found) throw new Error(`Pick one of: ${BARE.map((g) => g.name).join(', ')}`);
    return found;
  };
  const isOn = () => view !== 'off';

  const palette = installPalette(
    [
      { id: 'turn-on', title: 'Turn the camera on', enabled: () => !isOn() && !turning, run: () => {
        unlockSound();
        void turnOn();
      } },
      { id: 'turn-off', title: 'Turn the camera off', enabled: isOn, run: () => off() },
      { id: 'phone-camera', title: 'Use a phone as the camera', enabled: () => isOn() && !byPhone, run: () => off() },
      { id: 'play', title: 'Play a game', args: `<${BARE.map((g) => g.slug).join(' | ')}>`, enabled: isOn, run: (a) => choose(gameNamed(a)) },
      { id: 'start', title: 'Start without waiting', enabled: () => view === 'ready', run: () => {
        if (!staged?.loaded) throw new Error(`${game.name} is still opening`);
        play();
      } },
      { id: 'again', title: 'Play it again from the start', enabled: () => view === 'over' || view === 'away' || view === 'play', run: () => {
        if (view === 'play') hold(true);
        choose(game, AGAIN_MS);
      } },
      { id: 'pause', title: 'Hold the game still', enabled: () => view === 'play', run: () => hold(true) },
      { id: 'resume', title: 'Keep playing', enabled: () => view === 'away', run: () => hold(false) },
      { id: 'games', title: 'Back to all games', enabled: () => isOn() && view !== 'menu', run: toMenu },
      { id: 'change', title: 'Change a setting to what comes next', args: '<players | setting>', enabled: () => view === 'ready', run: (a) => change(a.trim()) },
      { id: 'option', title: 'Change a setting of the game', args: '<setting> <value>', enabled: () => view === 'ready', run: (a) => {
        const [id = '', value = ''] = a.trim().toLowerCase().split(/\s+/);
        const settings = settingsHere(game, playersNow(), kept);
        const found = settings.find(({ option }) => option.id === id);
        if (!found?.option.values.some((v) => v.value === value)) throw new Error(`Choose one of: ${settings.map(({ option }) => `${option.id} <${option.values.map((v) => v.value).join(' | ')}>`).join(', ')}`);
        set(id, value);
        show();
      } },
      { id: 'check-camera', title: 'Check the camera, and measure its lag again', enabled: () => isOn() && !checking(), run: async () => {
        if (view === 'play') return staged?.act('camera');
        await camera.check({ names: ['You'], colours, needs: 'arms', full: true, brief: false });
        hover.renew();
        sound();
      } },
      ...checkCommands,
      { id: 'sound', title: 'Allow this page to make sound', gesture: true, run: unlockSound },
      { id: 'mute', title: 'Sound on or off', run: () => {
        muted = !muted;
        sound();
        return muted ? 'Sound off' : 'Sound on';
      } },
      { id: 'music', title: 'Music on or off', run: () => {
        withMusic = !withMusic;
        sound();
        return withMusic ? 'Music on' : 'Music off';
      } },
      { id: 'stats', title: 'Show or hide camera numbers', run: () => void ($('#stats').hidden = !$('#stats').hidden) },
    ],
    {
      when: (c) => (c === 'checking' ? checking() : !checking() && c === view),
      keymap: [
        { key: 'escape', run: 'check-stop', when: 'checking' },
        { key: 'enter', run: 'check-go', when: 'checking' },
        { key: 'enter', run: 'turn-on', when: 'off' },
        { key: 'enter', run: 'start', when: 'ready' },
        { key: 'enter', run: 'again', when: 'over' },
        { key: 'enter', run: 'resume', when: 'away' },
        ...(['ready', 'play', 'away', 'over'] as const).map((when) => ({ key: 'escape', run: 'games', when })),
      ],
    },
  );

  // ---------- Frame loop ----------

  const targets = (): Target[] => [...document.querySelectorAll<HTMLElement>('#view .choice')].map((el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { id: el.dataset.cmd!, left, top, right, bottom };
  });

  let last = performance.now();
  function frame(time: number): void {
    requestAnimationFrame(frame);
    const ms = Math.min(100, Math.max(0, time - last));
    last = time;
    if (view === 'off' || checking()) return;
    const now = performance.now();
    const empty = crowd.emptySince;

    if (view === 'play') {
      if (empty !== null && now - Math.max(empty, onSince) > AWAY_MS) hold(true);
    } else {
      if (empty !== null && now - Math.max(empty, onSince) > EMPTY_MS) return off('Nobody was here for a while, so the camera is off.');
      const cursors = wall.hands();
      wall.draw(cursors, view === 'menu' ? '#1b1f45' : '#fff3d6', view === 'menu' ? 0.36 : 0.2);
      const chosen = hover.feed(cursors, targets(), time);
      for (const el of document.querySelectorAll<HTMLElement>('#view .choice')) el.style.setProperty('--part', hover.part(el.dataset.cmd!).toFixed(3));
      if (chosen) {
        chime();
        return void palette.exec(chosen);
      }
      if (view === 'away') show();
      if (view === 'ready') {
        // Somebody may have come in or left.
        show();
        if (staged?.loaded && crowd.here.length && !hover.busy) left -= ms;
        if (left <= 0) return play();
      }
      said();
    }
    const stats = $('#stats');
    if (!stats.hidden) stats.textContent = [camera.now?.stats ?? '', `${Math.round(crowd.rate)} pictures a second, light ${crowd.light.toFixed(2)}`, `allowing for ${cameraLag(camera.now?.name ?? '')} ms`, `${crowd.here.length} here`].join('\n');
  }

  let resting: ReturnType<typeof setTimeout> | undefined;
  document.addEventListener('pointermove', () => {
    room.classList.add('has-mouse');
    clearTimeout(resting);
    resting = setTimeout(() => room.classList.remove('has-mouse'), MOUSE_MS);
  });

  for (const event of ['pointerup', 'keydown'])
    document.addEventListener(event, () => {
      // Not every key counts: Escape doesn't.
      if (navigator.userActivation?.hasBeenActive === false) return;
      unlockSound();
      sound();
    });
  // The click that allows it is still going on then, and isn't meant for the music.
  watchSound(() => setTimeout(sound, CLICK_MS));

  const stayAwake = () => void navigator.wakeLock?.request('screen').catch(() => undefined);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && stayAwake());
  stayAwake();

  show();
  phone.listen();
  requestAnimationFrame(frame);
  // Whoever has allowed the camera for good doesn't have to walk to the computer.
  void navigator.permissions?.query({ name: 'camera' as PermissionName }).then(
    ({ state }) => {
      if (state === 'granted') void turnOn();
    },
    () => undefined, // this browser won't say
  );
  return () => view === 'off' && !turning;
}
