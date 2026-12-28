/** The last moments of what the camera found, as numbers: to look into a throw that went wrong. Never a picture. Pure. */
import type { Body, Point } from '../../src/camera/body.ts';
import type { Deed } from '../../src/camera/grab.ts';

const KEEP_MS = 20_000;
const short = (v: number) => Math.round(v * 1000) / 1000;

export class Recorder {
  private rows: { at: number; row: unknown[] }[] = [];

  /** With every picture. `stretch` is of the fingers that were looked at last. */
  see(body: Body | null, at: number, stretch: number | null): void {
    this.rows = this.rows.filter((r) => at - r.at < KEEP_MS);
    const point = ({ x, y, seen }: Point) => [short(x), short(y), Math.round(seen * 10) / 10];
    this.rows.push({ at, row: body ? [Math.round(at), stretch === null ? null : Math.round(stretch * 100) / 100, ...[...body.shoulders, ...body.hips, ...body.hands].flatMap(point)] : [Math.round(at)] });
  }

  did(deed: Deed, at: number): void {
    this.rows.push({ at, row: [Math.round(at), deed] });
  }

  /** `about` is whatever else helps, such as the camera's name for how fast it is. */
  text(about: Record<string, unknown>): string {
    return JSON.stringify({ fetch: 1, ...about, columns: 'at, stretch, then x, y, seen of left and right shoulder, hip and hand', rows: this.rows.map((r) => r.row) });
  }
}
