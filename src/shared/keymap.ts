/**
 * Keyboard shortcuts as data: a chord maps to a command line, optionally only "when" some
 * condition holds. The palette shows the same bindings as hints, so a shortcut can't exist
 * without a command or drift from its label. Pure: the DOM listener lives in palette.ts.
 */

export interface KeyBinding {
  /** Chord like "mod+o", "shift+enter", "escape". "mod" is ⌘ on Apple, Ctrl elsewhere. */
  key: string;
  /** Command line to run, e.g. "select all". */
  run: string;
  /** Only active when this named condition holds (the tool decides what names mean). */
  when?: string;
  /** Also fires while typing in an input (e.g. mod+o). Plain keys never do. */
  global?: boolean;
}

export interface KeyLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

const NAMES: Record<string, string> = { ' ': 'space', esc: 'escape', return: 'enter', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };
const ORDER = ['mod', 'alt', 'shift'];

/** Canonical form: lowercase, modifiers first in a fixed order ("Shift+Mod+O" → "mod+shift+o"). */
export function normalizeChord(chord: string): string {
  const parts = chord
    .toLowerCase()
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => NAMES[p] ?? (p === 'cmd' || p === 'ctrl' || p === 'meta' ? 'mod' : p));
  const mods = ORDER.filter((m) => parts.includes(m));
  const key = parts.filter((p) => !ORDER.includes(p)).at(-1) ?? '';
  return [...mods, key].join('+');
}

/** The chord a keyboard event represents, in canonical form. */
export function chordOf(e: KeyLike): string {
  const key = e.key.toLowerCase();
  const mods = [e.metaKey || e.ctrlKey ? 'mod' : '', e.altKey ? 'alt' : '', e.shiftKey && key.length > 1 ? 'shift' : ''].filter(Boolean);
  // Shift with a printable key is already in e.key ("?" not "shift+/"), except letters.
  if (e.shiftKey && key.length === 1 && /[a-z]/.test(key)) mods.push('shift');
  return normalizeChord([...mods, NAMES[key] ?? key].join('+'));
}

/**
 * The binding for a chord. `when` decides named conditions; `typing` is true when focus is
 * in a text field, where only global bindings fire. Later bindings don't override earlier.
 */
export function matchKey(bindings: readonly KeyBinding[], chord: string, opts: { when?: (cond: string) => boolean; typing?: boolean } = {}): KeyBinding | undefined {
  return bindings.find((b) => normalizeChord(b.key) === chord && (!opts.typing || b.global) && (!b.when || (opts.when?.(b.when) ?? false)));
}

const LABELS: Record<string, string> = { enter: '↵', escape: 'Esc', up: '↑', down: '↓', left: '←', right: '→', space: 'Space' };

/** Human label: "mod+shift+o" → "⌘⇧O" on Apple, "Ctrl+Shift+O" elsewhere. */
export function chordLabel(chord: string, apple: boolean): string {
  const parts = normalizeChord(chord).split('+');
  const key = parts.pop()!;
  const k = LABELS[key] ?? (key.length === 1 ? key.toUpperCase() : key[0]!.toUpperCase() + key.slice(1));
  if (apple) return parts.map((m) => ({ mod: '⌘', alt: '⌥', shift: '⇧' })[m]).join('') + k;
  return [...parts.map((m) => ({ mod: 'Ctrl', alt: 'Alt', shift: 'Shift' })[m]), k].join('+');
}

/** Shortcut hint for a command: the first binding whose line is exactly the bare command id. */
export function hintFor(bindings: readonly KeyBinding[], commandId: string, apple: boolean): string | undefined {
  const b = bindings.find((x) => x.run.trim().split(/\s+/)[0] === commandId && x.run.trim() === commandId) ?? bindings.find((x) => x.run.trim().split(/\s+/)[0] === commandId);
  return b ? chordLabel(b.key, apple) : undefined;
}
