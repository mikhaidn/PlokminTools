import '../../src/design/index.css';
import './style.css';
import type { Command } from '../../src/shared/commands.ts';
import { $, h, shortcut } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { challengeById, challenges, functionsIn, levels, skills, type Challenge } from './challenges.ts';
import { closing, highlight, indent, newline, refill, type Edit } from './editor.ts';
import { inLanes } from './lanes.ts';
import { bringBack, codeFor, edited, forReview, hasPassed, minutes, nextUp, parseProgress, pass, startOver, workOn } from './progress.ts';
import { Sandbox, type Outcome } from './sandbox/frame.ts';
import type { Result } from './sandbox/kit.ts';
import type { Line } from './sandbox/world.ts';

const KEY = 'dojo:progress';
/** Steps of a trace shown at first. The end is where it goes wrong. */
const SHOWN = 30;

const ui = { ladder: $('#ladder'), challenge: $('#challenge'), score: $('#score') };
const progress = parseProgress(localStorage.getItem(KEY));
const sandbox = new Sandbox();

/** The challenge that's open, with the parts of its page that change. */
let page: { c: Challenge; code: HTMLTextAreaElement; hints: HTMLElement; actions: HTMLElement; results: HTMLElement } | undefined;

function save(): void {
  localStorage.setItem(KEY, JSON.stringify(progress));
}

/** Text with `code` in it, as nodes. */
function rich(text: string): Node[] {
  return text.split('`').map((part, i) => (i % 2 ? h('code', {}, part) : document.createTextNode(part)));
}

// ---------- The ladder: all levels ----------

function renderLadder(): void {
  const next = nextUp(progress);
  const passed = challenges.filter((c) => hasPassed(progress, c.id)).length;
  ui.score.textContent = `${passed} of ${challenges.length}`;
  ui.score.title = `${passed} of ${challenges.length} challenges passed`;
  ui.ladder.replaceChildren(
    ...levels.map(({ level, title, about }) =>
      h(
        'section',
        { className: 'ladder-level' },
        h('h2', {}, h('span', { className: 'muted' }, `Level ${level} `), title),
        h('p', { className: 'text-sm muted' }, about),
        h(
          'ul',
          { className: 'list' },
          ...challenges.filter((c) => c.level === level).map((c) => ladderItem(c, c === next)),
        ),
      ),
    ),
  );
}

function ladderItem(c: Challenge, isNext: boolean): HTMLElement {
  const work = progress.work[c.id];
  const done = hasPassed(progress, c.id);
  const status = done ? '✓' : isNext ? 'Next' : work?.runs ? 'Started' : `${c.minutes} min`;
  const link = h(
    'a',
    { className: 'list-link', href: `#${c.id}` },
    h('span', { className: 'ladder-skill text-sm' }, c.skill),
    h('span', { className: 'list-body list-title' }, c.title),
    h('span', { className: done ? 'ladder-done' : isNext ? 'badge badge-accent' : 'text-xs faint', ariaLabel: done ? 'Passed' : status }, status),
  );
  if (page?.c === c) link.setAttribute('aria-current', 'page');
  return h('li', { className: 'list-item' }, link);
}

/** What a wide screen shows beside the ladder when no challenge is open. */
function renderWelcome(): void {
  const next = nextUp(progress);
  ui.challenge.replaceChildren(
    h(
      'div',
      { className: 'empty welcome' },
      h('h2', {}, next ? 'Your code runs in a sealed box' : 'You’ve passed all of them'),
      h('p', {}, next ? 'No network, no files, and a clock and a database of its own, so there’s nothing to break. When an order of events breaks your code, you get to see it step by step.' : 'Pick one and do it again from blank. The time to beat is your own.'),
      ...(next ? [h('button', { className: 'btn btn-primary', type: 'button', dataset: { cmd: 'next' } }, `${progress.work[next.id]?.code ? 'Go on with' : 'Start with'} “${next.title}”`)] : []),
    ),
  );
}

// ---------- One challenge ----------

