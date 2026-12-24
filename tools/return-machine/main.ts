import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { isSecret } from '../../src/motion/room.ts';
import { startRacket } from './racket.ts';
import { startScreen } from './screen.ts';

// One page, two roles: a link with a code in its hash is a racket, anything else is the screen.
const secret = /^#racket=(.+)$/.exec(location.hash)?.[1];
if (secret && isSecret(secret)) startRacket(secret);
else startScreen();

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
