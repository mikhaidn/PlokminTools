import { describe, expect, it } from 'vitest';
import { bind, chordLabel, chordOf, chordsFor, describeBindings, matchKey, normalizeChord, parseBind, parseUserBindings, unbind, withUserBindings, type KeyBinding } from './keymap.ts';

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

describe('chordsFor', () => {
  it('lists every chord that runs a command, with or without args', () => {
    const keys: KeyBinding[] = [
      { key: 'mod+a', run: 'select all' },
      { key: 'escape', run: 'select none' },
      { key: 'enter', run: 'pop' },
      { key: 'shift+z', run: '@2 zoom fit' },
    ];
    expect(chordsFor(keys, 'select').map((b) => b.key)).toEqual(['mod+a', 'escape']);
    expect(chordsFor(keys, 'zoom').map((b) => b.run)).toEqual(['@2 zoom fit']);
    expect(chordsFor(keys, 'goto')).toEqual([]);
  });

  it('skips chords that an earlier (your) binding took or masked', () => {
    const keys = withUserBindings([{ key: 'escape', run: 'select none' }, { key: 'enter', run: 'pop' }], [{ key: 'Escape', run: '' }, { key: 'enter', run: 'zoom in' }]);
    expect(chordsFor(keys, 'select')).toEqual([]);
    expect(chordsFor(keys, 'pop')).toEqual([]);
    expect(chordsFor(keys, 'zoom').map((b) => b.key)).toEqual(['enter']);
  });
});

describe('your own bindings', () => {
  const defaults: KeyBinding[] = [{ key: 'escape', run: 'select none', when: 'selection' }];

  it('parses bind arguments', () => {
    expect(parseBind('Mod+Shift+Z zoom fit')).toEqual({ key: 'mod+shift+z', run: 'zoom fit' });
    expect(parseBind('g  goto 1')).toEqual({ key: 'g', run: 'goto 1' });
    expect(() => parseBind('mod+z')).toThrow(/Usage/);
    expect(() => parseBind('mod+shift zoom in')).toThrow(/needs a key/);
    expect(() => parseBind('mod+k zoom in')).toThrow(/taken/);
  });

  it('win over defaults, and unbind masks a default', () => {
    let user = bind([], { key: 'escape', run: 'close' });
    let keys = withUserBindings(defaults, user);
    expect(matchKey(keys, 'escape', { when: () => true })?.run).toBe('close');

    user = unbind(user, defaults, 'Esc');
    keys = withUserBindings(defaults, user);
    expect(user).toEqual([{ key: 'escape', run: '' }]);
    expect(matchKey(keys, 'escape', { when: () => true })).toBeUndefined();
  });

  it('replace an earlier binding for the same chord, and unbind removes it', () => {
    let user = bind([], { key: 'g', run: 'goto 1' });
    user = bind(user, { key: 'G', run: 'goto 2' });
    expect(user).toEqual([{ key: 'g', run: 'goto 2' }]);
    expect(unbind(user, defaults, 'g')).toEqual([]);
  });

  it('load defensively and describe themselves', () => {
    expect(parseUserBindings('[{"key":"Mod+J","run":"next"},{"key":1},null]')).toEqual([{ key: 'mod+j', run: 'next' }]);
    expect(parseUserBindings('nope')).toEqual([]);
    expect(describeBindings([{ key: 'mod+j', run: 'next' }, { key: 'escape', run: '' }], true)).toBe('⌘J → next · Esc → (off)');
    expect(describeBindings([], true)).toMatch(/bind/);
  });
});