function renderChallenge(c: Challenge): void {
  const code = h('textarea', { id: 'code', className: 'code-text', spellcheck: false, autocapitalize: 'off', autocomplete: 'off', wrap: 'off', ariaLabel: 'Your code', value: codeFor(progress, c) });
  code.setAttribute('autocorrect', 'off');
  code.setAttribute('aria-description', 'Tab indents. Press Escape and then Tab to leave the editor.');
  const colours = h('pre', { className: 'code-colours', ariaHidden: 'true' });
  const numbers = h('pre', { className: 'code-numbers', ariaHidden: 'true' });
  const paint = () => {
    colours.innerHTML = highlight(code.value); // escaped in highlight()
    numbers.textContent = Array.from({ length: code.value.split('\n').length }, (_, i) => i + 1).join('\n');
  };
  const hints = h('div', { className: 'hints stack' });
  const actions = h('div', { className: 'row actions' });
  const results = h('div', { className: 'results stack' });
  page = { c, code, hints, actions, results };

  ui.challenge.replaceChildren(
    h(
      'section',
      { className: 'story stack' },
      h('h2', {}, c.title),
      h('p', { className: 'text-sm muted' }, `${c.skill}. ${skills[c.skill]}. About ${c.minutes} minutes the first time.`),
      ...c.story.map((p) => h('p', {}, ...rich(p))),
      h('ul', { className: 'rules' }, ...c.rules.map((r) => h('li', {}, ...rich(r)))),
      ...(c.tools.length ? [h('details', { open: true }, h('summary', {}, 'What you can use'), h('dl', { className: 'toolbox text-sm' }, ...c.tools.flatMap(([name, what]) => [h('dt', {}, h('code', {}, name)), h('dd', { className: 'muted' }, what)])))] : []),
      hints,
    ),
    h('section', { className: 'bench stack' }, h('div', { className: 'code', dataset: { empty: 'false' } }, numbers, h('div', { className: 'code-body' }, colours, code)), actions, results),
  );
  if (workOn(progress, c.id).code === undefined) code.value = refill(code.value, columns(colours));
  paint();
  renderHints();
  renderActions();

  code.addEventListener('input', () => {
    paint();
    edited(workOn(progress, c.id), code.value, Date.now());
    save();
  });
  code.addEventListener('keydown', (e) => onKey(e, code));
}

/** How many characters fit on a line of the editor. Only a narrow one wraps, and a wide one takes the comments as they are. */
function columns(colours: HTMLElement): number {
  const style = getComputedStyle(colours);
  if (style.whiteSpace !== 'pre-wrap') return 72;
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = style.font;
  const room = colours.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return Math.min(72, Math.floor(room / pen.measureText('0').width));
}

let tabLeaves = false;
function onKey(e: KeyboardEvent, code: HTMLTextAreaElement): void {
  if (e.key === 'Escape') {
    tabLeaves = true; // Esc, then Tab, leaves the editor by keyboard
    return;
  }
  const { value, selectionStart: start, selectionEnd: end } = code;
  let edit: Edit | undefined;
  if (e.key === 'Tab' && !tabLeaves && !e.metaKey && !e.ctrlKey && !e.altKey) edit = indent(value, start, end, e.shiftKey);
  else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.isComposing) edit = newline(value, start, end);
  else if (e.key === '}' || e.key === ')' || e.key === ']') edit = closing(value, start, end, e.key);
  if (e.key !== 'Shift') tabLeaves = false;
  if (!edit) return;
  e.preventDefault();
  code.setSelectionRange(edit.from, edit.to);
  // insertText keeps the browser's undo history; setRangeText is the fallback.
  if (!document.execCommand(edit.text ? 'insertText' : 'delete', false, edit.text)) {
    code.setRangeText(edit.text, edit.from, edit.to);
    code.dispatchEvent(new Event('input', { bubbles: true }));
  }
  code.setSelectionRange(edit.start, edit.end);
}

function renderHints(): void {
  if (!page) return;
  const { c, hints } = page;
  const open = Math.min(workOn(progress, c.id).hints ?? 0, c.hints.length);
  const left = c.hints.length - open;
  hints.replaceChildren(
    ...(open ? [h('ol', { className: 'hint-list' }, ...c.hints.slice(0, open).map((t) => h('li', {}, ...rich(t))))] : []),
    ...(left ? [h('div', {}, h('button', { className: 'btn', type: 'button', dataset: { cmd: 'hint' } }, open ? 'Another hint' : 'Give me a hint', h('span', { className: 'muted' }, `${left} left`)))] : []),
  );
}

function renderActions(running = false): void {
  if (!page) return;
  const work = workOn(progress, page.c.id);
  const run = h('button', { className: 'btn btn-primary', type: 'button', disabled: running, dataset: { cmd: 'run' } }, running ? 'Running…' : 'Run the checks', h('kbd', {}, shortcut('↵')));
  page.actions.replaceChildren(
    run,
    h('button', { className: 'btn', type: 'button', dataset: { cmd: 'copy' }, title: 'Copies the challenge and your code, to paste to someone who reviews it' }, 'Copy for review'),
    h('span', { className: 'spacer' }),
    ...(work.before !== undefined ? [h('button', { className: 'btn btn-ghost', type: 'button', dataset: { cmd: 'bring-back' } }, 'Bring back my code')] : []),
    h('button', { className: 'btn btn-ghost', type: 'button', dataset: { cmd: 'start-over' } }, 'Start over'),
  );
}

// ---------- Running and results ----------

