/** Stage select: a small picture of each stage, and one for leaving it to chance. */
import { h } from '../../src/shared/dom.ts';
import { DEPTH, siteFor, SLAB, STAGE_IDS, STAGES, type StageId } from './site.ts';

/** `any` is another one every time. */
export type Choice = StageId | 'any';
export const CHOICES: readonly Choice[] = [...STAGE_IDS, 'any'];
export const isChoice = (v: unknown): v is Choice => CHOICES.includes(v as Choice);
export const choiceName = (c: Choice): string => (c === 'any' ? 'Random' : STAGES[c].name);
export const nextChoice = (c: Choice): Choice => CHOICES[(CHOICES.indexOf(c) + 1) % CHOICES.length]!;
export const stageFor = (c: Choice, random = Math.random): StageId => (c === 'any' ? STAGE_IDS[Math.floor(random() * STAGE_IDS.length)]! : c);

function picture(stage: StageId): string {
  const { floors } = siteFor(2, stage);
  const rect = (x: number, y: number, w: number, tall: number, color: string) => `<rect x="${x}" y="${-y}" width="${w}" height="${tall}" fill="var(--to-${color})" stroke="var(--to-ink)" stroke-width="1.5"/>`;
  const { half } = floors[SLAB]!;
  const above = floors.slice(1).map(({ x, y, half: r, sway, rise }) => {
    // Something that moves has an arrowhead at either end of the way it goes.
    const head = (at: number, up: number, turn: number) => `<path d="M-4 3 0-3 4 3z" transform="translate(${at} ${-up}) rotate(${turn})" fill="var(--to-hat)"/>`;
    const heads = rise ? head(x, y + 10, 0) + head(x, y - 14, 180) : sway ? head(x - r - 8, y - 2, -90) + head(x + r + 8, y - 2, 90) : '';
    return rect(x - r, y, r * 2, 5, rise ? 'warn' : sway ? 'steel' : 'timber') + heads;
  });
  return `<svg viewBox="-96 -78 192 108" aria-hidden="true">${rect(-half + 5, 0, half * 2 - 10, DEPTH + 3, 'steel')}${rect(-half, 0, half * 2, 7, 'concrete')}${above.join('')}</svg>`;
}

export function mountStages(box: HTMLElement, pick: (c: Choice) => void): (c: Choice) => void {
  const inputs = CHOICES.map((c) => {
    const input = h('input', { type: 'radio', name: 'stage', value: c });
    input.addEventListener('change', () => pick(c));
    const view = h('span', { className: 'stage-view', dataset: { stage: c } });
    view.innerHTML = c === 'any' ? '?' : picture(c);
    box.append(h('label', { title: c === 'any' ? 'Another one every time' : STAGES[c].about }, input, view, choiceName(c)));
    return input;
  });
  return (c) => inputs.forEach((input) => (input.checked = input.value === c));
}
