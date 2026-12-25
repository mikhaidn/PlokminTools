/**
 * The town as an SVG picture, the same on the big screen and on every phone. Everything that
 * stands still is drawn once; `draw` only moves people and lights lamps.
 */
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { random } from '../../src/motion/random.ts';
import { player as colour } from './look.ts';
import { STRETCHES, TOWN, type Kind } from './map.ts';
import type { Sight } from './view.ts';

const [WIDTH, HEIGHT] = [1600, 900];
/** Where the sea starts, and how far everything goes on past the picture. */
const SHORE = 778;
const PAST = 500;
/** The river, from the hills down to the sea. */
const RIVER = 'M735-500V-20C722 90 740 190 752 300S762 420 757 470 722 620 727 720 735 860 735 900';
const riverAt = (y: number) => (y < 300 ? 736 + y / 20 : y < 470 ? 755 : 757 - (y - 470) / 8);

type Point = readonly [number, number];

function dice(seed: number): () => number {
  return () => {
    const { value, next } = random(seed);
    seed = next;
    return value;
  };
}

/** How far a point is from a stretch of street. */
function away([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - k * dx, py - ay - k * dy);
}
const pointAt = (i: number): Point => [TOWN[i]!.x, TOWN[i]!.y];
const fromStreet = (p: Point) => Math.min(...STRETCHES.map(([a, b]) => away(p, pointAt(a), pointAt(b))));

// ---------- What stands still ----------

const PARK = { x: 1268, y: 392, rx: 122, ry: 104 };
const inPark = (x: number, y: number) => ((x - PARK.x) / (PARK.rx + 34)) ** 2 + ((y - PARK.y) / (PARK.ry + 34)) ** 2 < 1;
const SQUARE = { x: 405, y: 330 };

const WALLS = ['#56687a', '#6a6480', '#4f7277', '#77697b', '#5d5f7d'];
const ROOFS = ['#8f4b49', '#a05c46', '#6a4669', '#3f5a72', '#7c4152'];

function house(x: number, y: number, w: number, tall: number, roof: number, luck: () => number): string {
  const pick = (list: readonly string[]) => list[Math.floor(luck() * list.length)]!;
  const [l, r, top] = [x - w / 2, x + w / 2, y - tall];
  const n = Math.max(1, Math.round(w / 24));
  const windows = Array.from({ length: n }, (_, i) => {
    const at = l + (w * (i + 0.5)) / n - 4.5;
    return `<rect x="${at.toFixed(1)}" y="${(y - tall * 0.68).toFixed(1)}" width="9" height="12" rx="1.5" fill="${luck() < 0.4 ? '#ffd98a' : '#2b3850'}"/>`;
  }).join('');
  const chimney = luck() < 0.45 ? `<path d="M${r - w * 0.3} ${top - roof - 8}h9v18h-9z" fill="#3a3148"/>` : '';
  return `<g>${chimney}<path d="M${l + 5} ${y}h${w + 9}l-9 7h${-w}z" fill="#0b1c24" opacity=".4"/><path d="M${l} ${y}V${top}H${r}V${y}z" fill="${pick(WALLS)}"/>${windows}<path d="M${l - 5} ${top + 3}L${l + w * 0.16} ${top - roof}H${r - w * 0.16}L${r + 5} ${top + 3}z" fill="${pick(ROOFS)}"/><path d="M${l - 5} ${top + 3}h${w + 10}v3.500h${-w - 10}z" fill="#241f33" opacity=".45"/></g>`;
}
const tree = (x: number, y: number, size: number) =>
  `<g><ellipse cx="${x + 3}" cy="${y}" rx="${size * 0.8}" ry="${size * 0.28}" fill="#0b1c24" opacity=".4"/><path d="M${x} ${y}v${-size}" stroke="#4b3a3a" stroke-width="5"/><circle cx="${x}" cy="${y - size * 1.25}" r="${size * 0.78}" fill="#2f6b55"/><circle cx="${x - size * 0.22}" cy="${y - size * 1.45}" r="${size * 0.42}" fill="#3f8263"/></g>`;

