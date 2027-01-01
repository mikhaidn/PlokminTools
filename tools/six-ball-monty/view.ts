/** Draws the tables as they are right now. Balls glide from place to place, so the rules only have to say where they are. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { Balls, lookOf, type Look } from './balls.ts';
import { paintHall, type Owner } from './hall.ts';
import { across, down, hall, HEAD, RAIL, ROOM, TABLE_H, TABLE_W, upClose, type Place } from './layout.ts';
import { FLIGHT, type Kind, type MatchEvent } from './match.ts';
import { chances, EIGHT, HIGH, restAt, ROW, rowOf, slots, taken, WIDE, xOf, type Piece, type Shape } from './rack.ts';
import { coming, dealtAt, heightOf, POP_TICKS, SHAPE_TICKS, SWITCH_TICKS, MS_PER_TICK, type Table } from './table.ts';
import { ordinal, SHAPE_NAMES } from './text.ts';

/** What there is to draw of one player. */
export interface Seen extends Owner {
  table: Table;
  kind: Kind;
  place: number | null;
}
export interface Scene {
  tables: readonly Seen[];
  seed: number;
  /** Rows a tick. */
  speed: number;
  tick: number;
  /** How much of this tick has passed, 0 to 1. */
  part: number;
  /** Since the last frame. */
  ms: number;
  events: readonly MatchEvent[];
  /** Balls don't move before the start. */
  waiting: boolean;
  /** Somebody won. */
  over: boolean;
  inLobby?: boolean;
  /** Played on by touch, so it is larger than the rest. */
  mine?: number | null;
}

interface Sprite {
  x: number;
  y: number;
  /** Where it set out, where it is going, and how far along it is. */
  from: { x: number; y: number };
  to: { x: number; y: number };
  gone: number;
  takes: number;
  c: number;
  turned: number;
  /** How high above the table it goes on its way, in balls. */
  hop: number;
}
interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: number;
  age: number;
}
interface Hand {
  dealt: number;
  x: number;
  y: number;
  /** In sixths of a turn, and not only from 0 to 5. */
  turn: number;
  angle: number;
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2);
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** A ball that goes one place on takes this long. */
const GLIDE_MS = 3 * MS_PER_TICK;
const SHARD_MS = 420;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** What moves on one table, from frame to frame. */
class TableView {
  private readonly sprites = new Map<number, Sprite>();
  private shards: Shard[] = [];
  private hand: Hand | null = null;
  private marks: { board: unknown; list: ReturnType<typeof chances> } = { board: null, list: [] };

  constructor(private readonly look: Look, private readonly balls: Balls) {}

  private follow(t: Table, ms: number): void {
    const { sprites } = this;
    const here = new Set<number>();
    t.board.forEach((ball, i) => {
      if (!ball) return;
      here.add(ball.id);
      const to = { x: across(xOf(i)), y: down(rowOf(i)) };
      let s = sprites.get(ball.id);
      if (!s) sprites.set(ball.id, (s = { ...to, from: to, to, gone: 1, takes: 1, c: ball.c, turned: 0, hop: 0 }));
      if (s.to.x !== to.x || s.to.y !== to.y) {
        const far = Math.hypot(to.x - s.x, to.y - s.y);
        const tricked = t.phase === 'switching';
        s.from = { x: s.x, y: s.y };
        s.to = to;
        s.gone = 0;
        s.takes = tricked ? SWITCH_TICKS * MS_PER_TICK * 0.8 : Math.max(GLIDE_MS, (far / 3) * GLIDE_MS);
        s.hop = tricked ? Math.min(1.6, far * 0.25) * (ball.id % 2 ? 1 : -1) : 0;
      }
      if (s.gone < 1) {
        s.gone = Math.min(1, s.gone + ms / s.takes);
        const k = s.hop ? ease(s.gone) : s.gone;
        const [x, y] = [s.from.x + (s.to.x - s.from.x) * k, s.from.y + (s.to.y - s.from.y) * k];
        s.turned += (x - s.x) * 2;
        s.x = x;
        s.y = y;
      } else {
        // At rest its number comes back upright.
        s.turned = Math.atan2(Math.sin(s.turned), Math.cos(s.turned)) * Math.exp(-ms / 90);
        if (Math.abs(s.turned) < 0.02) s.turned = 0;
      }
    });
    for (const [id, s] of sprites) {
      if (here.has(id)) continue;
      sprites.delete(id);
      // A ball that was let go only to be picked up again, because of a late press, doesn't break.
      if (t.piece && id >= t.piece.id && id < t.piece.id + 3) continue;
      if (t.phase === 'rolling' && this.shards.length < 160) this.burst(s);
    }
    this.shards = this.shards.filter((p) => (p.age += ms) < SHARD_MS);
    for (const p of this.shards) {
      p.x += (p.vx * ms) / 1000;
      p.y += (p.vy * ms) / 1000;
      p.vy += ms * 0.03;
    }
  }

