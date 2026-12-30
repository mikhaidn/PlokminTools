import '../../src/design/index.css';
import '../../src/camera/camera.css';
import '../../src/camera/eye-phone.css';
import './style.css';
import { startEyePhone } from '../../src/camera/eye-phone.ts';
import { isSecret } from '../../src/motion/room.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { startRoom } from './screen.ts';

// One page, two roles: a link with a code in its hash is a phone that becomes the camera, anything else is the room.
const secret = /^#camera=(.+)$/.exec(location.hash)?.[1];
if (secret && isSecret(secret)) {
  startEyePhone(secret);
  registerServiceWorker();
} else registerServiceWorker(startRoom());

// Scanning a new code while the page is open only changes the hash.
window.addEventListener('hashchange', () => location.reload());
