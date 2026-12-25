/**
 * The picture on the big screen: a ring, two paper figures in it, and everybody's heads in front.
 * All of it follows from how long the present beat has lasted, so it can be held still.
 */
import type { Cutout } from './cutout.ts';
import { ballSize, drawCrumpled } from './crumple.ts';
import { ENTRANCE_MS, HIT, type Beat, type Blow, type Corner } from './game.ts';

export interface Head {
  name: string;
  colour: string;
  /** Hand up: has voted, or has handed something in. */
  up: boolean;
  gone: boolean;
}
export interface Scene {
  /** Null while everybody is drawing. */
  beat: Beat | null;
  /** How long it has lasted. */
  ms: number;
  fighters: readonly [Cutout | null, Cutout | null];
  blows: readonly (Blow & { name: string; colour: string })[];
  winner: Corner | null;
  final: boolean;
  crowd: readonly Head[];
  /** For people who asked for less movement. */
  calm: boolean;
}

/** The picture is this large, whatever the screen. */
const [WIDTH, HEIGHT] = [1600, 900];
const INK = '#1a1022';
const MAT = '#fff6e0';
const BLUE = '#2338d6';
const GOLD = '#ffd21e';
const FLOOR = 762;
/** Where the two stand, and how much room each has. */
const SPOTS = [470, 1130] as const;
const ROOM = { width: 440, height: 405 };
const FONT = '"League Gothic", Impact, sans-serif';

/** When each fighter lands, in the entrance. */
export const LANDS = [260, ENTRANCE_MS / 2 + 260] as const;
export const blowAt = (n: number) => HIT.first + n * HIT.every;
/** In the result: when the ball of paper is done, and when the belt is on. */
export const CRUMPLED_MS = 900;
export const BELT_MS = 2300;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));

interface Pose {
  x: number;
  /** Above the floor. */
  up: number;
  /** In radians, around the feet. */
  tilt: number;
  /** How far the top is ahead of the feet. */
  lean: number;
  scale: number;
  squash: number;
  crumpled: number;
  /** Which way round the ball of paper is. */
  roll: number;
}

function poseOf(s: Scene, corner: Corner): Pose | null {
  const { beat, ms } = s;
  const much = s.calm ? 0 : 1;
  /** Towards the middle. */
  const ahead = corner ? -1 : 1;
  const stand: Pose = { x: SPOTS[corner], up: 0, tilt: 0, lean: 0, scale: 1, squash: 1, crumpled: 0, roll: 0 };
  const sway = () => {
    stand.lean = Math.sin(ms / 420 + corner * 2.1) * 16 * much;
    stand.up = Math.abs(Math.sin(ms / 420 + corner * 2.1)) * 9 * much;
  };
  if (!beat || beat === 'title' || !s.fighters[corner]) return null;
  if (beat === 'entrance') {
    const since = ms - LANDS[corner];
    if (since < -LANDS[0]) return null;
    // It drops in from above, a little too large, and gives when it lands.
    if (since < 0) return { ...stand, up: (-since / LANDS[0]) ** 2 * 900 * much, scale: 1 + 0.35 * clamp(-since / LANDS[0]) * much };
    const give = Math.exp(-since / 130) * Math.cos(since / 45) * much;
    return { ...stand, squash: 1 - 0.22 * give, lean: 12 * Math.sin(since / 300) * clamp(since / 600) * much };
  }
  if (beat === 'vote') {
    sway();
    return stand;
  }
  if (beat === 'fight') {
    sway();
    s.blows.forEach((blow, n) => {
      const since = ms - blowAt(n);
      if (blow.corner === corner) {
        const lunge = since < 0 ? ease(1 + since / 230) : 1 - ease(since / 330);
        const windUp = since < 0 ? ease(1 + (since + 180) / 220) * (1 - ease(1 + since / 180)) : 0;
        stand.x += ahead * (360 * lunge - 60 * windUp) * (s.calm ? 0.25 : 1);
        stand.lean += ahead * (60 * lunge - 40 * windUp) * much;
      } else if (since >= 0) {
        const hurt = Math.exp(-since / 210);
        stand.x -= ahead * 70 * hurt * Math.min(1, since / 40) * much;
        stand.tilt -= ahead * 0.3 * hurt * Math.cos(since / 90) * much;
        stand.lean -= ahead * 50 * hurt * much;
      }
    });
    return stand;
  }
  // The result.
  if (s.winner === null) {
    sway();
    return stand;
  }
  if (s.winner === corner) {
    const alone = !s.fighters[1 - corner];
    const middle = ease((ms - (alone ? 0 : 700)) / 800);
    const hop = Math.abs(Math.sin(ms / 230)) * (ms < 2600 ? 46 : 12) * much;
    return { ...stand, x: stand.x + (WIDTH / 2 - stand.x) * middle, scale: 1 + 0.12 * middle, up: hop, lean: Math.sin(ms / 460) * 14 * much };
  }
  if (s.calm) return { ...stand, crumpled: 1, x: stand.x - ahead * 200 };
  const after = ms - CRUMPLED_MS;
  if (after < 0) return { ...stand, crumpled: ease(ms / CRUMPLED_MS), up: 0 };
  // The ball bounces twice and rolls out of the ring.
  const seconds = after / 1000;
  const bounce = Math.abs(Math.cos(seconds * 6.5)) * 90 * Math.exp(-seconds * 2.6) * (seconds > 0.02 ? 1 : 0);
  return { ...stand, crumpled: 1, x: stand.x - ahead * (90 * seconds + 330 * seconds ** 2), up: bounce, roll: -ahead * seconds * 5.5 };
}

