/** A phone in the lobby: all of it is a trackpad for an engine on the big screen, apart from one button. */
import { startPlayer } from '../../src/motion/player.ts';
import { $, h } from '../../src/shared/dom.ts';
import { Drags } from './hand.ts';
import { KEPT_KEY, LEAST, MOST, read } from './progress.ts';
import { giftFor, MOST_PARCELS, MS_PER_TICK, STICK_SPEED, TICKS } from './rules.ts';
import { GIFTS, openText, spareText } from './text.ts';
import { readNews, type News } from './wire.ts';

/** Units for a pixel of the page, where the slider is in the middle. */
const REACH = 1.15;

export function startPhone(secret: string): void {
  document.title = 'Our engine · Night Freight';
  const pad = $('#pad');
  const button = $<HTMLButtonElement>('#own-open');
  const slider = $<HTMLInputElement>('#own-reach input');
  let { reach } = read(localStorage.getItem(KEPT_KEY));
  let news: News | null = null;
  let seated = false;
  let opens = 0;
  let sent = '';
  const open = () => {
    opens++;
    send();
  };
  const live = () => seated && !news?.held;
  const drags = new Drags(pad, { live, scale: () => REACH * reach, open });

  function send(): void {
    const said = { k: 'steer', x: Math.round(drags.x * 100) / 100, y: Math.round(drags.y * 100) / 100, opens };
    const key = JSON.stringify(said);
    if (key === sent) return;
    sent = key;
    player.tell(said, 'fast');
  }

  const player = startPlayer({
    secret,
    pad: (m) => {
      if (!live()) return false;
      const far = (STICK_SPEED * m.ms) / MS_PER_TICK;
      drags.x += m.way.x * far;
      drags.y -= m.way.y * far;
      if (m.pressed('a') || m.pressed('x') || m.pressed('rb')) open();
      return true;
    },
    commands: [{ id: 'open', title: 'Open your parcels', run: open }],
    linked: (seat) => {
      seated = seat !== null;
      sent = '';
    },
    message: (data) => {
      const next = readNews(data);
      if (!next) return;
      if (news && next.hits > news.hits) navigator.vibrate?.(90);
      news = next;
      write();
    },
  });

  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    open();
  });
  button.addEventListener('click', (e) => e.detail === 0 && open());
  $('#own-pips').append(...Array.from({ length: MOST_PARCELS }, () => h('i')));
  Object.assign(slider, { min: LEAST, max: MOST, step: 0.1, value: reach });
  slider.addEventListener('input', () => {
    reach = Number(slider.value);
    localStorage.setItem(KEPT_KEY, JSON.stringify({ ...read(localStorage.getItem(KEPT_KEY)), reach }));
  });

  function write(): void {
    if (!news) return;
    const { parcels, down, spare, phase } = news;
    const gift = giftFor(parcels);
    const out = down !== 0;
    $('#own-title').textContent = phase === 'done' ? 'All delivered' : phase === 'over' ? 'End of the line' : out ? 'Off the rails' : 'Drag anywhere';
    $('#own-text').textContent = phase === 'done' || phase === 'over' ? '' : out ? (down > 0 ? `Back in ${Math.ceil(down / TICKS)}` : 'Back at the next stop') : gift ? GIFTS[gift].does : 'Your engine goes as far as your finger does';
    $('#own-spare').textContent = spareText(spare);
    $('#own-open-text').textContent = openText(parcels);
    button.classList.toggle('is-empty', parcels === 0);
    [...$('#own-pips').children].forEach((pip, i) => pip.classList.toggle('is-on', i < parcels));
  }

  requestAnimationFrame(function frame() {
    requestAnimationFrame(frame);
    send();
  });
}
