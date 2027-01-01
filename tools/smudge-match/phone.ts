/** A phone in the Game Lobby: the page to draw on, and nothing to look at while the big screen has the fight. */
import { startPlayer, type Player } from '../../src/motion/player.ts';
import { $ } from '../../src/shared/dom.ts';
import { TICKS, ticksOf } from './feel.ts';
import { keepComic } from './keep.ts';
import { packDrawn } from './match.ts';
import { Sketch } from './sketch.ts';
import { pencil, say } from './sound.ts';
import { isComic, readToPad, type PadView } from './wire.ts';
import { PageView } from './view.ts';

export function startPhone(secret: string): void {
  const canvas = $<HTMLCanvasElement>('#pad-page');
  const phone = $('#player');
  const view = new PageView(canvas, phone);
  const scratch = pencil();
  let seat: number | null = null;
  let now: PadView | null = null;
  /** When this phone heard that it may draw. Nobody loses time to a slow connection. */
  let began = 0;
  let sketch: Sketch | null = null;
  let thump: { x: number; y: number } | null = null;
  let handed = false;
  let finger: number | null = null;
  let print: string[] = [];
  let player: Player | null = null;

  const comic = $('#pad-comic');
  function open(next: PadView): void {
    const fresh = next.phase !== now?.phase || next.phase === 'look';
    now = next;
    phone.dataset.phase = next.phase;
    $('#pad-title').textContent = next.title;
    $('#pad-text').textContent = next.text;
    if (next.phase !== 'over') {
      comic.hidden = $('#pad-keep').hidden = true;
      print = [];
    }
    if (!fresh) return;
    finger = null;
    scratch(0);
    if (next.phase === 'draw') {
      began = performance.now();
      handed = false;
      thump = null;
      const me = seat === null ? undefined : next.fighters[seat];
      sketch = me?.on ? new Sketch(me, next.paper, next.feel) : null;
      say('draw');
      navigator.vibrate?.(30);
    } else if (next.phase !== 'watch') sketch = thump = null;
  }

  const spot = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return view.toPage({ x: 0, y: 0, w: box.width, h: box.height }, e.clientX - box.left, e.clientY - box.top);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (now?.phase !== 'draw' || seat === null || finger !== null) return;
    if (sketch) {
      finger = e.pointerId;
      sketch.finger.down(spot(e));
    } else if (!thump) {
      const at = spot(e);
      const tick = Math.min(ticksOf(now.feel), Math.floor(((performance.now() - began) * TICKS) / 1000));
      if (player?.tell(packDrawn({ thump: { ...at, tick } }))) {
        thump = at;
        navigator.vibrate?.(40);
      }
    }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => void (e.pointerId === finger && sketch?.finger.move(spot(e))));
  for (const type of ['pointerup', 'pointercancel'] as const)
    canvas.addEventListener(type, (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      sketch?.finger.up();
    });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function frame(time: number): void {
    requestAnimationFrame(frame);
    if (!now || seat === null || !canvas.clientWidth || !now.paper.length) return;
    const port = view.fit();
    view.reach = now.reach;
    const ms = time - began;
    if (now.phase === 'draw' && sketch && !handed) {
      sketch.until(ms);
      scratch(sketch.pace);
      if (sketch.done) {
        scratch(0);
        handed = true;
        say('down');
        player?.tell(packDrawn({ stroke: sketch.stroke }));
      }
    }
    const drawing = now.phase === 'draw';
    view.drawPad(port, now, seat, sketch?.pen ?? null, { time, left: Math.max(0, 1 - ms / (now.feel.seconds * 1000)), going: drawing, thump });
    if (drawing) view.shout(port, sketch ? 'DRAW!' : 'THUMP!', ms, 560);
  }

  player = startPlayer({
    secret,
    linked: (to) => (seat = to),
    message: (data) => {
      const msg = readToPad(data);
      if (!msg) return;
      if (msg.k === 'view') return open(msg);
      if (msg.k === 'jolt') return void navigator.vibrate?.(Math.round(30 + msg.force * 120));
      if (print.length !== msg.of) print = new Array<string>(msg.of).fill('');
      print[msg.at] = msg.data;
      const url = print.join('');
      if (print.includes('') || !isComic(url)) return;
      comic.replaceChildren(Object.assign(new Image(), { src: url, alt: 'The page that was printed: the best moments of this match' }));
      comic.hidden = $('#pad-keep').hidden = false;
    },
    commands: [
      { id: 'keep', title: 'Keep the page that was printed', enabled: () => !comic.hidden, gesture: true, run: () => keepComic($<HTMLImageElement>('#pad-comic img')) },
    ],
  });
  requestAnimationFrame(frame);
}
