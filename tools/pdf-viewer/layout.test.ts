import { describe, expect, it } from 'vitest';
import { describeGrid, gridColumns, pageGap, pageWidth, parseGridSetting } from './layout.ts';

describe('gridColumns', () => {
  it('auto puts every pane in one row', () => {
    expect(gridColumns(0, 3)).toBe(3);
    expect(gridColumns(0, 0)).toBe(1);
  });
  it('never uses more columns than panes', () => {
    expect(gridColumns(4, 2)).toBe(2);
    expect(gridColumns(2, 5)).toBe(2);
  });
});

describe('parseGridSetting', () => {
  it('accepts numbers and names', () => {
    expect(parseGridSetting('3')).toBe(3);
    expect(parseGridSetting(' Auto ')).toBe(0);
    expect(parseGridSetting('stacked')).toBe(1);
  });
  it('rejects junk and out-of-range values', () => {
    expect(parseGridSetting('15')).toBe(15);
    expect(parseGridSetting('16')).toBeNull();
    expect(parseGridSetting('two')).toBeNull();
    expect(parseGridSetting('-1')).toBeNull();
  });
});

describe('describeGrid', () => {
  it('labels settings', () => {
    expect(describeGrid(0)).toBe('Auto');
    expect(describeGrid(1)).toBe('1 · stacked');
    expect(describeGrid(3)).toBe('3 columns');
  });
});

describe('pageWidth', () => {
  it('splits the row and applies zoom', () => {
    expect(pageWidth(1000, 1, 16, 1)).toBe(1000);
    expect(pageWidth(1000, 2, 16, 1)).toBe(492);
    expect(pageWidth(1000, 2, 16, 0.5)).toBe(246);
  });
  it('has a floor', () => {
    expect(pageWidth(100, 6, 16, 0.25)).toBe(20);
  });
  it('tightens the gap for many pages per row', () => {
    expect(pageGap(4)).toBe(16);
    expect(pageGap(15)).toBe(6);
  });
});

import { parseZoom } from './layout.ts';

describe('parseZoom', () => {
  it('parses steps, fit, percents and factors', () => {
    expect(parseZoom('in')).toEqual({ kind: 'step', dir: 1 });
    expect(parseZoom('-')).toEqual({ kind: 'step', dir: -1 });
    expect(parseZoom('fit')).toEqual({ kind: 'set', value: 1 });
    expect(parseZoom('150%')).toEqual({ kind: 'set', value: 1.5 });
    expect(parseZoom('150')).toEqual({ kind: 'set', value: 1.5 });
    expect(parseZoom('2')).toEqual({ kind: 'set', value: 2 });
  });
  it('rejects out-of-range and junk', () => {
    expect(() => parseZoom('900%')).toThrow();
    expect(() => parseZoom('10%')).toThrow();
    expect(() => parseZoom('big')).toThrow();
  });
});
