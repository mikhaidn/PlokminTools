import { describe, expect, it } from 'vitest';
import { handedOff } from './handoff.ts';

describe('handedOff', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);

  it('reads one or more file hashes', () => {
    expect(handedOff(`#open=${a}`)).toEqual([a]);
    expect(handedOff(`#open=${a},${b}`)).toEqual([a, b]);
  });

  it('ignores anything else', () => {
    expect(handedOff('')).toEqual([]);
    expect(handedOff('#run=goto 3')).toEqual([]);
    expect(handedOff(`#open=${a},nothex`)).toEqual([]);
    expect(handedOff(`#open=${a},abc`)).toEqual([a]);
  });
});
