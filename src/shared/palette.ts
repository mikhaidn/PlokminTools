import { toolHref, tools } from '../tools.ts';
import { CommandRegistry, parseInvocation, type Command, type RunResult } from './commands.ts';
import { h, modKey, toast } from './dom.ts';
import { applySavedTheme, setTheme } from './theme.ts';

applySavedTheme();

export interface Palette {
  registry: CommandRegistry;
  open(prefill?: string): void;
  close(): void;
  /** Run a text invocation and surface the result as a toast. */
  exec(line: string): Promise<RunResult>;
}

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
      .filter((t) => t.status !== 'planned' && !location.pathname.endsWith(`/tools/${t.slug}/`))
      .map((t): Command => ({ id: t.slug, title: `Open ${t.name}`, run: () => void location.assign(toolHref(t.slug)) })),
  ];
}

/**
 * Installs the ⌘K / Ctrl+K command palette. Pass tool-specific commands; global ones are added.
 * Typing "set-col 3" + Enter runs it directly; picking a command that needs arguments fills
 * the input so you can type them.
 */
export function installPalette(toolCommands: Command[] = []): Palette {
  const registry = new CommandRegistry().register(...toolCommands, ...globalCommands());

  const input = h('input', { className: 'input input-lg palette-input', type: 'text', placeholder: 'Type a command…  e.g. set-col 3', autocomplete: 'off', spellcheck: false, ariaLabel: 'Command' });
  const list = h('ul', { className: 'list palette-list', role: 'listbox', ariaLabel: 'Commands' });
  const status = h('div', { className: 'palette-status text-xs muted', role: 'status' });
  const dialog = h('dialog', { className: 'palette', ariaLabel: 'Command palette' }, input, list, status);
  document.body.append(dialog);

  let matches: Command[] = [];
  let active = 0;

  function render(): void {
    matches = registry.search(input.value);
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
            c.shortcut ? h('kbd', {}, c.shortcut) : '',
          ),
        ),
      ),
    );
    if (!matches.length) list.append(h('li', { className: 'palette-empty text-sm muted' }, 'No matching command'));
    list.children[active]?.scrollIntoView({ block: 'nearest' });
    status.textContent = `↑↓ choose · Enter run · Tab complete · Esc close`;
    status.classList.remove('is-error');
  }

  async function exec(line: string): Promise<RunResult> {
    const result = await registry.run(line);
    if (result.message) toast(result.message);
    return result;
  }

  async function submit(): Promise<void> {
    const { name, args } = parseInvocation(input.value);
    const exact = name ? registry.find(name) : undefined;
    const cmd = exact ?? matches[active];
    if (!cmd) return;
    if (!exact && cmd.args && !cmd.argsOptional && !args) {
      input.value = `${cmd.id} `; // picked a command that needs arguments: let the user type them
      render();
      return;
    }
    const line = exact ? input.value : `${cmd.id} ${args}`;
    const result = await registry.run(line);
    if (result.ok) {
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
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!matches.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      render();
    } else if (e.key === 'Tab' && matches[active]) {
      e.preventDefault();
      const { args } = parseInvocation(input.value);
      input.value = `${matches[active]!.id} ${args}`.trimEnd() + (args ? '' : ' ');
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

  document.querySelectorAll<HTMLElement>('[data-palette-open]').forEach((el) => {
    el.addEventListener('click', () => open());
    el.title ||= `Commands (${modKey}K)`;
  });
  document.querySelectorAll('[data-mod]').forEach((el) => (el.textContent = modKey));

  return { registry, open, close, exec };
}
