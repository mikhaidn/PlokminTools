/**
 * The direct WebRTC connection between a phone and a screen. Two channels: "fast" drops late
 * packets (attitude, pings), "sure" delivers everything in order (swings, buttons).
 */
import { openRoom, SCREEN_REST_MS, type Room, type RoomMsg } from './room.ts';

/** Two operators, because an ad blocker for the whole house can stop either. */
const RTC: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
/** Give up on a silent peer after this long. Phones vanish without saying goodbye. */
const SILENCE_MS = 4000;
/** A slow TV can be busy for longer when somebody has just come in. */
const SETTLING_MS = 15_000;
const SETTLING_SILENCE_MS = 10_000;
const OFFER_EVERY_MS = 2500;
const OFFER_LIFE_MS = 15_000;

export interface Link {
  send(msg: object, delivery?: 'fast' | 'sure'): void;
  close(): void;
}

export interface LinkHandlers {
  open(link: Link): void;
  message(data: unknown, link: Link): void;
  close(link: Link): void;
}

/** How far a phone has got. `silent`: no answer from the screen. `blocked`: it answered, but the direct connection doesn't come about. */
export type Progress = 'offline' | 'silent' | 'blocked';

/** How far each step got, for whoever has to find out why a phone can't get in. */
export interface Facts {
  /** Pairing services this phone reaches, and how many the screen did when it answered. */
  services: number;
  theirs: number | null;
  answers: number;
  opened: number;
  /** Which kinds of address each side offered: `local`, `public`. */
  myWays: string;
  theirWays: string;
}

export function waysIn(sdp: string): string {
  const has = (type: string) => new RegExp(`^a=candidate:.* typ ${type}\\b`, 'm').test(sdp);
  return [has('host') && 'local', has('(srflx|relay)') && 'public'].filter(Boolean).join('+') || 'none';
}

/** One offer or answer carries every address, so pairing takes a single exchange. */
async function gathered(pc: RTCPeerConnection): Promise<string> {
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2000);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState !== 'complete') return;
        clearTimeout(timer);
        resolve();
      });
    });
  }
  return pc.localDescription!.sdp;
}

/** Negotiated channels have fixed ids, so both ends create them and neither waits to be told. */
function wire(pc: RTCPeerConnection, on: LinkHandlers): Link {
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
  const sure = pc.createDataChannel('sure', { negotiated: true, id: 1 });
  const waiting: string[] = [];
  let opened = false;
  let closed = false;
  let heard = 0;
  let watch: ReturnType<typeof setInterval> | undefined;

  const link: Link = {
    send: (msg, delivery = 'sure') => {
      const channel = delivery === 'fast' ? fast : sure;
      if (channel.readyState === 'open') channel.send(JSON.stringify(msg));
      // The other side can be heard before this side counts as open. What has to arrive waits for that.
      else if (channel === sure && channel.readyState === 'connecting') waiting.push(JSON.stringify(msg));
    },
    close: () => {
      if (closed) return;
      closed = true;
      clearInterval(watch);
      pc.close();
      on.close(link);
    },
  };
  const onOpen = () => {
    if (opened || fast.readyState !== 'open' || sure.readyState !== 'open') return;
    opened = true;
    heard = performance.now();
    const since = heard;
    let checked = heard;
    watch = setInterval(() => {
      const now = performance.now();
      // A page that was itself asleep has heard nothing; that says nothing about the peer.
      if (now - checked > SILENCE_MS / 2) heard = now;
      checked = now;
      if (now - heard > (now - since < SETTLING_MS ? SETTLING_SILENCE_MS : SILENCE_MS)) link.close();
    }, 1000);
    on.open(link);
  };
  for (const channel of [fast, sure]) {
    channel.onopen = () => {
      if (channel === sure) for (const msg of waiting.splice(0)) channel.send(msg);
      onOpen();
    };
    channel.onclose = () => link.close();
    channel.onmessage = (e) => {
      heard = performance.now();
      on.message(e.data, link);
    };
  }
  pc.addEventListener('connectionstatechange', () => pc.connectionState === 'failed' && link.close());
  return link;
}

