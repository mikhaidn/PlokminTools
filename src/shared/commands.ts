/**
 * Command registry shared by every tool. Commands are plain text invocations like
 * `set-col 3` or `pop 2-5`, so the same commands work from the ⌘K palette, a notes
 * buffer (⌘↵ on a line), or tests. Pure: no DOM.
 */
/** Where a command line came from. Remote and link callers can't trigger gesture-only actions. */
export type CommandSource = 'palette' | 'button' | 'key' | 'notes' | 'link' | 'remote' | 'test';

/**
 * What a command acts on. Passed in rather than read from globals, so the same command
 * works from the palette, a notes line, another window, or a unit test.
 */
export interface CommandContext {
  source: CommandSource;
  /** Target pane (1-based, in on-screen order). Absent = the active pane. */
  pane?: number;
}

export const defaultContext: CommandContext = { source: 'palette' };

export interface Command {
  /** What you type: kebab-case, e.g. "set-col". */
  id: string;
  /** Human label shown in the palette. */
  title: string;
  aliases?: string[];
  /** Usage hint for arguments, e.g. "<n | auto>". Presence means "expects arguments". */
  args?: string;
  /** Optional arg — the command also runs with none. */
  argsOptional?: boolean;
  /** Display-only shortcut hint, e.g. "⌘O". */
  shortcut?: string;
  /** Hide (and refuse to run) when false, e.g. "needs an open document". */
  enabled?: (ctx: CommandContext) => boolean;
  /** Needs a user gesture (file picker, window.open): refused from remote and link callers. */
  gesture?: boolean;
  run(args: string, ctx: CommandContext): void | string | Promise<void | string>;
}

const noGesture: ReadonlySet<CommandSource> = new Set(['remote', 'link']);

export interface RunResult {
  ok: boolean;
  /** Error text, or an optional confirmation returned by the command. */
  message?: string;
}

/** Splits "  > set-col   3 " into { name: "set-col", args: "3" }. Leading ">" or ":" is allowed. */
export function parseInvocation(line: string): { name: string; args: string } {
  const trimmed = line.trim().replace(/^[>:]\s*/, '');
  const m = /^(\S+)\s*([\s\S]*)$/.exec(trimmed);
  return m ? { name: m[1]!.toLowerCase(), args: m[2]!.trim() } : { name: '', args: '' };
}

export class CommandRegistry {
  private commands: Command[] = [];

  register(...cmds: Command[]): this {
    for (const c of cmds) {
      const clash = [c.id, ...(c.aliases ?? [])].find((n) => this.find(n));
      if (clash) throw new Error(`Command name "${clash}" is already registered`);
      this.commands.push(c);
    }
    return this;
  }

  all(ctx: CommandContext = defaultContext): Command[] {
    return this.commands.filter((c) => c.enabled?.(ctx) ?? true);
  }

  find(name: string): Command | undefined {
    const n = name.toLowerCase();
    return this.commands.find((c) => c.id === n || c.aliases?.includes(n));
  }

  /**
   * Ranks enabled commands for palette input. Only the first word is matched; the rest is
   * treated as arguments. Exact id/alias > prefix > word-prefix in title > substring.
   */
  search(input: string, ctx: CommandContext = defaultContext): Command[] {
    const { name } = parseInvocation(input);
    const list = this.all(ctx);
    if (!name) return list;
    const scored: { c: Command; score: number; i: number }[] = [];
    list.forEach((c, i) => {
      const names = [c.id, ...(c.aliases ?? [])];
      const title = c.title.toLowerCase();
      let score = 0;
      if (names.includes(name)) score = 100;
      else if (names.some((n) => n.startsWith(name))) score = 50;
      else if (title.split(/\W+/).some((w) => w.startsWith(name))) score = 20;
      else if (names.some((n) => n.includes(name)) || title.includes(name)) score = 10;
      if (score) scored.push({ c, score, i });
    });
    return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((s) => s.c);
  }

  /** Runs a text invocation. Never throws: failures come back as { ok: false, message }. */
  async run(line: string, ctx: CommandContext = defaultContext): Promise<RunResult> {
    const { name, args } = parseInvocation(line);
    if (!name) return { ok: false, message: 'Empty command' };
    const cmd = this.find(name);
    if (!cmd) return { ok: false, message: `Unknown command "${name}"` };
    if (cmd.gesture && noGesture.has(ctx.source)) return { ok: false, message: `"${cmd.id}" needs a click or key press in its own window` };
    if (cmd.enabled && !cmd.enabled(ctx)) return { ok: false, message: `"${cmd.id}" isn't available right now` };
    if (cmd.args && !cmd.argsOptional && !args) return { ok: false, message: `Usage: ${cmd.id} ${cmd.args}` };
    try {
      const message = await cmd.run(args, ctx);
      return { ok: true, message: message || undefined };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }
}
