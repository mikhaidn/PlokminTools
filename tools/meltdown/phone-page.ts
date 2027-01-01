/** A phone in a race: your own snowman, who climbs here and not on the big screen, so that the hammer never lags behind your thumb. */
import { startPlayer } from '../../src/motion/player.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { $, toast } from '../../src/shared/dom.ts';
import { heightOf } from './climb.ts';
import { Climber } from './climber.ts';
import { Echo } from './echo.ts';
import { canTilt, Hand } from './hand.ts';
import { mountainBy } from './mountains.ts';
import { CONTROLS, isControls, KEPT_KEY, read, type Controls } from './progress.ts';
import { A_CLIMB, climbFrom, placeOf, reportOf } from './race.ts';
import { fell, top } from './sound.ts';
import { beatText, forecast, leftText, listText, metres, ordinal } from './text.ts';
import { MountainView, type Snowman } from './view.ts';
import { packSaid, readToPhone, type News, type Spot, type Spots } from './wire.ts';

const REPORT_MS = 40;
const CALL_MS = 3000;
const HOW: Readonly<Record<Controls, string>> = { point: 'The hammer points at your finger', drag: 'Drag anywhere to swing the hammer', tilt: 'The hammer rolls to where a marble would' };

export function startPhoneClimb(secret: string): void {
  document.title = 'Our race · Meltdown';
  const page = $('#player');
  const canvas = $<HTMLCanvasElement>('#own-mountain');
  const view = new MountainView(canvas, mountainBy(undefined));
  /** The same as when you play alone. */
  const { sensitivity, controls: liked } = read(localStorage.getItem(KEPT_KEY));
  let controls: Controls = 'drag';
  let me: Seat | null = null;
  let news: News | null = null;
  let left = 0;
  /** Everybody's, as last heard. */
  let spots: readonly Spot[] = [];
  const echoes = new Map<Seat, Echo>();
  let climber: Climber | null = null;
  let call: { title: string; text: string; until: number } | null = null;
  const say = (title: string, text: string, ms = CALL_MS) => (call = { title, text, until: performance.now() + ms });

  const climbing = () => news?.phase === 'go' && !news.held && me !== null;
  const hand = new Hand(canvas, view, { live: () => news !== null && !news.held && news.phase !== 'over', how: () => ({ controls, sensitivity }) });

  function hearNews(next: News): void {
    const other = climber === null || news?.mountain !== next.mountain;
    news = next;
    left = next.left;
    if (me !== null && next.you && other) {
      const mountain = mountainBy(next.mountain);
      const climb = climbFrom(next.mountain, me, next.you);
      view.go(mountain);
      climber ??= new Climber(view, mountain, climb, (now) => {
        if (now.fell) {
          fell();
          say(`${metres(now.fell)} down`, forecast(now.falls));
        }
        if (now.top && !climber!.before.top) {
          top();
          view.top(now.s);
          report('sure');
        }
      });
      climber.put(climb, mountain);
      hand.take(climb.s);
    }
    if (next.held || next.phase === 'over') hand.letGo();
  }
  function hearSpots(next: Spots): void {
    left = next.left;
    spots = next.at;
    const now = performance.now();
    for (const spot of next.at) {
      if (spot.seat === me) continue;
      if (!echoes.has(spot.seat)) echoes.set(spot.seat, new Echo());
      echoes.get(spot.seat)!.hear(spot, now);
    }
  }

  function report(delivery: 'fast' | 'sure'): void {
    if (climber && climbing()) player.tell(packSaid(reportOf(climber.climb, performance.now())), delivery);
  }

  /** Anything but tilting works at once. `asked` is from a tap, and the only time that a phone may ask about its motion. */
  async function swing(how: Controls, asked = true): Promise<void> {
    if (how === 'tilt' && !(await hand.sensors())) {
      if (asked) toast('This phone isn’t sharing its motion', 4000);
      return;
    }
    controls = how;
    hand.letGo();
    hand.recenter();
    buttons();
    if (asked) localStorage.setItem(KEPT_KEY, JSON.stringify({ ...read(localStorage.getItem(KEPT_KEY)), controls }));
  }
  function buttons(): void {
    for (const button of $('#own-swing').querySelectorAll('button')) {
      const how = button.dataset.cmd!.split(' ')[1]!;
      button.ariaPressed = String(how === controls);
      button.hidden = how === 'tilt' && !canTilt;
    }
    $('#own-level').hidden = controls !== 'tilt';
  }

  const player = startPlayer({
    secret,
    pad: (m) => {
      if (!climbing()) return false;
      hand.feel(m);
      return true;
    },
    commands: [
      { id: 'swing', title: 'Point, drag or tilt', args: `<${CONTROLS.join(' | ')}>`, run: (a) => {
        if (!isControls(a)) throw new Error(`Give ${CONTROLS.join(', ')}`);
        return void swing(a);
      } },
      { id: 'recenter', title: 'Hold the phone like this for the middle', enabled: () => controls === 'tilt', run: () => hand.recenter() },
    ],
    linked: (seat) => {
      me = seat;
      if (seat === null) hand.letGo();
    },
    message: (data) => {
      const said = readToPhone(data);
      if (said?.k === 'race') hearNews(said);
      else if (said) hearSpots(said);
    },
  });
  buttons();
  void swing(liked, false);

  // ---------- What there is to read ----------

  const nameOf = (seat: Seat) => news?.people.find((p) => p.seat === seat)?.name ?? 'Somebody';
  function standing(): string {
    if (!news || !climber || me === null) return '';
    const others = spots.filter((s) => s.seat !== me && news!.people.some((p) => p.seat === s.seat));
    const place = others.length && climber.climb.best >= A_CLIMB ? `${ordinal(placeOf(climber.climb.rest, others.map((s) => s.rest)))} of ${others.length + 1} · ` : '';
    return `${place}${leftText(news.phase === 'ready' ? news.left : left)}`;
  }
  /** What to say in the middle: the countdown and the end stay, and a fall goes by. */
  function middle(now: number): { title: string; text: string } | null {
    if (!news || me === null) return null;
    if (news.phase === 'ready') return { title: beatText(left) || 'Ready?', text: HOW[controls] };
    if (news.phase === 'over') {
      const { winners } = news;
      if (winners.includes(me)) return { title: climber?.climb.top ? 'Cold at last' : winners.length > 1 ? 'Level!' : 'You got highest', text: 'That’s a win' };
      return { title: 'It’s over', text: winners.length ? `${listText(winners.map(nameOf))} won` : 'Nobody left the meadow' };
    }
    if (call && now > call.until) call = null;
    return call;
  }
  let shown = '';
  function write(now: number): void {
    const height = climber ? metres(heightOf(climber.climb.s)) : '';
    const detail = news?.phase === 'go' ? standing() : '';
    const words = middle(now);
    const key = JSON.stringify([height, detail, words]);
    if (key === shown) return;
    shown = key;
    $('#own-height').textContent = height;
    $('#own-detail').textContent = detail;
    $('#own-call').hidden = !words;
    $('#own-title').textContent = words?.title ?? '';
    $('#own-text').textContent = words?.text ?? '';
  }

  // ---------- Frame loop ----------

  /** In the lobby they are only known once this phone has a seat. */
  const colourOf = (seat: Seat) => getComputedStyle(page).getPropertyValue(`--player-${(seat % MOST_SEATS) + 1}`).trim();
  const colours: string[] = [];
  function men(now: number): Snowman[] {
    const ghosts = [...echoes].flatMap(([seat, echo]): Snowman[] => {
      const pose = news!.people.some((p) => p.seat === seat) ? echo.at(now) : null;
      return pose ? [{ key: seat, from: pose, to: pose, part: 1, colour: (colours[seat] ??= colourOf(seat)), name: nameOf(seat) }] : [];
    });
    return [...ghosts, { key: me!, ...climber!.moving, colour: (colours[me!] ??= colourOf(me!)) }];
  }

  let last = performance.now();
  let told = 0;
  requestAnimationFrame(function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    const elapsed = now - last;
    last = now;
    if (!climber || !news || me === null || news.held) return void climber?.blow(false);
    left = Math.max(0, left - elapsed);
    hand.look(climber.climb.s, elapsed);
    if (climbing()) climber.advance(elapsed, hand.aim);
    climber.blow(climbing());
    if (now - told > REPORT_MS) {
      told = now;
      report('fast');
    }
    view.draw({ snowmen: men(now), look: 'close', ms: Math.min(100, elapsed), hand: climbing() ? hand.aim : null });
    write(now);
  });
}