function drawFighter(ctx: CanvasRenderingContext2D, c: Cutout, p: Pose): void {
  const fit = Math.min(ROOM.width / c.width, ROOM.height / c.height) * p.scale;
  // Its shadow stays on the floor.
  const wide = (p.crumpled ? c.width * fit * (1 - p.crumpled) + ballSize(c) * fit * 1.6 * p.crumpled : c.width * fit * 0.8) / (1 + p.up / 300);
  ctx.fillStyle = 'rgb(60 20 40 / 0.22)';
  ctx.beginPath();
  ctx.ellipse(p.x, FLOOR + 4, wide / 2, 13, 0, 0, 7);
  ctx.fill();
  ctx.save();
  if (p.crumpled) {
    const r = ballSize(c) * fit;
    const [flat, ball] = [(c.height * fit) / 2, r * 0.9];
    ctx.translate(p.x, FLOOR - p.up - (flat + (ball - flat) * p.crumpled));
    ctx.rotate(p.roll);
    ctx.scale(fit, fit);
    drawCrumpled(ctx, c, p.crumpled);
  } else {
    ctx.translate(p.x, FLOOR - p.up);
    ctx.rotate(p.tilt);
    ctx.scale(fit * (2 - p.squash), fit * p.squash);
    // Paper bends more towards the top, so it is drawn in strips.
    const strips = Math.abs(p.lean) < 1 ? 1 : 28;
    const tall = c.height / strips;
    for (let i = 0; i < strips; i++) {
      const height = 1 - (i + 0.5) / strips;
      const shift = (p.lean / fit) * height ** 1.6;
      // A pixel too many, so there are no gaps between them.
      ctx.drawImage(c.picture, 0, i * tall, c.width, Math.min(tall + 1, c.height - i * tall), -c.width / 2 + shift, i * tall - c.height, c.width, Math.min(tall + 1, c.height - i * tall));
    }
  }
  ctx.restore();
}

function line(ctx: CanvasRenderingContext2D, ...points: [number, number][]): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
}