/** Houses and trees wherever there is room beside the streets, those further down in front. */
function buildings(): string {
  const luck = dice(1886);
  const all: { y: number; svg: string }[] = [];
  const taken: { x: number; y: number; r: number }[] = [{ x: SQUARE.x, y: SQUARE.y, r: 74 }];
  for (let row = -30; row < SHORE - 8; row += 22)
    for (let col = -40; col < WIDTH + 40; col += 24) {
      const [x, y] = [col + luck() * 22, row + luck() * 18];
      const w = 40 + luck() * 38;
      const tall = 26 + luck() * 16;
      // The roof mustn't cover a street behind it either.
      const clear = Math.min(fromStreet([x, y + 4]), fromStreet([x - w / 2, y - 30]), fromStreet([x + w / 2, y - 30]), fromStreet([x, y - 58]));
      if (clear < 44 || y > SHORE - 14 || Math.abs(x - riverAt(y)) < 40 + w / 2 || inPark(x, y - 20)) continue;
      if (taken.some((t) => Math.abs(t.x - x) < t.r / 2 + w / 2 + 7 && Math.abs(t.y - y) < 54)) continue;
      taken.push({ x, y, r: w });
      const green = luck() < 0.2;
      all.push({ y, svg: green ? tree(x - 12, y, 21) + tree(x + 13, y + 5, 17) : house(x, y, w, tall, 15 + luck() * 9, luck) });
    }
  for (let i = 0; i < 16; i++) {
    const turn = (i / 16) * Math.PI * 2;
    const [x, y] = [PARK.x + Math.cos(turn) * PARK.rx * 0.86, PARK.y + 14 + Math.sin(turn) * PARK.ry * 0.8];
    all.push({ y, svg: tree(x, y, 17 + luck() * 8) });
  }
  all.push({ y: PARK.y + 26, svg: BANDSTAND }, { y: SQUARE.y + 40, svg: CLOCK });
  return all.sort((a, b) => a.y - b.y).map((b) => b.svg).join('');
}

const CLOCK = `<g transform="translate(${SQUARE.x} ${SQUARE.y + 40})"><path d="M-22 0h54l-10 9h-44z" fill="#0b1c24" opacity=".4"/><path d="M-22 0v-104h44V0z" fill="#74708f"/><path d="M8 0v-104h14V0z" fill="#5a5777"/><path d="M-29-102 0-158 29-102z" fill="#a05c46"/><path d="M0-158 29-102H8z" fill="#7c4152"/><circle cy="-78" r="15" fill="#fff0cf" stroke="#2a2440" stroke-width="4"/><path d="M0-88v10l7 5" stroke="#2a2440" stroke-width="3.500" fill="none" stroke-linecap="round"/><path d="M-9 0v-24a9 9 0 0 1 18 0V0z" fill="#2a2440"/></g>`;
const BANDSTAND = `<g transform="translate(${PARK.x} ${PARK.y + 26})"><ellipse cy="2" rx="46" ry="16" fill="#8d8597"/><ellipse cy="-4" rx="46" ry="16" fill="#b9adb4"/><path d="M-36-4v-38M36-4v-38M-13 8v-46M13 8v-46" stroke="#efe2cb" stroke-width="4"/><path d="M-48-40Q0-94 48-40Q0-24-48-40z" fill="#8f4b49"/><path d="M0-67Q30-62 48-40Q26-30 0-32z" fill="#6f3b45"/><circle cy="-71" r="5" fill="#ffd98a"/></g>`;

const boat = (x: number, y: number, hull: string) => `<g transform="translate(${x} ${y})"><path d="M-34 0h68l-11 16h-46z" fill="${hull}"/><path d="M0-2v-54" stroke="#4b3a3a" stroke-width="4"/><path d="M5-52 34-8H5z" fill="#efe2cb"/><path d="M-4-44-24-8h20z" fill="#cdbfb5"/></g>`;

