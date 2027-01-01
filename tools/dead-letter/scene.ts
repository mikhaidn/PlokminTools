/** The big screen's picture: the desk, the board on it, and everybody's hands. 1600 × 900, as large as fits. */
import type { Spot } from './board.ts';
import type { Frame } from './game.ts';
import { BoardPicture, paintAnswer, paintHands, paintPlanchette, paintThreads, RIM, turnFor, type Hand, type Look, type Puller } from './table.ts';

const [WIDE, HIGH] = [1600, 900];
/** Where the board is, and how large its circle of letters. */
const BOARD = { x: 690, y: 450, r: 322 };

export interface Scene {
  /** Null while there is no board on the desk. */
  letters: string | null;
  at: Spot;
  rest: number;
  unrest: number;
  hands: readonly Hand[];
  /** What everybody did, when it is being shown. */
  threads: { frame: Frame; who: readonly Puller[]; truth: string; got: string } | null;
  calm: boolean;
  t: number;
}

export class Desk {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly board = new BoardPicture();
  private readonly back = document.createElement('canvas');
  private backFor = '';
  private look: Look = { at: { x: 0, y: 0 }, turn: -Math.PI / 2, rest: 0, unrest: 0 };
  private hands: number[] = [];
  private lamp = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }
  refresh(): void {
    this.board.refresh();
    this.backFor = '';
  }

  /** The desk and the board on it only change with the word, so they are painted once. */
  private background(letters: string | null, scale: number, x: number, y: number): HTMLCanvasElement {
    const { width, height } = this.canvas;
    const key = `${letters} ${width} ${height}`;
    if (key === this.backFor) return this.back;
    this.backFor = key;
    this.back.width = width;
    this.back.height = height;
    const ctx = this.back.getContext('2d')!;
    ctx.fillStyle = '#17332b';
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(scale, 0, 0, scale, x, y);
    const lamp = ctx.createRadialGradient(BOARD.x, BOARD.y - 60, 60, BOARD.x, BOARD.y, 980);
    lamp.addColorStop(0, '#3a6a58');
    lamp.addColorStop(0.45, '#24493d');
    lamp.addColorStop(1, '#0d1f19');
    ctx.fillStyle = lamp;
    ctx.fillRect(-x / scale, -y / scale, width / scale, height / scale);
    ctx.strokeStyle = 'rgb(176 138 69 / 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, WIDE - 32, HIGH - 32);
    ctx.lineWidth = 1;
    ctx.strokeRect(24, 24, WIDE - 48, HIGH - 48);
    if (letters) {
      const r = BOARD.r * RIM;
      const shade = ctx.createRadialGradient(BOARD.x, BOARD.y + 14, r * 0.9, BOARD.x, BOARD.y + 14, r * 1.09);
      shade.addColorStop(0, 'rgb(4 12 9 / 0.6)');
      shade.addColorStop(1, 'rgb(4 12 9 / 0)');
      ctx.fillStyle = shade;
      ctx.fillRect(BOARD.x - r * 1.2, BOARD.y - r * 1.2, r * 2.4, r * 2.4);
      ctx.drawImage(this.board.get(letters, 2 * r * scale), BOARD.x - r, BOARD.y - r, 2 * r, 2 * r);
    }
    return this.back;
  }

  draw(s: Scene): void {
    const { width, height } = this.canvas;
    if (!width) return;
    const { ctx } = this;
    const scale = Math.min(width / WIDE, height / HIGH);
    const [x, y] = [(width - WIDE * scale) / 2, (height - HIGH * scale) / 2];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background(s.letters, scale, x, y), 0, 0);
    if (!s.letters) return;
    const k = BOARD.r * scale;
    ctx.setTransform(k, 0, 0, k, x + BOARD.x * scale, y + BOARD.y * scale);
    const at = s.threads ? s.threads.frame.at : s.at;
    this.look = { at, turn: turnFor(at, this.look.turn), rest: s.threads ? 0 : s.rest, unrest: s.unrest };
    // It trembles when they fight over it.
    const shake = s.calm ? 0 : 0.008 * s.unrest;
    const shown = { ...this.look, at: { x: at.x + Math.sin(s.t / 17) * shake, y: at.y + Math.cos(s.t / 23) * shake } };
    const board = this.board.get(s.letters, 2 * BOARD.r * RIM * scale);
    if (s.threads) paintAnswer(ctx, s.letters, s.threads.truth, s.threads.got);
    paintPlanchette(ctx, shown, board);
    if (s.threads) paintThreads(ctx, s.threads.frame, s.threads.who, 0.07);
    else {
      this.hands = s.hands.map((hand, i) => (this.hands[i] ?? 0) + (hand.on - (this.hands[i] ?? 0)) * 0.2);
      paintHands(ctx, shown, s.hands.map((hand, i) => ({ ...hand, on: this.hands[i]! })));
    }
    // So does the lamp.
    const want = s.calm ? 1 : 1 - s.unrest * (0.3 + 0.2 * Math.sin(s.t / 41) * Math.sin(s.t / 67));
    this.lamp += (want - this.lamp) * 0.15;
    if (this.lamp < 0.985) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgb(6 14 12 / ${(1 - this.lamp).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }
}
