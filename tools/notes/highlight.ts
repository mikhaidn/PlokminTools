/** Backdrop markup for the editor: same text, with command/result lines and page links wrapped. Pure. */
import { lineKind, pageRefs } from '../../src/shared/notes/refs.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function textLine(line: string): string {
  let out = '';
  let pos = 0;
  for (const r of pageRefs(line)) {
    out += esc(line.slice(pos, r.start)) + `<span class="hl-ref">${esc(line.slice(r.start, r.end))}</span>`;
    pos = r.end;
  }
  return out + esc(line.slice(pos));
}

/** `blockStarts`: line numbers where paragraphs start; those lines get a data-block marker to align page labels. */
export function highlight(text: string, blockStarts: readonly number[] = []): string {
  const starts = new Map(blockStarts.map((line, i) => [line, i]));
  const html = text
    .split('\n')
    .map((line, n) => {
      const kind = lineKind(line);
      const inner = kind === 'command' ? `<span class="hl-cmd">${esc(line)}</span>` : kind === 'result' ? `<span class="hl-result">${esc(line)}</span>` : textLine(line);
      return starts.has(n) ? `<span data-block="${starts.get(n)}">${inner}</span>` : inner;
    })
    .join('\n');
  // A trailing newline needs a character after it, or the backdrop is a line shorter than the textarea.
  return text.endsWith('\n') || text === '' ? `${html} ` : html;
}
