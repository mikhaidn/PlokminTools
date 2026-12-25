/**
 * The Parlor's own FreeCell page, in a frame. It is another site of the same owner at the same
 * address, so the two pages call each other directly: its site/js/shared.js says how.
 */
import { h } from '../../src/shared/dom.ts';
import type { Game, Hold } from './sync.ts';

const PARLOR = '/TheParlor/';

/** The table in the frame. */
export interface Table {
  now(): Game;
  /** Shows a game from another screen. False if the rules don't allow it. */
  follow(game: Game): boolean;
  point(holds: Hold[]): void;
  /** How loud its sounds are here, 0 to 1, whatever the player's own settings say. An installed Parlor may be too old to have it. */
  loudness?(to: number): void;
}

export interface Around {
  /** The screen everybody looks at. */
  big: boolean;
  /** The game so far, or null for a new one. */
  start: Game | null;
  ready(table: Table): void;
  /** Somebody at this screen moved, undid, restarted or dealt. */
  changed(game: Game): void;
  /** Cards picked up at this screen, or none. */
  held(cards: string[]): void;
  /** Solved. True says that this page celebrates it. */
  won(): boolean;
}

declare global {
  interface Window {
    parlorTable?: Around;
  }
}

/** How long the page may take to start up once it has loaded, and to load at all. */
const QUIET_MS = 6000;
const LOAD_MS = 20_000;

export function openParlor(into: HTMLElement, around: Around, failed: () => void): void {
  let answered = false;
  window.parlorTable = {
    ...around,
    ready: (table) => {
      answered = true;
      around.ready(table);
    },
  };
  const frame = h('iframe', { title: 'FreeCell', allow: 'clipboard-write', src: `${PARLOR}freecell/` });
  let renewed = false;
  const check = async () => {
    if (answered) return;
    if (renewed) return failed();
    // Whoever has The Parlor installed gets its pages from there, and an old one doesn't know about sharing.
    renewed = true;
    await renew().catch(() => undefined);
    timer = setTimeout(check, LOAD_MS);
    frame.contentWindow?.location.reload();
  };
  let timer = setTimeout(check, LOAD_MS);
  frame.addEventListener('load', () => {
    clearTimeout(timer);
    timer = setTimeout(check, QUIET_MS);
  });
  into.replaceChildren(frame);
}

/** Lets a newer version of the installed Parlor take over now. It usually waits until its game is over. */
async function renew(): Promise<void> {
  const app = await navigator.serviceWorker?.getRegistration(PARLOR);
  if (!app) return;
  await app.update();
  const worker = app.installing ?? app.waiting;
  if (!worker) return;
  await new Promise<void>((done) => {
    const next = () => {
      if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' });
      if (worker.state === 'activated' || worker.state === 'redundant') done();
    };
    worker.addEventListener('statechange', next);
    next();
    setTimeout(done, LOAD_MS);
  });
}
