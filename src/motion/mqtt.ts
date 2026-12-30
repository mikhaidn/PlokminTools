/**
 * The few MQTT 3.1.1 packets needed to swap pairing messages through a public broker:
 * connect, subscribe to one topic, publish at QoS 0, ping. Not a general client.
 */
const text = new TextEncoder();

function packet(type: number, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const length = parts.reduce((n, p) => n + p.length, 0);
  const head = [type];
  let rest = length;
  do {
    const byte = rest & 127;
    rest >>= 7;
    head.push(rest ? byte | 128 : byte);
  } while (rest);
  const out = new Uint8Array(head.length + length);
  out.set(head);
  let at = head.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function str(s: string): Uint8Array {
  const b = text.encode(s);
  return new Uint8Array([b.length >> 8, b.length & 255, ...b]);
}

/** What brokers are told: they drop whoever is silent for half as long again. Browsers let a page out of view do something only once a minute. */
const KEEP_ALIVE_S = 90;
const PING_MS = 15_000;

export const connectPacket = (clientId: string) => packet(0x10, str('MQTT'), new Uint8Array([4, 2, 0, KEEP_ALIVE_S]), str(clientId));
export const subscribePacket = (topic: string) => packet(0x82, new Uint8Array([0, 1]), str(topic), new Uint8Array([0]));
export const publishPacket = (topic: string, payload: Uint8Array) => packet(0x30, str(topic), payload);
export const pingPacket = () => packet(0xc0);

export interface Packet {
  type: number;
  flags: number;
  body: Uint8Array;
}

/** Reassembles packets from a byte stream; WebSocket frames need not line up with packets. */
export class PacketReader {
  private buffer = new Uint8Array(0);

  push(chunk: Uint8Array): Packet[] {
    const joined = new Uint8Array(this.buffer.length + chunk.length);
    joined.set(this.buffer);
    joined.set(chunk, this.buffer.length);
    const out: Packet[] = [];
    let start = 0;
    for (;;) {
      let at = start + 1;
      let length = 0;
      let shift = 0;
      let complete = false;
      while (at < joined.length && shift < 28) {
        const byte = joined[at++]!;
        length += (byte & 127) * 2 ** shift;
        shift += 7;
        if (!(byte & 128)) {
          complete = true;
          break;
        }
      }
      if (!complete || at + length > joined.length) break;
      out.push({ type: joined[start]! >> 4, flags: joined[start]! & 15, body: joined.slice(at, at + length) });
      start = at + length;
    }
    this.buffer = joined.slice(start);
    return out;
  }
}

/** The payload of a QoS 0 or 1 PUBLISH packet. */
export function publishPayload({ flags, body }: Packet): Uint8Array {
  const topicEnd = 2 + ((body[0]! << 8) | body[1]!);
  return body.slice(topicEnd + (flags & 6 ? 2 : 0));
}

const CONNACK = 2;
const PUBLISH = 3;
const SUBACK = 9;

/** A broker that hasn't let us in by now is tried again. */
const JOIN_MS = 8000;
/** Every ping is answered, so this much quiet means the connection has died without saying so. */
const QUIET_MS = 2 * PING_MS + 5000;
/** Out of view, pings go out late, and so does everything else. */
const HIDDEN_QUIET_MS = 150_000;
const quiet = () => (globalThis.document?.visibilityState === 'hidden' ? HIDDEN_QUIET_MS : QUIET_MS);
/** After the device wakes up there is no time to wait that long. */
const WAKE_MS = 3000;

export interface BrokerTopic {
  publish(payload: Uint8Array): void;
  /** The device has woken up, or is online again: finds out now whether the connection survived, and skips any pause before the next try. */
  wake(): void;
  close(): void;
}

/** Joins one topic on one broker and stays there, reconnecting with growing pauses. */
export function joinTopic(url: string, topic: string, on: { message(payload: Uint8Array): void; status(joined: boolean): void }): BrokerTopic {
  let socket: WebSocket | null = null;
  let joined = false;
  let attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  /** Runs out unless something arrives. */
  let patience: ReturnType<typeof setTimeout> | undefined;

  const setJoined = (value: boolean) => {
    if (joined === value) return;
    joined = value;
    on.status(value);
  };
  const expectNews = (within: number) => {
    clearTimeout(patience);
    patience = setTimeout(lost, within);
  };

  /** Lets go of the socket at once: closing a dead one properly can take a browser minutes. */
  function drop(): void {
    clearInterval(ping);
    clearTimeout(patience);
    clearTimeout(retry);
    const old = socket;
    socket = null;
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      old.close();
    }
    setJoined(false);
  }
  function lost(): void {
    drop();
    retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts++));
  }

  function connect(): void {
    const ws = new WebSocket(url, 'mqtt');
    socket = ws;
    ws.binaryType = 'arraybuffer';
    const reader = new PacketReader();
    expectNews(JOIN_MS);
    ws.onopen = () => ws.send(connectPacket(`plokmin-${crypto.randomUUID().slice(0, 13)}`));
    ws.onmessage = (e) => {
      if (joined) expectNews(quiet());
      for (const p of reader.push(new Uint8Array(e.data as ArrayBuffer))) {
        if (p.type === CONNACK) {
          if (p.body[1] !== 0) return lost();
          ws.send(subscribePacket(topic));
        } else if (p.type === SUBACK) {
          attempts = 0;
          expectNews(quiet());
          ping = setInterval(() => ws.send(pingPacket()), PING_MS);
          setJoined(true);
        } else if (p.type === PUBLISH) on.message(publishPayload(p));
      }
    };
    ws.onclose = lost;
  }
  connect();

  return {
    publish: (payload) => {
      if (joined) socket?.send(publishPacket(topic, payload));
    },
    wake: () => {
      if (joined) {
        socket?.send(pingPacket());
        expectNews(WAKE_MS);
      } else if (!socket) {
        clearTimeout(retry);
        attempts = 0;
        connect();
      }
    },
    close: drop,
  };
}
