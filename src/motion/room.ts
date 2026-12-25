/**
 * Pairing without a server of our own. The QR code carries a random secret; both devices
 * derive a topic name and an encryption key from it and meet on public MQTT brokers just long
 * enough to swap WebRTC offers. A broker sees a random topic and ciphertext. Game traffic
 * never goes this way: it runs straight between the two devices.
 *
 * Pages in the same browser also meet over a BroadcastChannel, which works offline.
 */
import { joinTopic } from './mqtt.ts';

/** Independent operators, all used at once, so one being down doesn't stop pairing. */
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

export type RoomMsg =
  /** Phone to screen: "here is how to reach me". Sent again until answered. */
  | { t: 'offer'; id: string; sdp: string }
  | { t: 'answer'; id: string; sdp: string }
  /** In the small room behind a short code (code.ts): a phone's public key, and the real secret sealed for it. */
  | { t: 'ask'; id: string; key: string }
  | { t: 'tell'; id: string; key: string; box: string };

export function newSecret(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(16)));
}

export const isSecret = (s: string) => /^[A-Za-z0-9_-]{22}$/.test(s);

export function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface RoomKeys {
  topic: string;
  key: CryptoKey;
}

export async function deriveKeys(secret: string): Promise<RoomKeys> {
  const hash = async (label: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`plokmin-room:${label}:${secret}`)));
  const [topic, key] = await Promise.all([hash('topic'), hash('key')]);
  return {
    topic: `plokmin/${base64url(topic.slice(0, 16))}`,
    key: await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']),
  };
}

export async function seal(key: CryptoKey, msg: RoomMsg): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(msg)));
  const out = new Uint8Array(12 + data.byteLength);
  out.set(iv);
  out.set(new Uint8Array(data), 12);
  return out;
}

/** Null for anything not sealed with this room's key. */
export async function unseal(key: CryptoKey, payload: Uint8Array<ArrayBuffer>): Promise<RoomMsg | null> {
  try {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.slice(0, 12) }, key, payload.slice(12));
    const msg = JSON.parse(new TextDecoder().decode(data)) as Partial<RoomMsg> | null;
    const has = (...fields: string[]) => fields.every((f) => typeof (msg as Record<string, unknown>)[f] === 'string');
    if ((msg?.t === 'offer' || msg?.t === 'answer') && has('id', 'sdp')) return msg as RoomMsg;
    if (msg?.t === 'ask' && has('id', 'key')) return msg as RoomMsg;
    if (msg?.t === 'tell' && has('id', 'key', 'box')) return msg as RoomMsg;
  } catch {
    // Someone else's message, or a damaged one.
  }
  return null;
}

export interface Room {
  send(msg: RoomMsg): Promise<void>;
  close(): void;
}

export async function openRoom(secret: string, on: { message(msg: RoomMsg): void; brokers(joined: number): void }): Promise<Room> {
  const { topic, key } = await deriveKeys(secret);
  const receive = async (payload: Uint8Array) => {
    const msg = await unseal(key, new Uint8Array(payload));
    if (msg) on.message(msg);
  };
  const local = new BroadcastChannel(topic);
  local.onmessage = (e) => void receive(e.data as Uint8Array);

  let joined = 0;
  const brokers = BROKERS.map((url) =>
    joinTopic(url, topic, {
      message: (payload) => void receive(payload),
      status: (up) => on.brokers((joined += up ? 1 : -1)),
    }),
  );
  // A sleeping device loses its connections without being told.
  const wake = () => document.visibilityState === 'visible' && brokers.forEach((b) => b.wake());
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  return {
    send: async (msg) => {
      const payload = await seal(key, msg);
      local.postMessage(payload);
      for (const b of brokers) b.publish(payload);
    },
    close: () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      local.close();
      for (const b of brokers) b.close();
    },
  };
}
