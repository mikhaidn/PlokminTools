import '../../src/design/index.css';
import './style.css';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { startLobby } from './screen.ts';

startLobby();
registerServiceWorker();
