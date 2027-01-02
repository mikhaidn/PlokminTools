/** The little people who stand in the lobby. The same build as the tennis player. */
import type { Prop } from './games.ts';

const PROPS: Record<Prop, string> = {
  sword: '<path d="M88 104 112 18" stroke="#ecd9a0" stroke-width="8"/><path d="M83 122 90 97" stroke="#fffdf6" stroke-width="10"/>',
  racket: '<path d="M86 108 95 76" stroke="#1b1f45" stroke-width="7"/><ellipse cx="101" cy="54" rx="15" ry="21" transform="rotate(16 101 54)" fill="#4a3f9f" stroke="#fffdf6" stroke-width="5"/>',
  ball: '<circle cx="92" cy="118" r="18" fill="#1d2350"/><g fill="#fff"><circle cx="86" cy="110" r="2.6"/><circle cx="94" cy="108" r="2.6"/><circle cx="91" cy="116" r="2.6"/></g>',
  cards: '<g stroke="#1b1f45" stroke-width="2.5" fill="#fbf7ec"><rect x="68" y="72" width="24" height="34" rx="3" transform="rotate(-16 80 100)"/><rect x="76" y="70" width="24" height="34" rx="3"/><rect x="84" y="72" width="24" height="34" rx="3" transform="rotate(16 96 100)"/></g>',
  pencil: '<g stroke="#1b1f45" stroke-width="3" stroke-linejoin="round"><path d="M80 112 84 98 112 58 122 65 94 105Z" fill="#fff3d6"/><path d="M80 112 84 98 94 105Z" fill="#1b1f45"/></g>',
  star: '<path d="M92 72Q96 92 101 97Q106 102 126 106Q106 110 101 115Q96 120 92 140Q88 120 83 115Q78 110 58 106Q78 102 83 97Q88 92 92 72Z" fill="#c9cde6" stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"/><circle cx="92" cy="106" r="5" fill="#1b1f45"/>',
  putter: '<path d="M84 96 104 180" stroke="#fffdf6" stroke-width="5"/><path d="M82 88 88 114" stroke="#1b1f45" stroke-width="9"/><path d="M100 183H122" stroke="#1b1f45" stroke-width="10"/>',
  piece: '<path d="M72 84H86C89 84 88 80 87 78A8 8 0 1 1 101 78C100 80 99 84 102 84H116V98C116 101 112 100 110 99A8 8 0 1 0 110 113C112 112 116 111 116 114V128H72Z" fill="#fbf7ec" stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"/>',
  spanner: '<path d="M84 112 101 64" stroke="#1b1f45" stroke-width="17"/><path d="M84 112 101 64" stroke="#c9d2da" stroke-width="9"/><path d="M97 36A15 15 0 1 0 116 43" stroke="#1b1f45" stroke-width="18"/><path d="M97 36A15 15 0 1 0 116 43" stroke="#c9d2da" stroke-width="10"/>',
  foil: '<path d="M88 100 112 22" stroke="#e3e8f2" stroke-width="4"/><circle cx="113" cy="18" r="6" fill="#ff6a2b" stroke="#1b1f45" stroke-width="3"/><path d="M83 118 88 100" stroke="#1b1f45" stroke-width="8"/><path d="M77 95Q90 92 100 103" stroke="#f2c063" stroke-width="7"/>',
  lamp: '<path d="M84 118 104 26" stroke="#c98f4e" stroke-width="6"/><path d="M105 0q12 14 0 25q-13-10 0-25z" fill="#ff6a2b" stroke="#1b1f45" stroke-width="3"/>',
  rack: '<path d="M94 62 118 104H70Z" fill="#1b1f45" stroke="#1b1f45" stroke-width="26" stroke-linejoin="round"/><path d="M94 62 118 104H70Z" fill="#1b1f45" stroke="#e9b44c" stroke-width="19" stroke-linejoin="round"/><path d="M94 62 118 104H70Z" fill="#1b1f45" stroke="#1b1f45" stroke-width="12" stroke-linejoin="round"/><circle cx="94" cy="70" r="11" fill="#ffcf26"/><circle cx="82" cy="92" r="11" fill="#dc2136"/><circle cx="106" cy="92" r="11" fill="#2b62e3"/>',
  apple: '<path d="M92 92Q104 82 114 92Q124 104 112 120Q104 130 92 124Q80 130 72 120Q60 104 70 92Q80 82 92 92Z" fill="#e8372f" stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"/><path d="M92 92 95 78" stroke="#1b1f45" stroke-width="5"/><path d="M96 82Q106 70 116 76Q108 88 96 82Z" fill="#58b04c" stroke="#1b1f45" stroke-width="3"/>',
  bat: '<path d="M85 110 92 82" stroke="#1b1f45" stroke-width="11"/><path d="M92 82 109 22" stroke="#1b1f45" stroke-width="21"/><path d="M86 107 93 80" stroke="#e8bf86" stroke-width="5"/><path d="M95 72 109 22" stroke="#e8bf86" stroke-width="13"/>',
  hands: '<path d="M73 66 92 28" stroke="#f4f2ff" stroke-width="12"/><circle cx="94" cy="24" r="13" fill="#fffdf6" stroke="#1b1f45" stroke-width="5"/><path d="M112 12 119 5M116 24H126M111 36 118 42" stroke="#1b1f45" stroke-width="4"/>',
  hammer: '<path d="M82 122 104 34" stroke="#1b1f45" stroke-width="11"/><path d="M82 122 104 34" stroke="#d9a064" stroke-width="5"/><path d="M88 24 116 31 124 44 112 43 85 36Z" fill="#c9d2da" stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"/>',
  knight: '<path d="M74 126H118L113 112Q118 84 104 70L106 58 94 66Q78 72 70 92L78 99 90 94Q90 104 79 112Z" fill="#fbf7ec" stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"/><circle cx="93" cy="80" r="3" fill="#1b1f45"/>',
  letter: '<g stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"><path d="M68 84H120V120H68Z" fill="#fbf4e2"/><path d="M68 84 94 105 120 84"/></g><circle cx="94" cy="105" r="6" fill="#b3202c"/>',
  whistle: '<g stroke="#1b1f45" stroke-width="5" stroke-linejoin="round"><path d="M84 88H122V99H107A15 15 0 1 1 84 99Z" fill="#ffc857"/></g><circle cx="93" cy="106" r="5" fill="#1b1f45"/>',
  disc: '<ellipse cx="98" cy="104" rx="27" ry="11" transform="rotate(-16 98 104)" fill="#ff5d5d" stroke="#1b1f45" stroke-width="5"/><ellipse cx="98" cy="102" rx="15" ry="5" transform="rotate(-16 98 102)" fill="#ffb3a6"/>',
  rod: '<path d="M83 116Q100 60 118 12" stroke="#f2c063" stroke-width="5"/><path d="M80 126 88 100" stroke="#1b1f45" stroke-width="9"/><circle cx="93" cy="106" r="7" fill="#fffdf6" stroke="#1b1f45" stroke-width="4"/><path d="M118 12V44" stroke="#fffdf6" stroke-width="2"/><circle cx="118" cy="49" r="6" fill="#ff6a2b" stroke="#1b1f45" stroke-width="3"/>',
};

