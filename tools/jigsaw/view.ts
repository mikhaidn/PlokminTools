/**
 * Draws the table, the same way on the big screen and on every phone. Whoever is moving something
 * shows: their pieces are lifted and ringed in their colour, with a hand and a name, and leave a trail.
 */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { keepIn, whole, type Box, type Camera } from './camera.ts';
import { BOARD, cutPicture, gridOf, homeOf, TAB, TABLE } from './cut.ts';
import { drawPicture } from './pictures.ts';
import { PLACED, SCREEN, stack, type Fit, type Hand, type Held, type Table } from './table.ts';

/** Pixels for one table unit in the pieces, enough for a phone held close. */
const FINE = 2.5;
/** How quickly pieces glide to where they are, in ms: in somebody's hand, and across the table. */
const HAND_MS = 45;
const GLIDE_MS = 150;
/** A new puzzle shows its picture for a moment before it falls apart. */
const LOOK_MS = 1700;
const SPREAD_MS = 700;
const TRAIL_MS = 420;
const GLOW_MS = 750;
const LIFT = 0.06;

interface Sprite {
  x: number;
  y: number;
  outline: Path2D;
  face: HTMLCanvasElement;
  shade: HTMLCanvasElement;
}
interface Art {
  key: string;
  picture: HTMLCanvasElement;
  sprites: Sprite[];
}
/** Where a piece is drawn: how far from where it belongs, and how it gets to where it should be. */
interface Shown {
  x: number;
  y: number;
  pace: number;
  from: number;
}

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  return [canvas, canvas.getContext('2d')!];
}

function makeArt(t: Table, key: string): Art {
  const picture = drawPicture(t.picture, FINE);
  const { w, h } = gridOf(t.size);
  const margin = Math.min(w, h) * TAB * 1.2 + 6;
  const [wide, high] = [w + 2 * margin, h + 2 * margin];
  const sprites = cutPicture(t.size, t.seed).map((points, piece): Sprite => {
    const home = homeOf(t.size, piece);
    const [x, y] = [home.x - margin, home.y - margin];
    const outline = new Path2D();
    outline.moveTo(...points[0]!);
    for (let i = 1; i < points.length; i += 3) outline.bezierCurveTo(...points[i]!, ...points[i + 1]!, ...points[i + 2]!);
    outline.closePath();

    const [face, c] = canvasOf(wide * FINE, high * FINE);
    c.scale(FINE, FINE);
    c.translate(-x, -y);
    c.clip(outline);
    c.drawImage(picture, BOARD.x, BOARD.y, BOARD.w, BOARD.h);
    // Cardboard: light on the upper edges, dark on the lower ones.
    c.lineWidth = 2;
    for (const [off, colour] of [[-0.9, 'rgb(20 10 25 / 0.42)'], [0.9, 'rgb(255 255 255 / 0.5)']] as const) {
      c.translate(off, off);
      c.strokeStyle = colour;
      c.stroke(outline);
      c.translate(-off, -off);
    }

    const [shade, s] = canvasOf(wide, high);
    // Only the shadow lands on this canvas, the piece itself is drawn beside it.
    s.shadowColor = 'rgb(12 6 10 / 0.75)';
    s.shadowBlur = 7;
    s.shadowOffsetX = wide * 2;
    s.translate(-x - wide * 2, -y);
    s.fill(outline);
    return { x, y, outline, face, shade };
  });
  return { key, picture, sprites };
}

/** A walnut table with a pale board on it. */
function makeWood(): HTMLCanvasElement {
  const [canvas, c] = canvasOf(TABLE.w, TABLE.h);
  const planks = 6;
  const high = TABLE.h / planks;
  for (let i = 0; i < planks; i++) {
    c.fillStyle = ['#4a3328', '#45302a', '#4e372b', '#432d26', '#4b352c', '#473127'][i]!;
    c.fillRect(0, i * high, TABLE.w, high);
    c.save();
    c.beginPath();
    c.rect(0, i * high, TABLE.w, high);
    c.clip();
    for (let g = 0; g < 15; g++) {
      const y = (i + (g + 0.5) / 15) * high;
      const wave = 5 + ((i * 7 + g * 3) % 6);
      c.strokeStyle = g % 3 ? 'rgb(20 8 6 / 0.13)' : 'rgb(255 210 170 / 0.045)';
      c.lineWidth = 1 + (g % 3);
      c.beginPath();
      for (let x = 0; x <= TABLE.w; x += 40) c.lineTo(x, y + Math.sin(x / (170 + i * 23) + g * 0.5 + i) * wave);
      c.stroke();
    }
    c.restore();
    c.fillStyle = 'rgb(15 6 4 / 0.45)';
    c.fillRect(0, i * high, TABLE.w, 2);
  }
  return canvas;
}

