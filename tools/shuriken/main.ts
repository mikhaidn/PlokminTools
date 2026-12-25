import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { startScreen } from './screen.ts';
import { startThrower } from './thrower.ts';

// One page, two roles: a link with a code in its hash is a star, anything else is the screen.
const secret = /^#star=(.+)$/.exec(location.hash)?.[1];
if (secret && isSecret(secret)) startThrower(secret);
else startScreen();

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