  private burst({ x, y, c }: Sprite): void {
    for (let k = 0; k < 5; k++) {
      const way = (k / 5) * 2 * Math.PI + x * 3 + y;
      this.shards.push({ x, y, vx: Math.cos(way) * 6, vy: Math.sin(way) * 6 - 3, c, age: 0 });
    }
  }

  /** The three in hand: right under the thumb sideways, and turning the short way. */
  private carry(t: Table, piece: Piece, scene: Scene): Hand {
    let h = this.hand;
    if (!h || h.dealt !== t.dealt) h = { dealt: t.dealt, x: piece.x, y: 0, turn: piece.turn, angle: piece.turn };
    const by = ((((piece.turn - h.turn) % 6) + 9) % 6) - 3;
    h.turn += by;
    const quick = calm.matches ? 1 : 1 - Math.exp(-scene.ms / 32);
    h.angle += (h.turn - h.angle) * quick;
    h.x += (piece.x - h.x) * quick;
    const y = t.phase === 'falling' ? Math.max(restAt(t.board, piece.x, piece.turn), piece.y - (scene.waiting ? 0 : scene.speed * scene.part)) : piece.y;
    // The middle of the three, wherever its corners are.
    h.y = y + (piece.turn % 2 ? 2 / 3 : 1 / 3);
    this.hand = h;
    // They become sprites when they are let go, from exactly here.
    this.corners(h).forEach(([cx, cy], k) => {
      const at = { x: cx, y: cy };
      this.sprites.set(piece.id + k, { ...at, from: at, to: { x: NaN, y: NaN }, gone: 1, takes: 1, c: piece.colours[k]!, turned: 0, hop: 0 });
    });
    return h;
  }
  private corners({ x, y, angle }: Hand): (readonly [number, number])[] {
    const r = 1 / Math.sqrt(3);
    return [0, 2, 4].map((k) => {
      const a = ((angle + k) * Math.PI) / 3;
      return [across(x) + Math.sin(a) * r, down(y) - Math.cos(a) * r] as const;
    });
  }

