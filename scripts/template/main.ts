import '../../src/design/index.css';
import './style.css';
import { $, h } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';

const root = $('#root');
root.append(h('button', { className: 'btn', onclick: () => alert('Hello from __NAME__') }, 'Hello'));

// ⌘K palette. Add tool commands here, e.g.
// { id: 'say', title: 'Say something', args: '<text>', run: (a) => a }  // returned string shows as a toast
installPalette([]);
registerServiceWorker();
