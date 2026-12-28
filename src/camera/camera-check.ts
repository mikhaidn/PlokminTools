/**
 * The first fifteen seconds of any camera game: step into the outline, clap along, and hear whether
 * it is good enough. All of it works from across the room, without touching anything. The verdict
 * says how big targets have to be, and what it measured is kept for the next game.
 */
import type { Command } from '../shared/commands.ts';
import { h } from '../shared/dom.ts';
import { tone } from '../motion/synth.ts';
import { cameraAround, type Answer } from './around.ts';
import { between, SEEN, sizeOf, type Body, type Pair } from './body.ts';
import { FITS, fitOf, judge, outlines, rateGrade, rateOf, VERDICTS, type Needs, type Outline, type Verdict } from './check.ts';
import { BEAT_MS, BEATS, Claps, lateness } from './clap.ts';
import { openEyes, type Eyes } from './eyes.ts';
import { measuredLag, saveLag } from './lag.ts';
import { Places } from './places.ts';
import { handsUp } from './swipe.ts';

/** Everybody has to stand well for this long. */
const HOLD_MS = 1200;
/** Somebody who is lost for a picture or two hasn't moved. */
const LOST_MS = 500;
/** An outline is most of the way to somebody after this long. */
const GLIDE_MS = 90;
/** Time to read what comes next, and to finish the last clap. */
const LEAD_MS = 1900;
const TAIL_MS = 900;
/** How long the verdict stays up before the game starts by itself. A bad one waits for somebody. */
const VERDICT_MS = 3200;
/** Or for both hands up, this long. */
const YES_MS = 900;
/** Light is looked at over the last this many pictures, and pictures a second over fewer, because the first ones are slow. */
const LIGHT_OVER = 30;
const RATE_OVER = 12;
/** Without the claps the tracker is still finding its feet. It gets this long to become fast enough. */
const SETTLE_MS = 8000;

export interface CheckOptions {
  /** By place, from left to right. */
  names: readonly string[];
  colours: readonly string[];
  needs: Needs;
  /** Clap again even if this camera's lag is known. */
  full: boolean;
  /** They have seen the verdict before, so only a bad one is shown. */
  brief: boolean;
}

/** The buttons of the check that is on. */
let act: { go(): void; again(): void; stop(): void } | null = null;

/** The page around this one is doing it. */
let elsewhere = false;

export const checking = (): boolean => act !== null || elsewhere;
export function answerCheck(answer: Answer): void {
  if (act) act[answer]();
  else if (elsewhere) cameraAround()?.answer(answer);
}

export const checkCommands: readonly Command[] = [
  { id: 'check-go', title: 'Play after the camera check', enabled: checking, run: () => answerCheck('go') },
  { id: 'check-again', title: 'Do the camera check again', enabled: checking, run: () => answerCheck('again') },
  { id: 'check-stop', title: 'Close the camera check', enabled: checking, run: () => answerCheck('stop') },
];

/** Asks the page around this one. What goes wrong there is told in an error of this page, because `instanceof` wouldn't know the other. */
async function ask<T>(asked: Promise<T>): Promise<T> {
  elsewhere = true;
  try {
    return await asked;
  } catch (e) {
    throw new Error((e as Error).message);
  } finally {
    elsewhere = false;
  }
}

