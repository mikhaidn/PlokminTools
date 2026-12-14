import { describe, expect, it } from 'vitest';
import type { Tool } from '../tools.ts';
import { filterTools, moveIndex } from './filter.ts';

const t = (slug: string, name: string, tags: string[] = [], description = ''): Tool => ({
  slug,
  name,
  tags,
  description,
  icon: '•',
  status: 'stable',
});

const list = [t('a', 'Color Picker', ['design']), t('b', 'PDF Viewer', ['pdf', 'documents']), t('c', 'Notes', [], 'markdown pdf export')];

describe('filterTools', () => {
  it('returns everything for an empty query', () => {
    expect(filterTools(list, '  ').map((x) => x.slug)).toEqual(['a', 'b', 'c']);
  });
  it('ranks name matches above description matches', () => {
    expect(filterTools(list, 'pdf').map((x) => x.slug)).toEqual(['b', 'c']);
  });
  it('requires every term to match', () => {
    expect(filterTools(list, 'pdf documents').map((x) => x.slug)).toEqual(['b']);
    expect(filterTools(list, 'pdf nope')).toEqual([]);
  });
  it('is case-insensitive', () => {
    expect(filterTools(list, 'COLOR')[0]?.slug).toBe('a');
  });
});

describe('moveIndex', () => {
  it('wraps both ways', () => {
    expect(moveIndex(0, -1, 3)).toBe(2);
    expect(moveIndex(2, 1, 3)).toBe(0);
  });
  it('handles empty lists', () => {
    expect(moveIndex(0, 1, 0)).toBe(-1);
  });
});