/** Only fixed drawings go in here, never anything a person typed. The shirt takes the text colour. */
export function drawFigure(into: HTMLElement, holding: Prop | null): void {
  const prop = holding ? PROPS[holding] : '';
  if (into.dataset.holding === String(holding)) return;
  into.dataset.holding = String(holding);
  into.innerHTML = `<svg viewBox="0 0 100 200" aria-hidden="true" fill="none" stroke-linecap="round"><path d="M41 118 37 186M59 118 63 186" stroke="#1c1f2b" stroke-width="17"/><path d="M27 66 15 104M73 66 86 104" stroke="#f4f2ff" stroke-width="12"/><path d="M29 62H71L68 122H32Z" fill="currentColor" stroke="currentColor" stroke-width="8" stroke-linejoin="round"/><circle cx="50" cy="29" r="21" fill="#1c1f2b"/>${prop}</svg>`;
}

/** Just their heads, on the poster they voted for. */
export function drawHeads(into: HTMLElement, colours: readonly string[]): void {
  const key = colours.join();
  if (into.dataset.heads === key) return;
  into.dataset.heads = key;
  into.innerHTML = colours.map((c) => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 40Q6 25 20 25Q34 25 35 40Z" fill="${c}"/><circle cx="20" cy="17" r="10" fill="#1c1f2b"/></svg>`).join('');
}

export const CROWN = '<svg class="crown" viewBox="0 0 24 18" role="img" aria-label="Host"><path d="M2 16 1 4l6 5 5-8 5 8 6-5-1 12z" fill="#ffc93c"/></svg>';
