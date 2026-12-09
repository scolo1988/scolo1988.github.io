import { describe, expect, it } from 'vitest';
import { inkOn } from './color';

describe('inkOn', () => {
  it('uses white numbers on dark dots and dark numbers on light dots', () => {
    expect(inkOn('#111111', '#3a3a3a')).toBe('#ffffff');
    expect(inkOn('#2b1d3a', '#3a3a3a')).toBe('#ffffff');
    expect(inkOn('#fff4d6', '#3a3a3a')).toBe('#3a3a3a');
    expect(inkOn('#ffd27a', '#3a3a3a')).toBe('#3a3a3a');
  });
});
