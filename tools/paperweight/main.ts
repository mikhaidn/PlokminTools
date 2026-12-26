import '../../src/design/index.css';
import '../../src/motion/motion.css';
import '../../src/drawing/drawing.css';
import './style.css';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { styled } from '../../src/shared/styled.ts';
import { startPhone } from './phone.ts';
import { startScreen } from './screen.ts';

// One page, two roles: a link with a code in its hash is a player's phone, anything else is the screen.
const secret = /^#draw=(.+)$/.exec(location.hash)?.[1];
void styled().then(() => (secret && isSecret(secret) ? startPhone(secret) : startScreen()));

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
