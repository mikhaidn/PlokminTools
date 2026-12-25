import '../../src/design/index.css';
import '../../src/motion/motion.css';
import '../../src/parlor/parlor.css';
import '../../src/parlor/phone.css';
import './style.css';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { startPhoneHand } from './phone-page.ts';
import { startScreen } from './screen.ts';

// One page, two roles: a link with a code in its hash is a hand of cards, anything else is the table.
const secret = /^#hand=(.+)$/.exec(location.hash)?.[1];
if (secret && isSecret(secret)) startPhoneHand(secret);
else startScreen();

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
