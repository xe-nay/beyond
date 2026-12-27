import { Platform, type TextStyle } from 'react-native';

// Yond's own palette: black, chrome and the red of his eyes. Red is what is live or can be touched, chrome what is done.
export const colors = {
  black: '#000000',
  bg: '#000000',
  surface: '#101317',
  surface2: '#191D22',
  surface3: '#2A3037',
  hairline: 'rgba(166, 177, 189, 0.20)', // separator
  hairlineStrong: 'rgba(190, 200, 212, 0.34)',
  text: '#FFFFFF',
  dim: 'rgba(235, 238, 245, 0.72)', // what is read second
  faint: 'rgba(235, 238, 245, 0.52)', // the quietest text: still 4.5 to 1 on every surface
  accent: '#FF3B2A',
  hot: '#FF6A4A',
  cyan: '#FF3B2A',
  cyanSoft: 'rgba(255, 59, 42, 0.16)',
  lime: '#DDE5EC',
  limeSoft: 'rgba(221, 229, 236, 0.14)',
  amber: '#FF9C7A',
  red: '#FF453A', // systemRed (dark)
  blue: '#0A84FF', // systemBlue (dark)
  protein: '#FF3B2A',
  carbs: '#DDE5EC',
  fat: '#7C8894',
  steel: '#8E99A5',
};

// The meals in the order of the day, chrome heating to deep red from morning to night.
/** Each phase of cardio, and of a rest on its way back to work: green to recover, amber to get ready, red to work, ice to cool down. */
export const phaseTint = { warmup: '#FFA22E', work: '#FF3B2A', recovery: '#3BF58C', cooldown: '#6FD6FF' } as const;
export const mealTint = { breakfast: '#F2F6F9', lunch: '#FFB09C', snack: '#FF4A36', dinner: '#A81D12' } as const;
/** Text on a meal's colour: dark on the two light ones, white on the two deep ones. */
export const mealInk = { breakfast: '#140A08', lunch: '#140A08', snack: '#140A08', dinner: '#FFFFFF' } as const;

/** How much is cut off two corners of a box (components/Panel draws it); nothing is round. */
export const radius = { sm: 6, md: 9, lg: 12, xl: 16, pill: 10 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32 };

/**
 * Chakra Petch, cut like his plates, for titles and numbers; San Francisco for what is read.
 * The browser preview substitutes Inter, the closest open face.
 */
export const fonts = {
  text: Platform.select({ ios: undefined, default: 'Inter, -apple-system, system-ui, sans-serif' }),
  rounded: 'ChakraPetch-Bold',
  title: 'ChakraPetch-Bold',
  strong: 'ChakraPetch-SemiBold',
};

const sf = (size: number, weight: TextStyle['fontWeight'], tracking: number, rounded = false): TextStyle => ({
  fontSize: size,
  fontWeight: weight,
  letterSpacing: tracking,
  fontFamily: rounded ? fonts.rounded : fonts.text,
});

// The iOS Dynamic Type scale (Large) with Apple's own tracking values.
export const type = {
  hero: { ...sf(64, '700', -1.2, true), fontVariant: ['tabular-nums' as const] },
  big: { ...sf(34, '700', 0.2, true), fontVariant: ['tabular-nums' as const] },
  largeTitle: { ...sf(34, '700', -0.4), fontFamily: fonts.title },
  title: { ...sf(22, '700', -0.1), fontFamily: fonts.title },
  title3: { ...sf(20, '600', 0), fontFamily: fonts.strong },
  headline: { ...sf(17, '600', -0.1), fontFamily: fonts.strong },
  body: sf(17, '400', -0.41),
  callout: sf(16, '400', -0.32),
  label: sf(15, '400', -0.24),
  footnote: sf(13, '400', -0.08),
  caption: { ...sf(12, '600', 0.9), fontFamily: fonts.strong, textTransform: 'uppercase' as const },
  num: { fontFamily: fonts.rounded, fontVariant: ['tabular-nums' as const] },
};

// Motion tokens (Emil Kowalski's curves, as used in the animate-expo guidance).
export const ease = {
  out: [0.23, 1, 0.32, 1] as const,
  inOut: [0.77, 0, 0.175, 1] as const,
  sheet: [0.32, 0.72, 0, 1] as const,
};

export function alpha(color: string, a: number) {
  // Any colour the theme uses: #RGB, #RRGGBB, #RRGGBBAA, rgb() or rgba() (its own opacity is replaced).
  // A colour it cannot read is returned as it is: a NaN in a colour stops the screen on the phone (the
  // superset strip did that with the theme's grey).
  const fn = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  let v = color.startsWith('#') ? color.slice(1) : '';
  if (v.length === 3) v = v.split('').map((c) => c + c).join('');
  const rgb = fn ? [fn[1], fn[2], fn[3]].map(Number) : /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v) ? [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) : null;
  return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})` : color;
}

/** "1 set", "3 sets". */
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
