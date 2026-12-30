import { expect, it } from 'vitest';
import { waysIn } from './link.ts';

it('tells which kinds of address a device offers', () => {
  const host = 'a=candidate:1 1 udp 2113937151 4b1c.local 54400 typ host generation 0\r\n';
  const seen = 'a=candidate:2 1 udp 1677729535 203.0.113.7 54400 typ srflx raddr 0.0.0.0 rport 0\r\n';
  expect(waysIn('v=0\r\n')).toBe('none');
  expect(waysIn(`v=0\r\n${host}`)).toBe('local');
  expect(waysIn(`v=0\r\n${host}${seen}`)).toBe('local+public');
});
