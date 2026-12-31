import { toolHref, tools } from '../tools.ts';
import { CommandRegistry, parseInvocation, withTarget, type Command, type CommandContext, type CommandSource, type RunResult } from './commands.ts';
import { h, modKey, toast } from './dom.ts';
import { bind, chordLabel, chordOf, chordsFor, describeBindings, matchKey, normalizeChord, parseBind, parseUserBindings, unbind, withUserBindings, type KeyBinding } from './keymap.ts';
import { parseHistory, remember, step } from './line-history.ts';
import { applySavedTheme, setTheme } from './theme.ts';

applySavedTheme();

export interface Palette {
  registry: CommandRegistry;
  open(prefill?: string): void;
  close(): void;
  /** Run a text invocation and surface the result as a toast. */
  exec(line: string, ctx?: CommandContext): Promise<RunResult>;
}

export interface PaletteOptions {
  /** Keyboard shortcuts; also shown as hints in the palette. */
  keymap?: KeyBinding[];
  /** Decides a keymap binding's `when` condition. */
  when?: (cond: string) => boolean;
  /** Context for a command run from an element (button, select, form) or a key (el = focus). */
  contextFor?: (el: Element | null, source: CommandSource) => CommandContext;
  /** One line saying what a palette command would act on, e.g. "→ pane 2 · book.pdf · p. 5". */
  describeContext?: (ctx: CommandContext) => string;
}

const HISTORY_KEY = 'plokmin:palette-history';
/** Your key bindings, shared by every page; each applies where its command exists. */
const KEYS_KEY = 'plokmin:keys';

const apple = modKey === '⌘';
const typingIn = (el: Element | null) => !!el?.closest('input, select, textarea, [contenteditable]');

const base = import.meta.env.BASE_URL;

/** Commands available on every page: navigation and theme. */
function globalCommands(): Command[] {
  return [
    { id: 'home', title: 'Go to all tools', aliases: ['tools'], run: () => void location.assign(base) },
    { id: 'design', title: 'Open the design system page', run: () => void location.assign(`${base}design/`) },
    {
      id: 'theme',
      title: 'Set theme',
      args: '<light | dark | auto>',
      run: (a) => {
        const t = a.toLowerCase();
        if (t !== 'light' && t !== 'dark' && t !== 'auto') throw new Error('Theme is light, dark or auto');
        setTheme(t);
        return `Theme: ${t}`;
      },
    },
    ...tools
      .filter((t) => t.status !== 'planned' && !t.retired && !location.pathname.endsWith(`/tools/${t.slug}/`))
      .map((t): Command => ({ id: t.slug, title: `Open ${t.name}`, run: () => void location.assign(toolHref(t.slug)) })),
  ];
}

/**
 * Installs the ⌘K / Ctrl+K command palette. Pass tool-specific commands; global ones are added.
 * Typing "set-col 3" + Enter runs it directly; picking a command that needs arguments fills
 * the input so you can type them.
 */
/**
 * `open` on pages that don't have their own: pick PDFs here and hand them to the PDF Viewer.
 * The file input must be clicked inside the user's gesture, so it can't wait for navigation.
 */
