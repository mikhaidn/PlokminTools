import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { lobbyScreen } from '../../src/motion/lobby.ts';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { styled } from '../../src/shared/styled.ts';
import { startPhone } from './phone.ts';
import { startCrew } from './screen.ts';
import { startSolo } from './solo.ts';

// One page, three roles: a phone that steers an engine on the big screen (the link has a code in its hash), that screen, and somebody on their own.
const secret = /^#engine=(.+)$/.exec(location.hash)?.[1];
void styled().then(() => (secret && isSecret(secret) ? startPhone(secret) : lobbyScreen() ? startCrew() : startSolo()));

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