function drawHall(ctx: CanvasRenderingContext2D, left: number, right: number): void {
  // Behind the ring, the rays of an old fight poster.
  ctx.fillStyle = 'rgb(255 246 224 / 0.16)';
  for (let i = 0; i < 18; i++) {
    const [a, b] = [Math.PI * (i / 18), Math.PI * ((i + 0.5) / 18)];
    line(ctx, [800, 660], [800 - Math.cos(a) * 2600, 660 - Math.sin(a) * 2600], [800 - Math.cos(b) * 2600, 660 - Math.sin(b) * 2600]);
    ctx.fill();
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // The far ropes and posts.
  const [far, near] = [{ y: 640, x: 300 }, { y: 806, x: 130 }];
  ctx.strokeStyle = INK;
  for (const [i, up] of [150, 100, 50].entries()) {
    ctx.lineWidth = 7;
    const sag = 7 - i;
    ctx.beginPath();
    ctx.moveTo(near.x, near.y - up * 1.25);
    ctx.lineTo(far.x, far.y - up);
    ctx.quadraticCurveTo(800, far.y - up + sag * 2, WIDTH - far.x, far.y - up);
    ctx.lineTo(WIDTH - near.x, near.y - up * 1.25);
    ctx.stroke();
  }
  for (const x of [far.x, WIDTH - far.x]) {
    ctx.fillStyle = INK;
    ctx.fillRect(x - 10, far.y - 172, 20, 176);
  }
  // The mat.
  ctx.fillStyle = MAT;
  ctx.lineWidth = 6;
  line(ctx, [far.x - 14, far.y], [WIDTH - far.x + 14, far.y], [WIDTH - near.x + 40, near.y], [near.x - 40, near.y]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // The apron, all the way across.
  ctx.fillStyle = BLUE;
  ctx.fillRect(left, near.y, right - left, HEIGHT - near.y + 2);
  ctx.fillStyle = INK;
  ctx.fillRect(left, near.y - 3, right - left, 6);
  for (const x of [near.x, WIDTH - near.x]) {
    ctx.fillStyle = INK;
    ctx.fillRect(x - 13, near.y - 208, 26, 208);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(x, near.y - 212, 17, 0, 7);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.stroke();
  }
}

function drawCrowd(ctx: CanvasRenderingContext2D, s: Scene): void {
  const apart = Math.min(190, 1280 / Math.max(1, s.crowd.length));
  // The lobby's code is in the lower right corner.
  const first = 730 - ((s.crowd.length - 1) * apart) / 2;
  ctx.textAlign = 'center';
  ctx.font = `42px ${FONT}`;
  s.crowd.forEach((head, i) => {
    const x = first + i * apart;
    const cheer = s.beat === 'result' && !s.calm ? Math.abs(Math.sin(s.ms / 170 + i * 1.7)) * 16 * Math.exp(-s.ms / 2500) : 0;
    const y = 800 - cheer;
    ctx.globalAlpha = head.gone ? 0.45 : 1;
    ctx.strokeStyle = INK;
    if (head.up) {
      ctx.lineWidth = 27;
      line(ctx, [x + 42, y + 72], [x + 52, y - 18]);
      ctx.stroke();
      ctx.strokeStyle = head.colour;
      ctx.lineWidth = 17;
      ctx.stroke();
      ctx.fillStyle = '#f4f2ff';
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.arc(x + 53, y - 26, 14, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.lineWidth = 5;
    ctx.fillStyle = head.colour;
    ctx.beginPath();
    ctx.moveTo(x - 66, 912);
    ctx.quadraticCurveTo(x - 64, y + 48, x - 20, y + 44);
    ctx.lineTo(x + 20, y + 44);
    ctx.quadraticCurveTo(x + 64, y + 48, x + 66, 912);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, y + 18, 31, 0, 7);
    ctx.fill();
    ctx.fillText(head.name, x, 892, 118);
    ctx.globalAlpha = 1;
  });
}

/** Whose vote that was, where it landed. */
function drawBurst(ctx: CanvasRenderingContext2D, blow: Scene['blows'][number], since: number, calm: boolean): void {
  if (since < 0 || since > HIT.every - 60) return;
  const x = SPOTS[1 - blow.corner]! + (blow.corner ? 90 : -90);
  const size = calm ? 1 : 1 + 0.5 * Math.exp(-since / 60) - 0.1;
  ctx.save();
  ctx.translate(x, 470);
  ctx.rotate(blow.corner ? -0.1 : 0.1);
  ctx.scale(size, size);
  ctx.globalAlpha = clamp((HIT.every - 60 - since) / 150);
  ctx.beginPath();
  for (let i = 0; i < 28; i++) {
    const r = i % 2 ? 100 : 148 + 22 * Math.sin(i * 2.7 + blow.seat);
    ctx.lineTo(Math.cos((i / 28) * 6.2832) * r * 1.25, Math.sin((i / 28) * 6.2832) * r * 0.85);
  }
  ctx.closePath();
  ctx.fillStyle = blow.colour;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.lineJoin = 'miter';
  ctx.stroke();
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `84px ${FONT}`;
  ctx.fillText(blow.name.toUpperCase(), 0, 4, 215);
  ctx.restore();
}

/** Around a figure `width` wide, on its middle. */
function drawBelt(ctx: CanvasRenderingContext2D, x: number, y: number, width: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  const half = Math.max(110, width / 2 + 10);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(-half, -26);
  ctx.quadraticCurveTo(0, 12, half, -26);
  ctx.lineTo(half, 22);
  ctx.quadraticCurveTo(0, 60, -half, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = GOLD;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 78, 12, 19, 25, side * -0.18, 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  for (let i = 0; i < 16; i++) ctx.lineTo(Math.cos((i / 16) * 6.2832) * (i % 2 ? 52 : 62), 18 + Math.sin((i / 16) * 6.2832) * (i % 2 ? 46 : 56));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // A sheet of paper with a weight on it.
  ctx.fillStyle = MAT;
  ctx.fillRect(-26, -8, 52, 54);
  ctx.lineWidth = 4;
  ctx.strokeRect(-26, -8, 52, 54);
  ctx.fillStyle = BLUE;
  ctx.beginPath();
  ctx.arc(0, 30, 17, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawRing(canvas: HTMLCanvasElement, s: Scene): void {
  const ctx = canvas.getContext('2d')!;
  const unit = Math.min(canvas.width / WIDTH, canvas.height / HEIGHT);
  const aside = (canvas.width / unit - WIDTH) / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // A blow, or somebody landing, shakes the whole hall.
  const jolts = s.beat === 'entrance' ? LANDS.map((at) => s.ms - at) : s.beat === 'fight' ? s.blows.map((_, n) => s.ms - blowAt(n)) : [];
  const last = Math.min(...jolts.filter((since) => since >= 0));
  const shake = s.calm || !Number.isFinite(last) ? 0 : Math.exp(-last / 90) * Math.sin(last / 14) * 11;
  ctx.setTransform(unit, 0, 0, unit, unit * aside, canvas.height - HEIGHT * unit + shake * unit);
  drawHall(ctx, -aside - 20, WIDTH + aside + 20);

  // Whoever is hitting is in front.
  const hitting = s.beat === 'fight' ? s.blows.findLast((_, n) => s.ms >= blowAt(n) - 300)?.corner : s.winner;
  const order: Corner[] = hitting === 0 ? [1, 0] : [0, 1];
  for (const corner of order) {
    const pose = poseOf(s, corner);
    const cutout = s.fighters[corner];
    if (!pose || !cutout) continue;
    drawFighter(ctx, cutout, pose);
    const crowned = s.final && s.beat === 'result' && (s.winner === corner || s.winner === null);
    if (crowned && s.ms > BELT_MS - 260) {
      const fit = Math.min(ROOM.width / cutout.width, ROOM.height / cutout.height) * pose.scale;
      const drop = s.calm ? 0 : clamp((BELT_MS - s.ms) / 260) ** 2 * 420;
      drawBelt(ctx, pose.x + pose.lean * 0.3, FLOOR - pose.up - cutout.height * fit * 0.4 - drop, cutout.width * fit * 0.7);
    }
  }
  if (s.beat === 'fight') s.blows.forEach((blow, n) => drawBurst(ctx, blow, s.ms - blowAt(n), s.calm));
  drawCrowd(ctx, s);
}
