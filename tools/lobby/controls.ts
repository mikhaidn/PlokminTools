/** What a host chooses with, on their phone and on the big screen alike. `cmd` is the command that a button runs there. */
import { h } from '../../src/shared/dom.ts';
import { COLOURS } from './colours.ts';
import { playerNumber, type Person, type Room } from './room.ts';
import { winsText, type Setting } from './text.ts';

/** Only when `key` changes, so that a button keeps its focus, and isn't gone in the middle of a click. */
function redraw(into: HTMLElement, key: string, children: () => HTMLElement[]): void {
  if (into.dataset.shown === key) return;
  into.dataset.shown = key;
  const focused = (into.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.cmd) || null;
  into.replaceChildren(...children());
  if (focused) into.querySelector<HTMLElement>(`[data-cmd="${focused}"]`)?.focus();
}

/** What the host can choose, with a button for every choice. */
export function drawOptions(into: HTMLElement, found: readonly Setting[] | null, cmd: (setting: Setting, value: string) => string): void {
  into.hidden = !found?.length;
  redraw(into, JSON.stringify(found?.map((o) => [o.of, o.option.id, o.value]) ?? null), () =>
    (found ?? []).map((setting) => {
      const { option, value } = setting;
      return h('div', { className: 'option', role: 'group', ariaLabel: option.name }, h('span', {}, option.name), h('div', { className: 'values' }, ...option.values.map((v) => h('button', { type: 'button', ariaPressed: String(v.value === value), dataset: { cmd: cmd(setting, v.value) } }, v.name))));
    }),
  );
}

/** Everybody in `people`, with buttons to hand over the host's role and to take somebody out. `me` is on their own phone, and `may` is whether they are the host. */
export function drawPeople(into: HTMLElement, r: Room, people: readonly Person[], { me = null, may, cmd }: { me?: number | null; may: boolean; cmd(does: 'host' | 'remove', p: Person): string }): void {
  redraw(into, JSON.stringify([people.map((p) => [p, playerNumber(r, p.n)]), r.host, may]), () =>
    people.map((p) =>
      h(
        'li',
        { className: p.here ? '' : 'is-away' },
        h('span', { className: 'dot', style: `background: ${COLOURS[p.n]}` }),
        h('span', { className: 'who-text' }, h('strong', {}, p.name), h('span', {}, [p.n === me ? 'You' : '', p.out ? 'Sitting out' : `Player ${playerNumber(r, p.n)}`, p.keys ? 'Keyboard' : p.pad ? 'Gamepad' : '', p.com ? 'Computer' : '', p.n === r.host ? 'Host' : '', p.here ? '' : 'Away', winsText(p.wins)].filter(Boolean).join(', '))),
        ...(may && p.n !== me
          ? [
              h('button', { type: 'button', className: 'line-button', disabled: !p.here || !!p.com || p.n === r.host, dataset: { cmd: cmd('host', p) }, ariaLabel: `Make ${p.name} the host` }, 'Make host'),
              h('button', { type: 'button', className: 'line-button', dataset: { cmd: cmd('remove', p) }, ariaLabel: `Remove ${p.name}` }, 'Remove'),
            ]
          : []),
      ),
    ),
  );
}