const eased = (from: number, to: number, ms: number, pace: number) => to + (from - to) * Math.exp(-ms / pace);

export interface ViewOptions {
  colours: readonly string[];
  name(hand: Hand): string;
}

export class View {
  camera: Camera;
  box: Box = { w: 1, h: 1 };
  /** Whose screen this is: their own hand needs no name, and what they hold keeps up with the finger. */
  me: Hand | null = null;
  /** Follows the size of the window until somebody zooms. */
  private wholeTable = true;
  private readonly c: CanvasRenderingContext2D;
  private readonly sharp = new Sharpness({ most: 3 });
  private readonly wood = makeWood();
  private table: Table | null = null;
  private art: Art | null = null;
  private shown: Shown[] = [];
  private readonly lifts = new Map<number, { up: number; held: Held | null }>();
  private readonly trails = new Map<Hand, { t: number; x: number; y: number }[]>();
  private readonly pointers = new Map<Hand, { x: number; y: number }>();
  private glows: { since: number; fit: Fit }[] = [];
  private flight: { from: Camera; to: Camera; start: number } | null = null;
  private last = 0;
  private busyUntil = 0;
  private spreadUntil = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly on: ViewOptions,
  ) {
    this.c = canvas.getContext('2d')!;
    this.camera = whole(this.box);
    new ResizeObserver(() => this.measure()).observe(canvas);
    this.measure();
  }

  private measure(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    // On its way somewhere, it goes there at once: the way was worked out for the old size.
    const { x, y, scale } = this.flight?.to ?? this.camera;
    const middle = { x: x + this.box.w / scale / 2, y: y + this.box.h / scale / 2 };
    this.box = { w, h };
    this.sharpen();
    this.camera = this.wholeTable ? whole(this.box) : keepIn({ scale, x: middle.x - w / scale / 2, y: middle.y - h / scale / 2 }, this.box);
    this.flight = null;
    this.wake();
  }

  private sharpen(): void {
    const ratio = this.sharp.ratio();
    this.canvas.width = Math.round(this.box.w * ratio);
    this.canvas.height = Math.round(this.box.h * ratio);
  }

  /** Keeps drawing for a while. Nothing is drawn while nothing moves. */
  wake(ms = 1000): void {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + ms);
  }

  /** True while a new puzzle is still falling apart. */
  get spreading(): boolean {
    return performance.now() < this.spreadUntil;
  }
  get isWhole(): boolean {
    return this.wholeTable;
  }

  look(camera: Camera, glide = false): void {
    this.wholeTable = camera.scale <= whole(this.box).scale * 1.001;
    this.flight = glide ? { from: this.camera, to: camera, start: performance.now() } : null;
    if (!glide) this.camera = camera;
    this.wake();
  }

  /** An empty hand on the table, for those who point with a stick. Null when it has gone. */
  point(hand: Hand, at: { x: number; y: number } | null): void {
    if (at) this.pointers.set(hand, at);
    else this.pointers.delete(hand);
    this.wake();
  }

  /** Slides the table along so that a point stays well inside the screen. */
  follow({ x, y }: { x: number; y: number }): void {
    const { camera, box } = this;
    const along = (at: number, from: number, size: number) => {
      const [seen, edge] = [size / camera.scale, (size / camera.scale) * 0.25];
      return at < from + edge ? at - edge : at > from + seen - edge ? at - seen + edge : from;
    };
    const to = keepIn({ scale: camera.scale, x: along(x, camera.x, box.w), y: along(y, camera.y, box.h) }, box);
    if (!this.flight && (to.x !== camera.x || to.y !== camera.y)) this.look(to);
  }

  /** The table has changed. `fresh` is for one that has just been dealt. */
  show(table: Table | null, fresh = false): void {
    this.table = table;
    this.wake();
    if (!table) return;
    const now = performance.now();
    const key = `${table.picture} ${table.size} ${table.seed}`;
    const other = this.art?.key !== key;
    if (other) this.art = makeArt(table, key);
    if (other || fresh) {
      this.trails.clear();
      this.lifts.clear();
      this.glows = [];
      this.spreadUntil = fresh ? now + LOOK_MS + SPREAD_MS : 0;
      this.shown = table.of.map((g, piece) => {
        const at = table.groups.get(g) ?? { x: 0, y: 0 };
        return fresh ? { x: 0, y: 0, pace: GLIDE_MS, from: now + LOOK_MS + ((piece * 37) % table.size) * (SPREAD_MS / table.size) } : { x: at.x, y: at.y, pace: HAND_MS, from: now };
      });
      if (fresh) this.wake(LOOK_MS + SPREAD_MS + 1200);
    }
  }

  /** Loose pieces are about to be laid somewhere else, and may take their time. */
  glide(): void {
    for (const s of this.shown) s.pace = GLIDE_MS;
  }

  celebrate(fit: Fit): void {
    this.glows.push({ since: performance.now(), fit });
    this.wake(GLOW_MS + (fit.how === 'solved' ? 1400 : 0));
  }

  picture(): HTMLCanvasElement | null {
    return this.art?.picture ?? null;
  }

  toTable(x: number, y: number): { x: number; y: number } {
    return { x: this.camera.x + x / this.camera.scale, y: this.camera.y + y / this.camera.scale };
  }

  frame(now: number): void {
    const ms = Math.min(100, now - this.last);
    this.last = now;
    if (now > this.busyUntil && !this.table?.held.length) return;
    this.step(now, ms);
    this.draw(now);
  }

  private step(now: number, ms: number): void {
    if (this.flight) {
      const { from, to, start } = this.flight;
      const p = Math.min(1, (now - start) / 550);
      const k = 1 - (1 - p) ** 3;
      // The middle moves in a line while the scale changes evenly to the eye.
      const scale = from.scale * (to.scale / from.scale) ** k;
      const middle = (c: Camera) => ({ x: c.x + this.box.w / c.scale / 2, y: c.y + this.box.h / c.scale / 2 });
      const [a, b] = [middle(from), middle(to)];
      this.camera = { scale, x: a.x + (b.x - a.x) * k - this.box.w / scale / 2, y: a.y + (b.y - a.y) * k - this.box.h / scale / 2 };
      if (p === 1) this.flight = null;
    }
    const t = this.table;
    if (!t) return;
    const mine = t.held.find((h) => h.hand === this.me);
    const own = mine && t.of[mine.piece];
    this.shown.forEach((s, piece) => {
      const group = t.of[piece]!;
      const to = t.groups.get(group) ?? { x: 0, y: 0 };
      if (now < s.from) return;
      if (group === own) [s.x, s.y] = [to.x, to.y];
      else [s.x, s.y] = [eased(s.x, to.x, ms, s.pace), eased(s.y, to.y, ms, s.pace)];
      if (Math.abs(s.x - to.x) + Math.abs(s.y - to.y) < 0.3) [s.x, s.y, s.pace] = [to.x, to.y, HAND_MS];
    });
    for (const held of t.held) {
      const id = t.of[held.piece]!;
      const lift = this.lifts.get(id);
      this.lifts.set(id, { up: lift?.up ?? 0, held });
      const at = this.middle(held);
      const trail = this.trails.get(held.hand) ?? [];
      const end = trail.at(-1);
      if (!end || Math.hypot(at.x - end.x, at.y - end.y) > 3) trail.push({ t: now, ...at });
      this.trails.set(held.hand, trail);
    }
    const inHand = new Set(t.held.map((h) => t.of[h.piece]));
    for (const [id, lift] of this.lifts) {
      lift.up = eased(lift.up, inHand.has(id) ? 1 : 0, ms, 60);
      if (!inHand.has(id) && lift.up < 0.02) this.lifts.delete(id);
    }
    for (const trail of this.trails.values()) while (trail[0] && now - trail[0].t > TRAIL_MS) trail.shift();
    this.glows = this.glows.filter((g) => now - g.since < GLOW_MS + (g.fit.how === 'solved' ? 1400 : 0));
  }

  /** The middle of the piece in a hand. */
  private middle(held: Held): { x: number; y: number } {
    const { size } = this.table!;
    const [home, { w, h }, s] = [homeOf(size, held.piece), gridOf(size), this.shown[held.piece]!];
    return { x: home.x + w / 2 + s.x, y: home.y + h / 2 + s.y };
  }

  private draw(now: number): void {
    if (this.sharp.keepUp()) this.sharpen();
    const { c, camera, canvas, box } = this;
    const ratio = canvas.width / box.w;
    const zoom = camera.scale * ratio;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#251915';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(zoom, 0, 0, zoom, -camera.x * zoom, -camera.y * zoom);
    c.drawImage(this.wood, 0, 0);
    const t = this.table;
    this.drawBoard(t);
    if (!t || !this.art) return;
    const { sprites } = this.art;

    const seen = { left: camera.x - 40, right: camera.x + box.w / camera.scale + 40, top: camera.y - 40, bottom: camera.y + box.h / camera.scale + 40 };
    const inSight = (pieces: readonly number[]) =>
      pieces.filter((p) => {
        const [s, at] = [sprites[p]!, this.shown[p]!];
        const [x, y] = [s.x + at.x, s.y + at.y];
        return x < seen.right && y < seen.bottom && x + s.shade.width > seen.left && y + s.shade.height > seen.top;
      });
    const lay = (pieces: readonly number[], shade: number) => {
      const visible = inSight(pieces);
      for (const p of visible) c.drawImage(sprites[p]!.shade, sprites[p]!.x + this.shown[p]!.x + shade, sprites[p]!.y + this.shown[p]!.y + shade * 1.5);
      for (const p of visible) {
        const { x, y, face } = sprites[p]!;
        c.drawImage(face, x + this.shown[p]!.x, y + this.shown[p]!.y, face.width / FINE, face.height / FINE);
      }
    };
    const trace = (pieces: readonly number[], colour: string, width: number, fill = false) => {
      c.strokeStyle = c.fillStyle = colour;
      c.lineWidth = width;
      c.lineJoin = 'round';
      for (const p of inSight(pieces)) {
        const { x, y } = this.shown[p]!;
        c.translate(x, y);
        if (fill) c.fill(sprites[p]!.outline);
        else c.stroke(sprites[p]!.outline);
        c.translate(-x, -y);
      }
    };

    const placed = t.of.flatMap((g, p) => (g === PLACED ? [p] : []));
    const glide = (p: number) => this.shown[p]!.x !== 0 || this.shown[p]!.y !== 0;
    lay(placed, 1);
    const groups = stack(t);
    const up = (id: number) => this.lifts.get(id);
    for (const { id, pieces } of groups) if (!up(id)) lay(pieces, 2);
    // Just laid down, so still on top of the rest.
    lay(placed.filter(glide), 2);

    for (const [hand, trail] of this.trails) this.drawTrail(trail, this.on.colours[hand]!, now);
    for (const { id, pieces } of groups) {
      const lift = up(id);
      if (!lift) continue;
      const held = lift.held!;
      const at = this.middle(held);
      c.save();
      c.translate(at.x, at.y);
      c.scale(1 + LIFT * lift.up, 1 + LIFT * lift.up);
      c.translate(-at.x, -at.y);
      for (const p of inSight(pieces)) c.drawImage(sprites[p]!.shade, sprites[p]!.x + this.shown[p]!.x + 2 + 9 * lift.up, sprites[p]!.y + this.shown[p]!.y + 3 + 14 * lift.up);
      c.globalAlpha = lift.up;
      trace(pieces, this.on.colours[held.hand]!, 9);
      c.globalAlpha = 1;
      lay(pieces, 0);
      c.restore();
    }

    for (const { since, fit } of this.glows) {
      const age = (now - since) / GLOW_MS;
      if (fit.how === 'solved') this.drawShine((now - since) / (GLOW_MS + 1400));
      if (age >= 1) continue;
      c.globalAlpha = (1 - age) ** 2 * 0.75;
      trace(fit.pieces, '#fff', 0, true);
      c.globalAlpha = 1 - age;
      trace(fit.pieces, this.on.colours[fit.hand]!, 5 + 5 * age);
      c.globalAlpha = 1;
    }

    // Names stay the same size, however close the table is.
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    const piece = gridOf(t.size);
    for (const held of t.held) {
      if (held.hand === this.me) continue;
      // It holds the piece by its lower edge, so the picture on it stays in view.
      const { x, y } = this.middle(held);
      this.drawHand(held.hand, { x: x + piece.w * 0.12, y: y + piece.h * 0.4 });
    }
    for (const [hand, at] of this.pointers) if (!t.held.some((h) => h.hand === hand)) this.drawHand(hand, at);
  }

  private drawBoard(t: Table | null): void {
    const { c } = this;
    const rim = 9;
    c.save();
    c.shadowColor = 'rgb(10 4 4 / 0.6)';
    c.shadowBlur = 24;
    c.shadowOffsetY = 6;
    c.fillStyle = '#cdbd9f';
    c.beginPath();
    c.roundRect(BOARD.x - rim, BOARD.y - rim, BOARD.w + 2 * rim, BOARD.h + 2 * rim, 6);
    c.fill();
    c.restore();
    c.fillStyle = '#e9dfca';
    c.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
    if (t?.guide && this.art) {
      c.globalAlpha = 0.24;
      c.drawImage(this.art.picture, BOARD.x, BOARD.y, BOARD.w, BOARD.h);
      c.globalAlpha = 1;
    }
    c.strokeStyle = 'rgb(70 45 30 / 0.4)';
    c.lineWidth = 1.5;
    c.strokeRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  }

  private drawTrail(trail: readonly { t: number; x: number; y: number }[], colour: string, now: number): void {
    const { c } = this;
    c.strokeStyle = colour;
    c.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const [a, b] = [trail[i - 1]!, trail[i]!];
      const fresh = Math.max(0, 1 - (now - b.t) / TRAIL_MS);
      c.globalAlpha = fresh * 0.6;
      c.lineWidth = 4 + 22 * fresh;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  /** Light that runs over the finished picture. */
  private drawShine(age: number): void {
    const { c } = this;
    const x = BOARD.x - 260 + (BOARD.w + 520) * age;
    const g = c.createLinearGradient(x - 130, 0, x + 130, 60);
    g.addColorStop(0, 'rgb(255 255 255 / 0)');
    g.addColorStop(0.5, 'rgb(255 255 255 / 0.75)');
    g.addColorStop(1, 'rgb(255 255 255 / 0)');
    c.fillStyle = g;
    c.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  }

  /** A hand with its name. Outside the picture it waits at the edge, on the side where it is. */
  private drawHand(hand: Hand, at: { x: number; y: number }): void {
    const { c, camera, box } = this;
    const size = Math.max(15, Math.min(30, box.h / 38));
    const x = (at.x - camera.x) * camera.scale;
    const y = (at.y - camera.y) * camera.scale;
    c.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    const name = this.on.name(hand);
    const colour = this.on.colours[hand]!;
    const [w, h] = [c.measureText(name).width + size * 1.1, size * 1.55];
    const outside = x < 0 || y < 0 || x > box.w || y > box.h;
    const [px, py] = [Math.min(box.w - w / 2 - 6, Math.max(w / 2 + 6, x)), Math.min(box.h - h - 6, Math.max(6, outside ? y - h / 2 : y + size * 1.3))];
    c.fillStyle = colour;
    c.strokeStyle = '#1a1210';
    c.lineWidth = 2.5;
    if (outside) {
      const turn = Math.atan2(y - py - h / 2, x - px);
      c.save();
      c.translate(px, py + h / 2);
      // Out of the pill, towards the hand.
      const reach = Math.min(Math.abs((w / 2) / (Math.cos(turn) || 1e-6)), Math.abs((h / 2) / (Math.sin(turn) || 1e-6)));
      c.rotate(turn);
      c.beginPath();
      c.moveTo(reach - 3, -size * 0.45);
      c.lineTo(reach + size * 0.5, 0);
      c.lineTo(reach - 3, size * 0.45);
      c.fill();
      c.restore();
    } else {
      c.save();
      c.translate(x, y);
      c.scale(size / 13, size / 13);
      c.fill(HAND);
      c.stroke(HAND);
      c.restore();
    }
    if (hand === this.me) return;
    c.beginPath();
    c.roundRect(px - w / 2, py, w, h, h / 2);
    c.fill();
    c.stroke();
    c.fillStyle = inkOn(colour);
    c.fillText(name, px, py + h / 2 + 1);
  }
}

/** A pointing hand with its fingertip at the origin. */
const HAND = new Path2D('M0 -1.500C1.700 -1.500 2.500 -0.300 2.500 1.200V8.500L9 9.700C11 10.100 12 11.300 11.700 13.200L10.500 19.500H-0.500L-6.300 12.300C-7.400 10.900 -5.700 9.200 -4.200 10.100L-2.500 11.300V1.200C-2.500 -0.300 -1.700 -1.500 0 -1.500Z');

/** Everybody's colour, and one for the big screen's own hand. */
export function handColours(page: HTMLElement): string[] {
  const style = getComputedStyle(page);
  return [...Array.from({ length: SCREEN }, (_, seat) => style.getPropertyValue(`--player-${seat + 1}`).trim()), '#b9c2d6'];
}

/** Text that can be read on a player's colour. */
export function inkOn(colour: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  return r! * 0.3 + g! * 0.59 + b! * 0.11 > 110 ? '#1a1210' : '#fff';
}
