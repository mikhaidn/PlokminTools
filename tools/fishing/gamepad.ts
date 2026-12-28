/** A gamepad as a rod: hold A and let go to cast, press it when a fish bites, and wind with the trigger or by going round with the right stick. */
import { eased, Windup, type PadGame, type Stick } from '../../src/motion/gamepad.ts';
import { leanFrom, type Lean } from './rod.ts';
import { readRodView, type RodView } from './text.ts';

export const METER_MS = 1900;
const ACROSS_S = 1.2;
/** Turns a second with the trigger all the way in. */
const WINDING = 1.6;
const REPORT_MS = 70;
/** Nearer the middle than this, the right stick isn't winding. */
const RIM = 0.6;

const clamp = (v: number) => Math.min(1, Math.max(-1, v));

export const rodPad: PadGame = {
  gentle: true,
  help: [['Left stick', 'aim, and lean against a fish'], ['Hold A', 'cast, let go to throw'], ['A', 'strike when it bites'], ['RT or right stick round', 'wind the reel']],
  hand: (out) => {
    const windup = new Windup(METER_MS);
    let phase: RodView['phase'] = 'wait';
    let aim = 0;
    let lean: Lean = 0;
    let turns = 0;
    let told = 0;
    let rim: Stick | null = null;

    /** How far round the right stick has gone since the last look, in turns. */
    function round(now: Stick): number {
      const before = rim;
      rim = Math.hypot(now.x, now.y) > RIM ? now : null;
      if (!before || !rim) return 0;
      return Math.abs(Math.atan2(before.x * rim.y - before.y * rim.x, before.x * rim.x + before.y * rim.y)) / (2 * Math.PI);
    }

    return {
      message: (data) => {
        const next = readRodView(data)?.phase;
        if (!next || next === phase) return;
        phase = next;
        turns = 0;
        if (phase !== 'in') windup.stop();
        if (phase === 'fight') lean = 0;
      },
      moment: (m) => {
        if (m.fresh && windup.on) {
          windup.stop();
          out.aim(aim, -1);
        }
        if (phase === 'in') {
          if (windup.on && !m.down.has('a')) {
            out.act('cast', { power: windup.power(m.t), aim });
            windup.stop();
            return out.aim(aim, -1);
          }
          const by = (eased(m.way.x) * m.ms) / 1000 / ACROSS_S;
          aim = clamp(aim + by);
          if (m.pressed('a')) windup.start(m.t);
          if (by || windup.on) out.aim(aim, windup.on ? windup.power(m.t) : -1);
          return;
        }
        if (phase !== 'out' && phase !== 'bite' && phase !== 'fight') return;
        if (phase === 'bite' && m.pressed('a')) out.act('pull');
        if (phase === 'fight') {
          const to = leanFrom(m.way.x, lean);
          if (to !== lean) {
            lean = to;
            out.act('lean', { aim: lean });
            out.aim(lean * 0.8, -1);
          }
        }
        turns += round(m.right) + (m.trigger * WINDING * m.ms) / 1000;
        if (turns < 0.01 || m.t - told < REPORT_MS) return;
        told = m.t;
        out.act('reel', { power: Math.min(1, turns) });
        turns = 0;
      },
    };
  },
};
