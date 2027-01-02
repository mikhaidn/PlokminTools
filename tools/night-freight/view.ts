/** Draws a run, and throws things about when something happens in it. */
import { Sharpness } from '../../src/shared/sharpness.ts';
import { BOSSES, ENTRANCE } from './bosses.ts';
import { drawBoss, drawEngine, drawFoe, drawGhost, drawParcel, lureOf } from './cast.ts';
import { Fx } from './fx.ts';
import { cut, dot, faint, glow, hash, readColours, shape, type Colours } from './look.ts';
import { H, W } from './rules.ts';
import { ghostAt, LAMP_FOR, LAMP_HIGH, LAMP_ON } from './run.ts';
import { PASS_TICKS, PASSERS, Sky, type Passer } from './sky.ts';
import { flying, nearest, stageOf, type Ember, type Run } from './state.ts';
import { giftName } from './text.ts';

export interface Who {
  colour: string;
  /** Over the engine, when there are several. */
  name?: string;
}
/** How a boss goes. It is another one every time until all have been seen. */
const ENDINGS = ['mail', 'fireworks', 'hole'] as const;

export class NightView {
  readonly colours: Colours;
  readonly fx: Fx;
  private readonly c: CanvasRenderingContext2D;
  private readonly sky: Sky;
  private readonly sharp = new Sharpness({ mostPixels: 1920 * 1080 });
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private passer: Passer | null = null;
  private endings: (typeof ENDINGS)[number][] = [];
  private dawn = 0;
  /** Units of the page for one of the picture's, and where the picture is in the canvas. */
  scale = 1;
  private left = 0;
  private top = 0;
  /** The picture keeps clear of this much at the bottom, for a thumb. */
  under = 0;
  private size = '';

  constructor(
    private readonly canvas: HTMLCanvasElement,
    stage: HTMLElement,
  ) {
    this.c = canvas.getContext('2d')!;
    this.colours = readColours(stage);
    this.fx = new Fx(this.colours, this.calm);
    this.sky = new Sky(this.colours);
  }

  /** A place on the page, as a place in the picture. */
  placeAt(clientX: number, clientY: number): { x: number; y: number } {
    const at = this.canvas.getBoundingClientRect();
    return { x: (clientX - at.left - this.left) / this.scale, y: (clientY - at.top - this.top) / this.scale };
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const again = this.sharp.keepUp();
    const size = `${w} ${h} ${this.under}`;
    if (size === this.size && !again) return;
    this.size = size;
    const ratio = this.sharp.ratio(w, h);
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    const room = h - this.under;
    this.scale = Math.min(w / W, room / H);
    this.left = (w - W * this.scale) / 2;
    // With a thumb below, it is at the top, where the thumb isn't.
    this.top = this.under ? 0 : (room - H * this.scale) / 2;
  }

  /** What has just happened, once for every tick. */
  hear(run: Run, who: (seat: number) => Who): void {
    const { fx, colours: k } = this;
    for (const e of run.happened) {
      switch (e.k) {
        case 'boom': {
          const colour = e.what === 'engine' ? k.ember : e.what === 'boss' ? k.hot : e.what === 'moth' ? k.dust : e.what === 'puffer' ? k.bubble : e.what === 'burr' || e.what === 'porter' ? k.leaf : k.ember;
          fx.boom(e, e.size, colour);
          if (e.what === 'crate' || e.what === 'car') fx.planks(e, k.brass, e.what === 'car' ? 12 : 7);
          fx.jolt(e.what === 'moth' ? 0.6 : Math.min(9, e.size * 0.13));
          if (e.what === 'boss' && e.size > 100) this.ending(e);
          break;
        }
        case 'hit':
          fx.sparks(e, 2, k.lamp, 0.12);
          break;
        case 'fire':
          if (e.what === 'rocket') fx.steam(e, k.paper, 2);
          break;
        case 'parcel':
          fx.sparks(e, 7, k.lamp, 0.12, 'star');
          fx.say(giftName(e.held), e, k.lamp);
          break;
        case 'open': {
          const { colour } = who(e.seat);
          fx.ring(e, 46, colour);
          fx.sparks(e, 14, colour, 0.18, 'star');
          fx.letters(e, 5);
          if (e.gift !== 'whistle') break;
          fx.ring(e, 560, k.paper, 900);
          fx.ring(e, 420, colour, 760);
          fx.ring(e, 250, k.lamp, 620);
          for (let i = 0; i < 26; i++) fx.steam({ x: e.x + hash(i) * 40 - 20, y: e.y - 14 - hash(i + 9) * 20 }, k.paper, 9);
          fx.letters(e, 24, 0.34);
          fx.light(0.55);
          fx.jolt(6);
          break;
        }
        case 'uncouple':
          fx.light(0.2);
          fx.jolt(5);
          break;
        case 'derail':
          fx.letters(e, 16, 0.28);
          fx.planks(e, k.iron, 14);
          fx.light(0.5);
          fx.jolt(10);
          break;
        case 'bump':
          fx.sparks(e, 4, k.lamp, 0.14);
          break;
        case 'stage':
          this.passer = null;
          break;
        case 'bell':
          fx.jolt(2.5);
          break;
        case 'odd':
          if (e.what === 'letters') fx.rain(60);
          break;
        case 'clear':
          fx.rain(34);
          break;
        case 'done':
          fx.rain(140);
      }
    }
  }