function streets(): string {
  const lines = STRETCHES.map(([a, b]) => `M${pointAt(a).join(' ')}L${pointAt(b).join(' ')}`).join('');
  // Every stretch says which way it goes.
  const arrows = STRETCHES.map(([a, b]) => {
    const [[ax, ay], [bx, by]] = [pointAt(a), pointAt(b)];
    const turn = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    return `<path transform="translate(${(ax + bx) / 2} ${(ay + by) / 2}) rotate(${turn.toFixed(1)})" d="M-5-8 4 0-5 8"/>`;
  }).join('');
  const bridges = STRETCHES.filter(([a, b]) => (pointAt(a)[0] - riverAt(pointAt(a)[1])) * (pointAt(b)[0] - riverAt(pointAt(b)[1])) < 0).map(([a, b]) => {
    const [[ax, ay], [bx, by]] = [pointAt(a), pointAt(b)];
    const k = (riverAt((ay + by) / 2) - ax) / (bx - ax);
    const turn = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    return `<g transform="translate(${ax + (bx - ax) * k} ${ay + (by - ay) * k}) rotate(${turn.toFixed(1)})"><path d="M-40-23h80v46h-80z" fill="#a98f7e"/><path d="M-26-23v46M-13-23v46M0-23v46M13-23v46M26-23v46" stroke="#8a7168" stroke-width="2.500"/><path d="M-42-24h84M-42 24h84" stroke="#efe2cb" stroke-width="5" stroke-linecap="round"/></g>`;
  });
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${lines}" stroke="#16292f" stroke-width="44"/><path d="${lines}" stroke="#7c7f8e" stroke-width="36"/><path d="${lines}" stroke="#8c8e9b" stroke-width="26"/></g>${bridges.join('')}<g fill="none" stroke="#fff0cf" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".6">${arrows}</g>`;
}

/** What a space looks like from above, around 0, 0. */
const SIGNS: Record<Kind, { fill: string; svg: string }> = {
  lamp: { fill: '#2a3550', svg: '' },
  matches: { fill: '#f5e3bd', svg: '<g transform="rotate(38)"><path d="M0 15V-7" stroke="#b98a55" stroke-width="5.500"/><ellipse cy="-11" rx="5" ry="6.500" fill="#d8432f"/></g><g transform="rotate(-24)"><path d="M0 15V-7" stroke="#d3a56a" stroke-width="5.500"/><ellipse cy="-11" rx="5" ry="6.500" fill="#d8432f"/></g>' },
  gust: { fill: '#a9d3dc', svg: '<path d="M-15-5H5a6 6 0 1 0-6-6M-15 3H10a6.500 6.500 0 1 1-6 9M-15 10.500H-4" stroke="#27566b" stroke-width="4.500" fill="none" stroke-linecap="round"/>' },
  duel: { fill: '#e0573d', svg: '<path d="M-12 13 12-13M12 13-12-13" stroke="#fff3df" stroke-width="5" stroke-linecap="round"/><path d="M-14 3l11 11M14 3 3 14" stroke="#5c1a24" stroke-width="5" stroke-linecap="round"/>' },
  door: { fill: '#7a5fc0', svg: '<path d="M-10 15v-21a10 10 0 0 1 20 0v21z" fill="#fff0cf"/><circle cx="4.500" cy="4" r="2.600" fill="#4a3488"/>' },
};
export const signOf = (kind: Kind): string => `<svg viewBox="-28 -28 56 56" aria-hidden="true"><circle r="26" fill="${SIGNS[kind].fill}" stroke="#16292f" stroke-width="4"/>${kind === 'lamp' ? `<g transform="translate(0 24) scale(.6)">${LAMP_POST}</g>` : SIGNS[kind].svg}</svg>`;
export const MATCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21 14 9" stroke="#d3a56a" stroke-width="4" stroke-linecap="round"/><ellipse cx="15.500" cy="6.500" rx="4" ry="5" transform="rotate(30 15.500 6.500)" fill="#e34b33"/></svg>';

/** The glass takes the text colour. */
const LAMP_POST = '<path d="M0 0v-46" stroke="#121826" stroke-width="7" stroke-linecap="round"/><path d="M-10 0h20" stroke="#121826" stroke-width="7" stroke-linecap="round"/><path class="glass" d="M-13-74H13L9-47H-9z" fill="currentColor" stroke="#121826" stroke-width="5" stroke-linejoin="round"/><path d="M-16-75H16L6-86H-6z" fill="#121826"/>';
export const LAMP = `<svg viewBox="-22 -90 44 94" aria-hidden="true">${LAMP_POST}</svg>`;

const CAT = '<g class="cat"><path d="M14 0c13-2 14-15 7-19" stroke="#0c0f1a" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M-11 1Q-14-19-3-21H4Q17-15 14 1z" fill="#0c0f1a"/><path d="M-13-24-12-39-5-34H5l7-5 1 15Q12-14 0-14T-13-24z" fill="#0c0f1a"/><g fill="#ffd23f"><circle cx="-5" cy="-26" r="2.600"/><circle cx="5" cy="-26" r="2.600"/></g></g>';

