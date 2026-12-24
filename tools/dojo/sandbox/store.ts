/**
 * A tiny database for the challenges. Rows live in tables under a key. It behaves like an
 * ordinary SQL database where it matters here: a transaction happens completely or not at all,
 * writing or locking a row makes others wait for it, and a deadlock ends one of the two.
 */
import { show, type Process, type World } from './world.ts';

export type Row = Record<string, unknown>;

export class DbError extends Error {
  constructor(
    readonly code: 'taken' | 'deadlock' | 'finished',
    message: string,
  ) {
    super(message);
    this.name = 'DbError';
  }
}

interface Tx {
  who: string;
  writes: Map<string, Row | undefined>;
  held: Set<string>;
  waitsFor?: Tx;
  waitsOn?: string;
  open: boolean;
}

interface Waiter {
  tx: Tx;
  go: () => void;
}

/** What challenge code gets as `db`, or as `t` inside a transaction. */
export interface Rows {
  get(table: string, key: string): Promise<Row | undefined>;
  put(table: string, key: string, row: Row): Promise<void>;
  add(table: string, key: string, row: Row): Promise<void>;
  del(table: string, key: string): Promise<void>;
  list(table: string): Promise<[string, Row][]>;
}
export interface TxRows extends Rows {
  lock(table: string, key: string): Promise<Row | undefined>;
}
export interface Db extends Rows {
  tx<T>(work: (t: TxRows) => Promise<T> | T): Promise<T>;
}

const copy = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
const id = (table: string, key: unknown) => `${table}/${String(key)}`;

export class Store {
  /** Committed rows by "table/key". */
  private rows = new Map<string, Row>();
  private locks = new Map<string, { holder: Tx; waiting: Waiter[] }>();
  /** Every row ever written, in the order it was committed. */
  readonly history: { key: string; row: Row | undefined }[] = [];
  /** Transactions that are open right now. */
  readonly open = new Set<Tx>();
  deadlocks = 0;

  constructor(readonly world: World) {
    world.explain.push(() => {
      const w = [...this.open].find((tx) => tx.waitsOn && tx.waitsFor);
      return w ? `${w.who} is waiting for ${w.waitsOn}, which ${w.waitsFor!.who === w.who ? 'its own open transaction' : w.waitsFor!.who} has locked.` : '';
    });
  }

  // ---------- For the checker: look and prepare without waiting ----------

  peek(table: string, key: string): any {
    return copy(this.rows.get(id(table, key)));
  }
  all(table: string): [string, any][] {
    const start = `${table}/`;
    return [...this.rows].filter(([k]) => k.startsWith(start)).map(([k, v]) => [k.slice(start.length), copy(v)] as [string, any]);
  }
  /** Every committed row, whatever its table. */
  everything(): [string, any][] {
    return [...this.rows].map(([k, v]) => [k, copy(v)]);
  }
  set(table: string, key: string, row: Row): void {
    this.rows.set(id(table, key), copy(row));
  }

  // ---------- Locks ----------

  private take(tx: Tx, key: string, go: () => void, fail: (e: DbError) => void): void {
    const lock = this.locks.get(key);
    if (!lock) this.locks.set(key, { holder: tx, waiting: [] });
    if (!lock || lock.holder === tx) {
      tx.held.add(key);
      return go();
    }
    for (let other: Tx | undefined = lock.holder; other; other = other.waitsFor) {
      if (other !== tx) continue;
      this.deadlocks++;
      return fail(new DbError('deadlock', `deadlock: ${tx.who} and ${lock.holder.who} each hold a row the other one needs`));
    }
    this.world.note(tx.who, `waits for ${key}, which ${lock.holder.who} has locked`);
    tx.waitsFor = lock.holder;
    tx.waitsOn = key;
    lock.waiting.push({ tx, go });
  }

  private finish(tx: Tx): void {
    tx.open = false;
    this.open.delete(tx);
    for (const [, lock] of this.locks) lock.waiting = lock.waiting.filter((w) => w.tx !== tx);
    for (const key of tx.held) {
      const lock = this.locks.get(key)!;
      const next = lock.waiting.shift();
      if (!next) {
        this.locks.delete(key);
        continue;
      }
      lock.holder = next.tx;
      next.tx.waitsFor = next.tx.waitsOn = undefined;
      next.tx.held.add(key);
      for (const w of lock.waiting) w.tx.waitsFor = next.tx;
      this.world.after(0, next.go);
    }
  }

