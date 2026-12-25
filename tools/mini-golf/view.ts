/** Draws the course: builds a hole once out of its plain shapes, then follows the balls over it. Reads state, never changes it. */
import { BALL_R, CUP_DEPTH, CUP_R, reachOf } from './ball.ts';
import { bladesAt, BLADES, inside, slopeAt, type Hole, type P2 } from './course.ts';
import { AIM_FULL, holeOf, mayPutt, secondsOf, TICKS_PER_SECOND, type GameState, type Golfer } from './game.ts';
import { basis, Painter, perspective, place, rgb, Shape, type Light, type Mesh, type Thing, type V3, type View } from './gl.ts';
import { gridFor } from './layout.ts';

export interface Look {
  /** Where the next putt is aimed, or null when nobody is there to make it. */
  aim: number | null;
  /** How far the putter has swung, in radians: along the line, forward from the ball, and to the right. */
  swing: number;
  across: number;
  /** The next swing counts. Otherwise the putter is only a shade, for practice. */
  ready: boolean;
  /** Somebody really holds it, so its follow-through is theirs too. */
  live: boolean;
  /** The power it would have if it were let go now, when that is known beforehand. */
  power: number | null;
}

export interface Frame {
  state: GameState;
  /** Fraction of a tick since `state`. */
  part: number;
  looks: readonly Look[];
  /** Since the last frame. */
  ms: number;
}

const COLORS = ['sky', 'garden', 'garden-2', 'hill', 'felt', 'felt-2', 'line', 'arrow', 'kerb', 'kerb-2', 'kerb-side', 'sand', 'sand-2', 'water', 'cup', 'cup-lining', 'post', 'post-ring', 'mill', 'mill-roof', 'blade', 'flag', 'pole', 'steel', 'grip', 'trunk', 'leaf', 'leaf-2', 'flower', 'aim'] as const;
type Colors = Record<(typeof COLORS)[number], V3>;

const KERB_W = 0.1;
const KERB_H = 0.075;
/** The garden lies lower than any green. */
const GARDEN = -0.24;
const WATER_Y = -0.05;
/** Pixels per metre of the picture on the green. */
const FINE = 180;
/** Slopes are lit as if they were this much steeper, or nobody would see them. */
const STEEPER = 2.4;
/** Never more pixels than this, and fewer where a frame takes longer than so many milliseconds: some TVs are slow, and a smooth ball matters more than a sharp tree. */
const MOST_PIXELS = 2560 * 1440;
const SLOW_MS = 38;
const FEWEST = 0.35;
const SUN: V3 = [-0.55, 1, -0.35];

/** The eye behind a ball: how far back, how high, and how far past the ball it looks. Close to the cup it looks between the two. */
const NEAR_BALL = { back: 1.85, up: 1.25, past: 1.45 };
const NEAR_CUP = { back: 1.45, up: 1.1 };
const ASIDE = 0.4;

/** From the hands to the club's head, in metres. */
const REACH = 0.9;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));

interface Built {
  hole: Hole;
  ground: Mesh;
  scenery: Mesh;
  tower: Mesh | null;
  blades: Mesh | null;
  water: Mesh | null;
  light: Light;
  /** The middle of the hole, and its size. */
  middle: V3;
  wide: number;
  long: number;
}

export class CourseView {
  private readonly canvas: HTMLCanvasElement;
  private readonly painter: Painter;
  private readonly c: Colors;
  private readonly players: readonly V3[];
  private readonly ball: Mesh;
  private readonly dot: Mesh;
  private readonly club: Mesh;
  private readonly flag: Mesh;
  private built: Built | null = null;
  private seconds = 0;
  /** Where each view's eye is and what it looks at. */
  private readonly eyes: ({ eye: V3; at: V3 } | undefined)[] = [];
  /** How each ball has turned, and where it was. */
  private readonly rolled: ({ x: number; z: number; turned: [V3, V3, V3] } | undefined)[] = [];
  private flagUp = 0;
  /** The share of the screen's pixels it can afford, and how long frames have been taking. */
  private sharp = 1;
  private pace = 16;
  private frames = 0;

