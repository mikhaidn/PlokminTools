/**
 * What's special in a line of notes: ":" command lines, "→" result lines, and page references
 * like "p.12", "pp. 3-5" or "report.pdf p.12" that jump the viewer. Pure.
 */

export type LineKind = 'command' | 'result' | 'text';

export function lineKind(line: string): LineKind {
  if (/^\s*:/.test(line)) return 'command';
  if (/^\s*→/.test(line)) return 'result';
  return 'text';
}

/** The command in a ":" line ("  :goto 3" → "goto 3"), or the line itself. */
export const commandOf = (line: string) => line.replace(/^\s*:\s*/, '').trim();

export interface PageRef {
  start: number;
  end: number;
  page: number;
  to?: number;
  /** File name before the page, e.g. "report.pdf" in "report.pdf p.12". */
  file?: string;
}

const REF = /(?:([\w.-]+\.pdf)\s+)?\b(pp?)\.\s?(\d{1,5})(?:\s?[-–]\s?(\d{1,5}))?\b/gi;

export function pageRefs(text: string): PageRef[] {
  const out: PageRef[] = [];
  for (const m of text.matchAll(REF)) {
    const page = Number(m[3]);
    const to = m[4] ? Number(m[4]) : undefined;
    if (m[2]!.toLowerCase() === 'p' && to !== undefined) continue; // "p. 3-5" is ambiguous; use "pp."
    out.push({ start: m.index!, end: m.index! + m[0].length, page, ...(to && to > page ? { to } : {}), ...(m[1] ? { file: m[1] } : {}) });
  }
  return out;
}

/** The reference under a caret position, if any. */
export function refAt(text: string, pos: number): PageRef | undefined {
  return pageRefs(text).find((r) => pos >= r.start && pos <= r.end);
}

/** Viewer command lines that follow a reference: open the file if named, then go to the page. */
export function refCommands(ref: PageRef): string[] {
  const go = ref.to ? `pop ${ref.page}-${ref.to}` : `goto ${ref.page}`;
  return ref.file ? [`doc ${ref.file}`, go] : [go];
}

/** Start and end offsets of the line containing `pos`. */
export function lineAt(text: string, pos: number): { start: number; end: number; line: string } {
  const start = text.lastIndexOf('\n', pos - 1) + 1;
  const nl = text.indexOf('\n', pos);
  const end = nl < 0 ? text.length : nl;
  return { start, end, line: text.slice(start, end) };
}

/**
 * Writes a command's result on the line after it ("  → Opened 3 pages"), replacing an earlier
 * result rather than stacking. Returns the new text.
 */
export function setResult(text: string, lineEnd: number, message: string): string {
  const result = `  → ${message.replace(/\n/g, ' ')}`;
  const after = text.slice(lineEnd);
  const next = /^\n([^\n]*)/.exec(after);
  if (next && lineKind(next[1]!) === 'result') return text.slice(0, lineEnd) + '\n' + result + after.slice(1 + next[1]!.length);
  return text.slice(0, lineEnd) + '\n' + result + after;
}

/** Every ":" line, with where it ends (for running a whole buffer). */
export function commandLines(text: string): { line: string; end: number }[] {
  const out: { line: string; end: number }[] = [];
  let pos = 0;
  for (const line of text.split('\n')) {
    pos += line.length;
    if (lineKind(line) === 'command' && commandOf(line)) out.push({ line: commandOf(line), end: pos });
    pos += 1;
  }
  return out;
}
