/// <reference types="jest" />
// alpha() makes every theme colour see-through: a NaN in a colour stopped the superset screen on the
// phone (Reanimated refuses it; the test renderer did not).
import { alpha, colors } from '../src/theme';

test('every theme colour, whatever its format, becomes a valid rgba', () => {
  for (const [name, c] of Object.entries(colors)) {
    const out = alpha(c, 0.3);
    expect([name, out]).toEqual([name, expect.stringMatching(/^rgba\(\d+, \d+, \d+, 0\.3\)$/)]);
  }
  expect(alpha(colors.faint, 0.3)).toBe('rgba(235, 238, 245, 0.3)');
  expect(alpha('#FB0', 0.5)).toBe('rgba(255, 187, 0, 0.5)');
  expect(alpha('#40E0F080', 1)).toBe('rgba(64, 224, 240, 1)');
  // Unreadable: returned as it is, never with NaN.
  expect(alpha('transparent', 0.5)).toBe('transparent');
});
