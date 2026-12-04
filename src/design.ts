// Contrast helpers for user-selected accent colours. Keep the chosen colour
// if readable; otherwise lift it towards white on the dark Custom palette.
function channels(hex: string): number[] {
  return [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
}
function luminance(hex: string): number {
  const values = channels(hex).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
export function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function customPalette(input: string): { accent: string; foreground: string } {
  const base = /^#[0-9a-f]{6}$/i.test(input) ? input : '#C4B5FD';
  const rgb = channels(base);
  let accent = base;
  // Include raised surfaces, not just the page background.
  for (let step = 0; step <= 100; step++) {
    accent = '#' + rgb.map(n => Math.round(n + (255 - n) * step / 100).toString(16).padStart(2, '0')).join('');
    if (contrast(accent, '#1b2230') >= 4.5) break;
  }
  return { accent, foreground: contrast(accent, '#11101c') >= contrast(accent, '#ffffff') ? '#11101c' : '#ffffff' };
}
