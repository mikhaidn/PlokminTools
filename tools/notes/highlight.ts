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

export function highlight(text: string): string {
  const html = text
    .split('\n')
    .map((line) => {
      const kind = lineKind(line);
      if (kind === 'command') return `<span class="hl-cmd">${esc(line)}</span>`;
      if (kind === 'result') return `<span class="hl-result">${esc(line)}</span>`;
      return textLine(line);
    })
    .join('\n');
  // A trailing newline needs a character after it, or the backdrop is a line shorter than the textarea.
  return text.endsWith('\n') || text === '' ? `${html} ` : html;
}