function openPdfCommand(): Command {
  return {
    id: 'open',
    title: 'Open a PDF in the PDF Viewer',
    gesture: true,
    run: () => {
      const input = h('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true });
      input.addEventListener('change', async () => {
        const { handOff } = await import('../../tools/pdf-viewer/handoff.ts');
        const url = await handOff([...(input.files ?? [])], toolHref('pdf-viewer'));
        if (url) location.assign(url);
        else toast('That isn’t a PDF');
      });
      input.click();
    },
  };
}

export function installPalette(toolCommands: Command[] = [], opts: PaletteOptions = {}): Palette {
  const ownOpen = toolCommands.some((c) => c.id === 'open' || c.aliases?.includes('open'));
  // ⌘O opens a PDF everywhere: a tool's own `open`, or the hand-off to the viewer.
  const defaults: KeyBinding[] = [...(opts.keymap ?? []), { key: 'mod+o', run: 'open', global: true }];
  let userKeys = parseUserBindings(localStorage.getItem(KEYS_KEY));
  let keymap = withUserBindings(defaults, userKeys);
  const saveKeys = (next: KeyBinding[]) => {
    userKeys = next;
    keymap = withUserBindings(defaults, userKeys);
    localStorage.setItem(KEYS_KEY, JSON.stringify(userKeys));
  };
  const keyCommands: Command[] = [
    {
      id: 'bind',
      title: 'Bind keys to a command (yours win over defaults)',
      aliases: ['map'],
      args: '<keys> <command>, e.g. mod+shift+z zoom fit',
      run: (a) => {
        const b = parseBind(a);
        const { name } = parseInvocation(b.run);
        if (!registry.find(name)) throw new Error(`Unknown command "${name}"`);
        saveKeys(bind(userKeys, b));
        return `${chordLabel(b.key, apple)} → ${b.run}`;
      },
    },
    {
      id: 'unbind',
      title: 'Remove a key binding (or turn off a default one)',
      aliases: ['unmap'],
      args: '<keys>',
      run: (a) => {
        const key = normalizeChord(a);
        if (!userKeys.some((b) => b.key === key) && !defaults.some((b) => normalizeChord(b.key) === key)) throw new Error(`Nothing is bound to ${a}`);
        saveKeys(unbind(userKeys, defaults, key));
        return `${chordLabel(key, apple)} unbound`;
      },
    },
    { id: 'keys', title: 'List your key bindings', aliases: ['bindings'], run: () => describeBindings(userKeys, apple) },
    {
      id: 'reset-keys',
      title: 'Forget all your key bindings',
      run: () => {
        saveKeys([]);
        return 'Key bindings reset to defaults';
      },
    },
  ];
  // A tool can override a global command by registering the same name (e.g. the viewer's `notes`).
  const taken = new Set(toolCommands.flatMap((c) => [c.id, ...(c.aliases ?? [])]));
  const globals = globalCommands().filter((c) => !taken.has(c.id));
  const registry = new CommandRegistry().register(...toolCommands, ...globals, ...keyCommands, ...(ownOpen ? [] : [openPdfCommand()]));
  const ctxFor = (el: Element | null, source: CommandSource): CommandContext => opts.contextFor?.(el, source) ?? { source };

  const input = h('input', { className: 'input input-lg palette-input', type: 'text', placeholder: 'Type a command…  e.g. set-col 3', autocomplete: 'off', spellcheck: false, ariaLabel: 'Command' });
  const list = h('ul', { className: 'list palette-list', role: 'listbox', ariaLabel: 'Commands' });
  const status = h('div', { className: 'palette-status text-xs muted', role: 'status' });
  const dialog = h('dialog', { className: 'palette', ariaLabel: 'Command palette' }, input, list, status);
  document.body.append(dialog);

  let matches: Command[] = [];
  let active = 0;
  let history = parseHistory(localStorage.getItem(HISTORY_KEY));
  let historyIndex = -1;

  /** The palette's context for what's typed so far: "@2 …" targets pane 2. */
  function typedContext(): { ctx: CommandContext; error?: string } {
    const base = ctxFor(null, 'palette');
    try {
      return { ctx: withTarget(base, parseInvocation(input.value).target) };
    } catch (err) {
      return { ctx: base, error: (err as Error).message };
    }
  }
  const prefix = () => {
    const { target } = parseInvocation(input.value);
    return target === undefined ? '' : `@${target} `;
  };

  /** Every chord that runs this command, e.g. ⌘A and Esc for `select`; hover shows the line. */
  function keyHints(c: Command): HTMLElement[] {
    const chords = chordsFor(keymap, c.id).map((b) => h('kbd', { title: b.run }, chordLabel(b.key, apple)));
    if (c.shortcut && !chords.length) chords.push(h('kbd', {}, c.shortcut));
    return chords.length ? [h('span', { className: 'row palette-keys' }, ...chords.slice(0, 3))] : [];
  }

  function render(): void {
    const { ctx, error } = typedContext();
    matches = registry.search(input.value, ctx);
    active = Math.min(active, Math.max(0, matches.length - 1));
    list.replaceChildren(
      ...matches.map((c, i) =>
        h(
          'li',
          { className: 'list-item', role: 'option', ariaSelected: String(i === active), dataset: { id: c.id } },
          h(
            'div',
            { className: 'list-link palette-item' },
            h('span', { className: 'list-body' }, h('span', { className: 'list-title' }, c.title), h('span', { className: 'list-desc' }, [c.id, c.args].filter(Boolean).join(' '))),
            ...keyHints(c),
          ),
        ),
      ),
    );
    if (!matches.length) list.append(h('li', { className: 'palette-empty text-sm muted' }, 'No matching command'));
    list.children[active]?.scrollIntoView({ block: 'nearest' });
    const where = error ?? opts.describeContext?.(ctx);
    status.textContent = [where, `↑↓ choose · Enter run · Tab complete${history.length ? ' · ↑ on empty: history' : ''} · Esc close`].filter(Boolean).join('  ·  ');
    status.classList.toggle('is-error', !!error);
  }

  async function exec(line: string, ctx: CommandContext = { source: 'palette' }): Promise<RunResult> {
    const result = await registry.run(line, ctx);
    if (result.message) toast(result.message);
    return result;
  }

  async function submit(): Promise<void> {
    const { name, args } = parseInvocation(input.value);
    const exact = name ? registry.find(name) : undefined;
    const cmd = exact ?? matches[active];
    if (!cmd) return;
    if (!exact && cmd.args && !cmd.argsOptional && !args) {
      input.value = `${prefix()}${cmd.id} `; // picked a command that needs arguments: let the user type them
      render();
      return;
    }
    const line = exact ? input.value.trim() : `${prefix()}${cmd.id} ${args}`.trim();
    const result = await registry.run(line, ctxFor(null, 'palette'));
    if (result.ok) {
      history = remember(history, line);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      close();
      if (result.message) toast(result.message);
    } else {
      status.textContent = result.message ?? 'Failed';
      status.classList.add('is-error');
    }
  }

  function open(prefill = ''): void {
    input.value = prefill;
    active = 0;
    historyIndex = -1;
    render();
    if (!dialog.open) dialog.showModal();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  function close(): void {
    if (dialog.open) dialog.close();
  }

  input.addEventListener('input', () => {
    active = 0;
    historyIndex = -1;
    render();
  });
  input.addEventListener('keydown', (e) => {
    // Shell-style history: ↑ on an empty input (or while browsing) recalls earlier lines.
    const browsing = historyIndex >= 0 || (input.value === '' && e.key === 'ArrowUp');
    if (browsing && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && history.length) {
      e.preventDefault();
      const next = step(history, historyIndex, e.key === 'ArrowUp' ? 1 : -1);
      historyIndex = next.index;
      input.value = next.line;
      active = 0;
      render();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!matches.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      render();
    } else if (e.key === 'Tab' && matches[active]) {
      e.preventDefault();
      const { args } = parseInvocation(input.value);
      input.value = `${prefix()}${matches[active]!.id} ${args}`.trimEnd() + (args ? '' : ' ');
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
    }
  });
  list.addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('li[data-id]');
    if (!li) return;
    active = matches.findIndex((c) => c.id === li.dataset.id);
    void submit();
  });
  dialog.addEventListener('click', (e) => e.target === dialog && close()); // backdrop click

  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if ((mod && e.key.toLowerCase() === 'k') || (mod && e.shiftKey && e.key.toLowerCase() === 'p')) {
      e.preventDefault();
      if (dialog.open) close();
      else open();
    }
  });

  // Keymap: shortcuts run command lines, like everything else.
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || dialog.open) return;
    const target = e.target as Element | null;
    const binding = matchKey(keymap, chordOf(e), { when: opts.when, typing: typingIn(target) });
    if (!binding || !registry.find(parseInvocation(binding.run).name)) return; // not a command on this page
    e.preventDefault();
    void exec(binding.run, ctxFor(target, 'key'));
  });

  // Controls carry data-cmd: buttons run it, selects append their value, forms their input.
  document.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-cmd]');
    if (!el || el.closest('dialog') || el instanceof HTMLSelectElement || el instanceof HTMLFormElement) return;
    if ((el as HTMLButtonElement).disabled) return;
    e.preventDefault();
    void exec(el.dataset.cmd!, ctxFor(el, 'button'));
  });
  document.addEventListener('change', (e) => {
    const el = e.target as HTMLSelectElement;
    if (el instanceof HTMLSelectElement && el.dataset.cmd) void exec(`${el.dataset.cmd} ${el.value}`, ctxFor(el, 'button'));
  });
  document.addEventListener('submit', async (e) => {
    const form = e.target as HTMLFormElement;
    if (!form.dataset.cmd) return;
    e.preventDefault();
    const input = form.querySelector('input');
    const result = await exec(`${form.dataset.cmd} ${input?.value ?? ''}`.trim(), ctxFor(form, 'button'));
    if (result.ok && input) input.value = '';
  });

  document.querySelectorAll<HTMLElement>('[data-palette-open]').forEach((el) => {
    el.addEventListener('click', () => open());
    el.title ||= `Commands (${modKey}K)`;
  });
  document.querySelectorAll('[data-mod]').forEach((el) => (el.textContent = modKey));

  return { registry, open, close, exec };
}
