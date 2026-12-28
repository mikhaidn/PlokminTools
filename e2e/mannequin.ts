import type { Page } from '@playwright/test';

/** What each of them does: stand still, clap on the beats of the camera check, swing both arms, hold both hands up, bat at every pitch that isn't wild, throw whenever the ball is theirs, take the disc in the middle, reach back and fling it, or the one at their right or left with that hand, with all of their body in it, putt every few seconds with both hands together, or hold one hand out to that side of the screen. */
export type Doing = 'stand' | 'clap' | 'swing' | 'up' | 'bat' | 'throw' | 'fling' | 'drive-right' | 'drive-left' | 'putt' | 'left' | 'right';
export interface Mannequin {
  /** Between the shoulders, 0 to 1 across the camera's own picture, and the length of the upper body in its heights. */
  x: number;
  size: number;
  doing: Doing;
}

/** The camera shows drawn people in a drawn room. They are good enough for the real tracker to find. */
export async function putMannequins(page: Page, people: readonly Mannequin[], { clapsLate = 0, light = 1 } = {}): Promise<void> {
  await page.addInitScript(
    ({ people, clapsLate, light }) => {
      const W = 640;
      const H = 360;
      const w = window as typeof window & { mannequins?: typeof people; asked?: number };
      w.mannequins = people;
      w.asked = 0;
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width: W, height: H });
      const c = canvas.getContext('2d')!;
      let beats = 0;
      let beatAt = -Infinity;
      let batAt = Infinity;
      let throwAt = -Infinity;
      /** What each of them is doing with a disc, and since when. */
      const discs: { turn: string; since: number }[] = [];
      const fists = new Set<number>();

      const SKIN = ['#e8b595', '#d9a282', '#a06a4c'];
      const SHIRTS = [['#d8604c', '#b5402f', '#7c2a1f'], ['#4fae7c', '#2f8a5c', '#1c5a3b']];
      const JEANS = ['#4a628c', '#34496b', '#1f2d45'];
      const limb = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, shades: string[]) => {
        const a = Math.atan2(y1 - y0, x1 - x0);
        const g = c.createLinearGradient(x0 + Math.sin(a) * w0, y0 - Math.cos(a) * w0, x0 - Math.sin(a) * w0, y0 + Math.cos(a) * w0);
        shades.forEach((s, i) => g.addColorStop(i / 2, s));
        c.fillStyle = g;
        c.beginPath();
        c.arc(x0, y0, w0, a + Math.PI / 2, a - Math.PI / 2);
        c.arc(x1, y1, w1, a - Math.PI / 2, a + Math.PI / 2);
        c.fill();
      };
      const oval = (x: number, y: number, rx: number, ry: number, fill: string) => {
        c.fillStyle = fill;
        c.beginPath();
        c.ellipse(x, y, rx, ry, 0, 0, 7);
        c.fill();
      };

      /** Whose hand takes a disc, on which side of the picture that is, and where the disc hangs. */
      const THROWS: Record<string, { side: number; from: [number, number]; leans: number }> = {
        fling: { side: -1, from: [0.03, -0.28], leans: 0 },
        'drive-right': { side: -1, from: [0.75, 0], leans: 0.2 },
        'drive-left': { side: 1, from: [0.75, 0], leans: 0.2 },
      };
      /** How far somebody is with a disc: to take it, and then to draw back past the other shoulder and throw. */
      function discOf(n: number, t: number) {
        const turn = document.querySelector<HTMLElement>('.stage')?.dataset.turns?.split(' ')[n] ?? '';
        const disc = (discs[n] ??= { turn, since: t });
        const going = disc.turn === 'holds' && t - disc.since < 2600;
        if (turn !== disc.turn && !(going && turn !== 'holds')) Object.assign(disc, { turn, since: t });
        const since = t - disc.since;
        const part = (from: number, ms: number) => {
          const p = Math.min(1, Math.max(0, (since - from) / ms));
          return p * p * (3 - 2 * p);
        };
        return { turn: disc.turn, since, part };
      }
      /** The body goes along to the disc, and back with the arm. */
      function leanOf(doing: string, n: number, t: number): number {
        const throwing = THROWS[doing];
        if (!throwing?.leans) return 0;
        const { turn, part } = discOf(n, t);
        const out = turn === 'picks' ? part(200, 500) : turn === 'holds' ? 1 - part(300, 400) - part(850, 400) + part(1500, 300) : 0;
        return throwing.side * throwing.leans * out;
      }

      /** Where a hand is, in upper bodies from its shoulder: outwards and down. */
      function handAt(doing: string, side: number, t: number, n: number): [number, number] {
        fists.delete(n);
        const throwing = THROWS[doing];
        if (throwing && side === throwing.side) {
          const { turn, part, since } = discOf(n, t);
          // From between the shoulders: across, and up.
          const to = (x: number, y: number): [number, number] => [x - 0.36, 0.04 - y];
          const [x, y] = throwing.from;
          if (turn === 'picks') {
            if (since > 1000) fists.add(n);
            return to(0.45 + (x - 0.45) * part(200, 500), -0.95 + (y + 0.95) * part(200, 500));
          }
          if (turn === 'holds') {
            const [front, home] = [part(300, 400), part(2100, 450)];
            if (since < 1650) fists.add(n);
            const [holdX, holdY] = [x + (Math.min(x, 0.2) - x) * front, y + (-0.28 - y) * front];
            return to(holdX - (holdX + 0.47) * part(800, 450) + 1.6 * part(1500, 210) - 0.68 * home, holdY + (-0.12 - holdY) * part(800, 450) - 0.83 * home);
          }
        }
        if (doing === 'putt') {
          // They hang, go back to one side for a moment, and come through.
          const since = t % 4200;
          const part = (from: number, ms: number) => {
            const p = Math.min(1, Math.max(0, (since - from) / ms));
            return p * p * (3 - 2 * p);
          };
          const angle = 0.6 * part(1800, 600) - 0.85 * part(2700, 330) + 0.25 * part(3400, 500);
          return [side * (0.85 * Math.sin(angle)) + 0.07 - 0.36, 0.85 * Math.cos(angle)];
        }
        if (doing === 'up') return [0.1, -0.95];
        if (doing === 'left' || doing === 'right') return (doing === 'left') === side > 0 ? [0.8, 0] : [0.15, 0.95];
        if (doing === 'swing') {
          // In the picture: both sweep from side to side and up and down, out of step.
          const p = t / 1000;
          return side < 0 ? [0.15 + 0.75 * Math.sin(p * 7), -0.25 + 0.6 * Math.cos(p * 4.3)] : [0.15 + 0.75 * Math.cos(p * 6.1), -0.25 + 0.6 * Math.sin(p * 4.9)];
        }
        if (doing === 'bat') {
          // Both hands at the right shoulder, and round to the left: in the picture that is from left to right.
          const { arrives, wild }: DOMStringMap = document.querySelector<HTMLElement>('.stage')?.dataset ?? {};
          if (arrives && wild === undefined) batAt = Number(arrives) + clapsLate;
          // Round in a quarter of a second, and slowly back again.
          const part = (from: number, ms: number) => Math.min(1, Math.max(0, (t - from) / ms));
          const p = part(batAt - 130, 260) - part(batAt + 900, 700);
          const across = -0.55 + 1.3 * p * p * (3 - 2 * p);
          return [side * across - 0.36, 0.1];
        }
        if (doing === 'throw') {
          if (side < 0) return [0.15, 0.95];
          // The arm goes up while the ball is theirs, and comes over the top a second later.
          const theirs = !!document.querySelector<HTMLElement>('.stage')?.dataset.throws;
          if (theirs && t > throwAt + 1500) throwAt = t + 1100;
          const part = (from: number, ms: number) => Math.min(1, Math.max(0, (t - from) / ms));
          const [up, over] = [part(throwAt - 700, 500), part(throwAt - 100, 200)];
          const p = over * over * (3 - 2 * over);
          return t > throwAt + 400 ? [0.15, 0.95] : [0.15 + 0.1 * up - 0.5 * p, 0.95 - 1.4 * up + 1.15 * p];
        }
        if (doing === 'clap') {
          const pips = document.querySelectorAll('.check-pips .is-on').length;
          if (pips !== beats) {
            beats = pips;
            if (pips) beatAt = t;
          }
          if (!pips) return [0.5, -0.1];
          // Together from `clapsLate` after the beat, for a moment, and apart again.
          const since = t - beatAt - clapsLate;
          const next = since - 700;
          const gap = Math.min(since < 0 ? -since / 200 : Math.max(0, since - 70) / 200, next < 0 ? -next / 200 : 0, 1);
          return [-0.24 + 0.75 * gap, -0.1];
        }
        return [0.15, 0.95];
      }

      /** The back of a hand with its fingers spread, or a fist. The one that looks for fingers has to know them. */
      function hand(x: number, y: number, to: number, s: number, side: number, closed: boolean): void {
        c.save();
        c.translate(x, y);
        c.rotate(to);
        c.scale(s, s * side);
        const g = c.createLinearGradient(0, -0.08, 0, 0.1);
        SKIN.forEach((f, i) => g.addColorStop(i / 2, f));
        const finger = (points: [number, number][], w: number) => {
          for (const [wide, paint] of [[w + 0.012, SKIN[2]!], [w, SKIN[0]!]] as const) {
            c.beginPath();
            for (const p of points) c.lineTo(...p);
            c.lineWidth = wide;
            c.strokeStyle = paint;
            c.lineCap = c.lineJoin = 'round';
            c.stroke();
          }
        };
        c.fillStyle = g;
        c.beginPath();
        c.roundRect(-0.03, closed ? -0.085 : -0.075, closed ? 0.17 : 0.18, closed ? 0.17 : 0.15, 0.05);
        c.fill();
        if (closed) {
          for (let k = 0; k < 4; k++) finger([[0.13, -0.062 + k * 0.042], [0.07, -0.062 + k * 0.042]], 0.036);
          finger([[0.01, -0.08], [0.075, -0.075], [0.105, -0.03]], 0.038);
        } else {
          [[0.3, -0.115], [0.335, -0.04], [0.32, 0.035], [0.27, 0.105]].forEach(([fx, fy], k) => finger([[0.14, -0.056 + k * 0.038], [fx!, fy!]], 0.034));
          finger([[0.02, -0.06], [0.08, -0.13], [0.14, -0.175]], 0.038);
        }
        c.restore();
      }

      function person({ x, size, doing }: (typeof people)[number], n: number, t: number): void {
        const s = size * H;
        const px = x * W + leanOf(doing, n, t) * s;
        const py = H * (0.97 - size * 1.15) + 0;
        const shirt = SHIRTS[n % 2]!;
        for (const d of [-1, 1]) {
          limb(px + d * 0.16 * s, py + s, px + d * 0.2 * s, py + 1.75 * s, 0.155 * s, 0.11 * s, JEANS);
          limb(px + d * 0.2 * s, py + 1.75 * s, px + d * 0.21 * s, py + 2.5 * s, 0.11 * s, 0.075 * s, JEANS);
        }
        limb(px, py - 0.05 * s, px, py - 0.25 * s, 0.1 * s, 0.1 * s, SKIN);
        const g = c.createLinearGradient(px - 0.4 * s, 0, px + 0.4 * s, 0);
        [shirt[2]!, shirt[0]!, shirt[1]!, shirt[2]!].forEach((f, i) => g.addColorStop([0, 0.35, 0.7, 1][i]!, f));
        c.fillStyle = g;
        c.beginPath();
        for (const [dx, dy] of [[-0.14, -0.1], [-0.38, -0.04], [-0.42, 0.1], [-0.3, 0.6], [-0.32, 1.08], [0.32, 1.08], [0.3, 0.6], [0.42, 0.1], [0.38, -0.04], [0.14, -0.1]] as const) c.lineTo(px + dx * s, py + dy * s);
        c.fill();
        oval(px, py - 0.42 * s, 0.165 * s, 0.215 * s, SKIN[1]!);
        c.fillStyle = '#2b1c14';
        c.beginPath();
        c.ellipse(px, py - 0.5 * s, 0.18 * s, 0.16 * s, 0, Math.PI, 0);
        c.fill();
        for (const d of [-1, 1]) {
          oval(px + d * 0.17 * s, py - 0.41 * s, 0.03 * s, 0.05 * s, SKIN[2]!);
          oval(px + d * 0.065 * s, py - 0.44 * s, 0.032 * s, 0.018 * s, '#fff');
          oval(px + d * 0.065 * s, py - 0.44 * s, 0.015 * s, 0.015 * s, '#20140e');
        }
        oval(px, py - 0.38 * s, 0.02 * s, 0.035 * s, SKIN[2]!);
        oval(px, py - 0.3 * s, 0.05 * s, 0.012 * s, '#8c3b35');

        for (const d of [-1, 1]) {
          const [sx, sy] = [px + d * 0.36 * s, py + 0.04 * s];
          const [out, down] = handAt(doing, d, t, n);
          const [a, b] = [0.55 * s, 0.5 * s];
          const [dx, dy] = [d * out * s, down * s];
          const far = Math.min(a + b - 1, Math.max(Math.abs(a - b) + 1, Math.hypot(dx, dy)));
          const bend = Math.acos((a * a + far * far - b * b) / (2 * a * far));
          // Elbows hang down.
          const way = [1, -1].map((side) => Math.atan2(dy, dx) + side * bend).sort((a, b) => Math.sin(b) - Math.sin(a))[0]!;
          const [ex, ey] = [sx + Math.cos(way) * a, sy + Math.sin(way) * a];
          const to = Math.atan2(sy + (dy * far) / Math.hypot(dx, dy) - ey, sx + (dx * far) / Math.hypot(dx, dy) - ex);
          const [wx, wy] = [ex + Math.cos(to) * b, ey + Math.sin(to) * b];
          limb(ex, ey, wx, wy, 0.075 * s, 0.05 * s, SKIN);
          limb(sx, sy, ex, ey, 0.115 * s, 0.085 * s, shirt);
          hand(wx, wy, to, s, d, d === (THROWS[doing]?.side ?? -1) && fists.has(n));
        }
      }

      function draw(): void {
        const g = c.createLinearGradient(0, 0, 0, H);
        [['#cfc8ba', 0], ['#bdb5a5', 0.74], ['#7d6650', 0.75], ['#5d4a39', 1]].forEach(([f, at]) => g.addColorStop(at as number, f as string));
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#8f9ba3';
        c.fillRect(W * 0.04, H * 0.08, W * 0.14, H * 0.25);
        const t = performance.now();
        w.mannequins!.forEach((p, n) => person(p, n, t));
        c.fillStyle = `rgb(0 0 0 / ${1 - light})`;
        c.fillRect(0, 0, W, H);
      }
      draw();
      setInterval(draw, 25);
      navigator.mediaDevices.getUserMedia = () => {
        w.asked!++;
        const stream = canvas.captureStream(40);
        // Every camera has a name that stays the same. A canvas has a new one each time.
        Object.defineProperty(stream.getVideoTracks()[0]!, 'label', { value: 'Mannequin' });
        return Promise.resolve(stream);
      };
    },
    { people: people.map((p) => ({ ...p })), clapsLate, light },
  );
}

/** As if the mannequins' camera had been checked before, so nobody has to clap. */
export const knowLag = (page: Page, ms = 150): Promise<unknown> =>
  page.addInitScript((lag) => localStorage.getItem('plokmin:camera-lag') ?? localStorage.setItem('plokmin:camera-lag', lag), JSON.stringify({ ms, of: 'Mannequin' }));

/** How often a page has asked for the camera. */
export const asked = (page: Page): Promise<number> => page.evaluate(() => (window as typeof window & { asked?: number }).asked!);

/** All of them, or only one. */
export const tell = (page: Page, doing: Doing, who?: number): Promise<void> =>
  page.evaluate(({ doing, who }) => (window as typeof window & { mannequins?: Mannequin[] }).mannequins!.forEach((m, n) => (who ?? n) === n && (m.doing = doing)), { doing, who });
