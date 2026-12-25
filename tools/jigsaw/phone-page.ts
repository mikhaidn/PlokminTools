/** A phone: the same table as the big screen's, as close as you like. */
import { startPlayer } from '../../src/motion/player.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { $, toast } from '../../src/shared/dom.ts';
import { closeUp, whole } from './camera.ts';
import { PadPointer } from './gamepad.ts';
import { watchHands } from './hands.ts';
import { Mirror } from './mirror.ts';
import { buzz, play } from './sound.ts';
import { solved, type Table } from './table.ts';
import { handName, progressText, tookText } from './text.ts';
import { handColours, View } from './view.ts';
import { readNews, type News } from './wire.ts';

const REPORT_MS = 33;
const REPEAT_MS = 250;
/** Once a new puzzle has fallen apart, everybody gets close to their part of it. */
const CLOSER_MS = 2600;

export function startPhoneTable(secret: string): void {
  document.title = 'Our puzzle · Jigsaw';
  const page = $('#player');
  let people: Extract<News, { k: 'table' }>['people'] = [];
  let took: number | null = null;
  let sent = { x: 0, y: 0, at: 0 };

  const mirror = new Mirror((ask) => player.tell(ask, ask.k === 'move' ? 'fast' : 'sure'));
  /** By hand. In the lobby they are only known once this phone has a seat. */
  const colours: string[] = [];
  const view = new View($<HTMLCanvasElement>('#phone-canvas'), { colours, name: (hand) => handName(hand, people) });
  const hands = watchHands($('#phone-canvas'), {
    view,
    roams: true,
    table: () => (took === null ? mirror.table : null),
    grab: (piece) => {
      if (!mirror.grab(piece)) return false;
      play('pick');
      view.show(mirror.table);
      return true;
    },
    move: (x, y) => {
      mirror.move(x, y);
      view.show(mirror.table);
    },
    drop: () => {
      mirror.drop();
      view.show(mirror.table);
    },
    taken: (by) => toast(`${handName(by, people)} has that one`),
  });

  /** For a gamepad paired with this phone. It begins in the middle of what this phone shows. */
  const pointer = new PadPointer(
    {
      table: () => (took === null && !view.spreading ? mirror.table : null),
      grab: (piece) => {
        if (!mirror.grab(piece)) return false;
        play('pick');
        view.show(mirror.table);
        return true;
      },
      move: (x, y) => {
        mirror.move(x, y);
        view.show(mirror.table);
      },
      drop: () => {
        mirror.drop();
        view.show(mirror.table);
      },
      show: (at) => {
        if (mirror.me === null) return;
        view.point(mirror.me, at);
        if (at) view.follow(at);
      },
      taken: (by) => toast(`${handName(by, people)} has that one`),
    },
    () => view.toTable(view.box.w / 2, view.box.h / 2),
  );

  let known: Table | null = null;
  function hear(news: News): void {
    if (!mirror.heard(news)) return;
    if (!mirror.holding) {
      hands.letGo();
      pointer.letGo();
    }
    const table = mirror.table;
    if (news.k === 'hands') return view.show(table);
    people = news.people;
    took = news.took;
    const first = known === null && table !== null;
    if (news.fresh || first) $('#lid').hidden = true;
    if (news.fresh) view.look(whole(view.box));
    view.show(table, news.fresh);
    if (table && news.fresh) setTimeout(() => mirror.table && view.isWhole && view.look(start(mirror.table), true), CLOSER_MS);
    else if (table && first && !solved(table)) view.look(start(table));
    if (news.fit) {
      view.celebrate(news.fit);
      const { hand, how } = news.fit;
      if (hand === mirror.me || how === 'solved') {
        buzz(how);
        play(how);
      }
      if (how === 'solved') view.look(whole(view.box), true);
    }
    known = table;
    draw(table);
  }

  /** Where this phone begins: people spread out along the table. */
  function start(table: Table) {
    const phones = people.filter((p) => p.hand < MOST_SEATS).map((p) => p.hand);
    return closeUp(table.size, view.box, Math.max(0, phones.indexOf(mirror.me ?? 0)), phones.length);
  }
  function zoom(): void {
    const table = mirror.table;
    if (table) view.look(view.isWhole ? start(table) : whole(view.box), true);
    draw(table);
  }
  function lid(): void {
    const box = $('#lid');
    const picture = view.picture();
    if (picture && box.hidden) box.replaceChildren(picture);
    box.hidden = !box.hidden;
  }

  function draw(table: Table | null): void {
    const done = took !== null;
    $('#phone-progress').textContent = !table ? '' : done ? `Solved in ${tookText(took!)}` : progressText(table);
    $('#phone-zoom').hidden = $('#phone-lid').hidden = !table || done;
    $('#phone-start').hidden = table !== null && !done;
    $('#phone-start').textContent = done ? 'Another one' : 'Start';
  }

  const player = startPlayer({
    secret,
    pad: (m) => {
      if (!mirror.table || took !== null) return false;
      if (!$('#lid').hidden) {
        if (m.pressed('a') || m.pressed('b') || m.pressed('x')) lid();
        return true;
      }
      if (m.pressed('x')) lid();
      else if (m.pressed('y')) zoom();
      else pointer.moment(m);
      return true;
    },
    commands: [
      { id: 'start', title: 'Start a puzzle', enabled: () => !$('#phone-start').hidden, run: () => void player.tell({ k: 'start' }) },
      { id: 'zoom', title: 'All of the table, or closer', enabled: () => mirror.table !== null, run: zoom },
      { id: 'lid', title: 'Show or hide the finished picture', enabled: () => mirror.table !== null, run: lid },
      { id: 'leave', title: 'Leave the table', enabled: () => page.dataset.step === 'play', run: () => player.leave() },
    ],
    linked: (seat) => {
      if (seat === null) pointer.leave();
      mirror.me = view.me = seat;
      colours.splice(0, colours.length, ...handColours(page));
      if (seat === null) {
        mirror.lost();
        hands.letGo();
      }
      $('#phone-table').inert = seat === null;
    },
    message: (data) => {
      const news = readNews(data);
      if (news) hear(news);
    },
  });

  let wasWhole: boolean | null = null;
  requestAnimationFrame(function frame(now) {
    hands.tick(now);
    view.frame(now);
    if (view.isWhole !== wasWhole) {
      wasWhole = view.isWhole;
      $('#phone-zoom').textContent = wasWhole ? 'Closer' : 'Whole table';
    }
    requestAnimationFrame(frame);
  });
  setInterval(() => {
    const at = mirror.at;
    if (!at) return;
    const now = performance.now();
    if (at.x === sent.x && at.y === sent.y && now - sent.at < REPEAT_MS) return;
    sent = { ...at, at: now };
    mirror.report();
  }, REPORT_MS);
}