/** The same people as in the lobby, with something to light a lamp with. The shirt takes the text colour. */
const FIGURE = '<ellipse cx="50" cy="194" rx="36" ry="10" fill="#0b1c24" opacity=".5"/><g class="legs" stroke="#16182a" stroke-width="19" stroke-linecap="round"><path d="M41 118 37 188"/><path d="M59 118 63 188"/></g><path d="M92 128 112 6" stroke="#d3a56a" stroke-width="8" stroke-linecap="round"/><path d="M113-16q12 13 0 23q-13-9 0-23z" fill="#ffd23f"/><g fill="none" stroke="#f4f2ff" stroke-width="14" stroke-linecap="round"><path d="M27 66 15 104M73 66 98 98"/></g><path d="M29 62H71L68 122H32Z" fill="currentColor" stroke="currentColor" stroke-width="10" stroke-linejoin="round"/><circle cx="50" cy="29" r="23" fill="#16182a"/><path d="M20 20h60M33 17V-6h34v23z" stroke="#16182a" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" fill="#16182a"/><path d="M33 10h34" stroke="currentColor" stroke-width="8"/>';
export const figureOf = (): string => `<svg viewBox="-4 -22 130 230" aria-hidden="true">${FIGURE}</svg>`;

function still(): string {
  const spaces = TOWN.map((s) => `<g transform="translate(${s.x} ${s.y})"><circle r="27" fill="${SIGNS[s.kind].fill}" stroke="#16292f" stroke-width="5"/>${SIGNS[s.kind].svg}</g>`).join('');
  const waves = Array.from({ length: 14 }, (_, i) => `M${(i * 263) % 1700 - 60} ${SHORE + 26 + ((i * 37) % 90)}q14-9 28 0t28 0`).join('');
  return `
    <rect x="${-PAST}" y="${-PAST}" width="${WIDTH + 2 * PAST}" height="${HEIGHT + 2 * PAST}" fill="#2a5752"/>
    <g fill="#2f6058"><ellipse cx="210" cy="60" rx="300" ry="90"/><ellipse cx="1420" cy="40" rx="280" ry="80"/><ellipse cx="560" cy="580" rx="150" ry="70"/><ellipse cx="1010" cy="560" rx="110" ry="60"/></g>
    <ellipse cx="${PARK.x}" cy="${PARK.y}" rx="${PARK.rx}" ry="${PARK.ry}" fill="#3d7d63"/>
    <ellipse cx="${SQUARE.x}" cy="${SQUARE.y + 38}" rx="66" ry="28" fill="#8c8e9b"/>
    <path d="M${-PAST} ${SHORE}Q${-PAST / 2} ${SHORE - 16} 0 ${SHORE}T400 ${SHORE}T800 ${SHORE}T1200 ${SHORE}T1600 ${SHORE}T${WIDTH + PAST} ${SHORE}V${HEIGHT + PAST}H${-PAST}z" fill="#d9b98c"/>
    <path d="M${-PAST} ${SHORE + 12}Q${-PAST / 2} ${SHORE - 4} 0 ${SHORE + 12}T400 ${SHORE + 12}T800 ${SHORE + 12}T1200 ${SHORE + 12}T1600 ${SHORE + 12}T${WIDTH + PAST} ${SHORE + 12}V${HEIGHT + PAST}H${-PAST}z" fill="#1f4a6b"/>
    <path d="${RIVER}" fill="none" stroke="#d9b98c" stroke-width="64"/><path d="${RIVER}" fill="none" stroke="#1f4a6b" stroke-width="48"/>
    <path d="${waves}M738 60q-8 14 0 28t0 28M757 330q-8 14 0 28M738 560q-8 14 0 28" fill="none" stroke="#4f86a3" stroke-width="3.500" stroke-linecap="round"/>
    ${boat(1040, 808, '#8f4b49')}${boat(1330, 836, '#3f5a72')}${boat(560, 822, '#6a4669')}
    ${streets()}${buildings()}${spaces}`;
}

// ---------- What moves ----------

/** How tall somebody is, next to how they are drawn. */
const TALL = 0.4;

