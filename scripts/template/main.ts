import '../../src/design/index.css';
import './style.css';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';

const root = $('#root');
// Every control runs a command line via data-cmd, so it also works from ⌘K and from notes.
root.append(h('button', { className: 'btn', type: 'button', dataset: { cmd: 'hello' } }, 'Hello'));

// ⌘K palette. A returned string shows as a toast; throw an Error for bad args.
// Pass { keymap: [{ key: 'mod+enter', run: 'hello' }] } as a second argument for shortcuts.
installPalette([{ id: 'hello', title: 'Say hello', run: () => 'Hello from __NAME__' }]);
registerServiceWorker();