/** Covers `into` while the browser asks for the camera and the tracker loads. Null when somebody closed it; rejects with what is wrong. */
export function openCamera(people: number, into: HTMLElement): Promise<Eyes | null> {
  const around = cameraAround();
  if (around) return ask(around.open(people, performance.now()));
  act?.stop();
  const page = h('section', { className: 'camera-check', ariaLabel: 'Camera check' },
    h('header', {}, h('h2', {}, 'Let this page use the camera'), h('p', { role: 'status' }, 'The picture stays on this device. Body tracking loads once, about 10 MB.')),
    h('div', { className: 'check-wait', ariaHidden: 'true' }),
    h('div', { className: 'check-buttons' }, h('button', { type: 'button', className: 'btn', dataset: { cmd: 'check-stop' } }, 'Close')));
  into.append(page);
  return new Promise((resolve, reject) => {
    let wanted = true;
    const close = () => {
      wanted = false;
      act = null;
      page.remove();
    };
    act = { go: () => undefined, again: () => undefined, stop: () => (close(), resolve(null)) };
    openEyes(people).then(
      (eyes) => {
        if (!wanted) return eyes.close();
        close();
        resolve(eyes);
      },
      (e: unknown) => {
        if (!wanted) return;
        close();
        reject(e);
      },
    );
  });
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(name: string, attributes: Record<string, string | number>, ...children: Node[]): SVGElement {
  const el = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** Somebody with their arms a little out, one upper body being 100. */
const PERSON = 'M0-86a25 27 0 0 1 14 48q0 12 12 16q22 5 28 20l28 62q5 12-4 17t-16-6l-24-46-4 45q0 14 2 34H-36q2-20 2-34l-4-45-24 46q-7 11-16 6t-4-17l28-62q6-15 28-20q12-4 12-16a25 27 0 0 1 14-48z';

const LIMBS = (b: Body): Pair[] => [
  ...([0, 1] as const).flatMap((side): Pair[] => [[b.shoulders[side], b.elbows[side]], [b.elbows[side], b.hands[side]], [b.shoulders[side], b.hips[side]]]),
  b.shoulders, b.hips,
];

/** Covers `into` until it is done. Null when somebody closed it. */
export function checkCamera(eyes: Eyes, into: HTMLElement, { names, colours, needs, full, brief }: CheckOptions): Promise<Verdict | null> {
  const around = cameraAround();
  if (around) return ask(around.check({ names, colours, needs, full, brief }));
  act?.stop();
  return new Promise((resolve) => {
    const count = names.length;
    const title = h('h2');
    const text = h('p', { role: 'status' });
    const points = h('canvas');
    const view = h('div', { className: 'check-view' }, eyes.picture, points);
    const pulse = h('div', { className: 'check-beat', ariaHidden: 'true' }, h('i'), h('i'));
    const pips = h('div', { className: 'check-pips', ariaHidden: 'true' }, ...Array.from({ length: BEATS }, () => h('i')));
    const findings = h('ul', { className: 'check-findings' });
    const button = (cmd: string, label: string, primary = false) => h('button', { type: 'button', className: `btn${primary ? ' btn-primary' : ''}`, dataset: { cmd } }, label);
    const go = button('check-go', 'Play', true);
    const buttons = h('div', { className: 'check-buttons' }, go, button('check-again', 'Check again'), button('check-stop', 'Close'));
    const page = h('section', { className: 'camera-check', ariaLabel: 'Camera check' }, h('header', {}, title, text), view, pulse, pips, findings, buttons);
    const say = (heading: string, words = '') => {
      if (title.textContent !== heading) title.textContent = heading;
      if (text.textContent !== words) text.textContent = words;
    };
    into.append(page);

    type Step = 'stand' | 'clap' | 'verdict';
    let step: Step = 'stand';
    let since = performance.now();
    let places = new Places(count);
    let claps = names.map(() => new Claps());
    let clapped: number[][] = names.map(() => []);
    let beats: number[] = [];
    let well: number | null = null;
    /** When everybody last stood well. */
    let lastWell = -Infinity;
    let verdict: Verdict | null = null;
    /** When each picture with somebody in it came, and how light it was. */
    let seen: { at: number; light: number }[] = [];
    let marks: Outline[] = [];
    let drawnFor = 0;
    /** Since when somebody has had both hands up. */
    let yes: number | null = null;

    function enter(to: Step): void {
      step = page.dataset.step = to;
      since = performance.now();
      if (to === 'stand') {
        well = verdict = null;
        go.textContent = 'Play anyway';
      } else if (to === 'verdict') yes = null;
      else if (to === 'clap') {
        beats = [];
        claps = names.map(() => new Claps());
        clapped = names.map(() => []);
        say('Clap on the beat', 'It shows how far the picture and the camera are behind. Hands well apart in between.');
      }
    }

    /** One outline for each player, where the picture shows them. */
    function outline(width: number): void {
      if (width === drawnFor) return;
      drawnFor = width;
      view.querySelector('svg')?.remove();
      view.style.setProperty('--wide', String(width));
      marks = outlines(count, width, needs);
      const shapes = marks.map((_, i) =>
        svg('g', { class: 'check-person', style: `--who: ${colours[i]}` },
          svg('path', { d: PERSON, 'vector-effect': 'non-scaling-stroke' }),
          ...(count > 1 ? [svg('text', { y: 97, 'text-anchor': 'middle' }, document.createTextNode(names[i]!))] : [])));
      view.append(svg('svg', { viewBox: `0 0 ${width * 100} 100`, 'aria-hidden': 'true' }, ...shapes));
      place();
    }
    function place(): void {
      view.querySelectorAll('.check-person').forEach((g, i) => {
        const { x, y, size } = marks[i]!;
        g.querySelector('path')!.setAttribute('transform', `translate(${x * 100} ${y * 100}) scale(${size})`);
        g.querySelector('text')?.setAttribute('x', String(x * 100));
      });
    }
    let followed = -Infinity;
    /** Nobody has to find their outline: it comes to them. */
    function follow(found: readonly (Body | null)[], at: number): void {
      const part = 1 - Math.exp((followed - at) / GLIDE_MS);
      followed = at;
      marks = marks.map((o, i) => {
        const b = found[i];
        if (!b) return o;
        const { x, y } = between(b.shoulders);
        const go = (from: number, to: number) => from + part * (to - from);
        return { x: go(o.x, x), y: go(o.y, y), size: go(o.size, sizeOf(b)) };
      });
      place();
    }

    /** What the camera makes of them, so that everybody can see it works. */
    function draw(people: readonly (Body | null)[]): void {
      const ratio = Math.min(2, devicePixelRatio || 1);
      const [w, tall] = [Math.round(view.clientWidth * ratio), Math.round(view.clientHeight * ratio)];
      if (points.width !== w || points.height !== tall) Object.assign(points, { width: w, height: tall });
      const ctx = points.getContext('2d')!;
      ctx.clearRect(0, 0, w, tall);
      ctx.lineCap = 'round';
      people.forEach((b, i) => {
        if (!b) return;
        ctx.strokeStyle = ctx.fillStyle = colours[i]!;
        ctx.lineWidth = tall * 0.012;
        for (const [a, z] of LIMBS(b)) {
          if (a.seen < SEEN || z.seen < SEEN) continue;
          ctx.beginPath();
          ctx.moveTo(a.x * tall, a.y * tall);
          ctx.lineTo(z.x * tall, z.y * tall);
          ctx.stroke();
        }
        for (const p of b.hands) {
          if (p.seen < SEEN) continue;
          ctx.beginPath();
          ctx.arc(p.x * tall, p.y * tall, tall * 0.028, 0, 7);
          ctx.fill();
        }
      });
    }

    const unwatch = eyes.watch(({ at, people, light }) => {
      outline(eyes.width);
      const found = places.sort(people, at, eyes.width);
      draw(found);
      if (found.some(Boolean)) seen = [...seen.slice(1 - LIGHT_OVER), { at, light }];
      if (step === 'stand') stand(found, at);
      else if (step === 'clap') {
        found.forEach((b, i) => {
          const clap = claps[i]!.see(b, at);
          if (clap !== null) clapped[i]!.push(clap);
        });
        if (found.every((b) => !b)) {
          // Everybody left. Whoever comes back starts at the outline.
          if (at - (seen.at(-1)?.at ?? 0) > 2500) enter('stand');
        }
      } else {
        // Whoever would play anyway shouldn't have to walk to the computer for it.
        yes = found.some(handsUp) ? (yes ?? at) : null;
        if (yes !== null && at - yes > YES_MS) act?.go();
      }
    });

    function stand(found: readonly (Body | null)[], at: number): void {
      const now = performance.now();
      follow(found, at);
      const fits = found.map((b) => fitOf(b, eyes.width, needs));
      view.querySelectorAll('.check-person').forEach((g, i) => g.classList.toggle('is-in', fits[i] === 'ok'));
      const off = fits.findIndex((f) => f !== 'ok');
      if (off < 0) {
        // Whoever came first may stand on the right after all.
        const xs = found.map((b) => between(b!.shoulders).x);
        if (xs.some((x, i) => i && x < xs[i - 1]!)) places = new Places(count);
        well ??= now;
        lastWell = now;
        say(FITS.ok, 'That’s it.');
        if (now - well < HOLD_MS) return;
        // Same camera, same screen: nothing to measure again.
        if (full || measuredLag(eyes.name) === null) return enter('clap');
        if (settled() || now - well > SETTLE_MS) conclude(measuredLag(eyes.name));
        return;
      }
      if (well !== null && found.includes(null) && now - lastWell < LOST_MS) return;
      well = null;
      const dark = (seen.at(-1)?.light ?? 1) < 0.1;
      const hint = needs === 'all' ? 'It has to see all of you, down to your feet.' : 'It has to see your head and your chest. Everything else is up to you.';
      const all = found.every((b) => !b);
      say(count === 1 ? FITS[fits[off]!] : all ? 'Step into the picture, all of you' : `${names[off]}: ${FITS[fits[off]!].toLowerCase()}`, dark ? 'It is dark. A light in front of you helps.' : hint);
    }

    const rate = () => rateOf(seen.slice(-RATE_OVER).map((s) => s.at));
    const settled = () => (seen.length >= RATE_OVER && rateGrade(rate()) === 'good') || seen.length >= LIGHT_OVER;

    function conclude(lag: number | null): void {
      const pace = rate();
      const light = seen.reduce((sum, s) => sum + s.light, 0) / (seen.length || 1);
      if (lag !== null) saveLag(eyes.name, lag);
      verdict = judge({ rate: pace, light, lag });
      findings.replaceChildren(...verdict.findings.map((f) => h('li', { dataset: { grade: f.grade } }, h('strong', {}, f.text), ...(f.tip ? [h('span', {}, f.tip)] : []))));
      enter('verdict');
      if (brief && verdict.grade !== 'poor') return finish(verdict);
      page.dataset.grade = verdict.grade;
      go.textContent = verdict.grade === 'poor' ? 'Play anyway' : 'Play';
      say(VERDICTS[verdict.grade], verdict.grade === 'poor' ? 'Then check again. Or raise both hands to play anyway, with much bigger targets.' : 'Here we go.');
      if (verdict.grade === 'poor') tone(330, 250, 0.4, 0.2, 'triangle');
      else [660, 880].forEach((f, i) => setTimeout(() => tone(f, f, 0.2, 0.2, 'triangle'), i * 120));
    }

    function frame(): void {
      if (!page.isConnected) return;
      requestAnimationFrame(frame);
      const now = performance.now();
      if (step === 'clap') {
        const next = since + LEAD_MS + beats.length * BEAT_MS;
        if (beats.length < BEATS && now >= next) {
          // As it is sounded, not as it was planned: a slow frame must not look like a slow clap.
          beats.push(now);
          tone(beats.length % 4 === 1 ? 1320 : 990, 660, 0.09, 0.5, 'triangle');
        }
        // Together on every beat, and widest half way between two.
        const away = Math.min(1, Math.min(now - (beats.at(-1) ?? -Infinity), Math.abs(next - now)) / (BEAT_MS / 2));
        pulse.style.setProperty('--apart', away.toFixed(3));
        [...pips.children].forEach((p, i) => p.classList.toggle('is-on', i < beats.length));
        if (beats.length === BEATS && now > beats.at(-1)! + BEAT_MS + TAIL_MS) {
          // Everybody hears and sees the same screen, so whoever clapped best says it for all.
          const readings = clapped.map((c) => lateness(c, beats)).filter((l) => l.lag !== null).sort((a, b) => b.count - a.count);
          conclude(readings[0]?.lag ?? null);
        }
      } else if (step === 'verdict' && verdict!.grade !== 'poor') {
        const part = Math.min(1, (now - since) / VERDICT_MS);
        go.style.setProperty('--part', part.toFixed(3));
        if (part >= 1) act?.go();
      }
    }

    function finish(result: Verdict | null): void {
      act = null;
      unwatch();
      page.remove();
      resolve(result);
    }
    act = {
      // Before there is a verdict, this is somebody who knows better.
      go: () => finish(verdict ?? judge({ rate: 0, light: 0, lag: null })),
      again: () => {
        full = true;
        brief = false;
        places = new Places(count);
        delete page.dataset.grade;
        go.style.removeProperty('--part');
        enter('stand');
      },
      stop: () => finish(null),
    };
    enter('stand');
    say(FITS.missing);
    outline(eyes.width);
    frame();
  });
}
