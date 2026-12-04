import { describe, expect, it } from 'vitest';
import { contrast, customPalette } from './design';

describe('custom accent accessibility', () => {
  it.each(['#000000', '#101010', '#FF0000', '#0000FF', '#FFFFFF', '#8B5CF6', '#22D3EE', 'invalid'])('keeps accent and button text legible for %s', value => {
    const { accent, foreground } = customPalette(value);
    expect(contrast(accent, '#1b2230')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accent, foreground)).toBeGreaterThanOrEqual(4.5);
  });
  it('preserves an already readable accent', () => {
    expect(customPalette('#22D3EE').accent).toBe('#22d3ee');
  });
});
