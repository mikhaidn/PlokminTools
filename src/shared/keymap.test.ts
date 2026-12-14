import { describe, expect, it } from 'vitest';
import { chordLabel, chordOf, hintFor, matchKey, normalizeChord, type KeyBinding } from './keymap.ts';

describe('chords', () => {
  it('normalise modifiers, names and order', () => {
    expect(normalizeChord('Shift+Mod+O')).toBe('mod+shift+o');
    expect(normalizeChord('Ctrl+K')).toBe('mod+k');
    expect(normalizeChord('Esc')).toBe('escape');
    expect(normalizeChord('ArrowDown')).toBe('down');
  });

  it('read keyboard events', () => {
    expect(chordOf({ key: 'o', metaKey: true })).toBe('mod+o');
    expect(chordOf({ key: 'O', ctrlKey: true, shiftKey: true })).toBe('mod+shift+o');
    expect(chordOf({ key: 'Enter', shiftKey: true })).toBe('shift+enter');
    expect(chordOf({ key: '?', shiftKey: true })).toBe('?');
    expect(chordOf({ key: 'Escape' })).toBe('escape');
    expect(chordOf({ key: 'ArrowDown' })).toBe('down');
  });

  it('label for each platform', () => {
    expect(chordLabel('mod+shift+o', true)).toBe('⌘⇧O');
    expect(chordLabel('mod+o', false)).toBe('Ctrl+O');
    expect(chordLabel('enter', true)).toBe('↵');
    expect(chordLabel('escape', false)).toBe('Esc');
  });
});

describe('matchKey', () => {
  const keys: KeyBinding[] = [
    { key: 'mod+o', run: 'open', global: true },
    { key: 'enter', run: 'pop', when: 'selection' },
    { key: 'escape', run: 'select none', when: 'selection' },
    { key: 'escape', run: 'close' },
  ];

  it('respects when clauses, falling through to the next binding', () => {
    expect(matchKey(keys, 'enter', { when: () => true })?.run).toBe('pop');
    expect(matchKey(keys, 'enter', { when: () => false })).toBeUndefined();
    expect(matchKey(keys, 'escape', { when: () => true })?.run).toBe('select none');
    expect(matchKey(keys, 'escape', { when: () => false })?.run).toBe('close');
  });

  it('only fires global bindings while typing', () => {
    expect(matchKey(keys, 'mod+o', { typing: true })?.run).toBe('open');
    expect(matchKey(keys, 'escape', { typing: true, when: () => true })).toBeUndefined();
  });
});

describe('hintFor', () => {
  it('prefers a binding that runs the bare command', () => {
    const keys: KeyBinding[] = [
      { key: 'mod+a', run: 'select all' },
      { key: 'enter', run: 'pop' },
    ];
    expect(hintFor(keys, 'pop', true)).toBe('↵');
    expect(hintFor(keys, 'select', false)).toBe('Ctrl+A');
    expect(hintFor(keys, 'zoom', true)).toBeUndefined();
  });
});
