/** What lies over the picture of a fight, on the big screen and on a phone: a card for everybody, and what is called out. */
import { h } from '../../src/shared/dom.ts';
import type { Fight } from './fight.ts';
import { FIGHTER_NAMES, isFighter, MOST } from './rules.ts';
import { clockText, howMany } from './targets.ts';
import { nameOf, type Call, type Names } from './text.ts';
import type { SiteView } from './view.ts';

export interface Hud {
  /** Whenever something in it has changed. */
  show(s: Fight, names: Names, call: Call | null): void;
  /** With every frame: the time, and how much of the picture is covered. */
  frame(s: Fight, view: SiteView): void;
}

export function mountHud(cardsBox: HTMLElement, callBox: HTMLElement, thumbsBox: HTMLElement): Hud {
  const [title, detail] = [callBox.querySelector('strong')!, callBox.querySelector('span')!];
  const cards = Array.from({ length: MOST }, (_, p) => {
    const damage = h('strong', { className: 'damage' });
    const name = h('span', { className: 'name' });
    const stocks = h('span', { className: 'stocks' });
    const fighter = h('span', { className: 'fighter' });
    const card = h('div', { className: 'card', dataset: { player: String(p + 1) }, hidden: true }, h('div', { className: 'card-top' }, name, stocks), damage, fighter);
    cardsBox.append(card);
    return { card, damage, name, stocks, fighter };
  });

  return {
    show(s, names, call) {
      cardsBox.hidden = s.phase === 'idle';
      callBox.hidden = !call;
      if (call) {
        title.textContent = call.title;
        detail.textContent = call.detail;
      }
      cardsBox.toggleAttribute('data-crowd', s.fighters.length > 2);
      cards.forEach(({ card, damage, name, stocks, fighter }, p) => {
        const f = s.fighters[p];
        card.hidden = !f || f.kind === 'nobody';
        if (!f) return;
        card.classList.toggle('is-out', !s.practice && f.stocks <= 0);
        name.textContent = nameOf(s, p, names);
        // Until it begins, there is still time for somebody else.
        fighter.hidden = s.phase !== 'ready' || !isFighter(f.kind);
        if (isFighter(f.kind)) fighter.textContent = `${FIGHTER_NAMES[f.kind].name}${s.fighters.length > 2 ? '' : ' · Grab to change'}`;
        if (s.run) {
          // The card shows the clock instead.
          damage.style.setProperty('--hurt', '0');
          stocks.replaceChildren(`${howMany(s.run)} left`);
          return;
        }
        const text = `${Math.round(f.damage)}%`;
        if (damage.textContent !== text) {
          damage.textContent = text;
          if (f.damage) damage.animate([{ transform: 'translateY(-6px) scale(1.14)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
        }
        damage.style.setProperty('--hurt', String(Math.min(1, f.damage / 130)));
        stocks.replaceChildren(...(s.practice ? [] : Array.from({ length: s.stocks }, (_, i) => h('i', { className: i < f.stocks ? 'is-left' : '' }))));
        stocks.ariaLabel = s.practice ? '' : `${f.stocks} left`;
      });
    },
    frame(s, view) {
      if (s.run && !cardsBox.hidden) cards[0]!.damage.textContent = clockText(s.run.ticks);
      const upright = innerHeight > innerWidth;
      const thumbs = !thumbsBox.hidden;
      const high = cardsBox.parentElement!.clientHeight;
      // The cards of a crowd cover the whole bottom of the picture.
      const under = s.phase !== 'idle' && s.fighters.length > 2 && cardsBox.offsetTop > high / 2 ? high - cardsBox.offsetTop : 0;
      view.floor = thumbs && upright ? thumbsBox.clientHeight : under;
      view.room = s.run ? 1.35 : thumbs && !upright ? 1.3 : 1;
    },
  };
}
/** Over everybody's head, once there are more than two. */
export const tagsFor = (s: Fight, names: Names): string[] => (s.phase !== 'idle' && s.fighters.length > 2 ? s.fighters.map((_, p) => names[p] ?? `P${p + 1}`) : []);