export interface Sketch extends Pick<Sight, 'pawns' | 'lamps' | 'cat' | 'round' | 'rounds' | 'phase'> {
  /** Who it is about right now. */
  up: Seat | null;
  /** Ways that somebody can take, with the one they are at. */
  ways: readonly { seat: Seat; way: readonly number[]; from: number; marked: boolean; label?: string }[];
}

/** Where everybody stands, so that nobody hides behind somebody else. */
export function spots(pawns: readonly { seat: Seat; place: number }[], up: Seat | null = null): Map<Seat, Point> {
  return new Map(
    pawns.map(({ seat, place }) => {
      const same = pawns.filter((p) => p.place === place);
      const i = same.findIndex((p) => p.seat === seat);
      const [x, y] = pointAt(place);
      // A lamp stands in the middle, so people stand beside it.
      const lamp = TOWN[place]!.kind === 'lamp';
      const spread = Math.min(34, 110 / same.length);
      const side = lamp && same.length === 1 ? -26 : (i - (same.length - 1) / 2) * spread;
      return [seat, [x + side, y + (seat === up ? 8 : 4) + (lamp ? 8 : 0)]];
    }),
  );
}

export class Scene {
  readonly svg: SVGSVGElement;
  private readonly people = new Map<Seat, SVGGElement>();
  private readonly lamps = new Map<number, { post: SVGGElement; glow: SVGElement; price: SVGTextElement }>();

  constructor(into: HTMLElement) {
    into.innerHTML = `<svg class="town" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>${Array.from({ length: MOST_SEATS }, (_, seat) => `<radialGradient id="pool-${seat}"><stop offset="0" stop-color="${colour(seat)}" stop-opacity=".95"/><stop offset=".35" stop-color="${colour(seat)}" stop-opacity=".5"/><stop offset="1" stop-color="${colour(seat)}" stop-opacity="0"/></radialGradient>`).join('')}</defs>
      ${still()}
      <rect class="sky" x="${-PAST}" y="${-PAST}" width="${WIDTH + 2 * PAST}" height="${HEIGHT + 2 * PAST}"/>
      <g class="pools"></g><g class="ways" fill="none" stroke-linecap="round" stroke-linejoin="round"></g><g class="things"></g><g class="marks"></g></svg>`;
    this.svg = into.querySelector('svg')!;
    for (const [at, { kind, x, y }] of TOWN.entries()) {
      if (kind !== 'lamp') continue;
      const glow = this.add('.pools', 'circle', { cx: x, cy: y - 14, r: 128, class: 'pool' });
      const post = this.add<SVGGElement>('.things', 'g', { class: 'lamp', transform: `translate(${x} ${y + 6})` });
      post.innerHTML = `${LAMP_POST}<g class="price"><circle cy="22" r="13" fill="#fff0cf" stroke="#121826" stroke-width="3"/><text y="27.500" text-anchor="middle"></text></g>`;
      this.lamps.set(at, { post, glow, price: post.querySelector('text')! });
    }
    this.add('.things', 'g', { class: 'cat-spot' }).innerHTML = `${CAT}<g class="twice" transform="translate(27 -34)"><circle r="15" fill="#ffd23f" stroke="#121826" stroke-width="3.500"/><text y="6" text-anchor="middle">×2</text></g>`;
  }