async function run(): Promise<void> {
  if (!page) throw new Error('Open a challenge first');
  const { c, code, results } = page;
  const work = workOn(progress, c.id);
  // There's something to lose now: ask the browser not to clear it when space gets tight.
  if (!work.runs) void navigator.storage?.persist?.();
  work.runs = (work.runs ?? 0) + 1;
  renderActions(true);
  const status = h('p', { className: 'muted', role: 'status' }, 'Starting…');
  results.replaceChildren(status);
  const outcome = await sandbox.run(c.id, code.value, functionsIn(c.start), (check, n) => (status.textContent = n > 1 ? `${check}: ${n} tries so far` : `${check}…`));
  if (outcome.kind === 'cancelled') return;
  const passed = outcome.kind === 'results' && outcome.results.every((r) => r.ok);
  const took = passed ? pass(work, Date.now()) : undefined;
  save();
  renderLadder();
  if (page?.c !== c) return;
  renderActions();
  page.results.replaceChildren(...outcomeNodes(outcome), ...(passed ? [passedNote(c, took)] : []));
  page.results.scrollIntoView({ block: 'nearest' });
}

function outcomeNodes(outcome: Outcome): Node[] {
  if (outcome.kind === 'results') {
    const firstBad = outcome.results.find((r) => !r.ok);
    const logs = outcome.results.find((r) => r.ok && r.lines?.length)?.lines;
    const good = outcome.results.filter((r) => r.ok).length;
    return [
      h('p', { className: 'muted', role: 'status' }, `${good} of ${outcome.results.length} checks pass.`),
      h('ul', { className: 'list checks' }, ...outcome.results.map((r) => checkItem(r, r === firstBad))),
      ...(logs && !firstBad ? [consoleBlock(logs)] : []),
      ...(logs && firstBad && !firstBad.lines?.some((l) => l.kind === 'log') ? [consoleBlock(logs)] : []),
    ];
  }
  const bad: Result =
    outcome.kind === 'broken'
      ? { name: 'Your code can’t be read', ok: false, why: outcome.line ? outcome.message : `${outcome.message}. Something isn’t closed: a bracket, a quote or a comment.`, line: outcome.line }
      : { name: 'Your code never stopped', ok: false, why: `${outcome.kind === 'hung' && outcome.during ? `During “${outcome.during}”, it` : 'It'} kept running without ever giving control back. Is there a loop that can’t end?` };
  return [h('ul', { className: 'list checks' }, checkItem(bad, true))];
}

function checkItem(r: Result, open: boolean): HTMLElement {
  const tries = r.tries && r.tries > 1 ? (r.ok ? `held in ${r.tries} tries` : `broke on try ${r.failedTry} of ${r.tries}`) : '';
  const head = [h('span', { className: r.ok ? 'mark mark-ok' : 'mark mark-bad', ariaLabel: r.ok ? 'Passed' : 'Failed', role: 'img' }, r.ok ? '✓' : '✕'), h('span', { className: 'list-body' }, r.name), h('span', { className: 'text-xs muted' }, tries)];
  if (r.ok) return h('li', { className: 'list-item check' }, h('div', { className: 'check-head' }, ...head));
  const line = r.line ? [' ', h('button', { className: 'btn btn-sm', type: 'button', dataset: { cmd: `line ${r.line}` } }, `Line ${r.line}`)] : [];
  return h(
    'li',
    { className: 'list-item check' },
    h('details', { open }, h('summary', { className: 'check-head' }, ...head), h('div', { className: 'check-why stack' }, h('p', {}, r.why ?? '', ...line), ...(r.lines?.length ? [trace(r.lines)] : []))),
  );
}

/** What happened, in order. Each person or machine has a lane, so you can see them overlap. */
function trace(lines: Line[]): HTMLElement {
  const { lanes, rows } = inLanes(lines);
  const row = (l: (typeof rows)[number]) =>
    h(
      'li',
      { className: `trace-row is-${l.kind}` },
      h('span', { className: 'trace-at' }, l.at.toLocaleString('en', { maximumFractionDigits: 0 })),
      h('span', { className: 'trace-lanes', style: `--lanes: ${lanes.length}; --lane: ${l.lane}`, ariaHidden: 'true' }),
      // Braces stay with what they hold when a narrow screen breaks the line.
      h('span', { className: 'trace-what' }, h('strong', {}, l.who), ' ', l.what.replaceAll('{ ', '{\u00a0').replaceAll(' }', '\u00a0}')),
    );
  const list = h('ol', { className: 'trace', ariaLabel: 'What happened, in order. Times are in milliseconds' }, ...rows.slice(-SHOWN).map(row));
  const hidden = rows.length - SHOWN;
  if (hidden <= 0) return list;
  const more = h('button', { className: 'btn btn-sm', type: 'button' }, hidden === 1 ? 'Show the step before' : `Show the ${hidden} steps before`);
  more.addEventListener('click', () => {
    list.prepend(...rows.slice(0, hidden).map(row));
    more.remove();
  });
  return h('div', { className: 'stack' }, h('div', {}, more), list);
}

