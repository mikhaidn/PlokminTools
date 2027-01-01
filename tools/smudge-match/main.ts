import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { lobbyScreen } from '../../src/motion/lobby.ts';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { styled } from '../../src/shared/styled.ts';
import { startPhone } from './phone.ts';
import { startScreen } from './screen.ts';
import { startSolo } from './solo.ts';

// One page, three roles: a phone in the Game Lobby (the link has a code in its hash), the big screen there, and everything that is played on one screen.
const secret = /^#thumb=(.+)$/.exec(location.hash)?.[1];
void styled().then(() => (secret && isSecret(secret) ? startPhone(secret) : lobbyScreen() ? startScreen() : startSolo()));

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