  private add<T extends SVGElement>(into: string, tag: string, attributes: Record<string, string | number>): T {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag) as T;
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
    this.svg.querySelector(into)!.append(el);
    return el;
  }

  draw({ pawns, lamps, cat, round, rounds, up, ways, phase }: Sketch): void {
    this.svg.dataset.hour = phase === 'dawn' || phase === 'over' ? 'dawn' : round <= 1 ? 'dusk' : round >= rounds ? 'late' : 'night';
    for (const { at, owner, price } of lamps) {
      const lamp = this.lamps.get(at);
      if (!lamp) continue;
      for (const el of [lamp.post, lamp.glow]) el.classList.toggle('is-lit', owner !== null);
      lamp.post.style.color = owner === null ? '' : colour(owner);
      // One that goes out keeps its colour while it fades.
      if (owner !== null) lamp.glow.style.fill = `url(#pool-${owner})`;
      if (lamp.price.textContent !== String(price)) lamp.price.textContent = String(price);
    }
    const [cx, cy] = pointAt(cat);
    this.svg.querySelector<SVGElement>('.cat-spot')!.style.transform = `translate(${cx + 34}px, ${cy + 14}px)`;

    const at = spots(pawns, up);
    for (const [seat, el] of this.people) if (!at.has(seat)) (el.remove(), this.people.delete(seat));
    for (const { seat } of pawns) {
      let el = this.people.get(seat);
      if (!el) {
        el = this.add<SVGGElement>('.things', 'g', { class: 'pawn', style: `color: ${colour(seat)}` });
        el.innerHTML = `<g class="hop"><circle class="ring" r="30"/><g transform="translate(${-50 * TALL} ${-194 * TALL}) scale(${TALL})">${FIGURE}</g></g>`;
        this.people.set(seat, el);
      }
      const [x, y] = at.get(seat)!;
      const to = `translate(${x}px, ${y}px)`;
      if (el.style.transform !== to) {
        const first = !el.style.transform;
        el.style.transform = to;
        if (!first) {
          const hop = el.querySelector<SVGElement>('.hop')!;
          hop.getAnimations().forEach((a) => a.cancel());
          hop.animate?.([{ translate: '0 0' }, { translate: '0 -16px' }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
        }
      }
      el.classList.toggle('is-up', seat === up);
    }
    // Whoever is further down stands in front, and whoever it is about in front of all.
    const things = this.svg.querySelector('.things')!;
    const depth = (el: Element): number => {
      const person = [...this.people].find(([, p]) => p === el);
      if (person) return person[0] === up ? 10_000 : at.get(person[0])![1];
      const lamp = [...this.lamps].find(([, l]) => l.post === el);
      return lamp ? pointAt(lamp[0])[1] + 6 : cy + 13;
    };
    const order = [...things.children].map((el) => [depth(el), el] as const).sort((a, b) => a[0] - b[0]);
    if (order.some(([, el], i) => things.children[i] !== el)) things.append(...order.map(([, el]) => el));

    this.drawWays(ways);
  }

  private shown = '';
  private drawWays(ways: Sketch['ways']): void {
    const key = JSON.stringify(ways);
    if (key === this.shown) return;
    this.shown = key;
    // The marked one is on top.
    const sorted = [...ways].sort((a, b) => Number(a.marked) - Number(b.marked));
    this.svg.querySelector('.ways')!.innerHTML = sorted.map(({ seat, way, from, marked }) => {
      const d = `M${[from, ...way].map((p) => pointAt(p).join(' ')).join('L')}`;
      return `<path d="${d}" stroke="#121826" stroke-width="${marked ? 17 : 12}" opacity="${marked ? 0.9 : 0.5}"/><path d="${d}" stroke="${colour(seat)}" stroke-width="${marked ? 9 : 6}" stroke-dasharray="${marked ? 'none' : '2 13'}"/>`;
    }).join('');
    this.svg.querySelector('.marks')!.innerHTML = sorted.map(({ seat, way, marked, label }) => {
      const [x, y] = pointAt(way.at(-1)!);
      const tag = label ? `<g transform="translate(${x + 36} ${y - 30})"><circle r="24" fill="#fff0cf" stroke="#121826" stroke-width="5"/><text class="letter" y="10" text-anchor="middle">${label}</text></g>` : '';
      return `<circle cx="${x}" cy="${y}" r="34" fill="none" stroke="#121826" stroke-width="${marked ? 14 : 9}"/><circle cx="${x}" cy="${y}" r="34" fill="none" stroke="${colour(seat)}" stroke-width="${marked ? 8 : 4}"/>${tag}`;
    }).join('');
  }

  /** Shows only the part with these spaces, for a small screen. All of it without any. */
  look(places: readonly number[], shape = 16 / 9): void {
    let [x, y, w, h] = [0, 0, WIDTH, HEIGHT];
    if (places.length) {
      const [xs, ys] = [places.map((p) => pointAt(p)[0]), places.map((p) => pointAt(p)[1])];
      const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2 - 22] as const;
      w = Math.max(Math.max(...xs) - Math.min(...xs) + 190, (Math.max(...ys) - Math.min(...ys) + 200) * shape, 420);
      h = w / shape;
      [x, y] = [middle[0] - w / 2, middle[1] - h / 2];
    }
    this.svg.setAttribute('viewBox', [x, y, w, h].map((v) => v.toFixed(0)).join(' '));
  }
}
