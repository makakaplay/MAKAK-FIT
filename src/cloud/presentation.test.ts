import { describe, expect, it } from 'vitest';
import { formatRange, getRange } from './presentation';

describe('periods in the profile timezone', () => {
  it('keeps yesterday visible just after midnight in Minsk', () => {
    const midnight = new Date('2026-12-05T21:21:00Z');
    expect(getRange('today', {}, 'Europe/Minsk', midnight)).toEqual({from:'2026-12-06',to:'2026-12-06'});
    expect(getRange('yesterday', {}, 'Europe/Minsk', midnight)).toEqual({from:'2026-12-05',to:'2026-12-05'});
    expect(getRange('week', {}, 'Europe/Minsk', midnight)).toEqual({from:'2026-11-30',to:'2026-12-06'});
  });

  it('labels which dates are included instead of silently shifting the period', () => {
    expect(formatRange({from:'2026-11-30',to:'2026-12-06'})).toBe('30.11.2026 – 06.12.2026');
    expect(formatRange({from:'2026-12-05',to:'2026-12-05'})).toBe('05.12.2026');
  });

  it('resolves yesterday across a year boundary', () => {
    expect(getRange('yesterday', {}, 'Europe/Minsk', new Date('2026-12-31T21:00:00Z')))
      .toEqual({from:'2026-12-31',to:'2026-12-31'});
  });
});