function consoleBlock(lines: Line[]): HTMLElement {
  return h('section', {}, h('h3', { className: 'text-sm muted' }, 'Console'), h('pre', { className: 'console' }, lines.map((l) => l.what).join('\n')));
}

function passedNote(c: Challenge, took: number | undefined): HTMLElement {
  const work = workOn(progress, c.id);
  const next = nextUp(progress);
  const time = took === undefined ? '' : work.passes! > 1 && work.best! < took ? ` in ${minutes(took)}. Your best is ${minutes(work.best!)}` : ` in ${minutes(took)}`;
  return h(
    'section',
    { className: 'passed stack' },
    h('h3', {}, `Passed${time}.`),
    h('p', { className: 'muted' }, 'The first time teaches you the answer. Doing it again from blank makes it yours.'),
    h(
      'div',
      { className: 'row' },
      ...(next ? [h('button', { className: 'btn btn-primary', type: 'button', dataset: { cmd: 'next' } }, `Next: ${next.title}`)] : []),
      h('button', { className: 'btn', type: 'button', dataset: { cmd: 'start-over' } }, 'Do it again from blank'),
    ),
  );
}

// ---------- Commands: every button runs one, and so does ⌘K ----------

function need(): NonNullable<typeof page> {
  if (!page) throw new Error('Open a challenge first');
  return page;
}
const inChallenge = () => !!page;

const commands: Command[] = [
  { id: 'run', title: 'Run the checks', enabled: inChallenge, run: () => void run() },
  {
    id: 'hint',
    title: 'Give me a hint',
    enabled: inChallenge,
    run: () => {
      const { c } = need();
      const work = workOn(progress, c.id);
      if ((work.hints ?? 0) >= c.hints.length) return 'That was the last hint';
      work.hints = (work.hints ?? 0) + 1;
      save();
      renderHints();
    },
  },
  {
    id: 'copy',
    title: 'Copy the challenge and your code for a review',
    enabled: inChallenge,
    run: async () => {
      const { c, code } = need();
      await navigator.clipboard.writeText(forReview(c, code.value));
      return 'Copied. Paste it to someone who reviews it';
    },
  },
  {
    id: 'start-over',
    title: 'Start over with the starting code',
    enabled: inChallenge,
    run: () => {
      const { c } = need();
      startOver(workOn(progress, c.id), c);
      save();
      renderChallenge(c);
      page!.code.focus();
      return workOn(progress, c.id).before === undefined ? undefined : 'Started over. “Bring back my code” undoes it';
    },
  },
  {
    id: 'bring-back',
    title: 'Bring back the code from before you started over',
    enabled: () => !!page && workOn(progress, page.c.id).before !== undefined,
    run: () => {
      const { c } = need();
      bringBack(workOn(progress, c.id));
      save();
      renderChallenge(c);
    },
  },
  {
    id: 'line',
    title: 'Go to a line in your code',
    args: '<number>',
    enabled: inChallenge,
    run: (args) => {
      const { code } = need();
      const lines = code.value.split('\n');
      const n = Number(args);
      if (!Number.isInteger(n) || n < 1 || n > lines.length) throw new Error(`Lines go from 1 to ${lines.length}`);
      const from = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
      code.focus();
      code.setSelectionRange(from, from + lines[n - 1]!.length);
    },
  },
  {
    id: 'next',
    title: 'Open the next challenge',
    run: () => {
      const next = nextUp(progress);
      if (!next) return 'You’ve passed all of them';
      location.hash = next.id;
    },
  },
  {
    id: 'challenge',
    title: 'Open a challenge',
    args: `<${challenges.map((c) => c.id).join(' | ')}>`,
    run: (args) => {
      const c = challengeById(args.toLowerCase());
      if (!c) throw new Error(`Challenges are ${challenges.map((x) => x.id).join(', ')}`);
      location.hash = c.id;
    },
  },
  { id: 'levels', title: 'Show all levels', run: () => void (location.hash = '') },
];

function route(): void {
  const c = challengeById(location.hash.slice(1));
  document.body.dataset.view = c ? 'challenge' : 'levels';
  document.title = c ? `${c.title} · Dojo` : 'Dojo · Plokmin Tools';
  if (c) {
    renderChallenge(c);
    void sandbox.warmUp();
  } else {
    page = undefined;
    renderWelcome();
  }
  renderLadder();
  ui.challenge.scrollTop = 0;
}

window.addEventListener('hashchange', () => {
  route();
  ui.challenge.focus({ preventScroll: true });
});
route();
installPalette(commands, { keymap: [{ key: 'mod+enter', run: 'run', global: true }] });
registerServiceWorker();

