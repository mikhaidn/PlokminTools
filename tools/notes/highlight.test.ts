import { describe, expect, it } from 'vitest';
import { highlight } from './highlight.ts';

describe('highlight', () => {
  it('wraps commands, results and page links, escaping the rest', () => {
    expect(highlight('see p.3 <b>\n:goto 3\n  → ok')).toBe('see <span class="hl-ref">p.3</span> &lt;b&gt;\n<span class="hl-cmd">:goto 3</span>\n<span class="hl-result">  → ok</span>');
  });

  it('marks the first line of each paragraph', () => {
    expect(highlight('a\n\nb', [0, 2])).toBe('<span data-block="0">a</span>\n\n<span data-block="1">b</span>');
  });

  it('keeps the backdrop as tall as the textarea', () => {
    expect(highlight('a\n')).toBe('a\n ');
    expect(highlight('')).toBe(' ');
  });
});
