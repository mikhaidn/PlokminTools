/** The code editor's thinking: colours, indentation. Pure. The DOM part is in main.ts. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const WORDS =
  'async await break case catch class const continue default delete do else false finally for function if in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield';
const TOKEN = new RegExp(
  [
    '(?<comment>\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$))',
    '(?<string>\'(?:\\\\.|[^\'\\\\\\n])*\'?|"(?:\\\\.|[^"\\\\\\n])*"?|`(?:\\\\[\\s\\S]|[^`\\\\])*`?)',
    `(?<word>(?<![\\w$.])(?:${WORDS.split(' ').join('|')})(?![\\w$]))`,
    '(?<number>(?<![\\w$])\\d[\\d_.]*)',
  ].join('|'),
  'g',
);

/** The same text with comments, strings, keywords and numbers wrapped in spans. */
export function highlight(code: string): string {
  let out = '';
  let pos = 0;
  for (const m of code.matchAll(TOKEN)) {
    const kind = Object.entries(m.groups!).find(([, v]) => v !== undefined)![0];
    out += `${esc(code.slice(pos, m.index))}<span class="hl-${kind}">${esc(m[0])}</span>`;
    pos = m.index + m[0].length;
  }
  // The space keeps an empty last line as tall as the others.
  return `${out}${esc(code.slice(pos))} `;
}

/** Replace [from, to) with `text`, then put the selection at [start, end). */
export interface Edit {
  from: number;
  to: number;
  text: string;
  start: number;
  end: number;
}

const INDENT = '  ';
const lineStart = (code: string, at: number) => code.lastIndexOf('\n', at - 1) + 1;

/** Tab indents, Shift+Tab goes back. With several lines selected, it moves them all. */
export function indent(code: string, start: number, end: number, back: boolean): Edit {
  const several = code.slice(start, end).includes('\n');
  if (!several && !back) return { from: start, to: end, text: INDENT, start: start + INDENT.length, end: start + INDENT.length };
  const from = lineStart(code, start);
  const lines = code.slice(from, end).split('\n');
  const moved = lines.map((l) => (back ? l.replace(/^ {1,2}/, '') : l ? INDENT + l : l));
  const text = moved.join('\n');
  return { from, to: end, text, start: Math.max(from, start + moved[0]!.length - lines[0]!.length), end: from + text.length };
}

/** Enter keeps the indentation, and goes one step in after an opening bracket. */
export function newline(code: string, start: number, end: number): Edit {
  const line = code.slice(lineStart(code, start), start);
  const now = /^ */.exec(line)![0];
  const opens = /[{([]\s*$/.test(line);
  const closes = /^\s*[})\]]/.test(code.slice(end));
  const inner = `\n${now}${opens ? INDENT : ''}`;
  const text = opens && closes ? `${inner}\n${now}` : inner;
  return { from: start, to: end, text, start: start + inner.length, end: start + inner.length };
}

/** Typing a closing bracket on an empty line takes it one step back. */
export function closing(code: string, start: number, end: number, bracket: string): Edit | undefined {
  const from = lineStart(code, start);
  const line = code.slice(from, start);
  if (start !== end || !/^ {2,}$/.test(line)) return undefined;
  const text = line.slice(INDENT.length) + bracket;
  return { from, to: start, text, start: from + text.length, end: from + text.length };
}

/** Refills the comments for a narrower screen, so no line leaves a word or two behind. Code stays as it is. */
export function refill(code: string, width: number): string {
  const out: string[] = [];
  let words: string[] = [];
  let lead = ''; // every line of this paragraph starts with it: "  // " or "   * "
  let first = ''; // how far its first line goes in, and the ones after that
  let rest = '';
  const flush = () => {
    let line = '';
    for (const word of words) {
      if (line && `${lead}${line} ${word}`.length > width) {
        out.push(lead + line);
        line = rest + word;
      } else line = line ? `${line} ${word}` : first + word;
    }
    if (line) out.push(lead + line);
    words = [];
  };
  for (const line of code.split('\n')) {
    const [, start, inset, text] = /^(\s*(?:\/\/|\*) )( *)(\S.*)$/.exec(line) ?? [];
    const tag = !!text?.startsWith('@');
    if (start === undefined || start !== lead || tag) flush();
    if (start === undefined) {
      out.push(line);
      continue;
    }
    if (!words.length) [lead, first, rest] = tag ? [start, '', '  '] : [start, inset!, inset!];
    words.push(...text!.split(' ').filter(Boolean));
  }
  flush();
  return out.join('\n');
}
