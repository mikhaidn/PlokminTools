/** Page-range helpers. Page numbers are 1-based everywhere in this tool (same as pdf.js getPage). */

/**
 * Parses "1-3, 7, 10-" into sorted unique page numbers within [1, total].
 * Supports open ends ("-3", "10-"), en dashes, and ignores out-of-range numbers.
 * Throws on anything unparseable so the UI can show an error.
 */
export function parsePageRanges(input: string, total: number): number[] {
  const out = new Set<number>();
  for (const raw of input.split(/[,\s]+/)) {
    const part = raw.trim().replace(/[–—]/g, '-');
    if (!part) continue;
    const m = /^(\d*)-(\d*)$/.exec(part);
    if (m) {
      if (!m[1] && !m[2]) throw new Error(`Invalid range "${raw}"`);
      const a = m[1] ? Number(m[1]) : 1;
      const b = m[2] ? Number(m[2]) : total;
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      for (let p = Math.max(1, lo); p <= Math.min(total, hi); p++) out.add(p);
    } else if (/^\d+$/.test(part)) {
      const p = Number(part);
      if (p >= 1 && p <= total) out.add(p);
    } else {
      throw new Error(`Invalid page "${raw}"`);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Formats page numbers compactly: [1,2,3,7,9,10] → "1–3, 7, 9–10". */
export function formatPageRanges(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(i === j ? String(sorted[i]) : `${sorted[i]}–${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

/** Human label for a pane: "All pages", "Page 4", or "Pages 1–3, 7". */
export function describePages(pages: readonly number[], total: number): string {
  if (pages.length === total && pages.every((p, i) => p === i + 1)) return `All ${total} pages`;
  if (pages.length === 1) return `Page ${pages[0]}`;
  return `Pages ${formatPageRanges(pages)}`;
}