  draw(g: CanvasRenderingContext2D, seen: Seen, scene: Scene): void {
    const { look, balls } = this;
    const { table: t } = seen;
    const held = t.piece !== null && t.phase !== 'out' && !scene.over;
    const playing = held && t.phase === 'falling';
    this.follow(t, scene.ms);

    g.save();
    g.beginPath();
    g.rect(RAIL, HEAD + RAIL, WIDE, TABLE_H - HEAD - 2 * RAIL);
    g.clip();
    this.drawDanger(g, t, scene);
    if (playing) this.drawMarks(g, t);
    const hand = held ? this.carry(t, t.piece!, scene) : null;
    if (playing) this.drawGhost(g, t, t.piece!);
    const lit = new Set(taken(t.board, t.groups));
    const [glow, k] = [t.groups.some((x) => x.shape), t.clock];
    t.board.forEach((ball, i) => {
      const s = ball && this.sprites.get(ball.id);
      if (!s) return;
      const pulse = lit.has(i) ? 1 + 0.09 * Math.sin((k / 24) * Math.PI * 2) : 1;
      if (lit.has(i)) {
        g.fillStyle = look.cream;
        g.beginPath();
        g.arc(s.x, s.y, 0.6, 0, 7);
        g.fill();
      }
      balls.draw(g, s.c, s.x, s.y, 0.99 * pulse, s.turned);
    });
    if (glow) this.drawOutlines(g, t);
    if (hand) {
      const corners = this.corners(hand);
      this.rack(g, corners, playing ? seen.colour : look.danger);
      corners.forEach(([x, y], n) => balls.draw(g, t.piece!.colours[n]!, x, y, 0.97));
    }
    for (const p of this.shards) {
      g.globalAlpha = 1 - p.age / SHARD_MS;
      g.fillStyle = look.balls[p.c]!;
      g.beginPath();
      g.arc(p.x, p.y, 0.17 * (1 - p.age / SHARD_MS) + 0.04, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    if (t.phase === 'out') {
      g.fillStyle = look.ink;
      g.globalAlpha = 0.62 * clamp(t.clock / 30);
      g.fillRect(RAIL, HEAD + RAIL, WIDE, TABLE_H);
      g.globalAlpha = 1;
    }
    g.restore();
    this.drawTray(g, t, scene);
    this.drawNext(g, t, scene);
    this.drawCalls(g, seen, scene);
  }

  /** The wooden triangle that holds the three together. */
  private rack(g: CanvasRenderingContext2D, corners: readonly (readonly [number, number])[], colour: string): void {
    g.lineJoin = 'round';
    g.beginPath();
    corners.forEach(([x, y]) => g.lineTo(x, y));
    g.closePath();
    for (const [width, style] of [[1.5, this.look.ink], [1.34, colour], [1.08, this.look.ink]] as const) {
      g.lineWidth = width;
      g.strokeStyle = g.fillStyle = style;
      g.stroke();
      g.fill();
    }
  }

  /** Where the three would touch down, still together. What rolls away from there is for the player to see coming. */
  private drawGhost(g: CanvasRenderingContext2D, t: Table, piece: Piece): void {
    const y = restAt(t.board, piece.x, piece.turn);
    slots(piece.turn).forEach(([dx, dy], k) => {
      g.fillStyle = g.strokeStyle = this.look.balls[piece.colours[k]!]!;
      g.beginPath();
      g.arc(across(piece.x + dx), down(y + dy), 0.4, 0, 7);
      g.globalAlpha = 0.28;
      g.fill();
      g.globalAlpha = 1;
      g.lineWidth = 0.13;
      g.stroke();
    });
  }

  /** Chalk where one more ball would finish a shape. */
  private drawMarks(g: CanvasRenderingContext2D, t: Table): void {
    if (this.marks.board !== t.board) this.marks = { board: t.board, list: chances(t.board) };
    const beat = 0.5 + 0.5 * Math.sin(performance.now() / 260);
    for (const { at, c, shape } of this.marks.list) {
      const [x, y] = [across(xOf(at)), down(rowOf(at))];
      g.strokeStyle = this.look.balls[c]!;
      g.lineWidth = 0.13;
      g.setLineDash([0.2, 0.17]);
      g.beginPath();
      g.arc(x, y, 0.4 + 0.03 * beat, 0, 7);
      g.stroke();
      g.setLineDash([]);
      sign(g, shape, x, y, 0.2);
    }
  }

  private drawOutlines(g: CanvasRenderingContext2D, t: Table): void {
    const k = clamp(t.clock / (SHAPE_TICKS * 0.45));
    g.lineCap = g.lineJoin = 'round';
    for (const { shape, outline } of t.groups) {
      if (!shape) continue;
      const points = outline.map((i) => ({ x: across(xOf(i)), y: down(rowOf(i)) }));
      if (shape !== 'line') points.push(points[0]!);
      const drawn = k * (points.length - 1);
      g.beginPath();
      points.forEach((p, n) => {
        if (n <= drawn) return void g.lineTo(p.x, p.y);
        const before = points[n - 1]!;
        const rest = drawn - (n - 1);
        if (rest > 0) g.lineTo(before.x + (p.x - before.x) * rest, before.y + (p.y - before.y) * rest);
      });
      for (const [width, style] of [[0.42, this.look.ink], [0.24, this.look.chalk]] as const) {
        g.lineWidth = width;
        g.strokeStyle = style;
        g.stroke();
      }
    }
  }

  /** The balls are close to the line. */
  private drawDanger(g: CanvasRenderingContext2D, t: Table, scene: Scene): void {
    const height = heightOf(t.board);
    if (t.phase === 'out' || t.phase === 'rolling' || height < HIGH - 1 || scene.over) return;
    g.globalAlpha = 0.28 + 0.2 * Math.sin(scene.tick / 7);
    g.fillStyle = this.look.danger;
    g.fillRect(RAIL, HEAD + RAIL, WIDE, ROOM);
    g.globalAlpha = 1;
  }

  /** What is coming lies on the far rail, until it drops. */
  private drawTray(g: CanvasRenderingContext2D, t: Table, { tick, part }: Scene): void {
    const here = t.due.filter((d) => d.at <= tick);
    const n = coming({ due: here });
    const trick = here.some((d) => d.trick);
    if (!n && !trick) return;
    const shake = 0.05 * Math.sin((tick + part) / 2);
    const shown = Math.min(n, n > 9 ? 7 : 9);
    const y = HEAD + RAIL / 2;
    for (let k = 0; k < shown; k++) this.balls.draw(g, EIGHT, RAIL + 0.5 + k, y + (k % 2 ? shake : -shake), 0.92);
    g.fillStyle = this.look.cream;
    g.strokeStyle = this.look.ink;
    g.lineJoin = 'round';
    g.lineWidth = 0.22;
    g.font = `0.86px ${this.look.loud}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const words = [n > shown ? `+${n - shown}` : '', trick ? 'switch!' : ''].filter(Boolean).join(' ');
    if (!words) return;
    g.strokeText(words, RAIL + 0.15 + shown, y + 0.05);
    g.fillText(words, RAIL + 0.15 + shown, y + 0.05);
  }

  private drawNext(g: CanvasRenderingContext2D, t: Table, { seed }: Scene): void {
    if (t.phase === 'out') return;
    const [x, y] = [TABLE_W - 1.35, 0.1 + (HEAD - 0.45) / 2];
    const three = dealtAt(seed, t.dealt);
    slots(0).forEach(([dx, dy], k) => this.balls.draw(g, three[k]!, x + dx * 0.45, y + 0.39 - dy * 0.78, 0.87));
  }

  private drawCalls(g: CanvasRenderingContext2D, { table: t, place }: Seen, { over, tick }: Scene): void {
    const middle = { x: TABLE_W / 2, y: HEAD + RAIL + ROOM + 3.4 };
    if (t.phase === 'out') {
      if (place) this.say(g, ordinal(place), '', middle.x, middle.y, 2.4, clamp(t.clock / 16), this.look.cream);
    } else if (over && place === 1) {
      this.say(g, 'Winner', '', middle.x, middle.y, 2.2 + 0.08 * Math.sin(tick / 10), 1, this.look.brass);
    } else if (t.phase === 'switching') {
      this.say(g, 'The switch!', '', middle.x, middle.y, 1.75, clamp(t.clock / 8), this.look.brass);
    } else if (t.phase === 'rolling' && t.piece && !over) {
      // Clear of the piece itself.
      const y = down(t.piece.y) + (t.piece.y > 3 ? 1.7 : -2.6);
      this.say(g, 'Locked in!', '', middle.x, y, 1.3, clamp(t.clock / 8), this.look.cream);
    } else if (t.phase === 'popping') {
      const best = t.groups.find((group) => group.shape) ?? t.groups[0]!;
      const spots = best.shape ? best.outline : best.spots;
      const y = spots.reduce((sum, i) => sum + down(rowOf(i)), 0) / spots.length;
      const again = t.chain > 1 ? `${t.chain} in a row` : '';
      const pop = clamp(t.clock / 9);
      if (best.shape) this.say(g, SHAPE_NAMES[best.shape], again, middle.x, Math.max(HEAD + RAIL + 1.6, y - 2.6), 1.9, pop, this.look.cream);
      else if (again && t.clock < POP_TICKS) this.say(g, again, '', middle.x, Math.max(HEAD + RAIL + 1.6, y - 2), 1.35, pop, this.look.cream);
    }
  }

  private say(g: CanvasRenderingContext2D, title: string, detail: string, x: number, y: number, size: number, k: number, colour: string): void {
    // It overshoots a little.
    const big = calm.matches ? 1 : k < 1 ? 0.5 + 0.62 * Math.sin((k * Math.PI) / 1.6) : 1;
    g.save();
    g.translate(x, y);
    g.scale(big, big);
    g.rotate(-0.05);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const [text, em, dy] of [[title, size, 0], [detail, size * 0.52, size * 0.82]] as const) {
      if (!text) continue;
      g.font = `${em}px ${this.look.loud}`;
      const fits = Math.min(1, (TABLE_W - 0.4) / g.measureText(text).width);
      g.font = `${em * fits}px ${this.look.loud}`;
      g.strokeStyle = this.look.ink;
      g.lineWidth = em * 0.24;
      g.strokeText(text, 0, dy);
      g.fillStyle = colour;
      g.fillText(text, 0, dy);
    }
    g.restore();
  }
}

/** The outline of a shape, small. */
export function sign(g: CanvasRenderingContext2D, shape: Shape, x: number, y: number, r: number): void {
  g.beginPath();
  if (shape === 'line') {
    g.moveTo(x - r, y);
    g.lineTo(x + r, y);
  } else {
    const n = shape === 'triangle' ? 3 : 6;
    for (let k = 0; k < n; k++) g.lineTo(x + Math.sin((k * 2 * Math.PI) / n) * r, y - Math.cos((k * 2 * Math.PI) / n) * r);
    g.closePath();
  }
  g.stroke();
}

export class HallView {
  readonly look: Look;
  private readonly balls: Balls;
  private readonly g: CanvasRenderingContext2D;
  private readonly still = document.createElement('canvas');
  private stillKey = '';
  private readonly sharp = new Sharpness();
  private views: TableView[] = [];
  private lettered = false;
  places: Place[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.look = lookOf(canvas);
    this.balls = new Balls(this.look);
    // Names are drawn once, so they wait for their letters.
    void document.fonts.load(`20px ${this.look.loud}`).finally(() => (this.lettered = true));
  }

  /** How many pixels a ball is wide on the table that is played on by touch. */
  ballOn(table: number): number {
    return this.places[table]?.u ?? 40;
  }

  /** Where the middle of that table is, across the page. */
  middleOf(table: number): number {
    const place = this.places[table];
    return this.canvas.getBoundingClientRect().left + (place ? place.left + (TABLE_W / 2) * place.u : this.canvas.clientWidth / 2);
  }

  draw(scene: Scene): void {
    const { canvas, g, still } = this;
    this.sharp.keepUp();
    const dpr = this.sharp.ratio();
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const { tables, mine = null } = scene;
    this.places = mine === null || mine >= tables.length ? hall(w, h, tables.length, scene.inLobby) : upClose(w, h, tables.length, mine);
    const key = JSON.stringify([canvas.width, canvas.height, this.lettered, this.places, tables.map((t) => [t.name, t.colour])]);
    if (key !== this.stillKey) {
      this.stillKey = key;
      still.width = canvas.width;
      still.height = canvas.height;
      const s = still.getContext('2d', { alpha: false })!;
      s.scale(dpr, dpr);
      paintHall(s, w, h, this.look, this.places, tables);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(still, 0, 0);
    if (this.views.length !== tables.length) this.views = tables.map(() => new TableView(this.look, this.balls));
    this.balls.fit(Math.max(1, ...this.places.map((p) => p.u)) * dpr);
    tables.forEach((seen, i) => {
      const { left, top, u } = this.places[i]!;
      g.setTransform(u * dpr, 0, 0, u * dpr, left * dpr, top * dpr);
      this.views[i]!.draw(g, seen, scene);
    });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const e of scene.events) if (e.kind === 'attack') this.fly(e, scene);
  }

  /** Eight-balls on their way to somebody else. */
  private fly(e: Extract<MatchEvent, { kind: 'attack' }>, { tick, part }: Scene): void {
    const [from, to] = [this.places[e.player], e.to === null ? undefined : this.places[e.to]];
    if (!from || !to) return;
    const { g } = this;
    const mean = (of: (i: number) => number) => e.spots.reduce((sum, i) => sum + of(i), 0) / e.spots.length;
    const a = { x: from.left + mean((i) => across(xOf(i))) * from.u, y: from.top + mean((i) => down(rowOf(i))) * from.u };
    for (let k = 0; k < e.balls; k++) {
      const at = clamp((tick + part - e.tick - k * 1.1) / (FLIGHT - e.balls * 1.1));
      if (at <= 0 || at >= 1) continue;
      const b = { x: to.left + (RAIL + 0.5 + (k % 9)) * to.u, y: to.top + (HEAD + RAIL / 2) * to.u };
      const go = ease(at);
      const u = from.u + (to.u - from.u) * go;
      const up = Math.sin(go * Math.PI) * (3 + (k % 3)) * u * ROW;
      this.balls.draw(g, EIGHT, a.x + (b.x - a.x) * go, a.y + (b.y - a.y) * go - up, u * (1 + 0.5 * Math.sin(go * Math.PI)), go * 9);
    }
  }
}