  // ---------- What challenge code uses ----------

  /** The database as seen by one process. `who` names it in the trace. */
  as(proc: Process): Db {
    const begin = (): Tx => {
      const tx: Tx = { who: proc.name, writes: new Map(), held: new Set(), open: true };
      this.open.add(tx);
      return tx;
    };
    proc.onDeath.push(() => [...this.open].filter((tx) => tx.who === proc.name && mine.has(tx)).forEach((tx) => this.finish(tx)));
    const mine = new Set<Tx>();

    const seen = (tx: Tx | undefined, key: string) => copy(tx?.writes.has(key) ? tx.writes.get(key) : this.rows.get(key));
    const commit = (tx: Tx) => {
      for (const [key, row] of tx.writes) {
        if (row === undefined) this.rows.delete(key);
        else this.rows.set(key, row);
        this.history.push({ key, row });
      }
      this.finish(tx);
    };

    /** The five calls, either inside `tx` or each as a transaction of its own. */
    const calls = (tx?: Tx): TxRows => {
      const pre = tx ? 't.' : 'db.';
      const read = <T>(label: string, effect: () => T) =>
        proc.call<T>(label, (done, fail) => {
          if (tx && !tx.open) return fail(gone(label));
          done(effect());
        });
      const write = <T>(label: string, key: string, effect: (own: Tx) => T) =>
        proc.call<T>(label, (done, fail) => {
          if (tx && !tx.open) return fail(gone(label));
          const own = tx ?? begin();
          if (!tx) mine.add(own);
          const end = (then: () => void) => {
            if (!tx) commit(own);
            then();
          };
          this.take(
            own,
            key,
            () => {
              if (!own.open) return; // its process died while the lock was on its way
              try {
                const value = effect(own);
                end(() => done(value));
              } catch (err) {
                own.writes.delete(key);
                end(() => fail(err));
              }
            },
            (err) => end(() => fail(err)),
          );
        });
      return {
        get: (table, key) => read(`${pre}get ${id(table, key)}`, () => seen(tx, id(table, key))),
        // As in SQL: a row that isn't there can't be locked, so this protects nothing until it exists.
        lock: (table, key) =>
          seen(tx, id(table, key)) === undefined
            ? read(`${pre}lock ${id(table, key)}`, () => undefined)
            : write(`${pre}lock ${id(table, key)}`, id(table, key), (own) => seen(own, id(table, key))),
        put: (table, key, row) => write(`${pre}put ${id(table, key)} = ${show(row)}`, id(table, key), (own) => void own.writes.set(id(table, key), copy(row))),
        add: (table, key, row) =>
          write(`${pre}add ${id(table, key)} = ${show(row)}`, id(table, key), (own) => {
            if (seen(own, id(table, key)) !== undefined) throw new DbError('taken', `${id(table, key)} is taken`);
            own.writes.set(id(table, key), copy(row));
          }),
        del: (table, key) => write(`${pre}del ${id(table, key)}`, id(table, key), (own) => void own.writes.set(id(table, key), undefined)),
        list: (table) =>
          read(`${pre}list ${table}`, () => {
            const keys = new Set([...this.rows.keys(), ...(tx?.writes.keys() ?? [])].filter((k) => k.startsWith(`${table}/`)));
            return [...keys]
              .sort()
              .map((k) => [k.slice(table.length + 1), seen(tx, k)] as [string, Row | undefined])
              .filter((e): e is [string, Row] => e[1] !== undefined);
          }),
      };
    };

    const { lock: _, ...single } = calls();
    return {
      ...single,
      tx: async (work) => {
        const tx = begin();
        mine.add(tx);
        try {
          const value = await work(calls(tx));
          await proc.call<void>('commit', (done) => {
            commit(tx);
            done();
          });
          return value;
        } catch (err) {
          if (tx.open) {
            this.world.note(proc.name, 'rolls back');
            this.finish(tx);
          }
          throw err;
        }
      },
    };
  }
}

const gone = (label: string) => new DbError('finished', `${label} came after its transaction had ended. Is an await missing?`);
