import '../../src/design/index.css';
import './style.css';
import { $, h } from '../../src/shared/dom.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';

const root = $('#root');
root.append(h('button', { className: 'btn', onclick: () => alert('Hello from __NAME__') }, 'Hello'));

registerServiceWorker();