  private ending(at: { x: number; y: number }): void {
    if (!this.endings.length) this.endings = [...ENDINGS].sort(() => Math.random() - 0.5);
    const { fx, colours: k } = this;
    fx.light(0.9);
    fx.jolt(14);
    switch (this.endings.pop()!) {
      case 'mail':
        // All the letters that never got there.
        fx.letters(at, 110, 0.42);
        fx.rain(50);
        break;
      case 'fireworks':
        [k.red, k.lamp, k.bubble, k.leaf, k.dust, k.hot].forEach((colour, i) => {
          const spot = { x: at.x - 190 + hash(i + 3) * 250, y: 40 + hash(i + 7) * 170 };
          setTimeout(() => {
            fx.ring(spot, 70, colour);
            fx.sparks(spot, 34, colour, 0.24, 'star');
            fx.jolt(4);
          }, i * 190);
        });
        break;
      case 'hole':
        for (let i = 0; i < 7; i++) setTimeout(() => fx.ring(at, 90 + i * 70, i % 2 ? k.bubble : k.paper, 800), i * 90);
        fx.sparks(at, 60, k.bubble, 0.5);
    }
  }

  /** `part` is how far it is from the last tick to the next, 0 to 1. */
  draw(run: Run, who: (seat: number) => Who, ms: number, part = 1): void {
    this.fit();
    // A page that isn't laid out yet, or a frame that is hidden.
    if (!this.canvas.width || this.scale <= 0) return;
    const { c, colours: k, fx } = this;
    const stage = stageOf(run);
    const air = k.air[stage.id];
    const ratio = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    const t = run.t;
    fx.step(ms);
    this.dawn = run.phase === 'done' ? Math.min(1, this.dawn + ms / 4500) : 0;

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = k.ink;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const s = this.scale * ratio;
    c.setTransform(s, 0, 0, s, this.left * ratio, this.top * ratio);
    c.save();
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    if (fx.shake > 0.2) c.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);

    const along = run.at + (part - 1) * stage.pace;
    this.sky.draw(c, stage, along + run.stage * 9000, t, s, this.passing(run), this.dawn);
    this.sky.ground(c, stage, along, t);
    fx.draw(c, true);

