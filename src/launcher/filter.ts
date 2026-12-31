import type { Tool } from '../tools.ts';

/**
 * Ranks tools against a free-text query. Every whitespace-separated term must match
 * somewhere (name, tags, description, slug). Name matches rank above tag/description matches.
 * Without a query, tools that are opened from another one are left out. Retired ones always are.
 */
export function filterTools(all: readonly Tool[], query: string): Tool[] {
  const list = all.filter((t) => !t.retired);
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return list.filter((t) => !t.within);

  const scored: { tool: Tool; score: number; i: number }[] = [];
  list.forEach((tool, i) => {
    const name = tool.name.toLowerCase();
    const tags = tool.tags.join(' ').toLowerCase();
    const rest = `${tool.description} ${tool.slug}`.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (name.startsWith(t)) score += 4;
      else if (name.includes(t)) score += 3;
      else if (tags.includes(t)) score += 2;
      else if (rest.includes(t)) score += 1;
      else return;
    }
    scored.push({ tool, score, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((s) => s.tool);
}

/** Moves a highlighted index with wrap-around; returns -1 for an empty list. */
export function moveIndex(current: number, delta: number, length: number): number {
  if (length === 0) return -1;
  return (((current + delta) % length) + length) % length;
}
