import '../../src/design/index.css';
import '../../src/motion/motion.css';
import './style.css';
import { lobbyScreen } from '../../src/motion/lobby.ts';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { styled } from '../../src/shared/styled.ts';
import { startPhoneClimb } from './phone-page.ts';
import { startRaceScreen } from './race-screen.ts';
import { startSolo } from './solo.ts';

// One page, three roles: a phone in a race (the link has a code in its hash), the big screen of one, and somebody on their own.
const secret = /^#hammer=(.+)$/.exec(location.hash)?.[1];
void styled().then(() => (secret && isSecret(secret) ? startPhoneClimb(secret) : lobbyScreen() ? startRaceScreen() : startSolo()));

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
registerServiceWorker();
