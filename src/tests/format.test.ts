import { describe, it, expect } from 'vitest';
import { formatDimension, pickUnit, formatValue } from '../lib/units/format';
import { mm } from '../lib/units/mm';

describe('单位格式化', () => {
  it('hard 尺寸恒为 mm', () => {
    expect(formatDimension(mm(75), 'hard')).toBe('75 mm');
    expect(formatDimension(mm(1200), 'hard')).toBe('1200 mm');
  });

  it('soft 尺寸按阈值切换单位', () => {
    expect(pickUnit(mm(75))).toBe('mm');
    expect(pickUnit(mm(999))).toBe('mm');
    expect(pickUnit(mm(1000))).toBe('cm');
    expect(pickUnit(mm(2499))).toBe('cm');
    expect(pickUnit(mm(2500))).toBe('m');
    expect(pickUnit(mm(10000))).toBe('m');
  });

  it('换算并去除尾零', () => {
    expect(formatValue(mm(1200), 'cm')).toBe('120');
    expect(formatValue(mm(1250), 'cm')).toBe('125');
    expect(formatValue(mm(1500), 'm')).toBe('1.5');
    expect(formatValue(mm(4000), 'm')).toBe('4');
  });

  it('完整文本', () => {
    expect(formatDimension(mm(1400), 'soft')).toBe('140 cm');
    expect(formatDimension(mm(3500), 'soft')).toBe('3.5 m');
  });
});