    for (const l of run.lamps) this.lamp(l);
    for (const f of run.foes) if (FAR_BACK.has(f.kind)) drawFoe(c, k, run, f);
    if (run.boss && (run.phase !== 'fell' || run.since < 150)) drawBoss(c, k, run.boss, t, nearest(run, run.boss));
    for (const f of run.foes) if (!FAR_BACK.has(f.kind)) drawFoe(c, k, run, f);
    for (const p of run.parcels) drawParcel(c, k, p.x, p.y, p.t);
    const ghost = run.odd?.what === 'ghost' ? ghostAt(run.odd.t) : null;
    if (ghost) drawGhost(c, k, ghost, t);
    this.shots(run);
    for (const e of run.engines) {
      if (e.down !== 0) continue;
      const { colour, name } = who(e.seat);
      if (t % 5 === 0 && part > 0) fx.steam({ x: e.x + 7, y: e.y - 13 }, k.paper, 2.4);
      const safe = e.mercy > 0 && run.phase !== 'clear';
      drawEngine(c, k, e, t, colour, safe && Math.floor(t / 4) % 2 ? 0.4 : 1);
      if (name) this.tag(name, e.x, e.y, colour);
    }
    for (const e of run.embers) this.ember(e);
    if (run.boss?.dark) this.darkness(run, run.boss.dark);
    fx.draw(c, false);
    this.edge(air.high);
    fx.veil(c);
    c.restore();
    if (run.phase === 'boss') this.bar(run);
  }

  /** Once on every stretch somebody goes by, far away. Which one, and when, is another matter every night. */
  private passing(run: Run): Passer | null {
    const first = 500 + hash(run.seed + run.stage * 3) * 1400;
    if (!this.passer && run.phase === 'fly' && run.t > first && run.t < first + 30) this.passer = { kind: PASSERS[Math.floor(hash(run.seed * 3 + run.stage) * PASSERS.length)]!, t: 0 };
    if (this.passer) {
      this.passer.t = run.t - first;
      if (this.passer.t > (this.passer.kind === 'wink' ? 240 : PASS_TICKS) || this.passer.t < 0) this.passer = null;
    }
    return this.passer;
  }

  private shots(run: Run): void {
    const { c, colours: k } = this;
    for (const s of run.shots) {
      if (s.kind === 'beam') {
        glow(c, k.bubble, s.x - 10, s.y, 16, 0.8);
        c.fillStyle = k.bubble;
        c.fillRect(s.x - 34, s.y - 2.4, 40, 4.8);
        c.fillStyle = k.paper;
        c.fillRect(s.x - 30, s.y - 1, 36, 2);
      } else if (s.kind === 'rocket') {
        glow(c, k.ember, s.x, s.y, 10, 0.8);
        const a = Math.atan2(s.vy, s.vx);
        const [x, y] = [Math.cos(a), Math.sin(a)];
        shape(c, [[s.x + x * 6, s.y + y * 6], [s.x - x * 4 - y * 2.6, s.y - y * 4 + x * 2.6], [s.x - x * 4 + y * 2.6, s.y - y * 4 - x * 2.6]]);
        cut(c, k.red, k.ink, 1);
        if (s.t % 2 === 0) this.fx.sparks({ x: s.x - x * 6, y: s.y - y * 6 }, 1, k.lamp, 0.05);
      } else {
        const ghost = s.kind === 'ghost';
        glow(c, ghost ? k.ghost : k.lamp, s.x, s.y, s.kind === 'glim' ? 7 : 9, 0.75);
        const len = s.kind === 'glim' ? 3 : 5.5;
        const v = Math.hypot(s.vx, s.vy);
        shape(c, [[s.x - (s.vx / v) * len, s.y - (s.vy / v) * len], [s.x + (s.vx / v) * len, s.y + (s.vy / v) * len]], false);
        c.strokeStyle = ghost ? k.ghost : k.paper;
        c.lineWidth = s.kind === 'glim' ? 2 : 2.6;
        c.lineCap = 'round';
        c.stroke();
        c.lineCap = 'butt';
      }
    }
  }

  /** Whatever can hurt has a white middle and a dark edge, on every sky. */
  private ember(e: Ember): void {
    const { c, colours: k } = this;
    const colour = k[e.look];
    glow(c, e.look === 'coal' ? k.ember : colour, e.x, e.y, e.r * 2.9, 0.85);
    dot(c, e.x, e.y, e.r + 0.5);
    cut(c, e.look === 'coal' ? k.ember : colour, k.ink, 1.1);
    dot(c, e.x, e.y, e.r * 0.5);
    c.fillStyle = k.paper;
    c.fill();
  }

  private lamp({ y, t }: { y: number; t: number }): void {
    const { c, colours: k } = this;
    if (t < LAMP_ON) {
      c.globalAlpha = 0.35 + 0.5 * (t / LAMP_ON) * Math.abs(Math.sin(t / 3));
      c.fillStyle = k.hot;
      c.fillRect(0, y - 0.8, W, 1.6);
      c.globalAlpha = 0.16;
      c.fillRect(0, y - LAMP_HIGH, W, LAMP_HIGH * 2);
    } else {
      const open = Math.min(1, (t - LAMP_ON) / 5, (LAMP_ON + LAMP_FOR - t) / 8);
      for (const [colour, high, alpha] of [[k.hot, 1.5, 0.35], [k.lamp, 1, 0.9], [k.paper, 0.55, 1]] as const) {
        c.globalAlpha = alpha;
        c.fillStyle = colour;
        c.fillRect(0, y - LAMP_HIGH * high * open, W, LAMP_HIGH * 2 * high * open);
      }
    }
    c.globalAlpha = 1;
  }

  /** Only what shines can be seen: lamps, whatever was fired, and what he carries. */
  private darkness(run: Run, dark: number): void {
    const { c, colours: k } = this;
    const shade = (this.shade ??= document.createElement('canvas'));
    const q = 0.5;
    if (shade.width !== W * q) [shade.width, shade.height] = [W * q, H * q];
    const d = shade.getContext('2d')!;
    d.setTransform(q, 0, 0, q, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    d.fillStyle = faint(k.ink, 0.94 * dark);
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x: number, y: number, r: number) => {
      const g = d.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0, 0, 0, 1)');
      g.addColorStop(0.5, 'rgba(0, 0, 0, 0.7)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      d.fillStyle = g;
      d.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (const e of flying(run)) {
      hole(e.x, e.y, 54);
      hole(e.x + 60, e.y, 46);
    }
    for (const e of run.embers) hole(e.x, e.y, 15);
    for (const s of run.shots) hole(s.x, s.y, 20);
    for (const p of run.parcels) hole(p.x, p.y, 26);
    for (const f of run.foes) hole(f.x, f.y, 24);
    if (run.boss) {
      const at = lureOf(run.boss, run.t);
      hole(at.x, at.y, 62);
    }
    c.drawImage(shade, 0, 0, W, H);
  }
  private shade: HTMLCanvasElement | null = null;

  private tag(name: string, x: number, y: number, colour: string): void {
    const { c, colours: k } = this;
    c.font = '700 8px system-ui, sans-serif';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = k.ink;
    c.lineWidth = 2.6;
    c.strokeText(name, x, y - 19);
    c.fillStyle = colour;
    c.fillText(name, x, y - 19);
  }

  /** The picture is darker at its edges, as if by lamplight. */
  private edge(colour: string): void {
    const { c } = this;
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, W * 0.62);
    g.addColorStop(0, faint(colour, 0));
    g.addColorStop(1, faint(colour, 0.5));
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }

  private bar(run: Run): void {
    const { c, colours: k } = this;
    const boss = run.boss!;
    const { name, line } = BOSSES[boss.kind];
    const into = Math.min(1, boss.t / 40);
    const wide = 190 * into;
    const y = H - 15;
    c.fillStyle = faint(k.ink, 0.75);
    c.fillRect(W / 2 - wide / 2 - 2, y - 2, wide + 4, 8);
    c.fillStyle = k.hot;
    c.fillRect(W / 2 - wide / 2, y, wide * Math.max(0, boss.hp / boss.most), 4);
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = k.ink;
    const write = (text: string, size: number, at: number, colour: string) => {
      c.font = `800 ${size}px system-ui, sans-serif`;
      c.lineWidth = size * 0.3;
      c.strokeText(text, W / 2, at);
      c.fillStyle = colour;
      c.fillText(text, W / 2, at);
    };
    write(name, 8, y - 5, k.paper);
    const shown = Math.min(1, boss.t / 20, (ENTRANCE + 30 - boss.t) / 25);
    if (shown <= 0) return;
    c.globalAlpha = shown;
    write(name, 30, H * 0.44 + (1 - shown) * 10, k.lamp);
    write(line, 12, H * 0.44 + 20, k.paper);
    c.globalAlpha = 1;
  }
}
/** These belong to the scenery, so everybody else is in front of them. */
const FAR_BACK: ReadonlySet<string> = new Set(['crusher', 'signal', 'crate']);
