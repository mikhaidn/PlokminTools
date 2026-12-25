import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { startPhonePage } from './phone-page.ts';
import { startScreen } from './screen.ts';

// One page, two roles: a link with a code in its hash is somebody's phone, anything else is the town.
const secret = /^#lamp=(.+)$/.exec(location.hash)?.[1];
if (secret && isSecret(secret)) startPhonePage(secret);
else startScreen();

registerServiceWorker();
