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

const KEEP_ALIVE_S = 30;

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

export interface BrokerTopic {
  publish(payload: Uint8Array): void;
  close(): void;
}

/** Joins one topic on one broker and stays there, reconnecting with growing pauses. */
export function joinTopic(url: string, topic: string, on: { message(payload: Uint8Array): void; status(joined: boolean): void }): BrokerTopic {
  let socket: WebSocket | null = null;
  let joined = false;
  let closed = false;
  let attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;

  const setJoined = (value: boolean) => {
    if (joined === value) return;
    joined = value;
    on.status(value);
  };

  const connect = () => {
    const ws = new WebSocket(url, 'mqtt');
    socket = ws;
    ws.binaryType = 'arraybuffer';
    const reader = new PacketReader();
    ws.onopen = () => ws.send(connectPacket(`plokmin-${crypto.randomUUID().slice(0, 13)}`));
    ws.onmessage = (e) => {
      for (const p of reader.push(new Uint8Array(e.data as ArrayBuffer))) {
        if (p.type === CONNACK) {
          if (p.body[1] === 0) ws.send(subscribePacket(topic));
          else ws.close();
        } else if (p.type === SUBACK) {
          attempts = 0;
          setJoined(true);
        } else if (p.type === PUBLISH) on.message(publishPayload(p));
      }
    };
    ws.onclose = () => {
      clearInterval(ping);
      setJoined(false);
      if (!closed) retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts++));
    };
    clearInterval(ping);
    ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(pingPacket()), (KEEP_ALIVE_S / 2) * 1000);
  };
  connect();

  return {
    publish: (payload) => {
      if (joined) socket?.send(publishPacket(topic, payload));
    },
    close: () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(ping);
      socket?.close();
    },
  };
}
