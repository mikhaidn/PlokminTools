/**
 * The Plokmin bus: one BroadcastChannel shared by every tool window on this origin.
 * It carries presence (which windows are open, which viewer was focused last), the viewer's
 * reading context (file and page), and command requests with their results. Anything that
 * must persist goes through a store, not the bus.
 *
 * The channel is injected so the routing logic can be unit-tested with a fake.
 */
import type { CommandRegistry, RunResult } from './commands.ts';

export type AppId = 'pdf-viewer' | 'notes' | 'apps';

export interface WindowRef {
  app: AppId;
  /** Random per page load: a reload just re-announces itself. */
  id: string;
}

/** What a viewer is looking at. */
export interface ReadingContext {
  file: string; // SHA-256 of the PDF
  name: string;
  page: number;
  pages: number; // page count of the file
  pane: number; // active pane number
}

export type BusMsg =
  | { t: 'hello' | 'here' | 'focus' | 'bye'; from: WindowRef; at: number }
  | { t: 'context'; from: WindowRef; ctx: ReadingContext | null }
  | { t: 'cmd'; id: string; from: WindowRef; to: string; line: string }
  | { t: 'result'; id: string; to: string; ok: boolean; message?: string };

/** The part of BroadcastChannel the bus uses. */
export interface ChannelLike {
  postMessage(msg: unknown): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  close?(): void;
}

export interface Peer {
  ref: WindowRef;
  focusedAt: number;
  context: ReadingContext | null;
}

export const BUS_NAME = 'plokmin:bus';
export const CMD_TIMEOUT_MS = 3000;

export class Bus {
  readonly peers = new Map<string, Peer>();
  private pending = new Map<string, (r: RunResult) => void>();
  private listeners = new Set<() => void>();
  private registry: CommandRegistry | null = null;
  private seq = 0;
  /** When this window last had focus (sent to newcomers so "last viewer" is right). */
  private focusedAt = 0;

  constructor(
    readonly self: WindowRef,
    private channel: ChannelLike,
    private now: () => number = Date.now,
  ) {
    channel.onmessage = (e) => this.receive(e.data as BusMsg);
    this.post({ t: 'hello', from: self, at: now() });
  }

  /** Lets other windows run this window's commands (as source 'remote'). */
  serve(registry: CommandRegistry): void {
    this.registry = registry;
  }

  /** Called when presence or a peer's context changes. Returns an unsubscribe function. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** This window got focus: it becomes the "last" one of its kind. */
  focus(): void {
    this.focusedAt = this.now();
    this.post({ t: 'focus', from: this.self, at: this.focusedAt });
  }

  /** Shares what this window is looking at (viewers). */
  setContext(ctx: ReadingContext | null): void {
    this.post({ t: 'context', from: this.self, ctx });
  }

  close(): void {
    this.post({ t: 'bye', from: this.self, at: this.now() });
    this.channel.close?.();
  }

  /** The most recently focused open window of an app (e.g. the viewer you were just reading). */
  last(app: AppId): Peer | undefined {
    let best: Peer | undefined;
    for (const p of this.peers.values()) if (p.ref.app === app && (!best || p.focusedAt > best.focusedAt)) best = p;
    return best;
  }

  /** Viewers in the order they were opened (for "@viewer2"). */
  windows(app: AppId): Peer[] {
    return [...this.peers.values()].filter((p) => p.ref.app === app);
  }

  /**
   * Runs a command line in another window and resolves with its result. `to` is a window id,
   * or an app name meaning its most recently focused window.
   */
  run(to: string, line: string, timeoutMs = CMD_TIMEOUT_MS): Promise<RunResult> {
    const target = this.peers.has(to) ? to : this.last(to as AppId)?.ref.id;
    if (!target) return Promise.resolve({ ok: false, message: to === 'pdf-viewer' ? 'No PDF viewer open' : `No ${to} window open` });
    const id = `${this.self.id}:${++this.seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, message: 'The other window didn’t answer' });
      }, timeoutMs);
      this.pending.set(id, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      this.post({ t: 'cmd', id, from: this.self, to: target, line });
    });
  }

  private post(msg: BusMsg): void {
    this.channel.postMessage(msg);
  }

  private upsert(ref: WindowRef): Peer {
    let p = this.peers.get(ref.id);
    if (!p) {
      p = { ref, focusedAt: 0, context: null };
      this.peers.set(ref.id, p);
    }
    return p;
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  private async receive(msg: BusMsg): Promise<void> {
    if (!msg || typeof msg !== 'object' || !('t' in msg)) return;
    switch (msg.t) {
      case 'hello':
        this.upsert(msg.from);
        this.post({ t: 'here', from: this.self, at: this.focusedAt });
        this.changed();
        return;
      case 'here':
      case 'focus': {
        const p = this.upsert(msg.from);
        p.focusedAt = Math.max(p.focusedAt, msg.at);
        this.changed();
        return;
      }
      case 'bye':
        this.peers.delete(msg.from.id);
        this.changed();
        return;
      case 'context':
        this.upsert(msg.from).context = msg.ctx;
        this.changed();
        return;
      case 'cmd': {
        if (msg.to !== this.self.id) return;
        this.upsert(msg.from);
        const r: RunResult = this.registry ? await this.registry.run(msg.line, { source: 'remote' }) : { ok: false, message: 'This window takes no commands' };
        this.post({ t: 'result', id: msg.id, to: msg.from.id, ok: r.ok, ...(r.message ? { message: r.message } : {}) });
        return;
      }
      case 'result': {
        if (msg.to !== this.self.id) return;
        const done = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        done?.({ ok: msg.ok, ...(msg.message ? { message: msg.message } : {}) });
        return;
      }
    }
  }
}

export const windowRef = (app: AppId): WindowRef => ({ app, id: `${app}-${Math.random().toString(36).slice(2, 10)}` });

/** Joins the real bus. Returns null where BroadcastChannel isn't available. */
export function joinBus(app: AppId): Bus | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const bus = new Bus(windowRef(app), new BroadcastChannel(BUS_NAME) as unknown as ChannelLike);
  window.addEventListener('pagehide', () => bus.close());
  window.addEventListener('focus', () => bus.focus());
  if (document.hasFocus()) bus.focus();
  return bus;
}
