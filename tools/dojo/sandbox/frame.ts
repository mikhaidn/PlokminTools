/**
 * The sealed box, seen from the page. The player's code runs in a worker, inside a frame with
 * an origin of its own: it can't reach this site's storage, the page, or the network. If it
 * never gives control back, the worker is stopped and the page doesn't notice.
 */
import type { Result } from './kit.ts';
import runner from './worker.ts?bundle';
import type { FromWorker, Job } from './worker.ts';
import { ENV_NAMES } from './world.ts';

export type Outcome =
  | { kind: 'results'; results: Result[] }
  /** The code can't even be read. */
  | { kind: 'broken'; message: string; line?: number }
  /** It stopped answering. */
  | { kind: 'hung'; during?: string }
  | { kind: 'cancelled' };

type FromFrame = FromWorker | { type: 'ready' } | { type: 'broken'; message: string; line: number } | { type: 'refused' };

/** Without a word for this long, the code is stuck in a loop. */
const SILENCE = 6000;
/** A worker that starts at all says so well within this time, before it touches the player's code. */
const START = 3000;

const PAGE = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:">
<script>
  let worker;
  const say = (msg) => parent.postMessage(msg, '*');
  addEventListener('message', (e) => {
    if (e.source !== parent) return;
    if (worker) worker.terminate();
    worker = undefined;
    if (!e.data.source) return;
    try {
      worker = new Worker(URL.createObjectURL(new Blob([e.data.source], { type: 'text/javascript' })));
    } catch (err) {
      return say({ type: 'refused' });
    }
    worker.onmessage = (m) => say(m.data);
    worker.onerror = (err) => {
      err.preventDefault();
      say(err.message ? { type: 'broken', message: err.message, line: err.lineno } : { type: 'refused' });
    };
    worker.postMessage(e.data.job);
  });
  say({ type: 'ready' });
<\/script>`;

/** One file: the player's code first, then the runner. The code starts on line 2. */
export function assemble(code: string, needs: string[]): string {
  const give = needs.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  return `self.player = ({ ${ENV_NAMES.join(', ')} }) => (() => { "use strict";\n${code}\n; return { ${give} }; })();\n${runner}`;
}

export class Sandbox {
  private frame?: { el: HTMLIFrameElement; ready: Promise<boolean> };
  /** This browser doesn't allow workers in a sealed frame, so a plain worker has to do. */
  private unframed = false;
  private stopCurrent?: () => void;

  /** Builds the frame ahead of time, so the first run starts at once. */
  warmUp(): Promise<boolean> {
    if (this.frame) return this.frame.ready;
    const el = document.createElement('iframe');
    el.setAttribute('sandbox', 'allow-scripts');
    el.hidden = true;
    el.title = 'Sealed box for challenge code';
    el.srcdoc = PAGE;
    const ready = new Promise<boolean>((done) => {
      const heard = (e: MessageEvent<FromFrame>) => {
        if (e.source !== el.contentWindow || e.data.type !== 'ready') return;
        removeEventListener('message', heard);
        done(true);
      };
      addEventListener('message', heard);
      setTimeout(() => done(false), 4000);
    });
    this.frame = { el, ready };
    document.body.append(el);
    return ready;
  }

  async run(id: string, code: string, needs: string[], progress: (check: string, n: number, of: number) => void): Promise<Outcome> {
    this.stopCurrent?.();
    const source = assemble(code, needs);
    const lines = code.split('\n').length;
    this.unframed ||= !(await this.warmUp());
    const outcome = this.unframed ? 'refused' : await this.inFrame(source, { id, lines }, progress);
    this.unframed ||= outcome === 'refused';
    const final = outcome === 'refused' ? await this.inWorker(source, { id, lines }, progress) : outcome;
    if (final.kind !== 'broken') return final;
    const line = final.line === undefined ? undefined : final.line - 1;
    return { ...final, message: final.message.replace(/^Uncaught /, ''), line: line && line <= lines ? line : undefined };
  }

  private inFrame(source: string, job: Job, progress: (check: string, n: number, of: number) => void): Promise<Outcome | 'refused'> {
    const inside = this.frame!.el.contentWindow!;
    return this.listen<'refused'>(
      'refused',
      (hear) => {
        const onMessage = (e: MessageEvent<FromFrame>) => {
          if (e.source === inside) hear(e.data);
        };
        addEventListener('message', onMessage);
        inside.postMessage({ source, job }, '*');
        return () => {
          removeEventListener('message', onMessage);
          inside.postMessage({}, '*');
        };
      },
      progress,
    );
  }

  private async inWorker(source: string, job: Job, progress: (check: string, n: number, of: number) => void): Promise<Outcome> {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const outcome = await this.listen<Outcome>({ kind: 'hung' }, (hear) => {
      const worker = new Worker(url);
      worker.onmessage = (e: MessageEvent<FromWorker>) => hear(e.data);
      worker.onerror = (e) => {
        e.preventDefault();
        hear({ type: 'broken', message: e.message, line: e.lineno });
      };
      worker.postMessage(job);
      return () => worker.terminate();
    }, progress);
    URL.revokeObjectURL(url);
    return outcome;
  }

  /** Listens until the run is over, or until it has been silent for too long. `mute` is the outcome when it never started. */
  private listen<Mute>(mute: Mute, start: (hear: (msg: FromFrame) => void) => () => void, progress: (check: string, n: number, of: number) => void): Promise<Outcome | Mute> {
    return new Promise((resolve) => {
      let during: string | undefined;
      let watch: ReturnType<typeof setTimeout>;
      let stop = () => {};
      const finish = (outcome: Outcome | Mute) => {
        clearTimeout(watch);
        this.stopCurrent = undefined;
        stop();
        resolve(outcome);
      };
      const alive = () => {
        clearTimeout(watch);
        watch = setTimeout(() => finish({ kind: 'hung', during }), SILENCE);
      };
      watch = setTimeout(() => finish(mute), START);
      this.stopCurrent = () => finish({ kind: 'cancelled' });
      stop = start((msg) => {
        alive();
        if (msg.type === 'progress') progress((during = msg.check), msg.n, msg.of);
        else if (msg.type === 'done') finish({ kind: 'results', results: msg.results });
        else if (msg.type === 'broken') finish({ kind: 'broken', message: msg.message, line: msg.line });
        else if (msg.type === 'refused') finish(mute);
      });
    });
  }
}
