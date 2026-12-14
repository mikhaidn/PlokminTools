/** Extracts design tokens from tokens.css so the design page can never drift from the real values. */
export type TokenGroup = 'color' | 'space' | 'text' | 'radius' | 'shadow' | 'font' | 'motion' | 'other';

export interface Token {
  name: string; // without leading "--"
  value: string; // as written in the first :root block
  group: TokenGroup;
}

const NON_COLOR = /^(leading|header-|focus-)/;

const LENGTH = /^-?[\d.]+(rem|px|em)$/;

export function groupOf(name: string, value = ''): TokenGroup {
  if (name.startsWith('space-')) return 'space';
  // --text-sm is a font size; --text-muted is a color.
  if (name.startsWith('text-')) return LENGTH.test(value) ? 'text' : 'color';
  if (name.startsWith('radius-')) return 'radius';
  if (name.startsWith('shadow-')) return 'shadow';
  if (name.startsWith('font-')) return 'font';
  if (name.startsWith('dur') || name === 'ease') return 'motion';
  return NON_COLOR.test(name) ? 'other' : 'color';
}

/** Parses the first `:root { … }` block (the light/base theme). */
export function parseTokens(css: string): Token[] {
  const block = /:root\s*\{([\s\S]*?)\n\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''))?.[1] ?? '';
  const tokens: Token[] = [];
  for (const m of block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    const name = m[1]!;
    const value = m[2]!.trim().replace(/\s+/g, ' ');
    tokens.push({ name, value, group: groupOf(name, value) });
  }
  return tokens;
}
