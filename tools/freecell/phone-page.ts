/** The phone: the same table as the big screen's, to play on. */
import { startPlayer } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { openParlor, type Table } from './parlor.ts';
import { Mirror, readNews, type Game, type Hold } from './sync.ts';

export function startPhoneTable(secret: string): void {
  document.title = 'Our table · FreeCell';
  const wait = $('#phone-wait');
  let table: Table | null = null;
  let opened = false;
  let seat: number | null = null;
  /** The last thing heard, for when The Parlor has opened. */
  let game: Game | null = null;
  let holds: Hold[] = [];
  const point = () => table?.point(holds.filter((h) => h.seat !== seat));

  const mirror = new Mirror((ask) => player.tell(ask));
  const player = startPlayer({
    secret,
    commands: [
      { id: 'leave', title: 'Leave the table', enabled: () => $('#player').dataset.step === 'play', run: () => player.leave() },
    ],
    linked: (mine) => {
      seat = mine;
      $('#phone-parlor').inert = mine === null;
      if (mine === null) mirror.lost();
    },
    message: (data) => {
      const news = readNews(data);
      if (news?.k === 'holds') {
        holds = news.holds;
        point();
      }
      if (news?.k !== 'game') return;
      const show = mirror.heard(news.n, news.game);
      game = news.game;
      if (show) table?.follow(show);
      if (!opened) open(news.game);
    },
  });

  function open(start: Game): void {
    opened = true;
    openParlor(
      $('#phone-parlor'),
      {
        big: false,
        start,
        ready: (t) => {
          table = t;
          wait.hidden = true;
          // It may have gone on while this page was opening.
          t.follow(game!);
          point();
        },
        changed: (now) => mirror.changed(now),
        held: (cards) => void player.tell({ k: 'hold', cards }),
        won: () => 'lobby' in document.documentElement.dataset,
      },
      () => (wait.textContent = 'The Parlor didn’t open on this phone, and FreeCell is played there. Try again in a few minutes.'),
    );
  }
}
