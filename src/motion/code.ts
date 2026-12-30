/**
 * Joining with four letters instead of scanning. Four letters are too few to protect a room, so
 * they only name a place to ask: the phone sends a public key there, and the screen answers with
 * the room's real secret, sealed so that only that phone can read it. Anyone who guesses the
 * letters can join, as they could by looking at the screen. The screen shows who has.
 */
import { base64url, openRoom, isSecret, SCREEN_REST_MS, type Room } from './room.ts';

/** No vowels, so no words, and no Y, which is nearly one. */
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_LENGTH = 4;

const ASK_EVERY_MS = 1500;
const GIVE_UP_MS = 12_000;

/** 160,000 of them: plenty for the few rooms open at once. */
export function newCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte! < 240) code += LETTERS[byte! % LETTERS.length]; // 240 is a whole number of alphabets, so every letter is as likely
  }
  return code;
}

/** What someone typed, as it would be on the screen. */
export const tidyCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
export const isCode = (s: string): boolean => s.length === CODE_LENGTH && [...s].every((c) => LETTERS.includes(c));

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const newKeys = () => crypto.subtle.generateKey(CURVE, false, ['deriveKey']) as Promise<CryptoKeyPair>;
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const publicPart = async (keys: CryptoKeyPair) => base64url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));

async function shared(mine: CryptoKeyPair, theirs: string): Promise<CryptoKey> {
  const key = await crypto.subtle.importKey('raw', bytes(theirs), CURVE, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: key }, mine.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Screen side: tells phones that know the code how to get in, until the room is closed. */
export async function answerCode(code: string, secret: string): Promise<Room> {
  const keys = await newKeys();
  const key = await publicPart(keys);
  const room = await openRoom(code, {
    brokers: () => undefined,
    message: async (msg) => {
      if (msg.t !== 'ask') return;
      try {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await shared(keys, msg.key), new TextEncoder().encode(secret));
        await room.send({ t: 'tell', id: msg.id, key, box: `${base64url(iv)}.${base64url(new Uint8Array(sealed))}` });
      } catch {
        // Not a key. Nobody who means well sends that.
      }
    },
  }, SCREEN_REST_MS);
  return room;
}

/** `offline`: this phone never got through to a place to ask. `silent`: it asked, and no screen answered. */
export type NotFound = { why: 'offline' | 'silent' };

/** Phone side: the secret of the room with this code. */
export async function findRoom(code: string, patience = GIVE_UP_MS): Promise<{ secret: string } | NotFound> {
  const keys = await newKeys();
  const id = crypto.randomUUID();
  const ask = { t: 'ask', id, key: await publicPart(keys) } as const;
  let found!: (secret: string | null) => void;
  const answer = new Promise<string | null>((resolve) => (found = resolve));
  let asked = false;
  const room = await openRoom(code, {
    brokers: (joined) => {
      asked ||= joined > 0;
      void room?.send(ask);
    },
    message: async (msg) => {
      if (msg.t !== 'tell' || msg.id !== id) return;
      try {
        const [iv = '', sealed = ''] = msg.box.split('.');
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, await shared(keys, msg.key), bytes(sealed));
        const secret = new TextDecoder().decode(plain);
        if (isSecret(secret)) found(secret);
      } catch {
        // Not meant for this phone, or damaged.
      }
    },
  });
  void room.send(ask);
  const again = setInterval(() => void room.send(ask), ASK_EVERY_MS);
  const enough = setTimeout(() => found(null), patience);
  const secret = await answer;
  clearInterval(again);
  clearTimeout(enough);
  room.close();
  return secret ? { secret } : { why: asked ? 'silent' : 'offline' };
}