/** Screen side: answers every phone that knows the secret, for as long as the room is open. */
export async function host(secret: string, on: LinkHandlers & { brokers(joined: number): void }): Promise<Room> {
  const answers = new Map<string, Promise<string>>();
  const answer = async (sdp: string) => {
    const pc = new RTCPeerConnection(RTC);
    wire(pc, on);
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    return gathered(pc);
  };
  let services = 0;
  const room = await openRoom(secret, {
    brokers: (joined) => {
      services = joined;
      on.brokers(joined);
    },
    message: async (msg: RoomMsg) => {
      if (msg.t !== 'offer') return;
      // The same offer arrives once per broker and again on every retry: one answer serves all.
      const known = answers.has(msg.id);
      if (!known) answers.set(msg.id, answer(msg.sdp));
      try {
        const sdp = await answers.get(msg.id)!;
        await room.send({ t: 'answer', id: msg.id, sdp, services });
      } catch (err) {
        if (!known) console.warn('Could not answer a phone', err);
      }
    },
  }, SCREEN_REST_MS);
  return room;
}

/**
 * Phone side: keeps offering until the screen answers, and starts over if the link drops. Call what it returns to leave for good.
 * `progress` hears why there is no link yet, each time that is known better.
 */
export async function join(secret: string, on: LinkHandlers & { progress?(why: Progress, facts: Facts): void }): Promise<() => void> {
  const facts: Facts = { services: 0, theirs: null, answers: 0, opened: 0, myWays: 'none', theirWays: 'none' };
  let left = false;
  let online = false;
  /** Whether the screen answered the latest offer it had time to answer. */
  let answers = false;
  const report = () => left || on.progress?.(answers ? 'blocked' : online ? 'silent' : 'offline', { ...facts });
  let attempt: { id: string; pc: RTCPeerConnection; sdp: string | null; born: number; answered: boolean; open: boolean } | null = null;

  const begin = async () => {
    const pc = new RTCPeerConnection(RTC);
    const mine = { id: crypto.randomUUID(), pc, sdp: null as string | null, born: performance.now(), answered: false, open: false };
    attempt = mine;
    wire(pc, {
      open: (link) => {
        mine.open = true;
        answers = false;
        facts.opened++;
        on.open(link);
      },
      message: on.message,
      close: (link) => {
        if (attempt === mine) attempt = null;
        if (!mine.open) return;
        on.close(link);
        report();
      },
    });
    await pc.setLocalDescription(await pc.createOffer());
    mine.sdp = await gathered(pc);
    facts.myWays = waysIn(mine.sdp);
    void tick();
  };

  const room = await openRoom(secret, {
    brokers: (joined) => {
      online = joined > 0;
      facts.services = joined;
      report();
      void tick();
    },
    message: async (msg) => {
      const a = attempt;
      if (msg.t !== 'answer' || !a || a.id !== msg.id || a.answered) return;
      a.answered = true;
      // Connecting gets its full time, however long the answer took.
      a.born = performance.now();
      answers = true;
      facts.answers++;
      facts.theirs = msg.services ?? null;
      facts.theirWays = waysIn(msg.sdp);
      report();
      await a.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).catch(() => (a.answered = false));
    },
  });

  const tick = async () => {
    if (left || room.resting) return;
    if (attempt && !attempt.open && performance.now() - attempt.born > OFFER_LIFE_MS) {
      if (answers !== attempt.answered) {
        answers = attempt.answered;
        report();
      }
      attempt.pc.close();
      attempt = null;
    }
    if (!attempt) await begin();
    else if (attempt.sdp && !attempt.answered) await room.send({ t: 'offer', id: attempt.id, sdp: attempt.sdp });
  };
  const timer = setInterval(() => void tick(), OFFER_EVERY_MS);
  void tick();
  return () => {
    left = true;
    clearInterval(timer);
    attempt?.pc.close();
    room.close();
  };
}