  /** Null where there is no WebGL to draw with. */
  static on(canvas: HTMLCanvasElement): CourseView | null {
    const painter = Painter.on(canvas);
    return painter && new CourseView(canvas, painter);
  }

  private constructor(canvas: HTMLCanvasElement, painter: Painter) {
    this.canvas = canvas;
    this.painter = painter;
    const css = getComputedStyle(canvas);
    const read = (name: string) => rgb(css.getPropertyValue(name).trim());
    this.c = Object.fromEntries(COLORS.map((n) => [n, read(`--mg-${n}`)])) as Colors;
    this.players = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => read(`--player-${n}`));
    const { c } = this;
    this.ball = painter.mesh(new Shape().ball([0, 0, 0], 1, c.line, 16));
    this.dot = painter.mesh(new Shape().tube([0, 0, 0], 1, 1, 0.1, c.aim, { sides: 14, lid: c.aim }));
    // The head across, the shaft leaning to where the player would stand.
    this.club = painter.mesh(
      new Shape()
        .box([0, 0.006, 0], [0.15, 0.036, 0.036], c.steel)
        .quad([-0.055, 0.05, 0.008], [-0.33, 0.8, 0.008], [-0.31, 0.8, 0.008], [-0.035, 0.05, 0.008], c.steel)
        .quad([-0.045, 0.05, -0.008], [-0.32, 0.8, -0.008], [-0.32, 0.8, 0.012], [-0.045, 0.05, 0.012], c.steel)
        .quad([-0.345, 0.8, 0], [-0.44, 1.06, 0], [-0.4, 1.06, 0], [-0.295, 0.8, 0], c.grip),
    );
    this.flag = painter.mesh(
      new Shape()
        .tube([0, 0, 0], 0.011, 0.011, 1, c.pole, { sides: 8 })
        .tri([0.008, 1, 0], [0.4, 0.88, 0.03], [0.008, 0.74, 0], c.flag, [0, 0.3, -1], [0, 0.3, -1], [0, 0.3, -1]),
    );
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const ratio = this.sharp * Math.min(2, devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / Math.max(1, w * h)));
    this.canvas.width = Math.max(1, Math.round(w * ratio));
    this.canvas.height = Math.max(1, Math.round(h * ratio));
  }

  /** Fewer pixels, a step at a time, until this device keeps up. */
  private keepUp(ms: number): void {
    this.pace += (ms - this.pace) * 0.12;
    if (++this.frames < 20 || this.pace < SLOW_MS || this.sharp <= FEWEST) return;
    this.sharp = Math.max(FEWEST, this.sharp * 0.75);
    this.frames = 0;
    this.resize();
  }

  /** A new game or hole: every eye starts from above again. */
  forget(): void {
    this.eyes.length = this.rolled.length = 0;
  }

  draw(f: Frame): void {
    const { state: s } = f;
    this.seconds += f.ms / 1000;
    this.keepUp(f.ms);
    const hole = holeOf(s);
    if (this.built?.hole !== hole) this.build(hole);
    const built = this.built!;

    const together = s.config.mode === 'together' && s.phase === 'playing';
    const panes = together ? s.golfers.map((_, who) => who) : [s.up];
    const { cols, rows } = gridFor(panes.length, this.canvas.clientWidth, this.canvas.clientHeight);
    const [w, h] = [this.canvas.width / cols, this.canvas.height / rows];
    const ground = this.ground(built, s, f.part);
    const balls = s.golfers.map((g, who) => this.rolling(g, who, f.part, hole));

    // A ball on its way in, and the flag is out of the way.
    const near = s.golfers.some((g) => g.phase === 'rolling' && Math.hypot(g.ball.x - hole.cup[0], g.ball.z - hole.cup[1]) < 0.9) || s.golfers.some((g) => g.phase === 'read' && g.result === 'holed');
    this.flagUp = clamp(this.flagUp + (near ? 1 : -1) * (f.ms / 260));
    const flag: Thing = { mesh: this.flag, at: place(this.on(hole, hole.cup, this.flagUp * 0.5)), alpha: 1 - ease(this.flagUp), light: this.flagUp > 0.5 };

    const shaded: Thing[] = [...ground, flag];
    const views = panes.map((who, i): View => {
      const box = { x: Math.round((i % cols) * w), y: Math.round((rows - 1 - Math.floor(i / cols)) * h), w: Math.round(w), h: Math.round(h) };
      const aspect = w / h;
      // At least so much from side to side, or a tall view would only see its own ball.
      const tall = Math.max(0.42, 0.36 / aspect);
      const { eye, at } = (this.eyes[i] = this.follow(this.eyes[i], f, who, tall, aspect));
      const things: Thing[] = ground.filter((t) => t.mesh !== built.tower && t.mesh !== built.blades);
      // The windmill stands aside once the ball is through.
      const hidden = hole.mill && eye[2] < hole.mill.at[1] + hole.mill.depth && s.golfers[who]!.ball.z > hole.mill.at[1] && s.phase === 'playing';
      if (!hidden) things.push(...ground.filter((t) => t.mesh === built.tower || t.mesh === built.blades));
      for (const [n, g] of s.golfers.entries()) {
        const mine = n === who;
        if (!this.shown(s, g, mine)) continue;
        things.push(balls[n]!);
        if (!shaded.includes(balls[n]!)) shaded.push(balls[n]!);
      }
      const extra = s.phase === 'playing' ? this.address(s, who, f.looks[who]!, f.part) : [];
      things.push(...extra);
      // In somebody else's view it would be the shadow of a putter that isn't there.
      if (panes.length === 1) shaded.push(...extra);
      things.push(flag);
      return { camera: perspective(eye, at, tall, aspect, 0.08, 90), box, things };
    });
    this.painter.draw(views, shaded, built.light, this.c.sky, this.seconds);
  }

  /** Your own ball always, the others' once they have left the tee, and none that is home. */
  private shown(s: GameState, g: Golfer, mine: boolean): boolean {
    if (g.phase === 'done' || (g.phase === 'read' && (g.result === 'water' || (g.result === 'picked' && g.ball.state === 'wet')))) return false;
    return (mine && s.phase === 'playing') || g.putts > 0;
  }

  private on(hole: Hole, [x, z]: P2, up = 0): V3 {
    return [x, hole.height(x, z) + up, z];
  }

  // ---------- The eye ----------

  private follow(was: { eye: V3; at: V3 } | undefined, { state: s, looks, ms }: Frame, who: number, tall: number, aspect: number): { eye: V3; at: V3 } {
    const { middle, wide, long, hole } = this.built!;
    const g = s.golfers[who]!;
    let to: { eye: V3; at: V3 };
    if (s.phase !== 'playing' || g.phase === 'done') {
      // All of the hole, from above the tee, drifting a little.
      const pitch = 0.8;
      const d = 1.12 * Math.max((long * Math.sin(pitch)) / 2 / tall, (wide / 2 + 0.3) / (tall * aspect)) + (long * Math.cos(pitch)) / 2;
      const turn = 0.16 * Math.sin(this.seconds * 0.35);
      to = { eye: [middle[0] + Math.sin(turn) * d * Math.cos(pitch), d * Math.sin(pitch), middle[2] - Math.cos(turn) * d * Math.cos(pitch)], at: middle };
      if (!was) return to;
    } else {
      const [x, z] = [g.ball.x, g.ball.z];
      const cup = Math.hypot(x - hole.cup[0], z - hole.cup[1]);
      const close = g.phase === 'rolling' || g.phase === 'read' ? 1 - ease((cup - 0.4) / 1.4) : 0;
      const [back, up, past] = [mix(NEAR_BALL.back, NEAR_CUP.back, close), mix(NEAR_BALL.up, NEAR_CUP.up, close), NEAR_BALL.past];
      // The line may go a little to the side. Beyond that the eye comes around with it.
      const aside = g.phase === 'ready' ? (looks[who]?.aim ?? 0) * AIM_FULL : 0;
      const facing = g.heading + Math.sign(aside) * Math.max(0, Math.abs(aside) - ASIDE);
      const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
      const y = hole.height(x, z);
      to = { eye: [x - sin * back, y + up, z - cos * back], at: [mix(x + sin * past, (x + hole.cup[0]) / 2, close), y, mix(z + cos * past, (z + hole.cup[1]) / 2, close)] };
    }
    if (!was) return to;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = still ? 1 : 1 - Math.exp(-ms / (g.phase === 'rolling' ? 170 : 330));
    const glide = (a: V3, b: V3): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    return { eye: glide(was.eye, to.eye), at: glide(was.at, to.at) };
  }

  // ---------- What moves ----------

  private rolling(g: Golfer, who: number, part: number, hole: Hole): Thing {
    const ahead = g.phase === 'rolling' ? part / TICKS_PER_SECOND : 0;
    const [x, z] = [g.ball.x + g.ball.vx * ahead, g.ball.z + g.ball.vz * ahead];
    const was = this.rolled[who];
    const turned: [V3, V3, V3] = was?.turned ?? [[0.9, 0.42, 0], [-0.42, 0.9, 0], [0, 0, 1]];
    const far = was ? Math.hypot(x - was.x, z - was.z) : 0;
    if (was && far > 1e-5 && far < 0.5) {
      const [dx, dz] = [(x - was.x) / far, (z - was.z) / far];
      const [sin, cos] = [Math.sin(far / BALL_R), Math.cos(far / BALL_R)];
      turned.forEach((v, i) => {
        const along = v[0] * dx + v[2] * dz;
        const to = along * cos + v[1] * sin;
        turned[i] = [v[0] + (to - along) * dx, v[1] * cos - along * sin, v[2] + (to - along) * dz];
      });
    }
    this.rolled[who] = { x, z, turned };
    const size = (v: V3): V3 => [v[0] * BALL_R, v[1] * BALL_R, v[2] * BALL_R];
    const inCup = g.ball.state === 'in';
    const y = (inCup ? hole.height(...hole.cup) : hole.height(x, z)) + BALL_R - g.ball.drop;
    return { mesh: this.ball, at: basis(size(turned[0]), size(turned[1]), size(turned[2]), [x, y, z]), paint: 'ball', tint: this.players[who]! };
  }

  /** The putter behind the ball, and the line it is aimed along. */
  private address(s: GameState, who: number, look: Look, part: number): Thing[] {
    const g = s.golfers[who]!;
    const hole = holeOf(s);
    /** Hanging from hands that stay over the ball. */
    const club = (from: P2, angle: number, swing: number, across: number, alpha: number): Thing => {
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const [sa, ca, sb, cb] = [Math.sin(swing), Math.cos(swing), Math.sin(across), Math.cos(across)];
      const turn = (x: number, y: number, z: number): V3 => [x * cos + z * sin, y, z * cos - x * sin];
      const up = turn(-sb, cb * ca, -cb * sa);
      const behind = BALL_R + 0.03;
      const hands = this.on(hole, [from[0] - sin * behind, from[1] - cos * behind], REACH);
      const at: V3 = [hands[0] - up[0] * REACH, hands[1] - up[1] * REACH, hands[2] - up[2] * REACH];
      return { mesh: this.club, at: basis(turn(cb, sb * ca, -sb * sa), up, turn(0, sa, ca), at), alpha, light: alpha < 1 };
    };
    if (g.phase === 'rolling') {
      // It swings through, and is taken away.
      const t = (s.tick + part - g.since) / TICKS_PER_SECOND;
      if (t >= 1) return [];
      const alpha = 1 - ease((t - 0.5) / 0.5);
      return [look.live ? club(g.from, g.heading, look.swing, look.across, alpha) : club(g.from, g.heading, 0.55 * Math.sin((Math.min(1, t * 2) * Math.PI) / 2), 0, alpha)];
    }
    if (!mayPutt(s, who) || look.aim === null) return [];
    const angle = g.heading + look.aim * AIM_FULL;
    const at: P2 = [g.ball.x, g.ball.z];
    const reach = look.power === null ? 1.7 : clamp(reachOf(look.power), 0.15, 9);
    const sure = look.live ? look.ready : look.swing !== 0;
    const count = Math.ceil(reach / 0.16);
    const line = Array.from({ length: count }, (_, i): Thing => {
      const d = 0.13 + i * 0.16;
      const p: P2 = [at[0] + Math.sin(angle) * d, at[1] + Math.cos(angle) * d];
      const r = 0.017 * (1 - (0.5 * i) / count);
      return { mesh: this.dot, at: place(this.on(hole, p, 0.008), r, r, r), paint: 'glow', tint: sure ? this.players[who]! : this.c.aim, alpha: 1 - (0.75 * i) / count, light: true };
    });
    return [...line, club(at, angle, look.swing, look.across, look.live && !look.ready ? 0.55 : 1)];
  }

  private ground(b: Built, s: GameState, part: number): Thing[] {
    const things: Thing[] = [{ mesh: b.scenery }, { mesh: b.ground, paint: 'green' }];
    if (b.water) things.push({ mesh: b.water, paint: 'water', light: true });
    if (b.tower) things.push({ mesh: b.tower });
    if (b.blades) {
      const { at: [x, z] } = b.hole.mill!;
      const a = bladesAt(secondsOf(s.tick + part));
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      things.push({ mesh: b.blades, paint: 'glow', at: basis([cos, sin, 0], [-sin, cos, 0], [0, 0, 1], [x, HUB, z - 0.09]) });
    }
    return things;
  }

  // ---------- Building a hole ----------

  private build(hole: Hole): void {
    const { painter, c } = this;
    if (this.built) for (const m of [this.built.ground, this.built.scenery, this.built.tower, this.built.blades, this.built.water]) if (m) painter.free(m);
    this.forget();
    const xs = hole.outline.map((p) => p[0]);
    const zs = hole.outline.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs) - 0.05, Math.max(...xs) + 0.05, Math.min(...zs) - 0.05, Math.max(...zs) + 0.05];
    const [wide, long] = [x1 - x0, z1 - z0];

    const ground = new Shape();
    const [nx, nz] = [Math.ceil(wide / 0.08), Math.ceil(long / 0.08)];
    const at = (i: number, j: number): V3 => this.on(hole, [x0 + (wide * i) / nx, z0 + (long * j) / nz]);
    const up = ([x, , z]: V3): V3 => {
      const [sx, sz] = slopeAt(hole, x, z);
      const n = Math.hypot(sx * STEEPER, 1, sz * STEEPER);
      return [(-sx * STEEPER) / n, 1 / n, (-sz * STEEPER) / n];
    };
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const middle: P2 = [x0 + (wide * (i + 0.5)) / nx, z0 + (long * (j + 0.5)) / nz];
        if (!inside(hole.outline, ...middle) && edgeOf(hole, middle) > 0.1) continue;
        const [p, q, r, t] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
        ground.tri(p, q, r, c.felt, up(p), up(q), up(r)).tri(p, r, t, c.felt, up(p), up(r), up(t));
      }
    painter.lay(this.picture(hole, x0, z0, wide, long), [x0, z0, wide, long], [hole.cup[0], hole.cup[1], CUP_R]);

    const scenery = new Shape();
    this.kerb(scenery, hole, hole.outline, true);
    for (const block of hole.blocks) this.kerb(scenery, hole, block, false);
    for (const { at: p, r } of hole.posts) {
      const foot = this.on(hole, p, -0.02);
      scenery.tube(foot, r, r, 0.17, c.post, { lid: c.post });
      scenery.tube([foot[0], foot[1] + 0.05, foot[2]], r + 0.008, r + 0.008, 0.06, c['post-ring'], { lid: c['post-ring'] });
    }
    const cup = this.on(hole, hole.cup);
    const deep = CUP_DEPTH + 0.04;
    scenery.tube([cup[0], cup[1] - deep, cup[2]], CUP_R, CUP_R, deep - 0.03, c.cup, { inward: true, sides: 32 });
    scenery.tube([cup[0], cup[1] - 0.03, cup[2]], CUP_R, CUP_R, 0.03, c['cup-lining'], { inward: true, sides: 32 });
    scenery.tube([cup[0], cup[1] - deep - 0.01, cup[2]], CUP_R, CUP_R, 0.01, c.cup, { lid: c.cup });
    for (const [x, z, way] of hole.water ? DUCKS : []) {
      const front = (d: number, y: number): V3 => [x + Math.sin(way) * d, WATER_Y + y, z + Math.cos(way) * d];
      scenery.ball(front(0, 0.03), 0.09, c.blade, 10, 0.7).ball(front(0.07, 0.125), 0.052, c.blade, 10).ball(front(0.125, 0.115), 0.022, c.post, 6, 0.6).ball(front(-0.09, 0.06), 0.035, c.blade, 6);
    }
    this.garden(scenery, hole, (x0 + x1) / 2, (z0 + z1) / 2);

    this.built = {
      hole,
      ground: painter.mesh(ground),
      scenery: painter.mesh(scenery),
      ...this.windmill(hole),
      water: hole.water ? painter.mesh(new Shape().quad([x0, WATER_Y, z0], [x0, WATER_Y, z1], [x1, WATER_Y, z1], [x1, WATER_Y, z0], c.water)) : null,
      light: { from: SUN, on: [(x0 + x1) / 2, 0, (z0 + z1) / 2], half: Math.max(wide, long) / 2 + 0.9 },
      middle: [(x0 + x1) / 2, 0, (z0 + z1) / 2],
      wide,
      long,
    };
  }

  /** What is painted on the green: squares of felt, arrows downhill, sand, the tee and the edge of the cup. */
  private picture(hole: Hole, x0: number, z0: number, wide: number, long: number): HTMLCanvasElement {
    const { c } = this;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(wide * FINE);
    canvas.height = Math.round(long * FINE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const css = (v: V3, a = 1) => `rgb(${v.map((n) => Math.round(n * 255)).join(' ')} / ${a})`;
    ctx.scale(FINE, FINE);
    ctx.translate(-x0, -z0);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const p of hole.outline) ctx.lineTo(...p);
    ctx.closePath();
    ctx.lineWidth = 0.08;
    ctx.strokeStyle = ctx.fillStyle = css(c.felt);
    ctx.stroke();
    ctx.fill();
    ctx.globalCompositeOperation = 'source-atop';
    const square = 0.4;
    ctx.fillStyle = css(c['felt-2']);
    for (let i = Math.floor(x0 / square); i * square < x0 + wide; i++) for (let j = Math.floor(z0 / square); j * square < z0 + long; j++) if ((i + j) & 1) ctx.fillRect(i * square, j * square, square, square);

    ctx.lineWidth = 0.028;
    for (let x = x0 + 0.2; x < x0 + wide; x += 0.4)
      for (let z = z0 + 0.2; z < z0 + long; z += 0.4) {
        const [sx, sz] = slopeAt(hole, x, z);
        const steep = Math.hypot(sx, sz);
        if (steep < 0.035 || Math.hypot(x - hole.cup[0], z - hole.cup[1]) < 0.2) continue;
        ctx.save();
        ctx.translate(x, z);
        ctx.rotate(Math.atan2(-sz, -sx));
        ctx.strokeStyle = css(c.arrow, clamp(0.25 + steep * 2, 0, 0.85));
        const size = 0.05 + 0.05 * clamp(steep / 0.3);
        ctx.beginPath();
        ctx.moveTo(-size * 0.5, -size);
        ctx.lineTo(size * 0.5, 0);
        ctx.lineTo(-size * 0.5, size);
        ctx.stroke();
        ctx.restore();
      }

    ctx.fillStyle = ctx.strokeStyle = css(c.line);
    ctx.lineWidth = 0.018;
    const [tx, tz] = hole.tee;
    ctx.strokeRect(tx - 0.28, tz - 0.16, 0.56, 0.32);
    ctx.beginPath();
    ctx.arc(...hole.cup, CUP_R + 0.014, 0, 2 * Math.PI);
    ctx.fill();

    const { sand, water } = hole;
    if (sand || water) {
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const colors = [c.sand, c['sand-2']].map((v) => v.map((n) => n * 255));
      for (let j = 0, o = 0; j < canvas.height; j++)
        for (let i = 0; i < canvas.width; i++, o += 4) {
          const [x, z] = [x0 + (i + 0.5) / FINE, z0 + (j + 0.5) / FINE];
          if (water?.(x, z)) image.data[o + 3] = 0;
          else if (sand?.(x, z) && image.data[o + 3]) image.data.set(colors[((i * 7919) ^ (j * 104729)) % 11 === 0 ? 1 : 0]!, o);
        }
      ctx.putImageData(image, 0, 0);
    }
    return canvas;
  }

  /** Striped wood around the green, or a solid block standing on it. It follows the ground up and down. */
  private kerb(into: Shape, hole: Hole, points: readonly P2[], around: boolean): void {
    const { c } = this;
    const n = points.length;
    const area = points.reduce((sum, p, i) => sum + p[0] * points[(i + 1) % n]![1] - points[(i + 1) % n]![0] * p[1], 0);
    const outward = Math.sign(area) * (around ? 1 : -1);
    const normal = (i: number): P2 => {
      const [a, b] = [points[(i + n) % n]!, points[(i + 1 + n) % n]!];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(outward * (b[1] - a[1])) / d, (-outward * (b[0] - a[0])) / d];
    };
    // Corners meet at an angle, so the far edge is where both sides' far edges cross.
    const far = points.map((p, i): P2 => {
      const [m, o] = [normal(i - 1), normal(i)];
      const k = KERB_W / (1 + m[0] * o[0] + m[1] * o[1]);
      return [p[0] + (m[0] + o[0]) * k, p[1] + (m[1] + o[1]) * k];
    });
    const high = around ? KERB_H : BLOCK_H;
    let stripe = 0;
    points.forEach((a, i) => {
      const [b, fa, fb] = [points[(i + 1) % n]!, far[i]!, far[(i + 1) % n]!];
      const pieces = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3));
      for (let k = 0; k < pieces; k++) {
        const between = (p: P2, q: P2, t: number): P2 => [mix(p[0], q[0], t), mix(p[1], q[1], t)];
        const [t, u] = [k / pieces, (k + 1) / pieces];
        const [p, q, fp, fq] = [between(a, b, t), between(a, b, u), between(fa, fb, t), between(fa, fb, u)];
        const [hp, hq] = [hole.height(...p), hole.height(...q)];
        const color = stripe++ & 1 ? c.kerb : c['kerb-2'];
        const v = (o: P2, y: number): V3 => [o[0], y, o[1]];
        const facing = (from: P2, to: P2): V3 => {
          const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
          return [(to[0] - from[0]) / d, 0, (to[1] - from[1]) / d];
        };
        const wall = (m: P2, o: P2, y0: number, y1: number, y2: number, y3: number, out: V3, paint: V3) => into.tri(v(m, y0), v(m, y1), v(o, y3), paint, out, out, out).tri(v(m, y0), v(o, y3), v(o, y2), paint, out, out, out);
        wall(p, q, hp - 0.06, hp + high, hq - 0.06, hq + high, facing(fp, p), color);
        if (!around) continue;
        const level: V3 = [0, 1, 0];
        into.tri(v(p, hp + high), v(fp, hp + high), v(fq, hq + high), color, level, level, level).tri(v(p, hp + high), v(fq, hq + high), v(q, hq + high), color, level, level, level);
        wall(fp, fq, GARDEN, hp + high, GARDEN, hq + high, facing(p, fp), c['kerb-side']);
      }
      if (!around && i > 1) {
        const top = (p: P2): V3 => this.on(hole, p, high);
        into.tri(top(points[0]!), top(points[i - 1]!), top(a), c.kerb, [0, 1, 0], [0, 1, 0], [0, 1, 0]);
      }
    });
  }

  private windmill(hole: Hole): Pick<Built, 'tower' | 'blades'> {
    if (!hole.mill) return { tower: null, blades: null };
    const { c } = this;
    const { at: [x, z], depth, gate } = hole.mill;
    const mid = z + depth / 2;
    const tower = new Shape()
      .box([x, BLOCK_H, mid], [gate + 0.62, 0.05, depth], c['mill-roof'])
      .tube([x, BLOCK_H + 0.05, mid], 0.4, 0.27, 0.72, c.mill, { sides: 8 })
      .tube([x, BLOCK_H + 0.77, mid], 0.33, 0.02, 0.3, c['mill-roof'], { sides: 8 })
      .box([x, BLOCK_H + 0.12, mid - 0.37], [0.16, 0.2, 0.05], c['mill-roof']);
    const blades = new Shape().ball([0, 0, -0.02], 0.055, c['mill-roof'], 8);
    for (let i = 0; i < BLADES; i++) {
      const a = (i / BLADES) * 2 * Math.PI;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const p = (r: number, side: number, zz: number): V3 => [sin * r + cos * side, -cos * r + sin * side, zz];
      const sail = (from: number, half: number, zz: number, color: V3) => {
        const [k, l, m, o] = [p(from, -half, zz), p(HUB - 0.04, -half, zz), p(HUB - 0.04, half, zz), p(from, half, zz)];
        blades.quad(k, l, m, o, color);
      };
      sail(0.2, 0.1, 0, c.blade);
      for (const zz of [-0.008, 0.008]) sail(0, 0.016, zz, c['mill-roof']);
    }
    // The axle reaches the tower.
    blades.box([0, -0.02, 0.12], [0.04, 0.04, 0.26], c['mill-roof']);
    return { tower: this.painter.mesh(tower), blades: this.painter.mesh(blades) };
  }

  /** Grass, round trees and hills, out of the way of the eye. */
  private garden(into: Shape, hole: Hole, cx: number, cz: number): void {
    const { c } = this;
    into.tube([cx, GARDEN - 1, cz], 60, 60, 1, c.garden, { sides: 48, lid: c.garden });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      const r = 6 + ((i * 37) % 7);
      into.ball([cx + Math.sin(a) * (24 + (i % 3) * 3), GARDEN - r * 0.35, cz + Math.cos(a) * (24 + (i % 3) * 3)], r, c.hill, 10, 0.62);
    }
    // Spread evenly without being in rows: the golden angle.
    const spot = (i: number, r: number): P2 => [cx + Math.sin(i * 2.39996) * r, cz + Math.cos(i * 2.39996) * r];
    // Longer and shorter grass, so the lawn isn't one flat colour.
    for (let i = 0; i < 40; i++) {
      const [x, z] = spot(i, 2 + Math.sqrt(i) * 2.1);
      into.tube([x, GARDEN - 0.05, z], 0.7 + ((i * 31) % 17) / 9, 0.7 + ((i * 31) % 17) / 9, 0.052 + i * 0.0002, c.hill, { sides: 28, lid: c['garden-2'] });
    }
    for (let i = 0; i < 130; i++) {
      const [x, z] = spot(i + 0.5, 0.6 + Math.sqrt(i) * 0.62);
      if (inside(hole.outline, x, z) || edgeOf(hole, [x, z]) < 0.45) continue;
      for (let k = 0; k < 5; k++) into.tube([x + Math.sin(k * 1.9 + i) * 0.13, GARDEN, z + Math.cos(k * 1.9 + i) * 0.13], 0.004, 0.03, 0.07, i & 1 ? c.blade : c.flower, { sides: 6, lid: i & 1 ? c.blade : c.flower });
    }
    for (let i = 0; i < 46; i++) {
      const [x, z] = spot(i, 3.6 + Math.sqrt(i) * 1.55);
      if (edgeOf(hole, [x, z]) < 2.9) continue;
      const tall = 0.8 + ((i * 53) % 10) / 10;
      into.tube([x, GARDEN, z], 0.07, 0.05, tall * 0.6, c.trunk, { sides: 8 });
      into.ball([x, GARDEN + tall, z], 0.42 + ((i * 29) % 10) / 34, i & 1 ? c.leaf : c['leaf-2'], 10, 1.1);
    }
  }
}

/** How high the middle of the blades is, and the blocks either side of the gate. */
const HUB = 0.86;
const BLOCK_H = 0.26;

/** Where the ducks float, and which way they look. */
const DUCKS = [[0.58, 3.75, -2.2], [-0.62, 3.25, 0.9]] as const;

const edgeOf = (hole: Hole, at: P2): number => Math.min(...hole.outline.map((p, i) => toEdge(at, p, hole.outline[(i + 1) % hole.outline.length]!)));

function toEdge(p: P2, a: P2, b: P2): number {
  const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
  const t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez));
  return Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ez);
}
