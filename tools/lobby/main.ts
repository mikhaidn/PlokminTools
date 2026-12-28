import '../../src/design/index.css';
import '../../src/camera/camera.css';
import './style.css';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { startLobby } from './screen.ts';

registerServiceWorker(startLobby());
