/**
 * Keyboard shortcuts as data: a chord maps to a command line, optionally only "when" some
 * condition holds. The palette shows the same bindings as hints, so a shortcut can't exist
 * without a command or drift from its label. Pure: the DOM listener lives in palette.ts.
 */
import { parseInvocation } from './commands.ts';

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
  const b = bindings.find((x) => normalizeChord(x.key) === chord && (!opts.typing || x.global) && (!x.when || (opts.when?.(x.when) ?? false)));
  return b?.run.trim() ? b : undefined; // an empty run is an "unbind": the chord does nothing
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

/** Every chord bound to a command (bare or with args), for palette hints. Masked chords are skipped. */
export function chordsFor(bindings: readonly KeyBinding[], commandId: string): KeyBinding[] {
  const seen = new Set<string>();
  const out: KeyBinding[] = [];
  for (const b of bindings) {
    const chord = normalizeChord(b.key);
    if (seen.has(chord)) continue; // an earlier binding (yours) wins this chord
    seen.add(chord);
    if (b.run.trim() && parseInvocation(b.run).name === commandId) out.push(b);
  }
  return out;
}

// ---------- Your own bindings ----------

/** Chords the browser or the palette needs; binding them would lock you out. */
const RESERVED = new Set(['mod+k', 'mod+shift+p', 'mod+w', 'mod+t', 'mod+q', 'mod+r', 'mod+l']);

/**
 * Parses `bind` arguments: a chord, then the command line it runs.
 * "mod+shift+z zoom fit" → { key: "mod+shift+z", run: "zoom fit" }. Throws on bad input.
 */
export function parseBind(args: string): KeyBinding {
  const m = /^(\S+)\s+([\s\S]+)$/.exec(args.trim());
  if (!m) throw new Error('Usage: bind <keys> <command>, e.g. bind mod+shift+z zoom fit');
  const key = normalizeChord(m[1]!);
  const last = key.split('+').at(-1)!;
  if (!last || ['mod', 'alt', 'shift'].includes(last)) throw new Error(`"${m[1]}" needs a key after the modifiers, e.g. mod+shift+z`);
  if (RESERVED.has(key)) throw new Error(`${key} is taken by the browser or the palette`);
  return { key, run: m[2]!.trim() };
}

/**
 * Your bindings come first, so they win a chord over a tool's default. A binding with an empty
 * `run` masks a default ("unbind escape"). Plain-key bindings stay off while typing, like defaults.
 */
export function withUserBindings(defaults: readonly KeyBinding[], user: readonly KeyBinding[]): KeyBinding[] {
  return [...user.map((b) => ({ ...b, key: normalizeChord(b.key) })), ...defaults];
}

/** Adds or replaces your binding for a chord. */
export function bind(user: readonly KeyBinding[], b: KeyBinding): KeyBinding[] {
  const key = normalizeChord(b.key);
  return [...user.filter((x) => normalizeChord(x.key) !== key), { key, run: b.run }];
}

/** Removes your binding for a chord; if a default uses it, masks that too. */
export function unbind(user: readonly KeyBinding[], defaults: readonly KeyBinding[], chord: string): KeyBinding[] {
  const key = normalizeChord(chord);
  const rest = user.filter((x) => normalizeChord(x.key) !== key);
  return defaults.some((d) => normalizeChord(d.key) === key) ? [...rest, { key, run: '' }] : rest;
}

/** Parses stored bindings, dropping anything malformed. */
export function parseUserBindings(raw: string | null): KeyBinding[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.filter((b): b is KeyBinding => !!b && typeof b.key === 'string' && typeof b.run === 'string').map((b) => ({ key: normalizeChord(b.key), run: b.run }));
  } catch {
    return [];
  }
}

/** "mod+shift+z → zoom fit · escape → (off)" for the `keys` command. */
export function describeBindings(user: readonly KeyBinding[], apple: boolean): string {
  if (!user.length) return 'No custom keys yet — try: bind mod+shift+z zoom fit';
  return user.map((b) => `${chordLabel(b.key, apple)} → ${b.run || '(off)'}`).join(' · ');
}
