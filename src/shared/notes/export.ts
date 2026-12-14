/** Markdown export of notes, by location: file, then page, Span before Page before Spot. Pure. */
import { byLocation, describePlace, locate, type Note } from './model.ts';
import { lineKind } from './refs.ts';

/** Indents ":" command lines as code so they stay runnable when pasted back. */
function body(text: string): string {
  return text
    .split('\n')
    .map((l) => (lineKind(l) === 'command' ? `    ${l.trim()}` : l))
    .join('\n');
}

export function toMarkdown(notes: readonly Note[], opts: { fileName: (hash: string) => string; bufferName: (id: string) => string; date: string }): string {
  const out = [`# Notes`, '', `Exported ${opts.date}`];
  let file: string | null | undefined;
  for (const n of byLocation(notes, opts.fileName)) {
    const f = locate(n)?.file ?? null;
    if (f !== file) {
      file = f;
      out.push('', f ? `## ${opts.fileName(f)} (${f.slice(0, 8)})` : '## Not tied to a page');
    }
    const place = describePlace(n);
    const quote = n.anchor?.level === 'spot' && n.anchor.quote ? `\n> ${n.anchor.quote}` : '';
    const where = [place, n.buffer ? opts.bufferName(n.buffer.id) : ''].filter(Boolean).join(' · ');
    out.push('', `**${where || 'Note'}**${quote}`, '', body(n.body));
  }
  return out.join('\n') + '\n';
}
